//! Task-owned Git worktrees for isolated Agent editing.
//!
//! Worktrees are stored in a hashed sibling directory outside the project and
//! Git metadata. Task IDs are validated before being used
//! in paths or branch names. This module does not merge or delete user work.
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    path::{Path, PathBuf},
    process::{Command, Output},
};
use tauri::State;

#[derive(Default)]
pub(crate) struct GitWorkspaceState;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct GitWorktreeRecord {
    task_id: String,
    path: String,
    branch: String,
    repository: String,
}

fn validate_task_id(task_id: &str) -> Result<(), String> {
    if task_id.is_empty()
        || task_id.len() > 64
        || !task_id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
    {
        return Err("Task ID must contain 1–64 ASCII letters, digits, '-' or '_'.".into());
    }
    Ok(())
}

fn run_git(repository: &Path, args: &[&str]) -> Result<Output, String> {
    let hooks_dir =
        std::env::temp_dir().join(format!("xyloraq-empty-git-hooks-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir(&hooks_dir).map_err(|error| {
        format!("Could not create an isolated empty Git hooks directory: {error}")
    })?;
    let hooks_config = format!("core.hooksPath={}", hooks_dir.to_string_lossy());
    let result = Command::new("git")
        .arg("-c")
        .arg(hooks_config)
        .arg("-C")
        .arg(repository)
        .args(args)
        .output()
        .map_err(|error| format!("Could not start Git: {error}"));
    let _ = std::fs::remove_dir_all(&hooks_dir);
    result
}

fn git_text(repository: &Path, args: &[&str]) -> Result<String, String> {
    let output = run_git(repository, args)?;
    if !output.status.success() {
        return Err(format!(
            "Git {} failed: {}",
            args.first().copied().unwrap_or("command"),
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    if output.stdout.len() > 1024 * 1024 {
        return Err("Git metadata output exceeds the 1 MiB safety limit.".into());
    }
    String::from_utf8(output.stdout)
        .map(|value| value.trim().to_string())
        .map_err(|_| "Git returned non-UTF-8 output.".into())
}

fn common_dir(repository: &Path) -> Result<PathBuf, String> {
    let common = PathBuf::from(git_text(repository, &["rev-parse", "--git-common-dir"])?);
    let common = if common.is_absolute() {
        common
    } else {
        repository.join(common)
    };
    common
        .canonicalize()
        .map_err(|error| format!("Could not resolve Git metadata directory: {error}"))
}

fn resolve_repository(path: &str) -> Result<(PathBuf, PathBuf), String> {
    if path.trim().is_empty() || path.len() > 4096 {
        return Err("Repository path is empty or too long.".into());
    }
    let supplied = PathBuf::from(path);
    let repository = supplied
        .canonicalize()
        .map_err(|error| format!("Could not resolve repository path: {error}"))?;
    if !repository.is_dir() {
        return Err("Repository path must be a directory.".into());
    }
    let top = PathBuf::from(git_text(&repository, &["rev-parse", "--show-toplevel"])?)
        .canonicalize()
        .map_err(|error| format!("Could not resolve Git root: {error}"))?;
    let common = common_dir(&repository)?;
    Ok((top, common))
}

fn managed_worktree_root(repository: &Path, common: &Path) -> Result<PathBuf, String> {
    let parent = repository.parent().ok_or_else(|| {
        "Repository root has no parent directory for isolated worktrees.".to_string()
    })?;
    let identity = common.to_string_lossy();
    let digest = Sha256::digest(identity.as_bytes());
    Ok(parent
        .join(".xyloraq-worktrees")
        .join(format!("{:x}", digest)))
}

fn worktree_path(root: &Path, task_id: &str) -> PathBuf {
    root.join(task_id)
}

#[tauri::command]
pub(crate) fn git_worktree_is_repository(
    _state: State<'_, GitWorkspaceState>,
    repository_path: String,
) -> Result<bool, String> {
    if repository_path.trim().is_empty() || repository_path.len() > 4096 {
        return Err("Repository path is empty or too long.".into());
    }
    let repository = PathBuf::from(repository_path)
        .canonicalize()
        .map_err(|error| format!("Could not resolve project folder: {error}"))?;
    if !repository.is_dir() {
        return Err("Project path must be a directory.".into());
    }
    let output = Command::new("git")
        .arg("-C")
        .arg(&repository)
        .args(["rev-parse", "--is-inside-work-tree"])
        .output()
        .map_err(|error| format!("Could not start Git to inspect the project: {error}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        if stderr.to_ascii_lowercase().contains("not a git repository") {
            return Ok(false);
        }
        return Err(format!(
            "Could not determine whether the project is a Git repository: {}",
            stderr.trim()
        ));
    }
    if String::from_utf8_lossy(&output.stdout).trim() != "true" {
        return Ok(false);
    }
    let top = Command::new("git")
        .arg("-C")
        .arg(&repository)
        .args(["rev-parse", "--show-toplevel"])
        .output()
        .map_err(|error| format!("Could not resolve Git project root: {error}"))?;
    if !top.status.success() {
        return Err("Git could not resolve the project root.".into());
    }
    let top = PathBuf::from(String::from_utf8_lossy(&top.stdout).trim())
        .canonicalize()
        .map_err(|error| format!("Could not canonicalize Git project root: {error}"))?;
    // Automatic binding must not widen a project-root grant to a parent repo.
    Ok(top == repository)
}

#[tauri::command]
pub(crate) fn git_worktree_create(
    _state: State<'_, GitWorkspaceState>,
    repository_path: String,
    task_id: String,
) -> Result<GitWorktreeRecord, String> {
    validate_task_id(&task_id)?;
    let (repository, common) = resolve_repository(&repository_path)?;
    let parent = repository
        .parent()
        .ok_or_else(|| "Repository root has no parent directory.".to_string())?
        .canonicalize()
        .map_err(|error| format!("Could not resolve repository parent: {error}"))?;
    let requested_root = managed_worktree_root(&repository, &common)?;
    std::fs::create_dir_all(&requested_root)
        .map_err(|error| format!("Could not create task worktree directory: {error}"))?;
    let root = requested_root
        .canonicalize()
        .map_err(|error| format!("Could not resolve task worktree directory: {error}"))?;
    let digest = Sha256::digest(common.to_string_lossy().as_bytes());
    let expected_root = parent
        .join(".xyloraq-worktrees")
        .join(format!("{:x}", digest));
    if root != expected_root || !root.starts_with(&parent) {
        return Err(
            "Task worktree directory is redirected or escaped its managed sibling path.".into(),
        );
    }
    let path = worktree_path(&root, &task_id);
    if std::fs::symlink_metadata(&path).is_ok() {
        return Err("A filesystem entry already exists at this task worktree path; refusing to reuse or follow it.".into());
    }
    let branch = format!("xyloraq/task-{task_id}");
    let path_arg = path.to_string_lossy().into_owned();
    let output = run_git(
        &repository,
        &["worktree", "add", "-b", &branch, &path_arg, "HEAD"],
    )?;
    if !output.status.success() {
        return Err(format!(
            "Git worktree creation failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    let resolved = path
        .canonicalize()
        .map_err(|error| format!("Created worktree could not be resolved: {error}"))?;
    if !resolved.starts_with(&root) {
        return Err("Created worktree resolved outside its task-owned directory.".into());
    }
    Ok(GitWorktreeRecord {
        task_id,
        path: resolved.to_string_lossy().into_owned(),
        branch,
        repository: repository.to_string_lossy().into_owned(),
    })
}

#[tauri::command]
pub(crate) fn git_worktree_status(
    _state: State<'_, GitWorkspaceState>,
    repository_path: String,
    task_id: String,
) -> Result<serde_json::Value, String> {
    validate_task_id(&task_id)?;
    let (repository, common) = resolve_repository(&repository_path)?;
    let root = managed_worktree_root(&repository, &common)?
        .canonicalize()
        .map_err(|error| format!("Task worktree root is unavailable: {error}"))?;
    let path = worktree_path(&root, &task_id)
        .canonicalize()
        .map_err(|error| format!("Task worktree does not exist: {error}"))?;
    if !path.starts_with(&root) {
        return Err("Task worktree escaped its managed directory.".into());
    }
    let status = git_text(&path, &["status", "--short", "--branch"])?;
    let diff_stat = git_text(&path, &["diff", "--stat", "HEAD", "--"])?;
    let branch = git_text(&path, &["branch", "--show-current"])?;
    let branches = git_text(
        &path,
        &["for-each-ref", "--format=%(refname:short)", "refs/heads"],
    )?
    .lines()
    .filter(|line| !line.trim().is_empty())
    .take(500)
    .map(str::to_string)
    .collect::<Vec<_>>();
    let ahead_behind = git_text(&path, &["rev-list", "--left-right", "--count", "@{upstream}...HEAD"])
        .ok().and_then(|value| {
            let mut counts = value.split_whitespace();
            Some(serde_json::json!({ "behind": counts.next()?.parse::<u64>().ok()?, "ahead": counts.next()?.parse::<u64>().ok()? }))
        });
    Ok(serde_json::json!({
        "taskId": task_id,
        "path": path.to_string_lossy(),
        "branch": branch,
        "branches": branches,
        "aheadBehind": ahead_behind,
        "status": status,
        "diffStat": diff_stat
    }))
}

#[tauri::command]
pub(crate) fn git_worktree_checkout(
    _state: State<'_, GitWorkspaceState>,
    repository_path: String,
    task_id: String,
    branch: String,
) -> Result<String, String> {
    validate_task_id(&task_id)?;
    if branch.trim().is_empty() || branch.len() > 240 || branch.starts_with('-') {
        return Err("Branch name is empty, too long or invalid.".into());
    }
    let (repository, common) = resolve_repository(&repository_path)?;
    let root = managed_worktree_root(&repository, &common)?
        .canonicalize()
        .map_err(|error| format!("Task worktree root is unavailable: {error}"))?;
    let path = worktree_path(&root, &task_id)
        .canonicalize()
        .map_err(|error| format!("Task worktree does not exist: {error}"))?;
    if !path.starts_with(&root) {
        return Err("Task worktree escaped its managed directory.".into());
    }
    let checked = run_git(&path, &["check-ref-format", "--branch", &branch])?;
    if !checked.status.success() {
        return Err("Git rejected the requested branch name.".into());
    }
    let exists = run_git(
        &path,
        &[
            "show-ref",
            "--verify",
            "--quiet",
            &format!("refs/heads/{branch}"),
        ],
    )?;
    if !exists.status.success() {
        return Err(
            "Only an existing local branch can be selected; create or fetch it first.".into(),
        );
    }
    let output = run_git(&path, &["switch", "--", &branch])?;
    if !output.status.success() {
        return Err(format!(
            "Git could not switch branches without overwriting changes: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    git_text(&path, &["branch", "--show-current"])
}

#[tauri::command]
pub(crate) fn git_worktree_diff(
    _state: State<'_, GitWorkspaceState>,
    repository_path: String,
    task_id: String,
) -> Result<String, String> {
    validate_task_id(&task_id)?;
    let (repository, common) = resolve_repository(&repository_path)?;
    let root = managed_worktree_root(&repository, &common)?
        .canonicalize()
        .map_err(|error| format!("Task worktree root is unavailable: {error}"))?;
    let path = worktree_path(&root, &task_id)
        .canonicalize()
        .map_err(|error| format!("Task worktree does not exist: {error}"))?;
    if !path.starts_with(&root) {
        return Err("Task worktree escaped its managed directory.".into());
    }
    let output = run_git(
        &path,
        &["diff", "--no-ext-diff", "--no-color", "HEAD", "--"],
    )?;
    if !output.status.success() {
        return Err(format!(
            "Git diff failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    if output.stdout.len() > 512 * 1024 {
        return Err(
            "Task diff exceeds the 512 KiB review limit; inspect smaller file changes.".into(),
        );
    }
    String::from_utf8(output.stdout)
        .map_err(|_| "Git diff contains non-UTF-8 data and cannot be shown safely.".into())
}

#[tauri::command]
pub(crate) fn git_worktree_merge_preview(
    _state: State<'_, GitWorkspaceState>,
    repository_path: String,
    task_id: String,
    source_branch: String,
) -> Result<serde_json::Value, String> {
    validate_task_id(&task_id)?;
    if source_branch.trim().is_empty()
        || source_branch.len() > 240
        || source_branch.starts_with('-')
    {
        return Err("Source branch name is invalid.".into());
    }
    let (repository, common) = resolve_repository(&repository_path)?;
    let root = managed_worktree_root(&repository, &common)?
        .canonicalize()
        .map_err(|error| format!("Task worktree root is unavailable: {error}"))?;
    let path = worktree_path(&root, &task_id)
        .canonicalize()
        .map_err(|error| format!("Task worktree does not exist: {error}"))?;
    if !path.starts_with(&root) {
        return Err("Task worktree escaped its managed directory.".into());
    }
    let checked = run_git(&path, &["check-ref-format", "--branch", &source_branch])?;
    if !checked.status.success() {
        return Err("Git rejected the source branch name.".into());
    }
    let exists = run_git(
        &path,
        &[
            "show-ref",
            "--verify",
            "--quiet",
            &format!("refs/heads/{source_branch}"),
        ],
    )?;
    if !exists.status.success() {
        return Err("Merge preview supports existing local branches only.".into());
    }
    let output = run_git(
        &path,
        &["merge-tree", "--write-tree", "HEAD", &source_branch],
    )?;
    let text = String::from_utf8_lossy(&output.stdout).into_owned();
    if text.len() > 512 * 1024 {
        return Err("Merge preview exceeds the 512 KiB review limit.".into());
    }
    let conflicts = text
        .lines()
        .filter(|line| line.starts_with("CONFLICT"))
        .count();
    Ok(serde_json::json!({
        "clean": output.status.success(),
        "conflictCount": conflicts,
        "exitCode": output.status.code(),
        "output": text,
        "stderr": String::from_utf8_lossy(&output.stderr)
    }))
}

#[tauri::command]
pub(crate) fn git_worktree_project_merge_preview(
    _state: State<'_, GitWorkspaceState>,
    repository_path: String,
    task_id: String,
) -> Result<serde_json::Value, String> {
    validate_task_id(&task_id)?;
    let (repository, common) = resolve_repository(&repository_path)?;
    let root = managed_worktree_root(&repository, &common)?
        .canonicalize()
        .map_err(|error| format!("Task worktree root is unavailable: {error}"))?;
    let worktree = worktree_path(&root, &task_id)
        .canonicalize()
        .map_err(|error| format!("Task worktree does not exist: {error}"))?;
    if !worktree.starts_with(&root) || common_dir(&worktree)? != common {
        return Err("Task worktree identity does not match the selected repository.".into());
    }
    let expected_branch = format!("xyloraq/task-{task_id}");
    let source_branch = git_text(&worktree, &["branch", "--show-current"])?;
    if source_branch != expected_branch {
        return Err(
            "The task worktree is no longer on its managed task branch; merge preview was refused."
                .into(),
        );
    }
    let source_dirty = git_text(&worktree, &["status", "--porcelain"])?;
    if !source_dirty.is_empty() {
        return Err(
            "Commit or review all task worktree changes before merging them into the project."
                .into(),
        );
    }
    let target_branch = git_text(&repository, &["branch", "--show-current"])?;
    if target_branch.is_empty() {
        return Err("The selected project repository has no checked-out target branch.".into());
    }
    let target_dirty = git_text(&repository, &["status", "--porcelain"])?;
    if !target_dirty.is_empty() {
        return Err("The main project working tree has uncommitted changes. Preserve or commit them before merging a child task.".into());
    }
    let target_head = git_text(&repository, &["rev-parse", "HEAD"])?;
    let output = run_git(
        &repository,
        &["merge-tree", "--write-tree", "HEAD", &source_branch],
    )?;
    let preview = String::from_utf8_lossy(&output.stdout).into_owned();
    if preview.len() > 512 * 1024 {
        return Err("Project merge preview exceeds the 512 KiB review limit.".into());
    }
    let conflicts = preview
        .lines()
        .filter(|line| line.starts_with("CONFLICT"))
        .count();
    Ok(serde_json::json!({
        "clean": output.status.success() && conflicts == 0,
        "conflictCount": conflicts,
        "exitCode": output.status.code(),
        "targetBranch": target_branch,
        "targetHead": target_head,
        "sourceBranch": source_branch,
        "output": preview,
        "stderr": String::from_utf8_lossy(&output.stderr)
    }))
}

#[tauri::command]
pub(crate) fn git_worktree_merge_into_project(
    _state: State<'_, GitWorkspaceState>,
    repository_path: String,
    task_id: String,
    expected_target_branch: String,
    expected_target_head: String,
) -> Result<serde_json::Value, String> {
    validate_task_id(&task_id)?;
    if expected_target_branch.trim().is_empty()
        || expected_target_branch.len() > 240
        || expected_target_head.len() != 40 && expected_target_head.len() != 64
        || !expected_target_head
            .chars()
            .all(|ch| ch.is_ascii_hexdigit())
    {
        return Err("The reviewed target branch or commit identity is invalid.".into());
    }
    let (repository, common) = resolve_repository(&repository_path)?;
    let root = managed_worktree_root(&repository, &common)?
        .canonicalize()
        .map_err(|error| format!("Task worktree root is unavailable: {error}"))?;
    let worktree = worktree_path(&root, &task_id)
        .canonicalize()
        .map_err(|error| format!("Task worktree does not exist: {error}"))?;
    if !worktree.starts_with(&root) || common_dir(&worktree)? != common {
        return Err("Task worktree identity does not match the selected repository.".into());
    }
    let source_branch = git_text(&worktree, &["branch", "--show-current"])?;
    if source_branch != format!("xyloraq/task-{task_id}") {
        return Err("The source branch is not the managed branch for this task.".into());
    }
    if !git_text(&worktree, &["status", "--porcelain"])?.is_empty() {
        return Err(
            "Task worktree changed after review. Commit or review its changes, then preview again."
                .into(),
        );
    }
    let target_branch = git_text(&repository, &["branch", "--show-current"])?;
    let target_head = git_text(&repository, &["rev-parse", "HEAD"])?;
    if target_branch != expected_target_branch || target_head != expected_target_head {
        return Err("The main project branch or commit changed after preview. Review a fresh merge preview before applying.".into());
    }
    if !git_text(&repository, &["status", "--porcelain"])?.is_empty() {
        return Err("The main project working tree is no longer clean. Merge was refused.".into());
    }
    let preview = run_git(
        &repository,
        &["merge-tree", "--write-tree", "HEAD", &source_branch],
    )?;
    let preview_text = String::from_utf8_lossy(&preview.stdout);
    if !preview.status.success()
        || preview_text
            .lines()
            .any(|line| line.starts_with("CONFLICT"))
    {
        return Err("The task branch now conflicts with the project branch. No merge was applied; review a new conflict preview.".into());
    }
    let output = run_git(
        &repository,
        &["merge", "--no-ff", "--no-edit", &source_branch],
    )?;
    if !output.status.success() {
        return Err(format!(
            "Git refused the reviewed task merge: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    let merged_head = git_text(&repository, &["rev-parse", "HEAD"])?;
    Ok(serde_json::json!({
        "merged": true,
        "targetBranch": target_branch,
        "sourceBranch": source_branch,
        "mergeCommit": merged_head,
        "output": String::from_utf8_lossy(&output.stdout)
    }))
}

#[tauri::command]
pub(crate) fn git_worktree_remove(
    _state: State<'_, GitWorkspaceState>,
    repository_path: String,
    task_id: String,
    force: bool,
) -> Result<(), String> {
    validate_task_id(&task_id)?;
    let (repository, common) = resolve_repository(&repository_path)?;
    let root = managed_worktree_root(&repository, &common)?
        .canonicalize()
        .map_err(|error| format!("Task worktree root is unavailable: {error}"))?;
    let path = worktree_path(&root, &task_id)
        .canonicalize()
        .map_err(|error| format!("Task worktree does not exist: {error}"))?;
    if !path.starts_with(&root) {
        return Err("Task worktree escaped its managed directory.".into());
    }
    if !force {
        let status = git_text(&path, &["status", "--porcelain"])?;
        if !status.is_empty() {
            return Err("Task worktree contains uncommitted changes. Review or preserve them before removal.".into());
        }
    }
    let path_arg = path.to_string_lossy().into_owned();
    let mut args = vec!["worktree", "remove"];
    if force {
        args.push("--force");
    }
    args.push(&path_arg);
    let output = run_git(&repository, &args)?;
    if !output.status.success() {
        return Err(format!(
            "Git worktree removal failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    Ok(())
}

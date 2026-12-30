# Đợt 2 — Agent + File Operations

**Working branch:** `feature/agent-file-operations`  
**Base:** `feature/conversation-management`  
**Status:** audit complete; implementation slices not yet started.

## 1. Existing implementation confirmed

The current source already contains a bounded Agent runtime and a project-scoped workspace tool layer:

- `workspace.list_directory`: lists at most 200 entries; skips symlinks and sensitive paths.
- `workspace.read_file`: reads UTF-8 files up to 512 KiB.
- `workspace.search_text`: bounded search (up to 400 files, depth 8 and 100 matches).
- `workspace.create_file`: creates a new file up to 256 KiB; never overwrites; requires write permission and explicit approval.
- Project read/write permissions are separate; write permission implies read permission.
- Paths are validated as normalized project-relative paths; traversal, Windows special names and sensitive paths are rejected.
- Filesystem access uses a `cap_std::fs::Dir` capability rooted at the explicitly registered project. Nested symlinks are rejected.
- Tool proposals and approvals are persisted. Permission is checked again at execution/claim time; startup recovery records uncertain running outcomes instead of replaying them.
- MCP actions are separately trust/enable gated and individually approved; they are not equivalent to local filesystem access.

## 2. Gaps for the roadmap

The current local Agent file tool catalog is intentionally small. It has no approved operation for:

- Editing/replacing an existing file.
- Renaming or moving a file/folder.
- Deleting a file/folder.
- Creating a directory.
- Applying a structured patch/diff with conflict detection.
- Showing a first-class before/after diff in the approval surface.

Do not add arbitrary shell execution as a shortcut. Do not allow the model to silently overwrite/delete. Do not grant a project root blanket write access without per-action approval.

## 3. Implementation order

### Slice 2.1 — Safe existing-file edit (first implementation target)

- Add an explicit `workspace.update_file` tool, separate from create-file.
- Require project write permission and a per-operation approval.
- Require the model to provide the expected SHA-256 of the current regular file; reject if the file changed between proposal and execution (optimistic concurrency).
- Read and validate the existing file through the project directory capability; reject symlinks, sensitive paths, non-regular files, invalid UTF-8 and files over the configured limit.
- Approval summary must include relative path, current hash, proposed hash and byte-size delta. The approval UI should expose a bounded diff preview, not silently hide the replacement.
- Execution must use a same-directory temporary file, flush/sync, and no-clobber/atomic replacement semantics supported on Windows; if atomic replacement cannot be guaranteed, fail safely and record an uncertain outcome rather than claim success.
- Recheck permission, file identity/hash and expected state immediately before mutation. Never retry automatically after an uncertain write.
- Add Rust tests for path traversal, symlink, sensitive path, stale hash, concurrent modification, oversized content, no partial-success claim and approval/permission revocation.

### Slice 2.2 — File/folder create and move

- Add create-directory and rename/move only after Slice 2.1 safety primitives are proven.
- Keep operations inside the project root and reject symlink/reparse-point traversal.
- Require per-action approval and destination conflict checks.

### Slice 2.3 — Delete with recovery

- Deletion must be a separate high-impact approved action.
- Prefer moving into an app-managed project trash/recovery location over irreversible deletion.
- Add restore and retention semantics before exposing permanent delete.

### Slice 2.4 — Agent file-operation UX

- Display exact target path, operation type, content/diff preview, size, and any conflict.
- Clearly distinguish read-only tools from write actions.
- Show execution outcome as succeeded/failed/unknown; unknown must never look like success.
- Support keyboard navigation and reduced-motion preferences.

## 4. Current decision

Start with Slice 2.1, but do not write production code until the update semantics have a safe Windows implementation and tests. The existing create-file implementation remains unchanged. Phase 1 CI/E2E runs continue independently and must be revisited after this slice.

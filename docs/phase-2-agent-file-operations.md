# Đợt 2 — Agent + File Operations

**Working branch:** `feature/agent-file-operations`  
**Base:** `feature/conversation-management`  
**Status:** Slices 2.1–2.4 have source implementations. The supported target for this delivery is Windows. Do not spend implementation time on Linux/macOS. All runtime tests, builds, CI and desktop acceptance remain deferred to the single final verification pass (Đợt 6).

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

The local Agent file tool catalog remains intentionally small. Slice 2.1 now adds an approved existing-file replacement and bounded before/after diff preview. Remaining gaps are:

- Renaming or moving a file/folder.
- Deleting a file/folder.
- Creating a directory.
- Applying a structured multi-hunk patch with conflict detection.

Do not add arbitrary shell execution as a shortcut. Do not allow the model to silently overwrite/delete. Do not grant a project root blanket write access without per-action approval.

## 3. Implementation order

### Slice 2.1 — Safe existing-file edit (first implementation target)

- Add an explicit `workspace.update_file` tool, separate from create-file.
- Require project write permission and a per-operation approval.
- Require the model to provide the expected SHA-256 of the current regular file; reject if the file changed between proposal and execution (optimistic concurrency).
- Read and validate the existing file through the project directory capability; open every parent directory with `DirExt::open_dir_nofollow` and the final component with `FollowSymlinks::No` (not a separate metadata pre-check), then inspect metadata from the opened file handle. Reject symlinks, sensitive paths, non-regular files, invalid UTF-8 and files over the configured limit.
- Approval summary must include relative path, current hash, proposed hash and byte-size delta. The approval UI should expose a bounded before/after view and a unified-diff preview, not silently hide the replacement.
- Execution stages a same-directory temporary file using create-new semantics, writes it, applies the opened target's `cap-std::fs::Permissions` to the staged handle, syncs it, rechecks the expected SHA-256, then uses capability-relative same-directory rename. Rename errors are recorded as uncertain so the UI does not report a definite failure or invite blind retry.
- Recheck write permission at proposal/claim time and recheck the content hash immediately before replacement. Never retry automatically after an uncertain write. A final external-writer race between the last hash check and the rename system call is not a kernel-level compare-and-swap and remains a hardening caveat.
- Rust tests have been added for successful replacement, stale hash, a deterministic concurrent-writer change after staging, traversal, file/parent symlink (Unix), sensitive path, directory/missing target, oversized current/proposed content, invalid UTF-8, and strict write-only tool schema.
- SQLite integration tests have also been added to prove that a read-only project cannot claim an approved update, and that write permission cannot be revoked while an update execution is running. Tests are source-complete but have not yet been executed. Windows ACL/file-metadata verification remains outstanding.

### Slice 2.2 — File/folder create and move

- [x] Create one directory level inside an existing project parent; require write permission and per-operation approval.
- [x] Move/rename regular files and directories through the Windows handle-based adapter.
- [x] Open the registered project root and verify its native file identity against the existing project capability.
- [x] Traverse source/destination parents relative to native directory handles, rejecting reparse points.
- [x] Open the source with rename access and commit with `SetFileInformationByHandle(FileRenameInfo)`, `ReplaceIfExists = false`.
- [x] Reject source reparse points, project-root moves, directory self-descendant moves, sensitive paths, invalid names and occupied destinations.
- [x] Add approval impact preview and journal summaries.
- [ ] Windows compilation/runtime behavior and edge cases remain for the final verification pass.

### Slice 2.3 — Delete with recovery

- [x] Delete means atomically move the entry into the project-private `.xyloraq-trash`; no permanent-delete operation is exposed.
- [x] Persist a bounded recovery sidecar before moving the source; clean the sidecar if the move fails.
- [x] List recoverable entries with metadata validation and a 100-entry cap; refuse further deletion when full, and serialize in-process list/delete/restore operations so the UI cannot observe a half-committed recovery transition and concurrent Agent tasks cannot race the final slot.
- [x] Restore to the recorded original relative path using the same no-replace move primitive; destination collision leaves the recovery item intact.
- [x] Reject sensitive/internal paths and reparse-point entries.
- [x] Require write permission and explicit approval for delete/restore; listing is read-only.
- [ ] Windows crash-recovery and runtime behavior remain for the final verification pass.

### Slice 2.4 — Agent file-operation UX

- [x] Show exact source/destination paths for move approval and explain no-overwrite behavior.
- [x] Show recoverable-delete target and explain restoration/collision behavior.
- [x] Show restore ID and recorded original path when available.
- [x] Show bounded create-file content preview and create-directory impact.
- [x] Classify create/move/delete/restore/recovery-list journal events and only show success summaries for confirmed native result payloads.
- [x] Render recovery-bin entries with original path, kind, deletion time and recovery ID.
- [x] Add source-level component regression coverage for approval/journal/recovery views.
- [ ] Keyboard/accessibility and live desktop flows remain for the final verification pass.

## 4. Current decision

Continue forward from Slice 2.2–2.4 on Windows only. Do not reopen earlier slices or add Linux/macOS work unless explicitly requested. Do not run tests/build/CI during implementation; record remaining verification for the one final Đợt 6 pass. Keep the Windows move adapter fail-closed when the filesystem or native rename operation cannot guarantee no-replace semantics.

## 5. Slice 2.1 implementation log (30/12/2026)

### Implemented in source (not yet CI-verified)

- [x] Added `workspace.update_file` to the writable tool catalog only when project write permission is present; it always requires explicit per-operation approval.
- [x] `workspace.read_file` now returns the content SHA-256 to support an expected-hash proposal.
- [x] Proposal validation checks write permission, relative path, sensitive path, SHA-256 format and a 512 KiB replacement-content limit.
- [x] Execution rejects missing, non-regular, symlink, invalid UTF-8, oversized and stale-hash targets; it opens parent directories and the final file component without following symlinks through `cap-fs-ext` 4.0.3 and reads metadata from the resulting file handle. It stages a same-directory temp file, syncs it, rechecks the hash and performs a capability-relative rename.
- [x] Permission update and execution-claim SQL treat update-file as a write operation; errors that may leave a temp file or have an uncertain replacement result are persisted as unknown.
- [x] Approval UI shows path/hash, current and proposed byte counts/delta, a matching prior read snapshot when available, proposed content and one bounded unified-diff hunk. Individual text previews are capped at 12,000 characters.
- [x] Added Rust and component/source tests for the new flow, diff/preview contracts, deterministic concurrent-writer rejection and Unix mode-0600 preservation, including negative source-guard fixtures for no-follow, final-hash and permission-copy guards.
- [x] Extended the desktop E2E journey to read the file through `workspace.read_file`, approve an update using the returned SHA-256, inspect the actual before/after diff, and reject an external edit made while approval is pending.
- [x] Added the pinned `cap-fs-ext = 4.0.3` dependency and lockfile entry for `OpenOptionsFollowExt` / `FollowSymlinks::No`.
- [x] Fixed WDIO bootstrap to await the frontend plugin's `waitForInit()` before mounting the application; the test source now protects this ordering.

### Remaining acceptance gates

- [ ] Run `cargo fmt --all -- --check`, Rust unit/integration tests and Clippy on Windows.
- [ ] Run `npm run test:components`, `npm run build`, `npm run check:agent-tool-calling`, `npm run test:agent-tool-calling` and source-consistency checks.
- [ ] Confirm the new WDIO initialization fix with a fresh manual desktop E2E run. The previous Phase 1 run failed because the service could not detect the WDIO plugin; screenshots were not uploaded.
- [ ] Inspect Windows file metadata/ACL behavior and the remaining hash-check-to-rename race.
- [ ] Do not mark Slice 2.1 complete until CI and the Windows-specific behavior are verified.

### Known implementation limitations

- Every parent directory component is opened through `open_dir_nofollow`, and the final component is opened through `FollowSymlinks::No`; both avoid a separate metadata-check/open race. The last SHA-256 recheck is immediately before rename but does not make the recheck and rename a single kernel compare-and-swap operation; an unrelated external writer can theoretically race in that narrow interval.
- The staged replacement is a new filesystem object. The current `cap-std::Permissions` are copied to the staged file before sync; a Unix test asserts that a target mode of `0600` remains `0600` after replacement. This does not copy timestamps, ownership, extended attributes or Windows DACL/ACL entries. Do not assume custom Windows target ACLs are preserved.
- `Dir::rename` follows `cap-std`'s replacement semantics. Rust documents the Windows implementation as `MoveFileExW` with a `SetFileInformationByHandle` fallback; on Windows 10 version 1607+ the Unix-like replacement behavior applies when the volume supports `FileRenameInfoEx`. The exact filesystem behavior and target ACL handling still need verification on the supported Windows/NTFS path and on non-NTFS/network locations.
- The diff is one bounded hunk based on common prefix/suffix context, not a full multi-hunk diff engine.
- No automatic retry is performed for unknown outcomes. Verify the target and any leftover `.xyloraq-update-*.tmp` file before a new proposal.


### Source audit follow-up — read-file final-component race (30/12/2026)

- [x] Hardened `workspace.read_file`: open the final path component with `OpenOptionsFollowExt` and `FollowSymlinks::No`, then inspect regular-file type and size from the opened handle.
- [x] Removed the vulnerable metadata-check-then-following-open sequence. A final-component replacement with a symlink between those operations can no longer redirect the read outside the project.
- [ ] Execute the existing Rust/source-guard tests and Windows CI during the consolidated Đợt 6 verification; this source change has not been runtime-tested.


### Source audit follow-up — search traversal races (30/12/2026)

- [x] Hardened `workspace.search_text` file reads: open each final component through the current directory capability with `FollowSymlinks::No`, then validate regular-file type and size from the opened handle.
- [x] Child directories are reopened from the project-root capability through `open_relative_directory` rather than relying on an earlier directory-entry type snapshot.
- [ ] Runtime tests and platform-specific reparse-point behavior remain deferred to Đợt 6.


- [x] Search now skips non-UTF-8 directory-entry names instead of converting them lossily and then resolving a potentially different sibling; valid UTF-8 names are opened using the original `OsString`.


### Source audit follow-up — directory listing names (30/12/2026)

- [x] Hardened `workspace.list_directory` to skip non-UTF-8 entry names rather than returning a lossy path that could later resolve to a different sibling during a model-proposed operation.
- [x] The same original-name rule is now applied consistently by directory listing and text search.
- [x] Added a Unix regression test that creates a non-UTF-8 filename and verifies the listing omits it rather than returning a lossy path.
- [ ] Runtime and platform verification remain deferred to Đợt 6.

### Transition to Slice 2.2

- [x] Completed the current Slice 2.1 source audit without running tests/build, as requested.
- [ ] Slice 2.1 is not accepted yet: Windows replacement semantics, ACL behavior and the final hash-check-to-rename race remain explicit Đợt 6 gates.
- [ ] Begin Slice 2.2 implementation now: add project-scoped directory creation and file/folder move with per-action approval, no-follow parent traversal and destination conflict protection.


### Slice 2.2 implementation log (30/12/2026)

- [x] Added `workspace.create_directory` to the write-permission-filtered Agent tool catalog. It always requires explicit approval.
- [x] Proposal and execution both validate normalized project-relative paths and block sensitive locations.
- [x] Execution opens the existing parent through the project-root directory capability and creates exactly one directory level. It does not follow parent symlinks, create missing parents implicitly, or replace/merge an existing entry.
- [x] Updated permission revocation and atomic execution-claim checks so directory creation is treated as a write action.
- [x] Added Rust source regression coverage for successful creation, duplicate destination rejection and missing-parent rejection.
- [ ] Implement file/folder move and rename with destination collision protection before considering Slice 2.2 complete.
- [x] Add a dedicated approval impact preview for directory creation (exact target path, one-level-only behavior, existing-entry conflict behavior).
- [ ] Add approval/preview presentation for file/folder move after the safe native no-replace primitive is implemented.
- [ ] Keep all runtime and Windows checks deferred to Đợt 6.


### Slice 2.2 — no-clobber rename implementation (30/12/2026)

- [x] Reviewed the current `cap_std::fs::Dir::rename` contract: it follows replacement semantics, so a separate destination-exists check followed by this call is not race-safe.
- [x] Confirmed that a true no-replace rename must be one atomic OS operation. Linux has `renameat2(RENAME_NOREPLACE)`; Windows exposes handle-based `SetFileInformationByHandle` rename information with replacement disabled; the portable `std::fs::rename_noreplace` API is still nightly-only.
- [x] Implement Linux `renameat2(RENAME_NOREPLACE)` through `rustix`, using already-opened source/destination directory capabilities; unsupported kernel/filesystem errors fail closed.
- [x] Implement Windows source-handle rename: reopen the registered root through `NtCreateFile`, compare its volume/file ID with the existing `cap_std` capability, resolve parent directories one component at a time with `RootDirectory` + `FILE_OPEN_REPARSE_POINT`, open the source with `DELETE`, reject reparse points, and call `SetFileInformationByHandle(FileRenameInfo)` with replacement disabled.
- [x] Keep other operating systems fail-closed; the tool is omitted from their catalog.
- [x] Expose `workspace.move_entry` only on Linux/Windows, behind write permission and explicit approval. Both parent paths are opened capability-relative without following links; destination no-clobber is atomic.
- [x] Reject same-path moves, sensitive paths, symbolic links/reparse points, non-regular entries, and lexical moves into the source path/descendants. Destination parents must already exist; cross-volume moves fail rather than copy.
- [ ] Add regression coverage for existing destination, source/destination symlinks, cross-directory moves, same-path moves, directory self-descendant moves, and unsupported filesystem behavior; execute only in Đợt 6.

**Decision:** Do not implement a check-then-rename fallback or a hard-link-then-unlink workaround. The latter can race on the source entry and is not a safe general move primitive. Folder moves remain blocked until the native no-replace adapter is implemented. This is a source-design decision, not a test result.


#### Approval UX follow-up — directory creation

- Added a dedicated approval impact section for `workspace.create_directory` showing the requested relative target, the one-level-only behavior, the requirement that the parent already exists within the registered project, and the no-merge/no-overwrite conflict behavior.
- Added a source-level component regression case for these approval details. It has been authored but intentionally not executed; component test execution remains part of Đợt 6.
- File/folder move remains unavailable. The cross-platform adapter is still blocked on safely opening a rename-capable source handle under the existing capability boundary; do not expose move until that is solved for Windows and Unix.

- Added semantic journal presentation for `workspace.create_directory`: the action is categorized as a directory operation, titled “Create directory”, and reports success only when the native result explicitly confirms `created=true`, `kind=directory`, and `replacedExistingEntry=false`.
- Added a component-suite case covering the persisted directory-creation journal summary. Authored only; execution deferred to Đợt 6.


#### Windows capability-relative source-handle investigation (30/12/2026)

- [x] Confirmed that the Windows rename-by-handle path requires a source handle opened with `DELETE` access; the handle-based rename structure can target a destination directory handle and disable replacement.
- [x] Confirmed that `std::os::windows::fs::OpenOptionsExt::access_mode` can request custom desired access, but this extension belongs to `std::fs::OpenOptions` and is not exposed by the pinned `cap_std::fs::OpenOptions` API used by the workspace capability layer.
- [x] Rejected opening the source via `root_path.join(relative_path)` plus ordinary `CreateFileW`: resolving the path outside the directory capability would reintroduce parent-component replacement/reparse-point races.
- [ ] Investigate a native Windows relative-open adapter (for example `NtCreateFile` with `OBJECT_ATTRIBUTES.RootDirectory`, `FILE_OPEN_REPARSE_POINT` and narrowly scoped `DELETE` access). First prove the parent handle is a supported RootDirectory handle: Microsoft documents a directory handle obtained by a preceding `NtCreateFile` call, and does not establish that an arbitrary `cap_std`/Win32 handle is interchangeable. If necessary, create/reopen the directory chain through the native API from a trusted root handle without escaping the capability.
- [ ] Verify required Windows SDK bindings, trusted RootDirectory handle provenance, NTSTATUS-to-I/O error conversion, object-name encoding, directory-vs-file open flags, handle lifetime, and supported Windows/filesystem behavior before implementation.
- [ ] Keep move/rename unavailable until the Windows relative-open path and Unix `renameat2(RENAME_NOREPLACE)` path both satisfy the same capability and no-clobber contract.

**Current result:** Source implementation is present on Linux and Windows. The Windows adapter does not pass a `cap_std` handle as `RootDirectory`: it opens the canonical root with `NtCreateFile`, checks the returned handle's volume/file ID against the already-opened `cap_std` root, and builds the relative directory chain from that verified native handle. Linux inspects the source entry with `statat(..., SYMLINK_NOFOLLOW)` and then performs a single atomic `renameat2(RENAME_NOREPLACE)`; a hostile external writer can still race the source name between those two syscalls, but the rename never dereferences the entry and cannot escape the opened parent capabilities. Runtime and Windows compile verification remain deferred to Đợt 6.


#### Slice 2.2 — move approval and journal

- [x] Added an explicit approval impact preview with exact source and destination paths, source type restrictions, no-follow behavior, existing-destination conflict behavior and cross-volume failure behavior.
- [x] Added journal classification/title and success summary gated on the native result confirming `moved=true`, valid `kind`, and `replacedExistingEntry=false`.
- [x] Authored Rust regression coverage for file move, directory move, destination collision, descendant rejection and symlink rejection, plus component coverage for approval and journal presentation.
- [ ] Do not mark Slice 2.2 accepted until Đợt 6 compiles both target platforms and runs the Rust/component tests plus filesystem-specific manual checks.


### Slice 2.3 — recoverable delete and restore source implementation (30/12/2026)

- [x] Added \`workspace.delete_entry\` (write permission + explicit approval). It writes and syncs a unique recovery sidecar before moving the source into \`.xyloraq-trash/<uuid>.entry\` using the same atomic no-replace adapter; it never permanently unlinks user content.
- [x] Added \`workspace.list_trash\` (read permission, no approval), returning at most 100 validated recovery records whose entry still exists as a regular file or directory.
- [x] Added \`workspace.restore_entry\` (write permission + explicit approval). It restores only to the recorded original relative path and fails closed if the destination is occupied; stale sidecars after interrupted restore are ignored because the \`.entry\` object is absent.
- [x] The internal \`.xyloraq-trash\` directory is excluded from normal listings/searches and blocked as a user-supplied read/write/move/delete path. Reparse points and symlink entries are rejected by the shared move primitive.
- [x] Added Rust source regression coverage for file and directory recovery, destination collision, symlink rejection and direct access to the internal trash path; added journal/approval/recovery-list UI component coverage. Tests are authored only, not executed.
- [ ] Runtime crash-recovery, Windows, Linux and filesystem behavior remain Đợt 6 acceptance gates. No permanent-delete/purge tool is included in this slice.

### Slice 2.4 — Agent file-operation UX source implementation (30/12/2026)

- [x] Create-file approval previews the exact target, UTF-8 byte count, bounded proposed contents and create-new/no-overwrite behavior.
- [x] Move approval shows exact source/destination, source-type restrictions, parent requirements, no-follow and no-overwrite behavior.
- [x] Delete approval explains that the action is recoverable, identifies the exact path and states that restore fails safely on destination collision.
- [x] Restore approval shows the recovery ID and exact restore semantics (original path only; no overwrite).
- [x] Recovery-bin list results render a bounded human-readable list of path, type, deletion time and recovery ID, with guidance to request restore through the Agent approval flow.
- [x] Journal distinguishes file/folder move and recovery actions; success summaries are gated on structured native result fields rather than inferred from tool names.
- [x] Added component source regression cases for move approval/journal, delete/restore approval/journal and recovery-bin list rendering. Tests remain deferred to Đợt 6.
- [ ] Manual desktop interaction, keyboard/accessibility review and component tests remain Đợt 6 acceptance gates.

**Slice 2 source status:** 2.2, 2.3 and 2.4 have source implementation and authored regression coverage on this branch. They are not runtime-verified or accepted until Đợt 6. Linux source-name replacement by a concurrent external writer between no-follow stat and rename remains a documented integrity race; the rename operation itself is atomic no-replace and never follows the source entry. Windows handle adapter requires Windows compile/runtime verification; root-level source/destination paths are normalized to the project root before native relative-open.


## Windows-only implementation follow-up

- Windows path validation rejects DOS device aliases including extension variants, superscript COM/LPT aliases, CONIN$, CONOUT$, CLOCK$, and alternate data stream syntax.
- Recovery-bin capacity is enforced at 100 entries. List/delete/restore operations share an in-process mutex; full-bin deletion fails before touching the requested source.
- The native rename adapter uses handle-relative opens and a no-replace rename request; it does not fall back to path-based `std::fs::rename`.
- Linux/macOS implementation or verification is not part of this delivery scope.
- No tests, builds or CI were run during this implementation pass.

- Windows rename adapter now validates source leaf, destination leaf, and every opened parent component against the 255 UTF-16-code-unit component limit before native opens/rename; overlong names fail with a specific error rather than an opaque NTSTATUS/Win32 failure.

- Windows path validation now enforces the 255 UTF-16-code-unit limit per component for all workspace operations. Move/rename descendant checks compare path components case-insensitively on Windows, preventing case-variant paths from bypassing the directory self-descendant guard while still allowing same-depth case-only renames.

- Recovery UI now shows the number of listed items, warns when the 100-item capacity is reached, and provides a copy-ID action with success/failure feedback; restore still goes through the Agent's explicit approval flow.

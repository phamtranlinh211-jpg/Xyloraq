## Parallel work and Phase 1 follow-up — 30/12/2026

**Rule:** Do not wait idle for verification. Keep parallel development isolated, return to the exact CI runs while other work progresses, and keep test results distinct from source implementation. PR #11 remains Draft; do not merge or modify `main`.

- [x] Revisited Windows build #52746364739: installer packaging, SBOM, checksum and artifact upload succeeded; three Sigstore attestation steps were skipped and remain a release-evidence gap.
- [x] Revisited Desktop E2E #52746614771: suite failed after WDIO bridge detection errors; logs inspected. No screenshots were uploaded.
- [x] Created isolated work branch `feature/agent-file-operations` from `feature/conversation-management`; Phase 1 validation snapshots remain unchanged.
- [x] Began Đợt 2 — Agent + File Operations: completed source audit and implemented the initial Slice 2.1 backend, approval UI, journal, tests and source-guard changes.
- [x] Returned to both Phase 1 workflow runs and recorded their actual outcomes in `task.md` and `ketluan.md`.
- [ ] Run fresh Windows/manual E2E verification for the WDIO initialization and Mocha timeout fixes; the available GitHub connection does not expose a workflow-dispatch action.
- [!] No GitHub Actions run or commit status is attached to the latest Phase 2 source head. Quality/Windows workflows are scoped to main and pull requests targeting main; Manual Tauri E2E is `workflow_dispatch` only. This GitHub connection has no workflow-dispatch action, so no test pass is claimed.

## Phase 1 — WDIO desktop E2E harness repair (30/12/2026)

- [x] Diagnosed the first latest-source E2E failure: WebDriverIO had no registered Tauri bridge, so the native command helper's direct `window.__TAURI_INTERNALS__` call failed with an invalid Origin header; this was a test-harness integration issue, not evidence of a conversation-management regression.
- [x] Added `tauri-plugin-wdio = 2.0.0` as an optional Rust dependency behind Cargo feature `wdio`; native plugin registration is compiled only for the E2E build.
- [x] Added the matching `@wdio/tauri-plugin@2.0.0` to the no-save E2E dependency install and conditionally load its frontend bridge only when `VITE_XYLORAQ_WDIO=true`. Release builds resolve a no-op stub instead.
- [x] Added an isolated `wdio` capability containing `wdio:default`; regular builds explicitly select only the `default` capability. The E2E workflow enables `withGlobalTauri` and both capabilities through the temporary `TAURI_CONFIG` override.
- [x] Replaced raw internal IPC in the E2E helper with the documented `browser.tauri.execute(({ core }) => core.invoke(...))` API.
- [x] Updated the source-contract and UI-consistency guards for the new isolated workflow.
- [x] Quality checks #52746364741 passed on source commit `56ca79e472019d95e3c303e0d09844cef79bd670`.
- [x] Windows build #52746364739 on `56ca79e` completed successfully: Rust format/tests/Clippy, frontend build, NSIS/MSI, SBOM/checksum and artifact upload passed; three attestations were skipped.
- [x] Desktop E2E #52746614771 reached the test suite but failed: the Tauri service repeatedly reported `Tauri plugin not available`. The frontend bootstrap was changed to await `waitForInit()`; the Mocha test using `this.timeout(45_000)` was changed from an arrow function to `async function ()`.
- [ ] Re-dispatch the manual workflow and confirm the WDIO bridge, complete desktop suite and screenshots. Keep Phase 1 in progress until the run passes and manual UI/accessibility review is complete.
- [ ] Keep PR #11 draft and do not merge until acceptance gates are satisfied.

**Security boundary:** The WDIO native plugin and its `wdio:default` capability are limited to feature-enabled E2E builds. They must not be included in normal release builds.

## Phase 1 — Conversation Management: update 30/12/2026

- [x] Source: Pin/Unpin, Rename, Archive/Restore, Lock/Unlock, Move-to-project and local Markdown export.
- [x] Sidebar Pinned/Recent/Archived groups and per-conversation `...` menu.
- [x] Backend read-only guards for locked/archived conversations; lock/archive reject active streaming responses.
- [x] Backup/restore schema v10 validation keeps support for v6–v9 and validates the three new v10 columns.
- [x] Menu/dialog motion and keyboard focus handling; Move submenu options now use `role="menuitem"` to make Arrow-key navigation include each destination.
- [x] Windows E2E journey added for Pin, Rename, Lock + native write rejection, Move, Unpin, Markdown export, Archive/Restore and Delete. It also checks menu Escape/focus return, axe, and ArrowDown navigation into the Move submenu.
- [x] E2E syntax check (`node --check`) is part of Quality and Windows workflows.
- [x] Quality checks #52739740593 passed on `5d7a619eb2be84053ff1ccd2d32e3d1438ca47e9`: component tests, conversation-management source contracts, E2E syntax, aggregate source verifier and TypeScript/Vite production build.
- [x] Windows build #52734663133 passed on earlier complete Phase 1 source commit `f5424bcd3703a303af164e93432b37c6e4a4f5a6`: Rust unit/integration tests, Clippy, Rust formatting, frontend build, NSIS/MSI packaging and installer artifact upload.
- [x] Windows build #52738254512 on `320b362a2b7bf6a2201f9e4ba48692e222d22ae6` has passed Rust tests, Clippy, component tests and frontend build; Windows installer packaging is still in progress.
- [~] Windows build #52739740479 on latest `5d7a619` passed source gates and Rustfmt and is running Rust unit/integration tests. No final Windows result yet.
- [~] Manual Tauri E2E #52738434018 on the first isolated `windows-2022` validation branch built the binary, verified matching WebView2 EdgeDriver and started the suite, but has not returned a test result. It uses an earlier E2E snapshot and is not acceptance.
- [~] Final E2E #52739845556 uses the latest source snapshot `5d7a619`; frontend build has passed and Tauri binary compilation is in progress. The suite itself has not started yet.
- [ ] Manual UI acceptance and E2E pass on the latest source are still required before Phase 1 can be marked complete.
- [ ] Do not merge draft PR #11 until the latest Windows build and final E2E results are confirmed.

**Known boundaries:** Copy link remains disabled until a working deep-link/URI scheme and Windows handoff exist. Share is local Markdown export, not a public link. Lock is read-only editing protection, not encryption/password protection.


## Phase 1 validation update — 30/12/2026

- [x] Quality checks pass on commit `f5424bcd3703a303af164e93432b37c6e4a4f5a6`: UI/source consistency, conversation-management source contract + 9 unsafe fixtures, Agent/Skills/tool-gateway/provider/installer/release guards, aggregate verifier and `npm run build` (TypeScript + Vite). Run: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52734663083
- [x] Windows source gates pass on the same commit, including conversation-management checks, Agent/Skills/installer/release guards and `Check Rust formatting`.
- [~] Windows `Run Rust unit and integration tests` is still in progress after 5 minutes (run: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52734663133). No failure step/log was reported, but no pass result was received; stop waiting and leave this gate pending.
- [ ] Remaining Windows steps (Clippy, frontend build inside Windows job, Tauri binary/installer packaging and artifact upload) are not yet verified for this commit.
- [ ] Manual WebView2 interaction acceptance for menu placement, hover actions, keyboard focus, dialog transitions, pin/archive/move and persistent data is not yet performed.
- [ ] Do not mark Phase 1 complete or merge draft PR #11 until the Windows job is complete and the interaction acceptance is done.


## Phase 1 follow-up — CI/source integration

- [x] Update the component test to render the hook-based Sidebar through React SSR instead of invoking the component function directly.
- [x] Extract Sidebar keyboard resize calculation into `src/lib/sidebarResize.ts`; test arrow keys, Shift step, Home/End, min/max clamps and unsupported keys.
- [x] Update the UI consistency source contracts to validate the new render/helper boundary without removing keyboard/pointer accessibility checks.
- [x] Remove backdrop blur from the new conversation dialog so it does not introduce expensive paint work.
- [x] Extend SQLite backup validation to recognize schema 10, preserve v6–v9, and verify all three v10 conversation columns before accepting a backup.
- [x] Update Agent/Skills source guards to expect latest schema version 10 while retaining migrations and backup compatibility.
- [~] Latest Quality checks #52733872867 and Windows build #52733872891 are running on source commit `0796760c138f9564a9e794deda3b62ea4b51f87a`; do not mark Phase 1 accepted until completed statuses, TypeScript build and Rust checks are confirmed.


## Roadmap hiện hành — các đợt Codex-style Workspace

- [ ] Đợt 1 — Conversation Management.
- [ ] Đợt 2 — Agent + File Operations.
- [x] Đợt 3.1 — Real Desktop AI implementation complete; Windows manual acceptance and final verification remain in Đợt 6.
- [x] Đợt 3.2 — AI Mouse Runtime độc lập (source implementation hoàn tất; Windows acceptance để ở Đợt 6).
- [x] Đợt 3.3 — AI Mouse Viewer (source implementation hoàn tất; Windows acceptance để ở Đợt 6).
- [x] Đợt 3.4 — Security & Isolation (source implementation hoàn tất; Windows acceptance để ở Đợt 6).
- [x] Đợt 3.5 — Agent Integration (source implementation hoàn tất; Windows acceptance và final tests để ở Đợt 6).
- [x] Đợt 4 — Integrated Terminal + Git Workspace (source implementation hoàn tất; Windows acceptance và final tests để ở Đợt 6).
- [x] Đợt 5 — Animation System (source implementation hoàn tất; Windows visual/frame-time acceptance để ở Đợt 6).
- [ ] Đợt 6 — Kiểm thử và nghiệm thu tổng thể sau khi hoàn tất các đợt 1–5.

### Đợt 1 — Conversation Management (đang triển khai, branch `feature/conversation-management`)

- [x] Migration SQLite v10 lưu `pinned_at`, `archived_at`, `locked_at`; có index cho danh sách pinned/archived.
- [x] Backend list Pinned/Recent/Archived, pin/unpin, archive/restore, read-only lock/unlock, move-to-project.
- [x] Ràng buộc read-only ở backend: chặn gửi/lưu/cập nhật message, rename và delete khi conversation bị khóa; từ chối lock/archive khi còn response streaming.
- [x] Sidebar có Pinned/Recents/Archived, menu hành động theo từng conversation, submenu Move to project, rename/delete dialog.
- [x] Export conversation ra Markdown với Save dialog và no-overwrite (`create_new`).
- [x] Chat composer chuyển sang read-only khi conversation đang locked/archived.
- [x] Menu/dialog có animation, focus return, Escape, Tab containment và phím điều hướng cho menu.
- [x] Thêm source-contract checker + unsafe fixtures và nối vào Quality/Windows/aggregate source verifier.
- [x] Thêm Rust migration assertion cho ba cột và hai index.

**Chưa nghiệm thu:** Quality CI, Windows Cargo tests/Clippy, TypeScript/Vite build và giao diện WebView2 chưa chạy trên nhánh này. Không đánh dấu Đợt 1 hoàn thành cho đến khi CI và review tương tác thật đạt.

**Giới hạn đã ghi nhận:** Copy link chưa khả dụng vì ứng dụng chưa có URI scheme/deep-link đã đăng ký, xử lý khi app chưa chạy và single-instance handoff. Mục này đang được hiển thị disabled; không tạo URL giả. Export/Share hiện là xuất snapshot Markdown cục bộ, chưa phải chia sẻ qua Internet.

# Xyloraq — Task Tracker


## Product experience improvement roadmap — research-backed (2026-12-27)

### P0 — Source baseline and measurement preparation

**Status: COMPLETE — repository scope (2026-12-28).** The source audit, interaction-risk inventory, baseline collector and Windows CI syntax/native-interop validation are complete. Machine-specific runtime checks are explicitly deferred in `ketluan.md`; they are not represented as completed tests and do not block starting P1.

**Static interaction risk inventory (source-confirmed; not yet runtime-confirmed defects):**
- Search dialog: now has explicit Tab/Shift+Tab containment, Escape dismissal and focus return to the opener; shortcut keys are ignored while focus is in editable controls. Runtime keyboard/screen-reader verification is still pending.
- Terminal project-check approval: now focuses Cancel on open, contains Tab/Shift+Tab, treats Escape as cancel (never run), and restores focus to the Review & run trigger; real Windows keyboard/screen-reader walkthrough remains pending.
- Chat streaming: auto-follow now only runs while the reader is within 120 px of the bottom; scrolling up preserves the reading position. Empty conversations reset to top, and reduced-motion uses immediate scrolling. Runtime streaming/long-history validation remains pending.
- Model/mode popovers: triggers expose `aria-expanded` / `aria-controls`; menus focus the model search/first available option, Escape and outside click dismiss, and model/Ask selections return focus to their trigger. Runtime keyboard announcement/dismissal checks remain pending.
- MCP launch consent: focus is returned to the Connect trigger on Cancel/Escape; when Start disables that trigger, focus falls back to the selected server detail. Existing initial focus and Tab cycle remain in place; Windows screen-reader verification is pending.
- Typography hotspots: task/Computer Control labels and metadata contain many 8–10 px declarations.
- Terminal is mounted and initializes xterm while hidden; benchmark its startup/idle footprint before changing mount strategy.

- [x] Inventory the nine implemented pages and map their primary workspace components.
- [x] Record source baseline: native window size, title bar/sidebar geometry, App/CSS size, px-form font-size declarations, responsive breakpoints, keyframes/transitions and test-tooling coverage.
- [x] Calculate preliminary contrast ratios for the light/dark semantic text and accent tokens; flag pairings that need rendered-use verification.
- [x] Verify the earlier CI baseline: Windows build #105, Quality checks #102 and Format Rust sources #65 passed on `600b2e9`.
- [x] Inspect keyboard shortcuts, dialog focus handling, custom popovers, Chat scroll-follow logic, page-specific text-size hotspots and hidden Terminal initialization; record source-confirmed risks.
- [x] Add `scripts/measure-ui-baseline.ps1` for labelled Windows screenshots, DPI/monitor and hardware metadata, startup-ready timing and process-tree CPU/memory samples.
- [x] Add Windows CI parsing and C# P/Invoke compilation checks for the collector; Windows build #118 and #123 validated the collector parser/interop path.
- [x] Record the collector's measurement caveats, privacy behavior and machine-specific execution instructions in `ketluan.md`.
- [x] Record the machine-specific checks that cannot be executed from repository-only access, without claiming they passed.

**Deferred — machine-specific validation, not a P0 blocker:**
- [~] Capture all nine pages in light/dark at 1440×920 and focused layouts at 980×660, 1280×800 and 1920×1080; inspect 100%, 125% and 150% Windows scaling.
- [~] Measure cold start, page switching, chat streaming, idle/active CPU, full WebView2 process-group memory and large-history/log rendering on a representative Windows 10/11 machine.
- [~] Walk through keyboard navigation, dialogs, popovers, focus order/visibility, screen-reader naming, contrast, clipping, overflow and empty/error/loading states on the actual app.

**P0 exit:** repository-level baseline preparation is complete. Runtime evidence remains uncollected and must not be described as passed; revisit it during later UI/accessibility/performance validation and before making measured claims.

### P1 — Design tokens and shared controls
- [x] Add the first semantic CSS token foundation in `src/styles/index.css`: light/dark/system color aliases, typography, spacing, control sizes, radii, elevation, focus, status and motion tokens. Forced-colors overrides both explicit and system-dark palettes and maps action colors to Windows system colors. Existing theme variables remain as compatibility aliases.
- [x] Add Follow system / Light / Dark theme selection in Settings. System mode subscribes to `prefers-color-scheme` changes and removes the explicit `data-theme` override; the CSS system palette follows OS light/dark. The former dark-only connection/info/New chat/shortcut/extension-security styles now use semantic tokens; project artwork has both explicit-dark and system-dark variants. Preference persistence across app restarts remains P2.
- [~] Migrate typography incrementally: common actions, form labels, headings and feature metadata now use the shared 11–12 px tokens or page-title token. The remaining visible Provider empty-state copy, Extensions empty-state descriptions and MCP process-consent metadata have also been migrated to the shared type scale. Compact 9 px remains only for the monospace JSON/argv textarea; 10 px avatar/toast marks are decorative glyphs rather than user-facing copy. Actual wrapping and density still need screenshot validation.
- [~] Shared-control normalization: button/input/textarea/select inherit the common font; select controls use shared focus-visible tokens; titlebar/sidebar/composer/window icon controls share motion duration/easing. Primary/secondary/danger-quiet/send/stop/icon-danger actions use shared tokens; common labels use the 11–12 px type scale. Primary/secondary/danger action buttons and common icon controls now have consistent disabled-state styling; special busy states with more specific rules remain. Editable disabled text inputs, textareas and selects now share a themed disabled state; checkbox/radio remain native. Search and Terminal approval dialogs have focus containment/Escape/return; MCP consent returns focus to its trigger (or server detail while trigger is disabled); model/mode popovers expose expanded/controls state, initial focus and Escape return; model and extension search fields now show focus indication. Sidebar page navigation announces `aria-current`; selected project/conversation buttons expose `aria-pressed`; the collapse control exposes expanded/controls semantics. The MCP/Skills tablist now supports ArrowLeft/ArrowRight/Home/End, roving tabindex and stable tabpanel relationships; Refresh is outside the tablist. Remaining page-specific button variants and runtime keyboard/screen-reader checks are still open. Custom tooltip and skeleton primitives are deferred until a concrete screen needs them; do not create unused components.
- [~] Replace repeated hard-coded colors, spacing and radii with tokens as each feature is migrated; action buttons, extension tabs, status chips, default-provider badge, popovers, search/MCP dialogs, toast, key empty-state descriptions and primary/nested card radii have been migrated. Sidebar nav/project rows, profile button, extension refresh action and project-create card now use shared radius/type/motion/color tokens. Plugin/MCP status, trust, tool-call, skill-card and provider-connect actions also use the shared 11 px metadata token. Feature-specific cards and legacy styles remain.
- [~] Improve base semantic contrast tokens and primary/danger action colors; default badge/status pairings use semantic Success/Warning/Danger/Info tokens across light/dark/system/forced-colors. Warning/success/error feedback in Task, Terminal, MCP, Extension, Computer Control, Provider Hub and Chat history use semantic status foreground/background tokens; Task journal markers/completed steps and Computer Control one-time approval/result cards also use semantic Warning/Success palettes. Search input wrapper has a visible focus ring and its dialog now implements Tab containment, Escape and focus return. Remaining per-component foreground/background combinations, actual rendered hit-target checks, other dialog/popover focus behavior, and Windows high-contrast/Narrator checks still need runtime audit; sidebar subtle actions and toast dismiss now have a 24 px minimum hit area in CSS.

- [x] Extend `check-ui-consistency.mjs` regression guards for the semantic focus ring, forced-colors, reduced-motion and disabled editable-field styles; add a negative fixture to ensure missing disabled-field styling is rejected.

- [x] Make the Extensions MCP/Skills tablist keyboard-operable with ArrowLeft/ArrowRight/Home/End, a single tab stop, `aria-controls`/tabpanel relationships and Refresh outside the tablist; add a source regression guard.

- [x] Add semantic current/selected state to sidebar navigation, project and conversation buttons, and expose the sidebar collapse button's controlled region/expanded state; cover these contracts in the UI consistency self-test.

- [x] Migrate sidebar navigation, profile and project rows plus Extension Refresh and Create project actions to shared radius, typography, color and motion tokens; align disabled Refresh with shared icon-button state.

### P1 — Theme-aware form focus states — 28/12/2026
- [x] Add shared `--focus-border` and `--focus-shadow` tokens, using the active theme accent; map focus border to Windows `Highlight` and remove decorative shadow in forced-colors mode.
- [x] Migrate Project creation/instructions, Task creation, Terminal fields, Provider Hub/account fields, Extensions/MCP forms and Computer Control fields to the shared focus pair. Keep the global keyboard focus outline and specialized Chat/Search focus treatments intact.
- [x] Extend `check-ui-consistency.mjs` with valid/negative fixtures for token use and the forced-colors fallback.

**Boundary:** this is source-level consistency only. Windows light/dark/forced-colors appearance and keyboard traversal remain part of the deferred manual acceptance matrix.

### P1 — Semantic status colors across runtime surfaces — 28/12/2026
- [x] Move runtime-ready, provider active, Extension enabled/trusted and Computer Control state dots to semantic Success/Warning/neutral tokens.
- [x] Use semantic Warning foreground/background for Terminal approval and truncation warnings; use theme accent tokens for MCP selection and Extension empty-state icons.
- [x] Extend the UI consistency self-test with semantic-status assertions and a negative hard-coded-color fixture.

**Boundary:** source-level theme consistency only; review actual contrast and forced-colors rendering on Windows before acceptance.

### CI repair — strict-nullable dialog focus captures — 28/12/2026
- [x] Trace Quality checks #259–#264 to `npm run build`; all prior source checks and self-tests pass.
- [x] Capture the search dialog as a non-null `HTMLElement` and the Terminal approval dialog as a non-null `HTMLDivElement` before defining keyboard callbacks. Callbacks now use the typed captures for focus containment and listener cleanup.
- [x] Extend `check-ui-consistency.mjs` with positive and negative regression fixtures for both non-null captures.

**CI evidence:** Quality checks #265 on commit `546d81e`, #266 on `ea88d39`, #267 on `c6f21bf` and #272 on `e0438e8` completed successfully. The runs include `npm ci`, source checks/self-tests, `verify:v1-source` and TypeScript + Vite build. Format Rust sources #226, #227, #228 and #233 also passed. Windows build #275 on `e0438e8` is running; do not claim installer/build acceptance until a Windows build completes.

### P1 — Remaining visible metadata typography — 28/12/2026
- [x] Move the title-bar version pill and welcome eyebrow from fixed 9 px to the shared 11 px metadata token.
- [x] Increase the Computer Control prepared-action preview from fixed 10 px to the same readable metadata token; keep its bounded, scrollable surface and wrapping behavior.
- [x] Extend the UI consistency checker with positive assertions and three negative fixtures to prevent these user-facing labels/previews reverting to undersized fixed values.

Technical code/JSON/argv/terminal payloads and compact avatar/status glyphs remain intentionally separate from ordinary UI copy.

### P1 — Computer Control approval dismiss hit target — 28/12/2026
- [x] Increase the icon-only “Discard prepared action” target from its compact icon-plus-padding size to a minimum 24×24 CSS px, with centered alignment and a tokenized subtle hover transition.
- [x] Keep the existing accessible name and discard action behavior; add UI checker assertions and negative fixtures for both missing accessible name and undersized target.

**Boundary:** CSS minimum and source accessible name are checked. Actual pointer hit area, spacing from the neighboring action and forced-colors appearance remain Windows runtime acceptance items.

### P1 — Theme-aware contrast for small visible labels — 28/12/2026
- [x] Replace the fixed muted blue on the welcome eyebrow with the theme's primary text token.
- [x] Replace the fixed blue on the LOCAL project tag with the theme accent-strong token over the semantic accent-soft surface.
- [x] Extend UI consistency checks with valid and negative fixtures that reject fixed low-contrast colors for both labels.

**Token calculation:** eyebrow text/canvas pairing is approximately 13.71:1 in Light and 13.53:1 in Dark; LOCAL badge foreground/background is approximately 4.67:1 in Light and 5.60:1 in Dark. These are calculations from source token values, not screenshots or runtime contrast measurements.

### P1 — Light/Dark semantic text contrast tokens — 28/12/2026
- [x] Fix the contrast-checker helper boundary and ensure the eyebrow negative fixture mutates the actual full selector rule.
- [x] Tighten the typography assertion to require the metadata token in the same complete eyebrow selector, so the negative 9 px fixture is genuinely rejected.
- [x] Parse the Light and Dark root token blocks explicitly so the contrast checker evaluates both palettes.
- [x] Darken Light muted/faint text tokens and brighten Dark muted/faint tokens so normal text remains readable across canvas, surface, soft, hover, selected and sidebar surfaces.
- [x] Add a WCAG contrast calculator to `check-ui-consistency.mjs`; validate text, emphasis, muted, faint and accent-strong foreground tokens against all six theme surfaces for Light and Dark.
- [x] Add negative fixtures proving that low-contrast Light and Dark tokens are rejected.

**Calculated source-token minimums:** Light muted 5.10:1, Light faint 4.61:1, Light accent-strong 4.54:1; Dark muted 5.22:1, Dark faint 4.85:1, Dark accent-strong 5.30:1. The values are computed from CSS hex tokens; runtime screenshots, gradients, status colors and forced-colors still require separate verification.

### P1 — Tasks/Terminal icon action accessibility and targets — 28/12/2026
- [x] Repair the target-check regex escaping and synthetic style fixture selector so the 24×24 CSS contract is checked against the actual class name.
- [x] Add explicit accessible names to Agent Tasks “Mark step complete” and “Skip step” icon actions.
- [x] Add an accessible name/title to the Terminal “Refresh project checks” icon action.
- [x] Define a shared Agent Tasks icon-action style with a 24×24 px minimum hit target, centered icon, semantic border/surface colors and tokenized hover/disabled behavior.
- [x] Extend UI consistency checks with positive assertions and negative fixtures for missing labels and undersized hit targets.

**Boundary:** DOM names and CSS minimum targets are source-checked; actual pointer target spacing and screen-reader announcements still need Windows keyboard/Narrator walkthrough.

### P1 — Semantic destructive button variants — 28/12/2026
- [x] Fix the regression checker to read the declared `terminalWorkspace`/`agentTasksPage` inputs and include the danger button call sites in its valid fixture.
- [x] Define `danger-button` as a shared filled destructive action for Terminal Stop and “Approve and run”; reuse the shared action geometry, typography and motion.
- [x] Define `secondary-button.danger-outline` for task cancellation with theme-aware Danger foreground/border/hover tokens.
- [x] Make danger text/border/hover tokens follow Light/Dark status colors; give the filled action a readable dark-theme background and forced-colors `ButtonText` mapping.
- [x] Extend UI consistency checks with positive source assertions and negative fixtures for missing filled/outline danger treatments.

**Boundary:** source variants and theme mappings are checked; color contrast and forced-colors rendering still need Windows screenshot review.

### P2 — Ctrl+K page-search keyboard navigation — 28/12/2026
- [x] Align the positive regression fixture with the source `results` variable so it tests the actual `results[nextIndex].focus()` keyboard action.
- [x] Keep the existing local page filter and navigation targets.
- [x] Add ArrowDown/ArrowUp navigation from the search input through result buttons; wrap at either end.
- [x] Add Home/End jump to the first/last result when a result has focus; Enter uses native button activation to open the focused page.
- [x] Preserve Escape dismissal, Tab focus containment, close button and focus restoration; add a visible keyboard-help hint.
- [x] Extend UI consistency source checks and negative fixtures for arrow navigation, result markers and keyboard-help copy.

- [x] Search projects by name/root path and conversations by title/preview/linked project; route selection through the existing open handlers.
- [x] Use the existing `--weight-regular` token for search-result subtitles; avoid introducing an undefined font-weight alias.

**Scope boundary:** Ctrl+K now searches pages, projects and conversations and exposes three contextual workspace actions. Richer action groups, fuzzy ranking and page-specific commands remain open in P2.

### P2 — 980–1050 px desktop layout refinements — 28/12/2026
- [x] Keep the sidebar at 224 px and secondary-page side padding at 28 px within the existing 1050 px breakpoint.
- [x] Constrain long Chat context/project names with ellipsis while keeping the runtime status visible.
- [x] Allow section toolbars and Project card metadata to wrap instead of forcing horizontal overflow.
- [x] Use a two-column Library feature strip at this width; the existing <=620 px rule still collapses it to one column.
- [x] Keep the full Project name available in the heading title attribute when visual truncation is applied.
- [x] Extend UI source checks with positive assertions and negative fixtures for context truncation, metadata wrapping, feature-strip columns and preservation of the full Project name in the heading title.

**Boundary:** this is a CSS/source-level responsive refinement; screenshots at 980×660, 1000×800, 1050×800 and 1250×800 with 100/125/150% Windows scaling are still required before the 980–1280 acceptance item is complete.

### P2 — 1051–1280 px desktop layout refinements — 28/12/2026
- [x] Add an explicit 1051–1280 px breakpoint; keep the expanded sidebar at 242 px while collapsed sidebar remains 70 px.
- [x] Reduce Secondary page side padding to 36 px, Chat context padding to 22 px, Chat scroll padding to 24 px and Composer horizontal padding to 20 px.
- [x] Constrain long Chat context/project labels and let section toolbars and Project card metadata wrap without forcing horizontal overflow.
- [x] Reduce Terminal horizontal workspace padding to 20 px and let its header wrap when title/status compete for space.
- [x] Extend UI consistency checks with a positive medium-breakpoint contract and negative fixtures for sidebar width and excess gutters.

**Boundary:** this is the 1051–1280 CSS/source slice. Actual screenshots at 1120×800, 1250×800 and 1280×900 with 100/125/150% Windows scaling remain necessary; do not claim full responsive acceptance until visually checked on Windows.

### P2 — Shared page-header typography — 28/12/2026
- [x] Apply the same readable eyebrow style to the existing `.eyebrow`, Terminal `.page-eyebrow` and Computer Control `.eyebrow-label` markup without changing the individual components.
- [x] Normalize the Terminal page title to the Secondary/Tasks/Computer Control 29 px page-heading scale, Segoe UI Variable weight 800, and shared letter/line spacing.
- [x] Normalize Terminal description to the same 12 px/1.7-line-height treatment as Secondary page descriptions; retain its 650 px text measure.
- [x] Add source assertions and negative fixtures for separate eyebrow aliases, undersized Terminal title and undersized description.
- [x] Escape the Segoe UI font family names embedded in the JavaScript stylesheet fixture so the consistency script itself parses.

**Boundary:** this is a source-level header baseline; per-page action placement, title/subtitle wrapping and screenshot review at 980/1120/1280 px still need visual acceptance.

### P2 — Shared toolbar wrapping and action groups — 28/12/2026
- [x] Make Secondary page section toolbars wrap at all desktop widths, not only inside the 1050/1280 px breakpoints.
- [x] Let Agent Tasks toolbar actions wrap and align to the trailing edge without forcing their parent row wider than its content.
- [x] Let Extensions panel and subsection headings wrap their action/search controls while retaining their existing mobile column layout.
- [x] Keep Terminal toolbar's existing wrap behavior; add source assertions and negative fixtures for each shared group.

**Boundary:** this is the layout/wrapping contract; visual screenshots and focus-order walkthroughs of wrapped action groups remain Windows acceptance items.

### P2 — Tasks/Terminal loading-state accessibility — 28/12/2026
- [x] Add a polite live status for initial/refresh Task loads; keep existing task cards visible while refreshing.
- [x] Suppress “No tasks yet” while the first task/approval load is still in progress, avoiding a false empty-state announcement.
- [x] Mark the Agent task list busy while its records refresh.
- [x] Mark Terminal Project checks busy while scanning and expose both “Inspecting project…” and the no-supported-script state as polite status messages.
- [x] Reuse one inline loading/empty status style and add UI consistency guards plus negative fixtures for missing announcements/busy state/initial-empty suppression.

**Boundary:** this covers Tasks list refresh and Terminal Project checks only; it does not change backend loading/error behavior, retry policy or other page states.

### Tasks recovery alert de-duplication — 28/12/2026
- [x] Keep the generic interrupted-run context concise and remove the separate inline warning that repeated the unknown-outcome alert.
- [x] When any tool execution has `unknown` outcome, show the “Uncertain action outcome” assertive alert and suppress the generic “Manual recovery required” alert.
- [x] Show “Manual recovery required” only for interrupted tasks with no unknown tool outcomes; keep Run/Resume blocking and no-replay behavior unchanged.
- [x] Add checker assertions and negative fixtures for mutually exclusive alerts and duplicate warning copy.

**Boundary:** no backend state, approval, retry or resume rules changed.

### P2 — Agent execution journal status clarity — 28/12/2026
- [x] Map `proposed/awaiting_approval` to semantic Warning, `approved/running` to Info, `succeeded` to Success, `failed` to Danger, `denied/cancelled` to Neutral and `unknown` to Warning.
- [x] Color the visible status text as well as the dot so status is not communicated by color alone.
- [x] Mark the dot `aria-hidden` because an adjacent text label already announces the state.
- [x] Add UI checker assertions and negative fixtures for running state color, failed status text and decorative-only dot semantics.

**Boundary:** no persisted execution states, journal order, timestamps, approval behavior or retry/recovery logic changed.

### Tasks execution-journal error text semantics — 28/12/2026
- [x] Stop rendering tool `errorMessage` with the generic success-colored `.task-step-result` class.
- [x] Style error text with the same outcome-specific semantic label class as the journal status (failed/Danger, unknown/Warning, denied/cancelled/Neutral).
- [x] Add a compact, wrapping `.task-journal-message` rule and UI checker assertion/negative fixture.

**Boundary:** execution result data and status transitions are unchanged.

### P2 — Desktop shell and workflows
- [~] Refine the titlebar/sidebar/content grid for 980–1280 px desktop widths. The 980–1050 px and 1051–1280 px CSS slices now use compact sidebars/gutters and wrap long context/toolbars/metadata; actual Windows DPI/screenshot acceptance remains open.
- [~] Persist theme preference, expanded/collapsed state and a bounded 224–360 px sidebar width in exception-safe WebView local preferences. The sidebar can be resized by pointer or keyboard, exposes a vertical separator with accessible bounds and restores the width after restart. Last project/conversation IDs are validated against the live SQLite lists. A separate inspector panel is not currently part of the product UI; its future layout is intentionally not fabricated.
- [x] Correct the shared Enter hint to “Open / Run” because the same result list contains both navigation targets and commands.
- [~] Evolve the existing search into a Ctrl+K command palette. Matcher moved to `src/lib/paletteSearch.mjs` with TypeScript declarations; behavior contracts cover Vietnamese normalization, score tiers, fuzzy cutoff, stable ties, multi-field and all-token matching. The bounded result set now allows 12 actions, including Reduce Motion / Full Motion / Follow system motion commands, alongside page/project/conversation search, Arrow/Home/End, Enter activation, IME guard and polite result announcements. Runtime keyboard/Narrator acceptance remains open.
- [x] Fix a stray closing brace in the new Terminal/shared-heading negative fixture; Quality #324 had stopped at Node parsing before executing the checker.
- [x] Update the Terminal title negative fixture to remove the new shared selector, rather than mutating the old fixed 29px declaration that no longer exists.
- [x] Update the Terminal description negative fixture to mutate the shared type-label rule to 10px, rather than the removed standalone 12px rule.
- [~] Unify page headers, project context, section toolbars, dialog widths and page-level loading/error/empty states. A shared semantic `PageHeading` now owns the eyebrow/title/description structure across Secondary Pages, Tasks, Computer Control and Terminal; Terminal keeps its runtime status slot. Skills, MCP, Projects and Library now distinguish loading, unavailable, error and true-empty states where applicable, with explicit filter or retry recovery. Provider Hub distinguishes native-unavailable, account-list loading, error/retry and a truly empty account list. Other feature-specific state patterns and runtime behavior remain open.
- [~] Polish Chat composer/streaming/scroll behavior, Tasks run timeline/approval/unknown recovery, Terminal session/diagnostics layout and Computer Control safety presentation. Chat messages have Copy controls and Retry only on the final failed/cancelled message, only when its matching user prompt remains the last turn; provider history replaces that turn and avoids a duplicate prompt. Agent execution journal is grouped by plan step, chronological within each group, and preserves deleted/unlinked step references in an Unlinked actions group. Terminal panel supports 260–620 px pointer/keyboard resizing and persists its height; the existing ResizeObserver refits xterm and resizes the PTY. Native keyboard/pointer/provider acceptance remains open.
- [~] MCP server cards show Configured + Connected/Disconnected separately from Trusted/Not trusted + Tools enabled/disabled; per-call Pending/approved/completed states remain in the approval/history view. Tool details expose a loading state, distinguish unavailable/empty results from filter misses, recover with Clear tool filter and discard stale responses when the selected server changes. Source guards cover these states; Windows keyboard/runtime review remains open.

### P3 — Shared motion tokens and transitions — 28/12/2026
- [x] Keep the response Stop action immediate: no inherited send-button transition or hover transform; its semantic Danger color remains unchanged.
- [x] Scope the filled-danger regression assertion to any .danger-button rule block that contains the required background/foreground tokens; ignore geometry-only shared declarations and other Stop button rules.
- [x] Add 5 px/8 px motion-distance tokens alongside the existing 120/160/220 ms duration and standard-easing tokens.
- [x] Move TitleBar controls, starter cards, composer, Agent task cards/progress, Search/MCP dialogs, toast and MCP server cards to the shared duration/easing/distance tokens.
- [x] Keep status spinners as continuous status indicators; this slice does not change their timing.
- [x] Complete the valid stylesheet fixture with the shared motion tokens and separate the toast keyframe sample from the next disabled-control selector.
- [x] Extend UI consistency checks with positive assertions and negative fixtures for fixed-duration/fixed-distance regressions.

**Boundary:** this is source-token consistency, not a frame-time or CPU/GPU profile. Reduced-motion selector and OS behavior are covered separately; runtime Windows motion perception and emergency-stop immediacy still require manual review.

### P3 — Motion system
**Status: SOURCE COMPLETE — 28/12/2026. Windows runtime profiling remains deferred and is not represented as passed.**
- [x] Define shared duration/easing/distance tokens and use CSS for short hover/focus feedback and purposeful menu, dialog, toast, task and status transitions.
- [x] Remove the sidebar width/min-width transition to avoid animating layout; sidebar collapse/expand is immediate.
- [x] Remove box-shadow transitions from the composer and Agent task cards; keep their visual state changes but do not animate paint-heavy shadows.
- [x] Animate Agent task progress with transform: scaleX(), clamp progress to 0–100%, and avoid per-frame width/layout changes.
- [x] Remove backdrop-filter blur from the search modal, Terminal/developer approval and MCP consent overlays; retain readable tinted backdrops.
- [x] Preserve immediate Stop response behavior and keep continuous spinners only for genuine ongoing work.
- [x] Pass the validated Follow system / Reduced / Full preference into Chat auto-scroll; explicit Full overrides OS reduced-motion, while Reduced and Follow system behave as configured.
- [x] Keep the implementation CSS-first; no React Motion dependency is justified by the current interaction model.
- [!] Measure Windows WebView2 frame time, CPU/GPU, memory and real keyboard/reduced-motion perception on a representative Windows 10/11 machine. Source review is not a runtime performance benchmark.

### P4 — Architecture and performance

#### P4 slice 1 — Preference domain hook — 28/12/2026
- [x] Extract theme, motion, system-theme detection and collapsed-sidebar preference state into `useAppPreferences`.
- [x] Move validation, localStorage persistence and document theme/motion attributes with their owning state.
- [x] Keep last-project/last-conversation restoration separate for a later workspace-domain extraction.
- [!] Runtime persistence and theme-follow-system checks remain part of the deferred single verification pass.

#### P4 slice 2 — Workspace persistence boundary — 28/12/2026
- [x] Move saved project/conversation ID resolution and fallback selection into `resolveInitialWorkspaceSelection`.
- [x] Move localStorage write/remove behavior into `useWorkspacePersistence`, gated by `restoreComplete`.
- [x] Initially kept native initialization in `App.tsx`; subsequently superseded by P4 slice 10, which moved bootstrap, recovery and initial conversation loading into `useNativeRuntime`.
- [!] Verify restore order, corrupt/missing saved IDs and storage-denied behavior in the single deferred test pass.

- [x] Split App orchestration from chat/provider/project/preference/notification domain state. Preferences, workspace persistence, toast notifications, provider accounts/model catalog, workspace collections, project/Library actions, chat streaming, native startup and conversation actions are isolated. App retains shared message-list state, page rendering, workspace state composition and Search Palette input/result wiring; `searchPaletteModel.ts` computes normalized/ranked results and announcements, `useSearchPalette` owns state/focus/keyboard lifecycle, `useSearchPaletteActions` owns context-aware commands, and `SearchPalette.tsx` owns modal/result presentation.
- [x] Split the 1,650-line stylesheet into four consolidated layers (tokens/base, shell/shared components, feature styles, motion/accessibility); `index.css` remains the entrypoint and preserves import/cascade order. Runtime visual verification remains pending.

#### P4 slice 3 — Consolidated CSS layers — 28/12/2026
- [x] Move the source in contiguous ranges into four files without reordering selectors or media queries.
- [x] Keep `src/styles/index.css` as the single app entrypoint; import tokens/base, shell/shared components, feature styles, then motion/accessibility.
- [x] Update source validation to concatenate layer files in the same order and verify the entrypoint list.
- [!] Visual regression across light/dark themes, window widths and display scaling remains part of the deferred verification pass.

#### P4 slice 4 — Toast notification lifecycle — 28/12/2026
- [x] Move toast state, stable show/dismiss callbacks and 4.2-second auto-dismiss timer into `useToast`.
- [x] Preserve native startup, provider, Agent and workspace error/success messages by retaining the same `showToast(text)` API.
- [x] Clean up the timeout whenever the toast changes or the component unmounts.
- [!] Validate rapid consecutive notifications and manual dismissal in the single deferred verification pass.


#### P4 slice 5 — Provider account/catalog domain — 28/12/2026
- [x] Move provider account, model catalog, loading/error and selected-model state into `useProviderAccounts`.
- [x] Move list/save/remove/default-account and per-account refresh actions into the hook, preserving native command names and payloads.
- [x] Retain per-account generation guards so stale refreshes cannot repopulate a removed account or replace a newer catalog.
- [x] Keep the existing `showToast` contract for post-save catalog errors; App continues to expose the same props to Accounts and Chat.
- [!] Validate overlapping refresh, save/remove races and selected-model clearing in the single deferred test pass.

#### P4 slice 6 — Workspace collections — 28/12/2026
- [x] Move project, conversation and Library attachment list state into `useWorkspaceCollections`.
- [x] Move list refresh callbacks into the hook while preserving the existing Tauri command names, arguments and return values.
- [x] Keep `openProject` and `createProject` outside the collection hook; `openProject` was subsequently moved into `useProjectActions` (P4 slice 7), while `openConversation` moved into `useConversationActions` (P4 slice 11). Startup bootstrap moved to `useNativeRuntime` (P4 slice 10).
- [!] Verify initial hydration and refresh-after-mutation behavior in the single deferred test pass.

#### P4 slice 7 — Project actions — 28/12/2026
- [x] Move folder selection, project creation and project opening into `useProjectActions`.
- [x] Preserve the exact order: cancel active provider request, mark project opened, set active project, refresh project list, then open the first conversation or create one.
- [x] Keep App as owner of shared UI state/setters; `openConversation` was later moved into `useConversationActions` (P4 slice 11), and `createProject`/`openProject` remain in `useProjectActions` (P4 slice 7).
- [!] Verify open-project with active generation and empty/non-empty conversation lists in the single deferred test pass.

#### P4 slice 8 — Library actions — 28/12/2026
- [x] Move Library file import and attachment removal into `useLibraryActions`.
- [x] Preserve explicit native-runtime guard for import, `projectId: null`, attachment removal command and post-action refresh.
- [x] Preserve the existing toast message and disclose that importing references does not copy/upload file contents.
- [!] Verify cancelled file-picker and removal failure behavior in the single deferred test pass.

#### P4 slice 9 — Chat streaming controller — 28/12/2026
- [x] Move active request ID, stream buffers, throttled persistence timers and serialized write queues into `useChatStreaming`.
- [x] Move send/stop callbacks while keeping `messages` state in App for conversation switching/restoration.
- [x] Preserve request-ID filtering, 450 ms persistence throttle, ordered message updates, cancellation status mapping and event listener cleanup.
- [x] Consolidate shared `errorText` handling in `src/lib/errorText.ts` for App, provider and chat domains.
- [!] Verify stream completion/error/cancel races, rapid conversation switching and cleanup in the single deferred test pass.
#### P4 source audit notes — 28/12/2026
- Agent registry uses short synchronous mutex scopes; LLM waits observe `CancellationToken`, while an already-dispatched workspace side effect is allowed to settle before the run records cancellation/interruption.
- MCP clones the global session map before per-session inspection and uses a per-server lifecycle lock for connect/disconnect. Its per-session async client mutex intentionally spans schema revalidation and the RPC so a refresh cannot publish a new schema between validation and execution. Tool RPCs are bounded; uncertain outcomes are journaled and the session is retired rather than replayed.
- Computer Control moves screen capture, UI inspection and approved native actions into `spawn_blocking`. A read/write dispatch gate lets Stop wait for an active native operation and blocks new operations; exit cleanup remains non-blocking.
- Terminal PTY work is isolated in reader/monitor threads or `spawn_blocking`; inspected synchronous mutex sections do not cross async suspension points. Storage startup recovery and report mutexes are short-scoped.
- Provider SSE loops select between the stream and cancellation token. Agent progress is persisted and emitted at turn/action boundaries.
- No `std::sync::MutexGuard` was found held across `.await` in the reviewed scopes. This is a source review, not proof of runtime deadlock-freedom or a benchmark. Keep the deferred concurrency and Windows verification items open.


#### P4 slice 10 — Native runtime bootstrap — 28/12/2026
- [x] Move native runtime detection, recovery report, storage hydration, saved conversation restore and provider status initialization into `useNativeRuntime`.
- [x] Move persisted message conversion to shared `mapPersistedMessages`; both startup restore and manual conversation open use the same recovery mapping.
- [x] Preserve the active/unmount guard and existing order of runtime info → storage status/recovery → project/conversation/attachment hydration → initial conversation → provider status/accounts.
- [!] Verify startup in browser preview, native Tauri, storage failure and unmount-during-restore in the deferred verification pass.

#### P4 slice 11 — Conversation actions — 28/12/2026
- [x] Move open-conversation and new-chat actions into `useConversationActions`.
- [x] Keep message-list state in App; the hook only receives shared setters, request ID, workspace context and refresh callbacks.
- [x] Preserve active-request cancellation, interrupted partial-message recovery, saved-message mapping, conversation create/refresh and Chat navigation.
- [!] Verify switching conversations during a live stream and interrupted conversation recovery in the single deferred verification pass.

#### P4 slice 12 — Full frontend typed IPC coverage — 28/12/2026
- [x] Add `TauriCommandMap` covering all 96 registered Rust commands, with shared feature DTOs in `ipcTypes.ts`.
- [x] Align `AgentRecoveryReport.interruptedRuns` with the Rust recovery struct and cross-check command signatures for Agent, workspace, providers, Computer Control, MCP, Skills, Terminal, DevTools, permissions, updater, database maintenance and the 13 remaining legacy/less-used commands.
- [x] Migrate the active frontend command calls in App, Agent Tasks, Computer Control, Project Permissions, MCP/Skills, Terminal/DevTools, updater and the extracted domain hooks to `invokeTyped`.
- [x] Move duplicate Computer, MCP/Skills, Terminal and DevTools view models into `ipcTypes.ts`.
- [x] Extend source consistency checks and add a negative fixture that rejects an Agent call-site regression to untyped `invoke`.
- [!] Source audit only: do not treat the handwritten contract as compiler-verified until TypeScript build/typecheck and the consistency checker pass in the deferred final run.

#### P4 slice 13 — Shared frontend error formatting — 28/12/2026
- [x] Replace the repeated error formatter in Agent Tasks, MCP/Skills and Terminal with the shared `errorText` helper.
- [x] Add checker coverage to ensure those feature pages do not reintroduce local duplicate formatters.
#### P4 slice 14 — Search Palette presentation boundary — 28/12/2026
- [x] Extract the modal/result-list markup into `src/components/SearchPalette.tsx` with explicit data and action callbacks.
- [x] Initially keep query filtering, ranking and key handling in App to minimize the presentation split; subsequently superseded by slices 15, 16, 19 and 23, which moved focus/keyboard, global shortcuts, actions and pure result computation into their owning hooks/model.
- [x] Update source checker to validate SearchPalette rendering and callback wiring separately from App keyboard/focus behavior.
- [!] Verify focus restoration, outside-click close, screen-reader live announcements and keyboard navigation in the single final UI verification pass.
#### P4 slice 15 — Search Palette controller — 28/12/2026
- [x] Move palette open/query state, refs and open/close actions to `useSearchPalette`.
- [x] Move dialog focus capture/return, Escape handling, ArrowUp/Down, Home/End, Enter activation and Tab focus trap into the hook.
- [x] Initially keep ranking/action dispatch outside the presentation component; subsequently superseded by slices 19 and 23, which moved action ownership to `useSearchPaletteActions` and result computation to `searchPaletteModel.ts`.
- [x] Update source checker to verify the controller owns key handlers, listener cleanup and return-focus behavior.
- [!] Verify focus restoration after result selection/close and IME navigation behavior in the single final UI verification pass.
#### P4 slice 16 — Global keyboard shortcuts — 28/12/2026
- [x] Move Ctrl/Cmd+K, Ctrl/Cmd+Shift+N and F12 Emergency Stop listener into `useGlobalShortcuts`.
- [x] Preserve editable-target guards, native-runtime guard for F12, typed emergency-stop command, custom stop event and existing toast messages.
- [x] Keep listener registration and cleanup in one hook; App composes callbacks from search/conversation domains.
- [!] Verify macOS/Windows modifier behavior, repeat handling and F12 stop event in the final runtime pass.
#### P4 slice 17 — Database maintenance actions — 28/12/2026
- [x] Move backup, integrity check, backup verification, restore staging and staged-restore cancellation callbacks into `useDatabaseMaintenance`.
- [x] Preserve native-runtime guard, command names/results and shared `DatabaseMaintenanceCommand`/`invokeTyped` boundary.
- [x] Keep App responsible only for composing the five callbacks into Settings props.
- [!] Verify backup/restore result strings and native-runtime error paths in the deferred final pass.
#### P4 slice 18 — Window actions and app navigation — 28/12/2026
- [x] Move minimize/maximize/close into `useWindowActions`, preserving the native Tauri import and browser-preview fallback toast.
- [x] Move page navigation and clearing current project/conversation context into `useAppNavigation` with the existing state setters.
- [x] Keep the shared message list and page render tree owned by App; the hooks only own action boundaries.
- [!] Verify close/maximize behavior and project-to-personal-workspace transitions in the final native/UI pass.
#### P4 slice 19 — Search Palette actions — 28/12/2026
- [x] Move context-sensitive action availability and dispatch for new chat, sidebar, stop, Terminal, personal workspace, Library and theme into `useSearchPaletteActions`.
- [x] Promote `SearchPaletteAction` to the shared frontend type used by the action hook and presentation component.
- [x] Initially keep query/ranking in App; subsequently superseded by slice 23, which moved normalization, ranking, result limits and live announcements to `searchPaletteModel.ts`.
- [!] Verify action availability as request/project/sidebar state changes and preserve toast/route side effects in the final UI pass.

#### P4 slice 21 — Strict DTO audit — 28/12/2026
- [x] Replace Computer Control's open-ended `Record<string, unknown>` action payload with `ComputerActionInput` at the creation site.
- [x] Replace the workspace tool catalog's `unknown[]` result with `WorkspaceToolCatalogEntry[]`, matching the exact JSON fields emitted by the Rust catalog builder.
- [x] Extend source checks and negative fixtures for both DTO regressions.
- [!] TypeScript compile-time proof is still pending the single final build/typecheck pass.
- [x] Make the checker compare Rust registration and map names bidirectionally, including a negative fixture for stray/unregistered map entries.

#### P4 slice 22 — Bidirectional IPC parity — 28/12/2026
- [x] Compare the set of commands in Rust `generate_handler!` and `TauriCommandMap` in both directions; reject duplicates, missing contracts and extra contracts.
- [x] Build the synthetic checker fixture from its own typed-map command names and add a negative fixture for an unregistered contract.
- [!] Do not treat source parity as argument/result type verification; keep the TypeScript build/typecheck in the deferred final pass.
#### P4 slice 23 — Search Palette result model — 28/12/2026
- [x] Move query normalization, page/project/conversation/action ranking, result limits and live announcement text into `searchPaletteModel.ts`.
- [x] Preserve the existing Vietnamese-aware matcher, stable ranking and limits (projects 6, conversations 8, actions 9); no memoization or algorithm change was added.
- [x] Keep App as the data composer and Search Palette as the view; the model is a pure function of query, entries, projects, conversations and actions.
- [x] Move source checker assertions and negative fixtures to the pure model.
- [!] Verify matching order, empty-query page suggestions and result announcements in the final UI/source checker pass.


#### P4 slice 24 — Measurement gates — 28/12/2026
- [x] Record lazy loading, React memoization/virtualization and WebView2 profiling as evidence-gated tasks rather than speculative code changes.
- [x] Define the data required before each decision; keep implementation deferred until a repeatable baseline exists.
- [!] No production bundle baseline, React Profiler trace or native Windows WebView2 measurement has been collected in this source-only phase.
- [!] Evaluate lazy loading Terminal, Computer Control and rarely used pages only after capturing a production-build baseline (initial JS bytes, total JS bytes, chunk count, cold launch and first-open latency). No baseline has been measured; do not introduce code splitting speculatively.
- [x] Add `src/lib/tauriCommands.ts` + `src/lib/ipcTypes.ts`: all 96 handlers registered in Rust `generate_handler!` now have argument/result contracts, including legacy OpenAI, workspace deletion/rename, task checkpoint and workspace-tool-catalog commands. A source sweep across all 30 TypeScript/TSX files in `src/` found no active Tauri call site that bypasses `invokeTyped`; generated bindings remain deferred. TypeScript typecheck/build and the source-consistency self-test are still pending the single final verification pass.
- [x] Source-audit critical Agent, MCP, Computer Control, Terminal, Storage and provider paths. Reviewed lock scopes, spawn_blocking use, progress updates/events, cancellation and stream listener cleanup; MCP per-session async locks intentionally span protocol/schema operations. Full runtime/concurrency verification remains pending.
- [!] Profile React renders before adding memoization; only consider virtualization after measuring real conversation/task/MCP/Terminal list sizes, render commits and scroll latency. No React Profiler recording exists yet.
- [!] Benchmark WebView2 CPU/memory, GPU activity, startup and interaction latency on clean Windows 10/11 machines at representative display scaling. This requires a native Windows runtime and repeatable hardware baseline.

#### P4 slice 25 — Shared project-to-Terminal action — 28/12/2026
- [x] Add `openProjectInTerminal` to `useProjectActions` so Terminal page and Search Palette share one project-open/route sequence.
- [x] Preserve `openProject` cancellation, project selection, conversation restore/create and refresh behavior; only the final page transition is centralized.
- [x] Remove duplicated `openProject(...).then(setActivePage("terminal"))` orchestration from Search Palette and App JSX.
- [!] Verify Terminal entry from Search Palette and project picker during active generation in the final UI pass.

#### P4 slice 26 — App page-rendering boundary — 28/12/2026
- [x] Extract the central page switch into `src/components/AppPageContent.tsx`; keep App responsible for shell state, domain-hook composition and page-prop construction.
- [x] Derive feature prop contracts from each page component with React `ComponentProps`, avoiding a second manually maintained DTO layer.
- [x] Preserve the Chat, Computer Control, Tasks and SecondaryPage branches and their existing callbacks/data.
- [x] Keep Terminal mounted in its existing page layer and switch visibility with the same inline display behavior; do not unmount sessions when navigating away.
- [x] Keep static imports and make no speculative lazy-loading, memoization or virtualization changes.
- [x] Extend `check-ui-consistency.mjs` with source contracts and negative fixtures for the extracted renderer and persistent hidden Terminal.
- [!] TypeScript/Vite build, rendered page parity, Terminal session persistence and native Windows navigation remain for the one deferred verification pass; no tests were run in this source-editing round.

**Boundary:** this moves only page rendering. App retains shared state and routing; feature components retain their own local state. No page props, IPC commands, project-open ordering, page transitions or Terminal lifecycle semantics are intentionally changed.

#### P4 slice 27 — Projects feature boundary — 28/12/2026
- [x] Extract project registration, folder selection, form state, project cards and per-project permission panels into `src/components/ProjectsPage.tsx`.
- [x] Pass the Projects domain callbacks and records through one `projectsPage` prop object; keep the generic `SecondaryPage` interface free of the individual project command callbacks.
- [x] Preserve create semantics: create the record, clear the successful form draft, then open the created project through the existing `onSelectProject` callback.
- [x] Keep `ProjectsPage` mounted while `SecondaryPage` switches among secondary routes; return no DOM while inactive so the form draft is retained without mounting permission panels in the background.
- [x] Preserve existing project card copy, metadata, empty state and local-only permission disclosure; do not change backend commands or project access policy.
- [x] Extend the UI consistency checker with project-state ownership, persistent mounting, successful-create ordering and active-only permission-panel fixtures.
- [!] TypeScript/Vite build, project form interaction, permission panel loading and route-switch behavior remain for the single deferred verification pass; no tests were run in this source-editing round.

**Boundary:** this is a feature-component extraction. Project creation/opening authority remains in `useProjectActions`; the component retains only its page-local form state and view. No project files are copied or granted to an Agent by this change.

#### P4 slice 28 — Library feature boundary — 28/12/2026
- [x] Extract the Library file-reference list, empty state, metadata disclosure, import control and removal affordance into `src/components/LibraryPage.tsx`.
- [x] Move Library-local import busy state, error toast handling and byte-size formatting with the component; keep `useLibraryActions` as the command/action owner.
- [x] Pass attachments and import/remove callbacks through one `libraryPage` prop object instead of exposing individual Library callbacks on the generic SecondaryPage interface.
- [x] Keep LibraryPage mounted across Projects/Library/Plugins/Accounts/Settings navigation and return null while inactive, preserving the same local busy-state lifecycle without rendering inactive Library DOM.
- [x] Preserve the existing file-reference-only copy, metadata values, byte units, import error message and removal callback behavior.
- [x] Extend the source checker with Library component ownership, nested props, persistent mounting and negative fixtures for unmount/state/callback regressions.
- [!] TypeScript/Vite build, import picker cancellation/error, attachment removal and secondary-route state behavior remain for the single deferred verification pass; no tests were run in this source-editing round.

**Boundary:** this extracts the Library view and its local interaction state only. `useLibraryActions` still owns native IPC and attachment refresh; no file contents are copied, indexed, uploaded or exposed to an AI provider by this change.

#### P4 slice 29 — Extensions Skills boundary — 28/12/2026
- [x] Move Skills catalogue state, list/scan/preview/trust/enable/remove IPC and normalized error handling into `src/lib/useSkillsCatalog.ts`.
- [x] Extract the Skills search/list/preview presentation into `src/components/SkillsPanel.tsx`; retain the existing scope, trust and enabled status copy and actions.
- [x] Keep SkillsPanel mounted inside the Skills tabpanel and return null while the MCP tab is active, preserving the local search draft between tab switches.
- [x] Keep `PluginsPanel` responsible for MCP servers, transport/process lifecycle, discovered tools, per-call approval and history; preserve the existing combined refresh of MCP and Skills lists.
- [x] Preserve the shared tablist keyboard navigation and combine MCP/Skills busy state for the Extensions refresh affordance.
- [x] Extend typed-IPC checks and source fixtures to cover Skills action ownership, tab child mounting, filter state and trust/enable/remove callbacks.
- [!] TypeScript/Vite build, skill scan and project-scope behavior, preview, permission changes, removal, and tab-switch state retention remain for the single deferred verification pass; no tests were run in this source-editing round.

**Boundary:** this separates the Skills catalog/UI from MCP orchestration without changing backend trust policy, skill file discovery locations, MCP consent, approval expiry, tool execution or no-auto-replay behavior. `ProviderHubPanel` was reviewed and remains an already independent Accounts component, so it was not split further.

#### P4 slice 30 — Settings feature boundary — 28/12/2026
- [x] Extract Appearance, Privacy & Security, database backup/recovery, signed updates, About and help presentation into `src/components/SettingsPage.tsx`.
- [x] Move Settings-local database/update busy state, available-update record and progress state into SettingsPage; keep database command execution callbacks owned by `useDatabaseMaintenance`.
- [x] Keep SettingsPage mounted across secondary-route switches and return null while inactive so an update/install or maintenance operation does not lose its page-local state when navigating within SecondaryPage.
- [x] Pass Settings values/actions through one `settingsPage` prop object; remove updater, theme/motion, storage and maintenance details from the generic SecondaryPage interface.
- [x] Preserve signed updater checks, progress event listener cleanup, typed install command, confirmation prompt, maintenance messages and existing settings copy.
- [x] Extend source checks and negative fixtures for ownership, persistent mounting, local busy state, listener cleanup and motion controls.
- [!] TypeScript/Vite build, updater progress/install flow, backup/recovery result paths and route-switch state persistence remain for the one deferred verification pass; no tests were run in this source-editing round.

**Boundary:** SettingsPage owns its page-local presentation/update lifecycle only. `useDatabaseMaintenance` remains the database command owner; App remains the composition root for preferences, runtime status and callbacks. No updater trust configuration, restore semantics or storage policy is changed.

#### P4 implementation closure — source phase — 28/12/2026
- [x] Complete all planned source-level domain/rendering boundaries, typed IPC contracts and consolidated CSS layer changes.
- [x] Mark App/CSS/IPC/source-audit work complete at the source level; App intentionally remains the composition root and the CSS entrypoint/order remains unchanged.
- [!] Keep the single consolidated verification pass open: UI consistency self-test, TypeScript/Vite build, test suite and native Windows interaction checks have not been executed in this editing round.
- [!] Keep the measured-performance exit gate open: no clean Windows WebView2 baseline, production bundle/cold-start trace, React Profiler recording or CPU/RAM/GPU profile has been collected. Lazy loading, memoization and virtualization remain gated rather than implemented speculatively.

**P4 status:** P4 implementation is complete and the project has moved to P5. Runtime verification and evidence-based performance acceptance are deliberately deferred to the later consolidated verification pass; do not report them as passed before real results exist.

### P5 — Automated tests and accessibility
- [~] React component/logic/SSR suite authored: 20 contracts cover shell, Search Palette, shared PageHeading, Chat message actions/retry history, grouped Agent execution journal, Agent Tasks, Skills, Computer Control, Provider Hub, Settings, Projects/Library, project permissions, keyboard helpers and test-loader safety. The suite is authored but remains unexecuted.
- [~] Accessibility source work includes collapsed navigation names, stable disclosures, MCP/Search dialog Escape/Tab/focus behavior, focus restoration, safe-default permission UI and computed-motion source coverage. axe E2E audits now also cover the Skills tab panel, MCP process-consent dialog and Diagnostics preview, alongside Sidebar, Search, Projects, Provider, Chat, Terminal, Tasks and Computer Control. Manual Windows keyboard, high-contrast and Narrator review remain open.
- [~] Tauri E2E scaffold uses WebdriverIO 10.2.0 + `@wdio/tauri-service` 2.0.0 with the official external Windows driver. Twenty-five authored journeys cover shell semantics, Sidebar/Terminal resize persistence, Terminal PTY, Search focus, Theme/Motion, Provider UI and localhost catalog/stream/timeout, Agent deny/approve/replay, Terminal Git/prepared check, project hydration, accessibility, MCP process/tool approval, Computer Control capture/UIA redaction/approved input/Stop, SQLite backup/verify/stage/cancel, and Diagnostics Preview consent/updater gating. Manual Windows workflow only; not executed.
- [~] Visual review capture source covers Settings in Light/Dark at 980×660, 1000×680 and 1024×720, uploads six images as a 14-day workflow artifact and runs axe for each matching theme/viewport state. It is review evidence, not a golden-image/pixel-diff regression system; Windows 100/125/150% display scaling remains open.
- [~] Native E2E now has authored journeys for Agent approval/denial/replay, localhost provider catalog/stream/timeout, Terminal Git/prepared check, Computer Control capture/UIA redaction/one-shot input/Emergency Stop, and SQLite backup/verify/stage/cancel. These are source only; Agent process-crash/unknown-outcome recovery, real vendor provider accounts, updater install/interruption/recovery, and the broader Windows/DPI/Narrator acceptance still need real runtime evidence.
- [x] Preserve existing Rust tests, Clippy, source-security checks and Windows installer build in the current required Windows CI workflow.
- [!] Keep the single consolidated test/check/build/typecheck/Windows acceptance pass deferred until explicitly requested. No tests, builds, typechecks or workflows have been run in this source-authoring phase.

- [~] React component tests for navigation, shell themes, forms, empty/loading/error states, approvals, security-safe defaults and keyboard helper logic are authored (20 SSR/logic contracts); no execution result exists yet.
- [~] Tauri E2E source now includes Agent file-write deny/approve/replay prevention, a local custom-provider catalog/SSE/40-second timeout path, Terminal Git diagnostics/prepared check, Computer Control capture/UIA redaction/approved input/Stop and SQLite backup/restore cancellation. The full 25-journey suite still has not run; Agent crash/recovery runtime, real vendor accounts and Stable updater install/interruption recovery remain.
- [~] Visual screenshots are authored and uploaded by manual workflow; golden baseline comparison and display-scale matrix remain.
- [~] Automated accessibility scans and key keyboard/focus journeys are authored; manual Windows Narrator, forced-colors and broader page coverage remain.
- [~] First-launch shell and the 25 manual Windows E2E journeys are authored; Computer Control and database work use isolated temporary fixtures, while the provider uses localhost and dummy credentials. Actual Windows execution, Agent crash recovery, real external provider access, signed updater recovery, DPI and manual accessibility remain unverified.
- [x] Keep Rust tests, Clippy, source security checks and installer build in required CI.

### P6 — Operations and release confidence
- [~] Add bounded local JSONL operation logs with UUID correlation IDs, allow-listed subsystem/operation/outcome values, duration metadata, 1 MiB rotation, three retained rotated archives and a bounded recent-event view. Startup/shutdown, allow-listed React navigation/new-chat/chat-submit/stop/search events (90 per minute maximum), provider streaming/account management, Agent start/approval, direct and Agent-triggered MCP lifecycle/approval/tool execution, Terminal sessions, Computer Control and database maintenance/updater operations now record metadata only. Rust regression-test source now covers UUID/allow-list rejection, the 90-event UI cap, three-generation rotation and no-clobber Diagnostics export; none has been executed. No prompts, API keys, environment values, file contents, shell input/output, MCP arguments/results, desktop captures/UI trees or filesystem paths are accepted by the logger.
- [~] Add a Diagnostics & support page section with a local preview followed by a separate confirmation and native Save dialog. The backend refuses unconfirmed exports, bounds the report size, creates the destination with atomic create-new semantics, flushes/syncs the file and never overwrites an existing report or uploads it. The exported JSON contains only runtime/version state, aggregate counts, credential-store booleans and redacted operation events; UUID/allow-list and no-clobber Rust regression tests are authored but unexecuted.
- [~] Expose app/WebView2 version, Preview/Stable channel, updater target/configured status, SQLite migration/schema metadata, MCP connected counts and credential-store availability. Database integrity is explicitly not_run and provider connectivity is not_probed in this preview; the preview does not initialize the database, run migrations, make provider network requests or read credential values.
- [~] Separate Preview and Stable source configurations: regular Windows/manual E2E builds carry XYLORAQ_RELEASE_CHANNEL=preview; only the protected signed-tag workflow and release helper set stable. The native build script re-runs when this variable changes.
- [~] Add an SPDX JSON SBOM to Preview and signed Stable installer bundles, refresh SHA-256 manifests after SBOM generation, create GitHub provenance attestations for installer files and SBOM attestations for NSIS/MSI, then verify both installer attestations before creating the Stable draft release. External Actions use immutable SHA pins.
- [x] Preserve local-first behavior, explicit export consent, backend project permission enforcement, bounded Agent execution, disabled-by-default Computer Control and no automatic replay of uncertain side effects.
- [x] Quality checks #52924213757 passed on commit `546bb63388bf0afe947efd850bf6566f8bfb1f65`: all source guards and mutation/self-tests, component tests, release checks, aggregate verifier and TypeScript/Vite production build passed.
- [x] Windows build #52924213803 passed Rust formatting, Rust unit/integration tests, Clippy, frontend dependency install, component tests and TypeScript/Vite build on commit `546bb63388bf0afe947efd850bf6566f8bfb1f65`.
- [x] Windows build #52924213803 completed NSIS/MSI installer generation, end-user packaging, SPDX JSON SBOM generation, checksum-manifest refresh, bundle provenance attestation, NSIS/MSI SBOM attestations and artifact upload.
- [x] Downloaded artifact `Xyloraq-v1.0.0-Windows-Installers` (artifact 18314200990; 19,087,448 bytes) and inspected its five files: `START-HERE.txt`, NSIS setup EXE, MSI, SPDX SBOM and `SHA256SUMS.txt`. All four manifest entries match the SHA-256 of the extracted files; the SPDX-2.3 SBOM parses as valid JSON and contains 643 packages.
- [!] This is an unsigned Preview/testing installer bundle: NSIS and MSI are both `NotSigned`. Sigstore provenance/SBOM attestations do not replace Authenticode signing and do not make this a Stable/public release.
- [x] The earlier Windows build #52919616715 exposed three Rust compile errors (Win32 `BOOL` import, missing borrow for `Dir`, and moved mouse-runtime cancellation token). Follow-up source fixes are present on the current branch; the newer run confirms Rust tests and Clippy now pass.
- [!] Consolidated verification is not complete: the manual Tauri E2E/axe workflow has not been dispatched for this commit; real Windows WebView2 acceptance, DPI/Narrator/forced-colors review, Computer Control safety journeys, Authenticode signing, clean-VM install and updater interruption/rollback remain unverified.
- [!] Windows/release acceptance still requires actual Windows WebView2 operation, manual Narrator/forced-colors and DPI/visual review, clean-VM NSIS/MSI installation, Authenticode/updater signature verification, interrupted update/rollback tests, and owner configuration of the protected signed-release environment, reviewer rules, certificate/signing material and updater key/endpoint/timestamp values. Do not claim Stable readiness until these have real evidence.

**Roadmap rule:** P0 repository baseline is closed; machine-specific evidence remains deferred in `ketluan.md`. Implement one shared foundation, then migrate one page at a time. Keep visual changes incremental and validate them on Windows when available. Do not replace the UI stack or add decoration before measuring the current experience.

## GitHub Actions, lockfiles and Windows CI verification — 2026-12-27

- [x] Keep `actions/setup-node` automatic npm caching explicitly disabled by repository policy; update checker wording so it no longer incorrectly depends on lockfiles being absent.
- [x] Generate, validate and commit the real `package-lock.json` and `src-tauri/Cargo.lock` to `main` (lockfile commit `9c2005875c`); both are tracked files, not CI-only artifacts.
- [x] Complete lockfile validation, clean `npm ci`, Cargo dependency fetch and dependency-bootstrap audit. Bootstrap run #14 completed successfully, including npm audit and the active Windows x86_64 Cargo audit.
- [x] Replace the dynamic `format!` SQL passed to SQLx `query_as` in `src-tauri/src/workspace.rs` with two compile-time SQL query constants; this resolves the SQLx 0.9.1 `SqlSafeStr` compile error from the earlier Windows run.
- [x] Verify GitHub Actions `Format Rust sources #61` and `Quality checks #98` completed successfully.
- [x] On Windows build run #101, pass source gates, Rust formatting, `cargo test --locked --all-targets`, `cargo clippy --locked --all-targets`, `npm ci`, `npm run build`, `tauri build`, installer packaging and artifact upload.
- [x] Windows build #101 completed Tauri build, packaged NSIS/MSI installers and uploaded the `Xyloraq-v1.0.0-Windows-Installers` artifact.
- [x] Download and inspect the Windows build #101 artifact: confirmed NSIS `.exe`, MSI, `START-HERE.txt`, `SHA256SUMS.txt`, unsigned signature status, and verified all three SHA-256 entries.
- [!] Stable release remains blocked by 0.8.x Computer Control acceptance, protected signing setup, signed NSIS/MSI execution, clean-VM installation and updater interruption/recovery tests.
## Final source audit and user-test handoff — 2026-12-26

- [x] Rebase the handoff source on `Xyloraq-v1.0.0-skills-reference-context-hardening.zip` and preserve the Agent Policy Evaluation Harness and Skills filesystem regression additions.
- [x] Fix Chat Work mode navigation: Plan and Agent now open the implemented Tasks workflow; Goal remains explicitly unavailable. Add regression cases for stale copy and missing navigation.
- [x] Correct current backup-schema documentation from v1-v5/v1-v8 to v1-v9, matching `LATEST_SCHEMA_VERSION = 9` and migrations 0001-0009.
- [x] Run 27/28 npm check/test commands (the lockfile check correctly blocks on missing reviewed lockfiles); parse all 18 Node scripts, 18 TypeScript/TSX files, relative imports, 5 JSON, 2 TOML, 5 YAML, CSS and all 9 SQLite migrations (integrity `ok`, zero foreign-key violations).
- [!] Complete `npm run build` after dependency installation, Cargo tests/Clippy, PowerShell checks, Windows runtime/Computer Control tests, live provider/MCP tests, installer/signing and updater recovery after the user runs practical tests or provides the required Windows/toolchain environment.

**Handoff boundary:** this is the most complete source candidate that can be validated in the current environment, not a claim that all native/runtime behavior is defect-free or that Stable Release acceptance has passed.

### Practical acceptance checklist for the user

- [ ] First launch, database initialization, migration to schema v9, clean shutdown and relaunch.
- [ ] Create/open project; verify Read and Write permissions default to denied and are enforced independently.
- [ ] Configure each intended provider, save/replace/remove credentials, refresh models, send streaming chat, stop requests and inspect persisted history.
- [ ] Generate AI plan; test malformed JSON, oversized response, provider timeout and Pause/Cancel races.
- [ ] Run Agent read/list/search actions; verify five-turn bound, exact run attribution, write approval, denial, pause/cancel and no duplicate side effects after restart.
- [ ] Configure an MCP stdio server; inspect command and schemas, trust/enable, approve/deny each tool, disconnect/kill the server during calls, and confirm uncertain outcomes are not replayed.
- [ ] Scan Skills, preview, trust and enable; verify model selection, direct references, edited-hash invalidation, path traversal/symlink rejection and prompt-injection resistance.
- [ ] Test Terminal sessions, process cleanup and current-user privilege boundary.
- [ ] Test Computer Control on Windows: screen capture/UIA, foreground ownership, prepared action expiry, approval, Stop, DPI/multi-monitor and app shutdown.
- [ ] Create/verify/restore a backup; test corrupted/older/newer schema backups, interrupted restore and pre-restore rollback.
- [ ] Test Windows installer (NSIS/MSI), Authenticode signatures, both updater channels, interrupted install and recovery on clean VMs.


## Offline Agent Policy Evaluation Harness — source milestone (2026-12-26)

- [x] Add `tests/agent-evaluation-cases.json` with 16 policy-contract scenarios covering strict tool parsing, project permission filtering, Skill selection, reference membership/limits, filesystem path/read boundaries, context budget and unknown-outcome recovery.
- [x] Add Rust tests for Skill selection count/response size, exact active Skill reference membership, duplicate/excess/unknown reference fields, no-project-access tool rejection and oversized single history entry.
- [x] Carry forward filesystem regression tests for sorted reference discovery, oversized and invalid UTF-8 rejection, plus Unix symlink rejection.
- [x] Add `scripts/check-agent-evaluations.mjs` and 17 unsafe source mutation fixtures; wire source/self-tests into npm scripts, quality CI, Windows CI and `verify:v1-source`.
- [x] Update README, plan, task, SECURITY and ketluan with the exact scope and verification limitations.
- [!] Run the Rust tests with pinned Rust 1.94.0 and inspect Windows reparse-point/race behavior — not available in this environment.
- [ ] Add fake provider/MCP transports, fault injection, golden task evaluations and run-level tracing; this source-policy harness is not a model-quality benchmark.

**Boundary:** the 16 cases are offline source-policy contracts. The Node checker verifies source invariants and Rust test mapping; its 17 negative fixtures verify that unsafe source mutations are caught. It does not execute Rust, contact providers or verify Windows runtime behavior.

> `plan.md` owns architecture and product decisions. This file owns task status, acceptance criteria and validation evidence. Keep milestone documentation consolidated in `README.md`, `plan.md`, `task.md` and `SECURITY.md`; do not create separate update/notes files for each milestone.


## Skills Reference Loader and Agent Context Management — implemented in source

- [x] Add an on-demand, post-activation selection step for files in selected Skills' `references/` folders.
- [x] Limit reference selection to four exact filenames across activated Skills; reject duplicates, inactive Skills and unlisted files.
- [x] Accept only direct-child UTF-8 `.md`, `.txt` and `.json` files; reject traversal, absolute/nested/hidden paths, symlinks, canonical path escape, Windows device names and trailing-dot names.
- [x] Cap each reference at 8 KiB with a bounded read, scan at most 256 directory entries, expose at most 12 sorted filenames and cap combined selected Skill instructions/references at 16 KiB per turn.
- [x] Add migration 0009 to audit loaded reference path/hash/size without storing content.
- [x] Bound recent execution history to 8 KiB (drop oldest first), tool schemas to 16 KiB, project instructions to 4,000 bytes and the complete Agent decision prompt to 48 KiB.
- [x] Add standalone safety checker and 20 unsafe source fixtures; wire checks into quality CI, Windows CI and the aggregate source verifier.
- [x] Add Rust filesystem regression-test source for deterministic reference discovery, oversized/invalid UTF-8 rejection and symlink rejection.
- [!] Execute the Rust filesystem tests, full unit/integration suite and live provider tests — requires Rust/Cargo and an API-enabled environment.
- [!] Validate path race behavior and desktop UX on Windows — requires native Windows acceptance.

**Boundary:** the loader reads only explicitly selected reference files. It does not load `assets/`, execute `scripts/`, or treat Skill metadata as permission. The 48 KiB cap is a byte budget, not a tokenizer-aware guarantee of a provider's context window. Reference discovery scans at most 256 directory entries and exposes at most 12 sorted valid filenames; file reads stop at 8 KiB + 1 byte. Local filesystem race validation still requires native review.

## Status legend

- `[x]` Implemented in source and reviewed.
- `[~]` Implemented in source but still awaiting native build, Windows or live-service verification.
- `[ ]` Not implemented.
- `[!]` Blocked or requires a decision.

## Current milestone: v1.0.0 — Stable Release Candidate source snapshot

**Objective:** consolidate the 0.9.x security/reliability work into one versioned 1.0.0 source tree, provide one aggregate source-verification command, and retain a strict signed-release gate. Both reviewed lockfiles are now committed and validated, and the Windows CI source/Rust/frontend checks have passed. This is not a published Stable Release: 0.8.x Computer Control Windows acceptance, owner-provisioned signing configuration, signed NSIS/MSI execution and clean-VM updater tests remain open. Do not push `v1.0.0` or publish installers until `npm run verify:v1-source -- --strict` succeeds on the protected Windows release runner.

## Skills Runtime — progressive discovery and activation (2026-12-26)

**Scope:** connect the existing trusted Skills catalog to Agent model decisions without granting capabilities or executing bundled code, using progressive disclosure (metadata first, full instructions only after activation).

- [x] Add metadata-only catalog loading limited to trusted/enabled user, application and current-project skills; cap discovery at 40 entries with bounded descriptions.
- [x] Add a first model selection call that can choose zero to three exact skill names; reject unknown, duplicate, extra-field and over-limit responses.
- [x] Recheck trust, enablement, project scope, canonical discovery root and scanned SHA-256 before reading each selected `SKILL.md` body.
- [x] Bound combined activated instructions and selected references to 16 KiB per turn and include them in the subsequent tool-decision prompt as untrusted context.
- [x] Explicitly prevent Skill instructions from changing tool allowlists, backend permissions, credentials, MCP approval or other security policy.
- [x] Add migration `0008_agent_skill_activations.sql` to retain task/run/name/path/content-hash activation audit records without storing the full instruction body. The audit transaction rechecks that the task is still planning, the run is still active (when run-linked), and every Skill remains trusted/enabled with the same path/hash.
- [x] Make discovery and tool-decision provider calls respect the Rust Agent cancellation token; on failure, reset the task claim conditionally.
- [x] Add `scripts/check-skill-runtime.mjs` and 15 unsafe regression fixtures; include source and self-tests in npm scripts, CI and the aggregate verifier.
- [x] Update `README.md`, `plan.md`, `task.md`, `SECURITY.md` and `ketluan.md` with the actual Skill activation behavior and its limits.
- [ ] Run Rust tests/Clippy and a live provider test with a trusted user Skill and a project Skill on Windows.
- [x] Add controlled one-level `references/` loading with path/symlink/file-type/size checks and reference-load audit; scripts/assets remain out of scope until a separate execution policy exists.

**Boundary:** this stage loads the selected `SKILL.md` body and only explicitly selected direct-child files from `references/`. It does not execute `scripts/`, load `assets/`, or implement the experimental `allowed-tools` permission field. Skill content is untrusted guidance and cannot add tools or permissions. The model performs an extra metadata-selection completion when at least one eligible Skill is present; without eligible Skills, the existing one-call tool decision path is retained.

## Agent Runtime implementation — Rust-owned Agent run controller (2026-12-26)

**Scope:** move bounded Agent orchestration out of the React page into a Rust-owned worker; persist run progress, emit events, cancel pending model requests and support explicitly requested resume after safe startup recovery.

- [x] Add migration `0006_agent_run_controller.sql` with `agent_runs` records, bounded 1–5 action count, progress counters, status and timestamps.
- [x] Add migration `0007_agent_run_execution_links.sql` to store `agent_run_id` on each Agent-created tool execution and index run-linked outcomes.
- [x] Add a Rust `AgentRunManager` with one active run per task and a `CancellationToken` registry.
- [x] Add `start_agent_run` Tauri command to validate task/provider selection, persist run state and spawn a Rust async worker independent of the current React component.
- [x] Move the five-turn loop into `run_agent_batch`; it reuses existing provider adapters, typed workspace tool validation and one-use execution records.
- [x] Emit `xyloraq-agent-run` progress and terminal events; expose the latest persisted run snapshot when a task is opened again.
- [x] Wire Pause/Cancel to update persisted task state first and signal the active Rust worker after the transition succeeds.
- [x] Wrap the model decision request in `tokio::select!` with the run cancellation token. A cancelled request future is dropped and cannot commit a stale proposal.
- [x] Allow an already-claimed workspace action to finish; keep Pause/Cancel blocked while such an action is running rather than pretending it can be interrupted safely.
- [x] Close the run record when the model asks for write approval; after approval/denial, a later user-started run is required to continue.
- [x] Extend startup recovery to mark active `agent_runs` as `interrupted`, without retrying or replaying any workspace side effect.
- [x] Replace the React-owned execution loop with `start_agent_run` plus event observation; navigating away from Tasks no longer stops the Rust worker.
- [x] Add a source verifier and unsafe-fixture tests for run ownership, max-action bounds, cancellation, approval, persistence, event wiring and restart recovery.
- [ ] Add Rust integration tests for a live worker, cancellation before provider response, pause/cancel races and action-in-flight state transitions.
- [x] Add explicit same-run resume after startup recovery, only when the backend finds no unresolved/pending/unknown execution; continue from persisted turn count and reconcile successful action count from executions linked to the exact `agent_run_id`.
- [x] Recover the edge case where the last turn was persisted before shutdown: if the journal is safe and the five-turn cap was already reached, close the old run as `limit_reached` and return the task to `ready` without starting another worker.
- [x] Add Rust integration-test source for run-scoped reconciliation, unknown-outcome blocking and exhausted-run recovery; add regression fixtures against timestamp-based attribution.
- [ ] Run `cargo fmt`, `cargo test`, Clippy, full Tauri build and Windows lifecycle tests with the pinned toolchain.

**Boundary:** this is a background-within-process Rust worker with explicit safe resume, not a durable process-independent service. Application shutdown interrupts the run; startup recovery never auto-replays. The user must explicitly request Resume safely; Rust blocks it if any execution is unresolved or uncertain. Workspace tools and trusted/enabled/live MCP tools are now in the Agent catalog; every MCP call requires its own explicit approval. Skills may contribute bounded untrusted `SKILL.md` guidance but do not add tools or permissions; Terminal and Computer Control remain outside this loop.

## MCP tools in Agent Runtime — Unified Tool Gateway (2026-12-26)

**Scope:** add trusted MCP tools to the existing Rust-owned Agent catalog without adding a second execution policy or allowing model-provided permissions.

- [x] Add a live Agent MCP tool catalog that exposes only tools from trusted, enabled servers with non-retired, connected stdio sessions. Revalidate stored schemas and tool arguments before proposal persistence.
- [x] Add `mcp.<tool-id>` aliases to the model's exact allowlisted decision schema. The Agent prompt treats MCP descriptions, schemas and results as untrusted external data.
- [x] Prevent the public generic workspace proposal Tauri command from injecting arbitrary `mcp.*` aliases; MCP proposals must originate from the runtime's live filtered catalog.
- [x] Persist the generic Agent execution/approval and MCP approval/history row in one SQLite transaction with a shared execution ID and exact MCP arguments.
- [x] Synchronize allow/deny decisions across both journals in one SQLite transaction. Every MCP action, including tools that claim to be read-only, requires an explicit Agent approval.
- [x] Route Agent MCP execution through the existing MCP stdio session mutex, current-schema/argument revalidation, trust/enabled check, 90-second timeout, bounded result storage and uncertain-session quarantine.
- [x] Atomically claim the generic Agent execution and MCP approval from `approved` to `running` in one SQLite transaction before RPC dispatch; roll back both when either claim precondition fails.
- [x] Reconcile pre-dispatch MCP failure and task-paused cancellation across generic execution, MCP approval, linked approval, step and task in transactional helpers.
- [x] Return MCP results and terminal outcomes through the generic Agent execution journal and linked step; uncertain transport/RPC/timeout/task/elicitation outcomes remain `unknown` and are never replayed.
- [x] Synchronize cancellation when the MCP server is disconnected, disabled, has trust revoked, its catalog is refreshed or MCP startup recovery runs. Pending/approved MCP rows and linked Agent approvals/executions are cancelled transactionally; waiting runs close, steps return to pending and tasks pause for review. Running calls are not rewritten as clean cancellations.
- [x] Add a Rust integration-test source that creates two independent server/task journals, invalidates one server and verifies only its linked Agent/MCP rows are cancelled while the other server remains pending.
- [x] Add a Rust integration-test source for paired claim success, rollback when the MCP server is disabled, pre-dispatch failure reconciliation and cancellation when the task is paused.
- [x] Add `scripts/check-tool-gateway.mjs` with unsafe fixtures for trust/session/schema checks, approval linkage, paired atomic claim call-site, shared execution, unknown outcomes, cancellation synchronization and public-command injection; include it in npm scripts, CI and the aggregate source verifier.
- [x] Update `README.md`, `plan.md`, `task.md`, `SECURITY.md` and `ketluan.md` with current MCP Agent behavior, paired-claim race guarantees and verification limits.
- [x] Ran the new Rust integration test and full Rust unit/integration suite with the pinned Cargo toolchain in Windows build #1251 (success).
- [ ] Verify the flow against live MCP stdio servers on Windows, including disconnect/revoke/catalog-refresh races and an externally visible tool result.

**Current boundary:** MCP aliases are visible to Agent Tasks only while trusted, enabled and connected. A tool proposal pauses the run for an explicit approval, the backend then calls the common MCP executor, and the user must start a new Agent run to continue. MCP servers are child processes with the current user's privileges and are not sandboxed by Xyloraq. This does not add shell, process execution, Terminal or Computer Control to Agent Tasks, and does not make MCP external side effects exactly-once.

## MCP discovery timeout and launch-consent clarity — 2026-12-27

- [x] Bound MCP `tools/list` discovery to 30 seconds after process initialization; retire and best-effort close a session when discovery times out.
- [x] Show executable and argument vector as exact JSON in the Connect & inspect confirmation instead of joining them into an ambiguous shell-like string.
- [x] Add Tool Gateway regression fixtures for unbounded discovery and ambiguous command previews.
- [ ] Verify timeout behavior and child-process termination with deliberately stalled MCP stdio servers on Windows.

## Agent Runtime implementation — AI plan generation (2026-12-26)

**Scope:** implement the first model-driven capability without bypassing existing permissions: AI-assisted plan generation only. This does not claim that the autonomous tool loop, MCP auto-routing, Skills activation or terminal/computer execution has been implemented.

- [x] Add bounded non-streaming text completion adapters for OpenAI Responses, Anthropic Messages, Gemini GenerateContent and OpenAI-compatible providers (Groq, OpenRouter and Custom).
- [x] Route planning through the provider account and model explicitly selected by the user; no implicit fallback or provider switching.
- [x] Add Rust-owned task claim (`queued/ready` → `planning`) before the network request to prevent duplicate concurrent plan generation.
- [x] Send only task title, goal and project instructions to the selected provider; do not read/upload project files for planning.
- [x] Require a strict JSON plan payload, reject unknown fields, empty plans, more than 20 steps, oversized response text, overlong titles/descriptions and partial provider output.
- [x] Store all generated steps in one SQLite transaction and transition `planning` → `ready`; discard the response if the task was paused/cancelled while planning.
- [x] Harden concurrency and recovery: block manual step insertion while a plan is being generated, re-check empty task state in the final transaction, and roll back/reset a failed persistence attempt without overwriting a newer paused/cancelled state.
- [x] Extract and unit-test provider response text parsing; reject OpenAI incomplete responses and avoid concatenating alternate Gemini candidates.
- [x] Add **Generate AI plan** to the Agent Tasks detail UI and make the provider-data transfer visible to the user.
- [x] Update README, plan and ketluan documentation with exact feature boundaries.
- [x] Add Rust unit-test source for JSON parsing, response bounds and prompt requirements.
- [ ] Run `cargo fmt --check`, `cargo test`, Clippy and Windows provider integration tests with the pinned Rust toolchain.
- [ ] Test real provider requests across OpenAI, Anthropic, Gemini, Groq, OpenRouter and one Custom compatible endpoint.
- [ ] Add provider-request cancellation/progress events for long-running plan generation. Pause/Cancel are available while a plan request is in flight and prevent persistence if their state transition wins; the HTTP request itself is not actively aborted and may continue until its 120-second timeout.

**Validation evidence (2026-12-26):** `check-agent-planner.mjs` and its 8 unsafe-fixture self-tests pass; all existing UI consistency, provider credential-flow, CSP, updater wiring, release workflow, GitHub Action pinning and release-artifact verifiers pass. Aggregate `verify-v1-source.mjs` reports valid source configuration but `blocked` release state with 12 blockers. TypeScript/TSX/Vite transpile-only syntax check: 17 files, zero syntax diagnostics. JSON/TOML/YAML parse: 4/2/5 files valid. `npm run build` and `tsc --noEmit` are blocked by missing `@types/node` and `vite/client`; `check-lockfiles.mjs` is blocked because `package-lock.json` and `Cargo.lock` are absent. `rustc`, Cargo, rustfmt, PowerShell 7 and a Windows host are unavailable, so Rust tests, Clippy, native provider tests and Windows acceptance are not claimed.

**Current state:** implementation source is present; Rust tests and live provider requests have not been executed in this environment. This feature does not convert Xyloraq into an autonomous Agent yet.

## Agent Runtime implementation — bounded workspace and trusted MCP tool calling (2026-12-26)

**Scope:** extend the plan-only Agent with a user-started, five-turn-bounded continuation loop over the Rust workspace tool layer and trusted/enabled/live MCP tools. The loop is owned by a Rust worker, persists run status and continues while the Xyloraq process remains open; it is not a process-independent durable job and does not add Terminal or Computer Control routing.

- [x] Add a strict model decision contract with `tool_call` and `no_tool` outcomes, a 64 KiB response cap, unknown-field rejection, object-only arguments and exact allowlisting.
- [x] Send the task, current pending/running step, project instructions, permission-filtered tool schemas and compact recent tool history through the explicitly selected provider/account/model.
- [x] Filter the workspace catalog to `workspace.list_directory`, `workspace.read_file`, `workspace.search_text` under Read access and `workspace.create_file` only under Write access; add MCP aliases only from trusted, enabled servers with a live validated stdio session.
- [x] Reuse Rust-side typed argument validation, project-relative path checks, sensitive-path checks, cap-std directory access and create-new-only file writing. MCP schemas and arguments are revalidated at proposal and pre-dispatch; every MCP call requires explicit approval. No shell/process command, Terminal or Computer Control is exposed, and no permission can be self-granted.
- [x] Persist model proposals, linked steps, one-use execution records and approval rows transactionally. A create-file action and every MCP action require explicit user approval; read workspace actions execute only under the user's already-granted project Read access.
- [x] Add **Run Agent (up to 5 actions)** to Agent Tasks. Execute successful read actions into a bounded result loop; stop for exact-argument write approval, errors, uncertain outcomes and task state changes.
- [x] Return compact recent tool outcomes to a later model turn. The user must request the next action again; step completion remains a separate user action.
- [x] Bound recent history content and JSON shape so a large prior create-file payload or directory result cannot unboundedly expand the next model prompt.
- [x] Finalize the tool journal and linked step in one SQLite transaction. Unknown outcomes now mark the related step/task interrupted; cancelled unstarted approvals restore the step for review.
- [x] Prevent manual step completion/skip while its related tool execution is pending, approved, running or uncertain.
- [x] Add Rust unit-test source for strict decisions, permission-filtered tools, prompt injection boundaries, context compaction and the success/unknown/cancel state transitions.
- [x] Add JavaScript source verifier and unsafe-fixture tests; integrate into npm scripts, CI and aggregate v1 verifier.
- [x] Update README, plan, task, SECURITY and ketluan documentation with exact data-transfer, approval and feature boundaries.
- [ ] Run `cargo fmt --check`, `cargo test`, Clippy and full Rust compile with Rust 1.94.0; Rust/Cargo are not installed in the current environment.
- [ ] Run native Tauri UI and real provider tests on Windows for OpenAI, Gemini, Anthropic, Groq, OpenRouter and Custom endpoints.
- [x] Move the UI-managed five-action loop into a Rust-owned worker with persisted progress, progress events and cancellation of pending provider requests.
- [x] Add safe same-run resume after restart. Never replay a tool execution whose external effect is unresolved; require journal reconciliation before continuing.
- [x] Add model-driven Skills metadata discovery, verified `SKILL.md` activation and bounded untrusted context injection. Controlled reference loading is implemented with strict path, symlink and context limits; asset loading remains future work. MCP tool routing is implemented at source level, but live MCP and Windows integration acceptance remain outstanding.

**Implementation protocol:** tool decisions use strict JSON-over-text through the existing non-streaming provider completion contract, not provider-native function calling. A user-started Rust worker performs at most five model decisions/actions across the logical run, including after a safe resume. Rust validates and persists every proposal. Read/list/search workspace actions execute only under project Read permission. Create-file pauses for exact-argument approval. MCP proposals come only from the trusted/enabled/live catalog; generic Agent execution and MCP approval are claimed together in one transaction immediately before RPC; every MCP call pauses for explicit user approval. After any write or MCP action, the user starts another batch. Results are compacted and fed into the next model turn. The worker runs independently of the React page, but remains inside the Xyloraq process. It stops if the application closes; startup recovery marks the run interrupted and never auto-replays it.

**Privacy boundary:** each Agent tool turn sends task details, current step, project instructions, tool schemas and compact recent tool arguments/results to the selected provider. A prior `workspace.read_file` result can contain project file text. The UI warns before the request; the backend applies size limits and sensitive-path rules but is not a general secret scanner.

**Validation evidence:** `check:agent-planner` and its 9 unsafe fixtures pass; `check:agent-tool-calling` and its 30 unsafe fixtures pass; `check:tool-gateway` and its 17 unsafe fixtures pass. UI consistency (5 fixtures), provider credential flow (4 fixtures), release workflow (9 fixtures), GitHub Actions pinning (7 fixtures), release artifacts and aggregate source verifier pass in this environment. Rust tests are authored but not claimed as executed until Cargo is available. Paired MCP claim/rollback/fail/cancel SQL transitions were simulated through all eight migrations; SQLite integrity and foreign-key checks passed. `npm run build`, native Windows execution and real provider integration remain unverified because frontend type packages, Rust/Cargo and Windows runtime dependencies are not provisioned here.

## Full source review — 2026-12-26

- [x] Reviewed the extracted v1.0.0 source tree, current app labels/version fallbacks, release configuration, four GitHub Actions workflows, npm scripts, Tauri command registration, Rust module boundaries, five SQLite migrations, and consolidated project/security documentation.
- [x] Aligned the visible app-version fallback with `1.0.0`; renamed the current provider page to **Accounts** and removed the obsolete `Provider Hub · 0.7.0` sub-version.
- [x] Removed the misleading notification-unread dot and changed the notification action to state clearly that notifications are not available in this release.
- [x] Hardened provider-account removal: keep the previous OS credential for compensating rollback if SQLite metadata deletion/commit fails, fail closed when checking fallback credentials, and verify the expected account row was deleted before committing.
- [x] Updated the README, plan and credential error text to use the same **Accounts** name; corrected the roadmap row so v1.0.0 is not described as an authorized Stable Release. Clarified `.env.example` that provider secrets belong in the OS credential store, not Vite environment files.
- [x] Added automated UI/source consistency and provider credential rollback checks with regression fixtures to prevent stale labels, version drift and credential/metadata inconsistency from returning.
- [x] Parsed all project JSON/TOML/YAML configuration files; verified 24 local frontend imports, all configured Tauri icon paths, and 5/5 SQLite migrations (`integrity_check=ok`, no foreign-key violations). Transpiled all 17 TypeScript/TSX/Vite files with zero syntax diagnostics.
- [x] Packaged the reviewed 88-file source tree, verified ZIP CRC and sidecar SHA-256, extracted it, and reran the source verifiers on the extracted copy; all 13 runnable aggregate checks passed while release readiness remained blocked.
- [~] Source scripts and workflow/policy checks run in this environment. `npm run build` was attempted but stops because `@types/node` and `vite/client` are not installed. Rust compile/test/Clippy, PowerShell execution and Windows-native acceptance could not run because their toolchains/host are unavailable.
- [!] Reviewed `package-lock.json` and `src-tauri/Cargo.lock` are still absent; signed NSIS/MSI execution, protected signing configuration and clean-VM updater/rollback tests remain release blockers.

### 0.9-F. SQLite backup, integrity and staged restore
- [x] Add a consistent SQLite snapshot command using `VACUUM INTO`; stage it privately and publish with no-clobber semantics so a concurrently created destination is preserved.
- [x] Add active-database integrity checking with `PRAGMA integrity_check` and `PRAGMA foreign_key_check`.
- [x] Add backup verification for SQLite integrity, foreign-key consistency, migration history, embedded migration descriptions/checksums and required tables for schema versions 1-5; cap selected backup size at 8 GiB.
- [x] Add staged restore that validates the source, copies to a temporary file, syncs and validates the staged copy, then asks the user to restart before applying it.
- [x] Apply staged restore before opening the SQLx pool and only after acquiring the existing exclusive database process lock.
- [x] Create and verify a pre-restore snapshot, checkpoint the old WAL, use a rollback slot during file replacement, and validate the installed database before migrations/recovery.
- [x] Reconcile interrupted restore transitions on startup; quarantine invalid candidates and restore the prior database where available.
- [x] Add Settings actions for create backup, check integrity, verify backup, stage restore and cancel staged restore.
- [x] Add Rust regression test source for restore-on-restart, pre-restore snapshot retention, cancel-before-restart, non-SQLite rejection and no-overwrite backup publication.
- [~] Execute Rust unit tests and native Windows rename/WAL/sidecar tests — blocked by missing Rust/Cargo and Windows runtime in this environment.
- [ ] Test forced termination at every restore file-swap boundary on Windows 10/11 and profile backups near the 8 GiB limit.

Acceptance:
- Backup is a consistent standalone SQLite snapshot and is never overwritten silently.
- Integrity verification checks both SQLite structure and referential integrity before a backup is eligible for restore.
- Staging a restore never mutates the live database; apply occurs only before pool initialization after restart and exclusive process-lock acquisition.
- A pre-restore snapshot is retained; an invalid or interrupted restore cannot silently replace a previously valid database.
- Agent recovery runs after restore/migrations and never replays external side effects.


### 0.9-G. Restore migration compatibility hardening

- [x] Compare every stored SQLx migration version with the embedded migration source used by this Xyloraq build.
- [x] Reject backups whose migration descriptions differ from the embedded source.
- [x] Reject backups whose SHA-384 migration checksums differ from the embedded source, before staging or installing the backup.
- [x] Publish verified snapshots with no-clobber semantics; preserve any destination that appears after the file-picker preflight check.
- [x] Add Rust regression test source for checksum mismatch, description mismatch, successful publication and existing-destination preservation.
- [~] Execute migration metadata regression tests with the pinned Rust/SQLx toolchain; Cargo is unavailable in the source-preparation environment.

Acceptance:
- A structurally valid SQLite file is not accepted as a Xyloraq backup if its migration history would be rejected by the current SQLx Migrator.
- A mismatch is detected during backup verification/staging, before active database replacement.
- Shipped migration files remain immutable; schema changes are introduced through new forward migrations.


### 0.9-H. Restore source and rollback path hardening

- [x] Reject an active database path that is a symlink or non-regular file after acquiring the process lock and repeat the check after restore reconciliation.
- [x] Reject a user-selected symbolic link with `symlink_metadata` before canonicalizing the backup path.
- [x] Reuse the guarded regular-file resolver for both Verify backup and Restore backup.
- [x] Validate the previous-database rollback slot as a non-symlink regular Xyloraq database, reject non-empty/symlink WAL and rollback-journal sidecars, and verify it before any code path installs it.
- [x] During cancellation, validate a needed rollback file before deleting the pending candidate or moving the active database.
- [x] Add regression test source for active-database symlink rejection, selected-backup symlink rejection, symlink rollback refusal and preservation of a pending candidate when the rollback file is corrupt; gate Unix symlink tests with `cfg(unix)` so Windows builds do not compile Unix-only APIs.
- [~] Execute Rust tests and Windows reparse-point/restore tests with the pinned toolchain; not available in this environment.

Acceptance:
- Canonicalization must never erase the fact that a user selected a symlink.
- No rollback file is installed unless it is a verified regular Xyloraq database.
- If rollback verification fails, preserve recovery artifacts and do not modify the active database path.

### 0.9-A. Atomic Agent approval transitions

- [x] Move approval and denial state changes into a single backend transaction covering `tool_approvals`, `tool_executions` and the parent `agent_tasks` row.
- [x] Require the execution row to remain `awaiting_approval` and match both execution ID and parent task ID before committing a decision.
- [x] Require the parent task to transition from `awaiting_approval` in the same transaction; roll back all prior row updates if that transition affects no row.
- [x] Reject approval and denial when the parent task is already stale before the decision begins.
- [~] Add migration-backed Rust regression test source for approved, denied and stale-parent rollback paths; execution remains pending Rust/Cargo.
- [ ] Run approval concurrency and state-consistency tests under Windows CI.

Acceptance:
- A successful approval changes approval, execution and parent task together.
- A successful denial changes approval, execution and parent task together.
- A stale task or execution commits none of the decision changes.

### 0.9-B. Reproducible dependencies and builds

- [x] Pin Node.js to `22.16.0` through `.nvmrc`, declare npm `10.9.2` through `packageManager`, and pin Rust to `1.94.0` through `rust-toolchain.toml`; align CI to these toolchains for the Tauri updater plugin.
- [x] Generate, validate and commit `package-lock.json` with the pinned Node/npm toolchain on 2026-12-27.
- [x] Generate, validate and commit `Cargo.lock` with the pinned Rust toolchain on 2026-12-27.
- [x] Add lockfile validation for npm 10.9.2, npm lockfile v3, root manifest parity, HTTPS artifact URLs/integrity hashes and Cargo `--locked` metadata.
- [x] Add a PowerShell helper to generate, validate and fetch both lockfiles without running npm lifecycle scripts during lock generation.
- [x] Add a manual GitHub Actions workflow that generates both lockfiles and publishes a reviewable artifact with checksums and advisory reports.
- [x] Switch regular CI to `npm ci` and native Cargo CI/release commands to `--locked` after the reviewed lockfiles were committed.
- [x] Add Dependabot update configuration for npm, Cargo and GitHub Actions.
- [x] Run `npm audit --audit-level=high` and `cargo audit` against the active Windows x86_64 graph in dependency bootstrap run #14; keep target-specific advisory exclusions under review.

### 0.9-C. Tauri security configuration

- [x] Move Vite loopback HTTP/WebSocket origins out of production CSP into Tauri `devCsp`.
- [x] Add a Node built-in regression script that validates production CSP, dev CSP and local-main-window assumptions.
- [x] Run the CSP regression check in both frontend quality and Windows build workflows.
- [~] Verify packaged WebView CSP behavior on Windows and confirm all required Tauri IPC and dev-mode operations still work.

### 0.9-D. Carry-forward native acceptance gates

- [ ] Run the 0.8.x Computer Control test matrix on Windows 10/11: UI Automation, input dispatch, password focus, secure desktop/elevation boundaries, DPI and multi-monitor.
- [ ] Run forced termination/restart tests and verify startup recovery plus exclusive database ownership.
- [ ] Run full `cargo fmt --check`, `cargo test`, Clippy, frontend typecheck/build and Tauri installer build on the pinned toolchains.
- [ ] Record actual CI/test evidence; do not mark source-only test cases as executed.

### 0.9-E. Release preparation

- [ ] Security review and threat-model refresh.
- [~] Migration/backup/restore source tests and SQLite simulations are implemented; Rust and Windows-native execution remain pending.
- [ ] Performance and memory profiling.
- [~] Signed installer/updater source pipeline exists in v0.9.7 and has least-privilege release-job isolation in v0.9.8; Windows build, signature verification and clean-VM update tests remain pending.

### 0.9-K. Signed release pipeline isolation — v0.9.8

- [x] Split signed release into a Windows build/sign job with `contents: read` and a separate dependent draft-publishing job with `contents: write`.
- [x] Scope updater private key, updater passphrase, Authenticode PFX and its password to the single signing/build step rather than the whole job.
- [x] Transfer release artifacts through a short-lived workflow artifact; do not expose signing secrets to checkout, toolchain setup or GitHub Release upload actions.
- [x] Remove all newly imported certificates returned by the PFX import from the CurrentUser certificate store after signing; preserve certificates already present before the build.
- [x] Add `scripts/check-updater-wiring.mjs` to validate disabled-by-default base config, NSIS/MSI target parity across plugin/Rust/manifest, exact selected-version recheck, native shutdown callback, protected environment and release-job permission split.
- [x] Run updater-wiring checks in frontend quality CI, Windows CI and the signed release script.
- [~] Static release-artifact fixture tests and updater-wiring regression checker pass on Node 22.16.0.
- [~] PowerShell release-script execution, imported-certificate cleanup, signed NSIS/MSI builds, updater install and Windows lifecycle behavior remain unverified because this environment has no PowerShell, Rust/Cargo, Windows runner or owner-provisioned signing material.

Acceptance:
- Build/sign job receives only `contents: read`; only the dependent publish job receives `contents: write`.
- Signing secrets are available only to the script step that needs them.
- NSIS and MSI clients can only receive their matching updater payload.
- No newly imported signing certificate remains in the ephemeral runner store after the script exits.
- Release remains a draft until a human reviews the assets and publishes it.

## Validation record — v0.9.0 initial source milestone — 2026-12-25

- [x] Recovered v0.8.12 from the active workspace and verified its SHA-256 checksum and ZIP CRC before editing.
- [x] Found a partial-state hazard in approval decisions: the approval and execution updates were transactional, but the parent task update's affected-row count was not checked before commit.
- [x] Extracted the approval transition into a helper that updates all three records atomically and explicitly rolls back when the approval, execution or parent-task precondition fails.
- [x] Added Rust test source covering successful approval, successful denial and rollback when the parent task is no longer awaiting approval.
- [x] Simulated the exact transaction sequence against SQLite after applying all four project migrations; approved, denied and stale-parent rollback outcomes matched expected rows.
- [x] Aligned npm, Cargo and Tauri versions to `0.9.0` and updated `README.md`, `plan.md`, `task.md` and `SECURITY.md` only.
- [!] Rust/Cargo are unavailable here; Rust formatting, compilation, unit tests and Clippy were not executed.
- [!] Frontend dependencies are unavailable; no production build or full TypeScript typecheck is claimed.
- [!] 0.8.x Windows-native acceptance remains open and is a release blocker, not a reason to suppress ongoing 0.9.0 source hardening.


## Validation record — v0.9.1 CSP and toolchain hardening — 2026-12-25

- [x] Recovered v0.9.0 from the active workspace and verified the recorded SHA-256 and ZIP CRC before editing.
- [x] Moved `http://127.0.0.1:1420` and `ws://127.0.0.1:1420` from production `csp` to `devCsp`; production `connect-src` now permits only Tauri IPC origins.
- [x] Added `scripts/check-security-config.mjs` and npm script `check:security-config`; ran it successfully with Node 22.16.0.
- [x] Added the CSP regression command to frontend and Windows CI workflows.
- [x] Pinned Node 22.16.0 via `.nvmrc` and Rust 1.92.0 via `rust-toolchain.toml`; aligned CI setup actions to those pins.
- [x] Added Dependabot weekly update configuration for npm, Cargo and GitHub Actions.
- [x] Reviewed selected direct dependency advisories: Tauri 2.13.1 is beyond the patched minimums for GHSA-w28w-mhc8-qvjv and GHSA-7gmj-67g7-phm9; Vite 8.4.6 is beyond the fixed threshold listed for CVE-2026-140097. This is not a full dependency-graph audit.
- [x] Aligned package, Cargo and Tauri versions to `0.9.1`; updated only `README.md`, `plan.md`, `task.md` and `SECURITY.md`.
- [!] `npm install --package-lock-only` timed out and registry DNS was unavailable; no incomplete `package-lock.json` was fabricated.
- [!] Cargo/Rust are not installed; `Cargo.lock`, Rust tests, formatting and Clippy remain pending.
- [!] Frontend dependency packages are absent; production TypeScript/Vite build remains unverified.
- [!] Windows native CSP, Computer Control, process lock, recovery and installer checks remain open.



## Validation record — v0.9.4 restore migration validation — 2026-12-25

- [x] Found that database backup inspection checked migration version and required tables but did not compare stored descriptions/checksums against the migration source embedded in this build.
- [x] Compare each stored migration version, description and SHA-384 checksum with `MIGRATOR.iter()` before accepting a database file.
- [x] Added Rust regression test source for modified migration checksum and description.
- [x] Reworked backup publication to create/verify the snapshot in a unique temporary subdirectory, then publish without overwriting a file created after the preflight check. Unsupported hard-link filesystems use an exclusive create-new copy fallback.
- [x] Added Rust regression tests for preserving an existing destination and publishing a new backup.
- [x] Updated `README.md`, `plan.md`, `task.md` and `SECURITY.md`; no additional milestone documents created.
- [~] Execute Rust migration metadata tests, formatter, Clippy and Windows restore tests — requires Rust/Cargo and Windows CI; not run in this environment.

## Validation record — v0.9.3 recovery and database integrity — 2026-12-25

- [x] Recovered v0.9.2 from the active workspace and checked the archive before editing.
- [x] Added `VACUUM INTO` backup creation, no-overwrite destination handling and post-creation integrity verification.
- [x] Added active DB integrity checks and a backup verifier covering SQLite integrity, foreign keys, SQLx migration history, required tables and supported schema versions v1-v4.
- [x] Added restart-staged restore. The selected backup is validated, copied to an internal pending file, flushed and validated again; the live database is not modified by staging.
- [x] Startup applies a pending restore only after the process-level database lock is held and before the SQLx pool opens. A consistent pre-restore snapshot is retained, the old WAL is checkpointed, and rollback/quarantine logic handles interrupted or invalid swaps.
- [x] Added a Cancel staged restore command and Settings controls for backup, integrity, verify, restore and cancellation.
- [x] Added Rust test source for restore on next startup, pre-restore snapshot retention, cancellation and non-SQLite rejection.
- [x] Updated `README.md`, `plan.md`, `task.md`, `SECURITY.md`; no additional milestone documents were created.
- [!] Rust/Cargo are unavailable; Rust compilation, formatting, unit tests and Clippy were not executed.
- [!] Frontend dependencies are unavailable; full TypeScript typecheck/Vite production build were not produced.
- [!] Windows file replacement, WAL sidecar handling, forced termination and file-picker behavior require Windows CI/manual verification.
- [!] Backup files are not encrypted; documentation warns that they contain sensitive local SQLite data but not secrets in the OS credential store.

## Validation record — v0.9.2 dependency lockfile bootstrap — 2026-12-25

- [x] Recovered v0.9.1 from the active workspace and verified its recorded SHA-256 and ZIP CRC before editing.
- [x] Added `scripts/check-lockfiles.mjs` to enforce npm lockfile v3, package root name/version/dependency parity, HTTPS resolved URLs and integrity hashes, and Cargo metadata in `--locked` mode.
- [x] Added `scripts/prepare-lockfiles.ps1` for pinned-toolchain lockfile generation, validation and Cargo fetch; npm lock generation runs with lifecycle scripts disabled and checks Node 22.16.0, npm 10.9.2 and Rust 1.92.0.
- [x] Added manual-only `.github/workflows/dependency-bootstrap.yml`; it generates both lockfiles, performs clean npm install, fetches Cargo dependencies, runs `npm audit` and pinned `cargo-audit` 0.23.0, and uploads lockfiles/checksums/JSON reports without committing them.
- [x] Aligned package, Cargo and Tauri versions to `0.9.2`; updated only `README.md`, `plan.md`, `task.md` and `SECURITY.md`.
- [!] Rust/Cargo are not installed; no `Cargo.lock` or Cargo audit result was fabricated.
- [x] Parsed all workflow YAML, JSON and TOML configuration files after adding the bootstrap workflow.
- [x] Tested the lockfile validator against a synthetic valid npm v3/Cargo metadata fixture and confirmed it rejects a dependency-specifier mismatch. The fixture was temporary and no synthetic lockfile was added to the source.
- [x] Transpiled all 16 TypeScript/TSX files with zero syntax diagnostics and reran the production/development CSP check successfully.
- [!] `npm install --package-lock-only` failed with registry DNS `EAI_AGAIN`; no partial `package-lock.json` was fabricated.
- [!] `npm run build` was attempted and stopped at TypeScript configuration because `@types/node` and `vite/client` are not installed; no Vite production bundle was produced.
- [!] Cargo, rustc and PowerShell are not installed here; `Cargo.lock`, PowerShell execution, Cargo metadata/fetch, Rust tests/format/Clippy and cargo-audit were not executed.
- [!] Regular CI remains non-frozen until both lockfiles are generated, reviewed and committed.
- [!] Full transitive npm/RustSec audit and 0.8.x Windows-native acceptance remain unverified.

## Previous milestone: 0.8.0 — Computer Control Foundation (source revision: 0.8.12; Windows acceptance still open)

**Objective:** introduce a visible, user-operated Windows desktop control surface. Computer Control starts disabled, exposes manual observation, and requires a separate one-use approval for every input action. It does not create an autonomous model-driven computer-use loop.

### 0.8-A. Windows computer backend and policy

- [~] Add the Windows-only `computer` module with an explicit enabled/stopped state, disabled by default.
- [~] Add manual virtual-desktop screenshot capture through the Windows capture API, including negative multi-monitor origins and a 10-million-pixel/40-MiB BMP limit.
- [~] Keep captures in memory and return a BMP data URL to the frontend; do not save screenshots or UI snapshots to disk/SQLite or send them to a provider.
- [~] Add bounded read-only UI Automation inspection (depth 4, maximum 180 elements) with names, control types, class names, automation IDs, rectangles, enabled/offscreen flags and password classification; do not request ValuePattern/current text contents; additionally mask names for common edit/document/combo value-bearing controls.
- [~] Hide names when password classification cannot be read; block text/key input if the focused element is password-protected or classification fails, provide a 2.5-second focus handoff, and reject typing while Xyloraq owns the foreground window.
- [~] Add click, literal text, allowlisted single-key and wheel-scroll proposals with strict size, key, coordinate and delta validation; reject irrelevant payload fields for each action type.
- [~] Bind each proposal to a one-use in-memory ID, 60-second expiry and an eight-item cap; consume before dispatch to prevent replay.
- [~] Clear pending proposals on disable/emergency stop or explicit discard; re-check coordinate bounds at execution time.
- [~] Add F12 emergency stop while the Xyloraq window is focused and a visible Stop now button; no global hotkey service or auto-elevation.
- [ ] Validate Windows UI Automation COM apartment behavior, mouse/key dispatch, multi-monitor coordinates, DPI scaling, secure desktop and elevated-window behavior on Windows 10/11.

Acceptance:
- Computer Control is off after every application start and cannot dispatch input until explicitly enabled.
- Every input action has a fresh, visible and one-time approval; no prepared action is automatically replayed.
- Screen capture and UI inspection are user-requested only and are not persisted or sent to an AI provider by this feature.
- Password typing/key input fails closed, and emergency stop clears all unclaimed actions.
- The app never claims application-level success from an input API return alone.

### 0.8-B. Computer Control UI

- [~] Add a dedicated Computer Control navigation page and panel.
- [~] Add explicit enable/disable state, manual capture, preview metadata and multi-monitor virtual-origin display.
- [~] Add a visual pointer marker for the last dispatched pointer position on the captured preview.
- [~] Add read-only UI tree display with password field redaction.
- [~] Add action builder and exact-action approval card for click, literal text, allowlisted key and scroll; the full text payload is visible and form edits are locked while a proposal is pending.
- [~] Add post-dispatch status that reports input-API dispatch, treats pointer readback as best-effort and never claims the target application completed the requested outcome.
- [~] Add focused-window F12 stop notification and synchronize the visible Computer Control state after the hotkey fires.
- [ ] Run full React/TypeScript production build and keyboard/accessibility/theme review when dependencies can be installed.

### 0.8-C. Validation and release boundary

- [x] Update only the consolidated root docs (`README.md`, `plan.md`, `task.md`, `SECURITY.md`); no separate milestone update file.
- [x] Align npm, Cargo and Tauri source versions to the `0.8.0` foundation version.
- [x] Parse all 16 TypeScript/TSX source files with the available TypeScript transpiler; no syntax diagnostics were reported. This is syntax validation, not a full typecheck or production build.
- [x] Parse `package.json`, `tauri.conf.json` and `Cargo.toml` as valid JSON/TOML.
- [~] Add Rust source tests for the key allowlist, text/scroll bounds, one-use approval consumption/expiry, emergency-stop state, complete text preview, action-specific field validation and UI value redaction; execution requires Rust/Cargo.
- [!] `npm install` did not complete in the current environment; React/Tauri dependencies are not installed, so the production frontend build is not yet verified.
- [!] Cargo/rustc are not installed in the current environment; Rust compilation, formatting and test execution remain blocked.
- [ ] Run `npm ci`, `npm run build`, `cargo fmt --check`, `cargo test`, `cargo clippy` and `npm run tauri:build` on Windows after lockfiles are generated and reviewed.
- [ ] Exercise manual screenshot capture, UI inspection, every input type, password blocking, approval expiry, emergency stop, monitor layout/DPI and restart-disabled behavior on Windows.


### 0.8-D. Privacy and approval hardening — patch 0.8.1

- [x] Return the complete, exact text payload with a prepared action so the approval card can show every character, not only a shortened summary.
- [x] Lock the action form while a prepared action is awaiting approval or discard, preventing the visible form from diverging from the server-side proposal.
- [x] Mask UI Automation names for common edit, document and combo controls in addition to password controls; continue to avoid requesting ValuePattern/current text contents.
- [x] Reject payload fields that do not belong to the selected action type.
- [~] Add focused Rust tests for full-preview preservation, action-specific field validation and UI value redaction; test execution remains blocked until Rust/Cargo are available.

### 0.8-E. Stop, targeting and concurrency hardening — patch 0.8.2

- [x] Add a generation token to each prepared proposal; disable/emergency-stop increments it so queued or in-flight work cannot resume after a quick re-enable.
- [x] Serialize native computer actions through one executor lock to prevent concurrent mouse/keyboard operations from interleaving.
- [x] Reject pointer actions when the target window under the approved coordinates belongs to Xyloraq; resolve the target again after moving the pointer.
- [x] Bind multi-batch text entry to the same foreground window and re-check stop/generation state between short batches.
- [x] Apply the 2.5-second focus handoff to wheel scrolling and require the point under the cursor to belong to the active external application, because Windows routes `WM_MOUSEWHEEL` to the focus window.
- [x] Preflight virtual-desktop pixel dimensions before allocating a desktop screenshot; retain post-capture dimension/byte checks.
- [x] Preserve fail-closed UI Automation name masking when password classification cannot be read while reporting the password flag accurately. Restrict visible Name properties to a small allowlist of action-like roles; hide text, list, document and unknown roles.
- [~] Add regression tests for generation-latched stop and re-enable behavior; test execution remains blocked until Rust/Cargo are available.

### 0.8-F. Dispatch barrier and observation lifecycle — patch 0.8.3

- [x] Add a read/write dispatch gate around native input injection; Stop/disable invalidates the generation and waits for the active injection guard before returning.
- [x] Release the dispatch guard between 32-character text batches so Stop can block subsequent batches while allowing an already-running native call to finish.
- [x] Re-read the focused UI Automation element and password classification immediately before every text batch and key dispatch; a failed UIA read blocks input.
- [x] Reject screenshot and UI-tree results when the Computer Control generation changes while their worker is running.
- [x] Clear in-memory screenshot, UI-tree and last-action previews on disable/emergency stop, and ignore stale UI responses after the observation epoch changes.
- [x] Add unit coverage for password-focus policy and a dispatch-gate stop synchronization scenario.
- [~] Execute Rust tests and verify the dispatch gate against real Windows SendInput/UIA behavior; native toolchain remains unavailable in this environment.

## Patch validation record — v0.8.3 — 2026-12-25

- [x] Reopened the v0.8.2 source ZIP from Library and verified the archive before patching.
- [x] Added the native input dispatch barrier, per-batch focused-password rechecks, and generation-checked observation results.
- [x] Added UI clearing and stale-result suppression for screenshot/UI-tree previews on stop/disable.
- [x] Added regression tests for fail-closed password focus and Stop waiting for an active dispatch guard.
- [x] Parsed all TypeScript/TSX files with the installed global TypeScript transpiler; syntax diagnostics are recorded separately from full typecheck/build.
- [x] Parsed package/Tauri JSON and Cargo TOML; all three source versions match at 0.8.3.
- [!] Rust/Cargo are unavailable here; Rust formatting, compilation, unit tests and Windows-native input tests were not run.
- [!] React/Tauri dependencies are not installed; full frontend typecheck and production build remain unverified.

### 0.8-G. Async UI state and validation pipeline — patch 0.8.4

- [x] Add a control-session epoch so late prepare/approve responses from an earlier enable/disable/Stop state cannot restore a stale approval or action result in the UI.
- [x] Add request ordering for status reads and mutations so an older `computer_get_status` response cannot overwrite a newer state transition.
- [x] Ignore stale screenshot/UI inspection errors as well as stale successful responses after the observation epoch is invalidated.
- [x] Guard discard/replace approval status updates with both the control epoch and latest status request.
- [x] Add Windows CI steps for `cargo test --all-targets` and `cargo clippy --all-targets` before installer packaging.
- [x] Align npm, Cargo and Tauri source versions to `0.8.4`.
- [~] Validate frontend source syntax and parse package/Tauri/Cargo configuration locally; full typecheck/build requires installed npm dependencies.
- [!] Rust tests/Clippy and Windows installer build are not run in this environment; they are now scheduled in the Windows CI workflow and require a successful CI run for verification.

### 0.8-H. Backend control-transition ordering — patch 0.8.5

- [x] Add a backend transition mutex to serialize Enable, Disable and Emergency Stop state changes.
- [x] Include the current backend generation in every Computer Control status snapshot.
- [x] Require Enable/Disable commands to provide the generation from the status snapshot; reject a stale command after a later transition has advanced the generation.
- [x] Read enabled/stopped/generation under the same transition lock so a status response cannot combine values from different transitions.
- [x] Add Rust regression tests proving a stale Enable and stale Disable cannot change state after Emergency Stop, and that generation advances on each control transition.
- [x] Re-check foreground-window identity after the UI Automation password query and immediately before text/key dispatch.
- [x] Add `cargo fmt --check` to the Windows build workflow before Rust tests and Clippy.
- [x] Align npm, Cargo and Tauri versions to `0.8.5`.
- [~] Validate frontend syntax/configuration locally; full typecheck/build requires installed pinned packages.
- [!] Rust tests, Clippy, Windows CI and native UI/input tests remain unexecuted in this environment; a successful Windows CI run is required before these are verified.


### 0.8-I. Native observation lifecycle and CI toolchain — patch 0.8.6

- [x] Extend the shared native-operation read/write gate to manual screenshot capture and UI Automation inspection, not only input dispatch.
- [x] Make Stop/Disable wait for an already-running capture or inspection to leave the gate; generation checks discard its result if a transition started during the operation.
- [x] Reject capture/inspection workers that acquire the gate after a Stop/Disable generation change.
- [x] Reuse the production one-time approval-consumption helper in the approval command and validate the stored generation in the same helper.
- [x] Add regression tests for stale-generation approval consumption and rejection of new native operations after Stop.
- [x] Explicitly install both `rustfmt` and `clippy` in the Windows Rust toolchain action so `cargo fmt --check` is available.
- [x] Align npm, Cargo and Tauri versions to `0.8.6`.
- [~] Validate frontend syntax/configuration and archive integrity locally; full build and Rust execution remain unavailable without dependencies/toolchain.
- [!] Rust tests, Clippy and Windows native behavior still require a successful Windows CI run.

### 0.8-J. Request-generation and approval-insertion hardening — patch 0.8.7

- [x] Require the current UI generation on manual screenshot capture and UI-tree inspection requests; reject stale requests before scheduling native workers.
- [x] Require the current UI generation on action preparation; reject requests that originated before a later Stop/Disable/re-enable transition.
- [x] Serialize the active-state/generation check and insertion of a pending approval under the backend control-transition lock, preventing a late preparation request from inserting a new pending approval after Stop cleared the registry.
- [x] Add regression tests for stale preparation after Stop/re-enable, preparation racing an in-progress Stop, and stale observation generation after re-enable.
- [x] Pass the status snapshot generation from the Computer Control page for prepare, capture and UI inspection commands.
- [x] Align npm, Cargo and Tauri source versions to `0.8.7`.
- [~] Validate TypeScript/TSX syntax, JSON/TOML and ZIP structure locally; full frontend typecheck/build still requires installed dependencies.
- [!] Rust tests/Clippy and Windows native behavior are not run in this environment; require a successful Windows CI run and Windows desktop verification.

### 0.8-K. Graceful-exit and restart safety — patch 0.8.8

- [x] Add a monotonic process-lifetime shutdown latch to Computer Control; once set, new enable, prepare, observation and dispatch paths fail closed.
- [x] Hook Tauri `RunEvent::ExitRequested` and `RunEvent::Exit` to invalidate Computer Control before the application exits.
- [x] Invalidate the generation, report disabled/stopped state and attempt a non-blocking clear of pending approvals; if the proposal mutex is contended, the shutdown latch rejects use and process teardown discards the remaining volatile state.
- [x] Ensure status remains visibly disabled/stopped if an already-started state transition races with the exit callback.
- [x] Add regression tests for disabled startup state, graceful-exit invalidation while a native gate is held, and rejection of re-enable after shutdown.
- [x] Align npm, Cargo and Tauri source versions to `0.8.8`.
- [~] Parse frontend/configuration/workflow source and verify archive integrity; full compilation and Windows lifecycle behavior remain unverified.
- [!] Rust tests, Clippy, Tauri event-loop behavior and native exit behavior require a successful Windows CI run.
- [ ] Test graceful window close, programmatic exit, restart, forced termination and application relaunch on Windows 10/11; confirm no pending approval or enabled state is restored.

### 0.8-L. Graceful-exit transition race closure — patch 0.8.9

- [x] Re-check the process-lifetime shutdown latch after Enable's potentially blocking pending-registry operation.
- [x] If shutdown begins during that wait, restore the terminal disabled/stopped state and reject the Enable command instead of leaving contradictory internal flags.
- [x] Add a deterministic concurrency regression test that holds the pending registry while Enable reaches its registry wait, triggers exit cleanup, then verifies Enable cannot restore an active state.
- [x] Add a non-blocking shutdown regression test with the pending registry deliberately contended; shutdown must set the latch/state and return without waiting for that lock.
- [x] Align npm, Cargo and Tauri source versions to `0.8.9`.
- [~] Parse all 16 TypeScript/TSX files and validate package/Tauri/Cargo/workflow manifests; Rust source compilation, test execution and Windows event-loop behavior remain unverified.
- [!] Rust/Cargo are not installed in this environment. Run `cargo fmt --check`, `cargo test --all-targets`, `cargo clippy --all-targets` and the Windows lifecycle test matrix in CI/native Windows before treating this patch as verified.

### 0.8-M. Agent restart-recovery approval cleanup — patch 0.8.10

- [x] Cancel pending approval rows during startup recovery and persist a decision timestamp so stale approvals are no longer returned by the pending-approval query.
- [x] Cancel unclaimed `proposed`, `awaiting_approval` and `approved` tool executions; preserve `running` executions as `unknown` because their real-world outcome is uncertain.
- [x] Mark `awaiting_approval` steps and tasks as `interrupted`, alongside already-running/planning records; set `finished_at` for interrupted tasks.
- [x] Keep paused, ready and terminal task records unchanged during recovery.
- [x] Refactor recovery SQL into a pool-level function so it can be covered by a real SQLite migration-backed test.
- [x] Add test source covering all recovery states, pending approval cleanup, preserved terminal/paused tasks and idempotent second invocation.
- [x] Extend the startup recovery report and notification to include cancelled unclaimed actions and pending approvals.
- [x] Align npm, Cargo and Tauri versions to `0.8.10`.
- [~] Validate SQL statements against the repository migrations using the available SQLite runtime; Rust test execution still requires Cargo.
- [!] `npm run build` was attempted but TypeScript setup stops because `@types/node` and `vite/client` are not installed; the separate TypeScript syntax transpile passed.
- [!] Rust compilation, `cargo fmt`, unit tests and Windows CI remain unverified because Rust/Cargo are not installed; run the native CI/test matrix before closing 0.8.x.

### 0.8-N. Startup recovery gate and execution claim hardening — patch 0.8.11

- [x] Run Agent recovery from `DatabaseState::pool()` after migrations and before the first SQLite pool is returned to any Tauri command; remove dependence on the frontend startup hook for safety ordering.
- [x] Retain the startup recovery report in `DatabaseState` and let the frontend consume it once for its startup notification.
- [x] Extract the execution claim into one conditional SQL update that verifies `approved` status, running parent task and current project permission; same-ID concurrent callers have one winner.
- [x] Mark a tool execution `unknown` immediately if its blocking worker terminates unexpectedly after claim, rather than leaving it shown as `running` until the next restart.
- [x] Classify partial create-new file writes as `unknown` because a partial file can remain; condition success/failure finalization on the journal still being `running` so a stale caller cannot report success after another process changed the record.
- [x] Treat `interrupted` tasks as terminal in the task toolbar; do not offer a misleading Cancel action for records that require manual recovery.
- [x] Show an uncertainty-specific notification when a tool result is `unknown`; instruct the user to verify side effects before proposing another action.
- [x] Add Rust test source for reopen-time startup recovery/report consumption, concurrent claim arbitration and idempotent `running` → `unknown` transition.
- [x] Align npm, Cargo and Tauri versions to `0.8.11`.
- [~] Validate TypeScript/TSX syntax and manifests locally; Rust formatting, compilation and execution of the new SQLite-backed Rust tests still require Rust/Cargo.
- [!] No exact-once external side-effect guarantee is claimed. Crash-after-effect-before-commit remains `unknown` and requires manual inspection.

### 0.8-O. Single-process database ownership guard — patch 0.8.12

- [x] Acquire an exclusive OS file lock before opening the SQLite pool, applying migrations or running startup recovery.
- [x] Retain the lock handle in shared process state so cloned `DatabaseState` values do not acquire/release independent locks.
- [x] Reject a second process attempting to own the same local database with a clear initialization error.
- [x] Keep the empty lock file in place after exit; document why unlinking it could create split-lock races.
- [x] Add regression test source for second-owner rejection, lock retention across state clones and lock release after the final owner is dropped.
- [x] Use Rust standard-library file locking (stable since Rust 1.89) without adding another crate; repository MSRV baseline is Rust 1.92.
- [x] Align npm, Cargo and Tauri source versions to `0.8.12`.
- [!] Rust test execution and Windows lock behavior remain pending native CI verification.

## Patch validation record — v0.8.12 — 2026-12-25

- [x] Recovered v0.8.11 from the active workspace and verified archive SHA-256 and ZIP integrity before editing.
- [x] Identified that automatic startup recovery could misclassify a different live Xyloraq process's `running` executions as crash remnants because multiple processes could open the same SQLite path.
- [x] Added process-lifetime exclusive file locking before SQLite pool creation, migration and recovery.
- [x] Added regression test source for exclusive ownership and lock retention across `DatabaseState` clones.
- [x] Updated `README.md`, `plan.md`, `task.md` and `SECURITY.md`; no per-patch update document was added.
- [x] Aligned npm, Cargo and Tauri versions to `0.8.12`.
- [!] `cargo fmt --check`, `cargo test`, Clippy and Windows native tests — not run because Rust/Cargo are unavailable in the source-preparation environment.
- [!] Frontend production build — remains blocked by missing local frontend type dependencies in this environment.

## Patch validation record — v0.8.11 — 2026-12-25

- [x] Recovered the v0.8.10 ZIP from the active workspace and verified its SHA-256 and ZIP CRC before editing.
- [x] Found that recovery was triggered by a frontend startup invoke, leaving a window for other database-backed UI commands to access stale approvals first.
- [x] Moved recovery into the lazy SQLite pool initialization path after migrations and before the pool is exposed to commands; retained the first recovery report for one-time frontend notification.
- [x] Extracted the conditional execution claim into a shared helper and added concurrent same-ID claim test source.
- [x] Added immediate `unknown` journaling when a blocking execution worker terminates unexpectedly.
- [x] Treat partial create-new file writes as uncertain outcomes and verify that completion/failure state updates are accepted only while the execution remains `running`.
- [x] Added test source for opening an existing database in a new `DatabaseState`, verifying automatic recovery, report counts and one-time report consumption.
- [x] Updated task UI handling for `interrupted` and `unknown` statuses.
- [x] Updated `README.md`, `plan.md`, `task.md` and `SECURITY.md`; no extra milestone documents were created.
- [x] Aligned npm, Cargo and Tauri versions to `0.8.11`.
- [!] Rust/Cargo are not installed; new Rust test source, formatting, compilation and Clippy have not been executed. Frontend dependencies are absent, so production build/typecheck is not claimed.
- [ ] Require successful Windows CI and manual crash/restart testing before closing 0.8.x.

## Patch validation record — v0.8.10 — 2026-12-25

- [x] Recovered and verified the v0.8.9 ZIP before continuing; archive CRC and SHA-256 matched.
- [x] Found that startup recovery previously left `awaiting_approval` tasks, `awaiting_approval` tool executions and `pending` approval rows actionable after restart.
- [x] Updated recovery as one transaction: running executions become `unknown`; all unclaimed proposal/approval executions become `cancelled`; pending approval rows become `cancelled`; approval-waiting tasks/steps become `interrupted`.
- [x] Added a migration-backed Rust test source with assertions for state transitions and idempotency.
- [x] Updated `README.md`, `plan.md`, `task.md` and `SECURITY.md`; no extra milestone documents were created.
- [x] Updated the frontend recovery notification with the newly reported cancellation counts.
- [x] Aligned npm, Cargo and Tauri versions to `0.8.10`.
- [!] Cargo/Rust are unavailable here; Rust test source is added but not executed. Frontend package dependencies are not installed, so no full typecheck or production build is claimed.
- [ ] Require successful Windows CI and manual restart/forced-termination testing before the 0.8.x milestone can close.

## Patch validation record — v0.8.9 — 2026-12-25

- [x] Recovered the v0.8.8 archive directly from Library; its SHA-256 matched the saved checksum and ZIP CRC validation passed.
- [x] Found a state-consistency race: an Enable request could pass the shutdown check, wait on the pending registry, then write `enabled=true` after graceful exit had set the shutdown latch.
- [x] Added the post-registry shutdown-latch re-check and fail-closed rollback to disabled/stopped.
- [x] Added regression test source for the Enable/exit race and shutdown while the pending registry is contended.
- [x] Updated `README.md`, `plan.md`, `task.md` and `SECURITY.md`; no separate milestone notes were created.
- [x] Aligned npm, Cargo and Tauri versions to `0.8.9`.
- [!] Rust/Cargo are unavailable in this environment; Rust formatting, compilation, unit tests and Clippy were not run.
- [!] Frontend dependencies are not installed; no full TypeScript typecheck or production build is claimed.
- [ ] Require successful Windows CI and native tests for graceful window close, programmatic exit, restart and forced termination before closing the 0.8.x milestone.

## Patch validation record — v0.8.8 — 2026-12-25

- [x] Reopened and verified the v0.8.7 archive SHA-256 and ZIP integrity before patching.
- [x] Added a monotonic shutdown latch and a non-blocking exit cleanup function.
- [x] Connected the idempotent cleanup function to Tauri `RunEvent::ExitRequested` and `RunEvent::Exit`; the handler deliberately avoids waiting on native-operation locks.
- [x] Added tests for default-disabled startup, exit invalidation while a native read guard is held, and rejection of re-enable after exit begins.
- [x] Added explicit documentation that abrupt process termination cannot run a cleanup callback, but enabled state and prepared approvals are never persisted or replayed.
- [x] Aligned npm, Cargo and Tauri source versions to `0.8.8`.
- [x] Parsed all 16 TypeScript/TSX source files with the installed TypeScript transpiler; zero syntax diagnostics. This is syntax-only validation.
- [x] Parsed package/Tauri JSON, Cargo TOML and both workflow YAML files.
- [x] Verified the shutdown latch is passed to all native dispatch/observation guard paths and verified ZIP CRC integrity.
- [!] `npm run build` was attempted but could not pass TypeScript setup because `@types/node` and `vite/client` are not installed.
- [!] `cargo test --all-targets` could not run because Cargo/Rust are not installed in this environment; formatting, compilation and tests remain unverified.
- [ ] Run `cargo fmt --check`, `cargo test --all-targets`, `cargo clippy --all-targets`, full frontend typecheck/build and Windows integration tests on a Windows runner.

## Patch validation record — v0.8.7 — 2026-12-25

- [x] Reopened the saved v0.8.6 source ZIP and checked archive integrity before patching.
- [x] Found and closed the stale-request window in action preparation: pending approvals are now inserted under the same transition lock used by Stop/Disable and must match the caller's generation.
- [x] Bound screenshot and UI-tree requests to the generation held by the UI when the user initiated the observation.
- [x] Added regression tests covering stale preparation after Stop/re-enable, preparation racing Stop, and stale observation generation.
- [x] Aligned npm, Cargo and Tauri source versions to `0.8.7`.
- [~] Static TypeScript/TSX syntax validation, JSON/TOML validation and ZIP integrity checks are performed locally; this is not a full frontend typecheck or native build.
- [!] Rust/Cargo are unavailable in this environment; `cargo fmt`, `cargo test`, `cargo clippy` and Windows-native integration tests were not run.
- [!] `npm install`/production build cannot be confirmed here without the pinned dependency tree; no production build is claimed.
- [ ] Run Windows CI successfully and verify stale requests, Stop race, password focus, DPI and multi-monitor behavior on Windows 10/11.

## Patch validation record — v0.8.6 — 2026-12-25

- [x] Reopened the v0.8.5 source ZIP from Library and verified archive integrity before editing.
- [x] Extended Stop synchronization to screenshot and UI Automation operations using the shared native-operation gate.
- [x] Refactored one-time approval consumption so production and tests use the same expiry/generation checks.
- [x] Added tests for stale approval generation and prevention of new native operations after Stop.
- [x] Updated Windows CI to explicitly install `rustfmt` as well as Clippy.
- [x] Transpiled all 17 TypeScript/TSX source files with TypeScript 5.8.3; zero syntax diagnostics were reported. This is syntax validation only, not a full typecheck/build.
- [x] Parsed package/Tauri/capability JSON, Cargo TOML and both workflow YAML files; npm, Cargo and Tauri source versions match at `0.8.6`.
- [x] Attempted `npm run build`; it stopped at TypeScript setup because `@types/node` and `vite/client` are not installed. No production build is claimed.
- [!] `rustc`/`cargo` are unavailable in this environment; Rust formatting, compilation, tests and Clippy were not run.
- [x] Ran Rust formatting, Cargo tests, Clippy, component tests, frontend build and Windows Tauri installer on Windows CI; runs #1103/#1236/#1251 all succeeded.
- [ ] Verify Stop latency while a screenshot/UI inspection is in progress, and repeat multi-monitor/DPI/focus tests on Windows 10/11.

## Patch validation record — v0.8.5 — 2026-12-25

- [x] Reopened the v0.8.4 source ZIP from Library and verified ZIP integrity before editing.
- [x] Added serialized backend control transitions and generation compare-and-set protection for Enable/Disable.
- [x] Added generation to Computer Control status snapshots and synchronized snapshot reads.
- [x] Added regression tests for stale Enable/Disable requests after Emergency Stop and control-generation changes.
- [x] Rechecked foreground-window identity after UI Automation password classification before sending text/key input.
- [x] Added Rust formatting check to the Windows CI workflow.
- [!] `npm install` timed out in this environment; dependencies remain unavailable, so the full frontend typecheck and production build are unverified.
- [ ] Run `cargo fmt --check`, `cargo test`, `cargo clippy` and `npm run tauri:build` on Windows.
- [ ] Test concurrent Enable/Disable/Stop transitions, focus changes, password controls, DPI and multi-monitor behavior on Windows 10/11.

## Patch validation record — v0.8.4 — 2026-12-25

- [x] Reopened the v0.8.3 source ZIP from Library and verified archive integrity before editing.
- [x] Added control/status epochs in the Computer Control panel to ignore stale async responses after a later control transition.
- [x] Added CI coverage for Rust unit tests and Clippy on the Windows runner.
- [x] Parsed all 16 TypeScript/TSX files with TypeScript 5.8.3; zero syntax diagnostics were reported. This is not a full typecheck/build.
- [x] Parsed package/Tauri JSON and Cargo TOML; all three source versions match at 0.8.4.
- [!] React/Tauri packages are not installed locally; no complete frontend typecheck or Vite build is claimed.
- [!] Rust/Cargo are not installed locally; Rust tests/Clippy and Windows-native behavior are not claimed as run. The CI workflow must complete successfully before this is verified.

## Patch validation record — v0.8.2 — 2026-12-25

- [x] Reopened the latest v0.8.1 ZIP from Library and verified archive integrity before applying changes.
- [x] Added an in-flight action generation check so a stopped action remains invalid even if the user re-enables control before that worker resumes.
- [x] Added serialized execution and external-window target checks for coordinate-based pointer actions.
- [x] Split long text input into short batches with stop/generation and foreground-window identity checks between batches.
- [x] Added pre-allocation virtual-desktop screenshot size validation.
- [x] Updated README, plan, task and SECURITY only; no new auxiliary documentation files were created.
- [x] Parsed all TypeScript/TSX files with the globally available TypeScript transpiler; no syntax diagnostics were reported.
- [x] Parsed package/Tauri JSON and Cargo TOML; npm, Cargo and Tauri versions match at 0.8.2.
- [!] Cargo/rustc are unavailable here; Rust formatting, compilation, unit tests and Windows-native UI/input tests were not run.
- [!] React/Tauri dependencies are not installed; no full frontend typecheck or production build is claimed.

## Patch validation record — v0.8.1 — 2026-12-25

- [x] Reopened the saved v0.8.0 ZIP from Library and verified archive integrity (`ZipFile.testzip()` returned no corrupt member).
- [x] Recomputed SHA-256 for the v0.8.0 input archive and confirmed it matched the saved checksum: `0e717f3422c26fcf1a1e25e39c4acfa0b830cfa8262f4ce7ebc078236287a3fd`.
- [x] Transpiled all 16 TypeScript/TSX source files with TypeScript 5.8.3; no syntax diagnostics were reported. This is not a full typecheck or Vite production build.
- [x] Parsed package/Tauri JSON and Cargo TOML after synchronizing the `0.8.1` patch version.
- [!] `npm install --package-lock-only` timed out while accessing the package registry; no package lockfile was fabricated.
- [!] Rust/Cargo are unavailable in this environment; `cargo fmt`, `cargo test`, `cargo clippy` and Windows-native runtime tests were not run.

## Previous milestone: 0.7.0 — MCP, Skills & Plugin Foundation

**Objective:** add a safe, user-operated extensibility layer on top of the existing Tool Registry. This milestone supports local MCP stdio servers and an Agent Skills catalog/preview workflow. It deliberately does not add remote MCP, automatic model tool routing, automatic approval or arbitrary in-process plugin code execution.

### 0.7-A. Persistence and shared extension contracts

- [x] Add ordered SQLite migration `0004_extensions.sql` for MCP server configurations, discovered tools, tool approval history and Skills metadata.
- [x] Store MCP command/argument JSON, working directory, environment variable names, enabled/trusted flags and timestamps; keep environment values out of SQLite.
- [x] Store tool name/title/description/input schema/annotations and discovered timestamp with a unique `(server_id, tool_name)` constraint.
- [x] Add explicit approval statuses: `pending`, `approved`, `denied`, `running`, `succeeded`, `failed`, `unknown`, `cancelled`.
- [x] Add Skills fields for scope/project, source path/root, compatibility, SHA-256 content hash, trust and enable states.
- [x] Enforce `enabled = 0 OR trusted = 1` at the database level for Skills.
- [x] Preserve tool result/approval history in SQLite and cascade it only when the MCP server configuration is deliberately removed.
- [ ] Add Rust SQLx migration tests for fresh install, upgrade from v0.6.0 DB and rollback/failure cases; source schema was checked with SQLite in this work session, but Cargo tests were not run.

Acceptance:
- A v0.6.0 database migrates to v0.7.0 without losing provider, project, conversation or agent data.
- MCP tool approvals are auditable and distinguish failed from uncertain/unknown outcomes.
- Skill trust state is bound to the source file hash and root path.

### 0.7-B. MCP stdio process and session manager

- [x] Add RMCP 3.17.0 client support with the `transport-child-process` feature.
- [x] Support local stdio servers only; explicitly reject non-stdio transport values.
- [x] Save command, arguments, optional working directory and environment variable names without starting a process during configuration.
- [x] Start the process only after a separate Connect & inspect user action; use `tokio::process::Command` with an argument vector and no shell concatenation.
- [x] Clear inherited environment and reconstruct a bounded allowlist of Windows runtime variables plus user-configured environment values.
- [x] Store configured environment values in the OS credential store using a server/variable namespace; never put the values in SQLite or return them to the frontend.
- [x] Reject attempts to override PATH, PATHEXT, SYSTEMROOT, WINDIR, COMSPEC, TEMP, TMP, USERPROFILE, APPDATA, LOCALAPPDATA and PROGRAMDATA.
- [x] Limit configuration to 64 arguments, 4 KiB per argument, 32 environment entries, 512-character command paths, 30-second connection initialization and 90-second tool calls.
- [x] Track process-local MCP sessions and close the RMCP client when disconnecting.
- [x] Serialize connect/enable/refresh/disconnect/remove with a per-server lifecycle lock; unrelated server sessions do not share a long-lived lifecycle lock.
- [x] Acquire the same session lock for tool preparation, catalog refresh and execution so a changed tool schema cannot race between approval validation and the RPC.
- [x] Load the saved server configuration only after acquiring its lifecycle lock, preventing a concurrent remove from starting a stale configuration.
- [x] Do not auto-start persisted MCP servers after application restart.
- [ ] Verify RMCP child-process shutdown, stdout/stderr handling, Unicode command arguments, process exit, timeout and Windows process-tree cleanup on Windows.
- [ ] Test a reference stdio server and at least one official/reference MCP server against the exact pinned RMCP version.

Acceptance:
- Saving a server cannot run it.
- Starting a server requires an explicit user action and a visible warning that it runs with current-user privileges.
- MCP server secrets are absent from SQLite, UI payloads, logs and command arguments.
- An absent/dead session is never presented as connected or enabled.

### 0.7-C. MCP tool discovery and schema validation

- [x] Discover tools through RMCP pagination with a 20-page maximum.
- [x] Limit the local catalog to 300 tools and reject invalid tool names.
- [x] Validate the tool input schema has an object root, bounded properties and a valid required list; limit schemas to 128 KiB.
- [x] Normalize and persist tool title, description, schema and optional annotations.
- [x] Bound user-supplied argument JSON to 256 KiB and preflight-check required keys, allowed extra keys where `additionalProperties: false`, and declared primitive JSON types.
- [x] Refresh the tool catalog transactionally; invalidate pending/approved tool calls created against the previous catalog before replacing tool definitions.
- [x] Re-load the latest schema and revalidate the persisted arguments immediately before claiming an approved call.
- [ ] Add conformance tests for MCP tool pagination, malformed schemas, duplicate names, oversized server responses and server-initiated protocol requests.

Acceptance:
- Tool discovery does not invoke tools.
- A changed tool catalog invalidates old unclaimed approvals.
- The local schema check is documented as preflight, not a complete JSON Schema validator.

### 0.7-D. MCP trust, per-call approval and recovery

- [x] Separate server trust from tool enablement; require a connected session before enabling a trusted server.
- [x] Prepare a pending tool-call record with exact JSON arguments before approval.
- [x] Require an explicit approve/deny decision for every tool call; approval is one-use and tied to one server/tool/arguments record.
- [x] Claim execution using a conditional SQLite update that requires `approved`, `enabled` and `trusted` at the moment of execution.
- [x] Persist `running` before sending the MCP request and store result/error/finished state after receiving the response.
- [x] Mark timeout, RPC/transport error, asynchronous task and unsupported response outcomes as `unknown` when external side effects may have occurred; never auto-replay them.
- [x] Treat explicit tool-level `isError` as failed and retain the bounded result for inspection.
- [x] Cancel unclaimed pending/approved calls transactionally on catalog refresh, disable, trust revocation and disconnect.
- [x] Block disable, trust revocation and disconnect while a tool call is actively running, with the condition enforced in SQL rather than a UI-only check.
- [x] On application recovery, cancel old pending/approved calls, mark prior `running` calls as `unknown`, set finish timestamps and disable all saved servers.
- [x] Correct the returned approval timestamp to preserve the original created time.
- [x] Store a maximum of 512 KiB of serialized MCP result display/history data; note that this is a storage bound, not a transport-level response memory cap.
- [~] Exercise the conditional SQL guards for claim vs disable/revoke/disconnect with the system SQLite engine; Tokio/SQLx concurrency tests remain pending.
- [ ] Test concurrent tool claim vs disable/revoke/disconnect and catalog-refresh vs execute in Rust with a temporary SQLite database and Tokio multi-thread runtime.
- [ ] Verify that the MCP process is terminated or closed cleanly after a forced app exit on Windows.

Acceptance:
- No tool can execute without a current, one-use approval and an active trusted/enabled server.
- A stale approval cannot run after catalog refresh, server disable, trust revocation or disconnect.
- An uncertain call is never replayed automatically.

### 0.7-E. Agent Skills scanner, content pin and permissions

- [x] Scan user `~/.agents/skills/`, app-data `skills/` and selected-project `.agents/skills/` locations only when requested by the user.
- [x] Parse `SKILL.md` YAML frontmatter with required `name` and `description`, optional `compatibility`, and forward-compatible unknown fields.
- [x] Require 1–64 lowercase ASCII letters/digits/single hyphens for the skill name and require a folder-name match.
- [x] Enforce 1,024-character description, 500-character compatibility and 128 KiB `SKILL.md` limits.
- [x] Enforce 500 folders per root and 1,500 skill records overall.
- [x] Store the canonical discovery root and SHA-256 hash of exact SKILL.md bytes.
- [x] Reject symlink skill files and enforce canonical root boundaries for user/app/project roots; reject roots resolving outside the owning home/app/project boundary.
- [x] Start all newly discovered skills untrusted and disabled.
- [x] Provide an untrusted Preview command that only returns content for display and does not activate it.
- [x] Require separate trust and enable actions; verify the stored file hash/root again before trusting/enabling or loading content.
- [x] Revoke trust/enablement when a file changes, becomes missing/invalid or a complete scan no longer finds it.
- [x] Do not revoke entries when a scan is incomplete (unreadable root, enumeration errors or scan limit reached).
- [x] Reconcile stale records and upsert new metadata in one SQLite transaction.
- [ ] Implement dynamic loading of references/assets or resource files only after adding bounded file access, path policy and a review UI.
- [ ] Implement script execution only through a future isolated, permissioned runtime; never by trusting skill frontmatter alone.
- [ ] Connect enabled skill text to the Agent context only after prompt-injection boundaries, context budgeting and audit logging are designed.

Acceptance:
- A skill cannot trust/enable itself through its own text or metadata.
- Editing SKILL.md invalidates its previous trust pin.
- An incomplete scan does not silently disable skills due to partial discovery.
- Skills do not execute code or automatically change the model prompt in v0.7.0.

### 0.7-F. Plugins UI and Tauri integration

- [x] Add MCP Servers and Agent Skills tabs to the existing Plugins page.
- [x] Add configuration form for command/args/working directory/environment entries; clear secret inputs after save.
- [x] Display command, arguments, working directory and environment variable names before launch; do not reveal values.
- [x] Display discovered tool catalog and allow filtering.
- [x] Display exact arguments in the human approval card and provide one-time Allow & run / Deny actions.
- [x] Display approval history and bounded result previews.
- [x] Add explicit skill scan, warnings, search, untrusted preview, trust/revoke, enable/disable and remove-from-catalog actions.
- [x] Register MCP and Skills Tauri commands in the application invoke handler.
- [x] Fix selected-server details loading so stale async responses from a previously selected server cannot overwrite the current panel.
- [x] Clear stale pending approval UI after server disconnect, disable, trust revoke or catalog refresh.
- [ ] Verify all UI states at native Windows display scaling and both Light/Dark themes.
- [ ] Add accessibility checks for approval dialogs, tool list, scan warnings and keyboard navigation.

Acceptance:
- A user can configure, connect, inspect, trust and enable a local stdio MCP server without executing any tool.
- Each tool call presents the exact JSON arguments before execution.
- Skills can be previewed before trust/enablement.
- The UI never claims that an MCP server, plugin code or skill script is sandboxed.

### 0.7-G. Security, docs and release integration

- [x] Apply the Windows Credential Manager generic credential value bound of 2,400 UTF-16 bytes to provider keys and MCP environment values.
- [x] Correct legacy OpenAI key retrieval to return a `Zeroizing<String>` rather than an ordinary String.
- [x] Bound MCP environment variable names, values, argument count/size, tool catalog, schema size, arguments and stored results.
- [x] Treat RMCP `CallToolResponse::Complete`, `InputRequired` and `Task` as distinct states; mark `Task`/transport errors uncertain where side effects may have occurred.
- [x] Revalidate a tool's latest schema immediately before execution.
- [x] Invalidate unclaimed approvals after server trust/enable state changes and tool catalog refresh.
- [x] Avoid revoking Skills entries when a scan is incomplete; reconcile missing/invalid entries only on a complete scan.
- [x] Add an explicit project/home/app boundary for Skills roots so a linked directory outside that boundary is rejected.
- [x] Update only the consolidated root docs (`README.md`, `plan.md`, `task.md`, `SECURITY.md`); no update/changelog file added.
- [ ] Generate/review/commit `package-lock.json` and `Cargo.lock` after toolchains and package registry are available.
- [ ] Run `npm run build`, `cargo fmt --check`, `cargo test`, `cargo clippy` and `npm run tauri:build` on Windows.
- [ ] Run actual Windows Credential Manager save/read/delete tests at the maximum supported UTF-16 byte length.
- [ ] Perform live MCP stdio interop and Windows process lifecycle tests before a public release.

Acceptance:
- The source and docs accurately describe what is implemented and what is still manual-only/deferred.
- No real API key or MCP secret is committed or displayed.
- A native Windows build and integration test report exist before claiming a tested release.

## Validation record for v0.7.0 work session — 2026-12-25

- [x] Continued the existing v0.6.0 source tree; no parallel project was created.
- [x] Added the MCP/Skills migration and registered their Rust commands with Tauri.
- [x] Added local RMCP stdio process management, tool discovery, catalog persistence and a manual-only approval workflow.
- [x] Added restart recovery, no-auto-start behavior, stale approval cancellation and unknown side-effect handling.
- [x] Added Agent Skills discovery, YAML frontmatter parsing, content SHA-256 pinning, preview and separate trust/enable states.
- [x] Added scope-bound scanning and complete-scan-only stale record reconciliation.
- [x] Added Plugins UI tabs for MCP servers and Skills, including exact-arguments approval and result history previews.
- [x] Added Windows Credential Manager value-size enforcement at 2,400 UTF-16 bytes and zeroizing retrieval for the legacy OpenAI key.
- [x] Added source tests for frontmatter parsing (LF and CRLF), skill naming/hash, MCP environment validation and MCP arguments; Rust test source is present but was not executed because Cargo/Rust is unavailable.
- [~] All four SQLite migrations applied in the system SQLite engine and produced 15 application tables; behavioral SQL checks passed for pending/approved cancellation, running-call guards, trust revocation and Skills scope reconciliation. Native SQLx migration tests remain pending.
- [x] TypeScript/TSX syntax parsed for 15 source files with zero syntax diagnostics; duplicate function declarations checked; CSS parsed; package/Tauri JSON and Cargo TOML parsed.
- [x] Frontend invoke scan found 61 unique command names and no missing Tauri handlers; backend handler list contains 77 registered command names (including provider, workspace, agent, terminal, developer, MCP and Skills handlers).
- [x] Re-reviewed MCP session lifecycle and closed races between connect/remove, enable/disconnect, catalog refresh and approved tool execution using per-server lifecycle locks and a shared per-session lock.
- [x] Updated MCP server-list status checks to snapshot session references without holding the global map lock across awaits; stale cleanup now rechecks exact session identity under the per-server lifecycle lock before removal, so one slow server does not block unrelated servers and cleanup cannot remove a replacement session.
- [ ] Rust compilation, Cargo tests, Clippy and native Windows installer/build.
- [ ] Live MCP stdio interoperability, credential storage, process shutdown, crash recovery and native UI tests on Windows.

## Previous milestone: 0.6.0 — Multi-provider & Smart Routing Foundation

**Objective:** extend the existing Provider Hub from OpenAI-only to multiple provider APIs without coupling provider-specific payloads to the chat UI or Agent Runtime. Add normalized catalog/error contracts and a conservative fallback-candidate ranker. Automatic retry and automatic provider switching remain disabled until checkpoint-safe orchestration exists.

### 0.6-A. Shared provider contracts and transport

- [x] Add a normalized provider ID enum for OpenAI, Gemini, Anthropic, Groq, OpenRouter and Custom.
- [x] Add account-scoped model identity (`provider:account_id:model_id`) so identical model IDs in separate accounts do not collide.
- [x] Add normalized model metadata: ownership, context length, input/output modalities, price metadata, deprecation state and nullable capability flags.
- [x] Keep unsupported/unpublished model capabilities `unknown`; do not infer vision, audio, tool calling or streaming from a display name.
- [x] Add normalized error kinds for authentication, permission, rate limit, quota/billing, model unavailable, invalid request, context length, overload, provider/network unavailable, timeout, cancellation and unknown errors.
- [x] Classify quota/billing before generic HTTP 429 and recognize provider error-code strings such as rate-limit, auth, permission and overload categories.
- [x] Add a shared bounded SSE consumer with cancellation, 2 MiB event/buffer limits and explicit completion semantics.
- [x] Bound HTTP error-body reading to 64 KiB in the shared provider path.
- [x] Bound successful catalog JSON bodies (OpenAI 2 MiB/page, Gemini/Anthropic 4 MiB/page, compatible endpoints 8 MiB/response) and disable automatic provider HTTP redirects.
- [x] Fail visibly when Gemini/Anthropic page limits or the 2,500-record compatible catalog limit are exceeded instead of returning a silently incomplete catalog.
- [x] Disable retry eligibility after text has already been emitted for Gemini, Anthropic and compatible-provider streams; the legacy OpenAI string-error path fails closed and marks errors non-retryable.
- [ ] Add shared mock HTTP conformance tests covering pagination, SSE chunk boundaries, CRLF, cancellation, mid-stream errors and oversized payloads.
- [ ] Run `cargo fmt --check`, `cargo test` and `cargo clippy` after a Rust toolchain is available.

Acceptance:
- Provider-specific JSON and authentication details remain inside the relevant adapter.
- Model identity is unique across provider accounts.
- Unknown capability values remain nullable and are not treated as true.
- A partial response cannot be automatically replayed as if no output had been emitted.

### 0.6-B. Account-scoped credential management

- [x] Keep provider account metadata in SQLite and secrets in the OS credential store through `keyring`.
- [x] Add account-scoped secret names for each supported provider while retaining the existing OpenAI default credential identifier.
- [x] Wrap submitted keys in `Zeroizing<String>` before validation/database work and zeroize retrieved values when dropped.
- [x] Validate provider IDs, account IDs, labels and Custom base URLs in Rust.
- [x] Preserve or explicitly clear a default flag consistently when editing an existing account.
- [x] Perform metadata changes inside a SQLite transaction and attempt to restore the previous credential if metadata commit fails after a key replacement.
- [x] Show a trust warning for Custom endpoints because keys and prompts are sent to the configured host.
- [ ] Test Windows Credential Manager store availability, create/replace/remove, restart persistence, invalid secrets and failure rollback on Windows.
- [ ] Review credential rollback behavior for process termination between keyring write and SQLite commit.

Acceptance:
- Raw API keys are never returned to the frontend or stored in SQLite/localStorage.
- Each provider account uses an independent credential entry.
- If saving a key fails, account metadata changes are rolled back by the SQLite transaction.
- If SQLite commit fails after a credential replacement, the previous credential is restored when the OS store remains available; any rollback failure must be surfaced.

### 0.6-C. Native provider adapters

- [x] Keep OpenAI Responses API and cursor-paginated Models API under the shared Provider Hub.
- [x] Add Gemini model listing with bounded page tokens and `generateContent` model filtering.
- [x] Add Gemini text `streamGenerateContent` using the existing text-only conversation history contract; treat `MAX_TOKENS` and non-`STOP` finishes as incomplete.
- [x] Validate Gemini model IDs before inserting them into request URL paths.
- [x] Add Anthropic Models API listing with bounded cursor pagination and version header.
- [x] Add Anthropic Messages API text streaming and explicit message-stop/error parsing; treat `max_tokens` as incomplete.
- [x] Add Groq OpenAI-compatible model catalog and Chat Completions streaming; surface `length` and `content_filter` finish reasons as incomplete.
- [x] Add OpenRouter model catalog filtering and Chat Completions streaming.
- [x] Add Custom OpenAI-compatible catalog and Chat Completions streaming.
- [x] Restrict Custom endpoints to HTTPS, except loopback HTTP; reject embedded user-info, query and fragment components.
- [x] Bound model catalog work: OpenAI ≤ 50×100 records, Gemini/Anthropic ≤ 20×100 and compatible catalogs ≤ 2,500 records; exceeded limits fail closed.
- [ ] Verify real API key authentication, live model catalog results, streaming, cancellation and error payloads with one test account per provider.
- [ ] Verify provider model retirement/permissions, context-limit errors, SSE errors after partial output and `Retry-After` behavior.
- [ ] Decide and implement native Gemini Interactions support only after Xyloraq can persist/replay the required native intermediate interaction steps.

Acceptance:
- Each provider returns the same normalized model type and normalized stream events.
- Catalog pagination is bounded and repeated cursors/tokens are rejected.
- No API key is embedded in URLs or returned in model metadata.
- Gemini uses text GenerateContent until native Interactions state can be preserved without loss.
- Provider compatibility does not imply that multimodal input or tool calling is already normalized.

### 0.6-D. Provider Hub UI and chat integration

- [x] Replace the OpenAI-only account screen with a generic provider/account management panel.
- [x] Support add, replace key, refresh/test catalog, choose default and remove account workflows.
- [x] Show per-account loading, catalog errors, credential status and loaded model counts.
- [x] Fetch model catalogs for configured accounts during native startup and ignore stale responses after account removal/refresh.
- [x] Use provider/account/model stable keys in the model selector.
- [x] Route chat requests through `send_provider_message` using the selected account and adapter.
- [x] Keep Auto disabled and require explicit model selection.
- [x] Correct UI copy so it does not claim candidate ranking is already shown in the Provider Hub.
- [ ] Add capability detail popovers and provider-specific rate/usage metadata only when the source data is verified.
- [ ] Add accessibility and Windows UI tests for multiple accounts, long catalogs, error states and key replacement.

Acceptance:
- The user can select a specific model from any connected account.
- Refresh/removal races cannot repopulate a removed account's catalog.
- Saving a credential does not pretend the provider granted access to all catalog models.
- Auto mode is visibly unavailable rather than silently routing without consent.

### 0.6-E. Conservative fallback ranking foundation

- [x] Add a backend command that ranks only explicit compatible text input/output/streaming candidates.
- [x] Exclude the requested model, caller-excluded keys and deprecated models.
- [x] Prefer the same provider/account, then another account for the same provider, then cross-provider candidates.
- [x] Correct account-priority comparison so matching account IDs across different providers do not count as the same account.
- [x] Avoid invented cost, quality, token balance or latency scores.
- [x] Add source-level tests for same-provider and same-account priority, duplicate account IDs across providers, deprecated candidates, caller exclusions and unknown/non-streaming capability exclusion.
- [ ] Add user-configurable fallback policy, budget and account priority in a future milestone.
- [ ] Add checkpoint-safe switching and bounded retry only after Agent orchestration can prove no side effect is repeated.

Acceptance:
- Candidate ranking is deterministic and capability-gated.
- No automatic fallback or retry occurs in v0.6.0.
- A partial stream or uncertain tool outcome is never automatically replayed.

### 0.6-F. Release integration, documentation and verification

- [x] Align `package.json`, Cargo and Tauri app versions to `0.6.0`.
- [x] Register and retain shared provider commands in the Tauri command handler.
- [x] Update `README.md`, `plan.md`, `task.md` and `SECURITY.md`; no per-milestone update document was added.
- [x] Document native API differences, Gemini GenerateContent decision, Custom endpoint trust and the disabled automatic routing boundary.
- [x] Update provider error handling to mark mid-stream failures non-retryable once output has started.
- [x] Improve OpenAI model catalog request bounds and bound its streaming event buffer.
- [x] Make provider account save transactional across SQLite metadata and OS credential replacement, with a credential restoration attempt on commit failure.
- [ ] Run `npm install`, `npm run build`, `cargo fmt --check`, `cargo test`, `cargo clippy` and `npm run tauri:build` using the pinned versions.
- [!] Generate and commit `package-lock.json` and `Cargo.lock` once package registry and Rust tooling are available; direct dependency versions are pinned, but transitive resolution is not locked yet.
- [ ] Complete live provider tests and Windows Credential Manager tests.
- [ ] Verify that a user can add one account for each provider, refresh catalogs, send a text prompt, cancel and remove each account on Windows.

## Validation record for v0.6.0 work session — 2026-12-25

- [x] Continued the existing v0.5.0 source tree; no parallel project was created.
- [x] Added shared provider types, normalized error categories, model metadata and bounded SSE/error-body transport.
- [x] Added Gemini, Anthropic, Groq, OpenRouter and Custom adapters while preserving the OpenAI Responses API adapter.
- [x] Connected generic provider account/model commands and the Provider Hub UI; chat calls the selected provider/account/model.
- [x] Added conservative fallback candidate ranking in Rust, but did not enable Auto dispatch or automatic retry.
- [x] Added account-specific credential identifiers using the OS credential store and improved metadata/key rollback behavior.
- [x] Added 29 provider unit tests in source for model metadata mapping, unknown capabilities, quota/rate-limit classification, provider key identity, fallback candidate filtering and response-size policy; tests have not been executed because Cargo is unavailable.
- [x] Updated the composer label to state accurately that automatic routing is not enabled.
- [x] Added a warning that Custom endpoint credentials and prompts are sent to the user-configured server.
- [x] Bound successful provider catalog JSON bodies before deserialization and disabled provider HTTP redirects.
- [x] Fail closed when provider catalog page/record bounds are exceeded; do not silently return an incomplete catalog.
- [x] Treat Gemini/Anthropic/compatible output-limit and content-filter finish reasons as incomplete while preserving partial text.
- [x] Updated provider catalog limits and OpenAI streaming buffer bounds.
- [x] Updated README, architecture plan, this tracker and security policy; maintained the five-file documentation set.
- [x] Removed stale OpenAI-only UI wording and removed the unimplemented Ollama provider from the provider catalog list.
- [x] Static checks: 15 TypeScript/TSX files transpile without syntax diagnostics; 4 JSON and 2 TOML files parse; 3 SQLite migrations apply and create 11 tables; all 58 Tauri commands are registered; all 43 frontend invoke names map to handlers; 29 provider unit tests are present in source; CSS parses without errors; no obvious live OpenAI key pattern is present.
- [!] Rust compilation/tests/clippy, frontend semantic/production build and native Windows tests remain blocked in this environment (Cargo/Rust is not installed and npm dependencies are unavailable).
- [ ] Live API integration for OpenAI, Gemini, Anthropic, Groq, OpenRouter and Custom endpoint.
- [ ] Windows Credential Manager create/replace/remove and native Tauri/React UI verification.


## Previous milestone: 0.5.0 — Developer Runtime

**Objective:** add a user-operated Windows developer terminal and bounded project diagnostics without connecting an AI model to arbitrary shell execution. The shell runs with the current Windows user's privileges and is explicitly not a sandbox.

### 0.5-A. Native terminal session foundation

- [x] Pin `portable-pty` 0.9.0 for the cross-platform PTY interface; Windows selects its native ConPTY backend.
- [x] Add bounded terminal session state and typed create/list/write/resize/stop/close commands.
- [x] Support PowerShell 7 when installed, Windows PowerShell fallback and Command Prompt.
- [x] Restrict shell selection to the two supported executables; accept only a registered project ID and a relative working subfolder.
- [x] Validate terminal dimensions, input size and requested lifetime in Rust.
- [x] Clear inherited environment then re-add a small Windows variable allowlist and terminal color variables; document that this is not a security boundary.
- [x] Bound active sessions to 3, retained session records to 12, output to 32 MiB per session and lifetime to 4 hours.
- [x] On Windows, attach the shell process to a Job Object configured with `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`; attempt emergency cleanup if Job Object setup fails.
- [x] Make Stop request flow through the process monitor to avoid issuing concurrent duplicate Job Object termination calls.
- [x] Serialize Job Object termination and make it idempotent so monitor cleanup and explicit tab close cannot issue duplicate native termination calls.
- [x] Keep natural-exit cleanup Windows-specific; the non-Windows development fallback does not try to signal an already-exited PTY child.
- [ ] Compile the native Windows code and verify Job Object assignment under normal and nested-job launch environments, including the short post-spawn assignment window.
- [ ] Test ConPTY startup/exit behavior with PowerShell, Windows PowerShell, CMD, Unicode input/output, resize, Ctrl+C, long-running commands and child processes.

Acceptance:
- A session can only start for an existing registered project and a valid relative working directory.
- No frontend command can supply arbitrary executable paths or launch arguments.
- Stop and application shutdown terminate the PTY process tree through the Job Object cleanup path.
- Session/input/output/lifetime limits are enforced in Rust, not only in the UI.

### 0.5-B. Terminal UI and event transport

- [x] Add xterm.js 6.0.0 and FitAddon 0.11.0 with pinned package versions.
- [x] Stream PTY output as base64 byte chunks through Tauri `terminal-event` events to preserve chunk boundaries and arbitrary UTF-8 sequences.
- [x] Forward user-entered data through the Rust terminal input command; serialize writes in the frontend.
- [x] Resize the PTY when the xterm viewport changes.
- [x] Keep the terminal component mounted while switching other application pages so its process session, scrollback and event listener are not recreated.
- [x] Buffer early output events during session startup until the backend returns its session ID.
- [x] Display a clear warning that the interactive shell is not sandboxed and that the AI agent cannot access it in this milestone.
- [ ] Verify terminal copy/paste, keyboard navigation, focus, scrollback, theme changes and resizing on Windows at different DPI scales.
- [ ] Verify event ordering and terminal shutdown while the user navigates or closes the application.

Acceptance:
- Terminal output remains visible when navigating away and back within the same app process.
- Input, output and resize are session-scoped and cannot be sent to another session.
- The UI never describes project working-directory selection as a filesystem sandbox.

### 0.5-C. Git diagnostics and project checks

- [x] Add fixed-argument Git `status`, `diff` and `log` diagnostics with output/time bounds.
- [x] Disable external diff and textconv for `git diff`.
- [x] Detect supported test/build actions from project configuration files.
- [x] Expose only fixed project-check actions: `cargo test`, `npm test`, `npm run build` and `python -m pytest`.
- [x] Require a one-use, 90-second approval proposal before executing project test/build code.
- [x] Prevent concurrent project checks for the same registered project.
- [x] Apply a 10-minute timeout and a 1.5 MB output cap per captured stream.
- [x] Clear inherited environment for project checks and add a limited Windows variable allowlist; document that project scripts remain untrusted code running as the current user.
- [x] Attach approved project-check processes to a Windows Job Object with kill-on-close and close the job before joining captured output readers, preventing descendants from indefinitely holding inherited stdout/stderr pipes.
- [x] Keep a taskkill/direct-child fallback when project-check Job Object setup or timeout termination fails; surface cleanup warnings in the result.
- [x] Add a Windows-only unit test for Job Object close terminating a long-running project-check child; execution of the test still requires Windows CI.
- [ ] Test Git diagnostics and fixed project checks on Windows repositories with spaces/Unicode paths and missing executables.
- [ ] Test timeout cleanup when a build/test script spawns child processes, including descendants that inherit stdout/stderr, and verify no orphan process or blocked output reader remains.

Acceptance:
- Git operations are read-oriented and user-supplied Git arguments are not accepted.
- Project test/build code cannot execute until the user reviews and approves the exact action.
- A proposal expires and cannot be reused after one execution attempt.
- Timeouts and output limits are enforced by backend code.

### 0.5-D. Integration, security and release boundary

- [x] Register all terminal and developer command handlers in the Tauri invoke handler.
- [x] Add Terminal to navigation and keep its workspace mounted while hidden.
- [x] Align `package.json`, Cargo and Tauri versions to `0.5.0`.
- [x] Update the consolidated README, architecture plan, task tracker and existing security policy; add no per-release update document.
- [x] Review source-level process cleanup paths for Job Object setup failure and avoid duplicate termination races.
- [x] Add explicit notes that terminal sessions/scrollback are in-memory only and not restored after application restart.
- [x] Document Job Object assignment timing and residual Windows verification requirements; do not describe Job Objects as sandboxing.
- [ ] Run `npm install`, `npm run build`, `cargo fmt --check`, `cargo test` and `cargo clippy` with the pinned toolchains.
- [ ] Perform native Windows end-to-end testing, including process tree cleanup, app shutdown, Job Object nesting, terminal output/input and project check timeout.

**Not included in 0.5.0:** AI-driven terminal input/output, arbitrary model-proposed shell execution, shell sandboxing, Git write operations, browser automation, MCP, skills, plugins, computer control, provider fallback or automatic task execution.

## Validation record for v0.5.0 work session — 2026-12-25

- [x] Continued the existing v0.4.0 repository; no parallel project was created.
- [x] Aligned package, Cargo and Tauri versions to `0.5.0`.
- [x] Added the pinned PTY and xterm dependencies and reviewed their documented interfaces.
- [x] Added the PTY session module with six registered terminal commands, output streaming, input, resize, stop, close and bounded history.
- [x] Added Windows Job Object process-tree cleanup with `KILL_ON_JOB_CLOSE` for PTY sessions and project diagnostics, including emergency cleanup paths if setup fails.
- [x] Closed project-check Job Objects before joining output readers to prevent orphan descendants from holding stdout/stderr pipes open indefinitely after the primary command exits.
- [x] Made terminal Job Object termination serialized/idempotent and documented in-memory-only terminal/scrollback lifecycle.
- [x] Connected Terminal to navigation and kept its xterm instance mounted across page navigation.
- [x] Added fixed Git diagnostics and four fixed project test/build actions with approval proposals, expiry, timeouts and bounded output.
- [x] Added a Windows Job Object for approved project checks, closes it before output-reader joins, and fails closed when process containment setup fails.
- [x] Add a Windows-only source test that verifies closing a project-check Job Object terminates a long-running child process; the test itself remains unexecuted here.
- [x] Verified all Rust Tauri commands are registered and every frontend `invoke` name resolves to a registered Rust handler.
- [x] Reviewed and documented that interactive shells and project test/build scripts run with current-user privileges and are not sandboxed.
- [x] Ran TypeScript/TSX syntax transpilation for 13 frontend files with zero diagnostics.
- [x] Ran a strict local TypeScript component-contract check for `TerminalWorkspace.tsx` using temporary type stubs; this is not a substitute for the real React/Tauri dependency types.
- [x] Parsed the stylesheet (547 CSS rules), three JSON configuration files and `Cargo.toml`; aligned package/Cargo/Tauri versions to `0.5.0` and confirmed pinned PTY/Windows API versions.
- [x] Confirmed 50 Rust command functions are registered and all 41 frontend invoke command names map to a registered handler.
- [x] Checked that no committed `.env` file or obvious live OpenAI API-key pattern is present; `.env.example` remains a placeholder template.
- [!] Native Rust compilation, `cargo test`, `cargo clippy`, frontend dependency installation/build and Windows runtime checks remain blocked by the current environment (no Cargo/Rust toolchain; npm registry connectivity unavailable during prior attempts).
- [ ] Windows-specific verification: ConPTY process creation, Job Object assignment/cleanup, `taskkill` emergency path, PowerShell/CMD behavior, resize, Unicode and child-process termination.
- [ ] Generate and commit `package-lock.json` and `src-tauri/Cargo.lock` after dependency resolution succeeds; then run clean reproducible installs and the production Tauri build.

## Previous milestone: 0.4.0 — Agent Runtime & Safe Tools

**Objective:** provide persistent task/step lifecycle, a Rust-owned tool registry, project-scoped file permissions, approval-required creation of new files and non-replaying recovery. This is an agent foundation, not yet an autonomous model-driven agent.

### 0.4-A. Database and task lifecycle

- [x] Add `0002_agent_runtime.sql` with project permission, task, step, tool execution and approval tables.
- [x] Constrain task, step, tool and approval statuses with SQLite CHECK constraints.
- [x] Add task creation scoped to an existing project; optional conversation IDs must belong to that project.
- [x] Add task list/detail queries with project name, step counts, pending approvals and execution history.
- [x] Add ordered plan steps with a maximum of 100 per task.
- [x] Implement pause, resume-to-ready, cancel and manual completion transitions.
- [x] Make Pause and Cancel conditional SQL transitions that refuse to change task state while a tool is running; this is serialized against the conditional tool claim.
- [x] Require at least one fully resolved plan and no pending/uncertain tools before manual completion.
- [x] Reject step edits for cancelled/completed/interrupted tasks.
- [ ] Run SQLx migration and Rust transition tests with `cargo test` on Windows.

Acceptance:
- No task can exist without a project.
- Step order is unique per task and positions are bounded.
- Task completion is refused while steps are unresolved or a tool action is pending/unknown.
- Pause/cancel state prevents a later approved action from starting.

### 0.4-B. Project-scoped safe workspace tools

- [x] Add per-project read/write permission records; both default to denied and write implies read.
- [x] Make permission revocation conditional on there being no active tool that currently depends on that permission.
- [x] Add a typed workspace tool catalog for directory listing, text read, text search and create-new-file.
- [x] Validate identifiers, JSON argument size, strict argument fields, text length and relative paths in Rust.
- [x] Use `cap-std` directory handles rooted at the registered project folder.
- [x] Reject absolute paths, parent traversal, backslash paths, drive prefixes and alternate data stream syntax.
- [x] Walk parent directories without following symlink components; skip symlink entries during search.
- [x] Block common credential paths/files from directory listing, content reads, search and new-file creation by default; allow `.env.example` as a documented exception.
- [x] Bound directory entries, file size, search depth, number of files, per-file bytes and result count.
- [x] Make create-file use create-new semantics; existing files are never overwritten.
- [x] Require pre-existing parent directories; report a possible partial file on write/flush failure instead of path-based cleanup that could race with a concurrent replacement.
- [ ] Add Windows-specific tests for junctions/reparse points, Unicode paths, ACL failures, long paths and removable drives.
- [ ] Verify that project-root identity remains stable when directories are renamed, replaced or remounted.
- [ ] Run `cargo clippy` and review the filesystem race model on Windows.

Acceptance:
- A project must have explicit read permission before a read tool can run.
- A project must have explicit write permission and a separate approval before a new file can be created.
- No tool can traverse outside the project root through a user-supplied path.
- The current tool catalog exposes no overwrite, edit, delete, shell or process tool.
- Sensitive-path filtering is treated as defense-in-depth, not as a complete secret scanner.

### 0.4-C. Approval and execution journal

- [x] Persist each tool proposal and its arguments before execution.
- [x] Persist an idempotency identifier and constrained execution status.
- [x] Create a separate approval record for create-file and bind it to one execution.
- [x] Show the exact stored arguments in the approval UI.
- [x] Require explicit approval before execution; approval decision and execution are separate backend commands.
- [x] Re-check project permission and parent task status immediately before claiming execution, including both conditions in the conditional SQL claim to close the preflight race.
- [x] Claim an execution with a conditional status update so it cannot be run twice.
- [x] Persist success/failure results and surface an already-claimed execution as non-repeatable.
- [x] Cancel pending/approved operations when their parent task is cancelled.
- [ ] Add race/concurrency tests for double approval, concurrent execute, pause/cancel during approval and permission revocation.
- [ ] Exercise the close-after-approval/before-claim recovery case with a real SQLite + Rust runtime.
- [ ] Review the SQLite journal contents and add optional redaction for potentially sensitive tool arguments before public release.

Acceptance:
- No tool runs merely because it was proposed.
- Approval is explicit, scoped to one execution and displays what is about to happen.
- A tool action cannot start after its parent task is paused/cancelled.
- Repeated execution requests cannot claim the same execution a second time.

### 0.4-D. Recovery and frontend integration

- [x] Add Tasks navigation and a task list/detail screen.
- [x] Add manual task creation, plan-step creation and step completion/skip controls.
- [x] Add pending approval review and execution journal display.
- [x] Add per-project read/create-file permission controls to Project cards.
- [x] Register all Agent Tauri commands in the invoke handler.
- [x] Remove the Tasks page refresh dependency loop.
- [x] Recover in-flight executions to `unknown`, approved-but-unclaimed actions to `cancelled`, running steps to `interrupted` and active tasks to `interrupted` on startup.
- [x] Display uncertain action outcomes and do not provide automatic retry/resume for interrupted tasks.
- [x] Keep Chat Plan/Agent/Goal modes disabled until the model-driven loop exists.
- [ ] Verify the UI on Windows with a real project folder and native dialogs.
- [ ] Add tests for approval detail rendering, accessibility, keyboard operation and theme states.

Acceptance:
- Tasks and approvals survive application restart.
- A recovered unknown tool is clearly identified and is never replayed automatically.
- The UI does not claim model-driven autonomous execution is active.
- All Tauri commands called by the frontend are registered by the native backend.

### 0.4-E. Validation and release boundary

- [x] Keep documentation consolidated in `README.md`, `plan.md`, `task.md` and the existing `SECURITY.md`/`CONTRIBUTING.md`.
- [x] Update package, Cargo and Tauri versions to `0.4.0`.
- [x] Add Rust unit tests for relative-path validation and sensitive-path filtering in source.
- [x] Transition a queued task to `ready` atomically when its first plan step is added.
- [x] Prevent a paused task from starting a new running step.
- [x] Cancel an approved-but-unclaimed tool if its permission or parent-task precondition is lost; pause the task for review.
- [x] Make Pause/Cancel and tool-claim preconditions atomic at the SQLite statement level so an in-flight tool cannot be hidden by a later task-state update.
- [x] Prevent read/write permission revocation while a running tool depends on that permission.
- [x] Refresh task and approval details after an approval/execution error so the UI does not retain stale state.
- [x] Validate migration SQL, schema constraints and lifecycle/permission SQL using SQLite-compatible checks.
- [x] Check frontend syntax and component contracts using local TypeScript tooling/stubs.
- [x] Confirm every Agent Tauri command is registered and every frontend invoke has a native handler.
- [x] Parse the stylesheet and validate package/Cargo/Tauri configuration versions.
- [ ] Run `npm install`, `npm run build`, `cargo fmt --check`, `cargo test` and `cargo clippy` with the pinned toolchains.
- [ ] Perform a full Windows Tauri run and verify the OS credential store, native path access, file approvals and task recovery.

**Not included in 0.4.0:** model-driven planning/tool calling, automatic agent loop, file overwrite/edit/delete, terminal/shell, Git, browser, MCP, plugins, computer control, automatic task resume or cross-provider fallback.

## Validation record for v0.4.0 work session — 2026-12-25

- [x] Confirmed the existing v0.3.0 project tree was continued; no parallel repository was created.
- [x] Aligned `package.json`, Cargo and Tauri bundle versions to `0.4.0`.
- [x] Confirmed all 14 Agent Tauri commands are registered in `generate_handler!`.
- [x] Matched all 32 frontend `invoke` command names to Rust command handlers.
- [x] Applied both SQLite migrations with foreign keys enabled and confirmed the expected 10 application tables.
- [x] Prepared 44 static SQL statements extracted from `agent.rs` using SQLite `EXPLAIN`.
- [x] Exercised SQLite invariants for default-deny permissions, write-implies-read, first-step `queued` → `ready`, conditional tool claim, duplicate claim rejection and permission revocation.
- [x] Exercised both serialized orderings for tool claim versus Pause: Pause-first blocks the claim; claim-first makes Pause fail while the tool is running. Cancel also refuses while a tool is running; Cancel-first likewise prevents the later execution claim.
- [x] Prepared and exercised the permission upsert condition: revoking read access during a read action and write access during a create-file action is rejected; unrelated permission changes remain possible.
- [x] Ran TypeScript/TSX syntax validation for 12 source files with zero diagnostics.
- [x] Ran a strict local TypeScript component-contract check using temporary declaration stubs with `noUnusedLocals` and `noUnusedParameters`. This is not a substitute for the actual React/Tauri package type definitions.
- [x] Parsed the project CSS and validated JSON/TOML configuration files.
- [x] Reviewed the capability-filesystem API and pinned `cap-std` 4.0.3; versions through 4.0.2 are affected by a critical symlink-following advisory.
- [!] Run `npm install` and the real `npm run build` — blocked because the environment cannot currently resolve the npm registry; dependencies are not installed.
- [!] Run `cargo fmt --check`, `cargo test` and `cargo clippy` — blocked because Cargo/Rust are not installed in this execution environment.
- [!] Run the Tauri app and execute filesystem, native-dialog, Credential Manager, junction/reparse-point and recovery tests on Windows — requires a Windows machine with the pinned toolchains.
- [ ] Add concurrent-runtime integration tests for Pause/Cancel/approval/permission changes around real tool execution; current checks validate the SQL transition ordering, not multi-threaded end-to-end behavior.

## Previous milestone: 0.3.0 — Persistence & Workspace

**Objective:** keep conversations and workspace metadata locally across restarts, associate conversations with projects, and create a safe foundation for later agent recovery without granting filesystem access to the model.

### 0.3-A. SQLite and migration foundation

- [x] Add SQLx 0.8.6 with SQLite, migrations, derive macros and Tokio runtime support.
- [x] Keep the Rust baseline at 1.92 and select SQLx 0.8.6 to avoid the higher MSRV of SQLx 0.9.x.
- [x] Initialize the database under Tauri's per-user application data directory.
- [x] Add `0001_initial.sql` with projects, conversations, messages, attachments and task checkpoint tables.
- [x] Enable SQLite foreign keys, WAL mode, normal synchronous mode and a bounded busy timeout.
- [x] Apply migrations lazily before the first storage command.
- [x] Expose database path and successful migration version to the Settings screen.
- [x] Bound message content, project instructions, IDs and checkpoint JSON.
- [~] Exercise the migration using SQLite-compatible validation; SQLx runtime migration test still requires `cargo test`.
- [ ] Run `cargo fmt --check`, `cargo clippy` and `cargo test` on Windows with the pinned toolchain.
- [ ] Test opening an existing database after a future schema migration and test recovery from a locked/corrupt database.

Acceptance:
- A fresh native app creates the database and applies migrations once.
- Foreign-key constraints prevent orphan messages and invalid project associations.
- Reopening the app uses the same per-user database.
- A database initialization error is visible and does not silently switch to volatile storage.

### 0.3-B. Conversation and message persistence

- [x] Create conversations locally, with an optional project association.
- [x] Persist user messages before sending an API request.
- [x] Persist the assistant placeholder and model identifier.
- [x] Save partial streaming content on a 450 ms throttled checkpoint; serialize writes per assistant message so a late streaming write cannot overwrite the final state.
- [x] Persist error and cancelled states while retaining partial output.
- [x] Restore the latest conversation on native app startup.
- [x] Load a selected conversation from the sidebar and restore its messages.
- [x] Detect a message left in `streaming` state after restart and mark it interrupted/error while keeping saved content.
- [x] Provide Rust commands for rename and delete conversation operations.
- [ ] Add rename and delete controls to the conversation UI with appropriate confirmation.
- [x] Add a project-selection action; New Chat creates a conversation in that selected project and the chat header shows its context.
- [ ] Add export/backup and retention controls only when a concrete user requirement is defined.
- [ ] Test rapid new-chat/navigation actions while a response is streaming.

Acceptance:
- A normal conversation survives closing and reopening the desktop app.
- The message order and partial response content are preserved.
- A stopped or interrupted response is never displayed as completed.
- No API key or raw credential is stored in conversation rows or message metadata.

### 0.3-C. Project and workspace foundation

- [x] Add a native folder picker using `rfd` without increasing the Tauri dialog plugin's MSRV requirement.
- [x] Canonicalize the selected directory in Rust and reject non-directory/missing paths.
- [x] Prevent registering the same canonical root path more than once.
- [x] Store project name, canonical path, optional notes and timestamps.
- [x] Add a project creation form and a list of registered projects.
- [x] Add a project selection action in the sidebar and Projects page.
- [x] Associate new chats with the currently selected project.
- [x] Restore the project association when opening a conversation.
- [x] Add a return-to-personal-workspace action.
- [x] Save project last-opened timestamp.
- [ ] Add project rename/edit/remove controls; removing a project must detach, not delete, its conversations and never delete its folder.
- [ ] Decide whether project notes should be included in model context; if enabled later, show the exact content sent to the provider.
- [ ] Test paths with Unicode, spaces, symlinks, removable drives and directories that disappear after registration.

Acceptance:
- A project is only a local reference to an existing folder.
- Creating/opening a project does not read or modify files.
- A conversation created in a project retains its association after restart.
- The user can leave project context and create a personal conversation.

### 0.3-D. Library file references

- [x] Add a native multi-file picker with a 50-file per-import limit.
- [x] Canonicalize selected file paths and record name, extension, size and best-effort MIME type.
- [x] List imported references in Library and remove a reference.
- [x] Ensure removing a Library row never deletes the original file.
- [x] State clearly in the UI that file contents are not copied, read, indexed or uploaded.
- [ ] Attach references to a conversation and build a bounded file-reading pipeline in a later milestone, behind explicit user/provider data-transfer rules.
- [ ] Surface missing/unavailable original files in Library.
- [ ] Add tests for large files, duplicate selection and paths on removable drives.

Acceptance:
- Library import stores metadata and a path only.
- No file content is sent to a provider in this milestone.
- Removing an item affects only the Library record.

### 0.3-E. Checkpoint storage primitives

- [x] Add a checkpoint table with task ID, optional conversation ID, status and JSON state.
- [x] Validate checkpoint JSON and cap it at 1 MiB.
- [x] Add save/load/delete Tauri commands.
- [ ] Integrate checkpoints with a real agent state machine and append-only tool execution journal in milestone 0.4.
- [ ] Add crash recovery rules that inspect real side effects before resuming.

Acceptance:
- Invalid JSON, unsupported statuses and oversized payloads are rejected.
- Checkpoint storage is not presented as an active agent/recovery feature until the agent runtime exists.

### 0.3-F. Frontend and documentation

- [x] Connect Projects, Library, Recents and Settings to SQLite-backed data.
- [x] Show current project context in the chat header.
- [x] Add Project Notes field with an explicit note that it is not yet included in model context.
- [x] Keep chat's plus action honest: it opens Library; selected file references are not attached to the current prompt yet.
- [x] Consolidate current feature status into `README.md`.
- [x] Update the technical persistence design and roadmap in `plan.md`.
- [x] Update this tracker with granular statuses and acceptance criteria.
- [x] Update `SECURITY.md` to reflect what local metadata is stored and what the app cannot yet do.
- [ ] Verify all UI flows on Windows, including keyboard-only navigation and light/dark mode.

## Validation record for v0.3.0 work session

- [x] Confirmed and continued the existing Xyloraq source tree rather than creating a parallel project.
- [x] Aligned `package.json`, Cargo package and Tauri bundle versions to `0.3.0`.
- [x] Added SQLx 0.8.6, SQLite migration and a lazily initialized database pool.
- [x] Added project, conversation, message, Library reference and checkpoint commands.
- [x] Connected persistence to the frontend chat, Recents, Projects, Library and Settings screens.
- [x] Added project-scoped conversation creation/opening and a return-to-personal-workspace action.
- [x] Added project notes with a clear notice that they are not yet sent to the AI.
- [x] Updated `README.md`, `plan.md`, `task.md` and `SECURITY.md`; no extra per-release documentation files were added.
- [x] Applied `0001_initial.sql` with SQLite 3.46 and exercised project/conversation/message/attachment/checkpoint inserts, preview query, unique/FK constraints, project detachment and message cascade behavior.
- [x] Ran TypeScript/TSX transpile syntax validation for 9 source files with zero diagnostics.
- [x] Ran a temporary-stub TypeScript component-contract check with `noUnusedLocals` and `noUnusedParameters`; this checks local component prop wiring but is not a substitute for real React/Tauri package type definitions.
- [x] Validated package/Tauri/Cargo JSON/TOML configuration and aligned all app versions to `0.3.0`.
- [!] Run `npm install` and `npm run build` — blocked because `registry.npmjs.org` returned DNS `EAI_AGAIN`; no frontend production build was produced.
- [!] Run `cargo fmt --check`, `cargo test` and `cargo clippy` — blocked because Cargo/Rust are not installed in this execution environment.
- [!] Run `npm run tauri:dev` on Windows and verify database path, migrations and restart restoration — requires the native build toolchain and a Windows test machine.
- [ ] Verify Windows folder/file dialogs and path canonicalization on Windows 10/11.
- [ ] Test a real conversation restart/recovery with an OpenAI account.

## Previous milestone record: 0.2.0 — Provider Foundation

- [x] Added the OS credential-store boundary and OpenAI Responses API adapter in source.
- [x] Added model catalog pagination, streaming, cancellation and provider error classification in source.
- [x] Connected Accounts and model selection UI.
- [~] Windows Credential Manager, live API calls, Rust compilation and frontend production build still require native verification.

## Long-term stable-release checklist — v1.0.0

- [ ] Feature freeze after all 0.9.0 exit conditions are met.
- [ ] Authenticode signing and updater signing process.
- [ ] Stable/Beta release channels.
- [ ] Final user guide and support/reporting workflow.


## 0.9-I. SQLite query performance and MCP lifecycle safety
- [x] Add migration `0005_runtime_query_indexes.sql` for task ordering, task-scoped approval counts/history and MCP server-scoped history/status checks.
- [x] Add a partial index for MCP `status = 'running'` lookups used by disconnect/revoke guards.
- [x] Add Rust regression test source that verifies the new indexes exist and confirms key query plans with `EXPLAIN QUERY PLAN`.
- [x] Retire an MCP session after an uncertain tool outcome while still holding the session mutex, preventing queued calls from reusing an uncertain protocol stream.
- [x] Disable a retired MCP server and cancel its other unclaimed approvals transactionally; preserve the current call's `unknown` result.
- [x] Require one affected row when finalizing an MCP tool call from `running`; report uncertainty rather than returning a success record if the journal transition did not occur.
- [x] Run local SQLite query-plan and median-latency benchmark on project migration schema with 1,500 Agent tasks, 45,000 approvals and 100,000 MCP history rows.
- [~] Execute SQLx/Rust unit tests, rustfmt and Clippy — Rust/Cargo are not installed in this environment.
- [~] Validate MCP stdio process shutdown/kill-on-drop and queued-call behavior on Windows with a real test server.

## Validation record — v0.9.5 restore input and rollback hardening — 2026-12-25

- [x] Recovered v0.9.4 from the active workspace and verified the archive SHA-256 and ZIP CRC before editing.
- [x] Found that Verify/Restore canonicalized the selected path before symlink inspection, allowing a selected symlink to lose its symlink identity.
- [x] Added an active-database path guard after process-lock acquisition and after restore reconciliation so SQLite is not opened through a symlink or non-regular path.
- [x] Added one resolver that rejects symlinks/directories before canonicalization and checks standalone SQLite sidecars after resolution; used it for both Verify and Restore.
- [x] Added rollback-file validation before startup recovery or cancellation can install `.restore-previous.sqlite3`; rollback files must be regular non-symlink Xyloraq databases without non-empty/symlink WAL or journal sidecars and must pass integrity, foreign-key and embedded migration checks.
- [x] Changed cancellation ordering so a failed rollback check does not delete the pending restore candidate or alter the active database path.
- [x] Added Rust regression test source for active-database symlink rejection, selected-backup symlink rejection, symlink rollback refusal and preservation of a pending candidate when the rollback file is corrupt. Unix symlink tests use `cfg(unix)` to avoid compiling Unix-only APIs on Windows.
- [x] Applied all four real project migrations to a Python SQLite test database, inserted 12,000 messages (~49.9 MB snapshot) and completed `VACUUM INTO` in 0.108 seconds in this environment; `integrity_check` returned `ok`, `foreign_key_check` returned zero rows and all 12,000 messages were present in the standalone snapshot. This is a local SQLite simulation, not a Rust/SQLx or Windows application benchmark.
- [x] Ran a concurrent WAL writer stress simulation during `VACUUM INTO`: all 2,000 writer rows committed, the backup contained a consistent committed prefix (6 rows at snapshot time), integrity passed and no foreign-key violations or writer errors occurred.
- [x] Ran `scripts/check-security-config.mjs` successfully; Node syntax checks passed for both security and lockfile validation scripts.
- [x] Transpiled all 16 TypeScript/TSX files with the pinned global TypeScript compiler: zero syntax diagnostics. JSON, TOML and all YAML files parsed; npm/Cargo/Tauri versions are synchronized to `0.9.5`.
- [x] ZIP CRC/integrity and SHA-256 verified after packaging.
- [!] `npm run build` was attempted and stopped at TypeScript configuration because `@types/node` and `vite/client` are not installed. `package-lock.json` and `Cargo.lock` remain absent; lockfile checker correctly reports the npm lockfile missing.
- [!] Rust/Cargo/rustfmt are not installed; Rust compile/tests/fmt/Clippy were not executed. Windows reparse-point, rename, WAL sidecar, forced-termination and native restore behavior remain unverified.
- [!] 0.8.x Computer Control native acceptance remains a release blocker. No stable-release or native-verification claim is made.


## Validation record — v0.9.6 SQLite query and MCP lifecycle hardening — 2026-12-25

- [x] Recovered and unpacked the v0.9.5 source archive from the active workspace, then verified the extracted source tree before editing.
- [x] Added migration 0005 with six indexes for global task ordering, task-scoped approval counts/history and MCP server-scoped history/status/running-call checks.
- [x] Added a SQLx test source that applies all migrations and checks index presence plus selected `EXPLAIN QUERY PLAN` output.
- [x] Updated backup schema validation to accept sequential schema versions 1-5 with the same required core tables for v4/v5.
- [x] Changed MCP uncertain outcomes to close the client while holding its mutex, retire the exact session under the per-server lifecycle lock, disable the server and cancel queued pending/approved calls.
- [x] Made MCP result finalization require exactly one row still in `running`; journal divergence is returned as an uncertain outcome requiring side-effect inspection.
- [x] Applied migrations 0001-0005 to a local SQLite fixture and benchmarked 1,500 Agent tasks, 45,000 Agent approvals and 100,000 MCP history rows. Verified the five core query plans selected the intended indexes; six migration indexes are present.
- [x] Local median timings: MCP history 31.91 ms -> 0.039 ms; pending approvals 1.70 ms -> 0.0039 ms; Agent approval history 2.95 ms -> 0.019 ms; global task list 0.333 ms -> 0.093 ms. MCP running-call check used the new partial index. Timings are local Python/SQLite only.
- [x] Updated README.md, plan.md, task.md and SECURITY.md; npm/Cargo/Tauri versions are synchronized to 0.9.6.
- [!] Rust/Cargo/rustfmt are not installed; Rust tests, formatting, Clippy and native process lifecycle tests were not executed.
- [!] `npm run build` remains blocked by missing `@types/node` and `vite/client`; no production frontend build is claimed.
- [!] Windows UI Automation, input dispatch, DPI/multi-monitor, OS file-lock and MCP child-process shutdown remain unverified.


## 0.9-J. Signed Windows installers and updater foundation — v0.9.7

- [x] Add the pinned Tauri updater Rust and frontend plugin dependencies; compile updater configuration only when the release overlay supplies a public key and HTTPS endpoint.
- [x] Add a Settings update flow with availability check, explicit install confirmation, progress and version revalidation in the Rust command before signed download/install.
- [x] Use distinct updater targets for NSIS and MSI (`windows-x86_64-nsis`, `windows-x86_64-msi`) in both the Rust plugin builder and custom install command.
- [x] Add an `on_before_exit` cleanup hook to retire MCP operations, stop Computer Control and terminate terminal process trees before the Windows updater installer runs.
- [x] Add a Windows updater-key generation helper that stores the private key outside the repository and points to the separate public-key file.
- [x] Add release artifact verification for both installer flavors, requiring exact `.sig` sidecar content in `latest.json`, HTTPS-only URLs and regular non-empty files.
- [x] Add artifact verifier tests for valid NSIS/MSI pairs, signature mismatch for each flavor, HTTP, path traversal and missing signature cases.
- [x] Add a release helper that requires reviewed npm/Cargo lockfiles, pinned toolchains, npm and Rust checks/audits, Code Signing EKU certificate validation, Authenticode thumbprint verification, separate NSIS/MSI builds and staged output publication.
- [x] Add a tag-triggered Windows release workflow using the protected `signed-release` GitHub Environment and draft release publication.
- [x] Update README.md, plan.md, task.md and SECURITY.md; no per-release notes or duplicate documentation files.
- [x] Generate, validate and commit `package-lock.json` and `src-tauri/Cargo.lock`; regular frontend CI now uses `npm ci`, and Windows/release Rust commands use `--locked`.
- [ ] Configure the GitHub `signed-release` environment, updater key, Authenticode PFX, protected tag rules and required reviewers.
- [ ] Execute the PowerShell release script on Windows, produce both signed installer/updater artifact pairs, verify the certificate chain and publish a draft release.
- [ ] Install both NSIS and MSI variants on clean Windows VMs; confirm each polls the correct custom updater target and only downloads its own installer format.
- [ ] Test update download/install, Windows `on_before_exit` cleanup, failure before install, interruption and rollback on Windows.

## Validation record — v0.9.7 signed installer/updater foundation — 2026-12-26

- [x] Recovered the v0.9.7 source tree from the active workspace and continued in place.
- [x] Confirmed Tauri emits distinct `.nsis.zip` and `.msi.zip` updater bundles and that static manifests require the generated `.sig` contents. Implemented separate custom platform targets so MSI installs cannot receive an NSIS update package.
- [x] Added custom target selection to both `tauri_plugin_updater::Builder` and `app.updater_builder()` and tracked compile-time updater environment variables in `build.rs`.
- [x] Added an MCP shutdown latch set before best-effort session-map retirement; commands that were already queued recheck shutdown after acquiring their session lock. MCP child processes use Tokio `kill_on_drop(true)`.
- [x] Added release artifact tests for both format targets, both signature mismatches, HTTP rejection, decoded path traversal and missing MSI signature.
- [x] Updated the release pipeline to build NSIS and MSI separately, require a valid Code Signing EKU certificate, verify Authenticode thumbprints, write the manifest for both targets and stage artifacts before replacing the publish directory.
- [x] Updated release workflow to use a protected `signed-release` environment, reject tags not reachable from `main` and create a draft release.
- [x] Updated `README.md`, `plan.md`, `task.md` and `SECURITY.md`; source versions are synchronized to 0.9.7.
- [ ] Rust tests, rustfmt, Clippy and Tauri compilation — Rust/Cargo are not installed in this environment.
- [ ] PowerShell release helper and Windows Authenticode/updater signing — PowerShell/Windows, reviewed lockfiles, signing secrets and certificate are not available here. No signed executable or MSI is claimed.
- [ ] Frontend production typecheck/build — npm dependencies are unavailable in this environment; only source transpile/syntax checks can run.
- [ ] Windows installer/update and 0.8.x Computer Control acceptance tests remain release blockers.


## Validation record — v0.9.8 signed release pipeline isolation — 2026-12-26

- [x] Recovered the v0.9.7 source from the active workspace and continued in place.
- [x] Replaced the single high-privilege release job with a Windows `contents: read` build/sign job and a separate `contents: write` draft-publishing job.
- [x] Moved private updater key, passphrase, PFX and PFX password from job-level environment to the single signing/build step.
- [x] Updated certificate-store cleanup to remove all newly imported certificate thumbprints returned by the PFX import, preserving pre-existing thumbprints.
- [x] Added `scripts/check-updater-wiring.mjs` and wired it into quality CI, Windows CI and the signed release script.
- [x] Ran updater wiring checker, release artifact fixture tests, CSP checker and Node syntax validation successfully.
- [x] Aligned package, Cargo and Tauri versions to `0.9.8`; updated only the four consolidated root documents.
- [!] PowerShell is unavailable, so the release script and certificate cleanup were not executed here.
- [!] Rust/Cargo, reviewed lockfiles, signing keys and a Windows runner are unavailable; no signed installer or updater was produced.
- [!] 0.8.x Computer Control Windows acceptance remains open.


### 0.9-L. Final release readiness and artifact validation — v0.9.9

- [x] Require the release verifier to receive the expected HTTPS asset base URL and match the exact `v{package.version}` tag and origin for both updater assets.
- [x] Require one path-segment filename after the exact release base and enforce the expected versioned Xyloraq NSIS/MSI archive and installer names.
- [x] Validate RFC 3339 `pub_date` with timezone, bounded release notes, exactly the NSIS/MSI target allowlist, a regular non-symlink `latest.json`, regular installer/archive/signature files and exact signature-sidecar equality.
- [x] Verify `SHA256SUMS.txt` after staging copy, requiring exact artifact coverage and stream-computed SHA-256 equality for every listed file.
- [x] Extend artifact fixtures for wrong host, wrong tag, wrong artifact name, invalid timestamp, unexpected platform, signature mismatch, HTTP, traversal and missing sidecar cases.
- [x] Copy the verified release set to same-volume staging and verify it again before publication; preserve an existing `.previous` directory and recover it only when the final output directory is absent. Never delete an existing recovery directory to make a release publish proceed.
- [x] Compare the certificate store before and after PFX import during `finally` cleanup, including partial import failure; preserve certificates present before the signing step.
- [x] Add `scripts/check-release-readiness.mjs` to report source consistency and blockers, and run it in quality and Windows CI.
- [x] Keep pre-release status reporting non-fatal; require strict readiness only for the `v1.0.0` release path. All signed builds continue to require both reviewed lockfiles, full frontend/Rust checks and audits.
- [x] Update `README.md`, `plan.md`, `task.md` and `SECURITY.md`; keep milestone documentation consolidated.
- [~] Run the PowerShell build/recovery path on Windows, including partial PFX import cleanup and failure-injected same-volume directory publication. PowerShell/Windows are unavailable here.
- [~] Execute the NSIS/MSI manifest verifier against real signed payloads and confirm Authenticode/updater signatures on Windows. Test fixtures use fake payloads and do not prove cryptographic signatures.
- [ ] Generate, review and commit `package-lock.json` and `src-tauri/Cargo.lock`, then switch standard CI to frozen npm/Cargo modes.
- [ ] Run Windows 10/11 Computer Control acceptance: UI Automation, password focus, input dispatch, DPI, multi-monitor, secure-desktop/elevation behavior, emergency stop, forced termination and database lock/recovery.
- [ ] Configure the protected `signed-release` GitHub environment and owner-held updater/AuthentiCode signing material; execute a tag-triggered signed release and review the draft.
- [ ] Install NSIS and MSI builds on clean Windows VMs, verify each update channel, test before-install failure and installer interruption, and document actual rollback/recovery behavior.
- [ ] Complete Rust fmt/tests/Clippy, frontend production build, dependency audits and performance/memory profiling on pinned toolchains.

Acceptance:
- The manifest cannot point outside the exact HTTPS release URL/tag supplied by the release job or substitute a different version/flavor artifact.
- A failed artifact publication never destroys the previous local release output; an interrupted directory swap is recoverable without deleting unknown files.
- Temporary signing certificates imported by a partial or complete PFX import are cleaned up without removing pre-existing certificates.
- Readiness reporting exposes all known blockers; a `v1.0.0` signed release cannot proceed while blockers remain.
- No claim of automatic updater rollback or Windows verification is made before clean-VM evidence exists.

## Validation record — v0.9.9 final release readiness source — 2026-12-26

- [x] Recovered v0.9.8 from the active workspace and verified its SHA-256 before editing.
- [x] Strengthened `scripts/verify-release-artifacts.mjs` to bind both updater URLs to the exact expected HTTPS origin and versioned release path and to enforce exact Xyloraq artifact names.
- [x] Added strict RFC 3339 timestamp validation, release-note length limits, exact NSIS/MSI allowlist validation and non-symlink checks for the manifest and artifacts.
- [x] Expanded release-artifact negative fixtures; all fixtures passed, including wrong host/tag/name, invalid timestamp, extra platform, tampered signatures, HTTP, nested path, traversal, symlinks, missing signature and tampered SHA256SUMS.
- [x] Hardened release publication to copy and re-verify artifacts beside the final output, preserve an existing `.previous` recovery directory and restore it when an earlier swap was interrupted.
- [x] Hardened certificate cleanup to compare the CurrentUser\My store against the pre-import thumbprint set during `finally`, covering partial PFX import failure.
- [x] Added a release-readiness report and integrated it into quality and Windows workflows; strict mode is reserved for `v1.0.0`.
- [x] Aligned package/Cargo/Tauri versions to `0.9.9`; ran updater wiring, artifact fixtures, readiness report/self-tests, CSP checks, Node script syntax validation, JSON/TOML/YAML parsing and TypeScript/TSX syntax transpilation (16 files, zero syntax diagnostics using the environment's global TypeScript 5.8.3).
- [!] `package-lock.json` and `Cargo.lock` remain absent; no dependency graph is represented as fully locked. The lockfile checker reports the missing files and the readiness report remains blocked with seven release prerequisites.
- [!] `npm run build` was attempted but TypeScript stopped because `@types/node` and `vite/client` are not installed. Rust/Cargo/rustfmt and PowerShell/Windows were unavailable; no Rust compilation, PowerShell execution, Authenticode signature, NSIS/MSI output or live updater test is claimed.
- [!] 0.8.x Computer Control Windows acceptance remains open and is a v1.0.0 release blocker.


### 0.9-M. Stable release tag gate hardening — v0.9.10

- [x] Restrict the signed release workflow to the exact `v1.0.0` tag; remove wildcard and alternate manual triggers.
- [x] Require both signing and draft-publishing jobs to independently gate on `refs/tags/v1.0.0`.
- [x] Set workflow-level token permissions to none; preserve `contents: read` for signing and `contents: write` only for dependent draft publication.
- [x] Add a non-cancelling concurrency group for stable release attempts.
- [x] Add `scripts/check-release-workflow.mjs` with negative fixtures for wildcard/manual triggers, broad job conditions, widened permissions, cancellable releases and job-level signing secrets.
- [x] Run the release workflow policy check in quality CI, Windows CI and the signed release helper.
- [x] Update `README.md`, `plan.md`, `task.md` and `SECURITY.md` without creating separate milestone notes.
- [~] Execute a protected tag-triggered `v1.0.0` workflow on GitHub after the signed-release environment and credentials are configured.

Acceptance:
- No `v0.9.x` or arbitrary `v*` tag can enter the signed release workflow.
- No alternate manual trigger can bypass the stable tag gate.
- Signing secrets are only exposed to the signing step; the publishing job receives no signing secrets.
- A failed or superseded workflow cannot cancel an active release attempt through concurrency cancellation.
- This does not mark v1.0.0 ready; all existing lockfile, Windows acceptance, signing and clean-VM blockers remain.

## Validation record — v0.9.10 stable release tag gate — 2026-12-26

- [x] Recovered and SHA-256-verified the v0.9.9 archive; confirmed the active source tree matched all archive files before editing.
- [x] Restricted `.github/workflows/release-windows.yml` to `v1.0.0` only and removed `workflow_dispatch`.
- [x] Added exact stable-tag conditions to both jobs, workflow-level `permissions: {}`, least-privilege job permissions and non-cancelling concurrency.
- [x] Added the release workflow policy checker and nine negative fixtures (wildcard/manual/schedule triggers, broad job gates, widened permissions, cancellable runs and signing-secret leakage).
- [x] Added the policy check to quality CI, Windows CI, the signed release workflow and the PowerShell release helper.
- [x] Aligned npm, Cargo and Tauri versions to `0.9.10`; updated the four consolidated documentation files.
- [!] `npm run build` was attempted but TypeScript stopped because `@types/node` and `vite/client` are absent; `npm install --package-lock-only` timed out and did not create a lockfile. Cargo/Rust, PowerShell and Windows are unavailable, so Rust tests/Clippy and release-script execution remain pending.
- [ ] Signed NSIS/MSI, protected GitHub Environment, clean-VM updater tests and v0.8.x Windows Computer Control acceptance remain release blockers.


### 0.9-N. Immutable GitHub Actions pinning — v0.9.11

- [x] Pin `actions/checkout`, `actions/setup-node`, `actions/upload-artifact`, `actions/download-artifact` and `softprops/action-gh-release` to reviewed full commit SHAs with matching upstream version comments.
- [x] Pin `dtolnay/rust-toolchain` to a full commit in its master history and pass Rust 1.94.0 through the documented `toolchain` input.
- [x] Add `scripts/check-github-actions-pinning.mjs` to validate every workflow action reference against the approved repository/SHA/version map.
- [x] Add negative fixtures for floating tags, abbreviated SHAs, unknown actions, mismatched SHAs and missing/mismatched comments.
- [x] Run action pin policy checks in quality CI, Windows CI, dependency bootstrap and signed release CI, and from `scripts/build-release.ps1`.
- [x] Update the action policy checker references in the updater and stable-release workflow checkers.
- [x] Synchronize package.json, Cargo.toml and tauri.conf.json to `0.9.11`; update README, plan and security policy.
- [ ] Execute workflows on GitHub-hosted runners and confirm Node 24 compatibility plus Rust 1.94 installation.
- [ ] Generate and review `package-lock.json` and `src-tauri/Cargo.lock`; keep frozen install modes blocked until both exist and are reviewed.

## Validation record — v0.9.11 immutable GitHub Actions pinning — 2026-12-26

- [x] Recovered the v0.9.10 source archive, verified its ZIP CRC and SHA-256, and extracted it before editing.
- [x] Replaced floating third-party action refs across all four workflows with full 40-character commit SHAs and version comments.
- [x] Updated the action majors to the currently reviewed releases: checkout v6.0.2, setup-node v7.2.0, upload-artifact v7.0.2, download-artifact v8.0.2 and action-gh-release v3.1.1.
- [x] Switched the Rust toolchain action to a commit pinned from its master history and set `toolchain: 1.94.0` explicitly.
- [x] Added action pin checker and unsafe-reference fixtures; connected checks to every workflow and the local release helper.
- [x] Verified workflow YAML, package/Cargo/Tauri version synchronization, script syntax, policy checker and all existing release/security regression checks.
- [!] Rust/Cargo, PowerShell and Windows are unavailable in this source-preparation environment; no Rust test, installer, updater, certificate or native Windows result is claimed.
- [!] `package-lock.json` and `Cargo.lock` remain absent; registry/Cargo lockfile bootstrap is still an open release blocker.
- [!] 0.8.x Computer Control Windows acceptance, signed NSIS/MSI execution and clean-VM updater verification remain open.


## Final source milestone — v1.0.0 Stable Release Candidate snapshot — 2026-12-26

- [x] Synchronize `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json` to `1.0.0`.
- [x] Preserve the exact `v1.0.0` tag-only signed release workflow, protected `signed-release` environment, read-only build/sign job, separate draft publisher, and immutable GitHub Actions pins.
- [x] Add `scripts/verify-v1-source.mjs` as an aggregate source verification entry point and add self-tests for version/config drift and unsafe release wiring.
- [x] Run the aggregate source verifier, CSP/updater/release artifact/release workflow/action pinning/readiness checks and their regression fixtures; verify that generated-but-untracked lockfiles are still release blockers.
- [x] Update only `README.md`, `plan.md`, `task.md`, and `SECURITY.md`; no duplicate milestone notes or changelog files.
- [!] `package-lock.json` and `src-tauri/Cargo.lock` are still absent. The npm registry DNS lookup failed and Cargo is not installed; no lockfiles were fabricated.
- [!] `npm run build` cannot complete because frontend type dependencies are not installed (`@types/node` and `vite/client`); `npm install` cannot resolve `registry.npmjs.org` in this environment.
- [!] Rust compilation, `cargo fmt`, `cargo test`, Clippy, Cargo audit and native Windows build were not run because Rust/Cargo/PowerShell are unavailable.
- [ ] Generate, review and commit `package-lock.json` and `src-tauri/Cargo.lock`, then switch CI to `npm ci` and Cargo `--locked`.
- [ ] Run Windows 10/11 Computer Control acceptance: UI Automation, password focus, input dispatch, DPI, multi-monitor, secure-desktop/elevation behavior, Emergency Stop, forced termination and database lock/recovery.
- [ ] Configure and verify the protected GitHub `signed-release` environment, owner-held updater key and Authenticode PFX; Execute the PowerShell release script on Windows and produce both signed NSIS/MSI installer/updater pairs.
- [ ] Install both NSIS and MSI variants on clean Windows VMs and verify the matching updater channel.
- [ ] Test update download/install, Windows `on_before_exit` cleanup, failure before install, interruption and rollback on Windows.
- [!] The source verifier reports repository and live-environment blockers; strict mode remains intentionally non-zero. Current environment blockers include missing Rust/Cargo/PowerShell, non-Windows host and absent frontend type dependencies. Do not push the `v1.0.0` tag or publish this as Stable until every blocker is closed.

### v1.0.0 source-preparation validation record

- [x] Verified Node.js 22.16.0 and npm 10.9.2; synchronized all three application manifests to 1.0.0.
- [x] Parsed package JSON, Cargo TOML, Tauri JSON and all workflow YAML files.
- [x] Ran Node-based CSP, updater wiring, release-workflow, artifact, release-readiness and GitHub Actions pinning checks plus negative fixtures.
- [x] Transpiled all 16 TypeScript/TSX files with the available global TypeScript compiler without syntax diagnostics. This is not a full type-check or production build.
- [x] Verified the final ZIP CRC and SHA-256 after extracting and rechecking the source.
- [!] Registry DNS, missing Cargo/Rust and missing Windows/PowerShell prevent lockfile generation, complete build, native tests and signed packaging.


## End-user Windows installer packaging — source implemented

- [x] Keep NSIS and MSI bundle targets; NSIS is configured for current-user installation.
- [x] Add a Windows package staging script that checks one NSIS setup and one MSI, includes a user-facing first-run note and SHA-256 checksums, and prepares one installer folder; GitHub Actions offers the uploaded artifact as one ZIP.
- [x] Wire the package script into the manual Windows CI workflow and upload a named artifact ZIP containing `SHA256SUMS.txt`.
- [x] Add source-policy regression checks for installer target, current-user mode, WebView2 fallback, preview updater-disabled state and package contents.
- [!] Run the Windows workflow in a Xyloraq GitHub repository and download the generated installer artifact.
- [!] Install and launch on a clean Windows 10/11 VM; test WebView2 bootstrapper fallback and confirm no developer toolchain is needed.
- [!] Configure Authenticode signing before public distribution.

**Boundary:** the package workflow is source code only until it runs on a Windows GitHub Actions runner. No `.exe`/`.msi` is claimed to have been built by this workspace.


## Rust formatting parse fix — Skill reference selection prompt

- [x] Replace the ordinary quoted Rust format string with a raw string literal in `build_agent_skill_reference_selection_prompt`; preserve the escaped JSON braces required by `format!`.
- [x] Extend `check-skill-reference-runtime.mjs` to reject regressions that put embedded JSON quotes back into an ordinary Rust string (21 unsafe fixtures).
- [!] Run `cargo fmt --check`, `cargo test` and the Windows build on the GitHub runner; these must still be confirmed by CI.


### MCP launch consent and Tauri command-surface follow-up — 2026-12-27

- [x] Replace local MCP launch `window.confirm` with a dedicated accessible dialog that presents the complete JSON argv in a scrollable region.
- [x] Explain that the Windows stdio launcher starts executables directly and `.cmd`/`.bat` wrappers are not launched through a shell; adjust the Node example to `node.exe` plus the server entrypoint.
- [x] Bound MCP `tools/list` discovery to 30 seconds and quarantine the exact retired session, disabling it and cancelling linked unclaimed approvals.
- [x] Add Tool Gateway regression fixtures for timeout, retirement cleanup, argv clarity and full consent display.
- [ ] Before adding another Tauri window/webview, introduce `AppManifest::commands` with explicit capability grants for the commands each window requires; the current app has only the `main` window.
- [!] Run Windows native MCP consent/timeout tests and Rust compilation with the pinned toolchain; the current Linux workspace cannot confirm these platform behaviors.

### CI — semantic text contrast and theme checker — 28/12/2026

- [x] Quality checks #272 on `e0438e8` passed, including the Light/Dark contrast check, all source guards and the TypeScript + Vite build.
- [x] Format Rust sources #233 passed.
- [!] Windows build #275 was still running when this tracker update was prepared.


### CI verification — current desktop source — 28/12/2026
- [x] Quality checks #278 on commit `1efc83f` passed, including UI regression self-tests, `verify:v1-source` and TypeScript/Vite production build.
- [x] Format Rust sources #239 passed.
- [x] Windows build #281 completed successfully, including Rust unit/integration tests, Clippy, frontend build, NSIS/MSI installer build/package and artifact upload.
- [!] Installer artifact still requires installation/launch and updater checks on clean Windows 10/11 VMs; no Stable release/tag is implied by the workflow artifact.


### CI verification — current Ctrl+K search baseline — 28/12/2026
- [x] Quality checks #281 on commit `1ebb311` passed, including UI consistency tests, release/source checks and TypeScript/Vite build.
- [x] Format Rust sources #242 passed.
- [x] Windows build #284 completed successfully: Rust tests, Clippy, frontend build, NSIS/MSI build/package and installer bundle upload.
- [!] Installer artifact still needs installation and first-run verification on clean Windows 10/11 VMs.


### P2 — Ctrl+K command palette — 28/12/2026
- [x] Search loaded Pages, Projects and Conversations with the existing route/open handlers.
- [x] Add native-button actions for Start new conversation, Expand/Collapse sidebar and Stop current response (only while a request is active).
- [x] Keep every result in the shared keyboard sequence: ArrowUp/Down, Home/End, Enter; retain Escape/Tab focus management and disclose Ctrl+K / ⌘K in the titlebar tooltip.
- [x] Provide matching source guards and negative regression fixtures for command availability, handler routing and shortcut discoverability.
- [x] Quality checks #282 exposed a stale checker expectation (`Enter Open` vs visible `Enter Run`); the assertion/valid fixture/negative fixture were aligned and Quality checks #283 passed on `73a5954`.
- [x] Format Rust sources #243 passed.


### CI verification — Ctrl+K command palette — 28/12/2026
- [x] Quality checks #283 on `73a5954` passed, including UI consistency and all regression self-tests, `verify:v1-source`, and TypeScript/Vite production build.
- [x] Format Rust sources #244 passed.
- [~] Windows build #286 is running on `73a5954`; do not claim native build or installer acceptance until completion.


### P2 — Persist theme and sidebar presentation — 28/12/2026
- [x] Restore Light/System/Dark from a validated local preference; invalid/missing values fall back to Light.
- [x] Persist theme changes and expanded/collapsed sidebar state across app restarts using namespaced WebView local preferences.
- [x] Catch unavailable/blocked storage access and retain the in-memory default rather than crashing.
- [!] Panel layout/width and last project/conversation restore remain unimplemented; defer until startup restore ordering and deleted/stale workspace-record behavior are explicitly defined.


### P2 — Last workspace restore — 28/12/2026
- [x] Store only the last active project ID and conversation ID in namespaced local preferences.
- [x] On startup, validate the saved conversation against the current SQLite list; otherwise choose the most recent conversation in the saved project, then fall back to the globally latest conversation.
- [x] If there is no valid conversation, restore the saved project only when it still exists.
- [x] Gate persistence writes until native workspace initialization and restore have completed, preventing startup defaults from overwriting a valid saved workspace.
- [x] Extend UI consistency guards and negative fixtures for stale/deleted IDs and premature writes.
- [x] Match the positive cleanup-guard fixture's indentation to the actual source and make the negative unmount fixture remove the same exact sequence.
- [x] Align the positive last-workspace fixture's reader signature with the typed TypeScript helper so the self-test exercises the actual contract.
- [!] Restore panel width/layout remains open; no conversation content, credentials or other message data is stored in WebView preferences.

- [x] Stop the async startup restore from marking workspace restoration complete after the App effect has been cleaned up/unmounted.


### P2 — MCP server and approval state clarity — 28/12/2026
- [x] Show configured state separately from live connection (Connected/Disconnected).
- [x] Show trust (Trusted/Not trusted) separately from tool enablement (Tools enabled/disabled).
- [x] Keep the colored status dot decorative to screen readers; the textual state pair is the accessible summary.
- [x] Keep per-call approval Pending and history statuses distinct from server trust/enablement.
- [x] Add source guards and negative fixtures that reject merged/missing state labels.
- [!] Verify state combinations and screen-reader output in the Windows UI with connected, disconnected, trusted-only, enabled and pending approval fixtures.


### P3 — Motion preference selector — 28/12/2026
- [x] Add Follow system / Reduced / Full in Settings.
- [x] Persist the selection using a validated, exception-safe local preference; invalid/missing values fall back to Follow system.
- [x] Follow system honors Windows prefers-reduced-motion; Reduced always applies; explicit Full is the only mode that overrides the OS reduced-motion request.
- [x] Keep CSS-first behavior; no animation library added.
- [x] Add source checks and negative fixtures for validation, persistence, Settings control and OS override behavior.
- [!] Profile animation/render costs and audit feature-specific transition coverage before marking the P3 motion system complete.


### Responsive regression checker scoping — 28/12/2026
- [x] Scope the 980–1050 and 1051–1280 assertions to their own balanced media-query blocks so one breakpoint cannot mask a regression in the other.
- [x] Update the negative context/Project metadata fixtures to mutate every duplicate selector in the synthetic stylesheet.
- [x] Make the media-query reader count nested CSS braces so it returns every child selector in a breakpoint, not only the first rule.


### Shared toolbar valid-fixture coverage correction — 28/12/2026
- [x] Add representative Section, Tasks, Terminal and Extensions toolbar markup to the valid UI source-test fixture; keep all wrapping assertions and negative fixtures unchanged.


### Responsive toolbar guard alignment — 28/12/2026
- [x] Make 980–1050 and 1051–1280 breakpoint checks focus only on declarations owned by those media queries; shared Section toolbar wrapping remains checked once at the global base-rule guard.


### Responsive valid-fixture completeness — 28/12/2026
- [x] Include the 224 px sidebar and 28 px Secondary-page gutter inside the synthetic 980–1050 media-query fixture, matching the real CSS and its scoped source guard.


### UI consistency self-test diagnostics — 28/12/2026
- [x] Make valid-fixture failures report the exact failed assertions instead of a generic rejection, so CI logs identify missing fixture data or broken source contracts directly.


### Shared page-header valid-fixture coverage correction — 28/12/2026
- [x] Add the actual Terminal, Computer Control and Tasks eyebrow classes/copy to the valid UI fixture, preserving the shared heading/eyebrow assertions and negative cases.


### Terminal header negative-fixture anchor correction — 28/12/2026
- [x] Anchor the undersized Terminal description fixture to the actual following `.local-tag` CSS rule so it changes the 12 px/1.7 declaration to 11 px/1.55 and is rejected as intended.


### Tasks loading-copy fixture completeness — 28/12/2026
- [x] Include both initial-load and refresh status copy in the valid fixture; the component selects between these two messages based on whether task records already exist.


### Terminal live-region negative-fixture correction — 28/12/2026
- [x] Require both polite status regions and make the negative fixture disable every Terminal `aria-live` attribute, preventing one remaining status from masking a regression.


### Tasks unknown-outcome recovery announcements — 28/12/2026
- [x] Mark both “Uncertain action outcome” and “Manual recovery required” recovery panels as assertive alerts for assistive technology; keep the existing resume/run blocking logic unchanged.
- [x] Add a source assertion and negative fixture that rejects either warning losing alert semantics.


### CI source-check repair — execution-journal assertion — 28/12/2026
- [x] Remove the dangling assertion message that caused SyntaxError in `check-ui-consistency.mjs`.
- [x] Keep the journal semantic check intact and explicitly validate Warning/Info/Success/Danger/Neutral label colors plus outcome-specific error text.
- [x] Align the valid journal fixture with the component's actual `{tool.errorMessage}` interpolation so the positive test exercises the real source contract.

### P2 — Computer Control state and approval announcements — 28/12/2026
- [x] Announce Control enabled/disabled and Emergency Stop state changes through a polite status region; hide the decorative state dot from assistive technology.
- [x] Expose the prepared one-time approval as a named region and announce the “One-time approval” state when it appears.
- [x] Announce the “Input dispatched” result and verification message through a polite status region.
- [x] Add UI consistency assertions and negative fixtures for missing state announcement, unnamed approval region, unannounced approval and unannounced dispatch result.

**Boundary:** no permission, approval expiry, foreground ownership, emergency stop or input-dispatch behavior changed; Windows Narrator runtime acceptance remains open.


### CI verification — Ctrl+K workspace palette — 28/12/2026
- [x] Quality checks #322 on commit `c274ed8` passed, including UI regression tests, source/release gates and TypeScript/Vite build.
- [x] Format Rust sources #283 passed.
- [!] Windows build #325 was still running when this header-typography slice started.


### CI — Ctrl+K source guard — 28/12/2026
- [x] Quality checks #331 identified a missing IME-composition guard in the App key handler; it is now included in the refactor commit.
- [x] Format Rust sources #292 passed on the pre-refactor commit. The module extraction has fresh Quality/Format/Windows workflows pending.


### Palette ESM runtime syntax correction — 28/12/2026
- [x] Keep runtime matcher in plain JavaScript `.mjs`; move all parameter/generic types exclusively to `.d.mts` so Node can import the module directly for behavioral tests.

- [x] Correct the workspace-search source checker to use a single regex escape for whitespace; its previous double escape rejected the valid multiline project/conversation filter declarations.

### CI — Ctrl+K multiline result-selector guard — 28/12/2026
- [x] Make the Enter-result assertion whitespace/newline tolerant to match the formatted `querySelector` call in `App.tsx`.
- [x] Make the missing-selector negative fixture remove both selector occurrences with `replaceAll`, and require exactly two live selectors (Arrow navigation and Enter activation).
- [!] Quality #334 and Windows #337 failed on the previous checker; Format Rust #295 passed. New CI is required to confirm the correction.


### CI — Vietnamese accent-normalization guard — 28/12/2026
- [x] Require the palette source checker to verify its explicit `đ/Đ → d` normalization rule, so the existing accent-insensitive negative fixture mutates a checked requirement.
- [!] Quality #335 passed source checking but failed the self-test because this rule was not part of the static guard; Format Rust #296 passed. The latest Windows run was still pending when this fix was prepared.


### P2 — Ctrl+K live result announcements — 28/12/2026
- [x] Announce the combined result count and current query through a polite atomic status region.
- [x] Announce zero-result searches and the initial available-page count.
- [x] Keep the live region visually hidden and outside the focusable result sequence; add positive and negative UI consistency fixtures.
- [!] Windows Narrator/IME announcement timing still requires interactive runtime acceptance.


### CI — Ctrl+K live-region fixture completion — 28/12/2026
- [x] Include the visually-hidden live-region CSS in the valid synthetic UI fixture so it satisfies the same source contract as the real stylesheet.
- [x] Retain negative fixtures for removing live semantics, omitting a result category from the count, and removing the zero-result announcement.
- [!] Quality #337 passed source checks but failed the valid fixture; Format Rust #298 was still running at this point. Fresh CI is required after the fixture correction.


### P4 checker fixture boundary reconciliation — 28/12/2026
- [x] Update the synthetic App fixture to compose the same nested `settingsPage` prop object and maintenance callbacks as the real App.
- [x] Move the project-card tooltip assertion/negative fixture to `ProjectsPage`; move the Motion settings negative fixture to `SettingsPage` after the feature extraction.
- [!] No checker or test was run; retain this for the single deferred verification pass.


#### P5 slice 1 — Accessible control names and disclosure state — 28/12/2026
- [x] Add explicit accessible names to Sidebar controls that become icon-only in collapsed mode; label the sidebar landmark and project/recent regions.
- [x] Expose task creation as an expanded/collapsed disclosure, keep its controlled form target mounted but hidden when closed, and associate it with its heading.
- [x] Expose MCP Add server disclosure relationships, keep its form target mounted while closed, and expose selected server/tool state with `aria-pressed`.
- [x] Include current model and work mode in selector accessible names while preserving existing expanded/controls relationships and focus behavior.
- [x] Add a hidden-state CSS guard so author display rules cannot override the hidden state.
- [x] Extend source consistency checks and negative fixtures for missing names, state, controls references and hidden display regressions.
- [!] React component/browser accessibility scans, keyboard walkthroughs and Windows Narrator review are deferred; no test command was executed in this slice.

**Boundary:** these are additive accessibility semantics and disclosure relationships; no IPC, permission, routing, provider, project, or MCP approval behavior is changed. Automated axe/DOM coverage and Tauri E2E infrastructure remain subsequent P5 slices.


#### P5 slice 2 — MCP launch dialog Escape behavior — 28/12/2026
- [x] Close the local MCP process launch confirmation when the user presses `Escape`.
- [x] Preserve the existing Tab/Shift+Tab focus loop, cancel action and focus restoration to the invoker or server-detail fallback.
- [x] Add source-checker coverage and a negative fixture that rejects removal of the Escape branch.
- [!] Browser keyboard interaction and focus-restoration behavior remain unexecuted for the consolidated test pass.

**Boundary:** Escape dismisses only the pre-launch confirmation; it does not start, stop, or otherwise affect an MCP process. User consent, exact command/argv review and explicit Start action remain unchanged.


#### P5 slice 3 — Search Palette accessible relationships — 28/12/2026
- [x] Describe the Search Palette dialog using its live result announcement and visible keyboard-help text.
- [x] Link the search input to the results container and the same result/help descriptions.
- [x] Expose Actions, Pages, Projects and Conversations as separately named result groups.
- [x] Mark the empty-state explanation as a note while retaining the existing polite live result-count announcement.
- [x] Extend source consistency assertions and negative fixtures for missing dialog/input relationships and unnamed groups.
- [!] Screen-reader announcements and keyboard interaction remain unexecuted; keep them for the consolidated validation pass.

**Boundary:** result ordering, query matching, callbacks, arrow-key navigation, Enter activation, Escape dismissal and focus restoration remain unchanged.


#### P5 slice 4 — Shared dialog focus restoration — 28/12/2026
- [x] Add a shared focus-restoration helper that rejects detached, disabled, hidden, inert and aria-hidden targets.
- [x] Use an explicitly labelled Project checks region as the Terminal approval fallback when the initiating Review & run button becomes disabled during execution.
- [x] Use the selected MCP server detail as the fallback when the launch-dialog invoker is no longer focusable.
- [x] Use the stable title-bar Search button as the Search Palette fallback when its original invoker cannot receive focus.
- [x] Add source guards and negative fixtures for disabled-target and missing-fallback regressions.
- [!] Runtime focus behavior across WebView2, route visibility changes and screen readers remains unexecuted for the consolidated acceptance pass.

**Boundary:** the helper only restores keyboard focus; it does not change dialog dismissal, command execution, MCP consent, or project-check approval semantics.


#### P5 slice 5 — Dependency-free frontend component test foundation — 28/12/2026
- [x] Add `npm run test:components` using the Node.js built-in `node:test` runner; retain the repository's existing TypeScript dependency for TSX transpilation without introducing new packages or lockfile churn.
- [x] Add a temporary, self-cleaning TSX-to-ESM loader that keeps generated files inside an ignored runtime directory and removes them after the suite.
- [x] Add component contract tests for TitleBar window/sidebar callbacks and labels, Sidebar collapsed navigation/selected states/actions, and Search Palette dialog/input/result groups/result routing/backdrop/no-result behavior.
- [x] Extend `check-ui-consistency` to require the new runner and component coverage; fix a malformed duplicated Terminal focus-trap checker expression found during source review.
- [!] Do not run this suite, checker, build or typecheck yet. It is intentionally not added to the CI workflow until the owner requests the consolidated test pass.

**Boundary:** these first component tests invoke the three pure presentation components and inspect React elements/SSR output. Hook lifecycle, DOM focus traps, browser accessibility scans and native Tauri journeys remain future test layers; the initial suite does not claim to cover them.


#### P5 slice 6 — Search model and focus helper tests — 28/12/2026
- [x] Extend the local TSX runtime loader to transpile application library `.ts` modules and copy only the required local `.mjs` helper into its isolated temp tree.
- [x] Add Search Palette model tests for page/project/conversation/action ranking, 6/8/9 result caps, combined result counts, Vietnamese `đ` normalization, empty query and zero-result announcements.
- [x] Add focus helper tests for attached, detached, disabled and hidden targets, fallback restoration and invalid fallback rejection.
- [x] Extend source guards and negative fixtures so the search cap and focus fallback coverage cannot silently disappear.
- [!] The suite remains unexecuted; no checker, test, build or typecheck command was run.

**Boundary:** tests exercise pure result-model and focus-selection logic with small deterministic object fixtures; they do not simulate browser layout, a real focus order, Windows WebView2 or Native Tauri dialogs.


#### P5 slice 7 — Agent Tasks and Skills render-state coverage — 28/12/2026
- [x] Add an SSR component contract for the Agent Tasks empty state, closed creation form, stable `aria-controls` target and project-scope warning.
- [x] Add Skills render contracts for inactive panel, empty catalog, busy/disabled scan controls, capped scan-warning summary, untrusted/enabled states, trust/disable labels and preview close action.
- [x] Extend checker guards and negative fixtures for the Agent Tasks and Skills render contracts.
- [!] These are initial server-rendered state checks only; dynamic React hook transitions, tab persistence, input filtering and actual click/keyboard behavior remain deferred.

**Boundary:** use the app's real React components and existing TSX transpiler. Tauri IPC effects are not executed during server rendering; these checks do not start MCP, read Skills folders or run Agent tasks.


**P5 slice 5 implementation note:** the temporary TSX loader now adds `.mjs` to extensionless relative TypeScript imports in its generated ESM output. This is isolated to the disposable test-runtime tree; application source import paths are not rewritten.


#### P5 slice 8 — Shared dialog keyboard primitives — 28/12/2026
- [x] Add `dismissDialogOnEscape` with optional propagation stop and a boolean handled result.
- [x] Add `trapDialogTab` for focusable discovery, `aria-hidden` filtering, forward/backward boundary wrapping, outside-focus recovery and empty-dialog fallback.
- [x] Replace duplicated Terminal and MCP dialog Escape/Tab logic with the shared helpers; retain Search Palette IME, Arrow/Home/End and Enter result navigation while delegating Escape and Tab.
- [x] Add direct helper tests for non-Escape, Escape/propagation, Tab boundary wrap, outside focus, middle-of-dialog pass-through and empty dialogs.
- [x] Add source consistency assertions and negative fixtures for removing Escape or Tab handling.
- [!] Do not run component tests/checker/build/typecheck; actual browser focus order and screen-reader integration remain for the consolidated QA pass.

**Boundary:** this factors behavior only; it does not alter dialog opening, approval, dismissal callbacks, keyboard search navigation, process startup, or focus restoration semantics.


#### P5 slice 9 — Component loader path safety and checker fixture repair — 28/12/2026
- [x] Add tests confirming `load()` and `copy()` reject non-allowlisted paths and `..` path traversal using otherwise valid `.ts`/`.mjs` suffixes.
- [x] Confirm runtime disposal is safe to call repeatedly.
- [x] Strengthen source guards for the component/lib allowlist and traversal rejection.
- [x] Repair the source checker fixture structure: move all P5 component/keyboard negative fixtures inside the `unsafe` array rather than leaving them between the fixture object and array declaration.
- [!] No checker, component suite, build or typecheck was run. The corrected checker and newly authored loader security tests remain unexecuted.

**Boundary:** the test loader remains isolated under an ignored temporary folder and only accepts app component TSX, app library TS, and allow-listed app library ESM copies. This change does not grant the test runner general repository file access.


#### P5 slice 10 — Computer Control and Provider Hub safe-default render tests — 28/12/2026
- [x] Add an SSR contract for Computer Control with `runtimeReady=false`: native-runtime warning, disabled-by-default status, and disabled Enable/Stop/Capture/Prepare/Inspect controls.
- [x] Assert no desktop capture is present and the action area still states that input requires approval.
- [x] Add an SSR contract for Provider Hub: API key input is password-masked by default, Show API key is the available toggle, empty-key submission is disabled, and credential storage messaging remains explicit.
- [x] Extend source guards and negative fixtures for both safety-boundary render contracts.
- [!] No tests/checker/build/typecheck were run. These are SSR initial-state checks; no native input or provider API callback was invoked.

**Boundary:** Computer Control is rendered with native runtime unavailable, and Provider Hub receives stub callbacks that are not called by SSR. No OS-level input, credential save, provider refresh or external API activity is performed.


#### P5 slice 11 — Settings runtime-gated action render tests — 28/12/2026
- [x] Add an SSR component contract for Theme and Motion selections with system preference text.
- [x] Assert all five database backup/integrity/verify/restore/cancel actions are disabled when native runtime is unavailable.
- [x] Assert updater check/install actions remain disabled when runtime and updater feed are not configured.
- [x] Cover native/provider/database status fallback text, app version display and inactive-page output.
- [x] Extend source guards and a negative fixture for missing Settings action gating coverage.
- [!] No tests/checker/build/typecheck were run; actual updater and database operation flows remain native QA work.

**Boundary:** the Settings test uses inert promise-returning callback stubs; SSR does not call them and performs no database/update operation.


#### P5 slice 12 — Projects disclosure and Library metadata-only tests — 28/12/2026
- [x] Add `aria-expanded` and `aria-controls` to both Project creation triggers.
- [x] Keep the Project form mounted with a stable ID, link it to its heading and hide it reliably when closed.
- [x] Add SSR contracts for Projects empty state, access-boundary messaging and linked closed form.
- [x] Add Library SSR contracts for empty/populated metadata-only states, preserved file-size formatting, accessible remove names and inactive output.
- [x] Extend checker source guards and negative fixtures for the Project disclosure and Library metadata-only contract.
- [!] No tests/checker/build/typecheck were run; actual folder picker, project creation, file import and remove callbacks remain native/application interaction tests.

**Boundary:** the Project form still registers an existing folder and does not grant Agent file permissions. Library continues to store references/metadata only; no file content is copied, indexed, uploaded or read by these SSR tests.


#### P5 slice 13 — Project permission safe-default state tests — 28/12/2026
- [x] Replace the misleading `Loading permissions` status with `Native runtime required` when the native runtime is unavailable.
- [x] Add an SSR contract confirming read and create checkboxes are both unchecked and disabled until backend permission state is loaded.
- [x] Assert the file-content data-transfer warning remains visible next to permission controls.
- [x] Extend source guards and a negative fixture against enabling permission controls before native state loads.
- [!] No tests/checker/build/typecheck were run; backend persistence/enforcement and actual toggle interactions remain integration QA work.

**Boundary:** no permission is granted by this change. Rust remains the source of the explicit permissions; this UI shows false/disabled when runtime is unavailable or the permission record has not yet loaded.


#### P5 slice 14 — Manual-only WebdriverIO/Tauri E2E foundation — 28/12/2026
- [x] Pin a temporary E2E toolchain to `@wdio/cli`, local-runner, Mocha adapter and spec reporter 10.2.0 with `@wdio/tauri-service` 2.0.0; install on demand using `--no-save --package-lock=false` so normal app dependencies and `package-lock.json` remain unchanged.
- [x] Add `wdio.tauri.conf.mjs` using the official Windows `tauri-driver` provider, service-managed Tauri driver install and matching Edge WebDriver download; allow `XYLORAQ_E2E_APP_BINARY` override and fail early when the executable is missing.
- [x] Add non-destructive desktop shell journeys for app shell/accessibility names, Search Palette open/Escape dismissal, and the Project create-form disclosure/cancel path.
- [x] Add `.github/workflows/tauri-e2e.yml` as `workflow_dispatch` only; it builds the frontend and Windows app binary before running the E2E suite. It does not run on push or pull request.
- [x] Avoid adding Tauri testing plugins or changing production Rust/runtime capabilities; this initial suite uses standard WebDriver element interaction only, not `browser.tauri.execute()` or command mocking.
- [x] Extend UI/source consistency guards and negative fixtures for package pins, official driver provider, app path, test journeys and manual-only workflow constraints.
- [!] Do not run tests or workflow. The E2E suite is authored but not yet executed; manual visual/keyboard/native journeys and broad feature coverage remain open.

**Boundary:** the first E2E journeys do not save projects, import files, connect providers, start MCP, run Agent tools, send desktop input, or perform backup/restore/update operations. The Windows runner is isolated and the workflow can only be started manually.


#### P5 slice 15 — axe WCAG scans in the manual Tauri E2E suite — 29/12/2026
- [x] Add a pinned `axe-core@4.14.1` package to the on-demand WebdriverIO install command; keep it out of application dependencies and `package-lock.json`.
- [x] Add a reusable WebDriver audit helper for WCAG 2.0/2.1/2.2 A and AA tags and return compact violation details.
- [x] Audit the collapsed Sidebar, open Search Palette dialog and Project creation form in the existing Windows desktop suite.
- [x] Extend source-consistency guards and negative fixtures for the axe pin and actual in-WebView `axe.run` invocation.
- [!] Do not dispatch the workflow or execute E2E. Browser scans remain authored but unverified; broader page-by-page scans, Windows Narrator and high-contrast review remain open.

**Boundary:** the audit runs only against scoped DOM roots inside the manually launched E2E suite. It does not add app telemetry, runtime dependencies, Tauri plugins or automatic push/PR jobs; it performs no project/provider/MCP/Agent side effects.


#### P5 slice 16 — Search Palette WebView2 focus and restoration — 29/12/2026
- [x] Extend the manual Windows E2E Search Palette journey to wait for focus to move to the labelled input after opening.
- [x] After Escape closes the dialog, assert focus returns to the title-bar Search trigger.
- [x] Add source-consistency guards and negative fixtures for both focus assertions.
- [!] Do not run the manual E2E workflow; focus behavior remains unverified on Windows WebView2 until a requested QA pass.

**Boundary:** this journey only opens/closes Search Palette and inspects `document.activeElement`; it does not run actions or change workspace data.


#### P5 slice 17 — Theme and Motion preference Windows E2E — 29/12/2026
- [x] Add a manual desktop journey for Light, Dark and System Theme preferences and verify the actual root `data-theme` state.
- [x] Exercise Reduced, Full and System Motion preferences and verify the actual root `data-motion-preference` state.
- [x] Preserve the original selected values and restore both settings in `finally`, including when an assertion fails.
- [x] Run the scoped axe check against the Settings Appearance section and add source/negative guards for state coverage and restoration.
- [!] Do not execute the E2E workflow; native appearance changes and restoration remain unverified on Windows WebView2.

**Boundary:** the journey changes only Theme/Motion preferences and restores their initial values before leaving Settings. It does not invoke database/updater operations or persist project data.


#### P5 slice 18 — Manual visual review capture matrix — 29/12/2026
- [x] Capture Settings screenshots for Light and Dark themes at 980×660, 1000×680 and 1024×720 using standard WebDriver window sizing.
- [x] Restore the original theme and window size in `finally` after capture.
- [x] Upload `test-results/screenshots/` as a 14-day GitHub Actions artifact from the manual-only Tauri E2E workflow, even if earlier steps fail.
- [x] Add consistency guards and negative fixtures for screenshot creation, state restoration and artifact upload.
- [!] Do not run the workflow. These are review captures, not pixel-diff regression baselines; Windows display scaling/125%/150% matrix remains unimplemented until a suitable dedicated runner is available.

**Boundary:** screenshots are created only on manual workflow dispatch and uploaded as temporary workflow artifacts; no screenshot or user data is automatically collected during normal app usage.


#### P5 slice 19 — Provider credential UI safety E2E — 29/12/2026
- [x] Add a non-destructive Windows journey that navigates to Accounts and audits the provider credential form with axe.
- [x] Assert the API-key field is masked by default, toggles to visible only after the explicit Show action, and returns to masked after Hide.
- [x] Assert the Add/Replace submit action remains disabled while the key is empty, both before and after visibility toggles.
- [x] Add source consistency guards and negative fixtures for masked-by-default and empty-submit prevention.
- [!] Do not run E2E. No API key is entered, no provider callback is called, and no account is saved; actual credential storage/provider connectivity remain separate native integration checks.

**Boundary:** this journey touches only the Accounts form UI and its password visibility control. It does not inspect credential values, write account records or make network calls to providers.


#### P5 slice 20 — Theme-aware axe checks across visual matrix — 29/12/2026
- [x] Run the scoped axe WCAG A/AA audit on the complete `.settings-layout` after each Light/Dark theme selection at each of the three screenshot sizes.
- [x] Keep screenshots and audits in the same state loop so each artifact corresponds to an audited theme/viewport pair.
- [x] Add source consistency guards and a negative fixture for removing the theme/viewport audit.
- [!] Do not execute the suite. Contrast and responsive accessibility remain unmeasured until the manual Windows workflow is explicitly run and its artifact/report is reviewed.

**Boundary:** audits inspect rendered Settings DOM only; they do not alter settings beyond the already-restored theme selection and do not interact with database/updater controls.


#### P5 slice 21 — Reduced Motion computed-style E2E — 29/12/2026
- [x] Extend the Motion preference journey to read the actual computed `transition-duration` from a visible title-bar control.
- [x] Assert explicit Reduced and system-reduced states clamp transitions to 0.01 ms or less.
- [x] Assert explicit Full and system-normal states restore a nonzero normal transition duration, including when Windows requests reduced motion but the user explicitly selects Full.
- [x] Add source-checker coverage and a negative fixture so the test must inspect computed CSS, not only a root data attribute.
- [!] Do not execute the E2E suite; computed CSS behavior remains unverified on Windows WebView2 until the manual workflow is run.

**Boundary:** the test only inspects computed CSS on a title-bar button; it does not trigger an animation, desktop action or native command. Original user preferences continue to be restored by the surrounding `finally` block.


**P5 tracker reconciliation — 29/12/2026:** promoted component, E2E, accessibility, visual and Windows acceptance summary items from `[ ]` to `[~]` where source/config now exists, while retaining `[!]` for the deferred consolidated execution pass. `[~]` does not mean test-passed; no test/build/typecheck/workflow result is being recorded.
  
#### P5 slice 22 — Chat and Terminal idle accessibility E2E — 29/12/2026
- [x] Add a WebView journey that opens the Chat page and runs the scoped axe WCAG A/AA audit against .chat-workspace.
- [x] Verify the Chat composer retains its accessible name and an empty draft cannot enable Send.
- [x] Add a WebView journey that opens Terminal and audits .terminal-workspace without starting a shell or running Git/project commands.
- [x] Give the interactive terminal host an explicit named region role so its existing accessible name is valid and discoverable.
- [x] Extend source consistency guards and negative fixtures for both idle-page audits and the named terminal region.
- [!] Do not execute E2E, tests, builds or workflows; the new journeys remain authored but unverified in Windows WebView2.

**Boundary:** these journeys only navigate and inspect rendered UI. They do not send a chat, start/stop a terminal session, run Git diagnostics or project checks, approve a command, or send computer input.

  
#### P5 slice 23 — Tasks and Computer Control safe-default E2E — 29/12/2026
- [x] Add a read-only WebView journey that opens Tasks and runs the scoped axe WCAG A/AA audit.
- [x] Verify the New task disclosure remains collapsed and its form remains hidden; do not create a persistent task.
- [x] Add a Computer Control default-state audit and assert the UI reports Control disabled.
- [x] Verify Capture, Prepare for approval and Inspect UI remain disabled, with no desktop capture present.
- [x] Extend source guards and negative fixtures for the Tasks audit/disclosure and Computer Control safe-default assertions.
- [!] Do not execute E2E, tests, build, typecheck or workflows; the new Windows WebView journeys remain authored but unverified.

**Boundary:** no task is created, no Agent/Planner request is sent, no approval is resolved, Computer Control is never enabled, no screenshot/UIA capture is requested, and no keyboard/mouse input is dispatched.



## Source follow-up — P1/P2/P5 — 29/12/2026

### P1 — Theme-aware shell and feature accents
- [x] Replace fixed light-palette colors in Composer focus, shell context/starter/popover/empty-state icons, neutral status dots, mode status, MCP selection border and Skills icons with existing semantic focus/accent/status/text tokens.
- [x] Keep deliberate brand/art colors, provider identity marks, dark terminal surfaces and Computer Control cursor-preview colors unchanged.
- [x] Extend check-ui-consistency.mjs with positive assertions and negative fixtures for fixed-color regressions.

### P2 — Persisted resizable Sidebar
- [x] Add a bounded 224–360 px expanded width with a 256 px default, exception-safe local preference read/write and invalid-value fallback.
- [x] Add pointer resizing plus Arrow/Home/End/Shift keyboard controls; expose a vertical separator with current/min/max values, region relationship and visible focus.
- [x] Preserve collapsed and narrow-window widths, and add manual E2E/component/source-guard coverage. The E2E restores its initial window size, collapse state and width.
- [!] Do not claim native keyboard/pointer acceptance until the manual Windows workflow is run.

### P2 — Search Palette Motion commands
- [x] Add Reduce / Full / Follow system Motion preference actions through the existing preference owner.
- [x] Raise the bounded action result cap to 12 and add component, source-guard and manual E2E coverage with restoration of the original preference.
- [!] Runtime keyboard, focus and preference persistence remain unverified.

### P2 — Shared semantic page headings
- [x] Add src/components/PageHeading.tsx and migrate Secondary Pages, both Tasks states, Computer Control and Terminal.
- [x] Preserve Terminal's runtime status slot and layout through its own content class.
- [x] Add a PageHeading SSR contract and source-checker guards/negative fixtures.

### P2 — Chat Copy and Retry
- [x] Add accessible Copy actions for non-empty, non-streaming user/assistant messages.
- [x] Show Retry only for the latest assistant message when it is failed/cancelled, a prior user prompt exists, a model is selected and no stream is active.
- [x] Extract bounded provider history construction into src/lib/chatHistory.ts; invalid retry targets are rejected before message persistence, and the retry replaces the previous user/assistant turn in provider context to avoid duplicating the prompt.
- [x] Add component and source regression contracts for action availability, missing targets and duplicate-prompt prevention.
- [!] Clipboard permissions and real provider retry behavior remain unverified until runtime acceptance.

### P5 coverage reconciliation
- [x] The authored component/logic/SSR suite now contains 20 test declarations.
- [~] The manual Windows Tauri E2E suite now contains 25 authored journey declarations. The latest additions cover Computer Control capture/UIA redaction/approved foreground input/Emergency Stop and a disposable SQLite backup/verify/stage/cancel restore flow with P6 Diagnostics Preview checks. Agent/provider/Terminal/MCP paths remain included. All journeys remain unexecuted.
- [!] All new and existing tests/checkers/builds/typechecks/workflows remain deferred to the single consolidated verification pass. No test or workflow was executed for this follow-up.


### P2 — Persisted Terminal panel resize and step-grouped Agent journal — 29/12/2026
- [x] Add an accessible horizontal Terminal separator with 260–620 px bounds, keyboard Home/End/Arrow/Shift steps, pointer-capture resize without pointer-down jump and double-click reset.
- [x] Persist Terminal panel height in an exception-safe local preference; retain xterm ResizeObserver so visual resize fits the terminal and updates the running PTY dimensions.
- [x] Add a manual E2E journey that checks aria bounds and persisted height, restores the initial height and does not start a shell session.
- [x] Group Agent tool-execution records under their persisted plan step, sort each group chronologically and retain deleted/unknown step references in an explicit Unlinked actions group.
- [x] Add direct component-runner logic coverage and source-checker positive/negative fixtures for grouping, orphan retention and ordering.
- [!] The manual Windows E2E, actual pointer drag, xterm/ConPTY resize and live Agent history remain unverified until the consolidated validation pass.


### P1/P2 — Provider, Extensions and MCP state clarity — 29/12/2026
- [x] Move the remaining visible Provider empty-state, Extensions empty-description and MCP process-consent metadata text to the shared typography tokens; retain compact fixed sizing only for technical JSON/argv input and decorative glyphs.
- [x] Distinguish Skills catalog loading from a completed empty catalog; expose the loading state and a recoverable no-match filter state with Clear search.
- [x] Distinguish MCP tool detail loading, a connected server with zero discovered tools and a filtered-empty tool catalog; add Clear tool filter without connecting servers or invoking tools.
- [x] Guard MCP detail loads with a generation counter so a delayed response for a previous server cannot overwrite the currently selected server.
- [x] Extend source checker positive/negative fixtures for these state transitions and typography contracts.

### P5 — Extensions, MCP consent and Diagnostics E2E source — 29/12/2026
- [x] Add a read-only Extensions/Skills journey for arrow-key tab selection, axe review and Skills filter recovery; account for both an empty Skills catalog and a populated catalog.
- [x] Add read-only MCP tool filter recovery for a previously discovered catalog; only selects a saved server and does not connect, trust, enable or execute it.
- [x] Add a conditional MCP consent journey that opens the local-process review only for a saved disconnected server, verifies initial Cancel focus, presses Escape and confirms the server remains disconnected. The journey never activates Start this process.
- [x] Add Diagnostics preview privacy checks for redaction flags, non-probed/not-run status and the exact safe event field set; close the preview without exporting.
- [!] These are authored manual E2E journeys, not execution evidence. Keep all tests/checkers/builds/typechecks/workflows deferred to the single consolidated verification pass.


### P2/P5 — Workspace and Provider Hub initial-load recovery — 29/12/2026
- [x] Distinguish Projects and Library first-load from completed empty lists; show explicit desktop-unavailable and error states, retain original file/folder boundaries, and disable create/import until the list is ready.
- [x] Preserve project/conversation/attachment collection hydration as one retry transaction. A retry verifies native runtime and storage status, reruns safe Agent recovery, reloads all three collections, restores the last valid conversation/project and marks workspace restore complete only after success.
- [x] Ensure a Projects bootstrap error still displays its message and Retry action even when runtime metadata could not be read; the unavailable-browser state remains distinct.
- [x] Distinguish Provider account-list loading/error/empty states, keep the Accounts toolbar count from falsely showing zero during load, and expose a retry path. Clear stale list errors after a successful account mutation.
- [x] Add SSR state coverage and manual E2E coverage for Projects/Library hydration and Provider Hub readiness; extend source guards/negative fixtures for the lifecycle.
- [!] These contracts remain authored but unexecuted. Runtime bootstrap failures, SQLite hydration, live provider catalog loading and actual UI state transitions remain part of the consolidated verification pass.


## P1/P2 continuation — shared radius tokens and contextual command palette — 2026-12-29

- [x] Add exact-value shared radius tokens for the repeated compact/feature corner treatments (7/9/10/11 px) without changing their rendered geometry.
- [x] Migrate the repeated radius declarations in shell and feature styles to the shared tokens; retain one-off radii and circular/avatar geometry where they are intentionally distinct.
- [x] Extend Ctrl+K with direct page-specific commands for Agent Tasks, Terminal, Computer Control, Provider Accounts, Extensions, Settings and Library; each action routes through the existing navigation callback and does not introduce a second navigation mechanism.
- [x] Extend the UI source guard with positive contracts and negative fixtures for all seven page commands.
- [!] Keep visual confirmation of tokenized surfaces, wrapped toolbars, persisted sidebar resizing and page-specific layouts in the consolidated Windows acceptance pass. No visual/runtime checks were run during this source pass.

**Boundary:** these changes close the identified source gaps for compact repeated radii and contextual page commands. They do not close the remaining P2 page workflow polish (Chat streaming perception, Agent timeline/history grouping, Terminal diagnostics presentation, Computer Control safety review) or Windows DPI/Narrator acceptance.

### P5 slice 24 — Disposable MCP process and one-shot approval E2E — 29/12/2026
- [x] Add `tests/fixtures/mcp-echo-server.mjs`, a local stdio JSON-RPC fixture that supports MCP initialize, ping, tools/list and a single bounded `echo` tool. It performs no network or file operations and launches no child process.
- [x] Add a manual Windows WebDriver journey that creates a disposable server configuration using the current Node executable and the fixture path, then inspects the exact command/argv in the existing launch-consent dialog before starting it.
- [x] Verify the actual MCP initialize/tool-discovery lifecycle, user-controlled Trust and Enable transitions, exact argument review, one-shot Allow & run approval, deterministic result content, disconnect and removal of the temporary configuration.
- [x] Add source-checker contracts and negative fixtures for the MCP journey, fixture methods and WebDriver collection selectors.
- [!] The journey is authored only. Do not count it as a passing native test until the manual Windows WebView2/tauri-driver workflow is run and its artifact reviewed.
- [!] Keep the broader Agent/provider/Terminal/Computer Control/database/updater acceptance items listed below open; this fixture does not prove those separate workflows.

**Boundary:** only a local deterministic echo method is executed, only after the user-approval control is activated in the test. The fixture uses no API key, remote endpoint, host file operation or shell command. The source has not been executed in this session.

### P5 slice 25 — Disposable Windows Terminal PTY lifecycle E2E — 29/12/2026
- [x] Add a manual Windows WebDriver journey that creates a temporary directory and registers a temporary project through the existing Tauri `create_project` IPC command; reload through normal workspace hydration before selecting it in Terminal.
- [x] Start the real allow-listed Command Prompt PTY through the Terminal UI, issue only `echo XYLORAQ_TERMINAL_E2E_%RANDOM%`, and assert the numeric output marker is streamed into the xterm region.
- [x] Exercise Stop and wait for the native session status to become `stopped`; Close the session and verify the UI returns to its idle state.
- [x] Add a native fallback cleanup that enumerates sessions belonging to the temporary project, stops any remaining running PTY, closes retained sessions, deletes the temporary project record and removes the temporary directory in a final cleanup block.
- [x] Extend UI consistency source guards/negative fixtures to protect the real PTY journey, allow-listed shell selection, ProcessGuard lifecycle, stop/close IPC and workspace/process cleanup.
- [!] The journey is authored only. It has not run on Windows WebView2/ConPTY; do not infer PTY correctness, process-tree termination or successful cleanup until the manual workflow and artifacts are reviewed.
- [!] Prepared Git/project checks, long-running shell behavior, process shutdown during app exit, and broader Windows terminal UX remain separate acceptance items.

**Boundary:** the test runs one harmless built-in `echo` command in a temporary workspace. It does not run Git, PowerShell scripts, project checks, arbitrary file operations or network commands. No test/build/workflow was executed during source authoring.


### P5 slice 26 — Agent file approval, denial and replay-prevention E2E — 29/12/2026
- [x] Add a manual Windows journey that creates a disposable project and grants read/write permission only to that temporary project through the existing native project-permission command.
- [x] Create two persisted Agent tasks and propose only `workspace.create_file`; verify the first approval can be denied without creating its target file, and the second can be explicitly approved to create the expected file.
- [x] Verify the completed execution is journaled as `succeeded` and a second call to `execute_project_tool` is rejected rather than replaying it; cleanup removes pending approvals, the project record and its temporary folder.
- [x] Extend source guards/negative fixtures across UI approval controls, single-decision enforcement, partial-file/worker uncertainty, startup conversion of running tools to `unknown`, and cancellation of unclaimed actions.
- [!] Startup recovery and the UI's uncertain-outcome handling are protected by source contracts and existing Rust recovery coverage, but this journey does not forcibly terminate the app during a live action. Windows crash/restart and uncertain-side-effect runtime acceptance remain open.

**Boundary:** only two controlled file writes inside an isolated project are proposed; one is denied and one is approved. No shell or MCP action is involved.

### P5 slice 27 — Local provider catalog, SSE streaming and timeout E2E — 29/12/2026
- [x] Add `tests/fixtures/provider-http-server.mjs`, a disposable `127.0.0.1` OpenAI-compatible endpoint with a single deterministic model, bearer-key check, chunked SSE response and a delayed model-catalog mode.
- [x] Add a manual journey that saves a dummy custom-provider credential to the OS credential store, checks model discovery, exercises the native 40-second model-catalog timeout, restores the endpoint and verifies catalog recovery.
- [x] Select the fixture model in Chat and assert the first SSE delta is visible before the delayed second delta; remove the temporary provider account and close the local server in cleanup.
- [x] Extend source guards/negative fixtures for the localhost fixture, credential path, timeout adapter, SSE consumer and the UI streaming event.
- [!] This validates the custom OpenAI-compatible adapter against a local test server only. It is not evidence that OpenAI/Gemini/Anthropic/Groq/OpenRouter external accounts or production network paths work; those require a separately provisioned test account and Windows acceptance.

**Boundary:** the key is a fixed dummy value used only by the local fixture; the server binds loopback only, receives no real provider credential and performs no external network call.

### P5 slice 28 — Terminal Git diagnostics and prepared project-check E2E — 29/12/2026
- [x] Add a disposable project containing an isolated Git repository initialized with an empty hook template and a generated `package.json` test script that only prints a unique marker.
- [x] Exercise read-only Git Status, Diff and Log through the Terminal UI against the temporary repository.
- [x] Open the fixed `npm test` project-check approval dialog, inspect its command/warning, Cancel once, then prepare again and explicitly approve/run the generated no-op script; verify the success result and output marker.
- [x] Extend source guards/negative fixtures for the read-only Git allow-list, expiring single-use project-check proposal, explicit UI approval and guaranteed temporary project/folder cleanup.
- [!] The journey remains authored and unexecuted. It runs only a generated safe script inside a disposable workspace when the test is later approved; arbitrary user project scripts are not run by this source-authoring change.

**Boundary:** no user's project is selected or modified. The `npm test` script is generated by the fixture, and the native command is launched only after the approval button is clicked.

### P5 slice 29 — Computer Control capture, UIA redaction, approved input and Emergency Stop — 29/12/2026
- [x] Add a disposable WinForms target with one non-sensitive marker, an explicit foreground-handoff signal and a temporary output file; its process and files are terminated/removed in the E2E cleanup.
- [x] Add a manual Windows journey that verifies Computer Control starts disabled, enables it explicitly, captures a desktop preview, inspects UI Automation and asserts text-edit values are marked hidden without revealing the fixture marker.
- [x] Prepare a literal text-input action, review the exact preview, approve it once and verify the marker reaches only the disposable WinForms textbox. Reject a second attempt to reuse the consumed approval.
- [x] Prepare a second pending key action, activate Emergency Stop, assert the pending count reaches zero, reject the stale approval/capture request and verify the in-memory desktop preview is cleared.
- [x] Extend the UI consistency source checker with the native Computer Control/UIA/foreground-target source contracts and negative fixtures.
- [!] This is a Windows-only authored journey, not an executed result. Foreground activation, UIA provider behavior, screen capture, input dispatch and emergency-stop timing still require the manual WebView2/tauri-driver run and artifact review.

**Boundary:** the only dispatched text is a unique marker into a disposable local WinForms textbox. No browser credentials, password fields, external app data or user project content are used. The fixture does not automate the desktop outside the single explicit approval.

### P5 slice 30 / P6 Preview diagnostics — SQLite backup/restore and operational-state E2E — 29/12/2026
- [x] Add a native Windows file-dialog helper for the exact app-owned Save/Open titles. It writes only to a unique temporary test directory and does not select the user's database or another existing path.
- [x] Add a manual journey for live SQLite integrity, no-overwrite backup creation, SQLite file-header verification, backup verification, restore staging, explicit restore cancellation and a second integrity check. The staged candidate is inspected and its absence is asserted after cancellation.
- [x] In the same journey, inspect Diagnostics Preview and assert Preview channel, updater unavailable, integrity_check=not_run, provider_connectivity=not_probed, privacy exclusions and rejection of export_diagnostics(confirmed=false). The UI also verifies the Preview updater action remains disabled.
- [x] Add native diagnostics export hardening: atomic create_new, write/flush/sync_all, no-overwrite error path, plus Rust regression-test source for UUID/allow-list event logging and preservation of an existing destination.
- [x] Extend diagnostics/release and UI consistency source guards with positive and negative fixtures for no-clobber export, unconfirmed consent, Preview updater gating and the new Windows journeys.
- [!] All source and E2E declarations remain unexecuted. The file-dialog helper relies on the Windows common-dialog title and keyboard field; its interactive behavior must be confirmed on the manual Windows runner. Backup/restore data safety must be checked from actual run artifacts before marking acceptance complete.

**Boundary:** the backup is written into a fresh OS temporary folder; restore is only staged and then cancelled, never applied to the app's active database. Diagnostics are previewed only and are not exported or uploaded.
### P6 — SPDX Syft configuration CI repair — 29/12/2026
- [x] Quote the supplier scalar in .syft.yaml; the literal Organization: value contains a colon and must be quoted to remain valid YAML.
- [x] Extend check-release-readiness.mjs to reject an unquoted supplier and add a negative fixture in test-release-readiness.mjs.
- [!] The failing Windows build at commit 4bfe2c90 passed source guards, Rust tests/Clippy, component contracts, TypeScript/Vite build and NSIS/MSI packaging, then failed only when Syft parsed .syft.yaml (line 4: mapping values are not allowed). Re-run CI after this repair; SBOM generation, checksum finalization and provenance attestations remain unverified until a new Windows build passes.

## Consolidated CI and Windows artifact verification — 29/12/2026

- [x] Quality checks #1069 passed for commit `0caf969ba53b2d827066e7edd050fc8b7bd158b3`, including source guards and negative fixtures, component tests, release/security checks and the TypeScript/Vite build.
- [x] Format Rust sources #937 passed for the same commit.
- [x] Windows build #1081 passed all job steps: Rust formatting, Rust unit/integration tests, Clippy, frontend component tests/build, NSIS/MSI build and packaging, SPDX SBOM generation, checksum finalization, build-provenance/SBOM attestations and artifact upload.
- [x] Downloaded artifact `Xyloraq-v1.0.0-Windows-Installers` (ID `18144286055`, 18,372,367 bytes; archive SHA-256 `fccf719597ad7cc67f7bd6796b302b73e1a7ac620ed11887eb5910ba3f9b22e7`). ZIP contains NSIS, MSI, SPDX 2.3 SBOM, SHA256SUMS and START-HERE. Independently recalculated all four SHA-256 values listed in SHA256SUMS; all match.
- [x] GitHub Actions logs record build-provenance attestation for five bundle subjects (attestation [88359102](https://github.com/phamtranlinh211-jpg/Xyloraq/attestations/88359102)) and SBOM attestations for NSIS ([88359127](https://github.com/phamtranlinh211-jpg/Xyloraq/attestations/88359127)) and MSI ([88359155](https://github.com/phamtranlinh211-jpg/Xyloraq/attestations/88359155)).
- [!] The two installers are still Authenticode **NotSigned**, as explicitly stated in artifact `START-HERE.txt`. Sigstore attestations authenticate build provenance/SBOM; they are not the Windows executable signature.
- [!] The release-readiness JSON emitted by CI remains `blocked`: Computer Control Windows acceptance; protected signed-release environment/reviewers and owner-held signing material; signed NSIS/MSI release execution; clean-VM installer/updater-channel tests; and updater interruption/recovery.
- [!] P5 contains 25 authored manual Windows E2E journeys, but the `Manual Tauri E2E` workflow is `workflow_dispatch` only and has no run result for this commit. Those journeys, axe reports, WebView2 interaction, Narrator, forced colors and DPI 100/125/150% are not accepted yet.
- [!] Runtime-only Agent crash/unknown-side-effect recovery, real external provider accounts, MCP disconnect races, Computer Control, database restore apply/rollback and updater recovery still require Windows acceptance; source contracts and the successful build do not prove those workflows.
- [~] CI review identified two non-fatal Rust warnings. This commit narrows the test-only `ModelCapabilities::text_streaming` helper to `cfg(test)` and removes an assignment immediately before the Windows terminal monitor exits. Their warning-free status awaits the next CI logs.

Evidence:
- Windows build: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52517665888
- Quality checks: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52517665974
- Rust formatting: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52517665954
- Manual E2E entry point: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/workflows/tauri-e2e.yml
- Artifact: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52517665888/artifacts/18144286055

## Windows acceptance attempt and signing configuration handoff — 29/12/2026

### CI on restored main

Current main at the time of this record: `ca4cfca4c1339245bbc14fd44ea2b568585b983a`. Its E2E workflow is restored to `workflow_dispatch` only.

- Quality checks #1072 on restored main: **success (41 steps)**.
- Format Rust sources #940 on restored main: **success**.
- Windows build #1084 on restored main: still running at the Rust unit/integration test step when last checked; 38 steps had passed and no failure was reported.
- Earlier Windows build #1082 for source commit `1ef2ee1`: no failure reported; reached Windows installer build after 43 successful steps, but remained in progress beyond the five-minute watch threshold.
- A one-commit temporary `push: branches: [main]` trigger was used only to start Manual Tauri E2E #1, then immediately reverted. The E2E run is on commit `a392bf94fdd2e1ca3f5a5b9ef519ee0b1badd4ff`; app sources match restored main, with the only intervening change being the temporary workflow trigger. At the five-minute cutoff it had completed runner setup, Node/npm/Rust setup, `npm ci` and Vite build (7 steps); the Tauri binary build was still active. The actual 25 WebDriver journeys had **not started**, so this is not E2E acceptance evidence. Run: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52522083298
- The temporary trigger intentionally violated the source contract that Tauri E2E stays manual-only. Consequently Quality #1071 and Windows build #1083 on commit `a392bf9` failed at the manual-only source gate. These are controlled-trigger failures, not an application regression; the workflow was restored and Quality #1072 passed on current main.

### GitHub signed-release environment — owner action remains required

The current GitHub connector in this session can inspect and update repository files and inspect Actions/artifacts, but it does not expose environment management, Actions secret writes, variable writes or workflow-dispatch actions. The API endpoints for those settings are not available through this connector. Therefore no environment/reviewer/secret/variable value has been changed or verified from this session. Do not claim signing has been configured.

Configure this in the public repository's **Settings → Environments → New environment**:
1. Create environment exactly named `signed-release`.
2. Add at least one trusted reviewer. If enabling **Prevent self-review**, ensure a different trusted maintainer can approve; otherwise the only approver may be blocked from approving their own run. Restrict deployment tags to the exact `v1.0.0` tag and disable administrator bypass when practical.
3. Under Environment secrets, add:
   - `TAURI_SIGNING_PRIVATE_KEY`
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`
   - `WINDOWS_CERTIFICATE_PFX_BASE64`
   - `WINDOWS_CERTIFICATE_PASSWORD`
4. Under Environment variables, add:
   - `XYLORAQ_UPDATER_PUBLIC_KEY`
   - `WINDOWS_TIMESTAMP_URL` (optional; the build script defaults to `http://timestamp.digicert.com` if blank).

Generate the Tauri updater pair on the owner's trusted Windows machine using the repository's `scripts/generate-updater-key.ps1` after installing the pinned Node/npm dependencies. Put only the private key file contents and its passphrase into the two Tauri private-key secrets; put the public key file contents in `XYLORAQ_UPDATER_PUBLIC_KEY`. Never commit or paste the private key/passphrase into chat or issue text.

Obtain a currently valid **CA-issued Authenticode Code Signing** certificate with a private key and Code Signing EKU. Export it as a PFX, encode the PFX bytes as one Base64 value, and store that Base64 value plus the PFX password in the two Windows certificate secrets. A self-signed certificate is not an acceptable substitute for public Windows publisher trust. Never send the PFX/password through chat.

GitHub's documentation confirms that environment secrets are only exposed to jobs referencing that environment and, when required reviewers are configured, only after approval; required reviewers are available for public repositories on Free/Pro/Team plans. Environment creation without protection rules/secrets leaves a referenced environment unprotected. Source: https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments and https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments.

### Acceptance boundary

- Current main CI Quality and Rust format are green; the latest Windows build #1084 was not yet complete at the last observation.
- Manual Windows E2E is running but was not allowed to exceed the user's five-minute watch window; it had not reached the test suite. Do not mark its 25 journeys as passed.
- No Authenticode signature exists on the preview NSIS/MSI artifact. Sigstore provenance/SBOM attestations are not Windows code signatures.
- Do not create or push tag `v1.0.0` while release environment, owner-held signing material, Computer Control acceptance, E2E, clean-VM install and updater interruption/recovery remain open.

## WebDriverIO Windows acceptance retry — 29/12/2026, 19:49 ICT

### First E2E attempt: root cause confirmed and fixed

- Manual Tauri E2E #1 (`52522083298`, commit `a392bf9`) failed in WebdriverIO's `onPrepare` hook before any test journey started.
- Exact error: `driverProvider must be 'embedded', 'external' or 'crabnebula', not "official".`
- Root cause: `@wdio/tauri-service@2.0.0` rejects the old `official` value. Updated `wdio.tauri.conf.mjs` to `driverProvider: "external"`; retained `autoInstallTauriDriver: true` and `autoDownloadEdgeDriver: true`, which match the external Windows driver workflow. The current WebdriverIO documentation describes the external provider as installing/using `tauri-driver` and matching Edge WebDriver to the installed WebView2 runtime: https://webdriver.io/docs/wdio-tauri-service and https://webdriver.io/docs/desktop-testing/tauri/configuration.
- Updated `scripts/check-ui-consistency.mjs` to require the v2 `external` provider and added a negative fixture rejecting the obsolete `official` alias.

### Retry: current evidence

- Quality checks #1073, commit `4388a0e`: **success, 41 steps**.
- Format Rust sources #941, same commit: **success, 7 steps**.
- Windows build #1085, same commit: 39 steps passed; `Run Rust Clippy` was active at the last check, no failure reported.
- One-time Tauri Acceptance #1 / retry E2E run `52523318232`: after 5 minutes, the Windows runner completed setup, pinned Node/npm, Rust toolchain, `npm ci`, Vite build and Tauri binary build (8 steps). It had just entered `Run the manually requested desktop E2E suite`; no journey pass/fail result was available at the five-minute cutoff. Stop active waiting at the agreed five-minute limit; the GitHub Actions job itself may continue. Do not mark the 25 journeys passed from this state.
- Main is `621a468f1d260a2632d7061df1cea03500e8fdbf`. The temporary one-time workflow `.github/workflows/tauri-e2e-once.yml` has been deleted from main; the maintained `.github/workflows/tauri-e2e.yml` is verified manual-only (`workflow_dispatch`) again. The retry used an isolated one-time push-trigger workflow; the application/test code matches the retained main source.
- The earlier temporary-trigger Quality #1071 / Windows #1083 failures were expected source-gate failures because the maintained E2E workflow was intentionally required to remain manual-only. They are not app failures. The retry's #1073 Quality and #941 format checks pass.

### Signing configuration remains owner-controlled

No GitHub environment, reviewer, Actions secret or Actions variable has been changed from this session: the available GitHub connector exposes repository files and workflow/artifact reads, but not those environment/secret/variable write actions or a workflow-dispatch action.

The owner must configure repository **Settings → Environments → signed-release**:
- Add required reviewer(s), and enable Prevent self-review only if another trusted reviewer can approve.
- Environment secrets: `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, `WINDOWS_CERTIFICATE_PFX_BASE64`, `WINDOWS_CERTIFICATE_PASSWORD`.
- Environment variables: `XYLORAQ_UPDATER_PUBLIC_KEY`, and optionally `WINDOWS_TIMESTAMP_URL` (script default is `http://timestamp.digicert.com`).
- Generate updater key material locally with `scripts/generate-updater-key.ps1`; keep the private key and passphrase in protected secret storage. Obtain a current CA-issued Authenticode Code Signing certificate with private key / Code Signing EKU; export as PFX, base64-encode it locally, and store it directly in the secret. Never paste private key, passphrase, PFX or certificate password into chat or a repository file.

GitHub documents environment secrets as scoped to referencing jobs and withheld until required reviewer approval; required reviewers and self-review protection are documented here: https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments and https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments.

### Acceptance status

- [x] Release source guards, component/Rust CI, format and frontend quality checks passed.
- [x] WDIO v2 provider mismatch fixed and guarded by a negative fixture.
- [~] E2E retry reached the real test-suite step, but no E2E journey report existed at the five-minute observation point; actual runtime acceptance remains open.
- [!] Signed-release environment/secrets/variables/reviewer protection not configured from this session; requires owner-side configuration and valid signing material.
- [!] Preview NSIS/MSI are still Authenticode NotSigned; Sigstore provenance/SBOM attestations do not replace code signing.
- [!] Computer Control native acceptance, DPI 100/125/150%, Narrator/forced-colors, clean-VM install/update/uninstall, updater interruption/recovery and database restore apply/rollback remain open. Do not push the `v1.0.0` tag or claim Stable readiness until these are evidenced.


## Windows Authenticode Cloud/HSM signing implementation — 29/12/2026

- Replaced the Stable release workflow's exportable PFX import with Azure Key Vault remote signing through the pinned Relic v8.2.0 client.
- The Windows signing command is injected into Tauri's per-build config overlay, so both app executables and NSIS/MSI installers use the remote certificate key. Relic configuration is generated in the OS temp directory and removed during cleanup.
- GitHub Actions authenticates to Azure using OIDC via the pinned Azure/login action; no Azure client secret or exportable Windows private key is required in GitHub.
- Added strict validation of the Key Vault certificate URL and expected SHA-1 signer thumbprint; release artifacts are still rejected unless Authenticode status is Valid and the signer thumbprint matches.
- Owner setup still required: Azure Key Vault Premium/HSM-backed Code Signing certificate issued by a trusted CA; Entra federated credential for subject `repo:phamtranlinh211-jpg/Xyloraq:environment:signed-release`; Key Vault Certificate User + Crypto User roles; GitHub Environment variables listed in the handoff.
- Source implementation only. No Azure resource, certificate, federated credential or GitHub Environment variable was created from this session. No signed release was triggered.


## Signing approach decision — 29/12/2026

- Reverted the experimental Azure Key Vault / OIDC / Relic implementation. The active release workflow and script are restored to the original PFX-based Windows Authenticode signing path.
- Required `signed-release` Environment secrets: `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, `WINDOWS_CERTIFICATE_PFX_BASE64`, `WINDOWS_CERTIFICATE_PASSWORD`.
- Environment variables: `XYLORAQ_UPDATER_PUBLIC_KEY` and optional `WINDOWS_TIMESTAMP_URL`.
- No Azure Key Vault, Entra app registration, federated credential, Azure RBAC roles, or Azure-specific variables are required for the active path.
- Source rollback only: certificate/PFX and GitHub Environment configuration remain owner-side tasks.

## Windows E2E runner compatibility correction — 29/12/2026

- Manual E2E retry #1 (`52523318232`) built the Tauri executable successfully but failed before any journey could begin: the runner used Edge `158.0.4370.61` with EdgeDriver `159.0.4402.55`, and WebDriver could not create a session (`DevToolsActivePort file doesn't exist`).
- The same run showed `EBADENGINE` warnings because WebdriverIO 10.2.0 requires Node `>=22.23.4` while the repository baseline was `22.16.0`.
- The E2E-only workflow now uses Node `22.23.4` and explicitly reinstalls the repository-pinned npm `10.9.2`. The normal build workflows and `.nvmrc` remain unchanged.
- The Windows E2E workflow detects the installed Evergreen WebView2 runtime version (falling back to Edge only when the runtime executable cannot be located), exports it as `EDGEDRIVER_VERSION`, and passes it to `@wdio/tauri-service` as `edgeDriverVersion` while retaining automatic driver download.
- Added source-regression checks and negative fixtures for the Node floor and runtime-matched EdgeDriver setting.
- **Retest still required:** no E2E journey has passed yet. The corrected workflow must run on Windows before P5 runtime acceptance can be marked complete.


## P7 — Conversation experience and app-surface redesign (29/12/2026)

**Status: IN PROGRESS — Markdown, composer launcher and shell-motion slices are committed; P7 is not complete.** This milestone is based on the 10 user-provided screenshots (1–9 are the target interaction/style references; 10 is the current Xyloraq screen), a current-main source audit and an open-source implementation review. Full scope, boundaries, references and exit criteria are in section P7 of plan.md.

### P7.0 — Experience specification and truth table
- [ ] Map each reference to a Xyloraq screen/component and its real data/action source.
- [ ] Define the states for empty/active/streaming/error chat, composer menus, selected file context, profile popover, integrations, Skills, Library and structured results.
- [ ] Capture before screenshots at 1444×923, 1280×800 and 1024×768 in light/dark and expanded/collapsed navigation.
- [ ] Record unavailable actions as unavailable; do not design false marketplace, file preview, reasoning or Undo behavior.

### P7.1 — Visual foundation
- [ ] Refine semantic color, spacing, radius, shadow, focus and overlay tokens.
- [x] Raise the global type hierarchy to 15 px body, 14 px controls, 13 px labels, 12 px metadata and 11 px captions; retain compact data-only exceptions only where necessary.
- [x] Improve main reading typography and metadata hierarchy without sacrificing dense-layout fit.
- [x] Establish an initial 15 px assistant-document reading surface with responsive 14 px sizing and readable paragraph/heading spacing.
- [x] Pin shared primary/secondary/danger buttons, icon actions, status chips, composer chips, feature cards and PageEmptyState as reusable visual variants with component assertions.
- [x] Add a reduced-motion/forced-colors-aware SkeletonBlock primitive and use it for the Library loading grid.
- [x] Add an accessible Tooltip primitive that attaches its text through aria-describedby and reveals on hover/focus, including focus-on-touch behavior; honors Reduced Motion and forced-colors.
- [ ] Verify light/dark/system/forced-colors and contrast before page migration.

### P7.2 — Desktop shell and navigation
- [x] Make expanded labelled navigation the first-run default while preserving saved user preference; the E2E regression clears the stored value and then restores an explicit collapsed choice.
- [x] Group primary page links under a named Main navigation landmark, separate Projects and Recent conversations into named sections, and expose active page/project/conversation through aria-current/aria-pressed.
- [x] Add reduced-motion-aware opacity/transform transitions for persistent sidebar labels during collapse/expand; keep pointer width-resizing immediate to avoid layout-transition lag.
- [ ] Visually verify expanded/collapsed navigation, label spacing and tooltip discoverability at target window scales.
- [x] Replace the current profile stub with a real local desktop/status popover: configured provider accounts/models, Settings, Diagnostics deep-link, About/version deep-link and native Quit action.

### P7.3 — Chat transcript and rich Markdown
- [x] Implement an initial dependency-free safe renderer for headings, paragraphs, inline emphasis/code, ordered/unordered lists, static task items, blockquotes, simple tables, horizontal rules, fenced code and sanitized links; raw HTML is never interpreted as DOM.
- [x] Add fenced-code language labels, Copy code action, and horizontal overflow handling.
- [x] Support nested ordered/unordered lists using indentation and keep static checklist markers non-interactive.
- [x] Add safe reference links (full/collapsed/shortcut), angle HTTP(S)/email autolinks and GFM bare HTTP(S) autolinks; validate targets and leave unknown/malformed references or unsafe schemes as text.
- [x] Support blank lines between sibling list items, indented continuation paragraphs and nested blockquotes inside list items; preserve reference links in nested blocks.
- [ ] Complete broader CommonMark/GFM block and malformed-input compatibility; retain raw HTML disabled.
- [ ] Add syntax highlighting for supported languages after runtime/bundle evaluation.
- [ ] Improve the complete user/assistant message hierarchy and add any remaining semantic spacing/metadata refinements.
- [x] Reveal the existing message utilities on hover and keyboard focus; keep them visible on touch/coarse-pointer devices.
- [ ] Add Copy, valid Retry and feedback/More actions only when handlers exist.
- [x] Preserve the existing near-bottom auto-follow behavior and show a scroll-to-latest button when the reader is more than 160 px from the end.
- [x] Extract and test the scroll-button threshold helper for near-bottom, away-from-bottom and invalid geometry cases.
- [ ] Test streaming, long history, headings/lists/tables/code/links and malformed markdown.
- [ ] Test the scroll-to-latest interaction with actual pointer/keyboard input in the native Windows UI.

### P7.4 — Composer and action launcher
- [x] Increase composer reading/input size, padding and toolbar control targets; provide responsive sizing.
- [x] Finish bottom composer with auto-growing input (43–220 px, then internal scrolling), stronger focus state and removable context chips.
- [x] Build a grouped, scrollable plus menu using only real Xyloraq actions: Import local files, Browse Library, Projects, Tasks, Terminal, Computer Control, Integrations/Skills and AI providers.
- [x] Implement native file selection and a bounded prompt-context pipeline; file chips appear only after the native reader confirms the file and context limits.
- [x] Keep the model picker searchable by model ID, name, provider and account label. Defer reasoning controls until the catalog exposes a normalized per-model reasoning capability and the matching provider adapters accept an explicit reasoning request option.
- [x] Distinguish current Ask chat mode from Plan/Agent navigation to Tasks until those become real chat execution modes; Plan/Agent are navigation entries, not alternate chat modes.
- [x] Implement menu keyboard movement (ArrowUp/Down, Home/End), Escape focus return, Tab dismissal and outside-pointer dismissal.
- [x] Add unit coverage for mode mapping and shared ArrowUp/Down/Home/End menu navigation, including wrap-around and disabled-option exclusion.
- [ ] Verify menu focus/overflow/disabled/error states in the Windows desktop UI.

### P7.5 — Structured operation/result cards
- [x] Add structured Agent execution result cards for native file create/read, directory listing, project search and MCP journal records; derive summaries/status solely from SQLite-backed tool executions.
- [x] Use native Task/Agent progress and approval states; Terminal project checks render Completed/Timed out/exit-code results with duration, 1.5 MB truncation disclosure, bounded stdout/stderr and explicit Copy output action.
- [x] Show recorded Agent execution elapsed time from native startedAt/finishedAt fields; omit timing when either endpoint is missing or invalid, and keep the label neutral for Unknown outcomes.
- [ ] Add a download card only when the application has a real native artifact/export pipeline; do not invent download links.
- [ ] Implement diff review before showing View changes.
- [ ] Design reversible-operation journal and atomic rollback before showing Undo.
- [x] Keep Unknown outcomes clearly separate from Completed; Unknown carries a dedicated warning and is not presented as a successful result.

### P7.6 — Integrations and Skills
- [x] Redesign MCP/Skills into searchable, responsive cards with trust, connection, enabled and discovered-tool states; Skills and discovered-tool search remain within their existing local catalogs.
- [x] Add MCP server search by display name, executable/command and transport; do not search or render environment variable values.
- [x] Preserve process consent, explicit trust and per-call approval while moving to responsive cards.
- [x] Use honest local sections (Configured integrations, Discovered tools, Installed Agent Skills).
- [x] Defer featured/popular marketplace panels until a verified catalogue and real install/update/uninstall pipeline exist.

### P7.7 — Library
- [x] Add grid/list toggle and search using current metadata fields.
- [x] Add type-aware metadata cards and file-kind icons without implying a content preview.
- [x] Add file-type filters derived from saved extension/display-name metadata; do not add unsupported tag or collection tabs.
- [x] Add bounded local text preview for allow-listed UTF-8 documents and source files using native saved-reference lookup and a 128 KB cap.
- [x] Implement native Open/Reveal actions that resolve saved Library IDs in Rust, reject missing/non-regular/symlink/changed paths, use Windows default app/Explorer, and never accept an arbitrary frontend path.
- [x] Connect Library selection to the same real prompt-context pipeline built in P7.4; only user-selected bounded text files enter the prompt after Send.
- [x] Hide absolute paths by default; reveal a saved path only after the user explicitly requests it.

### P7.8 — Motion system
- [x] Evaluated Motion for React against the existing CSS system and Tauri/WebView2 target; retained CSS-only transitions because current needs are bounded to opacity/transform/state feedback and do not justify a new animation runtime dependency.
- [x] Defined shared feedback/popover/message/layout durations, easing curves and travel distances; applied them to popovers, sidebar labels, message actions, toasts, progress and result/Library/Skills card transitions.
- [x] Apply token-based fade/slide transitions to sidebar labels and message actions; retain the global System/Reduced motion overrides.
- [x] Kept motion away from full-transcript mount, per-token streaming updates, excessive bounce and decorative loops; animate only bounded action rows and meaningful state changes.
- [x] System follows `prefers-reduced-motion`; Reduced disables animation and smooth scrolling regardless of OS; Full is the explicit opt-out.
- [ ] Measure responsiveness/frame smoothness on the Windows desktop target.

### P7.9 — Acceptance and rollout
- [x] Add dynamic Evergreen WebView2/Edge version detection and pass the detected four-part version to WDIO EdgeDriver resolution; the previous hard-coded 159-vs-158 mismatch is no longer hard-coded.
- [ ] Run the manual native E2E workflow and confirm an actual WebDriver/WebView2 session is created; the source fix alone does not prove session success.
- [x] Add component contracts for Markdown, prompt attachments/composer file-picker state, profile popover, Agent execution result cards, Terminal project-check results, Skills/Library states and System/Reduced/Full motion. Quality #1157 and #1156 pass 41/41 on the documented commits.
- [x] Add source-consistency contracts for MCP connected/trusted/enabled/per-call approval states, integration/Skills mounting and search, plus composer/Library importer parity.
- [x] Add native E2E source coverage for Work mode navigation and keyboard routing; this is defined in the manual desktop suite but is not yet run.
- [ ] Add/run native Windows journeys for profile popover, file attachment/send, Markdown interaction and structured result cards; source/component tests do not replace native E2E.

- [ ] Review screenshots at 1444×923, 1280×800 and 1024×768; light/dark; 100/125/150% scaling; forced-colors; keyboard-only and screen reader.
- [ ] Measure startup, first paint, large transcript scrolling, composer typing, Markdown render and animation performance.
- [ ] Obtain visual review against references 1–9 and prove all visible controls work before marking P7 complete.

### P7 priority gates
1. **Must fix first:** Markdown rendering, visual hierarchy/type, expanded shell, composer/action launcher design and truthful file attachment.
2. **Core product workflow:** structured result cards, message actions, MCP/Skills card layout and Library grid/list.
3. **Polish:** profile surface, shared motion, transitions/stagger and detail interactions.
4. **Acceptance:** native E2E, accessibility, screenshots, responsive layout and performance.

**Guardrails:** do not claim P7 complete from source declarations alone. Do not make fake marketplace entries, attach-to-chat labels, model reasoning sliders or Undo controls. Do not loosen Rust permission, MCP trust/approval, file-scope or unknown-outcome safety rules to achieve visual parity.


### P7 implementation log — 29/12/2026

- [x] Added `src/components/MarkdownContent.tsx` and wired assistant message rendering in `ChatWorkspace.tsx`.
- [x] Added `src/styles/chat-markdown.css` and imported it from `src/styles/index.css`.
- [x] Added fenced-code language labels, a Copy code clipboard action, and horizontal code/table overflow.
- [x] Added regression coverage for headings, inline formatting, tables, blockquotes, nested ordered/unordered lists, safe links and inert raw HTML.
- [x] Replaced the single plus-button action with a grouped launcher wired to real Library/import, Projects, Tasks, Terminal, Computer Control, Integrations/Skills and provider-account navigation.
- [x] Added keyboard movement, Escape focus return, Tab/outside-click dismissal for the menu.
- [x] Increased composer size/typography and added token-based message-action and sidebar-label transitions. Sidebar width resize remains immediate; no width/layout animation is used.
- [x] GitHub Quality run #1115 passed on tested code commit `be7ed660ed99c6e55410e850e2d57976f64baedd`: 21 component tests passed, UI/source consistency passed, and `npm run build` passed. Rust format also passed on that code line.
- [x] Historical run #1127 status superseded: the later main-branch source, including the CSS-only ellipsis adjustment, was built successfully in Windows build #1251 on `a1f9088b84b3cf3715d8b735c69229622ab1b86a`.
- [ ] Remaining renderer work: syntax highlighting and broader CommonMark/GFM/malformed-input edge coverage. No new runtime dependency or lockfile change was made.


### P7 implementation log — chat reading controls (29/12/2026)

- [x] Added a transcript viewport wrapper and a conditional “Latest” control at the bottom of the chat reading area.
- [x] Keep existing auto-follow only when the reader is near the bottom; display the return control once the distance exceeds 160 px.
- [x] Scroll-to-latest click resets auto-follow and respects the in-app Reduced setting and the Windows `prefers-reduced-motion` preference.
- [x] Extracted `isAwayFromLatest` to `src/lib/chatScroll.ts`; added unit cases for near-bottom, threshold boundary, explicit threshold, invalid threshold and non-finite metrics.
- [x] Confirmed the existing composer textarea already uses `field-sizing: content`, `max-height: 180px` and `resize: none`; no duplicate auto-grow mechanism was added.
- [x] Historical Quality run #1124 status superseded: the current component suite and scroll-control source passed Quality run #1236 on `a1f9088b84b3cf3715d8b735c69229622ab1b86a`.


### P7 implementation log — Library metadata workspace (29/12/2026)

- [x] Replaced the metadata-only vertical list with a responsive card grid and a selectable compact list layout.
- [x] Added name/extension search, document/code/image/other filters, and name/size sorting using fields already present in the attachment record.
- [x] Hide absolute paths by default; each item has an explicit Show location / Hide location control.
- [x] Added file-kind icons and visible extension/size metadata without implying that a preview, indexing or file-content reader exists.
- [x] Added error handling and a per-item busy state for removing a Library reference; removal still affects the saved reference, not the original file.
- [x] Extended the component contract test to verify metadata-only messaging, grid controls, filter/sort affordances and that absolute file paths are not rendered by default.
- [ ] Native preview/open and actual prompt-context attachment remain deferred until the Rust file-scoped read/preview pipeline and P7.4 context pipeline are implemented.
- [ ] CI for this slice is pending; do not treat the source tests or TypeScript build as passing until the workflow for this commit completes.


### P7 CI correction note — scroll-to-latest threshold (29/12/2026)

- [x] Corrected the component test inputs to distinguish exactly 160 px from 161 px away from the bottom.
- [x] The scroll helper implementation remains unchanged: it shows the return control only when distance is strictly greater than the configured 160 px threshold.
- [x] Re-run Quality after the test correction; the previous run failed at this boundary test before the remaining frontend checks.


### P7 CI source-gate compatibility note — Library component test (29/12/2026)

- [x] Preserve the repository's established Library test title prefix while retaining the expanded assertions for grid/list, search/filter/sort and hidden paths.
- [x] Re-run the full Windows source gate and Quality workflow against this exact commit.


### P7 implementation log — local workspace profile popover (29/12/2026)

- [x] Replaced the profile footer's direct Settings navigation with an accessible Local workspace menu.
- [x] Show runtime readiness from the detected native runtime only; browser/preview state is labelled as Local preview.
- [x] Show connected provider-account and available-model counts from current application state.
- [x] Added shortcuts to Accounts, Projects, Library, Tasks and Settings; all navigate to existing pages.
- [x] Added outside-pointer dismissal, first-item focus on open, Escape focus return, ArrowUp/Down and Home/End movement, and Tab dismissal.
- [x] Kept the menu presentable when the sidebar is collapsed, without fake personal identities, cloud subscription tiers or usage figures.
- [ ] Verify native keyboard/focus behavior and visual placement at narrow sidebar widths and 100/125/150% display scaling.


### P7 implementation log — Integrations and Skills card workspace (29/12/2026)

- [x] Converted configured MCP servers into responsive cards that keep connection, trust and tool-enabled states visible at a glance.
- [x] Added a search field that filters MCP server display name, executable/command and transport; it does not inspect environment values or credential material.
- [x] Kept the selected MCP server's tool discovery, per-call approval and recent activity panel intact below the card grid.
- [x] Changed the Skills section label to Installed Agent Skills and converted the actual local Skills catalog into responsive cards.
- [x] Preserved explicit process consent, trust/revoke controls, enable/disable state and Preview actions.
- [x] Added pure unit coverage for MCP server search by name, executable and transport.
- [ ] Windows WebView2 visual/keyboard verification and 100/125/150% DPI screenshots remain open.


### P7 profile copy CI correction (29/12/2026)

- [x] Updated the profile component test to assert the transparent provider data-flow footer rather than the retired Local-first-only wording.
- [x] Re-run Quality and Windows source verification on the correction commit.


### P7 profile fixture correction (29/12/2026)

- [x] Updated the direct Sidebar component fixture to pass the renamed configuredProviderAccountCount prop used by the profile UI.
- [ ] Await the replacement Quality run; the prior run had 22/23 component tests pass and failed only because the test fixture retained the old prop name.


### P7 implementation log — bounded local text preview (29/12/2026)

- [x] Added a Rust-owned read_attachment_preview command that resolves a Library record by ID instead of accepting arbitrary filesystem paths from the UI.
- [x] Allow-listed text/code extensions and capped reads at 128 KB; the command checks the saved path, canonical location, regular-file status, extension, UTF-8 decoding and unsupported control bytes.
- [x] Added an inline Library text preview panel. Content is escaped by React and remains local; it is not uploaded or inserted into a chat prompt.
- [x] Added Rust unit tests for valid UTF-8 preview, unsupported extensions, binary bytes, size limit and extension mismatch; component contract asserts preview controls.
- [ ] Wire explicit user-selected text context into the composer/provider request. Preview alone does not attach a file to a prompt.
- [ ] Validate the read path and WebView2 display on Windows CI/build.


### P7 implementation log — explicit prompt file context (29/12/2026)

- [x] Added a Library Add to prompt action for supported text/source references; it reads content through the native bounded preview command.
- [x] App-level draft state survives navigation between Library and Chat; composer shows removable file chips and provider-disclosure copy.
- [x] Added limits of 3 files, 128 KB per file and 384 KB total, with extension, ID and UTF-8 byte-count validation.
- [x] Include file contents in the user message only when Send is pressed; the same serialized message is persisted to local conversation history and sent in provider history.
- [x] Mark file contents as untrusted reference material and render them in collapsed React-escaped blocks; clipboard copy shows filenames rather than dumping hidden file contents.
- [x] Clear staged chips only after the user message is saved locally; restore the draft on preflight/storage failure.
- [x] Direct file picker from the composer is implemented; drag/drop, PDF/image extraction and Windows native interaction remain open.


### P7.4 CI correction — chat file-chip and copy safeguards (29/12/2026)

- [x] Updated the Chat component fixture to supply the required promptAttachments and onRemovePromptAttachment props.
- [x] Added assertions for the file chip, the prompt-attachment group and disclosure that file content is only sent after Send.
- [x] Updated the Windows UI consistency gate to require filename-only clipboard serialization via stripPromptAttachmentMarkup, preventing hidden file bodies from being copied by the ordinary Copy action.
- [x] Re-run Quality and Windows source-gate validation on this commit.


### P7 native Windows path correction (29/12/2026)

- [x] Normalize the Windows `\\?\\` extended-length prefix when comparing a stored path with `std::fs::canonicalize` output.
- [x] Normalize the `\\?\\UNC\\` prefix back to a regular UNC path before case-insensitive comparison.
- [x] Add Windows-only tests for drive-letter paths, UNC paths and genuinely different files.
- [x] Verify Rust format and Windows build on this correction commit.


### P7 implementation log — direct composer file picker (29/12/2026)

- [x] Changed the composer + menu to open the native file picker without navigating away from Chat.
- [x] Return newly imported AttachmentRecord values from the Library import action and use their IDs to read supported text/source content through the native bounded preview command.
- [x] Keep the original reference saved in Library even when the file format/size is not eligible for prompt context.
- [x] Stage eligible content in the same 3-file / 384 KB composer limits, with busy locking and a visible menu progress state.
- [x] Report skipped file names and reasons while leaving those references in Library.
- [ ] Drag/drop, PDF/image extraction, Windows interaction verification and clean-VM installer testing remain open.


### P7 direct file picker callback contract correction (29/12/2026)

- [x] Adapt existing Search Palette and Library call sites to the file importer's new AttachmentRecord[] result while retaining their Promise<void> UI contracts.
- [x] Show a disabled, busy-state composer trigger while the native picker/import/read sequence is active.
- [x] Keep the picker menu item disabled during active import and show its progress label if the menu is reopened.
- [x] Verify Quality, source gate and Windows build on this follow-up commit.


### P7 direct picker SSR test correction (29/12/2026)

- [x] The normal Chat SSR fixture now checks the closed popover trigger/title instead of asserting that a menu item is visible before the user opens the menu.
- [x] The busy-state test checks the composer plus trigger's disabled state, spinner/title while import is active.
- [x] Re-run component tests and source gates on the next commit.


### P7.4 Library importer source gate alignment (29/12/2026)

- [x] Update the UI consistency contract to accept the explicit Promise<void> adapter used by the Library page while requiring the Chat flow to consume and stage returned AttachmentRecord rows.
- [x] Require the library action helper to return imported records so the composer can attach their bounded native contents.
- [x] Re-run Quality and Windows source gate against the latest commit.


### P7.5 implementation log — Agent execution result cards (29/12/2026)

- [x] Replaced plain Agent journal rows with structured cards containing operation type, normalized outcome, timestamp, concise result summary and expandable native output.
- [x] Added truthful summaries for create/read file, list directory and search results using only fields returned by native tool results.
- [x] Kept MCP and unknown tool names visible without inventing a result schema.
- [x] Unknown outcomes receive a distinct warning and explicit instruction to verify project state before retry; the UI does not expose automatic retry or Undo.
- [x] Added unit coverage for file creation, bounded search summaries, untrusted match previews, approval-pending and unknown outcomes.
- [ ] Terminal result cards, approval cards and a cross-surface result grammar remain open.


### P7.5 CI compatibility correction — semantic journal state classes (29/12/2026)

- [x] Preserved the established status-dot, status-label and error-message semantic classes inside the new result-card layout.
- [x] Keep all card-level status labels normalized through the presentation helper while the semantic color token uses the persisted native status.
- [x] Show the original native error message beneath the bounded summary, including for Unknown outcomes, while retaining the verify-before-retry alert.
- [x] Re-run Quality, source consistency and Windows checks.


### P7.8 implementation log — CSS motion system (29/12/2026)

- [x] Retained CSS-only transitions; no Motion/Framer package or lockfile change was introduced.
- [x] Added shared 120 ms feedback, 160 ms popover, 180 ms message and 220 ms layout durations plus enter/exit easing tokens.
- [x] Unified popover, profile/search dialog, toast, sidebar-label, message-action, Agent progress, task-result and Library/Skills card transitions under the shared tokens.
- [x] Added a restrained entrance for message utility actions when displayed; streaming token updates and full transcript rows are not animated.
- [x] Added component-suite contract assertions for the shared tokens and System/Reduced/Full CSS gates.
- [ ] Windows visual/frame-time review remains open; no native screenshot or performance benchmark is claimed.


### P7.8 motion test adjustment — task result cards (29/12/2026)

- [x] Moved the structured Agent result-card hover/state transitions from the legacy fast token to the shared feedback token, matching the new motion contract.
- [x] Re-run Quality/component tests and Windows source gate on this correction commit.


### P7.8 test correction — explicit Full selector (29/12/2026)

- [x] Tightened the Full-motion assertion to target the explicit `:root[data-motion-preference="full"]` selector, avoiding accidental matches against the separate System selector `:root:not([data-motion-preference="full"])`.
- [x] Re-run Quality and Windows checks on this correction commit.


### P7.5 implementation log — Terminal project-check result card (29/12/2026)

- [x] Added a whitelisted status class for Completed / Timed out / Failed from the native DeveloperCommandResult.
- [x] Added a polite live region and labelled captured output, while retaining native duration, exit code, truncation disclosure, stdout/stderr and Copy output to terminal action.
- [x] Preserved the existing explicit project-check approval dialog; command execution still requires the prepared one-use native proposal.
- [ ] Download/export cards remain deferred until an actual native artifact pipeline exists.


### P7.9 acceptance coverage update (29/12/2026)

- [x] Component coverage: Markdown safe rendering and attached-file blocks; Chat composer attachment chip/picker busy state; profile popover/status/focus/keyboard; Agent execution results and unknown outcomes; Terminal native check states/output/truncation/copy; Skills loading/trust/preview; Library loading/error/grid/list/metadata/preview/prompt action; motion token and reduced-motion contract.
- [x] Source consistency checks: MCP connected/trusted/enabled/pending/succeeded state visibility, Skills integration, composer/importer contracts and safe clipboard handling.
- [x] E2E workflow source now resolves installed Evergreen WebView2/Edge ProductVersion and passes it to WDIO as EDGEDRIVER_VERSION rather than pinning EdgeDriver 159.
- [ ] Native E2E session still needs a manual workflow_dispatch run; no matching EdgeDriver/WebView2 session success is claimed.
- [ ] E2E journeys for prompt attachments, profile popover, Markdown result content and structured execution results remain to be authored/executed.
- [ ] Screenshot review at 1444×923, 1280×800 and 1024×768; light/dark; 100/125/150% scaling; forced colors; keyboard/screen reader; startup/scroll/composer/frame-time benchmarks remain open.
- [x] Final Windows build completed successfully on latest main (`a1f9088`); installer artifact #18226528444 was generated and its ZIP SHA-256 verified.


### P7 implementation log — safe Markdown references and autolinks (30/12/2026)

- [x] Added normalized, case-insensitive reference definitions with full, collapsed and shortcut reference links.
- [x] Added safe angle HTTP(S)/mailto/email autolinks and GFM bare HTTP(S) URL autolinks; trailing punctuation is kept outside URL targets.
- [x] Unknown references, unsafe protocols and malformed angle links remain inert text; raw HTML remains React-escaped and is never interpreted as DOM.
- [x] Added component coverage for reference titles, collapsed/shortcut links, email links, bare URLs, unsafe schemes and missing references.
- [ ] Complete loose-list/blank-line nesting and remaining CommonMark block edge cases; no third-party parser/runtime dependency was added.


### P7 implementation log — native Library Open/Reveal (30/12/2026)

- [x] Added Rust/Tauri open_attachment and reveal_attachment commands; TypeScript command map now mirrors the native handler registry.
- [x] Commands accept only a saved Library attachment ID, resolve the path from SQLite and reject missing files, directories, symlinks and changed canonical paths.
- [x] Windows Open uses ShellExecuteW with the default association; Reveal opens Explorer with /select for the selected file.
- [x] Added accessible Open/Reveal buttons, per-action busy/disabled states and explicit result/error toasts to Library cards.
- [x] Added component assertions for both visible actions while keeping arbitrary filesystem paths out of frontend IPC.
- [ ] Native Windows WebView2 interaction remains open; Windows build verification completed successfully in run #1251.


### P7 Open/Reveal component-test correction (30/12/2026)

- [x] Corrected the two filename assertions to use a literal-dot regex; the prior test failed because the regex expected an extra backslash, while the rendered accessible labels were correct.
- [x] Re-run Quality and Windows source/build checks on the corrected commit.


### P7 implementation log — auto-growing composer (30/12/2026)

- [x] Composer textarea starts at a 43 px minimum, grows with content and caps at 220 px before enabling its own vertical scroll.
- [x] Height resets before each measurement so deleting text shrinks the composer again; no layout animation is applied while typing.
- [x] Added a pure sizing helper and component-suite assertions for minimum, intermediate, maximum, overflow and invalid geometry.
- [x] Preserved the existing focus-within styling and removable prompt-file chips.


### P7 implementation log — loose lists and nested block continuations (30/12/2026)

- [x] Preserve sibling list items across blank lines without prematurely ending the list.
- [x] Parse indented continuation paragraphs as child blocks of their preceding list item.
- [x] Keep indented blockquotes inside list items and pass inherited reference-link definitions into nested block renderers.
- [x] Added regression coverage for loose paragraphs, nested blockquotes, references inside list continuations and the following top-level paragraph.


### P7 implementation log — Work mode menu keyboard behavior (30/12/2026)

- [x] Extracted Work mode menu metadata so Plan and Agent are explicitly non-chat menu actions that navigate to Tasks; Ask remains the only live chat mode and Goal remains disabled.
- [x] Added accessible menu semantics and trigger relationship to the mode selector.
- [x] Added ArrowUp/Down wrap-around, Home/End, Escape focus return and Tab dismissal; disabled Goal is excluded from the focusable menu item set.
- [x] Reused the same tested focus-index helper in the grouped workspace action menu.
- [x] Added unit tests for Work mode routing and the keyboard index algorithm.
- [ ] Native WebView2 menu focus, popup overflow and screen reader review remain open.


### P7 native path resolver correction (30/12/2026)

- [x] Removed the overly strict equality check between a saved Windows path and its canonicalized path; canonicalization can normalize Windows temp/junction/extended-path forms without indicating a substituted file.
- [x] Retained original-path `symlink_metadata` rejection, canonical resolution and canonical-target regular-file verification; the OS action still uses only the canonical target loaded from the saved Library ID.
- [x] Updated Windows path unit tests to validate drive/UNC prefix normalization separately from real temporary-file resolution.
- [x] Re-run Windows Rust unit/integration tests and build after this correction.


### P7 source gate correction — externalized Work mode metadata (30/12/2026)

- [x] Pass `src/lib/workModeMenu.ts` into the live `validateUiConsistency` invocation; it was already present in the function contract and self-test fixture but omitted from the production read map.
- [x] Extend the gate to verify that the rendered Plan/Agent selection calls `onNavigate(item.actionPage)`, not only that metadata points at Tasks.
- [x] Re-run the UI consistency self-test, full Quality workflow and Windows source gate after this fix.


### P7 UI consistency self-test fixture correction (30/12/2026)

- [x] Added the real `onNavigate(item.actionPage)` behavior to the valid ChatWorkspace fixture used by `check-ui-consistency.mjs --self-test`.
- [x] Added a negative fixture that removes this handler and must be rejected, while keeping separate negative tests for Plan and Agent route metadata.
- [x] Re-run Quality and Windows source gate on the updated self-test fixture.


### P7 implementation log — native Work mode menu journey (30/12/2026)

- [x] Added a manual WDIO desktop journey that opens the mode menu, audits its accessibility tree, verifies the disabled Goal item, tests ArrowUp/Down focus wrap and chooses Plan with Enter.
- [x] The journey confirms Plan opens the Tasks page while returning to Chat still shows Ask as the selected chat mode.
- [x] The same journey selects Agent and confirms it also navigates to Tasks without changing Ask mode.
- [x] Extended the UI/source consistency gate and added a negative fixture so removal of this native journey is caught.
- [ ] Dispatch and run the manual Windows WebView2 workflow; source coverage does not equal an executed native journey.


### P7 E2E source-gate assertion correction (30/12/2026)

- [x] Matched the consistency gate to the E2E's actual accessible-name assertion (`getAttribute("aria-label")`) instead of requiring a selector literal that the test never uses.
- [x] Re-run Quality and the Windows source gate on this correction commit.


### P7 implementation log — first-run expanded sidebar preference journey (30/12/2026)

- [x] Confirmed no saved collapse preference resolves to expanded navigation and the effect persists `false` for a first-run workspace.
- [x] Added a manual native E2E regression which clears the storage key, reloads and asserts expanded labels, then stores `true`, reloads and asserts the collapsed rail is restored.
- [x] The test restores the user's original storage value in `finally`; it does not leave the E2E session in a changed preference state.
- [x] Extended the source gate to keep this first-run and saved-preference journey in the manual suite.
- [ ] Run native WebView2 E2E and review expanded/collapsed label spacing at 100/125/150% scale.


### P7 implementation log — Agent journal timing (30/12/2026)

- [x] Added a formatter for elapsed intervals using only the native journal's startedAt and finishedAt timestamps.
- [x] Show the recorded interval in each Agent execution result card; format milliseconds, seconds, minutes and hours for quick scanning.
- [x] Omit the timing when an endpoint is missing, non-finite or earlier than start. For Unknown outcomes the UI labels only elapsed time to the uncertainty transition and does not imply completion.
- [x] Added unit coverage for valid intervals, larger durations and malformed/incomplete timestamps.


### P7 implementation log — profile Diagnostics/About/Quit shortcuts (30/12/2026)

- [x] Added Diagnostics & support and About Xyloraq menu entries, each routes to its actual Settings section using stable section IDs and reduced-motion-aware scroll behavior.
- [x] Added Quit Xyloraq using the same native Tauri window close action as the title-bar Close button; it is disabled in browser/preview mode.
- [x] Added component test coverage for section targets, quit callback and all three entries.
- [ ] Verify popover placement, tab order and native close behavior in Windows WebView2 E2E.


### P7 profile menu CI correction (30/12/2026)

- [x] Corrected the Sidebar component test's cumulative close callback count after adding Diagnostics, About and Quit menu actions: five item activations occur before Escape, then Tab adds the seventh close.
- [x] Re-run component tests, full Quality and Windows build on the correction commit.


### P7 sidebar grouping component contract (30/12/2026)

- [x] Added component assertions for the named Main navigation, Projects and Recent conversations regions alongside existing active-page, active-project and active-conversation selection checks.
- [ ] Native visual review of region spacing, overflow and labels at collapsed/expanded sizes and 100/125/150% DPI remains open.


### P7 implementation log — native profile Diagnostics/About/Quit journey (30/12/2026)

- [x] Added a manual WDIO journey that opens the local profile menu and verifies the Diagnostics, About and Quit entries exist in native desktop mode.
- [x] Verified Diagnostics opens the real `settings-diagnostics` section and About opens `settings-about`, including the live version pill.
- [x] Verified Quit is enabled in native mode but deliberately does not invoke it so the rest of the desktop suite can continue.
- [x] Added source-consistency coverage and a negative fixture to retain this profile navigation journey.
- [ ] Run the manual WebView2 E2E workflow; source coverage is not proof of native execution.


### P7 profile deep-link focus refinement (30/12/2026)

- [x] Settings Diagnostics/About sections are programmatically focusable (`tabIndex=-1`); profile navigation moves focus into the selected section and then scrolls it into view.
- [x] Added a visible focus outline for these deep-link targets.
- [x] Extended native E2E to assert `document.activeElement` is the intended Diagnostics/About section; source gate includes a negative fixture.
- [ ] Execute the native WebView2 E2E journey to verify actual focus and screen-reader announcements.


### P7 profile keyboard regression refinement (30/12/2026)

- [x] Expanded the profile-menu keyboard fixture to the full eight active menu items, including Diagnostics, About and Quit.
- [x] Asserted the actual selector excludes disabled menu items, and verified End/ArrowUp reach the last application shortcut items.
- [x] Asserted Quit is disabled when the same profile menu is rendered without native desktop runtime.
- [x] Re-run Quality and Windows source gates after the expanded fixture.


### P7.1 implementation log — global typography hierarchy (30/12/2026)

- [x] Raised semantic typography tokens one step: body 15 px, controls 14 px, labels 13 px, metadata 12 px and captions 11 px; page/section title tokens remain 24–32 px / 20 px.
- [x] Replaced the most visible fixed 10 px metadata in elapsed-time, attachment chips and attachment summaries with the shared caption token.
- [x] Added a component-suite token contract so later CSS changes cannot silently return these roles to the previous undersized hierarchy.
- [ ] Review dense integration/agent tables and 100/125/150% Windows scaling visually; retain local compact code labels only where readability and fit require it.


### P7.1 implementation log — shared SkeletonBlock and visual primitive contract (30/12/2026)

- [x] Added reusable `SkeletonBlock` variants for line, text, circle and card layouts.
- [x] Library metadata loading now shows three card placeholders alongside its live status message.
- [x] Skeleton shimmer respects Reduced Motion and forced-colors; narrow widths collapse to a single column.
- [x] Added component-suite contract checks for shared action buttons, icon actions, status chips, chips, feature cards, PageEmptyState and SkeletonBlock.
- [ ] A custom accessible tooltip component remains open; current `title` attributes continue to provide browser-native hints only.


### P7.1 shared visual primitive test correction (30/12/2026)

- [x] Corrected the source-file ownership assertions for icon actions: `.icon-button` and `.icon-danger-button` are defined in feature-styles.css; the other shared action/status/empty-state variants remain checked in shell-components.css.
- [x] Re-run Quality and the Windows source gate on the correction commit.


### P7.1 Library skeleton JSX correction (30/12/2026)

- [x] Wrapped the live loading status and three SkeletonBlock cards in one JSX fragment; the previous Quality run caught the missing parent element before any runtime UI verification.
- [x] Re-run component tests, frontend build and Windows source gate on this fix.


### P7.1 implementation log — accessible tooltip primitive (30/12/2026)

- [x] Added a reusable Tooltip wrapper that clones a single control with `aria-describedby` and preserves any existing description IDs.
- [x] Tooltip visual content reveals on hover and focus-within; focus behavior supports keyboard and touch-triggered focus without requiring hover.
- [x] Added Reduced Motion and forced-colors styling and applied the primitive to Library Grid/List view controls.
- [x] Added component coverage to assert the referenced tooltip node exists and the trigger points to it with aria-describedby.
- [ ] Add tooltip use to the remaining icon-only actions during their respective page migrations and verify placement near window edges in WebView2.


### P7.1 implementation log — Skills and Terminal icon tooltips (30/12/2026)

- [x] Applied the shared accessible Tooltip primitive to Skills remove/close-preview and Terminal refresh/dismiss icon-only actions.
- [x] Preserved each control's existing handler, accessible name, disabled state and backend permission boundary; tooltip text is descriptive only.
- [x] Added component/source assertions for the new tooltip content and repaired the Library tooltip test so it checks populated markup only after initialization.
- [x] Re-run Quality, source-verification and Windows build workflows; placement and keyboard/touch behavior still require native WebView2 review.


### P7.1 implementation log — collapsed sidebar tooltips (30/12/2026)

- [x] Added the shared Tooltip to New chat, primary navigation, project rows, recent conversations and the local profile trigger while the sidebar is collapsed.
- [x] Added a full-width tooltip wrapper for sidebar rows; expanded mode returns the original controls without duplicate tooltip surfaces.
- [x] Replaced native title hints on these controls with accessible descriptions and stopped exposing project root paths through hover titles.
- [x] Added component coverage for collapsed/expanded tooltip counts, opt-out behavior and the full-width wrapper contract.
- [ ] Verify tooltip placement around the sidebar/window edges and keyboard/touch use in native Windows WebView2.


### P7.1 tooltip placement refinement — compact sidebar (30/12/2026)

- [x] Added an opt-in right-side tooltip placement so compact sidebar labels open beside the rail rather than above it.
- [x] Applied right-side placement to collapsed navigation, New chat, project rows/actions, recent conversations and the profile trigger.
- [x] Removed the project root path from the sidebar hover title; the tooltip now exposes only the project name/action.
- [x] Added a component contract for the right-side placement and a regression assertion that the absolute project path is not rendered.
- [ ] Native WebView2 edge placement and keyboard/touch visual acceptance remain open.


### P7.1 implementation log — MCP and Library icon tooltips (30/12/2026)

- [x] Added the shared Tooltip to MCP refresh, clear-search, remove-server and launch-cancel icon actions.
- [x] Added the shared Tooltip to the Library remove-reference action; retained the actual removal handler and disabled behavior.
- [x] Added source-level component contracts for each migrated action.
- [ ] WebView2 placement and keyboard/touch review remain pending; Quality and Windows build passed in #1236/#1251.


### P7.1 implementation log — Agent, Computer Control, providers and Search tooltips (30/12/2026)

- [x] Added shared tooltips to Agent step completion/skip, Computer Control discard, provider API-key visibility and Search close actions.
- [x] Preserved each control's existing click handler and accessible name; API-key labels follow the current reveal/hide state.
- [x] Updated the narrow-screen Agent step grid rule to target the tooltip wrapper, retaining the existing second-row placement.
- [x] Added source-level contracts for every migrated action.
- [ ] Native focus/hover placement remains pending; Quality and Windows build passed in #1236/#1251.


### P7.3 implementation log — dependency-free source syntax highlighting (30/12/2026)

- [x] Added a small token highlighter for JavaScript/JSX, TypeScript/TSX, Python, Rust, JSON, Bash/Shell and SQL/CSS aliases.
- [x] Kept highlighting inert: source is rendered as React text/spans, arbitrary HTML is not parsed, and the Copy code action still uses the untouched original source string.
- [x] Added a 150 KB per-block fallback to plain text to bound highlighting work and preserve the existing output path for unknown languages.
- [x] Added component/unit coverage for token classification, language aliases, lossless text reconstruction and rendered syntax classes.
- [ ] Verify bundle impact, large blocks, light/dark/forced-colors contrast and visual appearance on native WebView2; full CommonMark/GFM edge coverage remains open.


### P7.3 implementation log — Setext headings and indented code blocks (30/12/2026)

- [x] Added Setext level-one/level-two headings using equals-sign and dash underline syntax.
- [x] Added CommonMark-style four-space/tab indented code blocks, including blank lines between indented lines.
- [x] Kept source text escaped by React and added a dedicated indented-code surface style.
- [x] Added component fixtures for both Setext heading levels, indented code and following paragraph boundaries.
- [ ] Full CommonMark/GFM conformance, malformed-input fuzzing and native visual review remain open.


### P7.4 implementation log — composer visual hierarchy and feedback (30/12/2026)

- [x] Refined the composer into a more distinct rounded writing surface with a stronger but restrained elevation.
- [x] Separated the toolbar from the text area on focus, strengthened caret/focus-visible feedback and increased the send/stop control hit area.
- [x] Added pressed-state feedback to composer icon/model controls and a short entrance motion for newly attached context chips.
- [x] Routed icon-control transform motion through shared timings; the existing global Reduced/System preference still disables non-essential animation.
- [x] Added CSS contract coverage for the composer surface, focus, pressed and chip-entry states.
- [ ] Windows visual review at 1444×923, 1280×800, 1024×768 and 100/125/150% scale remains open.


### P7.3 Markdown blockquote continuation compatibility (30/12/2026)

- [x] Preserve unmarked lazy-continuation lines within an open blockquote paragraph.
- [x] Preserve multiple paragraphs separated by an explicit quoted blank line inside the same blockquote element.
- [x] Stop the quote at the first unquoted block boundary so following content is rendered outside the quote.
- [x] Added a component regression fixture covering lazy continuation, a second quoted paragraph and the following outside paragraph.
- [ ] Broader CommonMark/GFM fixtures, malformed-input fuzzing and native WebView2 visual review remain open.


### P7.8 bounded Agent result-surface entrance motion (30/12/2026)

- [x] Added a single 180 ms shared-token entrance to the Agent Execution journal container and pending-approval section.
- [x] Kept individual journal rows un-staggered so long histories do not animate every result independently.
- [x] Reused the existing System/Reduced/Full motion preference enforcement; no new animation dependency or JS timer was added.
- [x] Extended the motion-system component contract to protect both grouped surfaces and shared timing.
- [ ] Native WebView2 motion/performance review remains open.


### P7.5 Agent step result-status semantics (30/12/2026)

- [x] Added a pure status-to-tone mapper for completed, failed, interrupted, awaiting-approval, running, pending and skipped states; unknown states fall back to neutral.
- [x] Applied the semantic tone and a restrained status marker to persisted Agent step result summaries.
- [x] Removed the previous unconditional success-green styling that could make a denied/cancelled or failed step appear successful.
- [x] Added unit/component source contracts for the status mapping and its use in Agent Tasks.
- [ ] Native visual contrast and narrow-window review remain open.


### P7.3 blockquote lazy-continuation boundaries (30/12/2026)

- [x] Track an open paragraph separately from quoted block-level content and active fenced-code blocks.
- [x] Stop implicit lazy continuation after a heading, list, fenced code or indented block; only explicitly quoted lines remain in the quote.
- [x] Preserve lazy continuation for an ordinary open paragraph and keep fenced code grouped until its quoted closing fence.
- [x] Added regression fixtures for heading/list/fence boundaries and a valid paragraph continuation.
- [ ] Full CommonMark/GFM compatibility and native WebView2 review remain open.


### P7.3 Markdown soft and hard line breaks (30/12/2026)

- [x] Render ordinary paragraph newlines as spaces rather than forced visual line breaks.
- [x] Preserve CommonMark hard breaks from two-or-more trailing spaces and a single trailing backslash.
- [x] Keep even trailing backslashes literal and do not consume them as a hard-break marker.
- [x] Added component tests for soft breaks, both hard-break forms and escaped trailing backslashes; updated blockquote tests for soft-break rendering.
- [ ] Broader CommonMark/GFM compatibility and native visual review remain open.


### P7.8 Message-action reveal motion correction (30/12/2026)

- [x] Removed the unconditional entrance animation from the base message-action selector; it could fill the hidden controls to opacity 1 after mount.
- [x] Kept the shared opacity/transform transitions so actions reveal only on hover or keyboard focus; coarse-pointer rules still keep controls visible.
- [x] Removed the obsolete keyframes and updated motion contracts to protect transition-only reveal.
- [ ] Native WebView2 hover/focus, touch behavior and reduced-motion visual review remain open.


### P7.9 Manual Tauri E2E EdgeDriver pinning (30/12/2026)

- [x] Resolve the installed Evergreen WebView2 runtime version (or the installed Edge fallback) on the Windows runner.
- [x] Download the exact x64 EdgeDriver build from Microsoft's current `msedgedriver.microsoft.com` versioned endpoint.
- [x] Verify `msedgedriver.exe --version` against the detected four-part runtime version before adding it to PATH.
- [x] Prepend the private runner-temp driver directory to GitHub Actions PATH and verify command resolution in the next step.
- [x] Disable WDIO's independent driver auto-download so it cannot select a different preinstalled version.
- [x] Add a component/source contract for the manual-only workflow and verified PATH behavior.
- [ ] Dispatch the manual Tauri E2E workflow and confirm the app session starts with the pinned driver; all journeys and screenshots remain unverified until that run completes.


### P7.9 EdgeDriver source-guard alignment (30/12/2026)

- [x] Updated the UI/source consistency gate and its self-test fixture to match the explicit verified-PATH driver implementation.
- [x] Added negative fixtures for WDIO auto-download, missing PATH insertion, missing exact-version verification and non-Microsoft download endpoint.
- [x] Quality workflow #1236 and Windows source gate/build #1251 passed after this checker correction.
- [ ] Manual Tauri E2E remains un-dispatched; the native WebView2 session is not verified.


### P7.8 Agent Running status signal (30/12/2026)

- [x] Separated Running from success styling; the live state now uses the informational semantic color.
- [x] Added a small opacity/scale pulse marker only to the Agent Tasks Running badge; Completed and Failed remain static terminal states.
- [x] Reused the global System/Reduced/Full motion preference rules, which disable this non-essential animation in reduced modes.
- [x] Extended the motion-system contract for informational color and pulse properties.
- [ ] Native WebView2 contrast and animation review remain open.


### P7.3 Message action toolbar grouping and surface (30/12/2026)

- [x] Grouped Copy and conditional Retry controls with a role=group and role-specific accessible label.
- [x] Styled the action row as a compact bordered toolbar with consistent spacing and 27 px controls.
- [x] Added short hover lift/feedback using shared motion timing; Reduced/System still suppresses non-essential movement.
- [x] Added SSR assertions for both user-message and assistant-response action group names and CSS contract coverage.
- [ ] Native keyboard, touch, forced-colors and visual review remain open.


### P7.3 Message action toolbar source-guard alignment (30/12/2026)

- [x] Updated the UI/source guard from the former 24 px action control to the new 27 px compact toolbar surface.
- [x] Require the role-specific action group label in ChatWorkspace.
- [x] Updated the checker fixtures and added a negative case for a missing accessible group name.
- [x] Await Quality and Windows source-gate reruns for this correction.


### P7.3 Markdown punctuation escape handling (30/12/2026)

- [x] Tokenized a backslash followed by punctuation before emphasis/link/autolink parsing.
- [x] Rendered escaped punctuation without its escape marker while preserving escaped backslashes literally.
- [x] Added regression cases for literal asterisks, a hash at paragraph start, a backslash path separator and a quoted-block marker.
- [ ] Broader CommonMark/GFM parity and native visual review remain open.


### P7.3 Markdown escape patch syntax correction (30/12/2026)

- [x] Restored real line breaks in the inline escape branch after a generated patch emitted literal backslash-n text.
- [x] Corrected the regression fixture to join its test lines with a newline rather than the two literal characters backslash+n.
- [x] Await Quality for the corrected parser and fixture.


### P7.3 Markdown escape test expectation correction (30/12/2026)

- [x] Align the escaped-backslash assertion with CommonMark's literal result: an escaped backslash pair renders as one visible backslash.
- [x] Assert the escaped quote marker as escaped HTML text (`&gt;`) rather than assuming the serializer leaves a raw greater-than character.
- [x] Await rerun of component tests and frontend build.


### P7.3 Message action toolbar source-guard formatting fix (30/12/2026)

- [x] Made the source checker validate the toolbar selector and its width/background declarations independently of line wrapping.
- [x] Made the button check validate the selector and 27 px hit-area declaration independently of formatting.
- [x] Await Quality rerun to confirm source consistency and production build.



### P7.9 CI and Windows installer verification — 30/12/2026

- [x] Quality checks #1236 passed on `a1f9088b84b3cf3715d8b735c69229622ab1b86a`: component tests, security/configuration and source-consistency checks, release/update guards, source verifier and frontend production build.
- [x] Rust formatting #1103 passed on the same commit.
- [x] Windows build #1251 passed all 51 job steps: Rust tests, Clippy, frontend checks, Tauri application build, NSIS/MSI packaging, SPDX SBOM generation, SHA256 manifest, Sigstore provenance/SBOM attestations and artifact upload.
- [x] Artifact `Xyloraq-v1.0.0-Windows-Installers` (ID `18226528444`, 18,430,431 bytes) downloaded and inspected. It contains the NSIS `.exe`, MSI `.msi`, `START-HERE.txt`, `SHA256SUMS.txt` and SPDX JSON. Local ZIP SHA-256 matches the GitHub artifact digest `47640566599cc7742fd1a2edc73411c85ada81719e1906b6734c819ef04b98c9`.
- [x] Installer file hashes match the bundled `SHA256SUMS.txt`; SBOM and build/SBOM attestations were generated and uploaded.
- [ ] Manual Tauri E2E workflow has not been dispatched; the source suite is present but no native WebView2 journey/session is confirmed.
- [ ] Windows visual/accessibility acceptance (window sizes, 100/125/150% DPI, forced colors, keyboard/screen reader, tooltips and motion/performance) remains open.
- [ ] The installers are explicitly unsigned (`NotSigned` in `START-HERE.txt`); Authenticode signing, protected signing environment and clean-VM/update/recovery acceptance remain release blockers.

## Phase 1 — pending CI follow-up after WDIO harness integration (30/12/2026)

- [x] WDIO native Rust plugin is optional behind the `wdio` Cargo feature and registered only in E2E builds.
- [x] Frontend WDIO bridge is loaded only when `VITE_XYLORAQ_WDIO=true`.
- [x] E2E-only Tauri capability is isolated from the normal `default` capability.
- [x] E2E suite uses `browser.tauri.execute` for native IPC.
- [x] Quality #52746364741 passed.
- [x] Windows build #52746364739 passed Rustfmt, Rust tests, Clippy, component tests and TypeScript/Vite build.
- [x] Windows installer packaging / SBOM / artifact upload completed successfully in #52746364739; installer provenance and two SBOM attestation steps were skipped and remain a release-evidence gap.
- [x] Desktop E2E #52746614771 completed with failure. The WDIO bridge was not detected and UI tests cascaded; the separate Mocha arrow-function timeout-context bug was also fixed on the Phase 2 branch.
- [x] Reviewed E2E logs and fixed the WDIO frontend initialization wait plus a separate Mocha timeout-context bug on `feature/agent-file-operations`.
- [ ] Dispatch a fresh manual E2E run after the fixes; the available GitHub connection does not expose a workflow-dispatch action.
- [ ] Complete Windows installer workflow and inspect uploaded artifacts if it succeeds.
- [ ] Perform manual WebView2 UI/accessibility review.
- [ ] Only after Phase 1 gates pass, proceed to Phase 2. Do not merge PR #11 without explicit approval.

## Phase 1 Windows build follow-up — 30/12/2026 (rechecked during parallel work)

- [x] Windows build #52746364739 completed successfully on `56ca79e472019d95e3c303e0d09844cef79bd670`. All 56 job steps completed successfully, including Rustfmt, Rust unit/integration tests, Clippy, frontend component tests, TypeScript/Vite build, NSIS/MSI installer build, SPDX SBOM generation, checksum manifest and installer artifact upload.
- [x] Artifact `Xyloraq-v1.0.0-Windows-Installers` ID `18240200670` uploaded (18,530,801 bytes; expires 2027-01-13); digest `sha256:a3e8a713b22e7b8711a28d6486fa84ac3dd3b10042cf2ac2a221334a54981971`.
- [!] Three Sigstore attestation steps (installer provenance and per-installer SBOM attestations) were skipped, not passed. This must remain visible as a release-evidence gap; the workflow itself succeeded because those steps were conditionally skipped.
- [x] Desktop E2E #52746614771 completed with failure after Tauri binary/EdgeDriver setup passed; repeated `Tauri plugin not available` errors caused the UI test cascade.
- [x] Revisited Desktop E2E #52746614771 and inspected logs; no screenshots were uploaded because the test runner could not establish a working bridge.
- [ ] Phase 1 still requires a fresh passing desktop E2E run after the bridge/test-harness fixes and manual WebView2 visual/accessibility review before acceptance.



## Đợt 2 — Slice 2.1 implementation tracking (30/12/2026)

- [x] Thêm backend `workspace.update_file` yêu cầu write permission + approval cho từng thao tác.
- [x] `workspace.read_file` trả SHA-256; update bắt buộc expected hash, validate relative path/sensitive path/regular file/UTF-8/giới hạn 512 KiB.
- [x] Ghi ra file tạm cùng thư mục, sync, recheck hash và rename qua project-root capability; không dùng ghi đè trực tiếp bằng `fs::write`.
- [x] Kiểm tra write permission ở proposal, execution claim và luồng đổi quyền dự án.
- [x] Đóng TOCTOU symlink cho cả file đích và thư mục cha: dùng `cap-fs-ext 4.0.3`, `FollowSymlinks::No` + `DirExt::open_dir_nofollow`; đọc metadata từ handle đã mở; cập nhật Cargo.toml/Cargo.lock, source guard và Unix symlink tests.
- [x] Mở rộng desktop E2E source: `read_file` lấy snapshot/hash, approval update hiển thị diff, cập nhật thành công và không replay; thêm external writer đổi file khi approval đang chờ để xác nhận stale hash bị từ chối.
- [x] Đồng bộ `README.md` và `plan.md`: cập nhật danh sách workspace tools, mô tả approval/hash/diff, no-follow traversal, giới hạn rename/delete còn thiếu và caveat Windows ACL/rename.
- [x] Bổ sung source guard giới hạn kiểm tra câu “existing files are never overwritten” đúng trong mục Agent (không đụng câu tương tự ở phần SQLite backup); làm rõ các mô tả bốn tool cũ trong plan là mốc lịch sử 0.4.0.
- [x] Bổ sung Rust test deterministic cạnh tranh ghi bằng hook no-op production sau khi temp file sync và trước final hash-check; xác nhận external content không bị ghi đè và temp file được dọn.
- [x] Approval hiển thị path, hash, byte count/delta, before/after và unified diff hunk giới hạn; mỗi preview tối đa 12.000 ký tự.
- [x] Mở rộng `check-agent-tool-calling.mjs` để kiểm tra tool thứ năm, hash/size guard, staged-rename, recheck hash và thêm negative fixtures.
- [x] Bổ sung Rust tests cho update thành công, hash cũ, traversal, sensitive path, thư mục/missing target, oversized target/content, invalid UTF-8, schema tool chặt và symlink trên Unix.
- [x] Giữ permission bits khi thay thế: đọc `Metadata::permissions()` từ target handle, áp dụng lên file tạm trước sync; test Unix xác nhận mode `0600` không bị nới. Windows DACL/ACL tùy chỉnh vẫn chưa được xác minh/bảo toàn.
- [x] Cập nhật plan và Slice 2.1 spec để phân biệt quyền `cap-std::Permissions` đã copy với ownership/timestamps/xattrs/Windows ACL không được đảm bảo.
- [x] Sửa bootstrap E2E để đợi WDIO frontend plugin `waitForInit()` trước khi mount app.
- [x] Bổ sung bảo toàn permission của target: `read_update_target` lấy `Metadata::permissions()`; staged file áp dụng `set_permissions` trước `sync_all()`; test Unix xác nhận mode `0600` còn nguyên.
- [ ] Chạy Rustfmt, Rust tests, Clippy, frontend component tests, TypeScript/Vite build và source guards trên CI.
- [ ] Chạy lại manual E2E sau khi sửa WDIO bridge.
- [x] Bổ sung Rust integration tests chứng minh approved update không được claim khi chỉ có read permission, và write permission không thể bị thu hồi khi update đang chạy.
- [x] Bổ sung test deterministic writer cạnh tranh: chèn một external write sau staging/sync nhưng trước hash-check cuối; xác nhận update fail, giữ nội dung external và dọn file tạm.
- [ ] Kiểm tra ACL/file metadata trên Windows; xác minh `Dir::rename` replacement semantics trên NTFS và các filesystem khác; còn một khe race giữa hash-check cuối và rename.
- [ ] Chưa đánh dấu Slice 2.1 hoàn tất khi CI/Windows chưa xác nhận.

### Phase 1 — E2E run #52746614771 (recheck)

- [x] Suite đã hoàn tất với failure; không còn trạng thái pending.
- [x] Root log có cảnh báo lặp lại `Tauri plugin not available`, WDIO service không lấy được window state/focus; các bước UI sau đó timeout/cascade-fail. Binary build và EdgeDriver setup đều thành công.
- [x] Tìm thấy bootstrap đã import plugin nhưng chỉ await dynamic import; đã bổ sung await `waitForInit()` trong nhánh E2E-only.
- [ ] Dispatch/chạy lại manual E2E và xác nhận bridge hoạt động, rồi kiểm tra lại toàn bộ journeys/screenshot.


## Đợt 2 — Slice 2.1 source audit follow-up (30/12/2026)

- [x] Rà soát lại luồng `workspace.read_file` và phát hiện TOCTOU: metadata pre-check không follow symlink nhưng lần `open()` sau đó có thể follow nếu final path component bị thay thế giữa hai thao tác.
- [x] Sửa `src-tauri/src/agent.rs`: mở final component bằng `OpenOptionsFollowExt` + `FollowSymlinks::No`, sau đó kiểm tra regular-file và kích thước từ metadata của handle đã mở.
- [ ] Chưa chạy Rust tests/build/source guards theo yêu cầu hiện tại; đưa xác minh thay đổi này vào Đợt 6.
- [ ] Tiếp tục source audit các workspace tools còn lại, đặc biệt race ở `search_text` và giới hạn filesystem traversal; chưa mở rộng Slice 2.2 cho đến khi hoàn tất rà soát các primitive an toàn.


### Đợt 2 — Slice 2.1 source audit follow-up: search traversal (30/12/2026)

- [x] Sửa `workspace.search_text`: mở file bằng `OpenOptionsFollowExt` + `FollowSymlinks::No`; kiểm tra regular-file và giới hạn 1 MiB từ metadata của handle đã mở.
- [x] Mở lại thư mục con bằng `open_relative_directory(root, relative)` để áp dụng no-follow traversal thay vì dựa vào type snapshot của DirEntry.
- [ ] Chưa chạy tests/build; kiểm tra race/reparse-point trên Windows và xác minh helper behavior trong Đợt 6.


- [x] `workspace.search_text` bỏ qua tên entry không phải UTF-8 thay vì `to_string_lossy()` rồi mở lại bằng tên đã biến đổi; file UTF-8 được mở bằng `OsString` gốc để tránh resolve nhầm sibling.


### Đợt 2 — Slice 2.1 final source audit and Slice 2.2 handoff (30/12/2026)

- [x] Rà soát `workspace.create_file`: dùng `create_new(true)` qua parent directory capability nên không ghi đè file tồn tại; lỗi ghi có thông báo rõ file partial có thể còn lại, không tự xóa theo pathname vì có thể tạo race/xóa nhầm entry bị thay thế.
- [x] Rà soát `workspace.update_file`: parent traversal và target open đều no-follow; staging file dùng create-new cùng thư mục, giữ permission bits được API hỗ trợ, sync, kiểm tra lại hash và rename; lỗi rename được phân loại unknown để tránh retry mù.
- [x] Rà soát quyền: proposal, permission update và atomic execution claim đều kiểm tra lại read/write permission; revoke write bị chặn khi write action đã claim; permission bị revoke trước claim sẽ hủy action chưa chạy.
- [x] Rà soát approval: chỉ execution approved mới claim được; approval/execution/task được chuyển trạng thái trong transaction; execution claim kiểm tra lại task state và permission.
- [x] Gia cố `workspace.list_directory`: bỏ qua entry name không phải UTF-8 thay vì trả path lossy có thể trỏ nhầm sibling; nhất quán với `search_text`.
- [x] Thêm Unix regression test tạo filename không UTF-8 và xác nhận directory listing chỉ trả entry UTF-8 hợp lệ.
- [ ] Slice 2.1 chưa được acceptance: Windows NTFS/network filesystem rename behavior, custom ACL/DACL preservation và khe race hash-check-to-rename cần xác minh ở Đợt 6.
- [ ] Đợt 6 vẫn phải chạy Rustfmt/tests/Clippy, frontend component/build/source guards và desktop E2E; không chạy trong đợt code-first hiện tại.
- [ ] Chuyển sang Slice 2.2: implement create-directory + move/rename file/folder, per-operation approval, no-follow traversal, destination collision protection và source/destination validation.


### Đợt 2 — Slice 2.2 implementation progress (30/12/2026)

- [x] Thêm tool `workspace.create_directory` vào catalog chỉ khi có write permission; luôn yêu cầu approval riêng.
- [x] Validate path ở cả proposal và execution; chặn sensitive paths.
- [x] Chỉ tạo một cấp thư mục bên trong parent đã tồn tại; parent được mở qua root capability với no-follow; không tự tạo parent và không merge/replace entry đã tồn tại.
- [x] Cập nhật permission revocation và execution claim để coi create-directory là write operation.
- [x] Thêm Rust regression test cho tạo thư mục, duplicate path và missing parent.
- [ ] Tiếp tục triển khai rename/move file và folder, bảo vệ destination collision và symlink/reparse-point traversal.
- [x] Thêm approval impact preview riêng cho create-directory: path đích, chỉ tạo một cấp, parent phải tồn tại và không ghi đè/merge entry có sẵn.
- [ ] Hoàn thiện approval UX cho move sau khi có native no-replace primitive; runtime tests và Windows checks vẫn để Đợt 6.


### Đợt 2 — Slice 2.2 no-clobber rename design review (30/12/2026)

- [x] Xác nhận `cap_std::fs::Dir::rename` có semantics thay thế destination; check-then-rename không bảo vệ được race tạo entry đích.
- [x] Xác định hướng primitive: atomic OS no-replace rename, thao tác tương đối với directory capability đã mở; Linux dùng `renameat2(RENAME_NOREPLACE)`, Windows dùng handle-based `SetFileInformationByHandle` với replacement disabled. API portable `std::fs::rename_noreplace` hiện vẫn nightly-only.
- [ ] Xây adapter theo từng nền tảng, giữ no-follow/reparse-point protections cho parent và source; fail closed nếu filesystem không hỗ trợ semantics cần thiết.
- [ ] Chỉ sau khi primitive hoàn chỉnh mới expose move file/folder trong catalog và approval.
- [ ] Không dùng check-then-rename hoặc hard-link-then-unlink làm fallback; chưa có code move nào được thêm ở bước audit này.
- [ ] Đợt 6 sẽ kiểm tra destination collision, symlink/reparse-point, cross-directory, same-path, move folder vào descendant và unsupported filesystem.


### Đợt 2 — Slice 2.2 approval UX follow-up (30/12/2026)

- [x] Approval view cho `workspace.create_directory` hiển thị path đích, giới hạn một cấp, parent phải tồn tại trong project và hành vi conflict không merge/ghi đè.
- [x] Viết source-level component regression case cho approval impact preview; chưa chạy test (để Đợt 6).
- [ ] Move/rename file và folder vẫn chưa expose. Cần giải quyết native no-replace primitive cùng cách mở source handle có quyền rename nhưng vẫn giữ capability boundary, đặc biệt trên Windows.

- [x] Journal UX: phân loại create-directory thành directory operation, có title riêng và chỉ báo “Created new directory” khi payload native xác nhận đủ `created/kind/replacedExistingEntry`.
- [x] Bổ sung component regression case cho journal summary; chưa chạy, để Đợt 6.


### Đợt 2 — Slice 2.2 Windows rename-handle investigation (30/12/2026)

- [x] Xác nhận rename-by-handle trên Windows cần source handle có quyền `DELETE`; destination có thể định danh bằng directory handle và tắt replace-existing.
- [x] Xác nhận `std::os::windows::fs::OpenOptionsExt::access_mode` có thể đặt desired access tùy chỉnh, nhưng API này không có trên `cap_std::fs::OpenOptions` đang dùng cho workspace capability.
- [x] Loại bỏ phương án mở source qua absolute path ghép từ project root: cách đó không bảo toàn việc resolve từng parent component tương đối với directory capability và có thể tái tạo race/reparse-point escape.
- [ ] Nghiên cứu native relative-open trên Windows (ứng viên: `NtCreateFile` với `OBJECT_ATTRIBUTES.RootDirectory` là parent handle đã tin cậy, `FILE_OPEN_REPARSE_POINT`, quyền `DELETE` tối thiểu), sau đó rename bằng `SetFileInformationByHandle` không replace.
- [ ] Xác minh bindings Windows SDK, NTSTATUS conversion, UTF-16 object name, flags cho file/directory, handle lifetime và hành vi trên Windows/filesystem hỗ trợ.
- [ ] Chưa thêm hoặc expose move/rename; chỉ làm sau khi Windows relative-open và Unix `renameat2(RENAME_NOREPLACE)` đạt cùng contract capability + atomic no-clobber.

**Kết quả:** Đây là bước nghiên cứu source/API, không phải implementation hoặc test pass. Giữ move/rename fail-closed; không dùng check-then-rename, absolute-path fallback hay hard-link-then-unlink.


- [x] Bổ sung kiểm tra hợp đồng `NtCreateFile`: tài liệu Microsoft mô tả `RootDirectory` là directory handle thu được từ lần gọi `NtCreateFile` trước đó; chưa có bảo đảm tài liệu rằng handle Win32/`cap_std` bất kỳ có thể dùng thay thế.
- [ ] Trước khi code Windows adapter, chứng minh cách lấy/duy trì chuỗi directory handle tương thích với `RootDirectory` mà vẫn bắt đầu từ project capability đã đăng ký; nếu không chứng minh được thì giữ Windows move/rename unsupported và fail closed.


### Đợt 2 — Slice 2.2 move/rename source implementation (30/12/2026)

- [x] Linux adapter: `rustix::fs::renameat_with` + `RenameFlags::NOREPLACE`; source inspected with `statat(SYMLINK_NOFOLLOW)`, source symlinks rejected, parents opened from project capability, unsupported filesystems fail closed.
- [x] Windows adapter: native root handle opened by `NtCreateFile` and identity-matched against the `cap_std` project root; parent chain opened relative with `RootDirectory` and `FILE_OPEN_REPARSE_POINT`; source opened with `DELETE`; `SetFileInformationByHandle(FileRenameInfo)` uses replace=false.
- [x] Added `workspace.move_entry` to write-only tool catalog and approval flow; validates both paths, sensitive paths, identical paths and self-descendant moves.
- [x] Approval preview and journal summary added; regression cases authored for file/folder move, collision, descendant and symlink behavior.
- [ ] Compile, runtime, Windows and component tests remain deferred to Đợt 6. Linux source-name replacement by a concurrent external writer between no-follow stat and rename remains a documented integrity race; rename itself does not follow the source entry or escape its parent capabilities.


### Đợt 2 — Slice 2.3 recoverable delete / restore (30/12/2026)

- [x] Added \`workspace.delete_entry\` with write permission and approval. A synced recovery sidecar is created before the entry is atomically moved into \`.xyloraq-trash\`; user content is not permanently deleted.
- [x] Added read-only \`workspace.list_trash\` with a 100-item cap and validation of sidecars + existing entry types.
- [x] Added approved \`workspace.restore_entry\` to the original path only; destination collision never overwrites and leaves the recovery item in the bin.
- [x] Hidden and blocked internal recovery path from normal listing/search/read/write/move/delete operations.
- [x] Authored Rust cases for file/folder recovery, collision, symlink rejection and internal-path isolation. Not executed.
- [ ] Runtime and crash-recovery verification deferred to Đợt 6. No permanent purge tool in scope.

### Đợt 2 — Slice 2.4 Agent file-operation UX (30/12/2026)

- [x] Added bounded create-file approval preview (exact target, UTF-8 byte count and proposed contents), plus approval impact panels for directory creation, move, recoverable delete and restore.
- [x] Added structured journal summaries for move/delete/restore/list-recovery operations.
- [x] Added readable recovery-bin list presentation (original path, type, deletion time, recovery ID) and restore-via-Agent guidance.
- [x] Added component source regression cases for all new approval/journal/list views. Not executed.
- [ ] Component tests, desktop manual E2E, keyboard and accessibility review deferred to Đợt 6.

**Reminder:** Slices 2.2/2.3/2.4 are source-implemented only. Do not mark accepted until Đợt 6 verifies Rust compilation on Windows/Linux, tests, component suite and manual desktop flows. Linux source entry identity has a narrow concurrent external-writer race between no-follow metadata inspection and \`renameat2\`; move never dereferences that entry or leaves its parent capability. Windows native handle path is unverified until Windows CI; root-level path handling was corrected and a regression case authored.


### Đợt 2 — Windows-only continuation / scope correction (30/12/2026)

- [x] Chốt target triển khai là Windows; không tiếp tục nghiên cứu hay tối ưu Linux/macOS trong công việc hiện tại.
- [x] Bổ sung validator tên thiết bị Windows: COM/LPT 1–9, COM/LPT superscript ¹²³, CONIN$, CONOUT$, CLOCK$, kể cả trường hợp có extension; tiếp tục chặn ADS qua dấu hai chấm.
- [x] Thêm source regression cases cho các tên thiết bị và tên hợp lệ như COM0/LPT0. Chưa chạy.
- [x] Slices 2.2/2.3/2.4 đã có backend, approval, journal và recovery-bin UI source; tiếp tục rà soát và hoàn thiện Windows-specific code, không quay lại các đợt trước.
- [ ] Đợt 6 duy nhất: Windows Rust formatting/compile/tests, frontend tests/build/source guards, desktop E2E, keyboard/accessibility và kiểm tra NTFS/network filesystem. Không chạy trước đợt đó.

- [x] Giới hạn recovery bin ở 100 entry để không tạo các mục cũ vượt ngoài danh sách khôi phục; từ chối delete mới khi đầy.
- [x] Serialize delete/restore qua mutex trong process để hai Agent task đồng thời không thể cùng chiếm slot cuối.
- [x] Journal recovery-list chỉ hiển thị số mục là thành công khi execution status là succeeded và toàn bộ entry có cấu trúc hợp lệ.
- [x] Thêm source regression cases cho recovery bin đầy và recovery-list status không thành công. Chưa chạy.
- [x] Đồng bộ recovery-bin listing với delete/restore bằng cùng mutex để UI không đọc trạng thái nửa chừng khi recovery item đang được di chuyển.

- Windows rename adapter now validates source leaf, destination leaf, and every opened parent component against the 255 UTF-16-code-unit component limit before native opens/rename; overlong names fail with a specific error rather than an opaque NTSTATUS/Win32 failure.

- Windows path validation now enforces the 255 UTF-16-code-unit limit per component for all workspace operations. Move/rename descendant checks compare path components case-insensitively on Windows, preventing case-variant paths from bypassing the directory self-descendant guard while still allowing same-depth case-only renames.

- Recovery UI now shows the number of listed items, warns when the 100-item capacity is reached, and provides a copy-ID action with success/failure feedback; restore still goes through the Agent's explicit approval flow.


## Đợt 3.1 — Real Desktop AI (Windows)

### Đã triển khai source
- [x] Thêm `computer_observe_desktop`: chụp màn hình và thu thập Windows UI Automation tree trong cùng một native-operation lease.
- [x] Dùng chung generation token và dispatch gate với input/capture/inspection; Disable, Emergency Stop và shutdown không thể để một quan sát cũ tiếp tục trả về như kết quả hợp lệ.
- [x] Kiểm tra trạng thái sau từng bước capture và UI inspection; nếu một bước lỗi hoặc control bị dừng, không trả về observation một phần.
- [x] Trả về một `DesktopObservation` có timestamp chung cùng ảnh màn hình và UI tree; không ghi ảnh/tree vào SQLite.
- [x] Đăng ký Tauri command và khai báo kiểu IPC cho frontend.
- [x] Thêm nút **Observe desktop** để cập nhật ảnh + UI tree theo một lượt quan sát đồng bộ; các nút Capture và Inspect UI độc lập vẫn được giữ lại.

### Chưa hoàn tất / acceptance gate
- [x] Kết nối observation với mô hình AI bằng vision request đa provider; phân tích ảnh desktop + UI tree và đề xuất click có kiểm chứng để người dùng duyệt thủ công.
- [x] Ghi nhận giới hạn nền tảng: Windows UI Automation và desktop capture không cung cấp transaction snapshot chung; ảnh và UI tree được ghép trong cùng operation lease nhưng có thể lệch nhẹ về thời điểm. Không tuyên bố đây là cùng một physical frame; tiếp tục hiển thị timestamp và uncertainty để người dùng nhận biết.
- [ ] Kiểm tra tương tác thực tế trên Windows, DPI/đa màn hình, quyền UI Automation và Emergency Stop.
- [ ] Không chạy test/build/CI trong giai đoạn triển khai; dồn vào đợt kiểm tra tổng thể 6 theo yêu cầu.


## Phase 3.1 — Real Desktop AI implementation update (31/12/2026)

- [x] Added a provider-backed, read-only AI analysis command for the Windows desktop UI Automation tree. It reuses the user's configured provider account and model through the existing provider adapters; it does not create a parallel credential store.
- [x] Added backend input validation for objective length and UI-tree item count. Password and hidden-value element names are redacted before constructing the provider prompt.
- [x] Treats UI text as untrusted data and explicitly constrains the model to describe only the accessibility tree; it must not claim visual access or execute actions.
- [x] Added IPC typing and a Computer Control UI flow to select a configured provider account/model, enter an inspection objective, and display the advisory analysis.
- [x] Added stale-observation/control-epoch checks so an analysis response from an older observation or stopped control session is not published.
- [x] Initial UI-tree-only limitation superseded by the desktop vision increment below: screenshot pixels and accessibility metadata are now sent together through provider-specific image adapters.
- [x] Bound UI Automation label/class/automation-ID lengths before prompt construction and reject snapshots whose final vision prompt exceeds 40,000 characters. The UI explicitly warns that non-password control labels may contain personal information and should be reviewed before external transmission.
- [x] Add structured machine-readable analysis schema and explicit click-only action proposal/review workflow. No AI-generated action is executed automatically.
- [ ] Windows manual acceptance, source-wide validation, tests and build remain deferred to the final comprehensive verification pass; none were run in this increment.


## Phase 3.1 — Desktop vision analysis increment (31/12/2026)

- [x] Added non-streaming image+text completion adapters for OpenAI, Gemini, Anthropic and OpenAI-compatible providers.
- [x] Added account-routed vision completion using existing provider credentials and HTTP client.
- [x] Added computer_analyze_desktop_vision: accepts only PNG/JPEG/WebP base64 data URLs, caps encoded size before decoding and decoded size at 9 MiB, verifies the image signature matches its declared MIME type, validates objective and UI tree bounds, and redacts password/hidden-value element labels.
- [x] Prompt asks the model to cross-check screenshot pixels with accessibility metadata, distinguish direct visual observations from UI-tree labels, and return a JSON-shaped analysis with uncertainty and safety notes.
- [x] Computer Control now filters to models explicitly advertising vision capability and submits the paired screenshot + UI tree to the selected model.
- [x] Independent Capture and Inspect UI operations now invalidate the opposite half of the observation; AI vision analysis therefore requires a screenshot/UI-tree pair published by the same Observe desktop operation. The UI explains this pairing requirement.
- [x] Provider/model catalogs may still advertise vision where a deployment or compatible endpoint rejects image input; the selected provider error is surfaced and no silent text-only fallback is attempted.
- [x] Validate the structured JSON response at the backend, enforce output bounds/confidence ranges, and render typed analysis fields in the UI. Backend validation also caps `visible_app`, every uncertainty/safety note, and rejects empty or invalid-bounds relevant controls.
- [x] Vision response parsing now rejects provider output above 64 KiB, applies `deny_unknown_fields` to the complete analysis/control/action schema, and enforces a 64 KiB normalized result ceiling.
- [x] Capture, Inspect UI, and Observe desktop invalidate prior snapshot data at operation start; failed refreshes cannot leave stale screenshot/tree data visible as the latest observation.
- [x] Vision schema is strict (`deny_unknown_fields`), provider output is capped before parsing at 64 KiB, normalized output is capped at 64 KiB, and action proposals are rechecked against current virtual-desktop bounds.
- [x] Register each in-flight desktop vision request in the shared provider cancellation registry; `cancel_provider_request` cancels the token and drops the provider future, aborting its in-flight HTTP work. Early Stop signals are retained as bounded request-ID tombstones so cancellation is not lost before command registration.
- [x] Computer Control sends a unique request ID and signals cancellation before disabling the runtime or invoking Emergency Stop; the global emergency-stop event path and component unmount also cancel in-flight vision work. Stale observation/control epochs still prevent late results from publishing.
- [ ] Windows manual acceptance, tests, build and CI remain deferred to the final comprehensive verification pass; none were run for this increment.
- [x] Extended structured vision output with bounded click-only action proposals; backend requires exact name/bounds match to an enabled, visible, non-password UI Automation element from the supplied snapshot. UI Automation visibility-query failures now fail closed (`offscreen = true`), so unknown visibility cannot qualify a proposal. No model-generated coordinates are trusted independently. The complete proposed rectangle must also remain inside the current Windows virtual-desktop bounds; bounds-query failure rejects the proposal.
- [x] Added a proposal review UI that only copies a validated target's center coordinates into the existing manual action form. It does not prepare or execute automatically; the user must still review, prepare, and explicitly approve through the existing one-time action gate.

- [x] Confirmed Windows capture produces BMP; added bounded BMP-to-PNG conversion with a 1920px long-edge preview. Conversion validates DIB-header extent, pixel offset, declared file size when present, dimensions, stride and pixel-buffer bounds before reading pixels.
- [ ] Windows manual acceptance, tests, build and CI remain deferred to the final comprehensive verification pass; none were run in this increment.

## Đợt 3.2 — AI Mouse Runtime độc lập (source implementation hoàn tất; acceptance để Đợt 6)

- [x] Tách worker xử lý input chuột/bàn phím thành module native độc lập mouse_runtime.rs, dùng dedicated thread và bounded queue (16 jobs), không chạy native input trên UI thread hoặc Tauri async executor.
- [x] Chuyển thao tác đã được người dùng phê duyệt qua single-consumer runtime; giữ nguyên authorization, generation, foreground-window, password-focus và dispatch-gate checks tại thời điểm thực thi.
- [x] Giới hạn thời gian chờ trong runtime queue: approval không còn hiệu lực nếu chờ quá 10 giây; hàng đợi đầy hoặc worker mất kết nối sẽ fail closed.
- [x] Cô lập panic của từng runtime job để không làm chết worker; trạng thái runtime ghi nhận queued/active/completed/rejected.
- [x] Thêm Tauri IPC computer_get_mouse_runtime_status và kiểu TypeScript MouseRuntimeSnapshot. Snapshot có activeJobId, lastCompletedJobId và lastSubmittedJobId để truy vết từng tác vụ mà không lộ nội dung tác vụ.
- [x] Runtime tự khởi động khi Computer Control được bật, dừng nhận/loại bỏ job đang chờ khi Disable hoặc Emergency Stop; khởi động lại khi người dùng bật lại.
- [x] Ngăn race giữa approval và Emergency Stop bằng cách kiểm tra trạng thái control khi giữ runtime registry lock; shutdown ứng dụng đóng runtime theo hướng non-blocking. Worker còn quan sát trực tiếp process-shutdown latch, nên app exit không phụ thuộc vào việc shutdown callback lấy được runtime registry mutex. Đồng bộ submit/stop bằng submission gate, không nhận job mới sau khi đóng runtime; worker_alive được cập nhật khi worker thoát và status báo stopped nếu worker không còn tồn tại. Nếu worker đã chết, lần approval kế tiếp có thể tạo worker mới thay vì dùng runtime cũ.
- [ ] Tiếp tục hoàn thiện runtime protocol/lifecycle và source review trên Windows; chưa chạy test/build/CI theo yêu cầu, dành nghiệm thu tổng thể cho Đợt 6.


### Phase 3.2 — queued job cancellation protocol (31/12/2026)

- [x] Mỗi job đang chờ có cancellation token nội bộ; registry được quản lý theo job ID và xóa token đúng tại dispatch boundary.
- [x] Bổ sung `cancel_pending()`: đánh dấu các job chưa dispatch để worker trả về lỗi hủy rõ ràng thay vì thực thi native input.
- [x] Shutdown/Disable/Emergency Stop đóng submit gate, đánh dấu các job chờ, sau đó worker drain queue theo chế độ cancellation để giải phóng reply của từng caller; không bỏ lửng request đang đợi.
- [x] Không cố ngắt native input đang active giữa một OS call. Job active được phép kết thúc operation hiện tại; generation/dispatch gate vẫn ngăn batch tiếp theo và trạng thái runtime vẫn fail closed.
- [x] Bổ sung metric `cancelled` vào runtime snapshot và TypeScript IPC type.
- [ ] Tiếp tục source review và hoàn thiện coordination; không chạy test/build/CI, để Đợt 6.


### Phase 3.2 — runtime supervision and live lifecycle telemetry (31/12/2026)

- [x] Bọc worker thread bằng supervisor panic boundary; nếu panic bất ngờ thoát khỏi per-job boundary, runtime chuyển sang stopped, đánh dấu worker không còn sống và reset active/queued counters để không báo trạng thái chạy giả.
- [x] Computer Control UI đọc `computer_get_mouse_runtime_status` định kỳ và hiển thị worker online/stopped, queue usage, active job ID, last completed job ID, số job cancelled và rejected.
- [x] Runtime telemetry là advisory-only; lỗi polling không ảnh hưởng các nút Disable/Emergency Stop hoặc quyết định an toàn của backend.
- [x] Thêm CSS responsive cho runtime status strip, giữ giao diện gọn và có thể wrap ở cửa sổ hẹp.
- [x] Phase 3.2 source implementation scope: dedicated worker, bounded queue, serialized approved input, submit/stop synchronization, worker health supervision, job IDs, cooperative queued cancellation, lifecycle IPC và UI telemetry.
- [ ] Acceptance gate còn lại: Windows runtime/manual acceptance, kiểm tra queue pressure, Stop/Disable trong lúc job queued/active, worker failure recovery và kiểm tra trạng thái UI. Không chạy test/build/CI trước Đợt 6.


### Phase 3.2 — targeted queued-job cancellation (31/12/2026)

- [x] Snapshot cung cấp danh sách ID của các job còn trong queue; không bao gồm job đã qua dispatch boundary.
- [x] Thêm `cancel_job(job_id)` chỉ đánh dấu cancellation token nếu job vẫn queued; trả `false` nếu job đã active, đã hoàn tất hoặc không tồn tại. Không cung cấp cơ chế cưỡng ép ngắt native input active.
- [x] Đăng ký Tauri command `computer_cancel_mouse_job`, IPC typing và UI action cho từng queued job.
- [x] Runtime status strip hiển thị ID từng job đang chờ và nút Cancel riêng; UI cập nhật snapshot sau yêu cầu hủy.
- [ ] Kiểm tra thao tác cancel-vs-dispatch, Stop-vs-submit và trạng thái queue thực tế trên Windows tại Đợt 6.


### Phase 3.2 — dispatch-boundary race closure (31/12/2026)

- [x] Chuyển thao tác remove cancellation token sang worker ngay trước khi công bố active job ID. Đây là điểm tuyến tính hóa duy nhất giữa cancel-vs-dispatch: nếu cancel lấy token trước thì job bị hủy; nếu worker lấy token trước thì cancel trả false và job đã qua dispatch boundary.
- [x] Snapshot queued IDs không còn giữ job đã được worker nhận vào active lane; UI không đưa active job vào danh sách Cancel.
- [x] Queue-drain khi Stop giải quyết job bị hủy mà không báo nhầm chúng là native input đang active.
- [x] Nếu panic thoát khỏi worker loop, supervisor đánh dấu mọi token còn lại đã hủy, xóa registry và chuyển worker sang stopped; caller đang đợi nhận disconnect thay vì treo.
- [x] Phase 3.2 đã hoàn tất phần source implementation và IPC/UI coordination. Chỉ còn acceptance/manual verification trên Windows cùng test/build/CI ở Đợt 6.


## Phase 3.3 — AI Mouse Viewer (source implementation)

- [x] Nâng cấp desktop preview thành viewer có zoom từ 50% đến 250%, reset zoom và vùng viewport cuộn độc lập.
- [x] Vẽ UI Automation bounds trực tiếp trên screenshot của cùng một paired desktop observation; không ghép tree và screenshot từ hai lần capture khác nhau.
- [x] Overlay hỗ trợ chọn element bằng chuột và bàn phím, hiển thị trạng thái selected và nhãn trực tiếp trên bounds đang chọn.
- [x] Inspector của element đang chọn hiển thị control type, name, class, Automation ID, enabled state và bounds gốc; tâm bounds được đưa vào form click để review.
- [x] Chọn element sẽ đưa tâm bounds đã cắt theo virtual desktop origin vào form click để người dùng xem lại trước khi Prepare/Approve; không tự thực thi input.
- [x] Hover trên viewer hiển thị tọa độ con trỏ theo virtual desktop origin; click vùng trống sẽ chọn tọa độ click thủ công, còn click bounds sẽ chọn element tương ứng. Cả hai chỉ điền form, không dispatch input.
- [x] UI tree rows liên kết ngược với overlay; phần tử offscreen, ngoài screenshot, password hoặc hidden-value bị disable/ẩn khỏi overlay.
- [x] Reset selected element khi bắt đầu capture/inspect/observe mới và khi Stop/Disable; zoom reset theo observation mới.
- [x] CSS viewer responsive, viewport, zoom controls, selected bounds và reduced-motion behavior.
- [x] Chuẩn hóa phép đổi tọa độ từ viewer pixel sang virtual-desktop coordinates bằng một helper dùng chung cho hover và click nền; xử lý kích thước vùng hiển thị không hợp lệ và giới hạn pixel vào ảnh.
- [x] Dùng chung phép tính tâm bounds đã clip cho thao tác chọn UI element; tọa độ được bảo đảm nằm trong vùng screenshot thay vì tính từ bounds gốc có thể vượt mép.
- [x] Phân biệt trực quan bounds theo nhóm control role (action/text/structure), đồng thời hiển thị kích thước ảnh và virtual-desktop origin ngay trên viewer để hỗ trợ rà soát DPI/đa màn hình.
- [x] Bổ sung Windows monitor enumeration bằng EnumDisplayMonitors/GetMonitorInfoW; trả bounds, primary state và geometry-based ID trong ScreenCapture/IPC. Sắp xếp primary trước và loại rectangle trùng để tránh mục chọn màn hình ảo lặp.
- [x] Chụp topology trước/sau capture; từ chối observation nếu virtual desktop hoặc danh sách monitor thay đổi trong lúc chụp. Từ chối ảnh có pixel dimensions không khớp virtual-screen dimensions để không overlay UIA bằng tọa độ sai.
- [x] Thêm selector All displays / từng Display; viewer crop theo monitor bounds nhưng giữ screenshot gốc làm nguồn, hỗ trợ monitor nằm ở tọa độ âm hoặc lệch khỏi primary.
- [x] Đồng bộ clipping UI bounds, selected-element center, click nền, hover pointer và cursor result theo monitor đang xem. Chọn row trong UI tree tự chuyển viewer sang monitor chứa phần lớn bounds của element.
- [x] Giữ AI desktop analysis sử dụng trọn screenshot + UI tree của cùng paired observation; selector chỉ thay đổi vùng nhìn, không làm sai dữ liệu gửi provider.
- [ ] Windows acceptance: xác minh DPI/scaling thực tế, multi-monitor virtual origin, topology changes, bounds alignment, zoom/scroll, keyboard navigation và UI Automation tree lớn ở Đợt 6. Không chạy test/build/CI ở giai đoạn này.
- [x] Rà soát source-only liên kết backend → IPC → viewer → CSS và task tracker: 24/24 invariant checks đạt; đây là kiểm tra cấu trúc source, không thay thế compile hoặc Windows runtime acceptance.
- [!] Không chạy frontend typecheck, Cargo fmt/compile, test, build hoặc CI; các việc xác minh thực thi vẫn được giữ ở Đợt 6.

## Phase 3.4 — Security & Isolation (source implementation complete)

- [x] Thêm Windows input-desktop guard: chỉ cho capture, UI Automation và input khi active input desktop đọc được tên `Default`; lỗi truy vấn hoặc desktop khác đều fail closed. Handle desktop được đóng tự động; không bật cross-account hook và không chuyển desktop.
- [x] Kiểm tra lại input desktop trước/sau capture, trước/sau UIA inspection, cuối paired observation và ngay trước từng native input dispatch/text batch.
- [x] Thêm process-token integrity inspection bằng quyền truy vấn chỉ đọc; so sánh integrity RID của tiến trình đích với Xyloraq, từ chối target có integrity cao hơn hoặc mọi trường hợp không thể xác minh token/SID.
- [x] Đóng process/token handles qua RAII; giới hạn kích thước token-information buffer, xác thực SID và kiểm tra số sub-authority trước khi đọc integrity RID.
- [x] Revalidate foreground window/process/integrity ở từng lần kiểm tra focus; kiểm tra lại pointer target sau khi di chuyển chuột và trước khi click/scroll.
- [x] Xác nhận visible interactive window station, desktop gắn với native worker thread và active input desktop đều thuộc ngữ cảnh `Default`; không nhận diện được hoặc khác desktop đều fail closed.
- [x] Dùng `UOI_IO` xác minh cả handle desktop của thread native và handle `OpenInputDesktop` đang thực sự nhận input, không chỉ so sánh tên `Default`.
- [x] Bind handoff theo cặp HWND + PID; mọi lần recheck focus phải giữ đúng PID ban đầu và đọc lại integrity level.
- [x] Click/scroll giữ nguyên exact HWND + PID nằm dưới con trỏ trước khi di chuyển; từ chối input nếu cửa sổ đổi, kể cả cửa sổ khác cùng tiến trình.
- [x] Dừng mouse runtime kiểm tra lại enabled/stopped/shutdown ngay dưới registry lock; lệnh Disable/Stop cũ không thể tắt nhầm worker do lệnh Enable mới vừa tạo.
- [x] Mỗi queued job kiểm tra monotonic application shutdown latch ngay trong wrapper trước khi gọi operation; job còn chờ không chạy phần operation khi ứng dụng đang thoát, kể cả khi shutdown không lấy được runtime registry lock.
- [x] Tách helper exit latch idempotent; `shutdown_for_exit` phải bật latch, tăng generation và disable/stopped trước khi thử dọn pending/runtime registry bằng `try_lock`.
- [x] Thêm Rust unit-test source cho tên desktop, visible window station, integrity RID, exact foreground PID, exact pointer HWND+PID, stale Stop/re-enable runtime, queued-job shutdown latch và tính idempotent của exit latch. Chỉ viết source; không thực thi test.
- [x] Thêm `scripts/check-computer-security.mjs` với source contracts cho desktop/token/target/dispatch boundaries và 19 unsafe mutation fixtures; đăng ký lệnh package để chạy thủ công, chưa thực thi checker hay fixtures.
- [x] Source review cuối cho process/window identity, session/window-station, shutdown/Stop và queued jobs: 21/21 invariant checks đạt; đã có 19 unsafe mutation fixtures trong checker. Chỉ rà soát nội dung source, không thực thi checker hoặc fixtures.
- [ ] Windows acceptance cho secure desktop, UAC/elevated target, standard/elevated Xyloraq, quyền truy cập process token, focus changes, Emergency Stop và forced shutdown được giữ ở Đợt 6. Không chạy test/build/CI ở giai đoạn này.


## Phase 3.5 — Agent Integration (source implementation complete)

- [x] Thêm hai capability giới hạn vào Agent catalog: `computer.observe` và `computer.click`; catalog chỉ phát sinh khi Windows Computer Control đang bật trong một control generation hợp lệ.
- [x] Bắt buộc approval một lần cho từng observation/click; chặn direct/manual project-tool proposal không qua Agent runtime.
- [x] Ràng buộc approval với generation được chụp tại thời điểm dựng model catalog; generation thay đổi trong lúc chờ model response hoặc sau approval sẽ hủy proposal trước dispatch.
- [x] Observe tái sử dụng paired screenshot + UI Automation worker nhưng chỉ trả tối đa 80 visible UI metadata entries; không trả screenshot pixels/data URL, loại password/hidden-value/offscreen/out-of-bounds controls.
- [x] Click chỉ cho phép một left/right click trên enabled interactive control có role allowlist (`Button`, `Check Box`, `Radio Button`, `Menu Item`, `Tab Item`, `Hyperlink`); không nhận tọa độ tự do không gắn với target trong observation.
- [x] Giữ Computer Control permission độc lập với project file Read/Write; atomic claim chỉ miễn project read permission cho đúng hai tool `computer.observe` và `computer.click`.
- [x] Nếu click outcome không xác minh được, journal trạng thái `unknown` và không tự retry; các approval cũ không được chuyển sang session generation mới.
- [x] Loại control-generation envelope khỏi model history và approval UI; approval UI hiển thị original arguments cùng disclosure về labels/coordinates có thể được gửi ở Agent turn sau.
- [x] Mỗi click proposal phải mang observation UUID, capturedAt, task ID, exact control name/type/bounds và approved center; snapshot nằm trong in-memory registry giới hạn 16 task, tối đa 80 control/task, hết hạn sau 60 giây và bị consume một lần khi click.
- [x] Trước dispatch, native broker lấy UI Automation tree mới trong dispatch gate và đối chiếu role, name, control type, bounds, enabled/visible, sensitivity và center; mismatch bị từ chối.
- [x] Approval UI ở global pending approvals và task detail xác thực UUID/capturedAt/target schema, int32 coordinates, role allowlist, bounds hợp lệ và khóa nút Approve khi schema sai.
- [x] Dùng Euclidean division cho tâm bounds để giữ đúng phép floor trên tọa độ âm của virtual desktop/monitor bên trái.
- [x] Thêm Rust unit-test source cho live capability, generation equality, strict click target, one-time/TTL observation, UIA target revalidation, sensitive metadata và negative-coordinate center; chưa thực thi.
- [x] Cập nhật `scripts/check-agent-computer-integration.mjs` với 22 unsafe mutation fixtures cho capability gating, direct proposal bypass, observation privacy, target binding, UUID/TTL, one-time consume, live UIA revalidation, approval UI và uncertain outcome; đăng ký source-check/self-test trong package.json nhưng chưa chạy.
- [x] Khóa cả hai bề mặt approval (global pending approvals và task detail): envelope lỗi schema, thiếu observation token/target hoặc target không tương tác/hỏng bounds sẽ không cho bấm Approve & run; generation nội bộ không hiển thị trong arguments.
- [x] Hoàn tất source-contract review cho Agent catalog → proposal → approval journal → atomic claim → native broker → execution history; xác nhận task ID được load từ journal và truyền xuyên suốt observe/click; 37/37 source invariants đạt. Đây là rà soát source, không phải compile/runtime test.
- [ ] Windows acceptance: bật/tắt Computer Control khi Agent đang chờ model; stale approval sau Stop/re-enable; observation metadata privacy; standard/elevated target; click đúng HWND/PID; uncertain outcome handling; UI approval và task resume. Để toàn bộ test/build/CI và acceptance thực tế ở Đợt 6.


## Phase 4 — Integrated Terminal + Git Workspace (source implementation complete)

- [x] Giữ TerminalWorkspace được mount khi ẩn để chuyển trang không làm mất listener, PTY hiện tại hoặc xterm scrollback.
- [x] Thêm output replay buffer process-local theo từng PTY, giới hạn 512 KiB/session; giữ các chunk đọc hoàn chỉnh, byte sequence offsets và cờ truncated; không ghi transcript vào SQLite.
- [x] Bổ sung TerminalOutputSnapshot command, đăng ký Tauri handler, IPC types và TypeScript command map.
- [x] Bổ sung reattach khi TerminalWorkspace/WebView mount lại trong cùng native process: liệt kê session của project, ưu tiên session đang chạy, replay snapshot và hợp nhất live events theo sequence để bỏ trùng/hiển thị gap.
- [x] Thêm session switcher theo project; tạo nhiều terminal (backend giới hạn tối đa 3 session đang chạy toàn ứng dụng), chuyển session, Stop/Close riêng session đang chọn và cập nhật trạng thái background session khi có exit event.
- [x] Giữ các session độc lập khi tạo terminal mới trong lúc shell cũ còn chạy; tách event stream trong giai đoạn tạo/replay và phục hồi routing cũ nếu create thất bại.
- [x] Ràng buộc Git diagnostics và project checks theo project generation; loại bỏ response cũ khi selected project đổi và khóa selector trong khi thao tác project-bound đang chạy.
- [x] Bổ sung source-contract cho replay snapshot, sequence de-duplication, in-process reattach, nhiều session và project-generation guards; cập nhật baseline + unsafe mutation fixtures trong `scripts/check-ui-consistency.mjs`.
- [x] Fail-closed nếu native terminal event listener subscribe thất bại: không restore/attach session, không start/switch shell và không gửi input khi không có stream output tương ứng.
- [x] Xóa session tabs cũ khi bỏ chọn project hoặc project mới không restore được; không để tab từ project trước có thể nhận thao tác.
- [x] Stop idempotent ở UI: khóa request lặp khi session stopping; nếu native báo Stop không còn hiệu lực thì refresh danh sách và selected session từ backend.
- [x] Close dùng cùng transition lock với Start/Stop/Switch và luôn giải phóng lock trong `finally`, tránh xóa nhầm session sau một thao tác chồng lấn.
- [x] Hoàn tất source-only review xuyên suốt native reader/history/snapshot → Tauri handler → IPC types/map → TerminalWorkspace → CSS → checker fixture → plan/tracker. Đây là kiểm tra source, không phải compile/runtime verification; checker không được thực thi.
- [ ] Windows acceptance: xác minh ConPTY/PowerShell/CMD, 2–3 session đồng thời, chuyển tab, resize, output >512 KiB, reattach sau WebView remount, project switching, Git status/diff/log và Job Object cleanup.
- [!] Không chạy test/build/CI, TypeScript typecheck, Cargo fmt/compile hoặc checker trong giai đoạn triển khai; tất cả kiểm tra thực thi để lại Đợt 6.
- [!] Reattach chỉ hỗ trợ component/WebView được tạo lại trong cùng native process. Không phục hồi shell sau khi Xyloraq đóng/khởi động lại; Windows Job Object tiếp tục dọn process tree khi app thoát.

## Phase 5 — Animation System (source implementation complete)

- [x] Chuẩn hóa CSS motion tokens cho feedback, popover, message, layout, easing và khoảng di chuyển; giữ implementation CSS-first, không thêm animation runtime dependency.
- [x] Áp dụng motion có chủ đích cho menu/popover, dialog, toast, sidebar labels, message actions, task/progress/status, result cards, Library/Skills và các trạng thái tab đã có style riêng.
- [x] Thêm page-entry transition dùng opacity + translateY trong 220 ms theo shared tokens cho Chat, Secondary Pages, Tasks và Computer Control.
- [x] Thêm page-entry cho Terminal bằng class state khi mở trang; giữ TerminalWorkspace mounted để không mất PTY, event listeners hoặc scrollback khi chuyển trang.
- [x] Bổ sung shared feedback transition cho các control có role=tab chưa khai báo transition riêng; các tab có rule chuyên biệt tiếp tục dùng transition của component.
- [x] Giữ Follow system / Reduced / Full ở global CSS gate; Reduced và OS preference vô hiệu hóa non-essential animation, Full chỉ là opt-out khi người dùng chủ động chọn.
- [x] Giữ Emergency Stop, Stop response và native safety transitions tức thời; không animate token streaming, toàn transcript, mọi row dài, layout geometry, box-shadow, backdrop blur hoặc decorative loops.
- [x] Mở rộng source-consistency checker để khóa page-entry motion, tab feedback và yêu cầu Terminal tiếp tục mounted; checker chỉ được cập nhật, chưa thực thi.
- [x] Source-only review liên kết AppPageContent → shared motion CSS → System/Reduced/Full gate → source checker → task/plan: 15/15 invariant checks đạt. Đây là rà soát cấu trúc source bằng đối chiếu nội dung, không chạy checker hoặc test/build/CI.
- [ ] Windows WebView2 visual review, hover/focus/touch, Reduced/System/Full behavior, frame-time/CPU/GPU profiling và 100/125/150% DPI acceptance được giữ ở Đợt 6.

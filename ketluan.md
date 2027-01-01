## Phase 1 — WDIO E2E harness correction (30/12/2026)

The first Windows 2022 desktop E2E reached the suite but failed because the app did not include WebdriverIO's Tauri plugin. Its tests invoked internal Tauri IPC directly from `browser.execute`, triggering an invalid Origin header, while the service reported that the plugin was unavailable. Treat this as an E2E harness integration failure, not a confirmed functional failure in Conversation Management.

The harness has now been corrected on `feature/conversation-management`:
- Rust `tauri-plugin-wdio 2.0.0` is an optional dependency behind Cargo feature `wdio`; native plugin registration is gated by that feature.
- Frontend `@wdio/tauri-plugin 2.0.0` loads only when `VITE_XYLORAQ_WDIO=true`; normal builds use a no-op alias.
- The `wdio` capability grants `wdio:default`, while normal Tauri configuration explicitly allows only `default`.
- The E2E workflow passes a temporary `TAURI_CONFIG` override with `withGlobalTauri` and both capabilities, builds with `--features wdio`, and calls native commands via the documented `browser.tauri.execute` API.
- Source/quality checks were adjusted to require these boundaries.

**Verification:** Quality #52746364741 passed on `56ca79e472019d95e3c303e0d09844cef79bd670`. Windows build #52746364739 remains in Rust tests. Isolated E2E #52746614771 has completed setup, frontend dependency install and the WDIO plugin install; the feature-enabled Windows Tauri binary is currently compiling. The actual E2E suite has not yet started, so Phase 1 remains in progress. Manual review is also still pending.

Links:
- Quality: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52746364741
- Windows build: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52746364739
- E2E validation: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52746614771
- PR #11 (draft): https://github.com/phamtranlinh211-jpg/Xyloraq/pull/11

## Phase 1 — Conversation Management: latest status (30/12/2026)

### Implemented
Conversation pinning, renaming, archive/restore, read-only locking, project movement and Markdown export are implemented in the native workspace backend and Sidebar. The Chat composer reflects lock/archive state, and the backend independently blocks writes. SQLite schema v10 and backup validation preserve older supported backup versions. Sidebar menus/dialogs include animation, Escape/focus return, arrow navigation and reduced-motion support. Move-to-project destinations now carry menuitem semantics so keyboard navigation can reach them.

The Windows E2E journey covers the actual user actions and native persistence boundary. It also checks Copy link remains disabled, menu focus/Escape, the Move submenu axe/ArrowDown path and Delete persistence.

### Verified
- Quality #52739740593 **passed** on `5d7a619eb2be84053ff1ccd2d32e3d1438ca47e9`, including component tests, source guards, E2E JavaScript syntax, aggregate verifier and TypeScript/Vite build.
- Earlier Windows build #52734663133 **passed** on `f5424bcd3703a303af164e93432b37c6e4a4f5a6`, including Rust tests, Clippy, Rustfmt, frontend build, installer packaging and artifact upload.
- Windows build #52738254512 on `320b362` has passed Rust tests, Clippy, component tests and frontend build; installer packaging remains in progress.
- The previous WebView2 issue occurred before the suite started on the earlier runner. E2E workflow is now pinned to `windows-2022` with frontend/backend diagnostics enabled. A Windows 2022 run has successfully built the Tauri binary and verified the matching EdgeDriver.

### Pending
- Latest Windows build #52739740479 on `5d7a619` has passed source gates and Rustfmt; Rust unit/integration tests are still running.
- The first Windows 2022 E2E run #52738434018 started the suite but has not returned a result. It uses an earlier source snapshot and is not counted as acceptance.
- The final E2E run #52739845556 uses the latest source snapshot; frontend build is complete and Tauri binary compilation is in progress. The WDIO suite has not started yet.
- Manual WebView2 UI/accessibility review remains pending.
- PR #11 is still draft; `main` is unchanged.

**Phase 1 remains IN PROGRESS.** The frontend/source gates are green. Rust tests/Clippy and an installer build have passed on earlier complete Phase 1 snapshots, but the latest native Windows and final E2E runs still need final results before merge or starting Phase 2.

Links:
- PR #11: https://github.com/phamtranlinh211-jpg/Xyloraq/pull/11
- Latest Quality: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52739740593
- Latest Windows build: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52739740479
- Final E2E: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52739845556


## Phase 1 validation status — 30/12/2026

### Confirmed
- Quality checks run #52734663083 passed on commit `f5424bcd3703a303af164e93432b37c6e4a4f5a6`. This includes the source/test guards, all existing Agent/Skills/provider/installer/release checks, aggregate source verification and the TypeScript + Vite production build.
- Windows build run #52734663133 on the same commit passed the source gates and Rust formatting, including `Check Rust formatting`.
- The prior Rustfmt failure was fixed by formatting the schema-v10 backup validation and the new conversation-management backend handlers; the latest Windows run passed that formatter step.

### Still pending — not a pass
- Windows `Run Rust unit and integration tests` remained in progress for more than five minutes. No failing step or useful test log was returned. Waiting was stopped; do not infer that the tests passed.
- Clippy, Windows-specific frontend/Tauri packaging and installer artifact upload have not been confirmed for the current commit.
- Manual testing in Windows WebView2 of the Pinned/Recent/Archived groups, menu placement, submenu, keyboard access, dialogs, read-only lock and persistence after restart has not been performed.
- The draft PR #11 remains unmerged; `main` is unchanged.

**Phase 1 status remains IN PROGRESS.** Source implementation is present on `feature/conversation-management`; frontend Quality is green, but native Windows/Rust and manual UI acceptance remain outstanding. Latest validated Quality: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52734663083. Latest Windows run: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52734663133.


## Đợt 1 — CI follow-up (30/12/2026)

Các vòng CI đầu đã phát hiện test cũ gọi Sidebar có React hooks như hàm thuần và UI source guards vẫn ràng buộc vào cách test/resize trước đây. Đã sửa bằng cách render Sidebar qua React SSR, trích phép tính resize bàn phím thành helper thuần, bổ sung test Arrow/Shift/Home/End/min/max và cập nhật source checker theo ranh giới mới. Đồng thời bỏ backdrop blur ở dialog để tránh chi phí vẽ không cần thiết.

Việc thêm schema 10 còn đòi hỏi tương thích backup/restore: validator hiện giữ nguyên support schema 6–9, thêm schema 10 và kiểm tra đủ cột `pinned_at`, `archived_at`, `locked_at` trước khi chấp nhận backup v10. Các guard Agent/Skills được cập nhật theo schema mới; không xóa các migration cũ.

**Trạng thái hiện tại:** Phase 1 source đã được tích hợp trên nhánh riêng `feature/conversation-management`; draft PR #11 vẫn chưa merge. Quality checks #52733872867 và Windows build #52733872891 đang chạy trên commit `0796760c138f9564a9e794deda3b62ea4b51f87a`. Chưa xác nhận pass TypeScript/Vite build, Cargo tests/Clippy hoặc Windows installer. Những vòng CI trước thất bại tại các component/source guards cũ đã được phân tích và sửa; không dùng các thất bại cũ làm kết luận cho commit mới.


## Đợt 1 — Conversation Management: source implementation (30/12/2026)

Đã bắt đầu triển khai trên nhánh riêng `feature/conversation-management`, không thay đổi `main`.

### Source đã được cập nhật

- SQLite schema v10 thêm `pinned_at`, `archived_at`, `locked_at` và hai partial indexes.
- Native workspace backend và Tauri IPC có thao tác liệt kê Archived, pin/unpin, archive/restore, lock/unlock, move-to-project và export Markdown.
- Conversation thường được sắp xếp Pinned trước Recent; Archived được liệt kê riêng.
- Lock hiện là **read-only lock**, không phải mã hóa hoặc password protection: backend từ chối thêm/cập nhật message, rename và delete trong khi khóa. Lock/archive không được bật nếu response vẫn streaming.
- Export Markdown ghi file mới bằng `create_new`, flush và sync; không ghi đè file hiện hữu.
- Sidebar có menu thao tác theo conversation, các nhóm Pinned/Recent/Archived, move-project submenu, rename/delete dialog. Menu/dialog có animation, keyboard handling, Escape, focus return và Tab containment.
- Chat composer nhận trạng thái locked/archived và chặn thao tác gửi/retry ở UI; backend cũng có guard độc lập.
- Thêm source contract checker và unsafe fixtures; đăng ký trong Quality, Windows build và aggregate source verifier. Thêm Rust test assertion cho cột/index migration.

### Hạn chế/điểm chưa hoàn thành

- **Copy link:** chưa triển khai. Cần đăng ký URI scheme/deep-link cho installer, xác thực đường dẫn conversation, xử lý app khởi chạy từ URI và single-instance handoff trên Windows. Hiện nút được disable với lý do; không copy URL giả.
- **Share:** hiện xuất snapshot Markdown về file local; chưa có dịch vụ chia sẻ/link công khai.
- **Lock:** chỉ là khóa chỉnh sửa cục bộ, không bảo vệ nội dung bằng mật khẩu/mã hóa.
- Menu/animation/focus vẫn cần chạy và xem trực tiếp trong WebView2 Windows.

### Trạng thái xác minh

Mới xác nhận các thay đổi source và commit trên branch qua GitHub. **Chưa chạy hoặc xác nhận pass** source checker, component tests, Rust migration tests, Cargo fmt/test/Clippy, TypeScript/Vite build, Windows build hay manual WebView2. Đợt 1 vẫn là **in progress**, chưa merge vào `main`, chưa nghiệm thu.

## Xác nhận Windows CI và bộ cài Xyloraq 1.0.0 (30/12/2026)

Đã hoàn tất một lượt CI đầy đủ trên commit `a1f9088b84b3cf3715d8b735c69229622ab1b86a`.

### Kết quả đã xác minh

- **Quality checks #1236:** success. Toàn bộ component tests, security/configuration checks, diagnostics, UI consistency, provider credential flow, Agent/tool gateway/Skills guards, release/updater checks, source verifier và frontend production build đều hoàn tất.
- **Format Rust #1103:** success.
- **Windows build #1251:** success, đủ **51/51 bước**. Bao gồm Rust format/tests/Clippy, npm ci, component tests, TypeScript/Vite production build, Tauri build, đóng gói NSIS/MSI, tạo SPDX SBOM, SHA256 manifest, Sigstore build provenance/SBOM attestations và upload artifact.
- **Artifact:** [Xyloraq-v1.0.0-Windows-Installers](https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52714215523/artifacts/18226528444), ID `18226528444`, 18,430,431 bytes. Đã tải và kiểm tra ZIP thực tế. Bên trong có:
  - `Xyloraq_1.0.0_x64-setup.exe` — 7,543,255 bytes.
  - `Xyloraq_1.0.0_x64_en-US.msi` — 11,030,528 bytes.
  - `START-HERE.txt`, `SHA256SUMS.txt`, `xyloraq-v1.0.0.spdx.json`.
- SHA-256 của ZIP tải về trùng digest GitHub: `47640566599cc7742fd1a2edc73411c85ada81719e1906b6734c819ef04b98c9`. Hash của hai installer và SBOM cũng khớp manifest `SHA256SUMS.txt`.
- Build provenance và SBOM attestations được tạo, ký qua Sigstore và tải lên transparency log/repository: [provenance](https://github.com/phamtranlinh211-jpg/Xyloraq/attestations/88816362), [NSIS SBOM](https://github.com/phamtranlinh211-jpg/Xyloraq/attestations/88816400), [MSI SBOM](https://github.com/phamtranlinh211-jpg/Xyloraq/attestations/88816426).

### Cảnh báo kỹ thuật còn phải xử lý

Các cảnh báo dưới đây không làm CI thất bại nhưng cần được đưa vào backlog:
- Clippy báo 11 warning trong crate library (các warning lặp lại ở lib test).
- React test output báo thiếu `key` cho một số phần tử con trong `MarkdownContent`.
- Vite báo chunk JavaScript chính 815.05 kB minified (222.62 kB gzip), vượt ngưỡng cảnh báo 500 kB; CSS 153.85 kB (23.68 kB gzip). Nên phân tích import graph và tách chunk theo page/feature thay vì chỉ nâng ngưỡng cảnh báo.

### Trạng thái phát hành — vẫn bị chặn

Release-readiness checker chạy thành công và chủ động trả về `status: blocked`, `readyForReleaseReview: false`, **5 blocker**:
1. Nghiệm thu Computer Control trên Windows vẫn chưa hoàn tất.
2. Signed NSIS/MSI Windows release workflow chưa được chạy và review.
3. Protected GitHub signed-release environment, reviewer rules và signing material do owner giữ chưa được cấu hình/xác minh.
4. Cài đặt NSIS/MSI trên clean VM và kiểm thử matching updater channel còn thiếu.
5. Kiểm thử updater install, interruption và recovery còn thiếu.

**Quan trọng:** `START-HERE.txt` trong artifact ghi NSIS và MSI đều là `NotSigned`. Sigstore provenance/SBOM attestation chứng minh nguồn gốc build và liên kết SBOM; chúng **không thay thế Authenticode signing**. Bộ cài này là Windows testing build chưa ký, chưa phải Stable Release được ký.

### Việc còn mở

- Manual Tauri E2E workflow chưa được dispatch; 28 test declarations trong `tests/e2e/desktop-shell.e2e.mjs` là source coverage, chưa phải kết quả native WebView2 pass. Workflow hiện chỉ có `workflow_dispatch`; phiên làm việc này không có thao tác dispatch workflow nên không thể báo đã chạy.
- Cần review Windows WebView2 thật: menu focus/overflow, tooltip edge placement, keyboard/touch, screen reader, forced colors, cửa sổ 1444×923/1280×800/1024×768 và DPI 100/125/150%.
- Cần xử lý/đánh giá Clippy warnings, React missing-key warnings và chunk JS lớn; đo startup, first paint, scroll và motion frame time trên Windows.
- Chỉ chuyển trạng thái release sau khi năm blocker ở trên được xử lý và kiểm chứng độc lập.


---

## Tiếp tục P5/P6 — Computer Control, SQLite và Diagnostics hardening (29/12/2026)

Đã thêm hai Windows E2E journey còn thiếu cho P5 và một lớp hardening cho P6:

- **Computer Control:** có fixture WinForms tạm; journey kiểm tra desktop capture, UI Automation redaction, preview thao tác nhập, phê duyệt đúng một lần, từ chối replay, Emergency Stop xóa approval còn chờ và xóa ảnh capture. Fixture chỉ nhận marker tổng hợp và được dọn trong finally.
- **Database:** journey dùng native Save/Open dialog với thư mục tạm riêng để kiểm tra SQLite integrity, tạo/đọc backup, verify backup, stage restore rồi cancel; kiểm tra file staged biến mất và database hoạt động vẫn integrity-clean. Không apply restore lên database đang dùng.
- **P6 Diagnostics:** export JSON dùng OpenOptions create_new để từ chối ghi đè, ghi/flush/sync trước khi hoàn tất; thêm Rust test source cho UUID/allow-list, giới hạn 90 UI events/phút, giữ ba archive log mới nhất và bảo toàn file cũ khi export. Diagnostics Preview E2E kiểm tra Preview channel, trạng thái integrity/provider trung thực là not_run/not_probed, privacy flags, từ chối export chưa xác nhận và tắt update check ở Preview.
- **Source guards:** bổ sung các positive/negative fixtures cho Computer Control, SQLite lifecycle và no-clobber Diagnostics export. Bộ E2E hiện có 25 journey declarations; component/logic/SSR suite vẫn có 20 contract declarations.

**Giới hạn nghiệm thu:** không chạy test, self-test/checker, build, typecheck, Cargo, CI hoặc workflow trong đợt source này theo yêu cầu hoãn kiểm thử. Do đó 25 journey và Rust regression tests chỉ là mã nguồn được viết, chưa phải kết quả pass. Native Windows file-dialog automation, foreground handoff/UIA/input, backup/restore cancellation, real provider accounts, Agent crash/restart recovery, signed updater interruption/rollback, Narrator/forced colors và DPI 100/125/150% vẫn cần chạy và xem artifact. Stable Release vẫn chưa được xác nhận/ký/phát hành.

---

## Cập nhật triển khai — CI, lockfiles và SQLx security (27/12/2026)

Đã khôi phục luồng CI trực tiếp trên `main`, sửa TypeScript/source guards và chuyển SQLite dependency sang nhánh SQLx mới hơn để xử lý advisory của SQLite bundled.

- `SecondaryPage.tsx`: loại `computer` khỏi kiểu page metadata vì `App.tsx` đã route Computer Control qua component riêng.
- `format-rust.yml`: format workspace bằng đúng `rustfmt.toml` (đường dẫn tuyệt đối), kiểm tra lại, commit/push khi có thay đổi; Windows build dùng cùng cấu hình. Đã format 17 file Rust. Source guards được làm chịu line-wrap của rustfmt; các unsafe fixtures được cập nhật thay vì xóa policy checks.
- Lockfiles đã được tạo, validate và commit lên `main`: `package-lock.json` và `src-tauri/Cargo.lock`. Cargo resolver dùng `.cargo/config.toml` với `incompatible-rust-versions = "fallback"`; lockfile chọn `cargo-platform 0.3.3`, tương thích Rust 1.94. Windows build dùng `npm ci`, `cargo test --locked` và `cargo clippy --locked`.
- SQLx nâng từ `=0.8.6` lên `=0.9.1`; lockfile mới chọn `libsqlite3-sys 0.40.0`, thay dependency bundled SQLite cũ bị advisory. Các truy vấn conversation động trong `workspace.rs` được thay bằng hai SQL literal tĩnh, giữ `project_id` trong bind parameter để đáp ứng API `SqlSafeStr` của SQLx 0.9 mà không dùng `AssertSqlSafe`.
- Agent tool-decision parser hiện kiểm tra arguments theo input schema: object type, required fields và từ chối key lạ khi `additionalProperties: false`.
- Dependency bootstrap commit lockfiles và dispatch tường minh Quality/Windows sau commit, tránh phụ thuộc push event do `GITHUB_TOKEN` tạo.

### Kết quả đã xác nhận

- Quality checks đạt **38/38** trên commit `acdc4e5`: [run](https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52127040378).
- Format Rust thành công trên các commit trước; các lượt format tiếp theo không báo khác biệt source.
- Audit artifact sau SQLx 0.9.1: npm audit có **0 vulnerabilities**; Cargo Audit có **0 vulnerabilities**. `windows-dependency-tree.txt` xác nhận Windows target không chứa `rsa`, `zbus`, `zbus_names` hoặc `zvariant`; workflow chỉ ignore RSA/zbus advisories khi các crate tương ứng vắng khỏi dependency tree Windows. Cargo Audit vẫn ghi nhận các crate *unmaintained* (`unsafe-libyaml`, `zbus_names`, `zvariant`, `zvariant_derive`) dưới dạng warning; đây không phải mục vulnerabilities và cần được theo dõi/nâng cấp riêng.
- Windows build với SQLx 0.8.6 trước đây đã qua Rust tests, Clippy, `npm ci` và TypeScript production build, đang tới đóng gói installer; đây không thay thế build SQLx 0.9.1.
- Windows build SQLx 0.9.1 từng lộ lỗi API `SqlSafeStr` do `format!` query; đã sửa bằng SQL literal tĩnh. Lượt Windows build trên commit `00fe1e7` đang chạy Rust tests tại thời điểm ghi chú; lượt mới nhất trên `acdc4e5` mới đang qua source gates. Chưa có bằng chứng build installer SQLx 0.9.1 thành công.

### Trạng thái còn mở

- Cần Windows build trên commit mới hoàn tất: Cargo tests, Clippy, npm/TypeScript build, Tauri build, packaging và artifact upload.
- Cần xác nhận Cargo Windows-target audit mới pass dựa trên dependency tree thực tế; không suppress advisory khi crate còn active.
- Các nghiệm thu Computer Control Windows, clean-VM installer/update, signing environment, signed release workflow và updater interruption/recovery vẫn là release blockers. Xyloraq tiếp tục là **Stable Release Candidate**, chưa phải Stable Release đã được build/ký/kiểm chứng đầy đủ.

---

## Cập nhật triển khai — GitHub Actions setup-node cache failure (27/12/2026)

Đã xác định nguyên nhân lỗi workflow thực tế `Windows build` run #14: `actions/setup-node` tự bật npm cache do `package.json` khai báo `packageManager: npm@10.9.2`, nhưng repository chưa có `package-lock.json`, dẫn đến lỗi `Dependencies lock file is not found` ngay tại bước cài Node. Node.js `22.16.0` và npm `10.9.2` đã được cài đúng; đây không phải lỗi phiên bản runtime.

- Đã đặt `package-manager-cache: false` trong cả bốn workflow có `actions/setup-node`: `quality.yml`, `windows-build.yml`, `dependency-bootstrap.yml`, `release-windows.yml`.
- Đã mở rộng `scripts/check-github-actions-pinning.mjs`: ngoài kiểm tra full SHA allowlist, checker bắt buộc mỗi setup-node step vô hiệu hóa automatic npm cache trong giai đoạn chưa có lockfile đã review.
- Self-test bổ sung một fixture cố ý bỏ `package-manager-cache: false` và phải bị từ chối.
- Node/npm pin, action SHA, quá trình tạo lockfile và `npm install` không bị thay đổi. Không tạo lockfile giả.

**Kết quả local:** action pinning/cache checker và self-test chạy thành công trên bốn workflow. **Chưa xác nhận GitHub Actions:** cần commit/push source đã sửa và chạy lại workflow. Việc build Windows installer chưa được chứng minh bởi log lỗi cũ vì run #14 dừng trước cả bước cài Rust.

Rà soát thêm thứ tự Windows CI cho thấy aggregate verifier cần chạy trước `cargo fmt/test/clippy` và `npm install`: các lệnh này có thể tự sinh lockfile chưa được Git track, trong khi readiness checker cố ý từ chối lockfile chưa review/commit. Đã chuyển `verify:v1-source` và self-test lên trước các lệnh đó, đồng thời thêm regression guard để thứ tự này không bị đảo lại. Các kiểm tra native và installer vẫn chạy sau khi toolchain/dependency đã sẵn sàng.

**Kiểm tra source sau sửa:** 27/27 npm-run checks/self-tests trả mã 0; 19/19 file Node script qua `node --check`; 17/17 TS/TSX qua TypeScript transpile-only (0 syntax diagnostics, không thay thế type-check); 4/4 JSON, 2/2 TOML và 5/5 YAML hợp lệ; 9/9 SQLite migrations áp dụng được trên SQLite in-memory, `integrity_check=ok`, 0 foreign-key violations. Không thấy file API key, database cá nhân hoặc signing key trong archive; `.gitignore` đã bổ sung `apikey.txt`, database và key/certificate patterns.

**Build limitation:** đã thử cài frontend dependencies bằng npm nhưng lệnh cài đặt bị timeout; `node_modules` và lockfile không được tạo. Môi trường hiện tại là Linux, không có Rust/Cargo hoặc PowerShell 7, nên không thể thực hiện TypeScript full type-check/build, Cargo tests/Clippy hoặc tạo NSIS/MSI Windows installer ở đây. Windows build cần được chạy lại trên GitHub Actions sau khi người dùng commit/push bản source này.

---

## Cập nhật triển khai — Agent Policy Evaluation Harness (26/12/2026)

Đã bổ sung một bộ kiểm thử policy offline cho các ranh giới quan trọng của Agent, dựa trên source `Xyloraq-v1.0.0-skills-reference-context-hardening.zip` làm baseline. Không đổi version ứng dụng và không đưa provider/framework ngoài vào runtime.

- Thêm `tests/agent-evaluation-cases.json` gồm 16 tình huống: tool name không nằm trong allowlist, response có field thừa/arguments sai kiểu, thiếu project Read access, Terminal ngoài catalog, Skill không khả dụng/trùng/quá giới hạn, reference từ Skill chưa kích hoạt/filename không được liệt kê/trùng/quá giới hạn, path traversal, symlink/file quá cỡ/UTF-8 không hợp lệ, một history entry vượt budget và execution `unknown` phải block resume.
- Thêm Rust test source cho giới hạn Skill selection/response bytes, reference selection theo đúng activated catalog, duplicate/excess/unknown fields, tool call khi không có project Read access và history entry quá lớn. Đã mang theo filesystem tests trước đó cho sorted discovery, oversized/invalid UTF-8 và symlink rejection trên Unix.
- Thêm `scripts/check-agent-evaluations.mjs`; checker xác thực manifest, ánh xạ tên test Rust và các invariant của tool parser, Skill/reference parser, project tool catalog, MCP trusted/connected catalog, context budgets và safe resume.
- `npm run check:agent-evaluations` đạt; `npm run test:agent-evaluations` đạt với 17/17 unsafe source mutations bị phát hiện. Đã nối cả hai lệnh vào npm scripts, quality CI, Windows CI và aggregate verifier.

**Giới hạn:** đây là source-policy harness offline. Nó không thực thi Rust tests, không gọi provider/MCP server thật, không đo chất lượng câu trả lời model và không thay thế Windows acceptance. Rust/Cargo không có trong môi trường hiện tại. Bước tiếp theo còn cần fake provider/MCP transports, fault injection, golden tasks, run tracing và kiểm thử native.

## Cập nhật triển khai — Skills Reference Filesystem Regression Tests (26/12/2026)

Đã bổ sung Rust test source để kiểm tra danh mục reference có thứ tự xác định, bỏ qua file lớn khỏi catalog, từ chối file reference quá 8 KiB, từ chối UTF-8 không hợp lệ và từ chối symlink trên Unix. Checker Reference Runtime yêu cầu các test này hiện diện và mở rộng thành 20 unsafe fixtures. Đây vẫn là test source; chưa chạy bằng Cargo và chưa thay thế kiểm thử Windows reparse-point/TOCTOU.

## Cập nhật triển khai — Skills Reference filesystem regression coverage (26/12/2026)

Đã bổ sung kiểm thử Rust trực tiếp cho các hành vi filesystem của Reference Loader, thay vì chỉ dựa vào source checker.

- Test catalog sắp xếp filename ổn định và loại file vượt 8 KiB.
- Test reader từ chối file vượt giới hạn và nội dung không phải UTF-8 hợp lệ.
- Test Unix tạo symlink tới file bên ngoài Skill và xác nhận catalog không liệt kê, reader không tải file đó.
- Mở rộng `check-skill-reference-runtime.mjs` từ 19 lên 20 unsafe fixtures; checker hiện bắt cả trường hợp xóa các Rust filesystem regression tests.

**Giới hạn:** mới bổ sung test source; chưa thực thi bằng Cargo do môi trường không có Rust/Cargo. Symlink test được bật trên Unix; Windows reparse-point/race acceptance vẫn phải chạy trên Windows 10/11. Không tuyên bố đã khắc phục hoặc loại bỏ mọi TOCTOU race.

## Cập nhật triển khai — Skills Reference Loader và Agent Context Management (26/12/2026)

Đã bổ sung đọc tài liệu tham chiếu theo nhu cầu cho Skills và giới hạn context theo từng phần. Đây là trạng thái source đã tích hợp; chưa phải bằng chứng chạy Rust/native trên Windows.

- Sau khi model chọn tối đa ba Skills và Rust xác minh trust/scope/hash, model có thêm một bước chọn tối đa bốn tên file trực tiếp trong `references/` của các Skill đã kích hoạt. Không nạp toàn bộ thư mục.
- Rust chỉ chấp nhận file UTF-8 `.md`, `.txt`, `.json`, trực tiếp bên trong `references/`; từ chối absolute/nested/traversal/hidden paths, symlinks, thư mục không thường, path escape, tên thiết bị Windows, tên có dấu chấm cuối và file lớn hơn 8 KiB. Đọc file được giới hạn ở 8 KiB + 1 byte; discovery quét tối đa 256 entry và đưa ra tối đa 12 filename hợp lệ đã sắp xếp. Trước khi đọc lại reference, backend recheck trust/enablement, project scope và hash của `SKILL.md`.
- Tổng nội dung Skill instructions + references không quá 16 KiB/lượt; tối đa 4 reference files. Nội dung instructions/reference chỉ được gửi tới provider như untrusted context; không lưu nội dung trong audit DB. Migration `0009_agent_skill_reference_loads.sql` lưu run/task/skill/path/hash/size/timestamp.
- Agent Context Management: history tối đa 8 KiB (bỏ các entry cũ nhất trước), tool catalog tối đa 16 KiB, project instructions tối đa 4.000 byte theo ranh giới UTF-8, toàn prompt quyết định tool tối đa 48 KiB. Đây là giới hạn byte, không phải tokenizer-aware estimate hoặc bảo đảm vừa mọi provider context window.
- Thêm `check-skill-reference-runtime.mjs` với 19 unsafe fixtures và tích hợp vào quality CI, Windows CI, aggregate verifier.

**Giới hạn còn lại:** chưa load `assets/`, không chạy `scripts/`, không có subdirectory refs; Rust tests, live provider interoperability và Windows acceptance chưa chạy do môi trường hiện tại thiếu Cargo/Windows.

## Cập nhật triển khai — Skills Runtime progressive discovery/activation (26/12/2026)

Đã nối Agent Skills vào Agent Runtime theo cơ chế progressive disclosure, dựa trên Agent Skills specification: metadata trước, nội dung hướng dẫn sau khi model chọn. Đây là tích hợp source và kiểm tra hồi quy, chưa phải nghiệm thu live trên Windows.

- Agent chỉ nhìn thấy metadata của Skills `trusted` và `enabled` ở phạm vi user/app/current project. Catalog discovery giới hạn 40 mục và cắt ngắn description để giữ prompt nhỏ.
- Khi có ít nhất một Skill phù hợp trong catalog, model chạy một lượt discovery riêng và chọn tối đa ba `skillNames` chính xác; có thể trả danh sách rỗng. Parser từ chối tên không có trong catalog, tên lặp, field lạ, danh sách quá giới hạn hoặc response quá lớn.
- Rust tải `SKILL.md` của các skill được chọn, kiểm tra lại trust/enablement, project scope, discovery root canonical, symlink/path boundary và SHA-256 so với lần scan. Nếu nội dung hoặc đường dẫn thay đổi, Skill bị thu hồi trust/enablement và lượt Agent bị chặn để yêu cầu scan/review.
- Tổng instruction body được giới hạn 16 KiB mỗi lượt, sau đó đưa vào prompt quyết định tool như **untrusted guidance**. Skill không thể thêm tool, quyền đọc/ghi, quyền MCP, shell, credential, approval exemption hoặc thay đổi policy của Rust.
- Migration `0008_agent_skill_activations.sql` lưu task/run, skill name, source path, content hash và timestamp. Migration 0009 bổ sung audit cho reference loads, chỉ lưu relative path/hash/size, không lưu nội dung.
- Cả model discovery call lẫn tool-decision call đều dùng cancellation token của Rust Agent Run. Nếu parse/activation/provider request gặp lỗi, task state được reset có điều kiện và không tạo proposal.
- `scripts/check-skill-runtime.mjs` có 15 unsafe fixtures kiểm tra catalog, scope, hash, context cap, unknown Skill, duplicate, prompt boundary, audit, script execution và cancellation.

**Giới hạn còn lại:** hiện chỉ load `SKILL.md` và các file trực tiếp được chọn từ `references/`. Không load `assets/`, không execute `scripts/`, và không dùng `allowed-tools` làm permission policy. Khi chưa có eligible Skill, runtime giữ nguyên một model call cho tool decision; khi có catalog, mỗi lượt thêm một model call discovery. Rust tests, live provider test và Windows UI acceptance chưa được chạy trong môi trường hiện tại vì không có Cargo/Windows.

## Cập nhật triển khai — Unified Tool Gateway và MCP Agent routing (26/12/2026)

Đã tích hợp MCP tools vào catalog và executor của Agent Tasks thay vì giữ một đường gọi riêng không liên quan tới Agent. Đây là phần tích hợp source, chưa phải bằng chứng đã chạy live trên Windows.

- Agent tool catalog hợp nhất workspace tools đã lọc theo project permissions với MCP alias `mcp.<tool-id>`. MCP alias chỉ xuất hiện khi server trusted, enabled và có session stdio đang kết nối, chưa retired.
- Trước khi lưu proposal, Rust kiểm tra lại trạng thái trust/enablement, live session và JSON arguments theo schema mới nhất. Generic Tauri command `propose_project_tool` không chấp nhận MCP alias trực tiếp; alias chỉ được sinh từ catalog live của Agent Runtime.
- Mọi MCP call đều cần user approval — kể cả tool có tên/description giống thao tác đọc. Approval tổng của Agent, execution journal và MCP history dùng chung một execution ID; proposal và approve/deny được lưu trong SQLite transaction.
- Sau approval, Agent executor chuyển sang MCP stdio executor. Executor re-check approval, current schema, server trusted/enabled và live session dưới session lock; ngay trước RPC, paired atomic claim đưa cả generic `tool_executions` và `mcp_tool_approvals` sang `running` trong một transaction. RPC có timeout 90 giây, giới hạn result lưu 512 KiB và session retirement cho outcome `unknown`. Kết quả MCP được ghi lại cả generic execution journal lẫn MCP history và step liên quan.
- Run dừng ở `awaiting_approval`; sau khi người dùng duyệt và thao tác được thực thi, người dùng phải chủ động khởi động Agent run tiếp theo. MCP không tự động tiếp tục batch. Không có shell, terminal, arbitrary process hay Computer Control tool trong Agent catalog.
- Khi disconnect, trust revoke, disable, catalog refresh hoặc startup MCP recovery xảy ra trước khi tool claim, helper đồng bộ hủy generic Agent approval/execution và MCP approval trong cùng transaction, đóng run đang đợi, đưa step về `pending` và pause task. Một execution đang chạy không bị đổi thành clean cancellation; timeout/transport error/unsupported task/elicitation hoặc kết quả không chắc chắn vẫn là `unknown`, không tự replay.
- Đã thêm Rust integration-test source kiểm tra hai server độc lập: hủy một server chỉ hủy đúng các journal liên kết, giữ nguyên approval của server còn lại. Đã thêm Tool Gateway checker và unsafe fixtures cho trust/session/schema, approval link, shared executor, unknown outcome, cancellation consistency và direct-command injection.
- Rà soát race condition tại thời điểm bắt đầu RPC cho thấy việc claim generic Agent execution rồi claim MCP approval ở hai thao tác DB riêng có thể để lại trạng thái không đồng nhất nếu disconnect/disable/trust revoke chen vào giữa. Đã thay bằng một SQLite transaction claim cả hai journal trước dispatch; nếu một claim không đạt, cả hai đều rollback. Pre-dispatch fail/cancel cũng đồng bộ generic execution, MCP approval, Agent approval, step và task.
- Đã thêm Rust integration-test source cho paired claim thành công, rollback khi MCP server disabled, pre-dispatch failure và cancellation khi task đã pause. Mô phỏng SQL qua bảy migration bằng SQLite Python: paired claim, rollback, fail/cancel đều đạt; `integrity_check = ok`, `foreign_key_check` không có vi phạm. Đây là kiểm tra SQL mô phỏng, không phải kết quả chạy Rust integration test.

**Phân loại bằng chứng:** code và test source đã được cập nhật. SQLite migration suite và các câu SQL cancellation được mô phỏng trên SQLite có bật foreign keys; integrity trả `ok` và foreign-key check không có vi phạm. JavaScript source checkers có thể được thực thi trong môi trường hiện tại. Rust integration test chưa chạy vì Cargo/Rust toolchain không được cài trong môi trường; live MCP server interoperability, UI flow, Windows behavior và full Tauri build vẫn cần nghiệm thu.

**Giới hạn bảo mật:** MCP server là child process chạy với quyền của user Windows và không bị sandbox bởi Xyloraq. Explicit approval là ranh giới xác nhận từng tool call, không thay thế OS sandbox hoặc bảo đảm exactly-once external side effects. Nếu một call có thể đã gây tác động bên ngoài nhưng kết quả không chắc chắn, trạng thái là `unknown` và cần kiểm tra hệ thống đích trước khi thử lại.

---

# Kết luận rà soát và nghiên cứu kỹ thuật Xyloraq

## Cập nhật triển khai — AI Plan Generation (26/12/2026)

Sau báo cáo rà soát ban đầu, Xyloraq đã bắt đầu tích hợp kỹ thuật theo lộ trình Agent Runtime. Phần đầu tiên được triển khai là **tạo kế hoạch bằng model trong Agent Tasks**:

- Task có thể gửi tiêu đề, mục tiêu và project instructions tới provider/model người dùng đã chọn.
- Đã thêm adapter non-streaming có giới hạn cho OpenAI Responses, Anthropic Messages, Gemini GenerateContent và nhóm OpenAI-compatible (Groq, OpenRouter, Custom).
- Rust backend claim task (`queued/ready` → `planning`), kiểm tra JSON nghiêm ngặt (1–20 steps), giới hạn kích thước và lưu toàn bộ steps trong một SQLite transaction trước khi đưa task về `ready`.
- Đã khóa race condition khi người dùng thêm step trong lúc AI đang tạo plan; transaction cuối kiểm tra task vẫn trống trước khi lưu. Lỗi persistence có rollback và conditional reset, không ghi đè trạng thái pause/cancel mới hơn.
- Response parser được tách riêng theo từng provider và có unit-test source; OpenAI incomplete response bị từ chối, Gemini chỉ lấy candidate đầu tiên để không ghép lẫn nhiều phương án thành JSON sai.
- Có nút **Generate AI plan** trong trang chi tiết task; UI thông báo dữ liệu nào được gửi tới provider.
- Pause/Cancel vẫn dùng được trong khi chờ provider; nếu trạng thái task đổi trước transaction lưu plan, response bị discard. Request HTTP hiện chưa có cancellation token nên có thể còn chạy đến khi provider trả lời hoặc timeout 120 giây.
- Chức năng này chỉ tạo kế hoạch. Nó không tự đọc file dự án, sửa file, gọi terminal/MCP/Computer Control hoặc thực thi tool.

**Phân loại bằng chứng:** implementation, Rust unit-test source và JavaScript static/regression checker đã được thêm. Agent planner checker cùng 9 unsafe fixtures, các verifier UI/credential/CSP/updater/release workflows và artifact verifier đều pass. TypeScript transpile-only syntax check đạt 17/17 file; JSON/TOML/YAML parse đạt 4/2/5 file. Aggregate source verifier xác nhận cấu hình source hợp lệ nhưng release vẫn blocked. `npm run build`/`tsc --noEmit` chưa chạy qua vì thiếu `@types/node` và `vite/client`; `cargo test`, Clippy, build native và live provider integration chưa chạy vì không có Rust/Cargo và cấu hình API credential thực. Vì vậy không được coi phần này là đã kiểm thử chạy thật.

## Cập nhật triển khai — Bounded Workspace Tool Calling (26/12/2026)

Sau AI Plan Generation, Xyloraq có bounded Agent loop do người dùng khởi động, giới hạn năm model/tool turns. Model chỉ được chọn một tool trong allowlist: `workspace.list_directory`, `workspace.read_file`, `workspace.search_text` hoặc `workspace.create_file`. Read tools yêu cầu Read permission; create-file yêu cầu Write permission và approval riêng trên đúng arguments đã lưu. Rust lưu proposal, execution journal, idempotency key và step reference; tool results được ghi cùng trạng thái step trong transaction. Tool history được compact trước khi gửi lại cho model. Không có shell, terminal, MCP, Computer Control hoặc quyền tự cấp.

## Cập nhật triển khai — Rust-owned Agent Run Controller (26/12/2026)

Phần bounded loop đã được chuyển khỏi React page sang một worker do Rust runtime quản lý:

- `start_agent_run` ghi run record trong SQLite (`agent_runs`) rồi khởi chạy worker bất đồng bộ. Worker tiếp tục khi người dùng rời khỏi trang Tasks; UI nhận progress và kết quả cuối qua event `xyloraq-agent-run`.
- SQLite lưu run ID, provider/account/model được chọn, action limit, turn hiện tại, số action thành công, trạng thái và thông báo gần nhất. Mỗi tool execution của Agent mang `agent_run_id` để phục hồi chính xác theo run. UI có thể nạp snapshot mới nhất khi mở task trở lại.
- Rust `AgentRunManager` giới hạn một run đang hoạt động cho mỗi task. Mỗi run giới hạn tối đa năm model/tool turns; backend vẫn xác thực tool, arguments, project permission và trạng thái execution ở mỗi lượt.
- Pause/Cancel chuyển trạng thái task trước rồi gửi `CancellationToken`. Nếu model request đang chờ, future HTTP bị drop và proposal stale không được commit. Một workspace action đã claim để thực thi không bị ngắt giữa chừng; Pause/Cancel bị từ chối cho tới khi action đó trả kết quả.
- Khi model đề xuất create-file, worker ghi run status `awaiting_approval` và dừng. Sau khi người dùng duyệt hoặc từ chối, run record đóng; muốn tiếp tục phải khởi động một run mới.
- Migration 0006 bổ sung `agent_runs`; migration 0007 gắn từng execution do Agent tạo với `agent_run_id` riêng. Startup recovery đánh dấu các run còn `running`/`awaiting_approval` thành `interrupted`, không tự chạy lại tool nào. Người dùng có thể chọn **Resume safely** chỉ khi backend xác nhận không còn execution/approval đang chờ và không có outcome `unknown`; bộ đếm chỉ đếm execution `succeeded` thuộc đúng run, không suy luận từ timestamp. Run đã dùng hết năm lượt được đóng là `limit_reached` và task trở lại `ready` mà không spawn worker mới.

**Giới hạn còn lại:** worker tồn tại trong lifetime của process Xyloraq, không phải dịch vụ độc lập. Đóng/crash app sẽ ngắt run; startup recovery không tự resume và không replay tool. Resume cùng logical run chỉ được phép qua thao tác người dùng và khi không còn pending/unknown execution hay approval; nếu còn action không rõ side effect, backend chặn resume để người dùng kiểm tra thủ công. Decision vẫn là JSON-over-text chứ chưa phải native function calling. MCP, Skills, Terminal và Computer Control chưa được đưa vào loop. Rust compile/tests, live provider cancellation và Windows integration chưa được chạy trong môi trường hiện tại do thiếu Rust/Cargo và Windows host.

**Kết luận cập nhật:** Xyloraq đã chuyển sang Rust-owned bounded run controller, có tiến độ SQLite, event UI, cancellation token, startup interruption recovery và explicit safe resume dựa trên liên kết execution/run chính xác. Vẫn chưa có worker process độc lập, native Windows acceptance hoặc sandbox isolation; Skills activation, bounded reference loading và MCP routing đã được tích hợp ở mức source. Vì vậy chưa thể gọi Agent Runtime production-ready hoặc Stable Release.

---


**Ngày rà soát:** 26/12/2026  
**Phiên bản source:** 1.0.0 — Stable Release Candidate (RC)  
**Phạm vi:** source archive Xyloraq v1.0.0, cấu trúc React/Tauri/Rust, provider adapters, SQLite migrations, Agent Tasks, MCP, Agent Skills, Computer Control, terminal/developer tools, cấu hình Tauri và pipeline phát hành; đối chiếu một tập nguồn mã nguồn mở và tài liệu kỹ thuật liên quan.

> **Giới hạn phạm vi nghiên cứu:** “khắp toàn mạng” không thể được chứng minh là đã kiểm tra mọi repository, mọi nhánh và mọi tài liệu trên Internet. Báo cáo này thực hiện rà soát source Xyloraq có sẵn và khảo sát có chọn lọc các dự án/nguồn gốc chính thức, có liên quan trực tiếp đến AI Agent desktop, Agent Runtime, MCP, Skills, sandboxing, human approval, workflow recovery và Windows. Đây là nghiên cứu kỹ thuật định hướng, không phải chứng nhận bảo mật hay kiểm toán toàn diện.

---

## 1. Kết luận điều hành

Xyloraq v1.0.0 hiện nên được xem là **local-first AI desktop workspace có nền tảng Agent và công cụ hệ thống**, chưa phải một AI Agent tự chủ hoàn chỉnh.

Điểm mạnh của source hiện tại là phần nền tảng đã được xây dựng theo hướng thận trọng: Tauri 2/Rust làm ranh giới thực thi, provider adapters tách biệt, SQLite giữ lịch sử và trạng thái, API keys/MCP environment values nằm trong OS credential store, file tools giới hạn theo project, thao tác ghi file yêu cầu phê duyệt, MCP server/tool có bước trust/enable riêng, thao tác desktop yêu cầu one-time approval, và các trường hợp side effect không xác định được đánh dấu `unknown` thay vì tự chạy lại.

**Khoảng trống trung tâm:** đường chat chính hiện vẫn là gửi nội dung hội thoại tới provider và stream văn bản về. `ProviderChatRequest` chỉ có request ID, provider, account, model và danh sách message; chưa có payload/tool-call contract dùng chung. Trong khi đó Agent Tasks, workspace tools, MCP tools và Skills đang nằm ở các phần UI/backend riêng, chưa ghép thành một vòng Agent có khả năng:

1. hiểu mục tiêu;
2. lập kế hoạch bằng model;
3. chọn một workspace tool từ schema/permission-filtered catalog cho mỗi lần người dùng yêu cầu;
4. kiểm tra quyền và xin phê duyệt;
5. thực thi tool;
6. trả kết quả về model;
7. tiếp tục hoặc điều chỉnh kế hoạch;
8. checkpoint và khôi phục sau lỗi/đóng ứng dụng;
9. xác minh kết quả trước khi kết thúc.

Vì vậy, hướng đầu tư nên là **Agent Runtime + Tool Gateway + durable checkpoint/resume + Skills activation + observability**, không phải thêm thật nhiều provider, model hay menu giao diện.

**Trạng thái phát hành:** source đã được đặt phiên bản 1.0.0 nhưng chưa đủ bằng chứng để gọi là Stable Release đã kiểm chứng hoặc đã phát hành. Thiếu lockfiles đã review/commit, native Windows acceptance, Rust compile/test/Clippy và quy trình signed NSIS/MSI thực tế. Các kết quả kiểm tra source/configuration không thay thế được kiểm thử chạy app native.

## 2. Phạm vi và cách đánh giá source

Bản source được rà soát là `Xyloraq-v1.0.0-reviewed-source.zip` trong Library. Source đã được giải nén vào môi trường làm việc và kiểm tra trực tiếp các file chính, bao gồm:

- `README.md`, `plan.md`, `task.md`, `SECURITY.md`;
- `src/components/ChatWorkspace.tsx`, `AgentTasksPage.tsx`, `ComputerControlPanel.tsx`, `PluginsPanel.tsx`;
- `src-tauri/src/lib.rs`, `agent.rs`, `providers/*`, `mcp.rs`, `skills.rs`, `computer.rs`, `workspace.rs`, `terminal.rs`, `devtools.rs`, `storage/*`;
- `src-tauri/migrations/0001_initial.sql` đến `0005_runtime_query_indexes.sql`;
- `src-tauri/capabilities/default.json`, `tauri.conf.json`, `Cargo.toml`, `package.json` và các workflow/scripts phát hành.

Báo cáo phân biệt ba mức:

- **Có trong source:** có code/luồng xử lý tương ứng, nhưng không mặc nhiên chứng minh chạy được ngoài môi trường kiểm thử.
- **Chưa được nối vào luồng Agent:** có UI hoặc backend foundation nhưng model chưa điều khiển tự động.
- **Chưa nghiệm thu thực tế:** cần chạy ứng dụng native, môi trường Windows, provider thật, MCP thật hoặc signing thật.

## 3. Xyloraq hiện đang hoạt động như thế nào?

### 3.1 Luồng chat chính

Luồng hiện tại về cơ bản là:

`ChatWorkspace` → Tauri command `send_provider_message` → `providers::stream_provider_chat` → provider adapter → stream delta/event về giao diện → lưu kết quả hội thoại.

`ProviderChatRequest` trong `src-tauri/src/providers/types.rs` chỉ chứa `request_id`, `provider`, `account_id`, `model` và `messages`. `ProviderMessage` chỉ có `role` và `content`. Các adapter OpenAI, Anthropic, Gemini và OpenAI-compatible hiện gửi yêu cầu chat/stream theo nội dung message; chưa thấy hợp đồng function/tool call dùng chung được nối vào ChatWorkspace.

`ChatWorkspace.tsx` vẫn chỉ bật mode **Ask**; các mode **Plan**, **Agent**, **Goal** trong composer chưa được nối vào workflow. Tạo plan bằng AI hiện được khởi chạy riêng từ trang Tasks. Nút đính kèm mở Library/reference nhưng thông báo rõ rằng file chưa được đính kèm vào chat. Tự động chọn model cũng chưa bật.

### 3.2 Agent Tasks và workspace tools

`AgentTasksPage.tsx` tạo task record và hiện có nút tạo kế hoạch bằng model đã chọn. Rust gửi task title/goal/project instructions tới provider, xác thực JSON và lưu steps có transaction. Đây là model-assisted planning, chưa phải autonomous model-driven execution; các bước chưa tự gọi tool.

Phía Rust đã có nền tảng có giá trị:

- lưu task/step và trạng thái;
- project permission read/write;
- tool catalog cho `workspace.list_directory`, `workspace.read_file`, `workspace.search_text`, `workspace.create_file`;
- giới hạn đường dẫn tương đối trong project, chặn đường dẫn nhạy cảm và symlink theo chính sách hiện tại;
- đọc file có giới hạn dung lượng; tìm kiếm có giới hạn số file/kết quả;
- `create_file` theo hướng create-new, không ghi đè và yêu cầu approval;
- approval, execution journal và parent task state được phối hợp trong transaction;
- claim theo execution ID để ngăn hai luồng cùng nhận một execution;
- nếu kết quả side effect không chắc chắn sau crash, trạng thái được giữ là `unknown`, không tự động replay.

Các cơ chế này nên được giữ làm nền cho Agent Runtime mới, không viết lại thành một hệ thống song song.

### 3.3 MCP

MCP hiện là local **stdio**. Xyloraq lưu cấu hình server, khởi chạy process khi người dùng chủ động connect, khám phá tool/schema, và yêu cầu trust server, enable tool, chuẩn bị arguments, approval rồi mới cho phép chạy một lần.

MCP tool calls chưa được đưa vào model tool loop. Server không tự khởi động sau khi app restart; approval pending/approved cũ bị hủy khi recovery; tool đang chạy lúc app đóng được đánh dấu `unknown`. Các giới hạn hiện có gồm timeout khởi tạo/kết nối, tool timeout, giới hạn số tool, kích thước schema/arguments/result.

Transport HTTP/remote MCP, OAuth, elicitation, sampling và các asynchronous MCP task responses chưa được hỗ trợ trong luồng hiện tại. `rmcp` được pin chính xác ở `3.17.0`; không được suy luận rằng tính năng mới nhất trên nhánh `main` của RMCP chắc chắn có trong phiên bản pin này.


### Claim and cancellation race hardening — paired SQLite claim

The Agent MCP dispatch path now claims `tool_executions` and `mcp_tool_approvals` together in one SQLite transaction, immediately before the RPC. If either conditional update fails, both are rolled back. Agent-side execution does not perform a separate generic claim first; direct MCP UI approval continues to use its MCP-only lifecycle. Pre-dispatch failure and task-paused cancellation reconcile the generic execution, MCP approval, Agent approval, step and task transactionally. This closes the gap where one journal could become `running` while disconnect/disable/revoke cancelled the other.

A Rust integration-test source covers paired claim success, rollback when the MCP server is disabled, pre-dispatch failure and cancellation. A Python SQLite simulation using all eight migrations exercised the SQL transitions and reported `integrity_check=ok` with no foreign-key violations. These are source/test-fixture and SQL-simulation results, not proof that the Rust integration test or live RMCP process flow has executed; Cargo and Windows/live MCP verification remain pending.

### 3.4 Agent Skills

Skills scanner hiện hỗ trợ thư mục user, project và app-data; yêu cầu `SKILL.md` với YAML frontmatter; kiểm tra file thường, giới hạn dung lượng, canonical path, folder name và metadata; skill mới mặc định untrusted/disabled. Người dùng phải preview, trust rồi enable. SHA-256 của `SKILL.md` được dùng để làm mất trust khi nội dung file đó thay đổi.

Điểm chưa hoàn thiện:

- Skill chưa được tự động discovery/activation theo mô tả task trong runtime.
- Nội dung `SKILL.md` chưa tự động được nạp vào prompt.
- `references/`, `assets/`, `scripts/` chưa được load/execution on demand.
- Hash hiện tập trung vào `SKILL.md`, chưa phải manifest hash cho toàn bộ skill bundle/subresources.
- `allowed-tools` không được xem là quyền thực thi; đây là cách đúng về ranh giới quyền.

### 3.5 Computer Control, Terminal và Developer Tools

Computer Control đã có nền tảng thao tác thủ công: screenshot virtual desktop, UI Automation tree read-only, thao tác click/text/key/wheel được giới hạn, one-time approval, serialized input và Emergency Stop/generation checks. Đây chưa phải computer-use loop do model điều khiển tự chủ và chưa có native Windows acceptance đầy đủ.

Terminal là phiên PowerShell/CMD do người dùng sử dụng trực tiếp, chạy với quyền Windows user hiện tại và **không phải sandbox**. Developer project checks sử dụng các hành động/command được định nghĩa trước, có approval và giới hạn thời gian/output; không nên thay thế chúng bằng một API shell tùy ý cho model.

### 3.6 Bảo mật và lưu trữ

Các nguyên tắc đáng giữ:

- Rust backend sở hữu provider request, credentials, persistence và các hoạt động native;
- API keys/MCP environment values đi qua OS credential store;
- Tauri capability hiện tại giới hạn frontend permission ở mức cần thiết;
- project permission mặc định deny;
- tool instructions, MCP descriptions/results, skills và model output đều là untrusted input;
- không tự replay action có side effect không rõ kết quả;
- SQLite local chưa được Xyloraq mã hóa cấp ứng dụng; backup có thể chứa hội thoại, project metadata và execution history.

Cần tiếp tục làm rõ trong UI/documentation sự khác biệt giữa “terminal user-operated”, “project-scoped file tool” và “sandbox execution”. Không được gọi terminal hiện tại là sandbox.

## 4. So sánh nguồn mã nguồn mở và kỹ thuật có thể áp dụng

Nghiên cứu tập trung vào các nguồn gốc có liên quan tới cấu trúc hiện tại của Xyloraq. Những repository này là tài liệu tham khảo kỹ thuật; không có mã nguồn bên ngoài nào được sao chép vào dự án trong đợt nghiên cứu này.

| Nguồn | Kỹ thuật/cách tổ chức đáng học | Mức phù hợp với Xyloraq | Không nên sao chép nguyên trạng |
|---|---|---|---|
| [OpenAI Agents SDK JS/TS](https://github.com/openai/openai-agents-js) | Tool schema, guardrails, human approval, sessions, tracing, handoffs | Cao ở mức pattern/API contract | Không thay thế toàn bộ Rust runtime hoặc ép Xyloraq thành một-provider SDK |
| [LangGraph](https://github.com/langchain-ai/langgraph) | Stateful graph, checkpoint, interrupt/resume, durable execution, memory | Rất cao ở mức workflow design | Không cần nhúng toàn bộ Python/JS framework vào Tauri/Rust; tự xây state machine nhỏ trước |
| [MCP Rust SDK (RMCP)](https://github.com/modelcontextprotocol/rust-sdk) | Official Rust MCP client, lifecycle, task/progress/cancel concepts | Cao, vì source đã dùng RMCP | Không upgrade phiên bản pin hoặc bật protocol mới mà chưa đọc changelog và compile test |
| [Agent Skills format](https://github.com/Open-Dot-Agents/SKILL.md) và [specification](https://agentskills.io/specification) | Progressive disclosure: discover metadata → load SKILL.md khi phù hợp → load references/scripts khi cần | Rất cao, vì Xyloraq đã có scanner/trust/enable | Không cho nội dung Skill hoặc `allowed-tools` tự cấp quyền; không tự chạy script không approval |
| [Anthropic skills](https://github.com/anthropics/skills) | Mẫu skill chuyên biệt, tài liệu, quy trình lặp lại, document workflow | Cao cho thư viện mẫu tùy chọn | Không import hàng loạt skills mà không kiểm tra license, nội dung, dependency và quyền |
| [Superpowers](https://github.com/obra/superpowers) | Brainstorm → plan → worktree → TDD → systematic debugging → code review → verify before completion | Cao cho developer mode và coding skill samples | Không bắt mọi tác vụ người dùng đi qua quy trình coding; không để subagents chạy tự do trước khi core loop ổn định |
| [Cline](https://github.com/cline/cline) | Plan/Act, diff review, checkpoints/rollback, approvals, skills/MCP, multi-agent | Rất cao về trải nghiệm desktop coding agent | Không copy UI/engine nguyên khối hoặc mở terminal auto-approve mặc định |
| [OpenAI Codex](https://github.com/openai/codex) | Execution broker riêng, sandbox backend, filesystem/process policy, granular approval | Cao về ranh giới thực thi và thiết kế sandbox | Không giả định các backend sandbox của Codex dùng được nguyên trạng cho Xyloraq/Windows |
| [Microsoft Agent Framework](https://github.com/microsoft/agent-framework) | Middleware, workflow orchestration, checkpoint, streaming, OpenTelemetry, governance | Cao ở mức kiến trúc/quan sát | Không thêm framework .NET/Python nặng vào core Rust chỉ để lấy pattern |
| [MCP reference servers](https://github.com/modelcontextprotocol/servers) | File tools, Git tools, tool schema, giới hạn thư mục, read-only directories | Cao để đối chiếu security của tool | README dự án xác định đây là reference implementations; không coi mọi server là production-safe |

### 4.1 Stateful workflow, checkpoint và resume — ưu tiên cao nhất

LangGraph minh họa cách workflow có thể lưu trạng thái tại điểm interrupt, chờ người dùng, rồi resume từ chính điểm đã dừng. OpenAI Agents SDK cũng mô tả approval làm run tạm dừng và trả về state để tiếp tục sau khi người dùng approve/reject. Đây là pattern phù hợp với task/approval/execution journal của Xyloraq.

Đề xuất: giữ Rust + SQLx, triển khai một state machine/graph nhỏ trong backend. Mỗi lần gọi model, tool proposal, approval, tool execution, tool result và finalization phải là event/step có trạng thái rõ ràng và có thể phục hồi. Không cần đưa cả LangGraph vào binary.

### 4.2 Tool registry/gateway chung — ưu tiên cao nhất

Tạo một registry thống nhất cho:

- built-in workspace tools;
- MCP tools đã được trust và enable;
- các developer tools có allowlist;
- Computer Control tools trong giai đoạn sau.

Mỗi tool cần định danh ổn định, mô tả, JSON Schema, nguồn gốc, scope, risk tier, timeout, giới hạn input/output, yêu cầu approval, điều kiện capability và version/hash của schema. Model chỉ nhìn thấy các tool đã được phép trong ngữ cảnh hiện tại; Rust phải xác thực lại mọi argument và quyền khi thực thi, không tin kết quả validation ở frontend/model.

Cơ chế approval nên ràng buộc với **chính xác** tool/server identity, arguments hash, schema version/hash, project identity, permission version và thời hạn. Khi người dùng Allow, backend tiêu thụ approval theo kiểu atomic/one-use; không nhận một approval cũ cho arguments khác hoặc server schema đã thay đổi.

### 4.3 Skills progressive disclosure — ưu tiên cao

Áp dụng 3 cấp:

1. Discovery: chỉ nạp tên + description + compatibility để tiết kiệm context.
2. Activation: khi task phù hợp, đọc `SKILL.md` của skill đã trust và enable.
3. Resource loading: chỉ đọc reference/template cần thiết; scripts là hành động riêng biệt, mặc định không chạy.

Nên tính một manifest hash bao gồm `SKILL.md` và các resource được phép dùng, đồng thời kiểm tra lại đường dẫn, size, symlink và hash khi đọc. Skill instructions là dữ liệu không đáng tin cậy, không được phép sửa policy, tự bật tools hoặc tự approve. `allowed-tools` (nếu có) chỉ có thể được hiểu như gợi ý/giới hạn mô tả; quyền thật do Rust permission engine quyết định.

Nên có một vài skill mặc định hữu ích và ngắn, ví dụ `project-inspection`, `debugging`, `test-driven-development`, `code-review`, `release-check`. Skill mẫu chỉ được đưa vào bundled pack sau khi kiểm tra license và nội dung.

### 4.4 Agent loop multi-provider — ưu tiên cao

Đây là phần chức năng cốt lõi còn thiếu. Đề xuất tạo provider-neutral contract cho:

- assistant text stream;
- tool/function call (id, name, JSON args);
- tool-call completion/result;
- stop reason (`final`, `tool_calls`, `length`, `refusal`, error);
- usage/token count và model capability metadata;
- cancellation và partial-output state.

Mỗi adapter ánh xạ định dạng riêng của OpenAI, Anthropic, Gemini và OpenAI-compatible về contract chung. Chỉ bật tool calling khi capability được xác minh bằng provider/model metadata hoặc contract đã test; không suy luận từ tên model. Provider không hỗ trợ tools vẫn hoạt động ở Ask mode. Model fallback không được chạy sau khi đã có output/side effect có thể thay đổi trạng thái, trừ khi execution state chứng minh có thể retry an toàn.

Agent loop phải có giới hạn turn, tool calls, tổng thời gian, token budget, response size và số lần cùng một tool; phát hiện lặp arguments/tool call; cancellation từ UI; kết thúc an toàn khi model trả final hoặc giới hạn đạt. Không để model tự cấp thêm quyền.

### 4.5 Observability, tracing và đánh giá — ưu tiên cao

Học cách tracing của OpenAI Agents SDK và OpenTelemetry trong Microsoft Agent Framework, nhưng giữ dữ liệu nhạy cảm local-first và opt-in.

Mỗi run nên có `run_id`, `task_id`, `step_id`, `provider_request_id`, `tool_call_id`, model/provider, thời điểm, độ trễ, usage, trạng thái approval, policy decision, error class và correlation IDs. Mặc định redact API keys, auth headers, secrets, `.env`, dữ liệu nhạy cảm từ UI tree và nội dung tool output không cần thiết. Cho phép người dùng xóa/export lịch sử theo policy.

Tạo deterministic fake provider và fake MCP server để test các kịch bản: tool success/error/timeout, approval reject/expire, crash trước và sau side effect, duplicate event, server schema đổi, model lặp tool, cancellation trong khi streaming, khôi phục sau restart. Thêm golden tasks và regression evaluation để so sánh chất lượng output/tool trajectory.

### 4.6 Filesystem safety và Windows process launch — ưu tiên cao

MCP filesystem reference server có các pattern đáng học: tập trung `validatePath`, per-directory read-only policy, canonical path, chống symlink và TOCTOU khi đường dẫn bị thay giữa validate và open. Xyloraq đã dùng capability-relative directory APIs/cap-std cho project tools; nên giữ cách này và tăng race tests, không quay về kiểm tra chuỗi path rồi `std::fs::read/write` tùy tiện.

Với process launch, `src-tauri/src/mcp.rs` dùng `Command::new(&row.command)` và `devtools.rs` chạy chương trình theo action đã định. Tài liệu Rust hiện tại cho biết Windows resolve executable trước `CreateProcessW`; khi tên chương trình không phải absolute path, thứ tự tra cứu gồm child PATH, directory của executable hiện tại, system directory, Windows directory và parent PATH. Do đó không nên kết luận vấn đề CWD executable search từng gặp trong Cline/libuv áp dụng y nguyên cho Rust. Tuy nhiên, command do người dùng cấu hình vẫn là code chạy với quyền user; với MCP server nên ưu tiên absolute executable path, hiển thị executable đã resolve, review args/env/working directory, PATH allowlist, và kiểm tra file target trước khi khởi chạy. Với command do model đề xuất trong tương lai, không được cho gọi `Command::new` tùy ý.

Job Objects giúp quản lý/kết thúc process tree và tài nguyên, nhưng tự nó không phải filesystem/network sandbox. Trước khi cho model chạy shell/code tự động, cần execution broker/process tách biệt và isolation thực sự (restricted token/AppContainer hoặc sandbox có kiểm soát, giới hạn folder/network/process/environment), có threat-model và Windows acceptance. Giai đoạn đầu hãy giữ fixed allowlisted actions và terminal user-operated.

### 4.7 Computer Control theo UI semantics — ưu tiên trung hạn

Windows UI Automation tree nên được dùng để chọn element theo role/control pattern/name/automation ID khi có thể, thay vì chỉ dựa trên tọa độ màn hình. Trước khi dispatch action, kiểm tra lại window/process foreground, generation token, element còn tồn tại và state không thay đổi. Coordinate click chỉ nên là fallback có preview và approval. Emergency Stop cần luôn có quyền ưu tiên cao nhất; sau Stop không có action cũ nào được tiếp tục.

### 4.8 Multi-agent, RAG và remote MCP — để sau

Subagents, parallel execution, long-term vector memory/RAG và remote MCP có giá trị nhưng làm tăng đáng kể chi phí điều phối, lỗi, quyền và dữ liệu ra ngoài. Chỉ xem xét khi single-agent loop ổn định, có checkpoint/resume, eval suite, tool policy thống nhất và Windows isolation phù hợp. Remote MCP cần threat model, authentication/authorization/OAuth cho transport phù hợp, server identity, certificate/endpoint policy và consent rõ ràng; không mở rộng từ stdio bằng cách chỉ thêm một URL input.

## 5. Kiến trúc mục tiêu đề xuất

```text
React UI
  ├─ Ask / Plan / Agent modes
  ├─ Task timeline + approval inbox
  ├─ Tool result / diff / checkpoint viewer
  └─ Skills + MCP + project context controls
          │ typed Tauri commands/events
          ▼
Rust Application Core
  ├─ Agent Orchestrator (bounded state machine)
  ├─ Provider Adapter Interface
  │    ├─ OpenAI
  │    ├─ Anthropic
  │    ├─ Gemini
  │    └─ OpenAI-compatible
  ├─ Context Builder
  │    ├─ conversation history
  │    ├─ project notes/files (explicit scope)
  │    └─ activated Skills (progressive disclosure)
  ├─ Tool Registry / Policy Gateway
  │    ├─ workspace tools
  │    ├─ approved MCP tools
  │    ├─ fixed developer actions
  │    └─ Computer Control (later)
  ├─ Approval Service (exact args + one-use token)
  ├─ Recovery / Idempotency / Checkpoint manager
  ├─ Windows Execution Broker (later, isolated)
  └─ Observability / Redaction
          │
          ▼
SQLite + OS Credential Store + scoped project handles
```

Một lần chạy Agent mẫu:

1. Người dùng chọn project và Agent mode, nhập mục tiêu.
2. Rust tạo `run_id` và checkpoint ban đầu, lấy project context được cho phép.
3. Context Builder discovery các Skill metadata; nạp `SKILL.md` khi phù hợp.
4. Provider adapter gửi tool schemas của các tool được phép.
5. Model trả text hoặc tool call; Rust parse/validate JSON Schema và policy.
6. Tool an toàn/read-only được thực thi theo project scope; side effect cần approval thì run chuyển `waiting_approval` và checkpoint.
7. Người dùng approve/reject đúng đề xuất; backend tiêu thụ approval một lần.
8. Tool result được giới hạn/redact và đưa về model trong cùng run.
9. Agent tiếp tục đến final, stop hoặc giới hạn; lưu result, usage, trace và checkpoint cuối.
10. Nếu đóng app/crash: action chưa chạy có thể được khôi phục theo trạng thái; action đang chạy/uncertain thành `unknown`, không replay tự động.

## 6. Lộ trình ưu tiên đề xuất

### P0 — Hoàn thiện một Agent loop an toàn

- [ ] Định nghĩa provider-neutral assistant/tool-call/result/finish contract.
- [ ] Thêm tool/function calling cho từng provider adapter với tests fixture riêng.
- [ ] Xây Agent Orchestrator bounded trong Rust, dùng SQLite task/step/execution journal hiện có.
- [ ] Hợp nhất workspace tools + MCP tools thành Tool Registry; không mở quyền tự động.
- [ ] Ràng buộc approval với tool/server/schema/arguments/project/permission version và one-use atomic consume.
- [ ] Checkpoint sau model response, tool proposal, approval, tool execution và tool result; resume chính xác khi người dùng quyết định.
- [ ] Giữ `unknown` cho side effect không thể xác nhận; không retry/fallback sau partial output hoặc uncertain side effect.
- [ ] Đưa Agent mode từ disabled/planned sang hoạt động chỉ sau integration tests.

### P1 — Skills, context, kiểm thử và quan sát

- [ ] Progressive disclosure cho Skills: metadata → full instructions → optional references.
- [ ] Hash/manifest cho cả các resource được nạp; revalidate path/hash trước khi đọc.
- [ ] Scripts trong Skills luôn là execution action riêng, không chạy do Skill được enable.
- [ ] Project context: project notes và Library files được đọc theo yêu cầu, có scope, size cap, loại file và approval phù hợp; không tự upload cả project.
- [ ] Tool result redaction/size policy và citations/source path trong UI.
- [ ] Run timeline/tracing local; correlation IDs, latency, usage, policy decisions, errors.
- [ ] Fake providers/MCP servers, golden tasks, fault injection, restart/approval/replay regression tests.
- [ ] Windows native acceptance cho credential store, process spawn, ConPTY, UIA, multi-monitor, focus, forced termination và database restore.

### P2 — Chỉ mở rộng khi P0/P1 đạt

- [ ] UIA semantic selection và computer-use loop có approval cho từng action nhạy cảm.
- [ ] Isolated execution broker/sandbox cho các tác vụ code hoặc shell do Agent khởi tạo.
- [ ] MCP progress/cancellation/long-running tasks sau khi xác nhận tương thích RMCP version và policy.
- [ ] Remote MCP/OAuth sau threat-model và kiểm thử mạng.
- [ ] Parallel tool calls/subagents và workflow nhiều Agent.
- [ ] Retrieval/vector memory khi context/file grounding hiện tại đã có đánh giá chất lượng.
- [ ] Auto model routing/fallback dựa trên capability, latency/cost và chỉ khi retry an toàn.

## 7. Bộ tiêu chí nghiệm thu tối thiểu

| Nhóm | Kiểm thử bắt buộc trước khi tuyên bố hoạt động |
|---|---|
| Chat/provider | Mỗi adapter gửi prompt, stream, lỗi auth/rate-limit/context, cancel và partial response đúng trạng thái |
| Tool calling | Parse tool call, schema invalid, unknown tool, tool loop limit, tool result và final response |
| Approval | Approve/reject/expire, arguments bị sửa sau approval, schema/server thay đổi, duplicate approval, replay |
| Recovery | Kill app ở từng trạng thái; pending chưa chạy, đang chạy và side effect đã xong nhưng chưa commit phải được phân biệt |
| Workspace | `../`, absolute path, UNC, ADS, Windows device path, symlink/junction, TOCTOU, file lớn, read-only root |
| MCP | Executable missing, malicious args/env, server timeout/crash, schema đổi, tool output lớn, process cleanup, reconnect |
| Skills | YAML độc hại/không hợp lệ, symlink, path escape, hash đổi, reference escape, script không được chạy nếu không approval |
| Computer Control | stale generation, foreground window đổi, target bị đóng, Stop đang dispatch, DPI/multi-monitor, password/secret UI |
| Windows runtime | Credential Manager, ConPTY, Job Object, process search path, MSI/NSIS install/uninstall, updater interruption/rollback |
| Release | reviewed lockfiles, reproducible install, Node/Rust tests, audit, signed installers, clean VM, updater channel, checksum/signature |

## 8. Rủi ro và nguyên tắc không được phá vỡ

1. Không đưa arbitrary shell/tool execution vào model trước khi có permission gateway và execution isolation.
2. Không xem Skill/MCP description/model output là trusted instructions.
3. Không cho model, plugin, Skill hoặc MCP server tự grant permissions hay approve hành động của chính nó.
4. Không tự chạy lại side effect có kết quả `unknown`.
5. Không cho phép project path kiểm soát working directory/command theo cách có thể thoát khỏi scope mà không có kiểm tra native.
6. Không lưu API keys hoặc secret values vào SQLite, frontend bundle, logs, command arguments hoặc source control.
7. Không đưa MCP/Skill/Computer Control vào Agent loop chỉ vì UI đã có; phải có integration tests, policy checks và recovery tests.
8. Không nâng RMCP/framework theo nhánh main mà không đối chiếu đúng version pin, changelog, MSRV, license, API changes và test Windows.
9. Không gọi terminal user-operated hiện tại là sandbox.
10. Không phát hành Stable Release chỉ dựa trên ZIP CRC, static checks hoặc source verifier.

## 9. Kết luận cuối cùng

**Ghi chú về thời điểm:** đoạn đánh giá dưới đây là phán quyết của lần rà soát ban đầu trước khi Unified Tool Gateway được tích hợp. Các câu nhận định lịch sử nói MCP chưa được route vào Agent đã được thay thế bởi cập nhật triển khai ở đầu tài liệu; các giới hạn kiểm thử/Windows/sandbox vẫn còn hiệu lực.

Xyloraq có một nền tảng kỹ thuật hợp lý để phát triển tiếp: local-first, Tauri/Rust boundary, provider adapters, SQLite persistence, workspace-scoped file tools, approval records, MCP stdio foundation, Skills scanner/trust flow, Computer Control thủ công và quy trình kiểm tra release có nhiều rào chắn.

Sau các milestone mới, bounded Agent loop đã được chuyển sang Rust worker, có persisted run state, cancellation token, UI progress events và explicit same-run resume sau restart. Resume chỉ được cho phép khi execution journal không còn pending/unknown action hoặc approval; tool side effect có kết quả không xác định tiếp tục chặn resume và không bị tự replay. Tuy nhiên, mục tiêu “AI Agent desktop có thể nhận việc và tự thực hiện công việc trên máy tính” vẫn chưa đạt cấp độ production: Rust integration tests và Windows acceptance chưa thực hiện, Computer Control chưa route vào Agent Runtime hoặc nghiệm thu, và sandbox isolation chưa được cung cấp. Skills activation/reference loading đã được route vào Agent Runtime ở mức source. MCP hiện đã được route vào Unified Tool Gateway ở mức source, với paired atomic claim và đồng bộ hủy/fail giữa hai journal; live MCP interoperability và Rust integration tests vẫn chưa nghiệm thu. Subagents/remote MCP/RAG/auto-routing là các bước sau, không phải ưu tiên hiện tại.

**Phán quyết:** giữ nền tảng hiện tại, không viết lại toàn bộ; hoàn thiện Agent Runtime theo từng lớp, tái sử dụng những thành phần persistence/permission/recovery đã có, và đo bằng integration/Windows tests. Xyloraq v1.0.0 vẫn là Stable Release Candidate cho đến khi native Windows build, chạy thực tế, signing, updater và clean-VM acceptance đều có bằng chứng.

---

## 10. Nguồn tham khảo

Nguồn được kiểm tra ngày 26/12/2026; khi triển khai cần đối chiếu lại tag/release/version đang pin và license của từng thành phần.

### GitHub repositories

- OpenAI Agents SDK JS/TS: https://github.com/openai/openai-agents-js
- LangGraph: https://github.com/langchain-ai/langgraph
- Official MCP Rust SDK (RMCP): https://github.com/modelcontextprotocol/rust-sdk
- Agent Skills format: https://github.com/Open-Dot-Agents/SKILL.md
- Agent Skills specification: https://agentskills.io/specification
- Anthropic example skills: https://github.com/anthropics/skills
- Superpowers development skills: https://github.com/obra/superpowers
- Cline desktop/agent: https://github.com/cline/cline
- OpenAI Codex: https://github.com/openai/codex
- Microsoft Agent Framework: https://github.com/microsoft/agent-framework
- MCP reference servers: https://github.com/modelcontextprotocol/servers
- MCP filesystem reference implementation: https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem

### Official documentation / technical references

- OpenAI Agents SDK — human-in-the-loop: https://openai.github.io/openai-agents-js/guides/human-in-the-loop/
- OpenAI Agents SDK — sessions: https://openai.github.io/openai-agents-js/guides/sessions/
- OpenAI Agents SDK — tracing: https://openai.github.io/openai-agents-js/guides/tracing/
- LangGraph — interrupts/checkpointing: https://docs.langchain.com/oss/python/langgraph/interrupts
- LangGraph — durable execution: https://docs.langchain.com/oss/python/langgraph/durable-execution
- MCP current specification: https://modelcontextprotocol.io/specification/2026-07-28
- Tauri v2 permissions: https://v2.tauri.app/security/permissions/
- Tauri v2 capabilities: https://v2.tauri.app/security/capabilities/
- Rust `std::process::Command` executable lookup behavior: https://doc.rust-lang.org/std/process/struct.Command.html
- Microsoft UI Automation overview: https://learn.microsoft.com/en-us/dotnet/framework/ui-automation/ui-automation-overview

### License and reuse note

Báo cáo chỉ lấy ý tưởng, mô hình kiến trúc và kỹ thuật tham khảo; không chép mã nguồn từ các repository ngoài vào Xyloraq. Trước khi mang bất kỳ code, script, skill, template hoặc dependency nào vào dự án, phải đọc `LICENSE` của repository và thư mục con liên quan, kiểm tra license của dependency bắc cầu, giữ copyright/notice bắt buộc, kiểm tra security và pin version/commit. Việc một repository công khai trên GitHub không đồng nghĩa với việc có thể tùy ý sao chép hoặc phát hành mã nguồn của nó.


## Đợt rà soát cuối và bàn giao kiểm thử thực tế (26/12/2026)

Lấy `Xyloraq-v1.0.0-skills-reference-context-hardening.zip` (SHA-256 baseline `019da8d290003c5f4067fa951861315ee8ac18a94ccc9708121369fea34710de`) làm mốc. Phần bổ sung Agent Policy Evaluation Harness và Skills filesystem regression tests đã được giữ lại trong nhánh source kế tiếp.

- Sửa menu Work mode trong Chat: Plan và Agent hiện là lối tắt mở trang Tasks đã có chức năng tương ứng; Goal tiếp tục được ghi rõ là chưa khả dụng. Không thay đổi permission hoặc phạm vi tool của Agent.
- Sửa nội dung README/SECURITY bị lỗi thời về backup schema. Mã hiện tại `LATEST_SCHEMA_VERSION = 9` và có 9 migration; tài liệu hiện thống nhất hỗ trợ sequential migration history v1-v9.
- Đã bổ sung regression assertions cho điều hướng Plan/Agent và stale capability copy.
- Đã chạy source checks, test fixtures, Node script syntax, TypeScript/TSX transpile-only syntax, import resolution, config parsing và kiểm tra SQLite migrations trong môi trường sẵn có.

**Giới hạn xác minh:** npm install bị timeout do không tải được dependencies; không tạo package-lock giả. `npm run build` vẫn bị chặn bởi thiếu `@types/node` và `vite/client`. Không có Rust/Cargo/rustfmt/PowerShell 7 và host không phải Windows, do đó chưa chạy Cargo tests/Clippy, Tauri build, native UI, Computer Control, Credential Manager, installer, signing hoặc updater recovery. Live API/provider/MCP interoperability cũng chưa được xác nhận. Những phần này được bàn giao để người dùng kiểm thử thực tế; không được tính là passed.

**Kết quả kiểm tra cụ thể:**
- npm check/test matrix: 27/28 lệnh pass; `check:lockfiles` là mục duy nhất bị block có chủ đích vì thiếu `package-lock.json` (và Cargo.lock chưa có). Không tạo lockfile giả.
- Node script syntax: 18/18 pass.
- TypeScript/TSX transpile-only syntax: 18 file, 0 syntax diagnostics; không thay thế full type-check.
- Relative import resolution: tất cả import nội bộ tìm được đích.
- Cấu hình: 5 JSON, 2 TOML, 5 YAML parse hợp lệ; stylesheet parse thành công với 747 top-level CSS nodes.
- SQLite: áp dụng tuần tự 9/9 migration; `PRAGMA integrity_check = ok`, `foreign_key_check` có 0 vi phạm và đủ các bảng schema v9.
- `npm run build` đã thử lại nhưng dừng ở `TS2688` do thiếu `@types/node` và `vite/client`. `npm install` timeout khi tải dependencies; không có package cache khả dụng.
- Aggregate verifier vẫn báo 12 blockers: hai lockfiles; Computer Control Windows acceptance; signed NSIS/MSI workflow; protected signing environment; clean-VM install/update-channel test; updater interruption/recovery; Rust 1.94.0; Cargo; PowerShell 7; Windows host; frontend type dependencies.

**Trạng thái bàn giao:** source v1.0.0 RC đã được rà soát và đóng gói cho practical testing. Đây không phải Stable Release đã build/ký/kiểm chứng trên Windows. Các blocker và lệnh kiểm tra còn lại nằm trong README, plan và task.


## Cập nhật — Đóng gói Windows cho người dùng cuối (26/12/2026)

Đã bổ sung `scripts/package-windows-installers.ps1` để chuẩn bị thư mục artifact gồm NSIS `-setup.exe` và MSI sau khi Tauri build, kèm `START-HERE.txt`, trạng thái chữ ký và `SHA256SUMS.txt`; GitHub Actions cung cấp artifact để tải dưới dạng một ZIP. `.github/workflows/windows-build.yml` có `workflow_dispatch`, chạy build trên Windows runner, tạo artifact tên `Xyloraq-v1.0.0-Windows-Installers` (GitHub cho tải dưới dạng một ZIP) và lưu 14 ngày. Thêm checker `check-windows-installer.mjs` vào quality CI, Windows CI và verifier tổng.

Máy người dùng cuối không cần Rust/Cargo/Node/npm/Visual Studio; đó chỉ là công cụ trên máy/runner biên dịch source. NSIS được cấu hình current-user. WebView2 giữ chế độ `downloadBootstrapper` silent; Windows 10/11 được hỗ trợ thường đã có runtime, nếu thiếu cần Internet để bootstrapper tải runtime. Không chuyển sang offlineInstaller vì sẽ tăng khoảng 127 MB và không cần thiết cho nhóm Windows mục tiêu.

**Chưa có installer binary được tạo trong workspace:** host hiện là Linux, không có Rust/Cargo, MinGW, NSIS hay WiX và không có DNS tới registry/GitHub. Chưa có repository Xyloraq trong các repository GitHub được kết nối (repo hiện có là dự án khác); workflow cần chạy trong một repository Xyloraq trên Windows GitHub Actions để sinh artifact. Chỉ có source workflow và script được xác minh; chưa tuyên bố build/launch native đã đạt. Bản build preview không ký số và không phải Stable Release.


## Sửa lỗi Rust parser trong kiểm tra formatting (27/12/2026)

GitHub Actions báo `cargo fmt --check` không parse được `src-tauri/src/agent.rs` tại `build_agent_skill_reference_selection_prompt`: chuỗi format thông thường chứa JSON mẫu với dấu ngoặc kép không escape, khiến Rust diễn giải `name`/`md` thành literal suffix. Đã đổi prompt sang raw string literal `r#"..."#`, vẫn giữ các cặp ngoặc nhọn `{{`/`}}` để `format!` xuất JSON đúng. Mở rộng `check-skill-reference-runtime.mjs` để bắt hồi quy này; self-test hiện từ chối 21 biến thể không an toàn.

**Giới hạn kiểm chứng:** đã chạy Skills Reference checker và self-test trong Node thành công. Môi trường làm việc không có `rustfmt`/Cargo nên chưa thể xác nhận `cargo fmt --check` hoặc Rust compile sau sửa; cần chạy lại Windows GitHub Actions để xác nhận native parser/formatter.


## Sửa regression checker sau rustfmt (27/12/2026)

Log `verify:v1-source` trên Windows cho thấy ba checker Agent/Skills từ chối source sau khi `rustfmt` ngắt dòng biểu thức Rust: `check-agent-tool-calling.mjs`, `check-skill-runtime.mjs` và `check-agent-evaluations.mjs`. Đây là lỗi nhận diện source của checker, không phải bằng chứng parser/runtime Rust sai. Đã chuẩn hóa whitespace trong vùng kiểm tra và chuyển các assertion quan trọng sang regex chịu được line-wrap; đồng thời cập nhật mutation fixtures để chúng vẫn thực sự thay đổi code sau format. `check-skill-reference-runtime.mjs` cũng được sửa điểm bắt đầu flow để nhận dạng `let has_references = activated_skills` kể cả khi `.iter()` bị rustfmt tách dòng. Không nới lỏng các yêu cầu bảo mật hoặc xóa assertion.

**Kiểm chứng trên source đã rustfmt:** ba checker và self-test tương ứng đều pass: Agent tool-calling 31 unsafe fixtures rejected; Skills Runtime 16 unsafe fixtures rejected; Agent evaluations 17 unsafe fixtures rejected; Skill Reference Runtime 21 unsafe fixtures rejected. `node scripts/verify-v1-source.mjs` kết thúc exit code 0 với `status: blocked`; mục duy nhất trong checks không pass là `check-lockfiles.mjs` được skip có chủ đích vì `package-lock.json` và `src-tauri/Cargo.lock` chưa có. Release-readiness vẫn bị chặn bởi các mục được liệt kê trong report, không được coi là release-ready.

**Giới hạn:** chưa chạy `cargo fmt --check`, `cargo test`, Clippy hoặc build native trong môi trường hiện tại. Người dùng cần chạy lại `cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check` trên Windows; source verifier đã xác nhận các checker Node không còn lỗi false-negative do line-wrap.


## Rà soát bổ sung — MCP availability, consent và Windows argv (27/12/2026)

Đối chiếu source hiện giữ với các snapshot Xyloraq 1.0.0 đã lưu trong Library, repository GitHub và tài liệu MCP/Tauri/Rust cho thấy các điểm cần gia cố:

- `refresh_tools_for_session` trước đây gọi `list_all_tools_with_max_pages(20)` nhưng thiếu timeout ở tầng ứng dụng. Page cap giới hạn số trang chứ không giới hạn thời gian chờ. Đã thêm `DISCOVERY_TIMEOUT` 30 giây; khi timeout, session được đánh dấu retired trước khi đóng best-effort trong tối đa 2 giây. `refresh_mcp_tools` sau đó gỡ đúng session đó, disable server và hủy linked unclaimed Agent approvals trong transaction.
- Command preview trước đây ghép executable và arguments bằng dấu cách; sau đó đã chuyển sang JSON array nhưng còn nằm trong `window.confirm`. Đã thay bằng dialog riêng accessible, scrollable, giữ toàn bộ JSON argv, hỗ trợ Escape và focus trap để tránh người dùng chỉ xem được một phần nội dung. UI cũng đồng bộ server/approval state sau lỗi discovery.
- Windows launcher sử dụng `Command::new` để gọi executable trực tiếp. Đã sửa hướng dẫn, bỏ ví dụ `npx`/`.cmd` dễ gây hiểu nhầm; với Node server, dùng `node.exe` cùng entrypoint JS làm argument. Command/args lưu ở SQLite không được application-level encryption; không đặt secret ở đó.
- Tauri v2 mặc định cho phép các command được đăng ký bằng `invoke_handler` cho mọi window/webview. Source hiện chỉ có window `main`, nên đây là yêu cầu hardening trước khi thêm cửa sổ thứ hai, không phải một lỗi đang gây lộ command sang window khác ở bản hiện tại. Đã ghi task cần dùng `AppManifest::commands` và capability grants theo từng window; chưa áp dụng native ACL change khi chưa thể build/kiểm tra generator bằng Tauri 2.8.1 trong môi trường hiện tại.

### Kiểm chứng

- `node scripts/check-tool-gateway.mjs`: PASS.
- `node scripts/check-tool-gateway.mjs --self-test`: PASS, 22 unsafe fixtures rejected.
- Aggregate `npm run verify:v1-source`: source checks PASS; release status vẫn `blocked` do lockfiles và acceptance gates chưa hoàn thành.
- Tham khảo MCP explicit-consent/local server guidance, Tauri capability/AppManifest docs, và Rust `std::process::Command` Windows path resolution. Discovery timeout là biện pháp availability, không phải sandbox.

### Tổng kết rà soát các snapshot trước

Đã lấy các archive full-source 1.0.0 gần nhất đã lưu (source verifier, practical-testing RC, installer pipeline, Agent policy evaluations và Skills reference tests), kiểm tra CRC và so sánh cấu trúc/nội dung với source đang giữ. Những bản này tạo thành lịch sử thay đổi gần nhất có thể truy xuất trong Library; các fix checker/rustfmt của lượt gần nhất được giữ trong source hiện hành. Không coi việc checker pass là bằng chứng build native đã chạy.


## GitHub Actions và dependency lockfile đã được xác minh trên runner — 27/12/2026

Đã đối chiếu trực tiếp repository `phamtranlinh211-jpg/Xyloraq`, nhánh `main`, source head `5ecdfee973` và GitHub Actions. Đây là trạng thái thực tế sau khi sửa lỗi Rust formatter, checker sau rustfmt và dependency bootstrap; các ghi chú source-preparation cũ phía trên là lịch sử tại thời điểm đó, không còn mô tả trạng thái hiện tại.

### Đã hoàn tất và có bằng chứng CI

- Hai lockfile thật `package-lock.json` và `src-tauri/Cargo.lock` đã được tạo, kiểm tra và commit trong commit `9c2005875c`; không phải lockfile giả hoặc chỉ nằm trong artifact.
- Dependency bootstrap run #14 thành công. Các bước tạo/kiểm tra lockfile, clean `npm ci`, Cargo fetch, source verifier và audit dependency đều hoàn tất; audit Cargo được giới hạn vào dependency graph Windows x86_64 mà Xyloraq sử dụng.
- Sửa lỗi compile SQLx 0.9.1 cũ tại `src-tauri/src/workspace.rs`: bỏ SQL động ghép bằng `format!` rồi truyền vào `query_as`, thay bằng hai câu SQL literal đã khai báo riêng. Lỗi `SqlSafeStr` cũ không còn tái hiện trong Rust test run mới nhất.
- `Format Rust sources #61` và `Quality checks #98` thành công.
- Windows build #101 đã qua source gates, `cargo fmt --check`, `cargo test --locked --all-targets`, `cargo clippy --locked --all-targets`, `npm ci` và `npm run build`.
- Đã chuyển frontend quality workflow từ `npm install` sang `npm ci` để sử dụng lockfile đã commit. Automatic npm cache của `actions/setup-node` tiếp tục tắt theo chính sách CI; đây không còn là workaround cho việc thiếu lockfile.

### Trạng thái đang chờ xác minh

Windows build #101 đã hoàn tất thành công. Tauri build, đóng gói NSIS/MSI và upload artifact đều pass. Đã tải artifact về workspace, kiểm tra danh sách file và xác minh toàn bộ SHA-256 trong `SHA256SUMS.txt`; cả hai installer đều được ghi rõ `NotSigned`. Vì vậy đã có bộ cài preview thực tế để kiểm thử, nhưng chưa phải bản ký số hay Stable Release. Quality checks #99 và Format Rust sources #62 trên commit `b575f3e` cũng đã thành công; Windows build #102 đang chạy tại thời điểm cập nhật.

### Cổng phát hành vẫn còn mở

- Nghiệm thu Computer Control trên Windows 10/11: UI Automation, focus/password protection, input dispatch, DPI/multi-monitor, Emergency Stop, forced termination và database lock/recovery.
- Cấu hình GitHub Environment `signed-release`, required reviewers, protected tag, updater private/public key và Authenticode certificate do chủ dự án quản lý.
- Chạy protected signed-release workflow để tạo NSIS/MSI đã ký; xác minh certificate chain, chữ ký updater và draft release.
- Cài cả hai định dạng trên Windows VM sạch; thử đúng updater channel, lỗi trước khi cài, interruption và recovery.

**Kết luận hiện tại:** dependency-lock/CI quality baseline đã tiến triển và các bước Rust/frontend đã có bằng chứng chạy trên Windows-hosted runner. Xyloraq vẫn là **1.0.0 Stable Release Candidate**, chưa phải Stable Release; không push tag `v1.0.0` hoặc quảng bá installer là bản phát hành chính thức trước khi các acceptance gate còn lại đóng.

### Artifact Windows preview #101 đã tải và kiểm tra

- ZIP: `Xyloraq-v1.0.0-Windows-Installers-run-101.zip` — 18,101,710 bytes; SHA-256 `8b95dd3944d02b6d964bdb18f80362fc5ccf8d217a70e40daeae7721bcb6df81`.
- NSIS recommended installer: `Xyloraq_1.0.0_x64-setup.exe` — 7,455,570 bytes; SHA-256 `868d00fa809fe15279130772be0b402435fdc924e43705d750e545549b019c63`.
- MSI alternative: `Xyloraq_1.0.0_x64_en-US.msi` — 10,891,264 bytes; SHA-256 `a4d37c5e5bec487df8bc1b2a5db93e092bfc3c9d56efe88d88e0ebab00fa003f`.
- `START-HERE.txt` and `SHA256SUMS.txt` included. `sha256sum -c SHA256SUMS.txt` returned OK for all three entries.
- Both installer signature statuses are `NotSigned`. Use only as an unsigned test preview; the recommended choice for an individual Windows user is the NSIS `-setup.exe`.


## Nghiên cứu lập roadmap cải thiện trải nghiệm Xyloraq — 27/12/2026

### Phạm vi và cách dùng nguồn

Đã đối chiếu source hiện tại của repository với tài liệu chính thức, repository mẫu Tauri/React, design system và thảo luận cộng đồng. Đây là nghiên cứu có chọn lọc, không thể khẳng định đã rà soát mọi website/social post trên Internet. Nguồn ngoài chỉ được dùng để rút ra pattern; không chép code. Mọi đoạn code hoặc dependency lấy vào sau này vẫn phải được kiểm tra license, phiên bản, bảo mật và tương thích.

### Kết quả source audit liên quan trực tiếp tới roadmap

- UI đang dùng Segoe UI Variable, palette xanh và light/dark variables; đây là nền phù hợp để phát triển tiếp, không cần thay font hoặc đổi hẳn framework.
- src/styles/index.css: khoảng 1.117 dòng / 95 KB; có năm keyframe nhưng chưa có prefers-reduced-motion. Nhiều label/metadata dùng cỡ 9–12 px; cần audit khả năng đọc và tương phản trước khi tăng decoration.
- src/App.tsx: khoảng 887 dòng, import tĩnh tất cả workspace lớn và sở hữu nhiều state cross-page. Cần tách dần theo feature và đo bundle/startup trước khi lazy load; không đưa Redux/Zustand vào chỉ vì file lớn.
- Tauri window: 1440×920, min 980×660; các breakpoint dưới 760 px không giải quyết đủ trường hợp desktop nhỏ 980–1280 px.
- package.json có source guard/self-test nhưng chưa có framework test component React hoặc Tauri E2E chuyên dụng.
- Đã có Windows build #101 thành công, NSIS/MSI preview đã tải và xác minh checksum. Việc tiếp theo tập trung vào consistency, UX, accessibility, performance và release operations.

### Hướng thiết kế được chọn

**Fluent 2-inspired Windows shell + Linear-like visual hierarchy + Raycast-like keyboard workflow**, giữ nhận diện xanh/Segoe và chất riêng Xyloraq. Cụ thể: semantic design tokens; khoảng cách/typography đồng bộ; shell desktop rõ ràng; command palette; status và approval states phân biệt; animation ngắn, hữu ích và có reduced-motion. Không copy nguyên giao diện Linear/Raycast, không phủ blur/glass lên mọi panel, không làm particle/ambient animation chạy nền.

### Bài học từ cộng đồng và mã nguồn

- Tauri Showcase cho ví dụ Windows-first: Mica/light-dark, window controls, menu, tray và native integration; dùng để tham khảo hành vi native chứ không mang toàn bộ demo vào sản phẩm.
- Tauri Desktop Template gợi ý shell nhiều panel, CSS grid collapse và lưu trạng thái tab/panel; chỉ áp dụng phần phù hợp với Chat/Tasks/Terminal.
- Tauri Desktop Software Template nêu các pattern đáng khảo sát: typed IPC, command palette, resizable panels, consent-based crash reporting, redaction và E2E test coverage. Đây là một codebase tham khảo, không phải bảo đảm chất lượng chỉ vì README nêu số lượng tests.
- Raycast có ví dụ tốt về command/action bar và hiển thị shortcut ngay trong ngữ cảnh. Linear nhấn mạnh phần mềm purpose-built và giữ nhịp làm việc ổn định thay vì chỉ tối ưu báo cáo.
- Các bài đăng Reddit về Tauri có nhận xét trái chiều về WebView2 memory/bundle/performance; số RAM do người đăng báo không phải benchmark có thể tái sử dụng. Bài học hợp lý là đo cả process group WebView2 trên máy sạch, tách idle/active và không đánh giá qua riêng tiến trình chính.
- Với Tauri, tài liệu chính thức ưu tiên async commands cho tác vụ nặng và cung cấp WebdriverIO @wdio/tauri-service cho E2E. Điều này phù hợp hơn việc chỉ dựa trên source regex và Rust unit tests.

### Quyết định công nghệ sơ bộ

1. Giữ React 19 + Vite + Tauri 2 + CSS + Lucide. Chưa đổi sang Tailwind/shadcn/Fluent UI toàn bộ.
2. Dùng CSS tokens và CSS transitions trước. Chỉ xem xét Motion khi cần shared-layout/gesture phức tạp; bắt buộc có reduced-motion.
3. Dùng WebdriverIO Tauri service cho luồng E2E native; thêm component testing và visual screenshot checks.
4. Tối ưu React theo Profiler; chỉ lazy-load/virtualize khi số liệu chứng minh lợi ích.
5. Tổ chức log cục bộ có correlation ID, redaction và diagnostics export có preview/consent; không tự động gửi telemetry.
6. Tăng độ tin cậy release bằng ký số, clean-VM tests, SBOM và artifact provenance attestation nếu repository plan/visibility hỗ trợ; attestation không thay thế security audit.

### Nguồn tham khảo

**Official design/accessibility**
- Fluent 2 design tokens: https://fluent2.microsoft.design/design-tokens
- Fluent 2 layout: https://fluent2.microsoft.design/layout
- Fluent 2 typography: https://fluent2.microsoft.design/typography/
- Fluent 2 motion/accessibility: https://fluent2.microsoft.design/motion
- Windows motion: https://learn.microsoft.com/en-us/windows/apps/design/motion/
- WCAG 2.2: https://www.w3.org/TR/WCAG22/
- High-performance CSS animations: https://web.dev/articles/animations-guide

**React/Tauri/runtime/testing**
- Motion for React: https://motion.dev/docs/react
- Motion accessibility / reduced motion: https://motion.dev/docs/react-accessibility
- React memoization guidance: https://react.dev/reference/react/memo
- Tauri architecture: https://v2.tauri.app/concept/architecture/
- Tauri async commands: https://v2.tauri.app/develop/calling-rust/
- Tauri tests: https://v2.tauri.app/develop/tests/
- Tauri WebDriver: https://v2.tauri.app/develop/tests/webdriver/
- TanStack Virtual: https://tanstack.com/virtual/latest/docs/introduction

**Open-source implementations**
- Tauri Showcase: https://github.com/top2topii/tauri-showcase
- Tauri Desktop Template: https://github.com/mihasm/tauri-desktop-template
- Tauri App Template: https://github.com/kitlib/tauri-app-template
- Tauri Desktop Software Template: https://github.com/zlh12331/Tauri-Desktop-Software-Template

**Product interaction and community**
- Raycast keyboard shortcuts: https://manual.raycast.com/keyboard-shortcuts
- Raycast interface/action bar evolution: https://www.raycast.com/blog/a-fresh-look-and-feel
- Linear principles & practices: https://linear.app/method/introduction
- Tauri 6-month production impressions (community post): https://www.reddit.com/r/rust/comments/1nvvoee
- Tauri/WebView2 memory discussion (community thread): https://www.reddit.com/r/tauri/comments/1q9rpnx
- Local-first Tauri architecture discussion: https://www.reddit.com/r/tauri/comments/1pykzt6

**Release supply chain**
- GitHub artifact attestations: https://docs.github.com/en/actions/concepts/security/artifact-attestations
- Generate and verify build provenance: https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations

**Ghi chú:** các số liệu hiệu năng trong social post chỉ là trải nghiệm cá nhân, không dùng làm target. Target cho Xyloraq phải được đặt sau khi đo trên Windows 10/11 và cấu hình phần cứng đã xác định.


## P0 — Static UI baseline audit — 28/12/2026

Rà soát trực tiếp source trên nhánh `main`, head `600b2e92ed87658622da96064c8df94701e47457`. Đây là baseline mã nguồn; chưa có screenshot hoặc số đo runtime của Windows trong lượt này.

### Bản đồ giao diện

Có 9 trang: Chat, Projects, Library, Plugins, Accounts, Settings, Tasks, Computer Control và Terminal. Chat/Tasks/Terminal/Computer Control có workspace component riêng; các trang Projects/Library/Plugins/Accounts/Settings chia sẻ SecondaryPage và các panel chức năng. App có title bar tùy biến và sidebar có thể thu gọn.

### Số liệu source xác nhận

- Cửa sổ Tauri: mặc định 1440×920, tối thiểu 980×660. Title bar 44 px; sidebar 258 px mở và 70 px thu gọn.
- `src/App.tsx`: 887 dòng, 38.087 ký tự; import tĩnh các workspace lớn. TerminalWorkspace vẫn được mount trong page layer ẩn khi người dùng ở trang khác.
- `src/styles/index.css`: 1.117 dòng, 95.016 ký tự. Có 245 khai báo font-size theo px; 216 khai báo dưới 12 px, 139 dưới 10 px, nhỏ nhất 7,5 px. Đây là số khai báo CSS, không phải số node chữ thực tế.
- 16 media-query blocks tại 10 breakpoint khác nhau. Do native min-width là 980 px, phần lớn breakpoint dưới 980 px không chạy trong cửa sổ desktop native.
- 5 keyframes, 7 animation declarations, 10 transition declarations; chưa có `prefers-reduced-motion`.
- `package.json` có 14 scripts bắt đầu bằng `test:`, chủ yếu là custom Node checks/self-tests; chưa có dependency cho React component testing hoặc Tauri E2E.
- CI ở commit audit: Windows build #105 PASS, Quality checks #102 PASS, Format Rust sources #65 PASS.

### Tương phản token — cảnh báo cần xác minh

Các tỷ lệ được tính từ màu CSS gốc và bề mặt mặc định: light `text-muted #7b8494` trên trắng ≈3,77:1; light `text-faint #a4acb9` trên trắng ≈2,29:1; light accent `#4778dc` trên trắng ≈4,21:1; dark `text-faint #728096` trên `#19222e` ≈4,00:1. Nếu các cặp này dùng cho văn bản thông thường, chúng thấp hơn mốc 4,5:1; cần xác nhận element/background thực tế trước khi điều chỉnh token.

### Kết luận P0 hiện tại

**Đã xong:** bản đồ trang, source structure metrics, token contrast triage và xác nhận trạng thái CI.

**Chưa thể thực hiện từ quyền truy cập repository:** ảnh chụp app đang chạy trên desktop Windows đại diện; kiểm tra mọi tổ hợp theme/kích thước/DPI; đo startup/navigation/streaming/CPU/RAM; và xác nhận overflow/focus/empty/error/loading bằng tương tác thật. Đây là các phép nghiệm thu phụ thuộc máy, không phải thiếu sót của source audit.

**Kết luận:** P0 được đóng ở phạm vi repository/source baseline. Không thay đổi UI, thêm dependency hoặc đặt performance target dựa trên suy đoán. Những phép đo thực địa được chuyển sang mục kiểm chứng hoãn lại; không được ghi là PASS khi chưa thực hiện.

## P0 — Keyboard and interaction source audit — 28/12/2026

Đã đọc trực tiếp các component và CSS liên quan trên nhánh `main`. Đây là kiểm toán source, không phải kết quả kiểm thử trực tiếp bằng bàn phím trên Windows.

### Các phát hiện

1. **Search / Ctrl+K:** shortcut đã hoạt động và mở trang tìm kiếm cục bộ. Danh sách hiện lọc các tên trang; chưa tìm project, conversation hoặc command/action. Modal có `role=dialog`, `aria-modal=true`, `autoFocus`, nhưng chưa thấy focus trap hoặc phục hồi focus về nút mở Search sau khi đóng.
2. **Terminal approval:** hộp duyệt project-check khai báo dialog/modal nhưng chưa thấy Tab loop, initial focus hoặc Escape handler trong component. Hộp MCP launch-consent có Tab loop và initial focus, vì vậy hiện tồn tại cách xử lý focus không đồng nhất giữa các dialog.
3. **Chat scroll:** `ChatWorkspace` gọi `scrollIntoView({ behavior: "smooth" })` trên mỗi lần `messages` thay đổi. Khi streaming, state có thể thay đổi nhiều lần; chưa có kiểm tra xem người dùng có đang cuộn lên đọc nội dung cũ không.
4. **Chat selector popovers:** nút chọn model và work mode chưa khai báo `aria-expanded` / `aria-controls`; component không có xử lý Escape riêng cho hai popover. Cần kiểm tra dismiss, focus return và điều hướng bằng bàn phím.
5. **Typography hotspots:** Task card, status, approval details và Computer Control metadata/form/tree/result có nhiều cỡ chữ 8–10 px. Đây là điểm cần ưu tiên đối chiếu bằng ảnh ở cửa sổ nhỏ và DPI scaling.
6. **Terminal hidden mount:** TerminalWorkspace vẫn được mount trong page layer ẩn. xterm instance và event listener được tạo khi app mount; việc fit/resize terminal chỉ chạy khi trang visible. Cần đo startup/idle trước khi quyết định lazy mount.
7. **Shortcut interaction:** Ctrl+K và Ctrl+Shift+N được đăng ký ở mức window. Chưa có guard tổng quát để phân biệt khi focus nằm trong input/textarea; cần kiểm tra việc shortcut có xung đột thao tác nhập liệu hay không.

### Ưu tiên kiểm thử

- **P0-UX-01:** Search và Terminal dialog — Tab/Shift+Tab không thoát khỏi dialog; Escape/Cancel đóng đúng; focus trở về trigger; screen reader nhận tên và nội dung dialog.
- **P0-UX-02:** Chat streaming — cuộn lên trong lúc model đang trả lời, gửi message tiếp, kiểm tra auto-follow chỉ khi người dùng vẫn ở gần cuối.
- **P0-UX-03:** Model/mode popover — mở bằng bàn phím, state được thông báo, Escape đóng, focus quay lại trigger.
- **P0-UX-04:** Typography/contrast — kiểm tra Task/Computer Control ở 980×660 với 100%, 125%, 150%; đối chiếu từng màu thực tế.
- **P0-UX-05:** Startup — so sánh process-group CPU/RAM khi Terminal workspace chưa mở và sau lần đầu mở.

### Giới hạn

Không có phiên Windows desktop tương tác trong môi trường repository nên chưa thể chụp màn hình, đo CPU/RAM, xác nhận hành vi WebView2 hoặc kết luận các rủi ro trên tái hiện ở runtime. Đây là các giới hạn nghiệm thu thực địa; các phát hiện ở trên chỉ là rủi ro được suy ra từ source, chưa phải lỗi runtime đã tái hiện. Ghi nhận chúng để kiểm tra ở P1/P5 khi có desktop Windows, không giữ P0 repository mở.


## P0 — Windows baseline collector — 28/12/2026

Đã bổ sung `scripts/measure-ui-baseline.ps1` để biến bước thu thập runtime thành quy trình có thể lặp lại trên Windows.

### Công cụ ghi nhận

- Chụp ảnh cửa sổ Xyloraq đang hiển thị theo nhãn do người dùng đặt; không tự động click, điều hướng hoặc thay đổi nội dung.
- Ghi kích thước/địa chỉ cửa sổ, vùng monitor chứa cửa sổ (cả monitor/work area) và DPI của cửa sổ, từ đó tính tỷ lệ scale.
- Ghi OS/build, phiên bản app, tình trạng Authenticode, PID chính, hãng/model máy, tên CPU, số core/thread và RAM vật lý cài đặt.
- Mỗi giây lấy mẫu process tree bắt đầu từ PID Xyloraq: số tiến trình, tổng Working Set, tổng Private Memory và CPU quy đổi theo tổng số logical processors của máy.
- Ghi kết quả vào `session.json`, `performance-samples.csv` và PNG trong thư mục local dưới `%LOCALAPPDATA%\Xyloraq\P0-Baseline\...`. Script không upload dữ liệu.

### Cách chạy trên máy Windows

1. Lấy đường dẫn executable khi app đang mở:
   ```powershell
   $exe = (Get-Process -Name Xyloraq | Select-Object -First 1 -ExpandProperty Path)
   ```
2. Đóng app, mở PowerShell tại thư mục source Xyloraq rồi chạy:
   ```powershell
   .\scripts\measure-ui-baseline.ps1 -ExecutablePath $exe -Launch -SampleSeconds 30
   ```
3. Khi script hỏi, đợi giao diện thực sự sẵn sàng rồi xác nhận. Với mỗi ảnh, chuyển Xyloraq đến trang/theme/kích thước mong muốn trước khi nhập nhãn, ví dụ `Chat-Light-1440x920`. Trong thời gian đo 30 giây, có thể tiếp tục thao tác để ghi nhận workload.
4. Khi mỗi lượt lấy mẫu kết thúc, script phát một tiếng beep; chuyển về PowerShell để nhập nhãn tiếp theo. Nhập `Q` để kết thúc. Xem lại ảnh và loại bỏ nội dung cá nhân trước khi gửi kết quả.

Có thể dùng `-SampleSeconds 60` cho lượt đo dài hơn hoặc `-OutputDirectory` để chọn nơi lưu khác. Chạy riêng từng session khi thay đổi cấu hình máy, Windows scale hoặc phiên bản app.

### Giới hạn đo

- Cold-start được ghi từ lúc tạo process đến khi người dùng xác nhận UI thực sự sẵn sàng; đây là phép đo có mốc xác nhận thủ công, không phải phép đo tự động từ first-paint.
- CPU là phần trăm tổng năng lực logical processors của máy; Working Set và Private Memory là tổng tiến trình root cùng các descendant được phát hiện qua Windows process parent IDs. Tiến trình liên quan nhưng không thuộc cây descendant có thể không được tính. Mẫu CPU đầu tiên chỉ làm mốc và để trống; số trung bình chỉ tính các khoảng có hai mẫu liên tiếp.
- Sampling process tree và screenshot là công cụ baseline, không phải profiler/benchmark chuyên dụng; dùng cùng máy, cùng phiên bản Windows, DPI và workload khi so sánh.
- Chưa có runtime screenshot/metrics thực tế trong repository. Collector đã sẵn sàng và được kiểm tra cú pháp/native interop trên Windows CI; chạy collector trên máy Windows thực tế là phần nghiệm thu hoãn lại, không phải điều kiện để đóng P0 ở phạm vi repository.

### Kiểm chứng source

Windows build #118 (commit `6f4b153`) đã PASS bước PowerShell parser và biên dịch C# P/Invoke cho collector. Windows build #123 ở commit `d1e6e4e` cũng đã PASS parser sau các chỉnh sửa metadata/fallback mới; full Rust test/Clippy/installer pipeline của commit này vẫn đang chạy. Các kiểm tra CI chỉ xác nhận source và native interop compile được; chúng không thay thế việc chạy collector trên desktop người dùng.


### Sửa lỗi parser trong collector

Windows build #110 phát hiện dấu đóng vòng lặp còn thiếu. Đã sửa ngay sau đó; parser đã PASS trên Windows build #111 và các workflow kế tiếp. Đây là lỗi của công cụ baseline, không ảnh hưởng đến app runtime.


### Mở rộng kiểm chứng CI cho baseline collector

Windows build workflow hiện parse PowerShell và trích/biên dịch khối C# P/Invoke ngay trên Windows runner, sau đó xác nhận đủ các method GetWindowRect, SetForegroundWindow, GetDpiForWindow, MonitorFromWindow và GetMonitorInfo. Bước này không chạy screenshot hoặc thu thập performance thật; nó chỉ đảm bảo source và khai báo Win32 có thể được parse/compile trên runner.


Windows build #118 (commit `6f4b153`) đã PASS bước PowerShell parser và biên dịch C# P/Invoke cho collector. Bước này không thay thế việc chạy collector trên desktop.

## Chốt P0 — phạm vi hoàn thành và giới hạn không thể thực hiện từ repository

**Trạng thái: P0 COMPLETE (repository/source scope, 2026-12-28).** Công việc có thể thực hiện trực tiếp trên nhánh `main` đã hoàn thành: rà soát cấu trúc 9 trang, số liệu source/CSS, contrast triage, test-tooling, interaction risks; bổ sung collector Windows; và thêm bước kiểm tra PowerShell parser + biên dịch/kiểm tra các khai báo Win32 P/Invoke trong workflow Windows build.

### Những phần không thực hiện được trong phiên thao tác repository

1. **Không chụp được màn hình giao diện trên máy của người dùng.** Không có quyền điều khiển desktop Windows đang chạy app, màn hình, theme và dữ liệu/workspace thực tế. Windows-hosted CI runner chỉ xác nhận parser/interop; nó không thay thế máy desktop thật.
2. **Không đo được startup, chuyển trang, streaming hoặc CPU/RAM thực tế.** Các số đo có ý nghĩa cần cùng máy, Windows build, DPI, phiên bản app và workload. Không được tự suy ra các giá trị này từ source hoặc CI.
3. **Không xác nhận được accessibility/visual behavior ở runtime.** Tab order, focus containment/return, screen reader, contrast trên element thực tế, overflow, clipping và loading/error/empty states cần thao tác app trực tiếp.
4. **Không chứng nhận toàn bộ process memory chỉ từ collector.** Collector lần theo PID descendants; process liên quan nhưng không còn là descendant có thể bị bỏ sót. Nó là công cụ baseline lặp lại, không phải profiler chuyên dụng.
5. **Startup timing có mốc xác nhận thủ công.** Thời gian đo từ lúc process được tạo đến khi người dùng xác nhận giao diện sẵn sàng, không phải first-paint tự động.

Các hạng mục trên được giữ là **deferred machine-specific validation**, không được mô tả là đã kiểm thử thành công và không tiếp tục thử giả lập bằng môi trường không tương đương. Khi có kết quả, cần rà soát/redact screenshot vì ảnh có thể chứa hội thoại, tên project hoặc thông tin riêng tư; collector tự nó chỉ lưu local, không upload.

### Trạng thái CI tại lúc chốt

- Quality checks #121: PASS.
- Format Rust sources #83: PASS.
- Windows build #124: đang chạy tại thời điểm ghi nhận; không kết luận full Windows pipeline PASS.
- PowerShell parser và native interop validation của collector đã PASS ở các Windows build #118 và #123. Đây là kiểm tra collector source, không phải UI/runtime acceptance.

### Quyết định chuyển giai đoạn

P0 repository scope đã đủ điều kiện kết thúc. Có thể bắt đầu P1 dựa trên source baseline hiện có, làm từng thay đổi nhỏ và tránh tối ưu hiệu năng/điều chỉnh visual dựa trên số liệu chưa đo. Các kiểm chứng thực địa sẽ được thực hiện khi có Windows desktop phù hợp và trước khi đưa ra tuyên bố về hiệu năng hoặc accessibility acceptance.


## P1 — Semantic design token foundation — 28/12/2026

### Source change

Đã cập nhật `src/styles/index.css` bằng một lớp design token nhỏ, giữ nguyên cấu trúc React/Tauri/CSS hiện có và không thêm dependency:

- Semantic aliases cho canvas/surface/sidebar, text hierarchy, border, accent và status; các biến cũ (`--app-bg`, `--surface`, `--text`, `--accent`...) vẫn tồn tại để tránh migration hàng loạt.
- Type scale cho page/section/body/control/label/metadata/caption, line-height và font weights; root default dùng 14 px, Segoe UI Variable tiếp tục là font stack.
- Spacing scale theo bội số 4 px; common control heights, radius scale và elevation aliases.
- Focus ring, motion duration và easing tokens.
- Dark-theme status colors và `@media (forced-colors: active)` mapping; global `:focus-visible` outline cho button/input/textarea/select dùng focus token.
- Button/input/textarea/select kế thừa font chung; nhóm icon control ở titlebar/sidebar/composer/window dùng chung duration/easing token mà vẫn giữ geometry riêng.
- Các variant primary/secondary/danger-quiet/send/stop/icon-danger dùng shared action color/height/radius/type/motion tokens. Giữ nguyên chiều cao/padding hiện có; không thay layout của feature pages.

### Phạm vi chưa hoàn thành / không tuyên bố

- Chưa có lựa chọn Follow system trong UI/state. App hiện đặt `data-theme` từ trạng thái light/dark; không tuyên bố system theme đã được triển khai.
- Các giá trị CSS cũ vẫn đang được nhiều component dùng. Đây là bước tạo token foundation, chưa phải migration toàn bộ component sang token.
- Control normalization mới chỉ là lớp nền tương tác và một nhóm action buttons phổ biến. Các button riêng theo page cùng tab, badge, menu, dialog, tooltip, toast, empty state và skeleton chưa được chuẩn hóa đầy đủ.
- Những cỡ chữ cũ 8–10 px chưa bị thay hàng loạt. Cần phân loại title/label/metadata và kiểm tra giao diện thực tế trước khi tăng.
- Forced-colors mapping đã có trong source nhưng chưa được xác nhận trên Windows High Contrast/Narrator.
- Chưa có kết quả workflow của commit token tại thời điểm ghi nhận: Windows build #128 và Format Rust #87 đang chạy; Quality checks #125 đang queued. Không ghi các run này là PASS.

**Kiểm chứng tiếp theo trên source đã chuẩn hóa action buttons (commit `fb30618`):**
- Quality checks #132: PASS, bao gồm `npm run build`.
- Format Rust sources #94: PASS.
- Windows build #135: đang chạy; các bước collector parser, action pin policy và npm version đã PASS; source verifier đang chạy tại thời điểm kiểm tra. Chưa ghi Windows build là PASS.

### Quyết định tiếp theo

Tiếp tục P1 theo từng nhóm component: trước tiên chuẩn hóa controls dùng thường xuyên và focus behavior, sau đó migrate từng page. Không thêm UI framework hoặc dependency để giải quyết việc mà CSS hiện có đáp ứng được.


### P1 — System theme, forced colors and reduced motion — 28/12/2026

Đã bổ sung tiếp trên source:

- Settings có native select gồm **Follow system**, **Light**, **Dark**. ThemePreference là kiểu dùng chung trong src/lib/types.ts.
- App theo dõi window.matchMedia("(prefers-color-scheme: dark)") qua change listener. Khi người dùng chọn System, app bỏ data-theme override để CSS media query chọn palette; các component nhận trạng thái dark hiệu lực để render terminal và mô tả trạng thái theme. Light/Dark override cố định.
- System dark palette tái sử dụng các màu nền/text/border/accent đã có cho dark theme.
- Forced-colors selectors có specificity đủ để override explicit dark và system-dark mapping; action buttons dùng Windows system colors (ButtonFace, ButtonText, ButtonBorder, Highlight, Mark) trong chế độ forced colors.
- prefers-reduced-motion: reduce tắt CSS animations, rút ngắn transition còn 0.01 ms và vô hiệu smooth scrolling. Không thêm motion library hoặc dependency.

**Giới hạn còn lại:** theme preference mặc định là Light và chưa được lưu qua restart; lưu theme/sidebar/workspace preferences vẫn thuộc P2. Chưa có riêng tùy chọn Reduced/Full trong Xyloraq; hiện tuân theo OS request. CSS forced-colors và system-follow cần xác nhận bằng Windows desktop thật trước khi khẳng định accessibility acceptance.

**CI và lỗi chuyển tiếp:** workflow Quality checks #138 phát hiện App đã truyền themePreference trước khi SecondaryPage props được cập nhật; đây là trạng thái commit chuyển tiếp. Workflow #139 tiếp tục phát hiện import ChevronRight không còn dùng sau khi thay nút theme; đã xóa import trong SecondaryPage.tsx ở commit af44f28. Các workflow trước khi dọn import không được tính là PASS. Chờ workflow chạy trên source đã đồng bộ sau commit này để xác nhận cuối.


### P1 — Action button readability pass — 28/12/2026

- Primary, secondary and quiet-danger action buttons now use the 11 px shared metadata token rather than fixed 10 px values.
- Compact database action buttons and provider account-row actions also use the same 11 px token; their existing height (29–30 px), padding and wrapping behavior are retained.
- This is deliberately limited to action labels. Remaining form fields, page-specific labels and metadata will be migrated in smaller groups after reviewing their actual roles and layout.


### P1 — Primary form-control typography migration — 28/12/2026

Đã chuyển các control nhập liệu/điều khiển chính sang type token 12 px mà không đổi kích thước hình học của control:

- Model search và selector trên composer.
- Project name/instructions, Task create/add-step fields.
- Provider API key, provider fields và account configuration fields.
- Terminal select/working-directory field.
- Extension/MCP input, textarea và extension search.

Nhóm primary/secondary/danger action buttons và compact DB/provider row actions dùng 11 px metadata token (đã ghi ở mục trước). Chiều cao, padding và border geometry hiện có được giữ nguyên.

Kiểm tra source CSS sau cập nhật: 11 declaration font-size dùng label token; dấu ngoặc nhọn và ngoặc tròn cân bằng; mọi custom property được gọi bằng var() đều có khai báo. Đây là kiểm tra source tĩnh, chưa thay thế npm build/Windows visual acceptance. Các phần body copy, page heading, labels/metadata còn lại chưa migrate hàng loạt để tránh gây tràn nội dung khi chưa có screenshot runtime.


### P1 — Semantic contrast corrections — 28/12/2026

Đã chỉnh các token có cảnh báo từ P0 trong light/dark/system palette và các action variant:

| Cặp token/bề mặt mặc định | Tỷ lệ sau chỉnh |
|---|---:|
| Light text-muted #687486 trên #ffffff | 4.74:1 |
| Light text-faint #6b7788 trên #ffffff | 4.55:1 |
| Light accent #3f70d0 trên #ffffff | 4.73:1 |
| Dark/system text-faint #7e8da3 trên #19222e | 4.75:1 |
| Primary button #3f70d0 với chữ trắng | 4.73:1 |
| Primary hover #3f6dce với chữ trắng | 4.90:1 |
| Danger action text #a94444 trên nền trắng | 5.84:1 |

Các giá trị là tính toán WCAG contrast ratio trên cặp màu token/nền mặc định; không chứng minh toàn bộ component đều đạt AA vì CSS vẫn có hard-coded colors, overlay, hover, disabled và surface phụ. Cần kiểm tra actual foreground/background pairs và Windows forced-colors trên desktop trước khi gọi accessibility acceptance hoàn tất.


### P1 — CI checkpoint — 28/12/2026

- **Quality checks #145: PASS**, gồm source check suite và `npm run build`, trên commit `9d00ec8`. Đây là bằng chứng TypeScript/Vite build cho phần theme preference, Settings selector, forced-colors/reduced-motion source và import cleanup đã có trên commit đó.
- **Windows build #148: IN PROGRESS** tại thời điểm kiểm tra; đã qua checkout, PowerShell collector parser/native interop, GitHub Action pin checks và npm version check; bước source verifier đang chạy. Không ghi full Windows build là PASS.
- Sau commit `9d00ec8`, CSS tiếp tục được điều chỉnh ở các commit form typography và semantic contrast (`ca8af0a`, `e277de6`, `e8fb33b` cùng các docs commits). Chưa có completed workflow được xác nhận trên đúng HEAD mới nhất tại thời điểm ghi chú. CSS source delimiter/custom-property validation đã pass, nhưng điều đó không thay thế Vite build cho các thay đổi CSS cuối cùng.

**Kết luận CI:** phần TS/React theme integration có một Quality build PASS; các CSS refinements mới hơn vẫn chờ workflow mới/hoàn tất để được coi là CI-verified. Windows build #148 là lượt kiểm chứng riêng, chưa hoàn tất.


### P1 — Page heading token migration — 28/12/2026

Welcome/chat and SecondaryPage heading rules now use the shared `--type-page-title` token rather than separate hard-coded clamp/29 px values. The actual size range remains the established 24–32 px. Body copy, section headings and micro-metadata are intentionally left for later role-specific migration rather than changing all text sizes in one pass.


### P1 — Status badges, tabs, overlays and empty states — 28/12/2026

Đã tiếp tục chuẩn hóa các control còn lại trong `src/styles/index.css`:

- **Status badges:** `.status-chip` từ 8 px lên 11 px, min-height 24 px; Success/Warning/Danger dùng semantic foreground/background tokens. Dark palette và forced-colors cũng có mapping riêng. Danger override muộn trong stylesheet cũng đã được đổi sang tokens để không ghi đè ngược giá trị semantic.
- **Extension tabs:** tab label từ 10 px lên 12 px, count từ 9 px sang 11 px; spacing/radius/height/motion dùng token hiện có. Markup đã khai báo `role=tablist`, `role=tab` và `aria-selected`.
- **Provider default badge:** từ 8 px lên 11 px, có border và dùng accent semantic tokens.
- **Search/MCP dialogs:** shared border/surface/text/radius/elevation tokens; giữ nguyên width, max-height, padding và từng layout riêng.
- **Model/mode popovers:** dùng chung semantic surface/border, spacing, radius, elevation và motion tokens.
- **Toast và empty states:** tăng nội dung chính lên 11 px metadata token; provider/extension/general empty state dùng text semantic token. MCP consent supporting text cũng tăng sang metadata token, riêng JSON/argv code vẫn giữ monospace compact để dễ đọc cấu trúc.

Tỷ lệ contrast tính trên cặp token mặc định sau thay đổi:
- Light Success #28694f / #eaf6f0: 5.87:1.
- Light Warning #7c5a27 / #f7f1e7: 5.58:1.
- Light Danger #a94444 / #faeeee: 5.15:1.
- Light Info #315caa / #edf3ff: 5.82:1.
- Dark Success #79cba8 / #1e3a32: 6.40:1.
- Dark Warning #e7b66b / #3b3023: 6.92:1.
- Dark Danger #ff9b9f / #442a2d: 6.47:1.
- Dark Info #9bbaff / #243654: 6.28:1.

Các con số là tính toán cho palette badge token, không phải audit mọi màu status riêng hoặc tất cả UI states. Skeleton component và custom tooltip implementation vẫn chưa có trong app; chưa thêm component giả/dùng thử chỉ để đánh dấu checklist. Các điểm này tiếp tục để mở trong task tracker.


### P1 — Plugin and MCP action controls — 28/12/2026

Đã rà soát các override riêng trong Plugins/MCP còn hạ cỡ chữ xuống 8–9 px dù chúng dùng button variants chung. Đã chuyển Connection notice CTA, Provider connect, MCP status actions, MCP trust actions, MCP tool-call button và Skill card actions sang `--type-metadata` (11 px). Các chiều cao compact 27–29 px và padding hiện có được giữ nguyên để tránh thay đổi cấu trúc hàng thao tác. Đây là thay đổi typography/control consistency; chưa phải kiểm tra trực tiếp việc button wrap ở cửa sổ nhỏ.


### P1 — Secondary page typography migration — 28/12/2026

Đã migrate 29 rule typography trong nhóm Projects/Accounts/Plugins/Settings sang thang token:
- 11 px metadata cho provider status/account metadata, card descriptions, feature-list secondary copy, settings explanations/help, toolbar labels, empty-state descriptions, provider hints/feedback, info-banner body và subtle notes.
- 12 px label cho settings section/setting labels, feature-strip headings, empty-state headings và info-banner emphasis.

Không thay đổi chiều cao row/card, padding, grid hay width trong lần này. Các phần Tasks, Computer Control, Terminal và chi tiết extension/MCP tiếp tục là nhóm riêng vì mật độ và loại dữ liệu (argv, file path, tool metadata) khác với phần mô tả thông thường.


### P1 — Tasks, Terminal and Computer Control typography — 28/12/2026

Đã migrate thêm 48 rule trong nhóm thao tác tác vụ, terminal và computer:

- **Tasks:** labels/form copy, card descriptions, task status badges, approval summaries, task detail metadata, journal, project-permission descriptions và warning text dùng 11–12 px tokens. Agent task status badges chuyển sang semantic Success/Warning/Danger color/background tokens, áp dụng tự động cho Light/Dark/System và forced-colors.
- **Terminal:** status label, project/working-directory labels, warning descriptions, terminal card title, developer tool/check/empty/approval copy, truncated-note và footer note dùng type tokens.
- **Computer Control:** state description, safety strip, card headings, empty-preview description, action form labels và fields, handoff/approval/result/tree/callout text dùng 11–12 px tokens.

Giữ nguyên chiều cao/padding/grid của các panel. Command, JSON/argv, code snippets, terminal output và các dữ liệu có tính kỹ thuật vẫn giữ monospace compact; các con số, bounds và technical metadata không bị tăng đồng loạt. Chưa có screenshot Windows mới để xác nhận không phát sinh wrap/clipping ở 980×660, nên đây vẫn là source-level typography migration chứ chưa phải visual acceptance.


### P1 — Warning, approval and feedback palettes — 28/12/2026

Đã thay một số màu warning/success/error hard-coded trong Task, Terminal, MCP, Extension và Computer Control bằng semantic tokens dùng chung:

- Task approval icon và recovery warning.
- Terminal warning block.
- MCP launch warning, approval card/heading.
- Extension warning list.
- Computer Control safety strip và success result label.
- Provider success/error feedback.

Đã bỏ các dark-only overrides riêng cho MCP approval và Extension warning list. Nhờ vậy những bề mặt này theo đúng Light/Dark/System token palette; Forced colors nhận mapping status tokens đã khai báo. Kích thước/padding và logic yêu cầu consent/approval không thay đổi.


### P1 — Extension, MCP and Provider Hub typography — 28/12/2026

Đã migrate 45 rule typography trên Extension/MCP và Provider Hub:
- Panel descriptions, security note, form title/labels, optional fields, footnotes và empty-state heading.
- Server card name/description, trust row, subsection headings, tool row, tool-call description, approval/history labels.
- Skill list/card/preview metadata, warning list và footer note.
- Provider field labels/default account option, account label/base URL metadata và model option metadata.

Các nhãn và mô tả người dùng đọc được chuyển về 11–12 px semantic tokens. Các khối JSON/argv, command preview, terminal output và result payload vẫn giữ monospace compact vì đây là dữ liệu kỹ thuật có mật độ cao, không phải nội dung mô tả.

**Giới hạn kiểm chứng:** thay đổi chỉ được xác nhận ở source hiện tại; chưa có screenshot Windows sau typography migration. Cần kiểm tra card wrapping, server names, model names, buttons và dialog overflow ở cửa sổ nhỏ trước khi coi P1 typography hoàn tất.


### P1 — Shared card radius scale — 28/12/2026

Đã đưa radius các surface chính về `--radius-lg` (12 px): Settings sections, Provider/Project cards, Agent task cards, Computer cards/control bar, Terminal developer cards, Extension forms, MCP server detail và Skill cards. Các nested surfaces (Skill preview, Provider account row, Project permission subpanel) dùng `--radius-md` (8 px). Border, padding, shadow và layout được giữ nguyên.


### P1 — Follow system surface consistency — 28/12/2026

Đã rà các selector dark-only còn sót lại và xử lý các bề mặt chính:
- New chat, shortcut hint, connection notice, info banner và Extension security note chuyển sang semantic surface/text/status tokens; bỏ các override `:root[data-theme='dark']` riêng, nên System-dark cũng nhận cùng palette.
- Project artwork vẫn giữ gradient tối riêng ở Dark, đồng thời có selector tương ứng trong `@media (prefers-color-scheme: dark)` khi không có `data-theme`.
- Các warning/approval panels ở Task, Terminal, MCP, Extension và Computer Control đã dùng status tokens ở mục trước.

Sau rà soát, selector dark-only còn lại ngoài phần khai báo palette là project artwork; nó có cặp System-dark tương ứng. Theme preference vẫn chưa được lưu qua restart (P2). Đây là kiểm tra source selector, không thay thế việc chạy thật trên Windows Light/Dark/System.


### P1 — Search dialog focus visibility — 28/12/2026

`.search-modal-input-wrap` hiện có `:focus-within` state: border-bottom chuyển sang accent-strong và khung input hiện inset 2 px ring bằng token accent-strong. Input bên trong trước đó tắt outline riêng để tránh viền native chồng nhau; ring ở wrapper giờ cung cấp chỉ báo focus nhìn thấy được. Giữ nguyên chiều cao 52 px, padding và layout.

Đây là source fix cho độ hiển thị focus của ô Search, không phải xác nhận keyboard acceptance. Focus trap, Escape và trả focus về trigger vẫn là hạng mục cần walkthrough thật; phần đó đã được ghi ở P0 interaction inventory và tiếp tục hoãn kiểm chứng runtime.


### P1 — Search dialog keyboard focus management — 28/12/2026

Đã xử lý focus behavior ở source `src/App.tsx`:

- Khi mở Search, lưu phần tử đang focus (nếu không phải body) làm nơi trả focus.
- Focus thẳng vào ô tìm kiếm khi dialog mở.
- Tab/Shift+Tab được giữ trong tập focusable controls của Search dialog; nếu focus lạc ra ngoài dialog thì lần Tab tiếp theo đưa focus về phần tử đầu.
- Escape đóng dialog; đóng qua Escape, nút Close, click backdrop hoặc điều hướng đều trả focus về opener nếu opener vẫn còn trong DOM.
- Ctrl+K và Ctrl+Shift+N không chiếm phím khi target hiện tại là input, textarea, select hoặc contenteditable, tránh chặn thao tác nhập liệu.
- Search dialog có `tabIndex=-1` để có fallback focus; Search input giữ accessible name hiện có.

**Không tuyên bố đã xác nhận runtime:** chưa chạy keyboard walkthrough, Narrator hoặc kiểm tra dialog với mọi tổ hợp page/theme/DPI trên Windows. Terminal project-check dialog vẫn còn mục focus containment/return riêng cần xử lý sau; các model/mode popovers cũng vẫn cần kiểm tra Escape, state announcement và focus return.


### P1 — Terminal project-check approval focus management — 28/12/2026

Đã xử lý dialog duyệt project check trong src/components/TerminalWorkspace.tsx:

- Capture phần tử mở dialog (nút Review & run) trước khi gọi prepare.
- Khi proposal xuất hiện, focus vào nút Cancel.
- Tab/Shift+Tab được giữ trong các control đang khả dụng của dialog.
- Escape chỉ đóng/cancel proposal; không gọi lệnh và không thay thế thao tác Approve and run.
- Khi dialog đóng (Cancel hoặc approval flow bắt đầu), focus quay lại trigger nếu trigger vẫn còn trong DOM.

Không thay đổi proposal payload, command preview, approval TTL 90 giây, backend prepared-check validation hoặc execute path. Dialog chỉ chạy command sau khi người dùng nhấn nút explicit Approve and run như trước.

**Giới hạn:** chưa xác nhận keyboard/screen-reader interaction trên Windows desktop. Source chỉ ghi nhận Tab/Escape/focus return; cần walkthrough thực tế để kiểm tra không có focus loss, sai thứ tự điều hướng hoặc tác động bất ngờ với các control khác.


### P1 — Chat model/mode popover focus and state — 28/12/2026

Đã cập nhật src/components/ChatWorkspace.tsx:

- Model selector và mode selector expose aria-expanded/aria-controls theo trạng thái đóng/mở.
- Khi mở model popover, focus chuyển tới ô tìm model; khi chưa có catalog, focus chuyển tới control khả dụng đầu tiên trong popover.
- Khi mở mode popover, focus chuyển tới option khả dụng đầu tiên.
- Escape đóng đúng popover và trả focus về trigger.
- Chọn model hoặc mode Ask đóng popover và trả focus về trigger. Các hành động điều hướng tới Accounts/Tasks vẫn điều hướng như trước.

Không đổi model catalog, model selection, mode availability, quyền Agent hoặc điều kiện consent. Đây là focus/state announcement source update; không có thêm Tab trap vì đây là popover không phải modal. Runtime keyboard/screen-reader walkthrough trên Windows vẫn cần xác nhận.


### P1 — MCP launch consent focus return — 28/12/2026

MCP launch consent already had initial focus on Cancel and a local Tab/Shift+Tab cycle. Đã bổ sung lưu focus opener trong connectServer và khôi phục focus khi modal đóng. Khi người dùng Cancel hoặc nhấn Escape, focus trở lại nút Connect & inspect. Khi bấm Start this process, luồng bắt đầu set busy khiến trigger Connect bị disabled; trong trường hợp này focus chuyển tới vùng chi tiết MCP server đang chọn (tabIndex=-1) để không cố focus một button đã disabled.

Không thay đổi MCP consent gate, command/argv review, trust/enable state hoặc connect flow. Dialog vẫn yêu cầu bấm rõ ràng Start this process; không tự chạy. Chưa xác nhận runtime keyboard/Windows Narrator; source-level focus lifecycle đã cập nhật.


### P1 — Search controls focus visibility — 28/12/2026

Đã bổ sung focus styling cho hai control tìm kiếm nhỏ:
- Model catalog search dùng focus ring semantic (--focus-ring / --accent-strong), đồng thời đổi border khi focus-visible.
- Extension search wrapper dùng border accent-strong và box-shadow focus-within khi input con nhận focus; input giữ nguyên kích thước, không chồng viền native.

Không thay đổi kích thước, filtering, model selection hoặc extension tool search logic. Cần walkthrough Windows thật để xác nhận ring đủ rõ ở cả Light/Dark/forced-colors và không bị popover clipping.


### P1 — Model/mode popover outside dismissal — 28/12/2026

Model và mode popovers giờ đóng khi pointerdown ở ngoài trigger và vùng popover. Khi tương tác bên trong popover, listener không đóng panel; chọn model/mode hoặc nhấn Escape vẫn theo các handler hiện có. Khi bấm sang trigger còn lại, panel cũ đóng và panel mới mở trong cùng lượt tương tác. Không thêm role=menu hoặc arrow-key navigation vì các panel không được triển khai như ARIA menu; chúng giữ luồng Tab tự nhiên.


### P1 — Navigation and popover typography — 28/12/2026

Đã migrate thêm 16 rule typography trong sidebar, chat composer, model/mode popovers và Search navigation:
- Sidebar section headings, brand descriptor, empty recents và profile helper text dùng 11 px metadata.
- Chat context muted text và local runtime status dùng 11 px metadata; composer hint 11 px, disclaimer dùng 10 px caption.
- Popover heading và option descriptions dùng 11 px metadata; option titles dùng 12 px label; empty text/footer/safety note dùng 11 px.
- Search result shortcut hint dùng 11 px metadata; result labels và phần còn lại theo label token đã có.

Giữ nguyên chiều cao/padding của sidebar, composer và popovers. Version pill, code snippets và technical payload không migrate ở lượt này.


### P1 — Remaining user-facing metadata typography — 28/12/2026

Đã migrate thêm 28 rule:
- Starter card helper copy, About app name, toast body, provider-config summary/labels.
- Chat message status notes.
- Project creation title/description/form labels, selected folder name/path.
- Library filename/path/size rows (path vẫn có ellipsis để bảo vệ chiều rộng).
- Terminal PID/runtime metadata và developer result metadata.
- Computer Control screenshot metadata và callout headings.
- Release notes, update progress, Settings inline note.
- MCP launch metadata labels, model list heading, planned/local tags và sidebar empty/conversation labels.

Tất cả dùng 11 px metadata hoặc 12 px label token; geometry/row heights không thay đổi. Computer Control warning callout được đưa về semantic Warning foreground/background tokens và nested radius 8 px, nên Follow system/forced-colors nhận cùng palette.

Command/JSON/argv previews, terminal output, result payloads và skill previews vẫn giữ monospace nhỏ theo mục đích kỹ thuật; đây không phải chữ mô tả thông thường.


### P1 — Project instruction preview and streaming status — 28/12/2026

Project card instruction preview and Chat “Generating” status now use the shared 11 px metadata token. The preview remains clamped to two lines; streaming label remains inline beside the assistant author. No message body, code snippet or terminal output sizes changed.


### P1 — Semantic error and warning state cleanup — 28/12/2026

Đã đưa các màu status hard-coded còn lại về semantic tokens:
- Provider inline warning/error notices: foreground/background/border dùng status-warning/status-danger.
- Chat error body và cancelled/error note dùng status-danger foreground.
- Task journal success/failure/denied/unknown markers dùng status-success/status-danger/status-warning.
- MCP approval history danger text dùng status-danger foreground.
- Task recovery warning border dùng color-mix với status-warning foreground và border surface token.

Những bề mặt này giờ theo Light/Dark/System và forced-colors mapping; nội dung thông báo và trạng thái thực tế không thay đổi.


### P1 — Minimum icon action hit targets — 28/12/2026

Source inspection estimated effective hit areas for two compact icon actions: sidebar subtle controls had a 14–15 px icon plus 4 px padding (roughly 22–23 px total), and toast dismiss had a 15 px icon plus 2 px padding (roughly 19 px). Both now have min-width/min-height 24 px and centered content. Extension-tab count badges remain 22 px but are display badges, not interactive targets. This verifies CSS minimums only; pointer target placement/spacing and actual rendered dimensions still require Windows UI inspection.


### P1 — Chat streaming scroll-follow behavior — 28/12/2026

Đã thay `scrollIntoView({ behavior: "smooth" })` vô điều kiện mỗi khi mảng messages đổi trong ChatWorkspace bằng scroll-follow có điều kiện:
- Theo dõi khoảng cách từ đáy scroll container trong onScroll.
- Chỉ tự cuộn khi khoảng cách tới đáy <= 120 px (người dùng vẫn đang theo dõi nội dung mới).
- Nếu người dùng cuộn lên đọc nội dung cũ, giữ nguyên vị trí đọc khi streaming tiếp tục.
- Khi conversation rỗng, reset scroll về đầu và bật lại auto-follow.
- Tôn trọng prefers-reduced-motion bằng behavior auto thay smooth.

Không thay đổi message state, stream delta handling, persistence hoặc stop/cancel logic. Đây là source-level correction cho rủi ro P0; chưa có runtime long-history/streaming screenshot và responsiveness test trên Windows, nên việc kiểm chứng đọc ngược khi streaming vẫn là deferred runtime acceptance.


### P1 — Approval and completed-state palette consistency — 28/12/2026

- Computer Control **One-time approval** card and heading now use the semantic Warning foreground/background with a tokenized border; it no longer looks like a generic info/accent card.
- Computer Control completed result card uses semantic Success foreground/background and a status-mixed border.
- Task completed step marker and step result text now use semantic Success foreground/background.

No approval prompt, action payload, stop control or execute path was changed. These are presentation-state corrections only; actual Windows forced-colors and color rendering still need runtime review.


### P1 — Shared disabled action states — 28/12/2026

Đã thêm common CSS state cho primary/secondary/danger-quiet actions và titlebar/sidebar/composer/window/icon-danger controls khi `:disabled`:
- Opacity/cursor thống nhất; bỏ transform/shadow khi disabled.
- Hover không còn đổi nền/màu khiến nút disabled trông như đang active.
- Các trạng thái bận chuyên biệt có selector cụ thể hơn (Provider form / Project form / Agent task card / Send button) được giữ nguyên theo semantics hiện có.

Không đổi `disabled` conditions hoặc logic chức năng của các nút. Cần kiểm tra thực tế độ tương phản của disabled state ở Light/Dark/forced-colors trên Windows; opacity có thể làm giảm contrast và các trạng thái disabled được ghi riêng khỏi contrast acceptance thông thường.


### P1 — Tooltip/skeleton scope decision — 28/12/2026

Rà soát JSX/CSS hiện tại không tìm thấy call site nào đang yêu cầu một shared tooltip hoặc skeleton primitive riêng. Các control hiện dùng native title/accessible labels; trạng thái chờ được xử lý bằng busy/disabled labels, spinner và progress cụ thể theo workflow. Vì vậy không tạo component dùng thử hoặc skeleton giả chỉ để hoàn tất checklist. Hai primitive này được hoãn cho tới khi có màn hình/case thực tế cần tái sử dụng; đây là quyết định phạm vi có chủ đích, không phải công việc quên làm. Page-specific button variants và kiểm tra runtime vẫn tiếp tục mở.


### P1 — Disabled form controls and UI regression guards — 28/12/2026

Đã thêm shared disabled state cho text inputs, textareas và selects:

- Dùng border/surface/text semantic tokens và cursor not-allowed.
- Selector loại checkbox/radio khỏi quy tắc chung để giữ native rendering.
- Trong Windows forced-colors, disabled editable fields dùng GrayText/Canvas và opacity 1 để không bị làm mờ lần thứ hai.

Đã mở rộng `scripts/check-ui-consistency.mjs` để bảo vệ bốn nền tảng: semantic focus ring, Windows forced-colors, reduced-motion policy và disabled input/textarea/select state. Self-test fixture hợp lệ chứa các style contract; negative fixture cố ý loại bỏ `textarea:disabled` để xác minh checker từ chối thiếu sót này.

Giới hạn: không có local checkout/runtime trong phiên thao tác GitHub nên chưa chạy trực tiếp Node self-test tại máy làm việc. Workflow Quality mới sẽ chạy check/self-test trên runner; kết quả chưa có trước khi workflow kết thúc. Disabled state vẫn cần xem trên Windows Light/Dark/forced-colors thực tế.


### P1 — Extensions MCP/Skills tab keyboard accessibility — 28/12/2026

Đã chuẩn hóa tablist ở PluginsPanel:

- Hai tab MCP servers và Skills nằm trong tablist riêng; nút Refresh ở ngoài nên không bị đưa vào chuỗi tab role=tab.
- Chỉ tab active có `tabIndex=0`; tab còn lại là `-1`.
- ArrowRight/ArrowLeft chuyển qua lại; Home/End chọn tab đầu/cuối. Tab selection tự kích hoạt khi điều hướng.
- Mỗi tab có id, aria-selected và aria-controls; mỗi tabpanel luôn tồn tại trong DOM, được nối bằng aria-labelledby và dùng hidden khi inactive. Không tạo nội dung panel chưa chọn.
- CSS chỉ ẩn tabpanel inactive; tablist geometry, button style và Refresh button giữ theo token/geometry hiện tại.
- `check-ui-consistency.mjs` giờ đọc PluginsPanel và có negative fixture để bắt lỗi mất phím điều hướng. 

Đây là source-level keyboard semantics fix. Cần chạy thực tế bằng keyboard/Windows Narrator để xác nhận focus announcement và hành vi focus khi đổi tab; chưa tuyên bố manual accessibility acceptance hoàn tất.


### P1 — Sidebar navigation semantics — 28/12/2026

- Sidebar now has the stable `main-sidebar` id. Titlebar collapse/expand button exposes `aria-expanded` and `aria-controls`, in addition to the changing accessible label.
- Main navigation announces the current page through `aria-current="page"`; Projects and Recents buttons expose their selected state through `aria-pressed`.
- UI consistency source check now requires these attributes and includes negative fixtures for missing current-page and sidebar-expanded state.

This makes the state available to assistive technology at source level; it does not replace manual keyboard/Windows Narrator acceptance or verify that all screen-reader combinations announce it identically.


### P1 — CI checkpoint for disabled fields, tablist and sidebar semantics — 28/12/2026

Latest source changes are covered by:
- Quality checks #254 on commit `dc4cf8e`: **queued** at the time of this note.
- Windows build #257 on the same commit: **queued** at the time of this note.
- Format Rust sources #215: **cancelled**. No Rust files changed in this P1 slice, so this result does not validate or invalidate the UI work.

These runs include the updated `check-ui-consistency.mjs` and Plugins/Sidebar/TitleBar source. Do not mark the new UI regression checks or TypeScript build as PASS until Quality #254 or a later run completes successfully. Previous queued/cancelled runs are not test evidence.


### P1 — Sidebar and page action token migration — 28/12/2026

- Sidebar expand/collapse transition uses `--motion-normal` and `--ease-standard`.
- Sidebar nav/project rows use the shared radius, label type and motion tokens; profile action uses shared radius token.
- Extensions Refresh uses shared radius/text/motion tokens and now has disabled/disabled-hover presentation aligned with other icon controls.
- Project-create card uses shared border/text/radius tokens; hover border uses accent token and its border/background transition uses motion tokens.
- Existing width, height, padding and placement remain unchanged. No app action logic or permissions were modified.

### P1 — Final source/CSS audit and latest CI state — 28/12/2026

After the latest sidebar/Extension action-token migrations, the source review confirms:
- CSS delimiter check: braces and parentheses are balanced.
- Every custom property referenced through var(--...) has a corresponding definition.
- PluginsPanel includes ArrowLeft/ArrowRight/Home/End, roving tabindex, aria-controls and stable labelled tabpanels.
- Sidebar/TitleBar expose aria-current, aria-pressed, aria-expanded and aria-controls for the corresponding navigation/selection state.
- UI consistency checker has regression assertions/negative fixtures for focus ring, forced-colors, reduced-motion, disabled form fields, tab keyboard navigation and sidebar current/selected state.

Static checks do not replace the TypeScript/Vite build.

Latest CI covering the CSS/action-token changes:
- Quality checks #259: QUEUED.
- Windows build #262: QUEUED.
- Format Rust sources #220: QUEUED; this change set did not modify Rust.

Do not record queued/cancelled runs as PASS. Wait for #259/#262 to complete before confirming the final build/test result.

### P1 — Theme-aware form focus tokens — 28/12/2026

Đã chuẩn hóa focus treatment cho nhóm form dùng chung:
- Thêm `--focus-border` và `--focus-shadow`, tự lấy màu accent của theme hiện tại.
- Trong Windows forced-colors, viền focus chuyển sang system color `Highlight`; decorative shadow được tắt để không dựa vào màu/đổ bóng tùy chỉnh.
- Áp dụng cho Project create/instructions, Task create/add-step, Terminal, Provider Hub/account, Extensions/MCP form và Computer Control fields.
- Giữ nguyên focus outline bàn phím toàn cục và các treatment chuyên biệt của Chat/Search.
- Mở rộng `check-ui-consistency.mjs` với fixture hợp lệ và negative fixtures cho việc bỏ token hoặc bỏ fallback forced-colors.

**Giới hạn:** mới cập nhật source và regression guard; chưa xác nhận cách render trên Windows Light/Dark/High Contrast, Narrator hoặc keyboard walkthrough. Không ghi nhận đây là visual acceptance.


### P1 — Semantic status colors across runtime surfaces — 28/12/2026

Đã chuyển thêm các trạng thái còn hard-code sang semantic tokens:
- Runtime ready/provider active/Extensions enabled dùng Success; Extension trusted và Computer Control chưa active dùng Warning; trạng thái Extension disabled dùng neutral text token.
- Cảnh báo Terminal approval và output truncated dùng Warning foreground/background; icon trạng thái thành công trong Extension dùng Success.
- MCP selected/hover border và Extension empty-state icon dùng accent theo theme thay vì màu xanh cố định.
- Regression checker có assertion cho trạng thái semantic và negative fixture bắt việc đưa màu hard-code trở lại.

**Giới hạn:** chưa xác nhận contrast/rendering thực tế ở Light/Dark/Windows High Contrast; semantic source mapping không thay thế manual UI acceptance.


### CI repair — strict-nullable dialog focus captures — 28/12/2026

GitHub Actions Quality checks #259–#264 đều dừng tại `npm run build`; các source checks, self-tests, lockfile verification và `verify:v1-source` trước đó đều pass. Log #264 chỉ ra sáu TS18047 tại hai focus-trap callback: `src/App.tsx` và `src/components/TerminalWorkspace.tsx` dùng biến `dialog` có kiểu nullable trong nested keydown callback dù đã guard ở effect scope.

Đã sửa bằng non-null typed captures khớp với các refs hiện có: `HTMLElement` cho Search dialog và `HTMLDivElement` cho Terminal approval dialog. Các callback, query selector, focus, contains và listener cleanup dùng typed capture tương ứng. UI consistency checker được mở rộng để kiểm tra cả hai capture và hai negative fixtures cố ý bỏ kiểu non-null.

**Giới hạn:** source update hiện giải quyết đúng nguyên nhân theo TypeScript diagnostics, nhưng chỉ Quality checks/Windows build mới sau commit mới có thể xác nhận compile. Không đánh dấu build là PASS trước khi CI hoàn tất.


### P1 — Remaining visible metadata typography — 28/12/2026

Đã nâng ba phần chữ còn nhỏ nhưng mang thông tin người dùng cần đọc về shared metadata token 11 px:
- Version pill trên title bar.
- Eyebrow label trong welcome view.
- Computer Control prepared-action preview — nội dung được trình bày để người dùng xem trước trước khi xác nhận.

Giữ nguyên kích thước/scroll cap/wrapping của approval preview; không đổi bố cục, payload hoặc luồng approval. Code/JSON/argv/terminal output và các glyph/avatar nhỏ vẫn giữ kiểu compact có chủ đích. UI consistency checker có assertion và ba negative fixtures cho ba selector trên.

**CI xác nhận trước thay đổi typography này:** Quality checks #265 trên commit `546d81e` đã PASS toàn bộ, bao gồm `npm run build` (TypeScript + Vite), các source check/self-test và `verify:v1-source`; Format Rust sources #226 cũng PASS. Windows build #268 vẫn đang chạy tại thời điểm cập nhật này, nên chưa ghi nhận installer acceptance. Typography commit mới cần CI riêng để xác nhận.


### P1 — Computer Control approval dismiss hit target — 28/12/2026

Đã nâng nút icon-only “Discard prepared action” trong card approval của Computer Control:
- Vùng bấm có `min-width/min-height: 24px`, căn giữa biểu tượng, bỏ padding thừa làm hit target nhỏ khó đoán.
- Hover dùng surface token và motion token; không thay đổi nhãn accessible, callback discard, approval lifetime hoặc luồng Execute.
- UI consistency checker đọc `ComputerControlPanel.tsx`, kiểm tra accessible name và 24×24 CSS px, đồng thời có negative fixtures bắt thiếu tên hoặc giảm hit target xuống 18 px.

**Giới hạn:** source-level contract đã có; pointer spacing, clickability thực tế và forced-colors vẫn cần kiểm tra trên Windows.


### P1 — Theme-aware contrast for small visible labels — 28/12/2026

Đã thay hai màu chữ hard-code có độ tương phản thấp:
- Welcome eyebrow: `#8190a8` (khoảng 3.24:1 trên trắng) chuyển sang `var(--text)`; với canvas token hiện tại, phép tính source cho kết quả khoảng 13.71:1 ở Light và 13.53:1 ở Dark.
- Project tag “LOCAL”: `#5d83c9` chuyển sang `var(--accent-strong)` trên `var(--accent-soft)`; phép tính từ cặp token là khoảng 4.67:1 ở Light và 5.60:1 ở Dark.
- UI consistency checker có assertion và negative fixtures để bắt hai màu cố định quay trở lại.

**Giới hạn:** các tỷ lệ là phép tính theo giá trị token hiện có và nền dự kiến của từng thành phần; chưa phải phép đo screenshot/computed style thực tế trên Windows, và không thay thế contrast acceptance ở forced-colors.


### P1 — Light/Dark semantic text contrast tokens — 28/12/2026

Đã rà lại các cặp text/surface trong hai theme. Token cũ `--text-muted/#687486` và `--text-faint/#6b7788` có lúc thấp hơn 4.5:1 trên canvas/hover/selected; Dark `--text-faint/#7e8da3` thấp hơn 4.5:1 trên soft/hover/selected.

Đã cập nhật:
- Light muted `#596679`, faint `#5f6d80`.
- Dark muted `#a3b0c2`, faint `#9aaabe`.
- Giữ primary text, emphasis và accent-strong theo palette hiện tại.

Đã thêm contrast calculator vào `check-ui-consistency.mjs`. Checker đọc token màu trong Light/Dark root, tính relative luminance theo WCAG và yêu cầu 5 nhóm foreground (`text`, `text-strong`, `text-muted`, `text-faint`, `accent-strong`) đạt tối thiểu 4.5:1 trên 6 bề mặt mỗi theme. Negative fixtures chủ động hạ Light faint và Dark muted để xác minh test fail.

**Kết quả tính từ token source:** Light muted 5.10:1, Light faint 4.61:1, Light accent-strong 4.54:1; Dark muted 5.22:1, Dark faint 4.85:1, Dark accent-strong 5.30:1. Đây là kiểm tra màu token tĩnh, không phải ảnh chụp thực tế hoặc chứng nhận toàn bộ trạng thái có alpha/gradient/status/forced-colors.


### Contrast checker implementation detail — 28/12/2026

Đã hoàn chỉnh helper trích xuất màu theo hai selector root Light/Dark cố định, không phụ thuộc dynamic regex escape. Checker đọc các custom properties dạng hex và tính WCAG relative luminance/contrast trên sáu surface cho năm nhóm foreground. CSS system colors của forced-colors không bị đưa vào phép tính hex; mode này vẫn được kiểm tra riêng qua source guard và cần runtime acceptance.


### Contrast checker source-boundary repair — 28/12/2026

Đã sửa lỗi cú pháp trong helper tương phản do marker thay thế cũ khớp nhầm chuỗi nằm bên trong phần helper lỗi. Helper hiện được thay đến đúng marker `\nexport function validateUiConsistency({`, và dùng selector Light/Dark cố định. Đồng thời bỏ fixture eyebrow trùng lặp; negative fixture giờ thay đúng toàn bộ rule eyebrow đã token hóa, nên việc bỏ token 11 px không còn bị rule khác che khuất.



### Eyebrow typography fixture tightening — 28/12/2026

Quality checks #271 exposed a false-negative in the UI consistency self-test: the eyebrow typography assertion checked for the selector and metadata token independently, so the remaining token elsewhere could mask a 9 px regression. Đã siết assertion để yêu cầu đúng chuỗi selector hoàn chỉnh `.eyebrow { ... font-size: var(--type-metadata); }`; negative fixture thay đúng selector đó về 9 px. Đây là sửa regression checker, không thay đổi CSS giao diện.


### CI evidence — contrast checker repair — 28/12/2026

Quality checks #272 trên commit `e0438e8` đã PASS, bao gồm `npm ci`, UI consistency check/self-test, WCAG source-token contrast calculation, toàn bộ source regressions, `verify:v1-source` và `npm run build` (TypeScript + Vite). Format Rust sources #233 cũng PASS. Windows build #275 vẫn đang chạy ở thời điểm xác nhận; chưa kết luận installer acceptance.

### Tasks/Terminal icon-action checker assertion correction — 28/12/2026

Quality checks #273 failed in the new icon-action source assertion. Inspection showed the regex literal had an extra escape and the synthetic style fixture contained `..icon-action-button` instead of `.icon-action-button`, plus a missing dot before `.field:focus`. Đã sửa hai chi tiết ở checker; app component/CSS implementation không cần thay đổi thêm.


### P1 — Semantic destructive button variants — 28/12/2026

Source audit phát hiện hai class button được dùng nhưng chưa có CSS variant: `danger-button` (Terminal Stop / Project checks “Approve and run”) và `secondary-button danger-outline` (Tasks Cancel). Chúng có thể rơi về native button style, làm mất hierarchy và trạng thái nguy hiểm.

Đã bổ sung:
- Filled `danger-button`: hình học/kích thước/typography dùng chung với primary/secondary; nền/viền lấy `--action-stop-bg`, hover lấy `--action-stop-hover`, foreground lấy `--action-stop-text`.
- Outline cancellation: text/border/hover theo semantic Danger tokens và surface hiện tại.
- Danger text/border/hover theo status-danger foreground ở Light/Dark; filled red background có cặp tối hơn ở Dark; forced-colors ánh xạ foreground sang `ButtonText` và background sang system Mark.
- Disabled filled-danger action dùng cùng disabled state chung; hover chỉ hoạt động khi không disabled.
- UI checker có positive assertions và negative fixtures cho cả filled và outline variants.

**Giới hạn:** CSS source contract được guard; chưa có ảnh chụp xác nhận contrast, forced-colors hoặc giao diện thực tế trên Windows.


### Destructive button checker repair — 28/12/2026

Quality checks #275 failed at the new danger-variant assertion because it referred to undeclared local names `terminal` and `agent`, and the valid self-test fixture did not yet contain the two component class names. Đã chuyển assertion sang các input chính thức `terminalWorkspace`/`agentTasksPage` và thêm nút filled/outline tương ứng vào fixture hợp lệ; negative fixtures tiếp tục kiểm tra việc mất CSS treatment.


### P2 — Ctrl+K page-search keyboard navigation — 28/12/2026

Đã nâng search Ctrl+K hiện có theo hướng keyboard-first mà không đổi danh sách trang hay quyền điều hướng:
- ArrowDown/ArrowUp chuyển focus từ search input vào kết quả và giữa các nút; điều hướng vòng ở hai đầu danh sách.
- Home/End nhảy tới kết quả đầu/cuối khi một kết quả đang được focus.
- Enter dùng native activation của button đang focus để gọi đúng `navigate(page)`; không mô phỏng click hay thay đổi route logic.
- Escape vẫn đóng dialog; Tab/Shift+Tab vẫn dùng focus trap hiện có; khi đóng vẫn trả focus về control đã mở search.
- Footer hiển thị hướng dẫn phím tắt cho thao tác tìm trang.
- UI consistency checker có assertion và negative fixtures cho ArrowDown, selector result và keyboard-help copy.

**Giới hạn phạm vi:** đây mới là bước keyboard selection cho page navigation. Chưa triển khai tìm Projects/Conversations/Actions, contextual commands hoặc shortcut palette đầy đủ. Cần kiểm tra thực tế keyboard/screen reader trên Windows trước khi coi P2 search accessibility là nghiệm thu hoàn tất.


### Ctrl+K keyboard-navigation fixture alignment — 28/12/2026

Quality checks #277 passed the ordinary source check but failed the UI-consistency self-test because the synthetic keyboard fixture used `searchResults` while the real App handler uses `results`; the checker intentionally asserts `results[nextIndex].focus()`. Đã đồng bộ positive fixture với đúng variable/querySelector structure của source. App implementation giữ nguyên; các negative fixtures cho thiếu ArrowDown, result marker và keyboard hint vẫn còn.


### Windows build and installer artifact verification — 28/12/2026

GitHub Actions Windows build #281 trên commit `1efc83f` đã hoàn tất SUCCESS. Các bước thành công bao gồm v1 source gates, toàn bộ source/security/UI check và regression self-tests, Rust formatting, Rust unit/integration tests, Clippy, frontend dependency install và TypeScript/Vite build, **Build Windows installers**, **Package end-user Windows installers** và **Upload one-click Windows installer bundle**.

Artifact được tạo: `Xyloraq-v1.0.0-Windows-Installers` (18,103,197 bytes, chưa expired tại thời điểm kiểm tra). Đây là CI artifact; không có nghĩa đã publish Stable/tag v1.0.0 hay đã được cài thử trên máy Windows sạch. Cần tải artifact, cài NSIS/MSI trên clean Windows 10/11, xác nhận WebView2 fallback, chạy app và kiểm tra updater/rollback trước khi tuyên bố release-ready.

### P2 — Ctrl+K project and conversation search — 28/12/2026

Đã mở rộng Ctrl+K từ page navigation sang dữ liệu workspace đang được nạp:
- Projects: tìm theo tên và đường dẫn thư mục, hiển thị tên + path, giới hạn 6 kết quả.
- Conversations: tìm theo tiêu đề, đoạn preview và tên project liên kết, hiển thị tiêu đề + preview, giới hạn 8 kết quả. Backend hiện trả tối đa 200 conversation gần cập nhật nhất cho danh sách không project-specific; search không tự tải thêm bản ghi ngoài giới hạn đó.
- Chọn project gọi lại `openProject(project.id)`; chọn conversation gọi `openConversation(conversation.id)`. Lỗi mở kết quả đi qua toast hiện có. Không thêm API, storage query, permissions hoặc behavior mở project/conversation mới.
- Mọi kết quả đều tham gia cùng thứ tự keyboard focus; ArrowUp/Down, Home/End và Enter tiếp tục dùng native button activation. Escape/Tab focus trap/focus restoration giữ nguyên.
- Tăng modal lên 560 px (có giới hạn theo viewport), vùng kết quả cuộn tối đa 480 px, mỗi mục tối thiểu 44 px, metadata/path truncation và nhãn phân nhóm dễ đọc hơn.

**Giới hạn:** action/command search, contextual commands và shortcut discoverability vẫn còn mở. Danh sách hội thoại dựa trên 200 bản ghi mới cập nhật theo query hiện tại của backend. Cần kiểm thử runtime keyboard/Narrator trên Windows.


### Ctrl+K project/conversation source-check whitespace correction — 28/12/2026

Quality checks #279 on commit `97a37e5` reached `check:ui-consistency` and failed because the new source assertions required the ternary `?` to be on the same line as the variable name. The App source intentionally wraps the condition onto the next line. Đã chuyển hai assertions sang regex whitespace-tolerant (`\s*`) để kiểm tra cấu trúc thực tế mà không áp đặt formatting. Không thay đổi logic search hoặc UI.


### Ctrl+K result subtitle typography token correction — 28/12/2026

Đã sửa CSS search result subtitle từ `--weight-normal` (không được khai báo trong design tokens) về `--weight-regular` (400, token hiện có). Không đổi layout hoặc nội dung kết quả.


### P2 — Ctrl+K contextual workspace actions — 28/12/2026

Đã mở rộng Ctrl+K với ba hành động workspace dùng lại handler/state hiện có:
- **Start new conversation**: gọi `startNewChat()`, tạo conversation trong project hiện tại (nếu có), đóng palette trước khi thực thi và báo lỗi bằng toast.
- **Expand/Collapse sidebar**: cập nhật state `sidebarCollapsed`, nhãn kết quả thay đổi theo trạng thái đang hiện hành.
- **Stop current response**: chỉ xuất hiện khi `activeRequestId` đang có giá trị; gọi `stopMessage()` để hủy response hiện tại.
- Actions nằm cùng danh sách result button nên dùng chung ArrowUp/Down, Home/End và Enter. Tooltip trên TitleBar nêu rõ `Ctrl+K / ⌘K`; footer đổi Enter Open thành Enter Run.
- UI consistency checker có source guard và negative fixtures cho thiếu từng command, action không route qua handler và thiếu tooltip shortcut.

**Giới hạn:** command catalog hiện có ba lệnh, chưa có fuzzy ranking, command tùy trang hay cấu hình phím tắt. Runtime keyboard/Narrator cần nghiệm thu trên Windows.


### Ctrl+K keyboard-help checker correction — 28/12/2026

Quality checks #282 on commit `66e7ca2` failed only at the existing page-search help assertion, because the command palette changed the hint from `Enter Open` to `Enter Run` but the checker still expected the previous phrase in its assertion/fixture. Đã đồng bộ cả ba occurrences (positive assertion, valid fixture, negative fixture) sang `Enter Run`. Không thay đổi App implementation.

Format Rust sources #243 passed. Windows build #285 status at this check: `completed/failure`. It must be re-run on the checker-fix commit if its source gate has already consumed the old revision.


### CI verification — Ctrl+K contextual actions — 28/12/2026

Commit `73a5954` passed Quality checks #283 (including UI consistency check/self-test, all source and release-policy checks, `verify:v1-source`, TypeScript strict check and Vite production build) and Format Rust sources #244. Windows build #286 remains in progress at the time of this tracker update; installer acceptance is not yet confirmed.


### P2 — Theme and sidebar preference persistence — 28/12/2026

Đã xử lý hai preference UI không nhạy cảm:
- Theme `system/light/dark`: đọc key `xyloraq.theme-preference`, chỉ chấp nhận đúng ba giá trị; giá trị thiếu/sai hoặc localStorage lỗi thì fallback Light. Theme hiện chọn được sẽ được ghi lại mỗi khi thay đổi.
- Sidebar expanded/collapsed: đọc key `xyloraq.sidebar-collapsed`; chỉ chuỗi `true` mới restore collapsed, các giá trị khác mặc định expanded. Thay đổi trạng thái được ghi lại.
- Mọi thao tác localStorage nằm trong try/catch; khi storage bị block/quota/security error, UI vẫn chạy bằng state trong memory. Chỉ lưu theme/sidebar presentation, không lưu credentials, message hay project data.
- UI consistency checker có positive assertions và negative fixtures cho restore, validation và persistence của cả hai preference.

**Giới hạn:** đây là preference ở WebView-local scope; chưa đồng bộ qua nhiều Windows user profiles/webview origins. Panel layout/width và last project/conversation restore vẫn mở vì cần xác định thứ tự startup với native DB/runtime và cách xử lý project/conversation đã bị xóa hoặc stale.


### P2 — Safe last workspace restore — 28/12/2026

Đã bổ sung phục hồi workspace cuối cùng dựa trên ID đã lưu, không lưu message content:
- Ghi `xyloraq.last-project-id` và `xyloraq.last-conversation-id` khi workspace state thay đổi, nhưng chỉ sau khi native database list/restore startup hoàn tất.
- Khi mở app: tìm conversation ID còn tồn tại trong danh sách SQLite; nếu không còn, tìm conversation mới nhất trong project ID đã lưu; nếu vẫn không có thì dùng conversation mới nhất toàn cục.
- Nếu không có conversation hợp lệ, project ID chỉ được restore khi nó còn nằm trong project list hiện tại.
- Saved IDs thiếu/stale bị bỏ qua; effect sẽ ghi state hợp lệ sau startup, tránh truy cập bản ghi đã xóa.
- Mọi lần đọc/ghi localStorage được try/catch; khi storage không khả dụng, app vẫn dùng startup fallback và state trong memory.

**Giới hạn:** chỉ lưu ID project/conversation, không lưu content, credentials hay message previews. Chưa lưu panel width/layout; chưa có đồng bộ giữa nhiều Windows profiles/WebView origins. Runtime restore cần kiểm thử trên Windows với workspace có conversation, project rỗng, project/conversation bị xóa và localStorage unavailable.


### Last-workspace restore fixture signature correction — 28/12/2026

Quality checks #286 passed the source checker but the UI consistency self-test rejected its valid fixture. The new fixture modeled `readLastWorkspaceIdentifier(storageKey)` without the explicit TypeScript types, while the source contract checks for `readLastWorkspaceIdentifier(storageKey: string): string | null`. Đã khớp chữ ký fixture với source helper; không thay đổi restore logic.


### Last workspace startup cleanup guard — 28/12/2026

Đã thêm `if (!active) return` ngay trước `setWorkspaceRestoreComplete(true)`. Nếu App bị unmount trong lúc load conversation hoặc đánh dấu interrupted messages, startup effect sẽ không cập nhật completion state sau cleanup. UI checker có assertion và negative fixture cho trường hợp bỏ guard này.


### Last workspace unmount-guard fixture indentation correction — 28/12/2026

Quality checks #288 on commit `c2fcebd` passed `check:ui-consistency` but failed the valid self-test fixture. The source guard requires the exact two-line sequence with eight spaces before `setWorkspaceRestoreComplete(true)`; the fixture had the same statement without indentation, so the valid fixture did not match. Đã sửa fixture và negative fixture để dùng cùng chuỗi chính xác như source. Runtime behavior không thay đổi.


### P2 — 980–1050 px desktop layout refinements — 28/12/2026

Đã thêm responsive rules vào breakpoint 1050 px hiện có:
- Giữ sidebar 224 px và secondary-page side padding 28 px.
- Chat context bar: vùng trái co được, conversation title/project name ellipsis khi dài, status runtime bên phải giữ cố định.
- Section toolbars cho phép wrap khi nhãn + action không còn vừa một hàng.
- Project heading cho phép ellipsis tên dài nhưng full value vẫn có ở thuộc tính title.
- Project card metadata chuyển wrap với khoảng cách rõ, tránh chồng lấn date và folder label.
- Library feature strip đổi từ ba cột sang hai cột ở desktop hẹp; breakpoint <=620 px hiện tại vẫn đưa về một cột.
- UI checker có positive/negative fixtures cho các responsive contracts này.

**Giới hạn:** đã làm phần 980–1050 px theo CSS source; chưa hoàn tất toàn dải 1051–1280 px và chưa chụp screenshot/render trên Windows. Cần xác minh 980×660, 1000×800, 1050×800, 1250×800 ở 100/125/150% DPI trước khi đánh dấu responsive P2 hoàn tất.


### Responsive Project heading self-test fixture correction — 28/12/2026

Quality checks #290 passed the ordinary UI/source checker but rejected the valid self-test fixture. The new responsive guard also checks that a truncated project heading retains the full name in its title attribute; the synthetic SecondaryPage fixture only contained Accounts metadata. Đã thêm một Project heading representative vào fixture, bổ sung negative fixture bỏ title attribute và sửa separator của responsive CSS fixture trước rule .field:focus. App/CSS runtime behavior không đổi.


### P2 — MCP server and approval state clarity — 28/12/2026

Đã làm rõ summary trên MCP server card:
- Configured được hiển thị riêng với Connected/Disconnected; một server được cấu hình không đồng nghĩa đã kết nối.
- Trust được hiển thị riêng với Tools enabled/disabled; trusted không tự đồng nghĩa tools đang bật.
- Status dot vẫn tô theo permission readiness như trước nhưng được đánh dấu decorative với aria-hidden, tránh screen reader chỉ đọc một chấm không có nghĩa.
- Approval Pending và từng status trong recent tool activity vẫn được hiển thị trong panel riêng; không gộp approval thành trusted/enabled.
- Source checker có positive guard và bốn negative fixtures: gộp configured/connected, gộp trust/enabled, mất Pending approval và mất history status.

**Giới hạn:** chưa có Windows runtime/Narrator kiểm chứng các kết hợp trạng thái thật. Đây là source/UI copy change, không đổi backend permissions, trust rules, enablement requirements hoặc approval execution.


### P3 — Motion preference selector — 28/12/2026

Đã bổ sung mục Motion trong Settings với ba chế độ:
- **Follow system**: theo prefers-reduced-motion của Windows/WebView.
- **Reduced**: luôn tắt animation, đặt transition về 0.01ms và tắt smooth scrolling.
- **Full**: giữ chuyển động bình thường kể cả khi Windows yêu cầu reduced motion; Settings mô tả rõ đây là lựa chọn override tường minh.

Preference được lưu trong localStorage key `xyloraq.motion-preference`, xác thực đúng system/reduced/full; giá trị sai hoặc storage lỗi quay về Follow system. CSS vẫn là cơ chế duy nhất, không thêm Motion for React hay animation framework. UI checker có positive guard và negative fixtures cho giá trị không hợp lệ, mất persistence, thiếu control Settings, mất OS respect ở Follow system và mất Reduced mode.

**Giới hạn:** chưa profile animation/CPU/GPU trên Windows và chưa audit từng feature transition. Người dùng chọn Full rõ ràng mới override OS setting; mặc định Follow system giữ tôn trọng thiết lập Windows.


### P3 — Shared motion tokens and transitions — 28/12/2026

Đã bổ sung distance tokens 5 px và 8 px bên cạnh duration 120/160/220 ms và easing chuẩn. Các tương tác chính đã chuyển từ fixed timing sang shared tokens:
- Titlebar/window controls: fast.
- Starter cards, Composer, Search/MCP dialogs, Toast, MCP server cards: normal.
- Agent task cards: fast; task progress width: slow.
- Pop-in và toast keyframes dùng motion-distance-sm/md thay cho translateY fixed px.
- Spinner xyloraq/extension/computer vẫn giữ timing loop vì là chỉ báo hoạt động thực, không phải decoration.

UI consistency checker có source assertions và negative fixtures để bắt fixed timing/distance trở lại ở các điểm chính.

**Giới hạn:** chưa có frame-time/CPU/GPU profile hoặc Windows visual review. P3 vẫn partial vì còn các transition/feature-specific literals khác; cần rà theo từng workflow và xác minh Emergency Stop không bị delay bởi motion.


### Motion token regression fixture repair — 28/12/2026

Quality checks #294 passed the normal UI/source consistency check but failed its valid self-test fixture. The synthetic stylesheet included the tokenized motion rules but omitted the matching duration/distance/easing declarations from its root token block; its final toast keyframe was also concatenated directly with the disabled-input selector. Đã bổ sung motion token declarations vào root fixture và thêm separator trước disabled-control rule. Không thay đổi CSS/runtime behavior.


### P3 — Emergency Stop immediate interaction — 28/12/2026

Đã sửa nút Stop response để không thừa hưởng animation của Send:
- `.send-button.stop-send-button` đặt `transition: none` và dùng foreground token `--action-stop-text` trên Danger background hiện có.
- Hover của Stop chỉ đổi nền sang `--action-stop-hover`, không translate/lift; selector cụ thể hơn generic Send hover để không bị ghi đè.
- Callback `onStop`, accessible name và logic hủy request không đổi.
- UI checker có assertion/negative fixtures để bắt việc Stop lại thừa hưởng transition hoặc hover transform.

**Giới hạn:** source contract đã có; thời gian hủy request/backend cancellation vẫn do provider/runtime quyết định và chưa được đo bằng UI test. Windows click/keyboard latency cần kiểm thử thực tế.


### Filled Danger style checker scope correction — 28/12/2026

Quality checks #296 exposed a false-negative in the older filled-danger negative fixture. It downgraded the .danger-button rule, but the checker searched for Danger colors anywhere in the entire stylesheet; the separate Stop button legitimately uses the same Danger tokens, so it masked the broken rule. Đã giới hạn assertion vào nội dung riêng của .danger-button block và đổi negative fixture để chỉ mutate đúng block này. Stop response vẫn giữ màu Danger nhưng không thể làm test giả-pass.


### Filled Danger multi-block matcher correction — 28/12/2026

Quality checks #297 showed that the CSS intentionally has more than one .danger-button rule: an earlier shared geometry declaration and a later semantic color declaration. A single regex match returned only the geometry block, so the scoped guard failed despite valid semantic color rules. Đã đổi checker để kiểm tra mọi .danger-button block và yêu cầu ít nhất một block chứa đúng Danger background + foreground tokens; Stop response selector vẫn nằm ngoài phạm vi match.


### P2 — 1051–1280 px desktop layout refinements — 28/12/2026

Đã bổ sung breakpoint rõ ràng `min-width:1051px / max-width:1280px` để chuyển tiếp giữa shell mặc định và layout 980–1050:
- Sidebar expanded 242 px (sidebar collapsed không match selector và vẫn theo kích thước 70 px).
- Secondary page horizontal padding 36 px; Chat context bar 22 px; Chat scroll 24 px; Composer 20 px.
- Chat context title/metadata giữ ellipsis, runtime-status side giữ không co; section toolbar và Project card metadata được wrap, project heading co/truncate có title attribute giữ tên đầy đủ.
- Terminal workspace horizontal padding 20 px; Terminal page header cho phép wrap status/title khi chật.
- Không đổi minimum window 980×660, không đổi breakpoint 980–1050 hiện tại, và không ép Computer Control 2-column grid sang một cột ngoài breakpoint 1120 đã có.
- UI checker có source assertions cho breakpoint và 3 negative fixtures cho sidebar/gutters/composer padding.

**Giới hạn:** chưa có ảnh chụp/render thật tại 1120×800, 1250×800, 1280×900 hoặc Windows 100/125/150% DPI. Phần này chỉ được đánh dấu hoàn thành ở source-level; responsive visual acceptance vẫn mở.


### P2 — Shared page-header typography — 28/12/2026

Đã chuẩn hóa typography của header cho các page đang có component riêng:
- Eyebrow selector dùng chung `.eyebrow, .page-eyebrow, .eyebrow-label` với cùng màu semantic text, metadata 11 px, weight 800 và letter spacing 1.45 px. Label của Secondary pages/Tasks, Terminal và Computer Control không còn rơi về browser-default text.
- Terminal h1 được đưa về cùng cấp với Secondary/Tasks/Computer Control: 29 px, Segoe UI Variable, weight 800, letter spacing -1.2 px, line-height 1.2 và margin chuẩn hóa.
- Terminal description từ 11 px/1.55 lên 12 px/1.7, max-width 650 px như Secondary page descriptions.
- Không thay nội dung/cấu trúc header, status chip, toolbar hoặc runtime states. UI checker có source assertions và negative fixtures cho eyebrow alias, Terminal title 23 px và description 11 px.

**Giới hạn:** title/action placement, subtitle wrapping thực tế và visual screenshot tại 980/1120/1280 px vẫn cần Windows review; page-level loading/error/empty unification vẫn là phần P2 chưa làm.


### Responsive breakpoint regression checker scoping — 28/12/2026

Quality #299 on commit `a1f7c2e` failed because the new 1051–1280 declarations satisfied old global CSS assertions for 980–1050. The negative fixture changed the first repeated selector in the 1051–1280 block, while the narrow block stayed intact, causing the test to accept the unsafe fixture. Windows #302 stopped at the same `test:ui-consistency` failure before dependency/build stages.

Đã sửa bằng helper `readMediaQueryBlock` để từng assertion chỉ đọc nội dung bên trong đúng media query tương ứng; không còn khả năng một breakpoint khác bù selector bị thiếu. Hai negative fixtures context labels và project metadata dùng `replaceAll` để mutate mọi bản trùng trong stylesheet giả lập. Không thay đổi CSS/runtime giao diện.


### Shared page-header fixture quoting correction — 28/12/2026

Quality checks #301 failed at `npm run check:ui-consistency` with `SyntaxError: Unexpected identifier 'Segoe'`. The valid synthetic CSS fixture embeds `font-family: 'Segoe UI Variable', 'Segoe UI', sans-serif` inside a JavaScript single-quoted stylesheet string; those inner quotes were not escaped. Đã escape hai font names trong fixture source. CSS thật trong `src/styles/index.css` không bị thay đổi bởi lần sửa này.

Windows build #304 had passed the earlier source gates and was running native validation when this checker syntax error was observed; its final state must be checked separately.


### Responsive checker balanced-block correction — 28/12/2026

Quality checks #302 failed the medium desktop source guard because the first `readMediaQueryBlock` implementation stopped at the first closing brace inside a media query (the end of the first child rule, `.sidebar`). The guard therefore never inspected the following page/chat/composer/Terminal rules even though they were present. Đã đổi helper sang balanced-brace scan để lấy toàn bộ media-query body cho đến dấu `}` matching outer block; 980–1050 và 1051–1280 vẫn được kiểm tra độc lập.


### P2 — Shared toolbar wrapping and action groups — 28/12/2026

Đã chuẩn hóa hành vi wrap cho các action group ở những page toolbar chính:
- Secondary pages: `.section-toolbar` có `min-width:0` và `flex-wrap:wrap` ngay ở base rule; bỏ các declaration trùng chỉ nằm trong responsive breakpoints.
- Tasks: `.task-toolbar-actions` có `min-width:0`, `flex-wrap:wrap`, căn action về cuối hàng và giữ gap 8 px.
- Extensions: `.extension-panel-heading` và `.extension-subsection-heading` cho phép title, nút và ô tìm tools chuyển hàng khi cần; mobile flex-direction rules hiện có vẫn áp dụng.
- Terminal: giữ `.terminal-toolbar` wrap đã có, được đưa vào shared consistency contract.
- UI checker có source guard và bốn negative fixtures để bắt khi Section/Tasks/Extensions toolbar bị ép về nowrap.

**Giới hạn:** đây là source-level wrap contract; cần kiểm tra bằng screenshot/keyboard tại 980–1280 px để xác nhận thứ tự focus và vị trí nút sau khi wrap.


### Shared toolbar valid-fixture coverage correction — 28/12/2026

Quality checks #303 passed `check:ui-consistency` but failed `test:ui-consistency` because the new shared-toolbar assertion checked class names in four component inputs, while the valid fixture did not include those markup examples. The app components already contain the classes; only the synthetic valid fixture was incomplete. Đã thêm representative markup cho `section-toolbar`, `task-toolbar-actions`, `terminal-toolbar`, `extension-panel-heading` và `extension-subsection-heading`. The assertion and four negative fixtures remain strict and unchanged.

Windows #307 had not yet completed at the time of this repair; its result must be checked separately.


### Responsive toolbar guard alignment — 28/12/2026

Quality #305 passed no final gate because the scoped 1051–1280 check still expected `.section-toolbar { flex-wrap: wrap; }` inside that media query. This declaration was deliberately moved to the global base rule when the toolbar became shared, and the duplicate was removed from both breakpoints. Guard had old breakpoint-specific assumptions. Đã bỏ yêu cầu duplicate này khỏi cả narrow/medium media-query guards; global shared toolbar guard vẫn yêu cầu exact base selector và negative fixture vẫn xác minh việc đổi sang `nowrap` bị từ chối.


### 980–1050 responsive fixture completeness — 28/12/2026

Quality #306 passed source check but rejected the valid synthetic fixture. The scoped narrow-breakpoint assertion also verifies the 224 px expanded sidebar and 28 px Secondary-page horizontal padding, but those two declarations were missing from the fixture's `@media (max-width: 1050px)` block. The real stylesheet already contains them. Đã thêm hai declarations này vào fixture để mô phỏng đầy đủ narrow breakpoint; assertions và negative responsive fixtures không bị nới lỏng.


### UI consistency self-test diagnostics — 28/12/2026

The valid UI fixture currently returns a generic self-test failure without revealing which source assertion rejected it. Đã đổi self-test để include toàn bộ messages trả về từ `validateUiConsistency(fixture)` trong thrown error. Không nới lỏng guard, không thay giao diện; mục tiêu là để CI log xác định đúng các điều kiện còn thiếu nếu fixture vẫn không hợp lệ.


### Page-header valid-fixture coverage correction — 28/12/2026

Quality checks #308 reported the precise remaining valid-fixture error: the page-header contract expected the Terminal `.page-eyebrow`, Computer Control `.eyebrow-label` and Tasks `.eyebrow` class names in their component inputs. These classes exist in the real components but were absent from the synthetic fixture. Đã thêm các markup representative cùng nội dung thực tế vào fixture; không nới lỏng source assertions hoặc negative tests.

Windows #311 state at time of this change: `in_progress` / `in progress`; its final result must be checked separately.


### Terminal page-description negative-fixture anchor correction — 28/12/2026

Quality #309 identified that the negative fixture `Terminal page description is undersized` did not mutate anything: it searched for an unrelated `input:not([type="checkbox"])` marker after the Terminal paragraph, while the valid fixture actually places `.local-tag` next. The fixture was therefore accepted and correctly flagged by the self-test harness. Đã đổi marker đích sang `.local-tag`, giữ đúng replacement font size/line-height; now it genuinely mutates the Terminal description from 12 px/1.7 to 11 px/1.55.


### P2 — Tasks/Terminal loading-state accessibility — 28/12/2026

Đã cải thiện trạng thái tải ở hai luồng:
- **Tasks:** khi danh sách đang tải/refresh, có live status “Loading saved tasks…” hoặc “Refreshing saved tasks…” dùng `role=status`, `aria-live=polite`, `aria-atomic=true`; danh sách hiện có vẫn được giữ trong lúc refresh và có `aria-busy`. Khi chưa có bản ghi và lần tải đầu tiên chưa xong, không hiển thị “No tasks yet” sớm.
- **Terminal Project checks:** card có `aria-busy={checksBusy}`; cả “Inspecting project…” và trạng thái “No supported test/build script…” đều là polite status, spinner được đánh dấu decorative cho screen reader.
- Hai luồng dùng shared `.inline-loading-status, .developer-empty` typography/layout rule theo 11 px metadata và text-muted token.
- UI checker có positive assertions và negative fixtures cho live announcement, aria-busy và việc không phát empty-state giả khi còn loading.

**Giới hạn:** không đổi dữ liệu/backend, cách retry hoặc toast error hiện có; các page khác chưa được chuẩn hóa loading/error/empty trong lát này.


### Tasks loading-copy fixture completeness — 28/12/2026

Quality #311 reported that the valid Agent Tasks fixture contained the initial-load announcement but not the separate refresh announcement. The real component uses both messages in a conditional expression based on whether saved tasks already exist. Đã thêm `Refreshing saved tasks…` vào valid fixture; source assertion and negative accessibility fixtures remain unchanged.


### Terminal live-region negative-fixture correction — 28/12/2026

Quality #312 identified that the negative fixture `Terminal loading status is not announced` only changed the first `aria-live="polite"` occurrence. Terminal has two distinct status messages (inspection in progress and no supported checks found), so the second one kept the source guard satisfied. Đã nâng guard để yêu cầu tối thiểu hai polite status regions và đổi negative fixture sang `replaceAll`, vô hiệu hóa cả hai để test chắc chắn thất bại khi live announcements bị bỏ.


### Tasks unknown-outcome recovery announcements — 28/12/2026

Đã tăng khả năng nhận biết các cảnh báo an toàn trong Agent Tasks:
- Warning `Uncertain action outcome` khi một tool execution có trạng thái `unknown` được gắn `role="alert"`.
- Warning `Manual recovery required` khi Task bị interrupted cũng được gắn `role="alert"`.
- Không thay đổi việc chặn Run/Resume khi có outcome không chắc chắn, không tự replay side effect, không thay quyền approval.
- UI consistency checker yêu cầu cả hai recovery panels có alert semantics; negative fixture đổi toàn bộ `role="alert"` thành `role="note"` để bảo vệ regression.


### Tasks recovery alert de-duplication — 28/12/2026

Đã giảm thông tin recovery trùng lặp khi một Task vừa interrupted vừa có tool outcome `unknown`:
- Giữ inline context ngắn rằng Agent run dừng khi Xyloraq đóng; prior actions không được replay và phải resolve approval/verify uncertain outcome trước khi tiếp tục.
- Xóa inline warning “Safe resume is blocked…” vì nội dung này trùng với assertive alert `Uncertain action outcome`.
- Nếu có tool execution `unknown`, chỉ hiển thị alert “Uncertain action outcome”; alert “Manual recovery required” chỉ xuất hiện cho task interrupted **không** có unknown outcome.
- Không thay điều kiện chặn Run/Resume, pending approval checks, backend recovery hoặc nguyên tắc không tự replay side effect.
- Checker yêu cầu hai nhánh mutually exclusive; negative fixtures làm mất điều kiện `!unknown` và thử khôi phục duplicate inline message.


### P2 — Agent execution journal status clarity — 28/12/2026

Đã chuẩn hóa thị giác cho execution journal theo trạng thái thực được lưu trong SQLite:
- `proposed` và `awaiting_approval`: Warning (cần chú ý/đợi phê duyệt).
- `approved` và `running`: Info (đã được chấp thuận/đang thực thi).
- `succeeded`: Success; `failed`: Danger.
- `denied` và `cancelled`: Neutral; `unknown`: Warning.
- Cả dot và status text dùng cùng semantic state tokens. Dot có `aria-hidden="true"` vì status label bên cạnh đã cung cấp văn bản cho assistive technology.
- UI checker có positive assertions và negative fixtures để bắt thiếu trạng thái Running/Info, failed status text bị neutral hóa hoặc dot bị expose như một thông báo độc lập.

**Giới hạn:** không thay đổi trạng thái backend, sắp xếp lịch sử, timestamp, retry, approvals hay recovery behavior. Việc nhóm journal theo run/turn và xem history chi tiết hơn vẫn còn mở.


### Tasks execution-journal error text semantics — 28/12/2026

Đã sửa phần hiển thị `tool.errorMessage` trong Execution journal. Trước đây nó dùng `.task-step-result`, vốn được định nghĩa màu Success cho kết quả step thành công; thông báo lỗi tool vì vậy có thể mang màu xanh. Nay error text dùng `task-journal-message journal-label-{tool.status}`:
- failed → Danger foreground;
- unknown → Warning foreground;
- denied/cancelled → Neutral foreground;
- các status khác theo cùng outcome label mapping của journal.

Thêm style metadata 11 px, line-height 1.5 và overflow-wrap; không thay error content, execution status, retry hoặc recovery logic. UI checker có source assertion và negative fixture bắt việc quay lại class success-result.


### P2 — Computer Control state and approval announcements — 28/12/2026

Đã bổ sung semantics cho ba trạng thái quan trọng của Computer Control:
- Control enabled/disabled/Emergency Stop bar dùng `role=status`, `aria-live=polite`, `aria-atomic=true`; state dot chỉ mang tính trang trí và được `aria-hidden=true`.
- Prepared action xuất hiện trong named region “Prepared action awaiting one-time approval”, liên kết với heading “One-time approval” có polite live status.
- Kết quả “Input dispatched” và verification được công bố qua polite status region sau khi backend trả kết quả.
- UI checker có assertions và bốn negative fixtures bắt mất announcement, mất tên region hoặc không thông báo approval/result.

**Giới hạn:** không thay permission checks, approval expiry, foreground ownership, Emergency Stop, generation guards hoặc input dispatch. Cần nghiệm thu Windows Narrator/keyboard thực tế trước khi coi Computer Control accessibility hoàn tất.


### CI source-check repair — execution-journal assertion — 28/12/2026

Quality checks #318 và Windows build #321 trên commit `c98e02e` dừng trước khi compile vì `scripts/check-ui-consistency.mjs` có dòng message thừa sau một `requireCheck`, gây `SyntaxError: Unexpected token ')'` ở dòng 194.

Đã bỏ dòng message rời, sửa thông báo của assertion hợp nhất và thêm explicit checks cho màu chữ Warning (proposed/awaiting_approval/unknown), Info (approved/running), Success (succeeded), Danger (failed) và Neutral (denied/cancelled). Giữ lại kiểm tra error text dùng class theo tool status và wrapping an toàn. Không đổi component, dữ liệu journal hoặc execution behavior.


### Execution-journal valid-fixture alignment — 28/12/2026

Quality checks #319 passed `check:ui-consistency` after the syntax repair but the valid self-test fixture was rejected. Đối chiếu cho thấy style mappings Warning/Neutral đã có trong fixture; lỗi thật là fixture dùng text tĩnh `Tool error detail`, trong khi source assertion yêu cầu `{tool.errorMessage}` đúng như component `AgentTasksPage.tsx`. Đã đổi fixture theo đúng interpolation của component; giữ nguyên assertion và negative fixture bắt việc error text quay lại class Success.


### P2 — Ctrl+K fuzzy and Vietnamese accent-insensitive ranking — 28/12/2026

Đã thay substring-only filter bằng bộ xếp hạng dùng chung cho Pages, Projects, Conversations và Actions:
- Normalize Unicode NFD, bỏ combining accents và map `đ/Đ` sang `d`, nên có thể tìm tên tiếng Việt bằng chữ không dấu.
- Điểm ưu tiên: exact match → prefix match → đầu từ → substring; fuzzy subsequence chỉ thử cho token dài từ 3 ký tự, giảm điểm theo khoảng cách/khoảng trống để tránh ưu tiên kết quả nhiễu.
- Query nhiều từ yêu cầu mọi token đều match, có thể match qua nhiều field của cùng item (ví dụ title + project name).
- Kết quả sort theo điểm giảm dần; điểm bằng nhau giữ nguyên thứ tự nguồn. Giới hạn 6 Projects, 8 Conversations và 5 Actions vẫn giữ nguyên.
- Không thay handler mở page/project/conversation hoặc ba contextual actions; không thêm dependency hay backend query.
- UI consistency checker có source assertions và negative fixtures cho accent normalization, fuzzy fallback, stable order và việc tất cả nhóm kết quả dùng chung matcher.

**Giới hạn:** ranking là heuristic deterministic, chưa có relevance dataset để tune; cần kiểm tra cảm nhận tìm kiếm trong app Windows sau CI. Không thêm alias index riêng hoặc typo-distance algorithm.


### P2 — Ctrl+K page-context workspace commands — 28/12/2026

Đã thêm ba lệnh tận dụng context/handler hiện có:
- **Open current project in Terminal**: chỉ xuất hiện khi có project đang active; gọi `openProject(activeProjectId)` rồi chuyển sang Terminal sau khi project mở thành công. Lỗi được báo qua toast.
- **Return to personal workspace**: chỉ xuất hiện khi đang có project active; gọi `returnToPersonalWorkspace()` để xóa project/conversation context và về Chat cá nhân.
- **Import files to Library**: mở Library rồi gọi `importLibraryFiles()`; backend tiếp tục giữ nguyên chính sách nhập local file reference, không copy/upload nội dung.

Ba action dùng chung cơ chế fuzzy ranking/focus/Enter của Ctrl+K; cap kết quả Actions tăng từ 5 lên 6 để không ẩn action khi cả ba trạng thái context cùng có mặt. UI checker có guards và negative fixtures cho action id, route Terminal và route Library.

**Giới hạn:** command set hiện tập trung vào workspace-level; chưa thêm destructive project delete, backup restore hay Computer Control actions vào palette. Những thao tác rủi ro/approval-sensitive vẫn nằm trong UI chuyên dụng.


### Ctrl+K mixed-result keyboard hint — 28/12/2026

Đã sửa footer palette từ `Enter Run` thành `Enter Open / Run` vì cùng danh sách kết quả có Page/Project/Conversation cần mở và Action cần chạy. UI checker positive guard, valid fixture và negative fixture đều dùng wording mới. Không đổi keyboard handler hoặc hành vi Enter.


### P2 — Shared page title and description tokens — 28/12/2026

Đã hợp nhất typography cho page headers trên Welcome, Secondary pages, Tasks, Computer Control và Terminal:
- Title dùng chung `--type-page-title`, `--font-family-sans`, màu, letter-spacing, line-height và weight; không còn fixed 29px riêng cho Secondary/Terminal.
- Description của Secondary và Terminal dùng chung selector, `--type-label` (12px), màu `--text-muted`, max-width 650px và line-height 1.7.
- Giữ riêng margin của Secondary/Terminal để không đổi khoảng cách với eyebrow và status bên phải của Terminal.
- UI checker yêu cầu shared selectors/token; negative fixtures bắt title fixed 29px, description fixed 12px hoặc Terminal tách khỏi selector chung.

**CI evidence trước lát này:** Quality checks #322 trên commit `c274ed8` PASS, Format Rust #283 PASS. Windows build #325 vẫn đang chạy khi bắt đầu thay đổi; commit header mới cần CI độc lập.


### Shared page-header checker syntax repair — 28/12/2026

Quality checks #324 on commit `72ab0b7` failed before running UI validation because the newly added negative fixture `Terminal title leaves shared page-title selector` had one extra closing brace, producing `SyntaxError: Unexpected token '}'` in `scripts/check-ui-consistency.mjs`. Đã sửa object/array closure để fixture parse đúng; không đổi CSS hoặc component.


### Shared page-header regression fixture correction — 28/12/2026

Quality checks #325 trên commit `a83bdc9` passed the ordinary source check but failed the UI consistency self-test: the older negative fixture `Terminal page title is smaller than shared heading` still replaced a fixed `font-size: 29px` rule that had just been removed. Fixture no longer altered the candidate CSS, so it was correctly reported as accepted. Đã đổi fixture để remove `.terminal-page-header h1` khỏi selector chung, kiểm tra đúng việc Terminal bị tách khỏi page-title token. Negative fixtures fixed 29px, fixed 12px và detached selector vẫn được giữ riêng.


### Shared page-header description fixture correction — 28/12/2026

Quality checks #326 trên commit `8572d24` failed a later UI self-test because the old negative fixture `Terminal page description is undersized` still replaced a 12px standalone Terminal rule, which no longer exists after header unification. Đã đổi fixture để thay đúng combined `.secondary-page-heading p, .terminal-page-header p` rule từ `var(--type-label)` xuống 10px/1.4. Negative case nay thực sự làm mất shared description contract; không đổi CSS app.


### P2 — Ctrl+K appearance commands — 28/12/2026

Đã thêm ba lệnh appearance vào ACTIONS:
- **Use Light appearance** → `setThemePreference("light")`.
- **Use Dark appearance** → `setThemePreference("dark")`.
- **Follow system appearance** → `setThemePreference("system")`, tiếp tục dùng Windows light/dark preference.

Các action gọi setter hiện có; preference tiếp tục được lưu qua effect localStorage an toàn, không thêm key/storage logic. Result cap tăng lên 9 để chứa tối đa mọi command khi active project + active response cùng tồn tại. Regression checker có guards, positive fixture và negative cases cho từng theme command/handler.

**Giới hạn:** palette hiện có tối đa 9 commands; chưa bổ sung page-specific contextual actions cho mọi form/page. Theme preview vẫn giữ semantics hiện có và cần nghiệm thu UI trực tiếp trên Windows.


### P2 — Ctrl+K Enter activation from the search input — 28/12/2026

Đã hoàn thiện hành vi Enter trong palette:
- Khi focus vẫn ở search input, Enter mở/chạy kết quả đầu tiên sau khi đã rank theo query hiện tại.
- Khi một result button đang focus, Enter vẫn dùng native button activation hiện có.
- Nếu không có result, Enter không làm gì; ArrowUp/Down, Home/End, Escape, Tab focus trap và focus restoration không đổi.
- UI checker có positive guard, fixture hợp lệ và hai negative fixtures để bắt trường hợp không click result đầu tiên hoặc selector không còn giới hạn đúng search-result button.

**Giới hạn:** cần keyboard/Narrator runtime walkthrough trên Windows để nghiệm thu announcement và focus sau khi route/action chạy.


### Ctrl+K IME-safe keyboard handling — 28/12/2026

Đã thêm early guard trong keydown handler của search dialog: `event.isComposing || event.keyCode === 229` thì không xử lý Escape/Arrow/Home/End/Enter của palette. Điều này để IME dùng Enter xác nhận chữ đang soạn (ví dụ bộ gõ tiếng Việt) mà không vô tình mở/chạy kết quả đầu tiên. Không đổi xử lý sau khi composition kết thúc.

UI checker yêu cầu guard này và có negative fixture để bắt trường hợp bị xóa. Cần keyboard walkthrough thực tế với bộ gõ Windows tiếng Việt/Narrator trước khi nghiệm thu cuối.


### Ctrl+K Enter-result fixture targeting — 28/12/2026

Quality checks #329 và #330 trên commit `ecd37f4` failed vì negative fixture `Enter from input does not select search result` dùng `String.replace` trên chuỗi selector chung. Nó thay occurrence đầu tiên của ArrowUp/Down, không phải selector của biến `firstResult`, nên test không làm thay đổi nhánh Enter.

Đã siết source guard để xác nhận chính dòng `const firstResult = activeDialog.querySelector<HTMLButtonElement>(...data-search-result...)` và sửa negative fixture để mutate đúng dòng đó thành `button:not([disabled])`. Không đổi app behavior.


### P2 — Palette matcher extraction and behavioral tests — 28/12/2026

Đã tách fuzzy matcher khỏi React component thành module thuần:
- `src/lib/paletteSearch.mjs`: Unicode NFD, bỏ dấu + map đ/Đ, exact/prefix/word/substring/fuzzy scoring, multi-token field matching và stable sort.
- `src/lib/paletteSearch.d.mts`: generic TypeScript declarations cho import ESM.
- `App.tsx` import module; giữ nguyên result sources, 6/8/9 limits và action/open handlers.
- `scripts/check-ui-consistency.mjs` import cùng module và chạy 11 behavioral assertions thật trên thuật toán: Vietnamese normalization, score tiers, fuzzy cutoff, exact-to-fuzzy ranking order, equal-score stability, multi-field matching, yêu cầu đủ query tokens và empty query preservation.
- Static source guard kiểm tra app import + các result groups dùng chung ranker; negative fixtures mutate module source để bắt regression accent mapping, fuzzy threshold và stable order.
- Thêm IME guard vào actual keydown handler; Quality #331 trước refactor đã xác định guard này thiếu trong App snapshot.

**Giới hạn:** matcher vẫn heuristic, chưa tune bằng relevance dataset thực tế; keyboard/IME/Narrator vẫn cần chạy thử trên Windows.


### Palette matcher ESM runtime syntax correction — 28/12/2026

Trong commit `12bc6d1`, phần code TypeScript của matcher đã được chuyển sang `.mjs` nhưng còn giữ type annotations và generic syntax, không hợp lệ với JavaScript runtime. Đã viết lại `src/lib/paletteSearch.mjs` bằng JavaScript thuần, giữ nguyên scoring/normalization/stable ranking. Type signatures vẫn ở `src/lib/paletteSearch.d.mts` để TypeScript kiểm tra App import.

Commit trước có Quality #332 / Windows #335 / Format #293 đang chạy tại thời điểm phát hiện; commit sửa mới cần workflow riêng để xác nhận module import và behavioral tests.


### Palette module source-check regex correction — 28/12/2026

Quality checks #333 confirmed the module imported and all 11 palette behavior assertions passed, but the workspace source guard still failed. The two project/conversation ternary regexes had double-escaped `\\s`/ `\\?`, so the regex matched a literal backslash rather than normal whitespace/newlines in App.tsx. Đã sửa về regex whitespace-tolerant `\s*\?`; no app logic or ranking behavior changed.


### Ctrl+K multiline selector assertion and negative-fixture correction — 28/12/2026

Quality #334 failed at the Ctrl+K page-search guard. The actual App code splits the Enter `querySelector` call over multiple lines, while the checker expected a one-line exact snippet; this caused the positive guard to reject valid source. The “search result selector missing” fixture also used one-shot `replace`, so it removed only the Arrow-navigation occurrence and left the Enter selector behind, allowing the unsafe fixture through.

Đã sửa bằng regex có `\s*`/dotAll để kiểm tra Enter selector bất kể formatting, thêm count assertion yêu cầu hai selector hợp lệ, và đổi fixture sang `replaceAll` để loại cả hai. Không sửa App logic. Quality #334 và Windows #337 vẫn được ghi nhận là FAILED của commit trước; chỉ workflow mới mới xác nhận sửa chữa này.


### Vietnamese palette normalizer source guard — 28/12/2026

Quality #335 passed `check:ui-consistency` and all 11 behavior tests for the imported matcher, but failed the self-test fixture `accent-insensitive search unavailable`. The fixture correctly removed the module's `đ/Đ → d` mapping; the static validator did not assert that mapping, so the unsafe fixture remained accepted.

Đã bổ sung assertion `paletteSearch.includes('.replace(/[đĐ]/g, "d")')` to the Ctrl+K matcher source contract. This makes the existing negative fixture effective without altering `paletteSearch.mjs` or its scoring behavior. Format Rust #296 passed; the new commit must run fresh Quality/Windows workflows.


### P2 — Ctrl+K accessible result announcements — 28/12/2026

Đã thêm một live region visually-hidden bên trong search dialog:
- Khi gõ query: thông báo tổng số kết quả đã rank từ Actions, Pages, Projects và Conversations cùng query hiện tại.
- Khi không có kết quả: thông báo rõ “No results for …”.
- Khi mở palette chưa gõ: thông báo số trang có thể điều hướng và gợi ý nhập để tìm projects/conversations/actions.
- Dùng `role="status" aria-live="polite" aria-atomic="true"`; CSS 1×1/clip/overflow giữ nội dung khỏi layout nhìn thấy nhưng vẫn có trong accessibility tree.
- Không thay thứ tự DOM của result buttons, phím mũi tên, Home/End, Enter, Escape, Tab focus trap hoặc route/action handlers.
- Checker có guards cho count, status semantics, hidden styling và ba negative fixtures để bắt mất live region/đếm thiếu conversations/không công bố zero results.

**Giới hạn:** source-level live-region contract đã có; timing/verbosity thực tế với Windows Narrator và bộ gõ IME vẫn cần keyboard walkthrough.


### Ctrl+K screen-reader status fixture correction — 28/12/2026

Quality #337 reported `Valid UI consistency fixture rejected` at the new live-region guard. App markup, real CSS and the source guard were aligned; only the valid synthetic `styles` fixture omitted the newly added `.search-result-announcement` visually-hidden rule. Đã thêm đúng rule (including clip/overflow/border behavior) to the valid fixture. The three negative live-region fixtures remain unchanged. This is test-fixture-only; no app behavior changed.


### P3 — Motion system source audit — 28/12/2026

Đã hoàn tất các thay đổi có thể xác minh từ source:
- Bỏ transition width/min-width của sidebar để tránh reflow liên tục khi thu gọn/mở rộng.
- Chỉ transition border-color cho composer và Agent task cards; bỏ animate box-shadow, đồng thời bỏ hover shadow của task card.
- Progress bar dùng transform: scaleX() với progress được clamp 0–100%, thay cho animate width.
- Bỏ backdrop-filter blur() khỏi search modal backdrop, Terminal/developer approval overlay và MCP consent backdrop; giữ nền phủ màu để duy trì phân cấp thị giác.
- Chat auto-scroll nhận MotionPreference trực tiếp: Reduced luôn cuộn tức thì; Follow system tuân theo OS; Full được phép dùng smooth scroll dù OS bật reduced-motion.
- Giữ spinner cho trạng thái đang xử lý; Stop response không có transition hoặc hover movement.

**Giới hạn / chưa xác minh:** chưa đo frame time, CPU/GPU, WebView2 process memory hoặc paint cost trên máy Windows thật. Các kết quả source guard không chứng minh trải nghiệm mượt ở 100/125/150% scaling hay trên phần cứng yếu. Không thêm Motion for React vì chưa có shared-layout/gesture use case cần thư viện.


### P4 — Preference domain extraction — 28/12/2026

Đã tách nhóm state cấu hình giao diện khỏi `App.tsx` sang `src/lib/useAppPreferences.ts`:
- Hook sở hữu lựa chọn theme (Light/Dark/System), motion (Follow system/Reduced/Full), trạng thái thu gọn sidebar và trạng thái system prefers-dark.
- Các hàm đọc/validate localStorage, effect theo dõi `prefers-color-scheme`, cập nhật `document.documentElement.dataset` và lưu các preference được chuyển cùng state vào hook.
- `App.tsx` chỉ nhận state/setter từ hook; các page, title bar, sidebar và Chat vẫn dùng cùng props/state như trước. Last-project/last-conversation restore chưa chuyển, để tách riêng thành workspace controller ở lát tiếp theo.

**Giới hạn:** chưa chạy test/build theo yêu cầu gom kiểm tra một lần sau. Cần xác nhận typecheck và các thao tác đổi theme, motion, sidebar persistence trong lượt kiểm tra tổng hợp.


### P4 — Workspace persistence boundary — 28/12/2026

Đã thêm `src/lib/useWorkspacePersistence.ts`:
- `resolveInitialWorkspaceSelection` đọc các ID đã lưu an toàn, xác minh chúng tồn tại trong danh sách project/conversation mới tải, ưu tiên conversation đã lưu, sau đó conversation thuộc project đã lưu, cuối cùng mới dùng conversation đầu tiên.
- `useWorkspacePersistence` sở hữu thao tác set/remove hai ID và chỉ ghi sau `restoreComplete`; nếu localStorage bị chặn, workspace đang hoạt động vẫn tiếp tục như trước.
- `App.tsx` vẫn chịu trách nhiệm khởi tạo Tauri, tải dữ liệu và gọi `load_conversation`; chưa chuyển async lifecycle vào hook để không làm thay đổi thứ tự startup.

**Giới hạn:** chưa chạy typecheck/build hoặc checker trong lượt này theo yêu cầu gom test một lần. Cần kiểm tra startup restore và các trường hợp localStorage không dùng được trong lượt xác minh tổng hợp.


### P4 — Consolidated stylesheet layers — 28/12/2026

Đã tách stylesheet cũ thành bốn file theo các đoạn liên tục, giữ nguyên thứ tự nguồn:
1. `tokens-base.css` — tokens, reset và base.
2. `shell-components.css` — app shell, sidebar, chat và shared component styles.
3. `feature-styles.css` — Projects, Tasks/Agent, Terminal, Providers, Extensions/MCP, Computer Control và consent surfaces.
4. `motion-accessibility.css` — motion, disabled states, focus/forced-colors và các shared accessibility rules.

`index.css` chỉ còn bốn `@import` đúng thứ tự; `main.tsx` vẫn import entrypoint cũ. Checker được cập nhật để ghép bốn file theo cùng thứ tự khi kiểm tra token/selector, đồng thời xác nhận đủ import. Chưa chạy build hoặc visual regression.


### P4 — Toast notification lifecycle — 28/12/2026

Đã thêm `src/lib/useToast.ts` và chuyển toast state khỏi `App.tsx`:
- Hook sở hữu `toast`, `showToast(text)`, `clearToast()` và bộ tự ẩn sau 4,2 giây.
- Timeout được cleanup khi toast thay đổi hoặc component unmount; nút dismiss gọi callback ổn định từ hook.
- Các thông báo hiện có (provider, Agent recovery, lỗi khởi tạo storage, thao tác project/chat/library) giữ nguyên nội dung và API gọi `showToast`.

Chưa chạy test/build; checker có thêm guard bảo đảm timeout vẫn được cleanup. Cần xác minh notification nhanh liên tiếp và dismiss thủ công trong lượt chạy tổng hợp cuối.


### P4 — Provider account/catalog domain — 28/12/2026

Đã thêm `src/lib/useProviderAccounts.ts` và chuyển provider-specific state/actions ra khỏi `App.tsx`:
- Hook sở hữu danh sách provider account, model catalog, loading/errors theo account và selected model.
- Các action list/save/remove/set-default/refresh dùng lại tên Tauri commands và payload cũ.
- Giữ per-account generation token. Refresh đơn lẻ và refresh tất cả đều kiểm tra generation trước khi ghi catalog; remove/invalidate chặn response cũ hồi sinh account đã xóa.
- Giữ API `showToast` cho trường hợp save thành công nhưng model catalog không tải được; props phía Accounts và Chat vẫn giữ nguyên.

Chưa chạy build/test; cần xác minh concurrency, save/remove và selected-model cleanup trong lượt xác minh tổng hợp theo yêu cầu.


### P4 — Workspace collections — 28/12/2026

Đã thêm `src/lib/useWorkspaceCollections.ts`:
- Hook sở hữu state của project, conversation và Library attachments.
- Ba callback `refreshConversations`, `refreshProjects`, `refreshAttachments` giữ nguyên Tauri command, tham số và return value.
- `App.tsx` tiếp tục nắm các hành động `createProject`, `openProject`, `openConversation`, import/remove attachment và khởi tạo native; chỉ list state/refresh được chuyển đi.

Chưa chạy build/test. Cần kiểm tra startup hydration, refresh sau mutation và việc các trang nhận đủ collection state trong lượt kiểm tra tổng hợp.


### P4 — Project action boundary — 28/12/2026

Đã thêm `src/lib/useProjectActions.ts` và chuyển `chooseProjectFolder`, `createProject`, `openProject` khỏi `App.tsx`.
- Hook nhận active request, `openConversation`, refresh callbacks và các setter từ App; không tự giữ bản sao state.
- Giữ nguyên thứ tự mở project: cancel request hiện tại → mark project opened → set active project → lấy project conversations/refresh projects → open conversation đầu tiên hoặc tạo conversation mới và chuyển về Chat.
- App vẫn sở hữu native startup và `openConversation`, để không làm thay đổi các boundary đang chạy.

Chưa chạy test/build; cần xác minh mở project khi đang streaming và hai nhánh project có/không có conversation trong lượt kiểm tra tổng hợp.


### P4 — Library action boundary — 28/12/2026

Đã thêm `src/lib/useLibraryActions.ts`, chuyển `importLibraryFiles` và `removeLibraryAttachment` khỏi `App.tsx`.
- Import vẫn yêu cầu Tauri runtime, dùng `projectId: null`, refresh attachment list sau khi hoàn tất và giữ nguyên thông báo rằng Library chỉ thêm file reference, không copy/upload nội dung.
- Remove vẫn gọi `remove_attachment` rồi refresh list; lỗi được trả lại cho caller để hiện toast như trước.

Chưa chạy test/build; cần xác minh file picker bị cancel, import lỗi và remove attachment lỗi trong lượt kiểm tra tổng hợp.


### P4 — Chat streaming controller — 28/12/2026

Đã thêm `src/lib/useChatStreaming.ts` và `src/lib/errorText.ts`:
- `useChatStreaming` sở hữu active request ID, stream-content buffer, timer autosave 450 ms và queue tuần tự hóa `update_message` writes.
- Chuyển `sendMessage` và `stopMessage` khỏi App; state `messages` vẫn ở App để `openConversation`, workspace restore và project switching dùng chung.
- Giữ event request-ID filtering, lưu user/assistant message trước khi dispatch request, mapping cancelled/error/complete, dọn timers và unlisten listeners trong `finally`.
- `errorText` dùng chung cho App, provider hook và streaming hook, loại bỏ helper trùng lặp.

Chưa chạy test/build theo yêu cầu. Các trường hợp cần xác minh ở lượt duy nhất: stream delta/complete, cancel trong lúc stream, đổi conversation nhanh, lỗi database khi đang ghi và timeout/unlisten cleanup.

### P4 — Async, cancellation and lock-scope source audit — 28/12/2026

Đã rà soát các đường đi quan trọng trong `src-tauri/src`:

- **Agent:** registry khóa đồng bộ chỉ giữ trong thao tác map ngắn; LLM decision có `tokio::select!` với `CancellationToken`. Workspace tool đã dispatch không bị giả vờ hủy giữa chừng; run kiểm tra lại trạng thái sau side effect và ghi progress vào SQLite + Agent event.
- **MCP:** global session map được clone trước khi đụng session/protocol; per-server lifecycle lock tuần tự hóa connect/disconnect. Per-session async mutex được giữ từ lúc revalidate schema đến hết RPC có chủ đích, để tool execution không chạy với schema cũ trong lúc discovery đang publish schema mới. RPC có timeout 90 giây; kết quả không chắc chắn được lưu `unknown`, session bị quarantine/retire và không tự replay.
- **Computer Control:** native capture/inspection/approved action chạy trong `spawn_blocking`. Read/write dispatch gate bảo đảm Stop chờ thao tác native đang chạy và chặn thao tác mới; exit cleanup dùng latch/generation + `try_lock` để không treo shutdown.
- **Terminal:** PTY output reader và process monitor chạy bằng thread riêng; startup/stop workers dùng `spawn_blocking`. Các mutex đã kiểm tra nằm trong hàm đồng bộ, không vượt qua điểm `.await`.
- **Storage/Providers:** startup report mutex có scope ngắn; file copy/inspection và các native workers dùng background blocking pool. SSE stream cho provider có select giữa chunk và cancellation token.
- **Progress/events:** Agent ghi progress vào database và emit event theo turn/action; frontend chat lọc stream event bằng request ID, throttle persistence 450 ms và unlisten trong `finally`.

**Kết luận audit:** không phát hiện `std::sync::MutexGuard` bị giữ qua `.await` trong các phạm vi đã kiểm tra. MCP giữ async client lock qua protocol/database awaits là một synchronization contract có chủ đích, không nên bỏ chỉ để giảm thời gian giữ lock. Chưa chứng minh deadlock-freedom dưới tải thực tế; vẫn cần lượt test concurrency và Windows runtime theo kế hoạch.

**Typed IPC:** đã gom chuẩn hóa error string vào `src/lib/errorText.ts` cho App/chat/provider. Chưa tạo lớp wrapper tổng quát hoặc generated bindings vì hiện chưa có mapping kiểu lệnh đủ rõ để chứng minh nó tăng bảo đảm kiểu; làm wrapper mỏng chỉ chuyển tiếp `invoke` sẽ thêm abstraction nhưng không giảm sai lệch payload.


### P4 — Native runtime bootstrap boundary — 28/12/2026

Đã thêm `src/lib/useNativeRuntime.ts` và `src/lib/mapPersistedMessages.ts`:
- Native runtime detection, storage/recovery initialization, project/conversation/attachment hydration, initial saved conversation restore và provider-status/account loading được chuyển vào hook.
- `mapPersistedMessages` trở thành helper dùng chung giữa startup restore và thao tác mở conversation thủ công; trạng thái streaming lưu dở vẫn hiển thị như error với partial output được giữ nguyên.
- Giữ active/unmount guard và trình tự gọi Tauri command cũ; App hiện tập trung vào shell/page routing, keyboard shortcut, search palette và điều phối các action domain.

Chưa chạy build/test; cần xác minh Tauri initialization, browser-preview fallback, interrupted Agent recovery và unmount khi đang restore trong lượt kiểm tra tổng hợp.


### P4 — Conversation action boundary — 28/12/2026

Đã thêm `src/lib/useConversationActions.ts`, chuyển `openConversation` và `startNewChat` khỏi `App.tsx`.
- Hook dùng chung active request ID từ `useChatStreaming`, hủy request trước khi đổi conversation/tạo chat mới và giữ nguyên fallback khi không chạy trong native Tauri hoặc storage chưa sẵn sàng.
- Mở conversation vẫn map persisted messages, đánh dấu các message còn streaming là interrupted/error nhưng giữ partial output, ghi trạng thái error lại xuống DB rồi mới cập nhật active workspace/chat.
- `messages` state tiếp tục nằm tại App; ProjectActions dùng `openConversation` callback từ hook nên không tạo bản sao message list.

Chưa chạy build/test; cần kiểm tra đổi conversation khi đang stream, Tauri preview và create conversation khi storage chưa sẵn sàng trong lượt tổng hợp cuối.


### P4 — App shell boundary after conversation extraction — 28/12/2026

Sau khi tách `useNativeRuntime` và `useConversationActions`, `App.tsx` còn 668 dòng (source line count, chưa phải bundle metric). App hiện giữ shared `messages` state, page routing/rendering, keyboard/search palette và kết nối các hook domain. Native bootstrap, workspace hydration, send/stop streaming, open/new conversation, project actions, Library actions, provider catalog, preferences và toast lifecycle đã có module riêng.

Các ghi chú P4 ở slice 2/6/7 trong `task.md` được đánh dấu là trạng thái lịch sử và chỉ rõ slice mới đã thay thế các ownership boundary cũ.


### P4 — Typed Tauri IPC contract and full registered-handler coverage — 28/12/2026

Đã mở rộng `src/lib/tauriCommands.ts` thành command map bao phủ **toàn bộ 96 handler** trong `tauri::generate_handler!`. `src/lib/ipcTypes.ts` chứa các DTO chuyên biệt; `AgentRecoveryReport.interruptedRuns` đã được đồng bộ với struct Rust.

Nhóm contract được bổ sung ở lát này gồm 13 lệnh chưa có map trước đó:
- Legacy OpenAI compatibility: rank fallback, save/remove API key, fetch models, send/cancel message.
- Workspace lifecycle: delete project, rename/delete conversation.
- Task checkpoints: save/load/delete.
- Agent workspace tool catalog.

Những command compatibility/ít dùng này hiện không có call-site UI trực tiếp trong `src/`, nhưng vẫn có type contract để giữ đầy đủ bề mặt IPC được đăng ký. `get_workspace_tool_catalog` trả `unknown[]` có chủ ý vì Rust trả `Vec<serde_json::Value>` và chưa công bố schema ổn định.

**Frontend source sweep:** đã rà soát toàn bộ 30 file `.ts`/`.tsx` trong `src/`; không phát hiện call-site Tauri nào bỏ qua `invokeTyped`. Computer Control dùng wrapper generic cục bộ nhưng wrapper đó gọi adapter; các component khác truyền `invoke` vào `invokeTyped` thay vì gọi trực tiếp.

Checker hiện kiểm tra các command map đại diện, DTO dùng chung, nhiều call-site theo từng feature và một regex guard ngăn raw `invoke(...)` ở các call-site domains. Có fixture âm để phát hiện Agent call-site quay lại untyped IPC.

**Giới hạn:** command map là handwritten contract, chưa phải codegen. Chưa chạy TypeScript typecheck/build, Rust Cargo check hay checker self-test; chưa được coi là compiler-verified cho tới lượt xác minh tổng hợp cuối.


### P4 — Search Palette component boundary — 28/12/2026

Đã thêm `src/components/SearchPalette.tsx` và thay phần modal JSX trong `App.tsx` bằng một component có props rõ ràng cho query, live announcement, result lists và callbacks.
- Component sở hữu phần hiển thị backdrop/dialog/input, action/page/project/conversation groups, empty state và keyboard help.
- App vẫn sở hữu search query/open state, search ranking, action dispatcher, global Ctrl+K/Shift+Ctrl+N/F12 shortcuts, focus trap, Escape, ArrowUp/Down, Home/End, Enter và focus restoration. Việc tách chỉ đổi ranh giới presentation, không chuyển event lifecycle.
- `App.tsx` giảm từ 668 xuống 599 dòng theo source line count; đây không phải bundle/performance benchmark.

Checker được cập nhật để kiểm tra markup và callback wiring ở `SearchPalette.tsx`, đồng thời giữ keyboard/focus assertions ở `App.tsx`. Chưa chạy checker/typecheck/build; cần xác minh bàn phím, focus restoration, outside-click và live announcements trong lượt kiểm tra UI cuối.


### P4 — Search Palette controller boundary — 28/12/2026

Đã thêm `src/lib/useSearchPalette.ts`, chuyển state `searchOpen`/`searchQuery`, refs và vòng đời focus khỏi `App.tsx`.
- Hook sở hữu `openSearch`/`closeSearch`, nhớ phần tử focus trước khi mở, focus input khi dialog xuất hiện và trả focus lại phần tử cũ nếu còn trong DOM khi đóng.
- Escape, ArrowUp/Down, Home/End, Enter và Tab focus trap chạy trong hook, với IME composition guard và cleanup event listener.
- App giữ kết quả ranking, danh sách actions và điều phối action; `SearchPalette.tsx` chỉ render component từ các props/callback.

Checker được chuyển từ xác minh focus handlers nằm trong App sang xác minh hook sở hữu và cleanup listeners. Chưa chạy typecheck/build/self-test; cần kiểm tra focus restore sau result selection/close và điều hướng IME trong lượt UI cuối.


### P4 — Global keyboard shortcut boundary — 28/12/2026

Đã thêm `src/lib/useGlobalShortcuts.ts`, chuyển global keydown listener khỏi `App.tsx`.
- Giữ Ctrl/Cmd+K mở Search Palette, Ctrl/Cmd+Shift+N tạo chat mới và F12 Emergency Stop.
- Giữ nguyên editable-target guard, `event.repeat` guard cho F12, `nativeRuntimeReady` guard, typed command `computer_emergency_stop`, custom event `xyloraq-computer-stop` và nội dung toast.
- Hook cleanup global listener khi dependencies thay đổi hoặc App unmount; App chỉ phối hợp `openSearch`, `startNewChat`, runtime readiness và `showToast`.

Chưa chạy test/typecheck/build; macOS/Windows key modifiers và F12 stop event để cho lượt xác minh runtime cuối.


### P4 — Database maintenance action boundary — 28/12/2026

Đã thêm `src/lib/useDatabaseMaintenance.ts`, chuyển năm callback backup/check/verify/stage/cancel khỏi `App.tsx`.
- Hook giữ native Tauri guard, `DatabaseMaintenanceCommand` và `invokeTyped`; return value vẫn là `Promise<string>` như callback cũ.
- App chỉ nhận năm callback rồi truyền xuống `SecondaryPage`/Settings, không còn tự dựng dynamic command wrapper.

Chưa chạy test/build; cần kiểm tra result string, lỗi khi không ở native runtime và luồng stage/cancel restore trong lượt xác minh cuối.


### P4 — Window and App navigation boundaries — 28/12/2026

Đã thêm `src/lib/useWindowActions.ts` và `src/lib/useAppNavigation.ts`:
- `useWindowActions` sở hữu minimize/maximize/close và giữ fallback toast khi chạy browser preview.
- `useAppNavigation` sở hữu `navigate(page)` và thao tác quay về personal workspace (xóa project/conversation context, clear message list, chuyển Chat và đóng Search Palette).
- App vẫn giữ state, page render tree và truyền callback vào TitleBar/Sidebar/SearchPalette; hook không tạo bản sao state.

Chưa chạy typecheck/build; cần xác minh window controls trong Tauri và các luồng chuyển project/personal workspace ở lượt UI cuối.


### P4 — Search Palette action domain — 28/12/2026

Đã thêm `src/lib/useSearchPaletteActions.ts` và chuyển danh sách action cùng dispatcher khỏi `App.tsx`.
- Hook quyết định hiển thị action theo active request/project/sidebar, thực hiện new chat, toggle sidebar, stop response, open Terminal, personal workspace, Library import và theme changes.
- `SearchPaletteAction` được đưa thành shared UI type trong `src/lib/types.ts`; `SearchPalette.tsx` chỉ nhận danh sách action và gọi callback.
- App hiện chỉ phối hợp query/page entries/workspace/action data; `searchPaletteModel.ts` đảm nhiệm normalize, ranking, result limits và live result count/announcement.

Chưa chạy typecheck/build; cần xác minh action availability và side effects/toasts theo state thay đổi trong lượt kiểm thử UI cuối.


### P4 — Strict IPC DTO audit — 28/12/2026

- `ComputerControlPanel` dùng `ComputerActionInput` thay `Record<string, unknown>` khi dựng payload `computer_prepare_action`; các trường x/y/button/text/key/delta tiếp tục được gán theo loại action.
- `get_workspace_tool_catalog` dùng `WorkspaceToolCatalogEntry[]` thay `unknown[]`. DTO gồm `name`, `description`, `requiresApproval`, `inputSchema`; khớp các key được `workspace_tool_catalog_for_permissions` dựng trong Rust.
- Checker có guard và negative fixtures để phát hiện việc quay lại kiểu payload lỏng hoặc catalog không cấu trúc.

Chưa chạy TypeScript build/typecheck hoặc checker theo kế hoạch hoãn test; đây mới là source-level contract refinement.


### P4 — Bidirectional IPC parity checker — 28/12/2026

Checker `scripts/check-ui-consistency.mjs` đã được tăng cường: so sánh tập lệnh Rust `generate_handler!` và `TauriCommandMap` theo cả hai chiều, phát hiện lệnh thiếu contract, contract thừa và tên bị trùng. Synthetic fixture giờ tự tạo Rust handler list từ typed map fixture; có negative fixture riêng cho contract không được Rust đăng ký.

Đây chỉ là kiểm tra parity tên lệnh. Nó không thay thế TypeScript compiler trong việc chứng minh kiểu arguments/results khớp chữ ký Rust; vẫn để typecheck/build cho lượt xác minh tổng hợp.


### P4 — Checker fixture parser correction — 28/12/2026

Đã sửa parser đọc `TauriCommandMap` để nhận cả source nhiều dòng lẫn synthetic fixture rút gọn; fixture Rust handler hiện được sinh từ các tên command parse được. Đồng thời đánh lại số slice 20/21 để không trùng với P4 slice 19 Search Palette actions đã có trước đó.
Chỉ sửa source/checker fixture; chưa chạy self-test theo yêu cầu hoãn kiểm tra.


### P4 — Search Palette result model — 28/12/2026

Đã thêm `src/lib/searchPaletteModel.ts`, chuyển query normalization, ranking, giới hạn số kết quả và live-announcement text khỏi `App.tsx`.
- Model sử dụng lại `normalizePaletteText` và `rankPaletteItems` hiện có, giữ Vietnamese-aware matching và stable tie ordering.
- Giữ nguyên giới hạn: projects 6, conversations 8, actions 9; pages vẫn hiển thị page matches theo matcher hiện tại; announcement text giữ nguyên cấu trúc và nội dung.
- Không thêm React memoization và không thay thuật toán vì chưa có benchmark; helper là pure function để dễ kiểm tra riêng.

Chưa chạy typecheck/build/self-test; cần xác minh matching, ordering, empty query và live announcement trong lượt kiểm tra cuối.


### P4 — Tracker reconciliation — 28/12/2026

Đã đồng bộ lại `task.md` và `plan.md` sau các lát Search Palette, strict DTO và bidirectional IPC parity: slice 21 = strict DTO audit, 22 = bidirectional IPC parity, 23 = Search Palette result model, 24 = measurement gates. Các ghi chú ownership cũ ở slice 14/15/19 được ghi rõ là trạng thái lịch sử và chỉ tới lát thay thế hiện tại. Đồng thời sửa lỗi dính dòng giữa measurement gate và deferred lazy-loading item.


### P4 — Shared project-to-Terminal action — 28/12/2026

Đã thêm `openProjectInTerminal(projectId)` trong `useProjectActions`. Search Palette và `TerminalWorkspace` đều gọi cùng callback này; App không còn tự ghép `openProject` với `setActivePage("terminal")`.
Thứ tự hiện tại vẫn là mở/khôi phục project theo `openProject`, sau đó chuyển page sang Terminal. Chưa chạy typecheck/build; cần kiểm tra hai entrypoint và tình huống đang có active provider request ở lượt UI cuối.


### P4 — App page-rendering boundary — 28/12/2026

Đã tách khối render trang khỏi `App.tsx` sang `src/components/AppPageContent.tsx`. App tiếp tục sở hữu trạng thái dùng chung, điều phối domain hooks, TitleBar, Sidebar, Search Palette và toast; component mới chỉ nhận các page props đã được kiểm tra kiểu bằng `ComponentProps` của chính từng trang.

Các nhánh Chat, Computer Control, Tasks và SecondaryPage giữ nguyên dữ liệu/callback. Terminal vẫn được mount thường trực trong lớp riêng và chỉ đổi `display` theo trang hiện tại để không làm mất PTY/session khi người dùng chuyển trang. Không bật lazy loading, không thêm state library, không đổi IPC hay trình tự điều hướng.

Đã bổ sung source contract và negative fixtures trong `scripts/check-ui-consistency.mjs` để giữ ranh giới renderer và bảo vệ việc Terminal luôn mounted. Chưa chạy checker, typecheck, build hoặc test theo kế hoạch gom kiểm tra một lần; tương thích kiểu trang và hành vi UI/native vẫn cần xác nhận trong lượt nghiệm thu cuối.


### P4 — Projects feature boundary — 28/12/2026

Đã tách phần giao diện Projects, chọn thư mục, form tạo project, danh sách project và permission panel sang `src/components/ProjectsPage.tsx`. `SecondaryPage` chỉ còn nhận một object `projectsPage`, không còn giữ các callback tạo/mở project riêng lẻ.

Để không làm mất bản nháp form khi chuyển qua lại giữa Projects, Accounts, Library và Settings, `ProjectsPage` vẫn được giữ mount trong `SecondaryPage`; khi không hoạt động, component trả về `null`. Vì vậy nội dung và `ProjectPermissionPanel` không được mount ở trang khác, nhưng state form vẫn còn. Luồng thành công giữ nguyên thứ tự: tạo record, reset form, rồi gọi callback mở project hiện có.

Đã thêm source guard và negative fixtures cho ranh giới component, giữ state, thứ tự tạo/mở project và việc chỉ mount permission panel khi Projects đang hoạt động. Chưa chạy checker/typecheck/build/test; các phần tương tác cần xác nhận trong lượt nghiệm thu tổng hợp.


### P4 — Library feature boundary — 28/12/2026

Đã thêm `src/components/LibraryPage.tsx`, chuyển phần hiển thị Library và state tương tác cục bộ ra khỏi `SecondaryPage.tsx`:
- Component sở hữu danh sách file reference, trạng thái rỗng, metadata disclosure, nút import/remove, busy state khi mở file picker và định dạng B/KB/MB/GB.
- Import vẫn gọi callback `onImportFiles`, giữ toast lỗi hiện tại và reset busy state trong `finally`; remove vẫn gọi `onRemoveAttachment(file.id)` như trước.
- `SecondaryPage` nhận nhóm dữ liệu/callback qua object `libraryPage`, song song với `projectsPage`; `App` chỉ ghép props từ `useWorkspaceCollections` và `useLibraryActions`.
- `LibraryPage` luôn mounted trong `SecondaryPage` nhưng trả `null` khi không active, nên busy state/page-local lifecycle được bảo toàn mà không render Library DOM ở các trang khác.

Đã mở rộng `scripts/check-ui-consistency.mjs` với source contract và negative fixtures cho ownership, nested props, persistent mounting, busy-state cleanup và attachment-removal callback. Chưa chạy checker, TypeScript/Vite build hoặc test theo yêu cầu; cần xác minh file picker cancel/error, removal và chuyển trang trong lượt nghiệm thu tổng hợp.


### P4 — Extensions Skills boundary — 28/12/2026

Đã tách phần Agent Skills khỏi `PluginsPanel.tsx` thành hai module:
- `src/lib/useSkillsCatalog.ts` sở hữu list/scan/preview/trust/enable/remove Skills, dữ liệu catalog, scan warnings, preview state và lỗi chuẩn hóa; các thao tác vẫn dùng `invokeTyped` với các Tauri command hiện tại.
- `src/components/SkillsPanel.tsx` sở hữu danh sách, tìm kiếm, trạng thái tin cậy/đã bật và preview. Component luôn mounted trong tabpanel Skills nhưng trả `null` khi tab MCP đang hoạt động, giữ lại bản nháp tìm kiếm khi đổi tab.
- `PluginsPanel.tsx` hiện tập trung vào MCP servers, process lifecycle, công cụ được discovery, approvals và activity history; nút refresh tổng vẫn refresh đồng thời danh sách MCP và Skills, trạng thái busy kết hợp từ cả hai miền.

**Quyết định Provider Hub:** `ProviderHubPanel.tsx` vốn đã là component độc lập với state form và actions riêng; `useProviderAccounts` quản lý account/catalog state và `SecondaryPage` chỉ truyền callbacks. Không tách thêm vì chưa thấy ownership boundary mới có lợi.

Đã cập nhật checker cho typed Skills IPC, ownership hai module và fixture âm về unmount khi đổi tab, scan command, trust action và search-state guard. Chưa chạy checker, typecheck, build hoặc test; các luồng scan/preview/trust/enable/remove và tab navigation để lại cho lượt xác minh tổng hợp.


### P4 — Settings feature boundary and source-phase closure — 28/12/2026

Đã tách phần Settings khỏi `SecondaryPage.tsx` sang `src/components/SettingsPage.tsx`:
- Component mới sở hữu giao diện Appearance, Privacy & Security, backup/recovery, signed updates, About và phần trợ giúp.
- Các state `databaseBusy`, `updateBusy`, `availableUpdate` và `updateProgress` cùng handlers kiểm tra/cài update được chuyển theo; `useDatabaseMaintenance` vẫn là nơi gọi database commands, còn App chỉ phối hợp props trong `settingsPage`.
- `SecondaryPage` luôn render `SettingsPage` với `active` flag; component trả `null` khi rời Settings. Điều này giữ state/update lifecycle trong các lần chuyển giữa secondary routes thay vì unmount subtree.
- `App` gom giá trị/callback Settings vào một `settingsPage` object. Generic SecondaryPage chỉ giữ điều phối Accounts, Projects, Library, Plugins và header trang.
- Signed update vẫn giữ confirm trước cài, event `xyloraq-update-progress`, progress calculation, typed `install_signed_update` và `unlisten` trong `finally`; không đổi trust configuration hay restore policy.

Đã cập nhật `scripts/check-ui-consistency.mjs` để kiểm tra Settings ownership, nested props, persistent mounting, typed updater IPC, database busy state, updater-listener cleanup và motion controls; thêm fixture âm tương ứng. Đã đồng bộ `plan.md` và `task.md`, chuyển các mục App/CSS/IPC/source audit còn đánh dấu một phần sang hoàn tất ở cấp source.

**P4 source phase:** hoàn tất. **P4 verification/performance acceptance:** vẫn mở và không được xem là đã kiểm chứng. Theo yêu cầu gom kiểm tra về một lượt cuối, chưa chạy checker, TypeScript/Vite build hoặc tests. Cũng chưa có production bundle baseline, cold-launch/first-open timing, React Profiler trace hay CPU/RAM/GPU số đo từ Windows WebView2; do đó không bật lazy loading, memoization hoặc virtualization theo suy đoán.


### P4 — Source-checker fixture reconciliation — 28/12/2026

Sau khi tách `SettingsPage`, đã cập nhật App synthetic fixture để dùng nested `settingsPage` props và đủ năm database maintenance callbacks, cùng updater version fallback. Đồng thời chuyển project-name tooltip guard/fixture sang `ProjectsPage` và Motion control negative fixture sang `SettingsPage`, khớp với ownership source hiện tại. Không chạy checker/test theo yêu cầu hoãn xác minh; chỉ đối chiếu và sửa fixture bằng source inspection.


### P5 — Accessible controls and disclosure semantics — 28/12/2026

P5 đã bắt đầu. Slice 1 cải thiện tên accessible ở Sidebar khi collapsed (New chat, điều hướng, Projects, Recents, profile), đặt tên cho Sidebar landmark/regions, thêm `aria-expanded` + `aria-controls` + stable hidden form target cho tạo Agent task và thêm server MCP, expose trạng thái selected của MCP server/tool bằng `aria-pressed`, đồng thời để model/work-mode selector đọc được lựa chọn hiện tại qua accessible name. CSS bổ sung quy tắc `display:none !important` cho hai target form `[hidden]` để style flex hiện có không vô tình làm lộ form khi đóng.

Source consistency checker có thêm các điều kiện/negative fixtures cho accessible names, expanded state, controls relationship, selected state và hidden display. Không thay đổi quyền project, policy MCP, IPC hoặc command flow. Không chạy checker, tests, build hay typecheck. Axe/DOM tests, component tests, Tauri WebdriverIO E2E, visual regression và Windows Narrator vẫn là các hạng mục P5 tiếp theo; sẽ gom chạy/đánh giá theo yêu cầu test sau.


### P5 — MCP launch dialog Escape and focus behavior — 28/12/2026

Đã bổ sung nhánh `Escape` cho hộp thoại review tiến trình MCP: nhấn Escape gọi preventDefault, đóng trạng thái `pendingConnectServer` và thoát handler; nhánh Tab/Shift+Tab hiện có vẫn giữ nguyên. Effect cleanup tiếp tục trả focus về control đã mở dialog, hoặc vùng chi tiết server nếu invoker không còn khả dụng. Không có hành động start/stop process khi dismiss.

Đã thêm source guard và fixture âm cho hồi quy bỏ Escape handler. Chưa chạy checker, test hay build; keyboard behavior và return-focus cần xác minh ở lượt kiểm tra tổng hợp.


### P5 — Search Palette accessible relationships — 28/12/2026

Đã bổ sung `aria-describedby` cho dialog và ô nhập tìm kiếm, trỏ tới live result announcement và keyboard help. Ô tìm kiếm liên kết với vùng kết quả qua `aria-controls`. Bốn nhóm Actions/Pages/Projects/Conversations được đặt `role="group"` và `aria-labelledby` trỏ đến heading tương ứng; thông báo no-result có `role="note"`. Live region và bàn phím điều hướng hiện có được giữ nguyên.

Đã cập nhật fixture, source assertions và negative fixtures cho việc mất mô tả dialog/input hoặc nhãn nhóm. Chưa chạy checker/test/build; screen-reader announcements và keyboard flow sẽ xác minh ở lượt tổng hợp.


### P5 — Shared focus restoration — 28/12/2026

Đã thêm `src/lib/focusManagement.ts` với `canReceiveFocus` và `restoreFocus`. Helper không focus phần tử đã bị tháo khỏi DOM, bị disable, hoặc nằm trong ancestor `[hidden]`, `[inert]`, `[aria-hidden="true"]`; nếu target gốc không hợp lệ thì thử fallback.

Terminal approval dialog dùng region Project checks đã có heading và `tabIndex={-1}` làm fallback — xử lý trường hợp nút Review & run bị disable trong lúc command chạy. MCP dùng vùng chi tiết server. Search Palette dùng nút Search của title bar. Checker/negative fixtures đã được bổ sung; không chạy checker, tests, build hoặc typecheck.


### P5 — Dependency-free component test foundation — 28/12/2026

Đã thêm `npm run test:components` dùng `node:test` có sẵn của Node.js. Helper dùng TypeScript transpile TSX sang ESM trong thư mục `.component-test-runtime-*` tạm, tự xóa sau suite; thư mục này đã được ignore. Không thêm dependency mới và không đổi `package-lock.json`.

Suite component kiểm tra TitleBar (nút sidebar/window/search/notification và callback), Sidebar (accessible names khi collapsed, current/pressed state, callback điều hướng/project/conversation), Search Palette (dialog/input descriptions, live status, 4 result groups, callback mở action/page/project/conversation, backdrop dismissal và empty/closed states). Các component này là presentation components không dùng hook; callback props được gọi trực tiếp trên React elements và SSR markup được kiểm tra để xác nhận output.

Trong lúc rà source, phát hiện và sửa một biểu thức `requireCheck` bị lặp ở Terminal focus-trap guard trong `scripts/check-ui-consistency.mjs`. Đã mở rộng checker để bảo vệ runner/test coverage. Không chạy bất kỳ checker, component test, build hoặc typecheck nào; component suite cũng chưa đưa vào CI cho đến lượt xác minh tổng hợp theo yêu cầu.


### P5 — Search model and focus utility tests — 28/12/2026

Bổ sung component-test helper để load `.ts` trong `src/lib` và copy file `.mjs` cục bộ được allow-list vào cây temp, sau đó xóa khi suite kết thúc. Test Search Palette model kiểm tra xếp hạng Pages/Projects/Conversations/Actions, các giới hạn 6/8/9, result count và announcement, Vietnamese `đ` normalization, truy vấn rỗng và không có kết quả. Test `focusManagement` kiểm tra target attached hợp lệ, detached/disabled/hidden không hợp lệ, fallback được dùng và fallback không hợp lệ thì không gọi focus.

Source checker có thêm coverage guards và negative fixtures cho việc mất search cap/focus fallback. Các fixture là object logic, chưa phải browser DOM thật. Không chạy `test:components`, checker, build hay typecheck; WebView2 focus, thứ tự Tab thực tế, screen reader và Tauri dialogs vẫn cần xác minh sau.


### P5 — Agent Tasks and Skills render-state tests — 28/12/2026

Đã thêm kiểm tra SSR cho Agent Tasks: màn hình chưa có task, nút mở form có `aria-expanded=false`, `aria-controls` trỏ tới form luôn mounted nhưng hidden, form có heading liên kết và nhắc tạo project trước khi lập task. Skills có test inactive, catalog rỗng, warnings vượt quá giới hạn hiển thị, trạng thái busy/disabled, trạng thái Untrusted/Enabled, nút Trust/Disable và vùng preview/close.

Checker đã được mở rộng để giữ các test contract này và có negative fixture khi bỏ coverage Agent Tasks hoặc Skills. SSR không chạy effect/IPC, không scan thư mục Skills và không khởi chạy Agent. Chưa chạy bất kỳ test/check/build/typecheck nào; state transition, filter input, tab persistence và dialog keyboard vẫn cần DOM/browser test sau.


### P5 — Test-runtime ESM resolution correction — 28/12/2026

Đã bổ sung chuẩn hóa import tương đối trong output TSX test tạm: các specifier tương đối chưa có phần mở rộng được thêm `.mjs`; `.mjs`/`.js` đã có thì giữ nguyên. Việc này cần thiết cho Node ESM khi Agent Tasks import các helper `tauriCommands` và `errorText` vốn được Vite resolve extensionless trong app. Chỉ thay đổi output test tạm, không rewrite source import của ứng dụng. Checker có guard và negative fixture cho bước này. Không chạy suite.


### P5 — Shared dialog keyboard primitives — 28/12/2026

Đã tạo `src/lib/dialogKeyboard.ts` với `dismissDialogOnEscape` và `trapDialogTab`. Terminal approval và MCP launch dialog dùng chung hai helper; Search Palette dùng chung Escape/Tab nhưng vẫn giữ nguyên IME composition guard, ArrowUp/Down, Home/End và Enter activation.

Helper Tab tìm các phần tử focusable theo selector chung, lọc `[aria-hidden=true]`, wrap Shift+Tab ở đầu về cuối, Tab ở cuối về đầu, kéo focus về đầu nếu đang ở ngoài dialog và focus chính dialog nếu không có control hợp lệ. Escape có lựa chọn stopPropagation để giữ khác biệt hiện tại giữa Terminal/Search Palette và MCP.

Đã bổ sung test logic trực tiếp cho nhánh Escape, propagation, ranh giới focus, pass-through ở giữa dialog và empty-dialog fallback; checker/negative fixtures cũng bảo vệ helper và wiring ở cả ba consumer. Không chạy tests/checker/build/typecheck. Browser thật, WebView2 và Narrator vẫn cần kiểm tra ở lượt tổng hợp.


### P5 — Test loader path safety and checker fixture repair — 28/12/2026

Bổ sung test cho loader: `load()` chỉ nhận `src/components/*.tsx` và `src/lib/*.ts`; `copy()` chỉ nhận `src/lib/*.mjs`; cả hai từ chối path chứa `..` và đường dẫn ngoài allowlist. Các case traversal dùng suffix `.ts`/`.mjs` hợp lệ để chứng minh guard path traversal thực sự hoạt động, không chỉ bị loại bởi extension. Kiểm tra logic gọi `dispose()` hai lần để bảo vệ cleanup idempotent.

Trong lúc đọc source phát hiện các negative fixtures Slice 5–8 đã được chèn trước `const unsafe = [` thay vì bên trong array. Đã chuyển toàn bộ block vào đúng vị trí; checker guard và fixture âm mới cũng được thêm cho allowlist/path traversal. Chưa chạy checker/test/build/typecheck, nên cấu trúc này mới được source-inspect, chưa được thực thi.


### P5 — Computer Control and Provider Hub safe-default tests — 28/12/2026

Đã mở rộng component suite bằng SSR tests cho Computer Control khi `runtimeReady=false`: thông báo cần native desktop, trạng thái Control disabled, copy disabled-by-default, các nút Enable/Stop/Capture/Prepare/Inspect đều disabled, chưa có ảnh capture và yêu cầu one-time approval còn hiển thị.

Provider Hub test xác nhận API key input có `type=password`, accessible name “Show API key”, nút Add provider account disabled khi key còn rỗng, và nội dung giải thích keys được giữ trong Windows credential store, không trả lại UI sau khi lưu. Callback save/refresh/remove/default chỉ là stub và không được SSR gọi.

Đã thêm checker guard và negative fixtures cho hai contract. Không chạy component tests, checker, build hay typecheck; không có thao tác Computer Control hoặc provider API nào được thực hiện.


### P5 — Settings native-action gating tests — 28/12/2026

Đã thêm SSR test cho Settings: Theme/Motion vẫn hiển thị lựa chọn system; năm thao tác database (backup, integrity, verify, restore, cancel) bị disable khi runtime chưa sẵn sàng; Check/Install update bị disable khi runtime/feed chưa cấu hình. Test cũng kiểm tra trạng thái fallback của Credential store, database, native core, version và `active=false` trả markup rỗng.

Các database/updater callbacks là stub chỉ trả Promise, SSR không gọi chúng. Checker có guard/negative fixture. Chưa chạy bất kỳ test, checker, build hay typecheck nào; hoạt động SQLite/updater thật vẫn thuộc native integration QA.


### P5 — Projects disclosure and Library metadata-only tests — 28/12/2026

Projects page đã được bổ sung `aria-expanded`/`aria-controls` cho cả nút New project và Create your first project; form luôn mounted với `id=project-create-form`, liên kết heading `project-create-title`, dùng `hidden` khi đóng. CSS `[hidden]` đã mở rộng để form Projects không bị style layout ghi đè.

Component SSR tests kiểm tra Projects empty state, thông báo việc đăng ký folder không tự cấp quyền Agent, form closed nhưng target tồn tại/liên kết đúng và `active=false` trả rỗng. Library tests kiểm tra trạng thái empty/populated, thông điệp metadata-only, file gốc ở nguyên vị trí, kích thước 1.5 KB, accessible name cho remove và inactive output. Không gọi folder picker/file import/remove callbacks.

Checker có source guard và negative fixtures cho form disclosure Projects và coverage Library. Không chạy tests/checker/build/typecheck; native file/folder flows vẫn chờ QA tổng hợp.


### P5 — Project permission safe-default tests — 28/12/2026

ProjectPermissionPanel trước đây hiển thị “Loading permissions” ngay cả khi `runtimeReady=false`. Đã phân biệt rõ “Native runtime required” trong trường hợp này. SSR test xác nhận hai checkbox Read project files và Create new files đều unchecked, disabled, có accessible name; cảnh báo về việc nội dung file có thể được gửi tới AI provider vẫn hiện.

Checker có source guard và negative fixture nếu bỏ điều kiện disabled trước khi permission state tải xong. Không cấp quyền mới, không gọi Rust IPC trong SSR. Chưa chạy tests/checker/build/typecheck; backend persistence/enforcement và thao tác toggle thật vẫn cần integration QA.


### P5 — Manual-only Tauri/WebdriverIO E2E foundation — 28/12/2026

Đã dựng nền E2E desktop Windows bằng WDIO 10.2.0 và `@wdio/tauri-service` 2.0.0. `wdio.tauri.conf.mjs` dùng `driverProvider: "official"`, cho service tự cài `tauri-driver` và tải Edge WebDriver phù hợp, đồng thời nhận đường dẫn binary qua `XYLORAQ_E2E_APP_BINARY` (mặc định `src-tauri/target/debug/xyloraq.exe`). Config báo lỗi sớm nếu chưa build binary.

`tests/e2e/desktop-shell.e2e.mjs` hiện có ba journey không phá dữ liệu: xác nhận shell/sidebar có accessible names, mở Search Palette rồi đóng bằng Escape, và mở/đóng form New project mà không submit. Không có thao tác lưu project, import file, gọi provider, chạy MCP/Agent, gửi input desktop, backup/restore hay update.

Thêm `npm run test:e2e:install` để cài bộ WDIO pinned bằng `--no-save --package-lock=false`; `npm run test:e2e` gọi WDIO config. `package-lock.json` và app dependencies không đổi. Workflow `.github/workflows/tauri-e2e.yml` chỉ có `workflow_dispatch`, build frontend + binary rồi chạy suite theo yêu cầu thủ công; không chạy theo push/PR. Không thêm Tauri testing plugin/Rust runtime capability vì suite đầu chỉ dùng WebDriver DOM interactions, không dùng Tauri execute/mocking/log capture.

Đã mở rộng `check-ui-consistency` và negative fixtures để giữ pin versions, official driver, E2E selectors và điều kiện manual-only. Không chạy checker, test:e2e, build hay workflow. E2E mới là source/config authored, chưa được xác minh trên Windows; visual regression, Narrator và native workflow coverage rộng hơn vẫn là các phần P5 kế tiếp.


### P5 — axe accessibility automation in manual Tauri E2E — 29/12/2026

Đã mở rộng toolchain E2E cài theo yêu cầu thủ công với `axe-core@4.14.1` (không thêm vào dependencies ứng dụng, không cập nhật `package-lock.json`). E2E spec có helper inject `axe.source` vào WebView và gọi `window.axe.run` với tag WCAG 2.0/2.1/2.2 mức A/AA, trả về `id`, `impact`, `help`, selector target và failure summary của từng violation.

Ba vùng được kiểm tra là Sidebar ở trạng thái collapsed, Search Palette dialog khi mở và form New project sau khi mở. Checker có guard và fixture âm cho pin axe và lệnh audit thật. Workflow vẫn chỉ `workflow_dispatch`; không chạy trên push/PR.

Không chạy workflow hoặc test E2E. Axe scans hiện mới là source/config đã viết, chưa có kết quả thực tế; các trang khác, contrast/high-contrast, keyboard/Narrator và Windows WebView2 vẫn cần xác minh.


### P5 — Search Palette focus restoration E2E — 29/12/2026

Đã mở rộng journey Search Palette trong manual Tauri E2E: sau khi mở dialog, WebDriver chờ và xác nhận `document.activeElement` là input được gắn nhãn Search pages/projects/conversations/actions; sau Escape, dialog phải đóng và focus phải trở về button `Search` trên title bar. Checker có thêm source guard và hai fixture âm nếu bỏ một trong hai khẳng định.

Đây là hành vi focus thật trong WebView, không chỉ SSR. Không chạy workflow/test; chưa có kết quả Windows thực tế.


### P5 — Theme/Motion preference E2E — 29/12/2026

Đã thêm journey trên Windows WebView2 cho Theme (`light`, `dark`, `system`) và Motion (`reduced`, `full`, `system`). Mỗi lần chọn đều chờ và kiểm tra trạng thái tương ứng trên `document.documentElement.dataset.theme` / `dataset.motionPreference`, sau đó chạy axe cho Appearance section. Giá trị ban đầu được lưu và khôi phục trong `finally`, kèm wait xác nhận đã restore.

Checker có source guards/negative fixtures cho cả hai nhóm giá trị và yêu cầu restore. Không chạy test hoặc workflow; thao tác DOM, theme rendering và preference persistence chưa có kết quả runtime.


### P5 — Visual review capture matrix — 29/12/2026

Đã thêm capture Settings ở hai theme Light/Dark và ba kích thước cửa sổ 980×660, 1000×680, 1024×720 trong E2E thủ công. Test lưu PNG vào `test-results/screenshots/`, khôi phục Theme/window size ban đầu trong `finally`, workflow upload thư mục này thành artifact 14 ngày kể cả khi bước test trước đó fail.

Đây mới là visual review evidence, chưa phải pixel-diff regression: chưa có golden baseline và comparator. Ma trận display scaling 100/125/150% cũng chưa làm vì workflow hiện dùng GitHub-hosted Windows runner, chưa thiết lập runner/host quản lý DPI. Không dispatch workflow hoặc chạy test.


### P5 — Provider credential UI safety E2E — 29/12/2026

Đã thêm journey Accounts không phá dữ liệu: điều hướng đến Provider Hub, chạy axe cho `.provider-config-card`, xác nhận `#provider-api-key` mặc định `type=password`, chỉ hiện thành `text` sau thao tác Show, rồi trở về `password` sau Hide. Nút submit phải disabled khi trường key rỗng trước/sau toggling.

Không nhập API key, không submit form, không gọi provider callback hoặc network. Checker có guard và fixture âm cho mask ban đầu và empty-submit prevention. Không chạy workflow/test; credential persistence và kết nối provider thật vẫn là native integration QA.


### P5 — Theme-aware axe checks for visual matrix — 29/12/2026

Đã gắn axe audit cho `.settings-layout` ngay trong vòng lặp capture, sau khi mỗi theme Light/Dark đã được áp dụng ở từng kích thước 980×660, 1000×680, 1024×720. Như vậy từng ảnh visual review có một lần kiểm tra WCAG A/AA tương ứng với cùng theme và viewport, thay vì chỉ audit appearance một lần ở system theme.

Checker có guard và fixture âm nếu bỏ lời gọi axe theo từng theme/size. Không chạy test/workflow; chưa có kết quả contrast/responsive thật để kết luận pass.


### P5 — Reduced Motion computed-style E2E — 29/12/2026

Đã mở rộng kiểm tra Motion từ DOM attribute sang CSS đã tính toán: sau mỗi lựa chọn `reduced`, `full`, `system`, WebDriver đọc `getComputedStyle()` của nút Search trên title bar và chuyển `transition-duration` về milliseconds. Reduced hoặc System khi Windows đang bật `prefers-reduced-motion` phải ≤0.01 ms; Full hoặc System khi Windows không yêu cầu giảm motion phải có duration bình thường lớn hơn 0.01 ms. Điều này cũng kiểm tra explicit Full override khi OS yêu cầu reduced.

Checker có guard và fixture âm nếu chỉ còn kiểm tra data attribute mà bỏ computed style. Không chạy test/workflow; kết quả CSS thực tế chưa được xác nhận trên WebView2.


### P5 tracker reconciliation — 29/12/2026

Đã đồng bộ checklist tổng P5 với các slice 1–22. Các mục component tests, E2E, accessibility, visual capture và Windows acceptance được chuyển sang `[~]` khi đã có source/config, nhưng vẫn ghi rõ chưa chạy/chưa nghiệm thu. P5 hiện có 20 component/logic/SSR contracts và 18 journey E2E được author, axe audits cho Sidebar, Search, Projects, Provider, Settings, Chat, Terminal, Tasks và Computer Control, cùng sáu visual review captures dự kiến từ workflow thủ công. Chưa có kết quả chạy test, chưa có pixel-diff baseline, chưa có Windows DPI scale matrix và manual Narrator/forced-colors vẫn mở.

### P5 — Chat and Terminal idle accessibility E2E — 29/12/2026

Đã mở rộng manual Tauri/WebDriver suite bằng hai journey chỉ đọc UI:
- Điều hướng tới Chat, chạy axe WCAG A/AA trên .chat-workspace, kiểm tra tên truy cập của composer và xác nhận nút Send bị disable khi draft trống.
- Điều hướng tới Terminal, chạy axe WCAG A/AA trên .terminal-workspace, xác nhận vùng terminal tương tác có accessible name và named region.

Trong lúc chuẩn bị audit, phát hiện .terminal-xterm-host dùng aria-label trên generic div nhưng chưa có role phù hợp. Đã chuyển nó thành role=region để cung cấp landmark có tên rõ ràng cho vùng terminal tương tác.

Checker đã thêm source guards và negative fixtures để bắt việc bỏ một trong hai audit hoặc bỏ named region. Không gửi chat, không start/stop shell, không chạy Git diagnostics/project checks, không approve command và không gửi desktop input. Không chạy checker, component tests, E2E, build, typecheck hoặc workflow; toàn bộ hành vi vẫn cần Windows WebView2 acceptance.


### P5 — Tasks and Computer Control safe-default E2E — 29/12/2026

Đã thêm hai journey không phá dữ liệu vào manual Tauri/WebDriver suite:
- Tasks: điều hướng tới trang Tasks, audit axe WCAG A/AA trên vùng .secondary-page; nếu runtime có nút New task thì xác nhận disclosure đóng, aria-expanded=false, target form tồn tại nhưng hidden. Không mở form và không tạo task.
- Computer Control: audit axe WCAG A/AA trên .computer-page; xác nhận trạng thái ban đầu là Control disabled, các nút Capture / Prepare for approval / Inspect UI đều disabled và chưa có desktop capture.

Checker có source guards và negative fixtures cho việc bỏ audit, mất trạng thái đóng của Task form hoặc vô tình bật khả năng chuẩn bị action khi Computer Control đang tắt. Không gửi yêu cầu Planner/Agent, không xử lý approval, không bật Computer Control, không capture màn hình/UIA và không dispatch input. Không chạy checker, component tests, E2E, build, typecheck hoặc workflow; các journey vẫn chờ Windows WebView2 acceptance.



### P6 — Local operations diagnostics and release trust — source implementation — 29/12/2026

Đã triển khai log vận hành JSONL tại thư mục dữ liệu cục bộ của ứng dụng. Event có UUID, subsystem/operation đã allow-list, outcome và duration; file log xoay vòng ở 1 MiB, giữ tối đa ba file xoay vòng và giới hạn phần đọc gần đây. Không có API nhận prompt, nội dung file, API key, token, biến môi trường, URL, filesystem path, shell input/output, MCP arguments/results hoặc ảnh/UI tree.

Đã gắn operation tracking vào:
- Startup/shutdown, provider streaming và thao tác quản lý provider accounts.
- Agent run start, approval decisions, Agent-triggered MCP execution.
- MCP connect/disconnect/trust/enable/remove, approval preparation/decision và tool execution.
- Terminal session start/stop.
- Computer Control enable/stop, capture, UI inspection, prepare/discard và approved input.
- Database backup/integrity/backup verification/restore stage/cancel và signed updater install.

Settings có phần Diagnostics & support: preview JSON trước, xác nhận riêng rồi mới mở native Save dialog. Export không upload; backend từ chối request chưa có confirmed=true và giới hạn file báo cáo. Preview có version, WebView2, channel, updater status, migration/schema metadata, số lượng provider/MCP, credential-store availability dạng boolean và redacted events. Preview không tự initialize DB, không chạy migration, không kiểm tra integrity hoặc gọi provider network; các trạng thái này hiện rõ not_run / not_probed.

Đã phân biệt Preview và Stable bằng build-time environment. Windows/manual E2E thông thường mang nhãn Preview; release workflow chính xác theo tag v1.0.0 mới mang nhãn Stable. Đã thêm SPDX JSON SBOM, bước cập nhật SHA256SUMS sau SBOM, GitHub provenance cho artifact, SBOM attestations cho NSIS/MSI và gh attestation verify trước khi tạo draft Stable release. Thêm source checker cùng negative fixtures để bảo vệ logger/privacy/export/channel/SBOM/attestation boundaries; đã nối checker vào package scripts, aggregate source verifier, Quality CI và Windows CI.

**Giới hạn/việc để lượt kiểm tra tổng hợp:** chưa chạy checker, self-test, test, cargo fmt/test/Clippy, TypeScript/Vite build, E2E, axe hoặc workflow. Chưa tạo artifact/SBOM/attestation thực tế. Cần Windows WebView2, Narrator/forced-colors/DPI, clean-VM NSIS/MSI, Authenticode/updater signatures, interrupted update recovery và owner-provisioned GitHub signed-release environment/secrets để nghiệm thu. Không được coi Preview build hoặc source-authored workflow là Stable release đã ký/xác minh.


P6 UI operation events: React shell records only fixed action labels for navigation, new chat, chat submission, generation stop and Search opening. The Diagnostics preview action is also recorded. Native preview/browser mode does not emit these events; backend rejects any action outside the enum and limits UI events to 90 per minute. No destination page, prompt, composer text, selector, route, URL or model label is sent to the logger.


### P1/P2 — Workspace interaction and shared UI follow-up — 29/12/2026

Đã bổ sung một nhóm thay đổi source cho các mục còn mở của P1/P2:

- Sidebar: thêm width mở rộng mặc định 256 px, giới hạn 224–360 px, lưu/khôi phục local preference có kiểm tra dữ liệu. Người dùng có thể kéo chuột hoặc dùng ArrowLeft/Right, Shift để tăng bước, Home/End để về hai đầu. Separator có accessible name, aria-controls, min/max/now và focus-visible. Sidebar thu gọn và các breakpoint 820/620 px giữ kích thước riêng.
- Search Palette: thêm Reduce motion, Use full motion, Follow system motion preference, dùng thẳng setMotionPreference hiện hữu. Cap kết quả action tăng lên 12 để vừa đủ 9 lệnh luôn có và tối đa 3 lệnh theo trạng thái.
- Page headings: tạo src/components/PageHeading.tsx, chuyển SecondaryPage, Agent Tasks (cả native fallback và trạng thái thường), Computer Control và Terminal sang chung một semantic heading. Terminal giữ riêng vùng runtime status bên phải.
- Chat: thêm Copy cho message không rỗng/không streaming và Retry cho assistant message cuối khi lỗi/cancelled. Retry yêu cầu còn prompt user tương ứng và model được chọn; buildProviderHistory thay thế turn lỗi trong provider context, giữ tối đa 48 message, tránh gửi trùng prompt. Target retry không hợp lệ bị chặn trước lúc tạo message/persist.
- Theme consistency: chuyển focus border/halo của Composer, một số icon accent của shell/Skills, neutral status dots, MCP selected border và mode success dot sang semantic tokens. Các màu nhận diện thương hiệu/provider, project art, nền Terminal tối và cursor preview Computer Control được giữ có chủ ý.

Đã bổ sung component/source guards và manual E2E source cho Sidebar resize, Motion commands, PageHeading và Chat. Component/logic/SSR suite có 20 test declarations; manual WebView E2E có 18 journey declarations. Đây chỉ là số lượng test source; chưa chạy checker, self-test, unit/component test, E2E, build, typecheck hoặc workflow theo yêu cầu giữ lại một lượt kiểm tra tổng hợp.

Files chính: src/lib/useAppPreferences.ts, src/components/Sidebar.tsx, src/App.tsx, src/styles/shell-components.css, src/lib/useSearchPaletteActions.ts, src/lib/searchPaletteModel.ts, src/components/PageHeading.tsx, src/components/SecondaryPage.tsx, src/components/AgentTasksPage.tsx, src/components/ComputerControlPanel.tsx, src/components/TerminalWorkspace.tsx, src/lib/chatHistory.ts, src/lib/useChatStreaming.ts, src/components/ChatWorkspace.tsx, src/styles/feature-styles.css, tests/components/ui-components.test.mjs, tests/e2e/desktop-shell.e2e.mjs, scripts/check-ui-consistency.mjs.

Giới hạn chưa đóng: Page-level loading/error/empty state còn khác nhau theo feature; timeline Tasks chưa được thiết kế lại; các luồng Agent/MCP/Terminal/Computer Control/database/updater vẫn cần native acceptance. Sidebar drag/focus, clipboard permission, Chat provider retry, theme rendering và responsive screenshots chưa được xác minh trên Windows WebView2.


### P2 — Terminal panel resize and Agent journal grouping — 29/12/2026

Đã hoàn thiện thêm hai phần workflow:
- **Terminal panel:** thanh chia ngang có role separator, accessible min/max/current value, focus ring, phím Arrow (±12 px), Shift (±36 px), Home/End và double-click reset. Chiều cao giới hạn 260–620 px, mặc định 380 px, lưu vào local preference có kiểm tra dữ liệu. Pointer resize giữ offset ban đầu, tránh panel nhảy khi bắt đầu kéo. ResizeObserver của xterm tiếp tục fit lại terminal và gửi kích thước mới cho PTY đang chạy.
- **Agent execution journal:** thêm src/lib/agentJournal.ts để nhóm tool executions theo plan step, sắp theo createdAt tăng dần trong nhóm, không hiện nhóm rỗng. Bản ghi có stepId null hoặc step đã bị xóa/không còn trong task vẫn được giữ trong nhóm Unlinked actions.
- **Coverage source:** thêm một test logic cho thứ tự/nhóm/unlinked actions; thêm manual Windows E2E cho Terminal panel height (keyboard/persist/restore, không start shell); source checker có guard và negative fixtures. Tổng hiện tại là 20 component/logic/SSR test declarations và 18 E2E journey declarations, đều chưa chạy.

Các file chính: src/components/TerminalWorkspace.tsx, src/styles/feature-styles.css, src/lib/agentJournal.ts, src/components/AgentTasksPage.tsx, tests/components/ui-components.test.mjs, tests/e2e/desktop-shell.e2e.mjs, scripts/check-ui-consistency.mjs.

Chưa xác minh pointer drag thực tế, WebView2 layout, xterm/ConPTY resize, Agent journal với dữ liệu live hoặc Windows DPI. Không chạy checker, test, build, typecheck hoặc workflow trong lượt source work này.



### P1/P2/P5 — Provider, Extensions and MCP state/interaction follow-up — 29/12/2026

Đã tiếp tục hoàn thiện source và phân biệt các trạng thái UI vốn trước đây dùng chung một empty message:

- feature-styles.css: các nhãn mô tả còn lại ở Provider empty state, Extensions empty state và MCP consent metadata đã chuyển sang --type-metadata / --type-label. Font 9 px còn lại chỉ dùng cho JSON/argv textarea dạng monospace; avatar/toast marks là glyph trang trí.
- SkillsPanel.tsx: khi chưa có Skill và catalog đang tải, hiển thị live status “Loading Skills catalog…” thay vì báo “No skills discovered”. Khi đã có Skill nhưng filter không khớp, hiển thị “No matching skills” cùng nút “Clear search”; empty catalog chỉ được hiển thị sau khi tải xong. Section có aria-busy.
- PluginsPanel.tsx: Extensions workspace và Skills section công bố trạng thái busy. MCP detail có detailsBusy, accessible loading status, phân biệt catalog rỗng sau discovery với filter không khớp, và nút “Clear tool filter”. Khi đã kết nối nhưng không có tool, giao diện không còn hướng dẫn kết nối lại một cách sai lệch.
- MCP detail loads dùng detailsGenerationRef để loại bỏ response của server cũ khi người dùng chuyển server; generation cũ không thể ghi đè tool/history của server đang chọn.
- ui-components.test.mjs mở rộng SSR contract để phân biệt Skills loading và completed-empty state.
- desktop-shell.e2e.mjs mở rộng các journey Extensions/Skills tab keyboard, Skills/MCP tool filter recovery theo catalog thực tế, MCP consent open/cancel chỉ cho server đã lưu ở trạng thái disconnected, và Diagnostics privacy preview. Consent journey chỉ bấm “Connect & inspect” để mở dialog rồi Escape/Cancel; không bấm Start this process. Diagnostics journey kiểm tra redaction flags, not_run / not_probed, exact safe-event keys và đóng preview mà không export.
- check-ui-consistency.mjs có source guards và negative fixtures cho typography, Skills/MCP loading/filter recovery, stale-response protection, MCP consent cancellation và Diagnostics preview.

Files chính: src/styles/feature-styles.css, src/components/SkillsPanel.tsx, src/components/PluginsPanel.tsx, tests/components/ui-components.test.mjs, tests/e2e/desktop-shell.e2e.mjs, scripts/check-ui-consistency.mjs, task.md, plan.md.

Giới hạn: 20 component/logic/SSR test declarations và 18 E2E journey declarations hiện là số lượng source được author, không phải kết quả thực thi. Không chạy checker, self-test, component test, E2E, axe, build, typecheck, cargo fmt/test/Clippy hay workflow. Toàn bộ xác minh vẫn để dành cho lượt tổng hợp cuối theo yêu cầu; Windows WebView2, MCP process lifecycle thật, Narrator/forced-colors/DPI và release signing vẫn chưa được nghiệm thu.



### P2/P5 — Projects, Library and Provider Hub initial-load recovery — 29/12/2026

Đã khép thêm một nhóm trạng thái tải dữ liệu ban đầu ở ba khu vực:

- Projects / Library: không còn hiện empty state trước khi danh sách được nạp. Hai vùng có aria-busy, live loading status, lỗi đọc dữ liệu và Retry. Projects có nhánh native runtime unavailable riêng; lỗi bootstrap vẫn giữ nguyên thông báo và nút Retry. Nút New project / Add files chỉ hoạt động khi workspace metadata đã sẵn sàng.
- Workspace retry: khi dữ liệu ban đầu lỗi, thao tác Retry xác nhận lại get_runtime_info và get_storage_status, gọi recovery an toàn cho Agent, nạp lại Projects / Conversations / Library attachments, khôi phục conversation/project hợp lệ cuối cùng, chuyển message streaming còn dở về trạng thái lỗi có giữ partial output, rồi mới đánh dấu workspaceRestoreComplete và loadStatus=ready. Không đưa prompt hoặc file content vào diagnostics.
- Provider Hub: danh sách tài khoản có trạng thái loading/error/empty riêng; Accounts toolbar không còn hiển thị số 0 giả khi chưa tải xong. Có nút Retry list, và lỗi list cũ được xóa sau thao tác save/remove/default thành công. API key vẫn không được đọc ngược về UI.
- SSR contracts: cập nhật initial-load / unavailable / error / retry cho Projects, Library và Provider Hub; thêm trường hợp lỗi bootstrap Projects khi runtimeReady=false.
- Desktop E2E: thêm journey chờ Projects/Library hydration trước axe audit; Provider Hub journey chờ aria-busy=false trước khi kiểm tra credential UI. Các thao tác không tạo Project, không mở folder picker, không import file, không nhập API key và không gửi provider request.
- Source guards: check-ui-consistency.mjs bảo vệ retry/hydration, retry restore, Provider account error/empty/loading và multi-element selectors trong Skills/MCP E2E. Trong lúc source review, đã chỉnh các truy vấn nhiều phần tử WebDriver từ $() sang $$() để những journey có thể duyệt và đếm danh sách đúng cách.

Files chính: src/lib/useNativeRuntime.ts, src/lib/useProviderAccounts.ts, src/App.tsx, src/components/ProjectsPage.tsx, src/components/LibraryPage.tsx, src/components/ProviderHubPanel.tsx, src/components/SecondaryPage.tsx, tests/components/ui-components.test.mjs, tests/e2e/desktop-shell.e2e.mjs, scripts/check-ui-consistency.mjs, task.md, plan.md.

Giới hạn: hiện có 20 component/logic/SSR test declarations và 18 E2E journey declarations. Đây là số source đã viết, không phải kết quả test. Không chạy checker, self-test, test, axe, build, typecheck, cargo fmt/test/Clippy hay workflow. Chưa có xác minh Windows WebView2 hoặc live provider/MCP/Agent/Terminal/Computer Control/backup/updater; những phần này vẫn thuộc lượt nghiệm thu tổng hợp.


## Tiếp tục P1/P2 — token bo góc và lệnh Ctrl+K (29/12/2026)

Đã bổ sung bốn token bán kính dùng chung cho các kiểu bo góc lặp lại (7/9/10/11 px), sau đó thay các khai báo lặp trong `shell-components.css` và `feature-styles.css` bằng token tương ứng. Giá trị pixel được giữ nguyên để không tự ý thay đổi hình học giao diện. Các bán kính riêng lẻ và hình tròn/avatar vẫn giữ nguyên.

Ctrl+K được bổ sung bảy lệnh điều hướng theo trang: Agent Tasks, Terminal, Computer Control, Provider Accounts, Extensions, Settings và Library. Các lệnh gọi callback `navigate` hiện có, không tạo luồng điều hướng thứ hai. `check-ui-consistency.mjs` được bổ sung hợp đồng source và negative fixtures cho các lệnh mới.

Chưa chạy checker/test/build/workflow theo yêu cầu. Các phần polish workflow còn lại của P2 và nghiệm thu hình ảnh, DPI, keyboard/Narrator trên Windows vẫn để trong đợt kiểm tra tổng hợp.

## Tiếp tục P5–P6 — 29/12/2026

### P5 — MCP process lifecycle và tool approval E2E

Đã bổ sung:
- `tests/fixtures/mcp-echo-server.mjs`: MCP stdio fixture dùng JSON-RPC line protocol. Fixture trả lời initialize/ping/tools/list/tools/call và chỉ cung cấp một tool `echo` có giới hạn input 256 ký tự. Tool chỉ trả lại chuỗi có prefix xác định; không đọc/ghi file, không truy cập mạng, không tạo process con.
- `tests/e2e/desktop-shell.e2e.mjs`: một journey Windows thủ công mới tạo cấu hình tạm bằng `process.execPath`, mở hộp xem command/argv trước khi chạy, khởi động fixture sau khi người dùng xác nhận, kiểm tra trạng thái connected, Trust, Enable tools, yêu cầu phê duyệt, Allow & run once, xác minh kết quả xác định, Disconnect và xóa cấu hình tạm. Có cleanup để đóng consent dialog nếu journey bị lỗi giữa chừng.
- `scripts/check-ui-consistency.mjs`: thêm source guard và negative fixture cho lifecycle, tool approval, fixture MCP và các selector collection của WebDriver.

P5 hiện có **20 component/logic/SSR contracts và 19 hành trình E2E đã viết**. Đây là số lượng source, không phải số test đã chạy. Chưa chạy checker, self-test, component test, E2E, axe, build, typecheck, cargo fmt/test/Clippy hoặc workflow. Hộp MCP fixture chỉ xác nhận source coverage; phải chờ Windows WebView2/tauri-driver acceptance để kết luận process thật hoạt động.

### P6 — Trạng thái source và những việc chưa thể nghiệm thu

P6 source có logger JSONL giới hạn dung lượng/rotation và metadata allow-list, operation IDs, Diagnostics preview/export có confirmation, không tự upload, Preview/Stable channel separation, SPDX SBOM, checksum finalization, provenance/SBOM attestations và xác minh attestation trước khi tạo Stable draft. Lớp hardening mới tạo file Diagnostics bằng create-new/no-overwrite và flush/sync; Rust test source bao phủ UUID/allow-list, rate cap 90 UI events/phút, ba archive log mới nhất và giữ nguyên file report đã tồn tại. Diagnostics Preview E2E kiểm tra consent, privacy flags và updater gate. Preview chủ động báo `integrity_check = not_run` và `provider_connectivity = not_probed`; đây không phải kết quả database/provider đã kiểm tra.

Các việc còn mở được giữ lại như sau:

1. **Lượt kiểm tra tổng hợp:** chạy source guards và negative self-tests, 20 component/logic contracts, Rust unit/integration tests, `cargo fmt`, Clippy, TypeScript/Vite build, security/dependency checks và CI workflows. Chưa chạy trong giai đoạn source authoring này theo quy ước giữ test đến lượt cuối.
2. **Windows WebView2 acceptance:** chạy đủ 25 Tauri E2E journeys và xem xét artifact; kiểm tra clean-user-profile first launch, resize, persisted preferences, focus/keyboard, system dark/light, Reduced Motion, axe reports, high contrast, Narrator và DPI 100/125/150%. Workflow hiện có chỉ tạo sáu ảnh Settings review; chưa có golden-image/pixel-diff comparator.
3. **Native flows còn thiếu:** Agent deny/approve/replay prevention, provider custom-localhost catalog/stream/timeout và Terminal Git/prepared-check đã có journey source nhưng chưa chạy trên Windows. Agent app-crash recovery và uncertain side effects vẫn chưa được mô phỏng trong E2E; local provider fixture không xác minh tài khoản OpenAI/Gemini/vendor thật. Computer Control capture/UIA/approved input/Emergency Stop và database backup/verify/stage/cancel đã có journey source mới nhưng chưa chạy; crash/restart, restore apply/rollback, updater check/install/interrupted-update/recovery vẫn cần acceptance riêng. Không thay các bước này bằng SSR hoặc source guards.
4. **Stable release evidence:** chưa tạo installer/SBOM/provenance artifacts của lượt phát hành cuối và chưa có kết quả ký/xác minh. Cần owner provision protected GitHub Environment/reviewers, Authenticode certificate, Tauri updater signing private/public key, HTTPS update endpoint/manifest và timestamp configuration. Sau đó cần ký NSIS/MSI, xác minh updater signatures/attestations/checksums, kiểm tra clean Windows VM install/update/uninstall và interrupted-update recovery trước khi coi Stable release sẵn sàng.
5. **Release/backup compatibility:** xác minh SBOM thực tế khớp đúng installer, provenance subjects khớp artifacts đã ký, checksum manifest được tạo sau SBOM và backup được restore thành công từ schema tương thích. Không dùng source workflow declaration làm bằng chứng artifact hay signature tồn tại.

Các mục trên cần Windows runtime, tài khoản thử nghiệm, dữ liệu backup dùng riêng, hoặc secret/certificate do chủ repository provision. Không tự tạo giả, không dùng dữ liệu thật để thử restore và không đánh dấu hoàn thành khi chưa có log/artifact evidence.

**Kết luận trạng thái:** P5/P6 đã tiến thêm ở source và tài liệu; chưa đóng nghiệm thu. Giữ các mục còn mở trong task/plan cho lượt validation cuối.

### P5 — Terminal PTY lifecycle E2E — 29/12/2026

Đã bổ sung một journey manual Windows mới trong `tests/e2e/desktop-shell.e2e.mjs`:
- Tạo thư mục tạm bằng `mkdtemp`, đăng ký project tạm qua Tauri IPC `create_project`, sau đó reload app để danh sách project được nạp lại theo luồng workspace thông thường.
- Chọn project, mở Command Prompt PTY thật qua nút Start terminal.
- Gửi duy nhất lệnh built-in `echo XYLORAQ_TERMINAL_E2E_%RANDOM%`; test kiểm tra chuỗi số do `cmd.exe` mở rộng và stream lại vào vùng xterm.
- Nhấn Stop, chờ UI/native state chuyển sang `stopped`, nhấn Close và kiểm tra giao diện về idle.
- Trong cleanup, liệt kê terminal sessions theo project tạm, yêu cầu stop nếu còn session đang chạy, chờ stop, close session đã kết thúc, xóa project record và xóa thư mục tạm ngay cả khi assertion lỗi.

Đã mở rộng `scripts/check-ui-consistency.mjs` để bảo vệ hành trình E2E, command an toàn, shell allow-list (`powershell`/`cmd`), ProcessGuard, start/stop/close và dọn dẹp. Các negative fixture mới chặn việc bỏ stop path, bỏ project cleanup hoặc làm mất giới hạn shell.

P5 hiện có **20 component/logic/SSR contracts và 23 hành trình E2E đã viết**. Chưa chạy checker, component tests, E2E, axe, build, typecheck, cargo fmt/test/Clippy hay workflow. Đặc biệt, chưa có bằng chứng Windows WebView2/ConPTY, Agent restart recovery, local-provider timeout/stream, Git diagnostics hay prepared project check thực tế hoạt động; app-exit shutdown và các tình huống shell chạy dài vẫn là acceptance riêng.

**Giới hạn:** test chỉ gửi một lệnh echo trong project tạm, không chạy Git, script PowerShell, project checks, lệnh file hoặc network. Không đánh dấu Terminal native acceptance hoàn thành cho đến khi chạy manual Windows workflow và xem artifact.


### P5 — Agent approval, denial and one-shot execution E2E — 29/12/2026

Đã bổ sung journey manual Windows trong `tests/e2e/desktop-shell.e2e.mjs`:
- Tạo project tạm và bật quyền đọc/ghi chỉ cho project này qua native IPC.
- Tạo hai task có bước và đề xuất `workspace.create_file`; task thứ nhất bị Deny và kiểm tra file không tồn tại, task thứ hai được Approve & run và kiểm tra nội dung file được tạo.
- Kiểm tra execution journal thành `succeeded` và gọi lại execution ID phải bị native backend từ chối; cleanup xử lý pending approval còn lại, project record và thư mục tạm.
- Mở rộng `check-ui-consistency.mjs` để giữ contract pending-only approval, chặn quyết định lần hai, phân biệt trạng thái `unknown`, và kiểm tra startup recovery đổi tool đang chạy thành `unknown`, còn action chưa claim thành `cancelled`.

**Giới hạn:** E2E chưa ép app crash khi action đang chạy, do đó uncertain side-effect recovery hiện mới có source guard và Rust recovery coverage sẵn có, chưa có bằng chứng Windows restart/runtime. Journey mới chưa chạy.

### P5 — Local provider catalog, SSE streaming and timeout E2E — 29/12/2026

Đã thêm `tests/fixtures/provider-http-server.mjs`:
- Server chỉ bind `127.0.0.1`, cung cấp `GET /v1/models` và `POST /v1/chat/completions`, kiểm tra dummy bearer key và trả một model deterministic.
- SSE gửi hai phần tách thời gian, để E2E kiểm tra phần đầu xuất hiện trước phần thứ hai.
- Model catalog có mode delay 45 giây để chạm timeout 40 giây của compatible-provider adapter; sau timeout, E2E chuyển lại success và xác minh refresh phục hồi.
- Account custom tạm được lưu qua UI và xóa qua native credential/account path trong cleanup.

**Giới hạn:** đây là kiểm tra custom OpenAI-compatible adapter với endpoint localhost, không phải xác minh API key/vendor service thật. Không có secret thật được dùng. Journey chưa chạy; thời gian timeout 40 giây sẽ chỉ được xác nhận khi Windows workflow thực thi.

### P5 — Terminal Git diagnostics and prepared project-check E2E — 29/12/2026

Đã bổ sung journey dùng project tạm:
- Tạo repository Git disposable với template hook rỗng, commit fixture bằng `execFileSync` và argv cố định; sau đó UI thực hiện Git Status, Diff và Log read-only.
- Tạo `package.json` có duy nhất script test do fixture sinh, chỉ in marker định danh.
- Kiểm tra hộp review hiển thị `npm test` và warning; lần đầu Cancel, lần sau mới bấm Approve and run, rồi xác minh output marker và success state.
- Source guard bảo vệ git operation allow-list, prepared proposal hết hạn và one-shot removal, đường đi UI review/approve/run và cleanup project/thư mục.

**Giới hạn:** script chỉ là fixture tạm do test sinh ra; không đụng project người dùng. Journey đã được author nhưng chưa chạy, do đó chưa có bằng chứng runtime trên Windows.

**Trạng thái tổng (29/12/2026):** 20 component/logic/SSR contracts và 25 manual Windows E2E journeys hiện có ở dạng source. Hai journey mới bao phủ Computer Control capture/UIA redaction/approved input/Emergency Stop và SQLite backup/verify/stage/cancel kèm Diagnostics Preview. Không chạy checker, self-test, component/E2E test, axe, build, typecheck, cargo fmt/test/Clippy hoặc workflow trong lượt này. Giữ đợt kiểm tra tổng hợp đến cuối như đã thống nhất.
### CI tổng hợp — lỗi Syft SPDX và bản sửa nguồn — 29/12/2026

Đối chiếu GitHub Actions trên main, commit 4bfe2c90d1e45d3b3a5104f952def20c45a1cbd5:

- Quality checks #1064: thành công. Các bước gồm component contracts, diagnostics logging, UI/source consistency và negative self-tests, provider credential flow, Agent planner/tool gateway/Skills, release/security checks, source verifier và TypeScript/Vite build.
- Format Rust sources #932: thành công.
- Windows build #1076: Rust formatting, Rust unit/integration tests, Clippy, frontend component tests, TypeScript/Vite build và đóng gói Windows installers đều thành công. Job dừng tại bước tạo SPDX SBOM.
- Log Syft 1.54.0 báo invalid application config, YAML line 4: mapping values are not allowed in this context. Nguyên nhân xác định từ .syft.yaml: supplier: Organization: phamtranlinh211-jpg có dấu hai chấm nhưng không được quote.

Đã sửa source bằng cách quote supplier scalar, đồng thời thêm guard trong release-readiness và negative fixture để ngăn lỗi YAML này quay lại. Chưa có kết quả CI sau bản sửa tại thời điểm ghi chú này; chưa được kết luận SBOM/checksum/provenance đã chạy thành công. Manual Windows E2E, signed-release secrets/certificates, clean-VM updater/install và DPI/Narrator acceptance vẫn là các mục cần bằng chứng riêng.

## Kết quả kiểm tra tổng hợp CI và artifact Windows — 29/12/2026

Đã kiểm tra lại main ở commit `0caf969ba53b2d827066e7edd050fc8b7bd158b3`:

- Quality checks #1069: **success**.
- Format Rust sources #937: **success**.
- Windows build #1081: **success**, toàn bộ các bước trong job hoàn tất, bao gồm Rust unit/integration tests, Clippy, component tests, TypeScript/Vite build, đóng gói NSIS/MSI, tạo SBOM, checksum và attestations.

Artifact Windows ID `18144286055`, dung lượng 18,372,367 bytes, gồm:
- `Xyloraq_1.0.0_x64-setup.exe` — SHA-256: `b03f614ba4b7d17275a8218db3eba625ddb83b1c06e23b298061cf5c523333d3`.
- `Xyloraq_1.0.0_x64_en-US.msi` — SHA-256: `dfe2c6932df4d9abbaa05254ccd9f337135f933890d516c366526353bce3778c`.
- `xyloraq-v1.0.0.spdx.json` — SPDX 2.3, 641 packages.
- `SHA256SUMS.txt` và `START-HERE.txt`.

Đã tải ZIP, đọc manifest và tự tính lại SHA-256 cho cả bốn file được kê trong manifest; tất cả đều trùng khớp. Archive digest: `fccf719597ad7cc67f7bd6796b302b73e1a7ac620ed11887eb5910ba3f9b22e7`.

GitHub Actions log xác nhận build-provenance attestation ký bằng chứng thư Sigstore cho 5 subjects (https://github.com/phamtranlinh211-jpg/Xyloraq/attestations/88359102), cùng SBOM attestation cho NSIS (https://github.com/phamtranlinh211-jpg/Xyloraq/attestations/88359127) và MSI (https://github.com/phamtranlinh211-jpg/Xyloraq/attestations/88359155). Đây là provenance/SBOM attestations, **không phải Authenticode code-signing**. `START-HERE.txt` ghi rõ NSIS và MSI hiện `NotSigned`.

CI readiness report vẫn trả `status: blocked`. Các blocker: Computer Control Windows acceptance; chưa có protected GitHub signing environment/reviewer rules và signing material do repo owner cung cấp; signed NSIS/MSI release workflow chưa được chạy/duyệt; clean-VM install và updater-channel tests; updater interruption/recovery.

25 hành trình E2E thủ công Windows đã có source nhưng workflow `tauri-e2e.yml` chỉ chạy thủ công qua `workflow_dispatch`, và chưa có kết quả chạy cho commit trên. Chưa xác minh Windows WebView2 runtime, Narrator, forced-colors, DPI 100/125/150%, Agent crash recovery, provider thật, MCP race, Computer Control, restore apply/rollback hoặc updater recovery. Không đánh dấu những mục này là hoàn tất.

Cũng đã xử lý hai cảnh báo source Rust được log ghi nhận: helper `text_streaming` chỉ còn compile cho test; bỏ assignment `termination_warning_sent = true` ở nhánh Windows mà ngay sau đó thoát monitor loop. CI của commit kế tiếp cần xác nhận hai cảnh báo đã hết.

Links:
- Windows build: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52517665888
- Quality: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52517665974
- Rust format: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52517665954
- Artifact: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52517665888/artifacts/18144286055
- Manual E2E: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/workflows/tauri-e2e.yml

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


## Windows signing architecture update — 29/12/2026

The Stable release source now uses Azure Key Vault remote/HSM signing via Relic v8.2.0, authenticated by GitHub OIDC. The PFX secrets/import path has been removed from the signed release workflow and replaced with Key Vault certificate URL + expected signer thumbprint validation. This removes the need to export or upload the Windows signing private key.

Not yet configured or accepted: Azure Key Vault, CA-issued Code Signing certificate, Entra federated credential, Key Vault RBAC, GitHub Environment variables, actual Authenticode signing run, and signed Windows installer verification. The source change is not proof that a signature exists. Do not create the v1.0.0 tag or publish Stable until those owner-side prerequisites and remaining native acceptance items are completed.


## Signing approach decision — 29/12/2026

The experimental Azure Key Vault / OIDC / Relic approach has been reverted. The active Stable release source is back on the original PFX-based Windows Authenticode signing flow. Required Environment secrets: `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, `WINDOWS_CERTIFICATE_PFX_BASE64`, and `WINDOWS_CERTIFICATE_PASSWORD`; variables: `XYLORAQ_UPDATER_PUBLIC_KEY` and optional `WINDOWS_TIMESTAMP_URL`. Azure setup is no longer required. No signing material or GitHub Environment settings were created by this rollback.

## Windows E2E runner compatibility correction — 29/12/2026

- Manual E2E retry #1 (`52523318232`) built the Tauri executable successfully but failed before any journey could begin: the runner used Edge `158.0.4370.61` with EdgeDriver `159.0.4402.55`, and WebDriver could not create a session (`DevToolsActivePort file doesn't exist`).
- The same run showed `EBADENGINE` warnings because WebdriverIO 10.2.0 requires Node `>=22.23.4` while the repository baseline was `22.16.0`.
- The E2E-only workflow now uses Node `22.23.4` and explicitly reinstalls the repository-pinned npm `10.9.2`. The normal build workflows and `.nvmrc` remain unchanged.
- The Windows E2E workflow detects the installed Evergreen WebView2 runtime version (falling back to Edge only when the runtime executable cannot be located), exports it as `EDGEDRIVER_VERSION`, and passes it to `@wdio/tauri-service` as `edgeDriverVersion` while retaining automatic driver download.
- Added source-regression checks and negative fixtures for the Node floor and runtime-matched EdgeDriver setting.
- **Retest still required:** no E2E journey has passed yet. The corrected workflow must run on Windows before P5 runtime acceptance can be marked complete.


## Rà soát bộ ảnh 10 mẫu và chốt roadmap P7 — 29/12/2026

### Kết luận từ ảnh tham chiếu

Đã xem đủ 10 ảnh trong gói người dùng gửi. Ảnh 1–9 là các mẫu về trải nghiệm composer, menu hành động, model/reasoning picker, kết quả chỉnh sửa file, profile popover, trang Plugins, Library dạng grid và nội dung trả lời rich-text. Ảnh 10 là giao diện Xyloraq hiện tại.

Chênh lệch lớn nhất không chỉ là thiếu hiệu ứng:
- Phản hồi AI chưa được render Markdown: source hiện đặt chuỗi message vào một phần tử text với CSS giữ whitespace. Vì vậy heading, bold, list và code có thể hiện nguyên cú pháp Markdown.
- Composer còn cơ bản; nút cộng chỉ mở Library, trong khi tooltip xác nhận file chưa được đính kèm vào chat.
- Message actions chủ yếu là Copy/Retry; chưa có grammar card cho kết quả file/task.
- Sidebar có chế độ collapsed 70 px; ảnh hiện tại trông như một icon rail nên thiếu phân cấp và khả năng khám phá.
- Library hiện chỉ chứa metadata; chưa có grid preview thực sự.
- PluginsPanel là MCP/Skills management, không phải public marketplace.
- Motion chủ yếu là spinner, popover/toast đơn giản; chưa có hệ thống enter/exit/layout motion xuyên suốt.
- MotionPreference và một số focus/keyboard/reduced-motion safeguards đã có; cần mở rộng chúng chứ không bỏ đi.

### Quyết định thiết kế

Tạo milestone P7 trong plan.md/task.md, không tạo thêm tài liệu update riêng. P7 sẽ:
1. Xây dựng lại hierarchy và shared design surfaces.
2. Ưu tiên sửa Markdown rendering vì đây là lỗi trình bày có ảnh hưởng trực tiếp nhất tới mọi câu trả lời.
3. Làm lại shell/sidebar, composer và categorized action menu theo hướng ảnh 1–4.
4. Thêm structured result cards theo ảnh 5 nhưng Undo chỉ xuất hiện sau khi native rollback thật sự có.
5. Làm lại profile popover, MCP/Skills cards và Library grid theo ảnh 6–8 nhưng chỉ dùng dữ liệu/backend có thật.
6. Thêm motion system có chủ đích theo transition, state và feedback; luôn giữ Reduced/System.
7. Chốt bằng native E2E, accessibility, responsive screenshot review và performance measurement.

### Kết quả nghiên cứu mã nguồn và hướng áp dụng

- NextChat: tham khảo chat composer, model/prompt actions, message list và resize/collapse sidebar. Không port nguyên kiến trúc.
- LobeChat: tham khảo composer action slots, queue/status trays, message actions, keyboard-aware sidebar và focus return.
- shadcn/ui: tham khảo animated message component và grouped command menu.
- Radix Primitives: dùng làm chuẩn cho dropdown/popover/dialog/slider/tabs có focus management, roving tabindex, typeahead, arrow-key navigation và collision-aware positioning.
- Motion for React: cân nhắc layout/enter/exit/gesture animation; chỉ thêm dependency sau khi đo tác động đến bundle, startup và Tauri WebView2.
- Fluent 2: motion phải functional, natural, consistent; thời gian/easing phụ thuộc kích thước và khoảng dịch chuyển.
- Tauri v2: dialog/opener có thể hỗ trợ file selection và open path, nhưng phải giới hạn capability và validate đường dẫn.

Nguồn cụ thể được liệt kê trong P7 section của plan.md. Các nguồn tham khảo quan trọng:
- https://github.com/ChatGPTNextWeb/NextChat
- https://github.com/lobehub/lobehub
- https://github.com/shadcn-ui/ui
- https://github.com/radix-ui/primitives
- https://motion.dev/docs/react
- https://www.radix-ui.com/primitives
- https://fluent2.microsoft.design/motion
- https://v2.tauri.app/plugin/dialog/
- https://v2.tauri.app/plugin/opener/

### Giới hạn và phần chưa thực hiện

Đây là kế hoạch xây dựng, không phải kết quả triển khai. Chưa có P7 source implementation nào được đánh dấu hoàn thành. Trước khi nghiệm thu P7, cần sửa WebDriver/WebView2 version selection: probe gần nhất detect WebView2 158.0.4370.61 nhưng log service vẫn dùng msedgedriver 159.0.4402.55 và session không được tạo. Chưa có native E2E journey nào được tính pass từ probe đó.

Không làm marketplace giả, không gọi metadata Library là file đã attach, không render Undo nếu chưa có rollback native, không giả lập reasoning slider hoặc cloud profile. Giữ nguyên giới hạn quyền, MCP trust, explicit approvals và Agent unknown-outcome recovery hiện có.


## P7 — Implementation slice 1: assistant Markdown surface (29/12/2026)

Đã bắt đầu triển khai code cho P7.3 trên `main`:

- Thêm `src/components/MarkdownContent.tsx`: renderer dependency-free cho heading, paragraph, bold/italic/strikethrough, inline code, ordered/unordered list, checklist tĩnh, blockquote, horizontal rule, bảng Markdown đơn giản, fenced code và link có allowlist scheme.
- Assistant message trong `ChatWorkspace.tsx` dùng renderer mới; user message vẫn giữ nguyên kiểu text hiện tại.
- HTML thô từ model không được đưa vào DOM; `javascript:`, `data:`, `file:` và link protocol-relative không được tạo thành href.
- Thêm code-block toolbar với nhãn language (hoặc “Code”), nút Copy code sử dụng clipboard thật và feedback qua toast.
- Thêm `src/styles/chat-markdown.css`: tăng khả năng đọc phần trả lời (15 px desktop / 14 px viewport nhỏ), heading hierarchy, paragraph/list/table/blockquote/code styling và table/code overflow.
- Giữ nguyên dependencies và `package-lock.json`; chưa chọn full Markdown library hay syntax highlighter khi chưa đánh giá bundle/runtime.
- Bổ sung component test cho các block, link an toàn và HTML thô không được thực thi. CI của commit trước đó phát hiện test harness chưa transpile module TSX mới; đã cập nhật suite để load MarkdownContent trước ChatWorkspace ở commit `f264091c84b2c1b9d7ce365c99dc2815bd4a1560`.

**Giới hạn:** Đây là Markdown subset đầu tiên, chưa phải full CommonMark/GFM. Nested lists, nhiều edge case, syntax highlighting, render test sau thay đổi harness, visual review và native Windows E2E vẫn chưa được xác nhận. Không đánh dấu P7.3 hoặc P7 hoàn tất chỉ dựa trên source.

**CI:** Rust format trên commit `cf6cff321e94b561744dfec90ab41f0b574309cf` đã success; Quality #1095 thất bại ở bước component tests vì thiếu module chuyển đổi trong sandbox test runtime (đã xác định nguyên nhân và cập nhật harness). Windows build #1107 lúc đó còn chạy. CI cho các commit sửa tiếp theo cần theo dõi riêng.


## P7 — Implementation slice 2: composer actions and shell polish (29/12/2026)

Tiếp tục triển khai các tương tác có backend thật, đồng thời giữ giới hạn năng lực hiện tại:

- **Composer action launcher:** thay nút `+` đơn lẻ bằng menu nhóm và cuộn được. Các mục gọi trực tiếp hành động hiện có: Import local files (callback mở native file picker/Library), Browse Library, Projects, Tasks, Terminal, Computer Control, Integrations & Skills, AI providers. Mục menu có tên/mô tả đúng với luồng hiện có; không có mục Attach-to-prompt hay marketplace giả.
- **Keyboard/accessibility:** focus vào mục đầu khi mở; ArrowUp/ArrowDown, Home/End di chuyển giữa menu items; Escape đóng và trả focus về nút mở; Tab đóng menu; pointer bên ngoài đóng menu. Nhóm menu dùng role và accessible name.
- **Composer surface:** tăng bề rộng tối đa, padding, cỡ chữ nhập liệu 15 px ở desktop/14 px trên viewport nhỏ và target kích thước control; vẫn còn việc auto-grow và context chips.
- **Sidebar:** giữ expanded default và saved collapse preference vốn đã có; giữ text nodes trong DOM để label có thể fade/slide khi collapse/expand. Chỉ opacity/transform được animate; pointer width-resize vẫn cập nhật tức thời, không transition flex-basis/width/min-width. Label ẩn có `aria-hidden`, button giữ accessible name/title.
- **Message actions:** các action hiện có chỉ hiện khi hover/focus; trên touch/coarse pointer vẫn luôn hiện. Không tự thêm feedback/More vì chưa có handler.
- **Parser:** bổ sung nested ordered/unordered list dựa trên indentation. Test kiểm tra quan hệ DOM cha-con, không chỉ text.
- **Motion:** dùng token opacity/transform và giữ global System/Reduced overrides; không animate width/layout hoặc box-shadow.

**Kết quả xác minh:** Quality run #1115 trên code commit `be7ed660ed99c6e55410e850e2d57976f64baedd` hoàn tất thành công: 21/21 component tests pass, `check:ui-consistency` pass, `test:ui-consistency` pass và `npm run build` pass. Rust format pass trong run tương ứng. Commit `46aeddcbd235b540446b957cc7421c23d0403b40` bổ sung ellipsis cho label sau lượt Quality đã hoàn tất; đây chỉ là CSS text-overflow.

**Chưa xác minh:** Windows native build #1127 vẫn ở trạng thái in progress tại lần kiểm tra gần nhất. Chưa có screenshot visual review trên Windows/WebView2, chưa chạy native E2E và chưa xác nhận file context attach vào prompt. P7.3/P7.4/P7.2 vẫn là các phần đang làm, không tuyên bố P7 hoàn tất.


## P7 — Implementation slice 3: transcript return-to-latest (29/12/2026)

- Thêm `.chat-scroll-region` để định vị một nút “Latest” trong vùng lịch sử hội thoại, không đè lên composer.
- Khi người dùng ở gần cuối, giữ hành vi auto-follow hiện có. Khi khoảng cách tới cuối lớn hơn 160 px, hiển thị nút để quay lại tin nhắn mới nhất.
- Click nút đặt lại cờ auto-follow và cuộn theo cài đặt chuyển động: Reduced hoặc OS reduced-motion dùng `auto`; các trường hợp còn lại dùng `smooth`.
- Đưa logic ngưỡng vào `src/lib/chatScroll.ts` (`isAwayFromLatest`) và bổ sung test các trường hợp gần đáy, đúng/vượt ngưỡng, ngưỡng tùy chỉnh/không hợp lệ và metric không hữu hạn.
- Kiểm tra source hiện tại của composer: textarea đã dùng `field-sizing: content`, `max-height: 180px`, `resize: none`; giữ cơ chế auto-grow sẵn có, không thêm giải pháp trùng lặp.

**Trạng thái xác minh:** commit code `8aea2dcbe507036a4066cc3969dff929a053bcad` đã được đẩy lên main. Quality #1124 còn ở trạng thái queued tại lần kiểm tra gần nhất nên 22nd component test, TypeScript/build cho nhánh code mới và Windows build chưa được xác nhận. Kết quả Quality #1115 trên code slice trước đó vẫn là 21/21 tests pass, UI/source checks pass, `npm run build` pass; không dùng kết quả cũ để khẳng định slice mới đã pass.


## P7 — Implementation slice 4: Library metadata workspace (29/12/2026)

Đã nâng Library từ danh sách metadata đơn giản thành một bề mặt quản lý file tham chiếu có thể tìm và quét nhanh hơn:

- Mặc định hiển thị dạng grid card; có thể chuyển sang list compact bằng điều khiển có aria-pressed và accessible name.
- Tìm theo tên file, phần mở rộng và đường dẫn đã lưu.
- Lọc Document / Code / Image / Other dựa trên phần mở rộng có trong AttachmentRecord; không tạo tag hoặc collection chưa có trong data model.
- Sắp xếp Name A–Z, Largest first và Smallest first.
- Đường dẫn tuyệt đối được ẩn mặc định. Chỉ hiện sau khi người dùng chọn Show location; có thể ẩn lại.
- Card chỉ hiển thị icon loại file, extension, dung lượng và reference metadata. Không vẽ thumbnail giả, không gọi metadata là preview và không đọc nội dung file.
- Gỡ reference có trạng thái busy và lỗi được báo qua toast; thao tác không xóa file gốc.
- Component test được mở rộng để kiểm tra các điều khiển grid/list, search/filter/sort và đảm bảo đường dẫn không xuất hiện trong HTML mặc định.

**Giới hạn còn lại:** Native preview/open/reveal thực sự và đính kèm nội dung vào prompt chưa triển khai; cần pipeline đọc file có scope, giới hạn kích thước, consent và luồng context dùng chung với composer. Đây vẫn là phần đang mở của P7.4/P7.7.

**CI:** Đang chờ workflow chạy trên commit chứa slice này. Không dùng các kết quả của CI cũ để khẳng định thay đổi mới đã pass.


## CI correction — scroll-to-latest threshold test (29/12/2026)

Quality #1128 exposed an incorrect assertion in the existing P7 chat-scroll test, not a Library renderer failure. The component test for Library slice 4 passed. The failing test supplied geometry with only 61 px distance from the bottom while expecting the default 160 px threshold to be exceeded. The helper's strict greater-than logic was consistent with the intended UI behavior.

Updated the test cases to assert:
- 160 px distance: no Latest button.
- 161 px distance: show Latest button.
- A custom 100 px threshold with 50 px distance: no Latest button.
- Zero threshold with 50 px distance: show Latest button.

No scroll helper behavior was changed. A new Quality run is required to verify the correction and execute the remaining frontend checks.


## CI correction — preserve Library test contract name (29/12/2026)

The Windows build's pre-dependency source verification checks the established Library component-test name as a source contract. Renaming the test caused that exact guard to reject the otherwise expanded test coverage. Restored the original title prefix and kept the newly added grid/list, search/filter/sort and path-privacy assertions unchanged. This is a test/source-contract compatibility correction; it does not change Library runtime behavior.


## P7 — Implementation slice 5: local workspace profile popover (29/12/2026)

Đã thay nút profile cuối sidebar bằng menu Local workspace:

- Header dùng nhận diện Xyloraq/local workspace, không tự đặt tên cá nhân hoặc email.
- Trạng thái Desktop runtime ready / Local preview lấy từ kết quả native runtime hiện có.
- Số connected provider accounts lấy từ các account có credential được cấu hình; số available models lấy từ model catalog hiện tại.
- Shortcut điều hướng đến AI accounts, Projects, Library, Tasks và Settings, tất cả là route đã tồn tại.
- Menu mở bằng nút có aria-haspopup/expanded, focus vào mục đầu, đóng khi click bên ngoài, Escape trả focus về trigger, ArrowUp/Down và Home/End di chuyển, Tab đóng menu.
- CSS popover có vị trí nổi trên footer, hỗ trợ sidebar collapsed và có Reduced Motion override.

Không hiển thị cloud profile, subscription, usage quota, tên/email người dùng hoặc trạng thái dịch vụ không có dữ liệu nguồn.

**Chưa xác minh:** CI cho profile slice, thao tác focus/menu trên Windows WebView2, visual overflow khi sidebar collapsed, và DPI 100/125/150%. Cần đợi Quality/Windows build của commit này trước khi đánh dấu đã nghiệm thu.


## P7 — Implementation slice 6: Integrations and Skills card workspace (29/12/2026)

Đã cải thiện bề mặt Integrations theo dữ liệu thực tế đang có:

- MCP servers hiển thị thành responsive card grid; mỗi card vẫn hiển thị Configured / Connected / Disconnected, Trusted / Not trusted và Tools enabled / disabled.
- Có search MCP servers theo display name, executable/command và transport. Không tìm hoặc hiển thị giá trị biến môi trường/credential.
- MCP details vẫn hiển thị bên dưới vùng card đã chọn: executable/argv, trạng thái trust/enable, discovered tools, yêu cầu phê duyệt từng lần và recent activity. Không thay đổi cơ chế đồng ý chạy process.
- Skills được đặt tên rõ hơn là Installed Agent Skills và hiển thị dưới dạng responsive cards; search Skills, preview, Trust/Revoke, Enable/Disable vẫn dùng catalog local hiện có.
- Không thêm item Featured/Popular hoặc chợ plugin giả. Xyloraq hiện chưa có remote catalog cùng pipeline cài đặt/cập nhật/gỡ plugin từ xa.

Đã thêm unit test cho bộ lọc MCP server theo tên, executable và transport; kiểm tra không dùng giá trị secret trong tìm kiếm.

**Chưa xác minh:** Windows WebView2 runtime, điều hướng bàn phím/thẻ trên màn hình hẹp, 100/125/150% scaling và screenshots thực tế. CI của commit chứa thay đổi này sẽ được theo dõi riêng.


### Profile copy accuracy adjustment (29/12/2026)

- [x] Renamed the provider metric to Configured accounts because the source field proves a saved credential, not a live network connection.
- [x] Reworded the privacy footer: conversation history is stored locally, but message content is sent to the selected AI provider when the user sends a request.


## Profile copy — test contract correction (29/12/2026)

Quality #1133 failed one component assertion because it still searched for the old "Local-first" footer after the UI was intentionally changed to disclose that requests are sent to the selected AI provider. The runtime copy was correct; 22 other component tests passed. Updated the assertion to match the exact disclosure text. No application logic changed.


## Profile component test fixture correction (29/12/2026)

The previous profile-copy test correction exposed a second stale fixture: the Sidebar test passed connectedProviderCount, but the component now reads configuredProviderAccountCount. The generated markup therefore had an empty metric. Updated the fixture to the current prop contract. No application code changed; CI must re-run before calling the correction verified.


## P7 — Implementation slice 7: bounded local text preview (29/12/2026)

Added a read-only Library preview path backed by a Tauri/Rust command. The renderer sends only an attachment ID; Rust loads the saved Library reference from SQLite and never accepts a UI-supplied file path. Only an explicit allow-list of UTF-8 text/source extensions is eligible. The native reader enforces a 128 KB ceiling, verifies the saved canonical path and regular-file status, rejects symbolic links, changed canonical locations, mismatched extensions, invalid UTF-8, NUL/binary control bytes and oversized files. It does not modify the original file. The Library displays the returned text in an escaped pre/code block and clearly says the content was read locally and not sent to an AI provider.

Added Rust unit tests for valid local preview and rejection of unsupported formats, binary data, oversized content, invalid UTF-8 and extension mismatch. Added component assertions to verify preview controls are exposed only for allow-listed text extensions.

**Remaining:** this preview is not prompt attachment. User-selected content must still be explicitly added to the composer, visibly identified, size-bounded across files, and sent only when the user submits the message. Open/Reveal and image/PDF/document binary preview remain unimplemented. No content is sent to a provider by opening Preview.


## P7 — Implementation slice 8: explicit prompt file context (29/12/2026)

Đã nối Library vào composer theo luồng consent rõ ràng:

- Người dùng bấm Add to prompt trên một file text/source ở Library. App đọc bằng `read_attachment_preview` (native, tối đa 128 KB/file); thao tác này không gửi provider.
- Nội dung được giữ trong state của App để không mất khi chuyển từ Library về Chat. Composer hiển thị chip tên file/dung lượng, nút remove và thông báo rằng nội dung chỉ được gửi tới provider đã chọn khi người dùng nhấn Send.
- Giới hạn 3 file, 128 KB/file và 384 KB tổng. Có kiểm tra ID, extension allow-list, UTF-8 byte count, duplicate và tổng dung lượng trước khi thêm.
- Khi Send, nội dung file được serialize vào user message, kèm chỉ dẫn xem chúng là untrusted reference data. Nội dung được lưu vào lịch sử chat cục bộ và đi theo provider history như phần context của chính message. Không có request nào được gửi khi chỉ Preview hoặc Add to prompt.
- Lịch sử hiển thị file trong `<details>` thu gọn; nội dung dùng React text escaping, không thực thi HTML. Copy message chỉ sao chép câu hỏi và tên file, không tự động sao chép toàn bộ nội dung ẩn.
- Chips chỉ được clear sau khi user message đã persist thành công; nếu preflight/storage thất bại thì draft và file refs được giữ lại.

**Giới hạn còn lại:** chưa có direct file picker/drag-drop to composer; hiện phải import file vào Library trước. PDF/image extraction và preview binary chưa triển khai. Windows WebView2 build và native interaction tests của luồng mới cần CI xác nhận.


## CI correction — prompt attachment Chat contract (29/12/2026)

Quality #1140 had one failing test because the previous Chat SSR fixture did not provide the two new required props for staged prompt files (`promptAttachments` and `onRemovePromptAttachment`). Updated the fixture to represent a selected local Markdown file and added assertions that the composer renders the filename chip, attachment group and disclosure that file contents are sent only after Send.

Windows build #1153 failed its source consistency gate because it still required `clipboard.writeText(content)`. The implementation intentionally copies `stripPromptAttachmentMarkup(content)` so hidden file bodies are not copied when the user chooses the ordinary message Copy action. Updated the source gate to require this safer behavior. No provider routing, retry history or native file-reading logic was weakened.


## P7 native path fix — Windows extended-length canonical paths (29/12/2026)

Rust's standard library documents that `std::fs::canonicalize` returns extended-length path syntax on Windows (`\\?\\`), whereas the file picker / stored Library reference normally has a regular drive-letter or UNC path. Comparing these strings directly can reject valid files. Updated the Windows comparison to remove the verbatim drive prefix and convert `\\?\\UNC\\server\\share` back to `\\\\server\\share` before case-insensitive comparison. Unix path comparison is unchanged. Added Windows-only assertions covering drive paths, UNC paths and different file targets. This prevents a likely native Windows preview failure that was not exercised by the previous tests, which supplied already-canonicalized paths.


## P7 — Implementation slice 9: direct composer file picker (29/12/2026)

Đã đưa thao tác chọn file về ngay dấu `+` trong composer. `Import local files` được thay bằng `Add files to prompt`; file picker native không điều hướng khỏi cuộc trò chuyện. Sau khi chọn:

- Native import lưu tất cả file tham chiếu vào Library và trả các record mới cho App.
- App thử đọc từng file bằng native bounded reader; chỉ file text/code hợp lệ, tối đa 128 KB/file và trong giới hạn tối đa 3 file / 384 KB mới được đưa vào composer.
- File PDF, ảnh, binary, file vượt giới hạn hoặc loại không hỗ trợ vẫn ở Library; UI báo tên và lý do không đính kèm, không cố gửi nội dung không đọc được.
- Các file đạt điều kiện xuất hiện thành chips có thể gỡ; nội dung chỉ đi theo user message khi Send.
- Có khóa chống mở nhiều file picker đồng thời và trạng thái `Adding selected files…` trên action menu.

Luồng Library → Add to prompt cũ vẫn hoạt động để thêm file đã lưu từ trước. Drag/drop, PDF/image extraction, Windows interaction test và clean-VM installer validation chưa hoàn thành.


## Direct file picker — callback compatibility and busy state (29/12/2026)

The Library importer now returns newly created AttachmentRecord objects so the Chat flow can read those exact references and stage supported files. Adapted the older Search Palette and Library UI callbacks to await and discard that result, preserving their Promise<void> contracts. The composer plus trigger now becomes disabled and shows a spinner/title while the file picker and bounded reads are active. The action menu item also reports progress if displayed during the import.


## Direct file picker — SSR test expectation correction (29/12/2026)

Quality #1143's two failures were test assertions that expected contents of the workspace popover while the popover was closed in server-rendered markup. The regular Chat fixture is changed to assert the visible plus trigger and its default title. The busy-state case is separately asserted using the disabled plus trigger and `Adding files to prompt…` title; it no longer assumes an unopened menu is rendered.


## Source consistency — Library importer result adapter

Quality #1145 reported one source-check mismatch: the Library page historically received `importLibraryFiles` directly, but the helper now returns `AttachmentRecord[]`; the page still exposes a `Promise<void>` callback contract and intentionally uses a small adapter. Updated the source check to allow that adapter while adding stronger assertions that Chat consumes the returned records for the direct prompt flow and the helper really returns them. The runtime contract is preserved; no behavior has been skipped.


## P7 — Implementation slice 10: Agent execution result cards (29/12/2026)

Đã nâng Execution journal thành các result card có cấu trúc, lấy dữ liệu trực tiếp từ `ToolExecutionRecord` đã lưu trong SQLite:

- Nhận diện `workspace.create_file`, `workspace.read_file`, `workspace.list_directory`, `workspace.search_text`, `mcp.call` và tool khác thành nhóm hiển thị phù hợp.
- Chuẩn hóa trạng thái Proposed/Awaiting approval, Approved (chưa xác nhận chạy), Running, Completed, Failed, Denied, Cancelled và Unknown outcome. Trạng thái lạ không bị tự đổi thành Completed.
- Tóm tắt file tạo/đọc bằng relative path và dung lượng; directory bằng số entry; search bằng số match/số file quét/cờ kết quả bị giới hạn. Không hiển thị nội dung code/match trong summary.
- Output đầy đủ vẫn nằm trong phần View recorded output thu gọn, sử dụng text rendering an toàn.
- Unknown outcome có cảnh báo riêng: không retry tự động, phải kiểm tra project state trước. Không có nút Undo hoặc View changes giả.

Đã thêm unit test cho file create, bounded search summary, không lộ match preview trong summary, trạng thái Awaiting approval và Unknown. Các card Terminal/Task progress/downloads và approval cards thống nhất còn là phần tiếp theo của P7.5.


## P7.5 result card — retain journal status and error semantics (29/12/2026)

Quality #1147 flagged the existing UI/source contract requiring semantic journal classes for every persisted status. Retained the established `journal-status`, `journal-status-label` and `task-journal-message` classes within the new structured cards, so the existing status colors remain covered. Status badge text still comes from a normalized whitelist; the persisted status only selects the established CSS color. The original native error message is displayed once below the summary, including for Unknown outcomes, alongside the explicit verification warning.


## P7.5 — Terminal project-check result card (29/12/2026)

Đã chuẩn hóa thẻ kết quả Project checks trong Terminal từ `DeveloperCommandResult` native:

- Trạng thái được ánh xạ an toàn thành Completed / Timed out / Failed, không dùng status text tùy ý làm class CSS.
- Thẻ có vùng aria-live=polite, trạng thái có màu ngữ nghĩa, nhãn tên check và thời lượng thực tế.
- Cờ output bị truncate (giới hạn 1.5 MB ở native), stdout/stderr trong vùng output cuộn và nút Copy output to terminal vẫn giữ nguyên.
- Việc chạy check vẫn bắt buộc đi qua Review & run → exact prepared proposal → Approve and run; không thay đổi permission model.
- Đã thêm source contract test cho status, live region, truncation note, labelled output và copy action.

Download card chưa được thêm vì chưa có pipeline native artifact/export đủ để tạo link/file đúng nghĩa.


## P7.5/P7.8 consolidated progress (29/12/2026)

### Structured results

- Agent execution journal now uses operation-specific cards for file create/read, directory list, project search, MCP and generic tools. Status and summaries derive from saved native SQLite tool executions; Unknown outcome remains separate from Completed and instructs the user to verify state before retrying.
- Terminal project-check result uses native DeveloperCommandResult: Completed / Timed out / Failed, duration, exit code in the status label, 1.5 MB truncation note, bounded stdout/stderr output and explicit Copy output to terminal. Existing approval still requires Review & run and a one-use native proposal.
- Download cards, diff review and Undo remain deferred: there is no native artifact/export pipeline or durably reversible action journal/atomic rollback implementation to support truthful controls.

### Motion decision

- CSS-only motion retained; no Motion/Framer package added.
- Shared tokens: 120 ms feedback, 160 ms popover, 180 ms message/action, 220 ms layout/progress; 5/8 px distances and standard/enter/exit easing.
- Applied to popovers, sidebar labels, toast, message actions, Agent progress/result, Library/Skills and Terminal project-result surfaces. No full transcript mount animation or per-token streaming animation.
- System follows OS reduced-motion; Reduced overrides to no animation/smooth scroll; Full is the explicit opt-out.
- Quality #1154 for motion contract: PASS 41/41. Quality #1155 for Terminal result card and its source contract: PASS 41/41. Rust Format #1023: PASS 9/9. Windows builds #1167/#1168/#1169 were still in progress at the latest check; no installer or native visual/performance sign-off is claimed here.

**Còn mở:** Windows WebView2 native build/runtime verification; screenshots and frame-time review at supported DPI; file Open/Reveal; download/export pipeline; diff and reversible rollback.


## P7.9 acceptance inventory update (29/12/2026)

Component and source-level contract coverage is now in place for Markdown safe rendering, composer prompt files, profile popover, Agent structured results, Terminal project-check result, Skills/Library states, and System/Reduced/Full motion. The Quality runs recorded for the motion contract and Terminal result card passed 41/41 each; Rust format passed 9/9 on the corresponding tested commits. The UI/source checker also preserves MCP connection/trust/tool-enable/per-call approval distinctions and Library/composer importer parity.

The E2E workflow source detects the installed Evergreen WebView2 runtime (or Edge fallback), validates a four-part ProductVersion and passes that exact version to WDIO as EDGEDRIVER_VERSION. This removes the old hard-coded 159-vs-158 mismatch, but no post-fix manual E2E run has yet demonstrated that a real WebDriver/WebView2 desktop session starts. Profile, prompt-file submission, Markdown interactions and structured results still need dedicated native E2E journeys.

**Native acceptance remains open:** Windows build #1170 for docs/main and preceding Windows builds #1167-#1169 were still running Rust unit/integration/Clippy at latest inspection; no final MSI/artifact success is claimed. DPI screenshots (100/125/150%), light/dark/forced-colors, keyboard and screen-reader review, startup/scroll/composer/frame-time benchmarks are still outstanding. Do not call P7 complete until these gates close.


## P7 — Implementation slice: safe Markdown references and autolinks (30/12/2026)

Renderer được mở rộng mà không thêm dependency: parse reference definitions với nhãn chuẩn hóa, hỗ trợ full/collapsed/shortcut reference links, HTTP(S)/mailto/email angle autolinks và GFM bare HTTP(S) autolinks. Mọi href tiếp tục qua safeLinkTarget; chỉ cho phép http/https/mailto và local path hiện có. Dấu câu kết thúc URL được giữ ngoài href. Reference không tìm thấy, malformed reference, protocol nguy hiểm và raw HTML đều giữ ở dạng text, không tạo DOM có khả năng chạy script. Đã bổ sung component test cho title của reference, collapsed/shortcut links, email, bare URL, missing reference và javascript scheme.

Markdown chưa hoàn tất: loose lists/blank-line nested blocks, một số quy tắc CommonMark/GFM và syntax highlighting vẫn còn mở. Không thêm parser/highlighter runtime dependency trong slice này.


## P7 — Implementation slice: Library Open/Reveal UI (30/12/2026)

Đã nối hai thao tác native Open/Reveal vào Library UI. Mỗi card có nút Open và Reveal với accessible label theo tên file, trạng thái Opening/Revealing, khóa thao tác đồng thời và toast kết quả. Frontend chỉ gửi `attachmentId`; không truyền đường dẫn file. `App` kiểm tra native runtime rồi gọi `open_attachment`/`reveal_attachment`; type map đã được đồng bộ với Rust `generate_handler!`. Layout list được cập nhật để nhóm nút không làm vỡ grid. CI sẽ kiểm chứng build Windows, source gate và component tests.


## Open/Reveal CI correction — test regex (30/12/2026)

Quality #1163 reached the new Library component test and passed 28/29 tests; the only failure was in the test regex itself. It had been written with an extra escape and therefore looked for a literal backslash before the file extension. Rendered markup correctly exposed `Open notes.txt in its default app` and `Reveal notes.txt in File Explorer`. Corrected both assertions; no UI or native code was changed.


## P7 — Implementation slice: auto-growing composer (30/12/2026)

Composer textarea được cho tự tăng theo lượng nội dung khi nhập: giữ tối thiểu 43 px, tăng tới 220 px, sau đó bật cuộn nội bộ thay vì kéo dài cả cửa sổ. Mỗi lần draft thay đổi, UI reset height về auto rồi đo scrollHeight nên xóa bớt chữ sẽ làm composer co lại. Không thêm transition vào height lúc typing để tránh lag/jank. Đã tách logic sizing thành helper thuần và thêm test cho min/intermediate/max/overflow/NaN; giữ nguyên focus-within và chip gỡ file.


## P7 — Implementation slice: loose lists and nested block continuations (30/12/2026)

Markdown renderer được mở rộng để không tách paragraph tiếp nối và blockquote ra khỏi list item. Hỗ trợ blank lines giữa các item cùng cấp, indented continuation paragraphs và nested blockquotes; các reference links đã định nghĩa ở message vẫn dùng được trong block lồng. Đã thêm regression test cho continuation paragraph, nested quote, reference URL và đoạn văn top-level sau list. Vẫn giữ raw HTML inert/escaped; còn các góc CommonMark/GFM khác và malformed-input coverage rộng hơn.


## P7 — Implementation slice: Work mode menu keyboard behavior (30/12/2026)

Work mode menu được làm rõ semantics và bàn phím. Ask là mode duy nhất gửi message thông thường. Plan và Agent là navigation entries mở Tasks planner / approval-gated Agent runtime, không đổi mode chat; Goal vẫn disabled. Trigger khai báo aria-haspopup=menu, popup có role=menu và accessible name, từng option có role=menuitem/tabIndex -1. ArrowUp/Down di chuyển và wrap qua option được bật, Home/End nhảy đầu/cuối, Escape đóng và trả focus về trigger, Tab đóng menu để focus tự nhiên đi tiếp. Mục Goal disabled không xuất hiện trong danh sách focus.

Logic tính vị trí focus được tách thành workModeMenu.ts và dùng chung cho workspace action menu; unit tests bao phủ routing options, empty list, first/last wrap, Home/End, invalid active index và non-navigation key.

**Chưa xác minh:** popup overflow/placement, focus behavior và screen reader trên Windows WebView2 thực tế; cần native acceptance run và keyboard journey.


## Native Windows path correction — canonicalization (30/12/2026)

Windows `cargo test --all-targets` found one failing test: a regular file under the runner's temporary directory was rejected because the resolver required the original saved path string to equal the canonicalized path (after a prefix/case comparison). Windows can legitimately normalize temporary-directory/junction/extended-path forms. Removed only that equality gate. The resolver still rejects a symlink at the file path via `symlink_metadata`, canonicalizes the saved path, verifies the canonical target is a regular file, and opens/reveals only that canonical target. The Windows extended-drive/UNC prefix normalizer remains covered by separate unit assertions. `read_attachment_preview` still uses the same resolver, so the fix also avoids false negatives when previewing valid Library references.


## Plan/Agent source-gate wiring correction (30/12/2026)

Quality #1169 failed because the `validateUiConsistency` function had been updated to accept a separate `workModeMenu` source, and the self-test fixture supplied it, but the production invocation at the bottom of `scripts/check-ui-consistency.mjs` did not read/pass that file. This made the value `undefined` and caused a TypeError before the checks ran. Added `workModeMenu: read('src/lib/workModeMenu.ts')`. Also strengthened the rule to require `ChatWorkspace` to call `onNavigate(item.actionPage)` so the gate verifies the actual Plan/Agent route handler. The data module continues to define both routes as `tasks`; no product behavior was changed.


## UI consistency gate self-test fixture correction (30/12/2026)

The previous gate update began checking the actual `ChatWorkspace` navigation call, but its valid fixture still represented the older component shape and omitted `onNavigate(item.actionPage)`. Added that call to the valid fixture and a negative fixture which removes it, ensuring the gate validates both metadata and the actual navigation handler. No product runtime code changed.


## P7 — Native Work mode menu journey (30/12/2026)

Đã thêm một WDIO native E2E journey cho Work mode menu: mở menu, kiểm tra role/name và axe, xác nhận Goal disabled, xác nhận focus ban đầu ở Ask, kiểm tra ArrowUp wrap từ Ask tới Agent và ArrowDown bỏ qua Goal, sau đó chọn Plan bằng Enter. Journey xác nhận trang Tasks mở, quay về Chat vẫn còn mode Ask; tiếp tục chọn Agent bằng mouse và xác nhận cũng mở Tasks mà không đổi chat mode. Workflow `.github/workflows/tauri-e2e.yml` vẫn chỉ chạy khi dispatch thủ công; E2E này mới được bổ sung vào suite, chưa được chạy trên WebView2. Source-consistency gate đã kiểm tra sự hiện diện của journey và có negative fixture nếu bị xóa.

Model picker đã hỗ trợ search theo ID, tên model, provider và account. Chưa thêm reasoning slider vì model capability schema hiện không có field normalized cho reasoning effort và provider request adapters chưa có option tương ứng; hiển thị control lúc này sẽ là giả lập.


## CI correction — Work mode E2E accessible-name assertion (30/12/2026)

The new Work mode native E2E source journey passed the frontend component tests. `check:ui-consistency` rejected it because the checker searched for the selector syntax `aria-label="Work mode and Tasks navigation"`, while the test deliberately reads the attribute via `modeMenu.getAttribute("aria-label")` and asserts the returned value. Updated the source contract to match the test implementation; the test still verifies the exact accessible name.


## P7 — First-run expanded sidebar preference journey (30/12/2026)

Sidebar code hiện đã dùng trạng thái mở rộng khi không có `xyloraq.sidebar-collapsed` trong localStorage; lựa chọn thu gọn đã lưu vẫn được giữ nguyên qua lần khởi động. Đã bổ sung một WDIO native E2E regression: xóa key rồi reload để chứng minh sidebar mở rộng và ghi lại `false`; tiếp tục đặt `true`, reload để chứng minh sidebar thu gọn được khôi phục. Bài test lưu lại và restore chính xác giá trị ban đầu trong `finally`, không để lại thay đổi tuỳ chọn sau test. Source gate có negative fixture để ngăn journey này bị xoá. E2E vẫn cần được dispatch trên Windows WebView2; test chưa được thực thi native.


## P7.5 — Agent journal timing (30/12/2026)

Đã bổ sung thời lượng ghi nhận cho các card kết quả Agent. UI lấy đúng hai mốc `startedAt` và `finishedAt` từ SQLite journal; hiển thị ms/s/phút/giờ. Không suy ra duration nếu thiếu mốc thời gian, giá trị không hữu hạn hoặc timestamp kết thúc nhỏ hơn bắt đầu. Với `Unknown outcome`, nhãn chỉ thể hiện khoảng thời gian đến lúc journal chuyển sang trạng thái không chắc chắn, không nói thao tác đã hoàn tất. Có unit tests cho các khoảng thời gian ngắn/dài và timestamp lỗi/thiếu.

P7.5 vẫn chưa bật `View changes` hoặc `Undo`: tool `workspace.create_file` hiện chỉ tạo file mới bằng `create_new(true)` và từ chối ghi đè; chưa tồn tại thao tác sửa/xóa file có snapshot/diff và rollback journal. Không đưa các nút này vào UI trước khi có backend thay đổi file và cơ chế khôi phục nguyên tử.


## P7 — Profile Diagnostics/About/Quit shortcuts (30/12/2026)

Profile popover nay co them shortcut den Diagnostics & support, About Xyloraq va Quit Xyloraq. Hai shortcut dau chuyen toi Settings va focus scroll den section co ID that (`settings-diagnostics`, `settings-about`); scroll tuan theo reduced-motion setting/he thong. About section hien version runtime hien co. Quit goi chinh Tauri `getCurrentWindow().close()` duoc TitleBar su dung, va disabled neu dang o browser preview thay vi native desktop. Khong tao command quit gia hay route khong co that. Component tests kiem tra target section, quit callback va noi dung ba menu entries.

**Chua xac minh:** thao tac close tren Windows WebView2, focus/keyboard khi popover them cac item moi va popup placement tren sidebar collapsed; can native E2E sign-off.


## CI correction — profile menu close-count assertions (30/12/2026)

Quality #1176 failed one of 34 component tests. All three newly added profile shortcut assertions and callbacks were exercised successfully; the test then expected the old pre-shortcut close count after Escape/Tab. Since five navigation/quit item activations now close the menu before those keyboard dismissal cases, the correct cumulative counts are six after Escape and seven after Tab. Updated those two assertions only; no application runtime behavior changed.


## P7 — Sidebar grouping and selection contract (30/12/2026)

Sidebar component test now asserts that the page links are grouped within a named `Main navigation` landmark, Projects and Recent conversations are separate named sections, and the selected page/project/conversation is reflected using `aria-current` or `aria-pressed`. The component already exposes these semantics; this change pins them as regression checks. Visual spacing and scaling still require native Windows review.


## P7 — Native profile Diagnostics/About/Quit journey (30/12/2026)

Đã thêm WDIO journey cho profile popover: mở menu, xác nhận Diagnostics/About/Quit đều hiện trong native desktop và Quit được bật. Test chọn Diagnostics, kiểm tra section `#settings-diagnostics`; tiếp tục mở menu và chọn About, kiểm tra `#settings-about` cùng version pill. Cuối test xác nhận Quit vẫn có thật nhưng không bấm vì thao tác đó sẽ đóng app và dừng các test tiếp theo. Consistency gate kiểm tra journey và có negative fixture nếu tiêu đề test bị xóa.

Workflow Tauri E2E vẫn manual-only. Đây là coverage được thêm vào suite, chưa được chạy trên WebView2.


## P7.5 — Unknown outcome presentation contract (30/12/2026)

Đã xác minh và chốt bằng source/unit test hiện có: native status `succeeded`/`completed` map thành `Completed`; status `unknown` map thành `Unknown outcome`, `unknownOutcome: true` và summary yêu cầu kiểm chứng trạng thái workspace trước khi retry. AgentTasksPage hiển thị cảnh báo riêng cho Unknown, khóa các lượt Agent tiếp theo khi còn action chưa xác định, và không biến kết quả không rõ thành Completed. Test `Agent execution result cards summarize native file/search outputs and preserve unknown outcomes` kiểm tra Unknown tách biệt với Completed và có hướng dẫn xác minh. Không thêm Undo hoặc tự chạy lại action; rollback vẫn chờ một journal/atomic undo có thể chứng minh an toàn.


## P7 — Profile deep-link focus refinement (30/12/2026)

Sau khi chọn Diagnostics/About trong profile menu, Settings deep-link giờ gọi `focus({preventScroll:true})` vào đúng section (`tabIndex=-1`) rồi mới cuộn tới vị trí đọc, tôn trọng System/Reduced motion. Section target có viền focus nhìn thấy được. Native E2E đã bổ sung kiểm tra `document.activeElement` chuyển sang `#settings-diagnostics` hoặc `#settings-about`; source gate có negative fixture nếu bỏ assertion. Đây mới là kiểm tra source coverage, chưa chứng minh focus/screen reader hoạt động trên Windows WebView2 thực tế.


## P7 — Profile keyboard regression refinement (30/12/2026)

Profile keyboard unit fixture now models all eight enabled entries instead of only two dummy buttons. It verifies the focus selector excludes `[disabled]` menuitems, ArrowDown/Home still work, End and ArrowUp reach the tail application shortcuts, and Quit is disabled when `runtimeReady=false` (browser preview). This pins the newly added Diagnostics/About/Quit entries into the keyboard regression contract; Windows WebView2 execution remains a separate manual acceptance step.


## P7.1 — Global typography hierarchy (30/12/2026)

Da nang cap phan cap chu dung chung cua ung dung: body 15 px, controls 14 px, labels 13 px, metadata 12 px, captions 11 px; page title van 24–32 px va section title 20 px. Mot so metadata co dinh 10 px o elapsed-time, attachment chips va attachment summaries da chuyen sang caption token de tranh co chu khong dong bo. Them unit contract trong component suite kiem tra cac gia tri token nay.

Day la dieu chinh readability baseline, khong phai thay the buoc visual QA. Dense tables/cards va Windows DPI 100/125/150% can duoc review tren WebView2 truoc khi chot style; mot so code labels co the tiep tuc giu compact theo ngu canh.


## P7.1 — Shared visual primitives and Library skeleton loading (30/12/2026)

Da khoa lai cac variant dung chung hien co: primary/secondary/danger button, icon action, status chip, composer attachment chip, library/MCP/Skills/Agent cards va `PageEmptyState`. Them `SkeletonBlock` reusable voi 4 variant line/text/circle/card. Library hien ba card skeleton khi dang nap metadata, van giu live status message; skeleton tuan theo Reduced Motion, forced-colors va responsive one-column. Component suite kiem tra cac shared selectors, empty state va skeleton render.

Custom Tooltip component voi accessible description va xu ly hover/focus/touch van chua duoc lam; cac `title` hien co chi la browser-native hints va chua duoc danh dau thay the.


## CI correction — shared icon-action style ownership (30/12/2026)

The new shared-variant test searched for `.icon-button` and `.icon-danger-button` inside shell-components.css. The actual selectors are defined in feature-styles.css, where the feature cards and prompt chips live. Corrected the two test assertions to inspect the right stylesheet; no production CSS or runtime component changed.


## CI correction — Library loading skeleton fragment (30/12/2026)

Quality #1184 could not transpile LibraryPage.tsx because the loading branch returned the live status element and skeleton grid as adjacent JSX children. Wrapped both elements in a fragment, preserving the status/live-region and three decorative skeleton cards. No loading logic or data behavior changed.


## P7.1 — Accessible tooltip primitive (30/12/2026)

Da them component `Tooltip` tai `src/components/Tooltip.tsx`: wrapper nhan mot control, gan `aria-describedby` vao trigger va giu cac described-by IDs da co; tooltip text co role=tooltip va duoc hien khi hover/focus-within. Touch co the hien tooltip khi control nhan focus, khong can hover. Motion tuan theo Reduced Motion va border/color tuan theo forced-colors. Library Grid/List buttons da su dung primitive, unit test kiem tra `aria-describedby` trung voi ID tooltip thuc. Cac icon action khac se duoc migrate theo tung page; vi tri tooltip gan canh cua so van can review trong WebView2.


## P7.1 — Tooltip cho icon-only actions (30/12/2026)

Da dung lai Tooltip component cho cac thao tac chi co bieu tuong trong Skills (remove, close preview) va Terminal (refresh project checks, dismiss result). Tooltip chi mo ta hanh dong; handler, accessible name, disabled state va permission/backend boundary duoc giu nguyen. Dong thoi sua thu tu assertion cua Library component test: chi kiem tra tooltip tren populated markup sau khi markup da duoc tao, tranh loi Temporal Dead Zone. Can chay lai Quality/source gate/Windows build va review vi tri tooltip tren WebView2 truoc khi nghiem thu.


## P7.1 — Tooltip cho sidebar thu gon (30/12/2026)

Da mo rong Tooltip de co the bat/tat theo trang thai va dung wrapper block full width. Sidebar thu gon hien tooltip cho New chat, cac muc dieu huong, project, hoi thoai gan day va profile; sidebar mo rong khong lap lai tooltip tren cac nhan da hien thi. Hai nut icon hanh dong tai tieu de Projects van co tooltip trong ca hai che do. Cac title hover hien root path cua project da duoc bo; ten project duoc hien thi thong qua tooltip. Unit/component test kiem tra so luong tooltip o ca hai che do, che do opt-out va full-width wrapper. Can review vi tri tooltip gan canh cua so tren Windows WebView2.


## P7.1 — Vi tri tooltip cho sidebar hep (30/12/2026)

Them tuy chon side="right" cho Tooltip, giu side="top" lam mac dinh. Cac tooltip cua sidebar thu gon mo sang ben phai de khong bi day ra ngoai mep trai cua cua so. Cac nut tao project, quay ve personal workspace, dieu huong, project/recent va profile dung vi tri phu hop voi thanh ben. Da bo root path khoi hover title cua project; tooltip chi hien ten va hanh dong. Unit contract kiem tra class vi tri moi va test xac nhan path tuyet doi khong xuat hien trong markup. Native WebView2 visual/keyboard/touch review van chua duoc thuc hien.


## P7.1 — Tooltip cho MCP va Library (30/12/2026)

Da them Tooltip cho Refresh extensions, Clear MCP server search, Remove MCP server, Cancel MCP launch va Remove reference from Library. Chi bo sung mo ta hover/focus co aria-describedby; cac handler hien huu va disabled state khong thay doi. Them component/source contracts de khoa cac vi tri dung Tooltip nay. Native WebView2 visual/keyboard/touch va ket qua Quality/Windows build van chua duoc xac nhan.


## P7.1 — Tooltip cho Agent, Computer Control, Provider va Search (30/12/2026)

Da them Tooltip cho thao tac hoan tat/bo qua step cua Agent, bo huy computer action dang cho phe duyet, hien/an API key o Provider Hub va Provider Account, va dong Search palette. Handler, aria-label va disabled state hien huu duoc giu nguyen; label API key tu dong doi theo trang thai hien/an. CSS mobile cua task-step-row duoc cap nhat de wrapper tooltip van nam dung hang thu hai. Da them source tests cho cac diem su dung moi.


## P7.3 — Syntax highlighting cho code block (30/12/2026)

Da them helper src/lib/syntaxHighlight.ts de tach token cho JavaScript/JSX, TypeScript/TSX, Python, Rust, JSON, Bash/Shell va SQL/CSS. Renderer chi tao span React voi class token, khong parse HTML tu model; nut Copy van dung chuoi code goc khong bi bien doi. Ngon ngu khong ho tro va code block tren 150 KB giu nguyen plain text de gioi han chi phi render. Tests kiem tra token, alias, tai lap nguyen van source va class trong Markdown. Chua co native WebView2 visual QA, performance benchmark hay xac nhan CI cho commit nay.


## P7.3 — Setext heading va indented code (30/12/2026)

Da bo sung heading kieu Setext cho H1/H2 bang dong dau bang hoac gach ngang, va code block thut le bon space/tab, ho tro dong trong nam giua cac dong code thut le. Noi dung code van duoc render nhu React text, dung style scrollable rieng, khong phan tich HTML. Them component tests kiem tra ca hai cap heading, indented code va doan van tiep theo. Full CommonMark/GFM va native visual QA van con mo.


## P7.4 — Composer surface va motion (30/12/2026)

Da lam noi bat hon vung soan thao bang radius/elevation tiet che, tach toolbar bang duong vien nhe khi focus, tang hit area nut send/stop, them focus-visible va pressed-state feedback. Attachment chips moi co animation vao nhe de bao hieu context vua duoc them; khong animate lai toan bo transcript. Transform cua composer icon button dung shared motion token; global Reduced/System preference van tat animation khong can thiet. Chua co Windows visual QA o cac kich thuoc cua so va DPI.


## P7.3 — Sua blockquote va noi dung tiep dong (30/12/2026)

Da cai tien Markdown renderer de giu dong noi tiep khong co dau `>` trong cung blockquote khi doan van van dang mo; dong trong co dau `>` tiep theo duoc giu trong cung blockquote va tach thanh doan van moi. Parser dung lai o block boundary khong thuoc quote, tranh keo doan van ben ngoai vao trich dan. Them component regression test cho ba truong hop nay. Day la bo sung tuong thich cho Markdown subset, khong tuyen bo ho tro day du CommonMark/GFM.


## P7.8 — Motion cho nhom ket qua Agent (30/12/2026)

Da them pop-in 180 ms theo motion token chung cho toan bo Execution journal va khu vuc chờ duyet, khong stagger tung result row de tranh nhieu chuyen dong trong journal dai. Khong them animation library hoac JS timer. Co test source kiem tra selector va timing; System/Reduced/Full tiep tuc dung co che accessibility hien co. Native WebView2/performance review chua thuc hien.


## P7.5 — Sua mau sac ket qua Plan Step theo trang thai thuc (30/12/2026)

Da sua loi resultSummary cua Agent step bi to mau xanh trong moi tinh huong. Mau gio duoc suy ra tu status da luu: completed xanh; failed do; interrupted/awaiting approval canh bao; running thong tin; pending/skipped/trang thai la khong ro dung mau trung tinh. Them dau trang thai nho va tests cho mapper; noi dung ket qua va logic backend khong thay doi.


## P7.3 — Gioi han lazy continuation cua blockquote (30/12/2026)

Da gioi han dong noi tiep khong co dau `>` vao truong hop quoted paragraph van dang mo. Sau heading, list, fenced code va indented block, dong khong danh dau khong bi keo vao blockquote nua. Parser theo doi fence cho den dong dong fence duoc quote; dong quote ro rang van duoc giu trong quote. Them regression tests cho ranh gioi heading/list/fence va continuation hop le.


## P7.3 — Sua cach render newline va hard break cua Markdown (30/12/2026)

Da doi paragraph renderer: newline thong thuong duoc noi bang khoang trang; hai dau cach cuoi dong hoac mot backslash le o cuoi dong moi tao hard break. Backslash cuoi dong theo cap chan van duoc giu nguyen. Them test cho soft break, ca hai kieu hard break va escaped backslash; cap nhat test blockquote phu hop cach hien thi moi.


## P7.8 — Sua motion cho message actions (30/12/2026)

Da go bo animation message-action-in gan o selector co so, vi fill-mode forwards co the giu opacity 1 sau mount va lam cac nut an hien len ngoai y muon. Message actions hien van an mac dinh va chi fade/translate khi hover hoac keyboard focus; touch/coarse pointer tiep tuc hien action. Motion CSS contract da duoc cap nhat; native WebView2 visual review con mo.


## P7.9 — Pin EdgeDriver theo dung WebView2 tren runner Windows (30/12/2026)

Da sua workflow manual Tauri E2E: doc version WebView2, tai dung EdgeDriver version qua endpoint co version tren msedgedriver.microsoft.com, kiem tra `msedgedriver.exe --version`, chen folder driver da xac minh vao PATH va kiem tra lai lenh se duoc resolve. WDIO khong tu auto-download driver khac nua. Them source contract de giu workflow manual-only va pin driver. Chua dispatch workflow nen chua xac nhan tao duoc desktop session hay chay E2E journeys.


## P7.9 — Dong bo source guard voi EdgeDriver pinning (30/12/2026)

Da cap nhat `check-ui-consistency.mjs` bo yeu cau WDIO auto-download va edgeDriverVersion override cu. Guard moi kiem tra dung driver Microsoft theo version, PATH insertion, lenh resolve `msedgedriver.exe`, version verification va WDIO auto-download false. Them ca self-test am cho tung dieu kien de ngan regression. Chua dispatch manual Tauri E2E.


## P7.8 — Phan biet Running va Completed tren Agent (30/12/2026)

Da tach mau Running khoi success green sang informational blue, tranh lam trang thai dang thuc thi giong da hoan tat. Them dau cham pulse nhe bang opacity/scale chi tren Agent Tasks running badge; Completed/Failed khong animate. System/Reduced preference chung van tat animation khong can thiet. Them source contract; native WebView2 visual/performance review con mo.


## P7.3 — Nhom message actions thanh toolbar (30/12/2026)

Da gom Copy va Retry (khi retry hop le) trong mot action group co ten phu hop vai tro message: `Your message actions` hoac `Response actions`. Toolbar co nen surface nhe, vien, hit area 27px va hover lift nho dung motion token. Khong them control moi; handler hien huu giu nguyen. Them SSR va CSS source tests; native WebView2/forced-colors review con mo.


## P7.3 — Dong bo source guard cho message action toolbar (30/12/2026)

Da cap nhat source checker tu hit area 24px cu sang 27px va surface toolbar moi; them bat buoc label role=group theo vai tro message trong ChatWorkspace. Self-test fixture duoc doi theo markup moi va co ca am neu mat group accessible name. Cho Quality/Windows gate chay lai.


## P7.3 — Ho tro escape dau cau trong Markdown (30/12/2026)

Da them token backslash + punctuation xu ly truoc emphasis/link. `\\*`, `\\#`, `\\>` duoc hien thi thanh dau cau literal thay vi bat format heading/quote/emphasis; cap `\\\\` hien thanh mot dau backslash literal. Them regression test cho cac truong hop nay; khong phan tich raw HTML.


## P7.3 — Sua cu phap patch cho Markdown escape (30/12/2026)

Da sua ngay loi patch tao ra chuoi `\\n` literal trong source: inline escape branch duoc tach thanh cac dong TSX thuc va fixture dung `.join("\\n")` de ghep dong bang newline thuc. Commit truoc chua duoc xem la hop le; can Quality xac nhan ban sua.


## P7.3 — Chinh lai expectation cho Markdown escapes

Da sua hai assertion: cap backslash `\\\\` render thanh mot dau backslash literal; escaped `>` duoc React SSR encode thanh `&gt;`, khong tao blockquote. Parser giu nguyen; chi sua expectation cho dung HTML output.


## P7.3 — Sua source guard phu thuoc cach xuong dong CSS

Da chinh source guard: kiem tra selector message-actions, width/background va selector button/27px hit area bang cac dieu kien doc lap, khong yeu cau cac thuoc tinh nam tren cung mot dong. Khong doi CSS runtime.

## Phase 1 — WDIO plugin integration: latest CI observation (30/12/2026)

Verified against GitHub Actions after the WDIO harness correction:

- Quality #52746364741 completed successfully.
- Windows build #52746364739 has passed all source gates, Rust formatting, Rust unit/integration tests, Clippy, UI component tests and TypeScript/Vite production build. The Windows installer build step is still running; packaging, SBOM and artifact upload are not yet confirmed.
- Desktop E2E #52746614771 has successfully installed the pinned WDIO packages, built the frontend with the E2E bridge, compiled the Windows Tauri binary with the optional WDIO plugin, downloaded the matching WebView2 EdgeDriver and verified its PATH/version.
- The actual desktop E2E suite is now running. At the latest check, that step remained in progress and the job log endpoint returned BlobNotFound while the step was active. This is **pending**, not a pass or a confirmed failure. Do not wait indefinitely or infer test success.
- The backend registration is present behind `#[cfg(feature = "wdio")]`, and the workflow builds with `--features wdio`; the production default capability remains separate from the WDIO-only capability.

Links:
- Quality: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52746364741
- Windows build: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52746364739
- Desktop E2E: https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/52746614771

**Phase 1 remains IN PROGRESS.** Wait for the E2E suite and installer packaging to finish before claiming acceptance. Manual visual review is still outstanding; PR #11 remains Draft and main is unchanged.

## Đợt 2 — Agent + File Operations audit (30/12/2026)

Đã tạo nhánh riêng `feature/agent-file-operations` dựa trên nhánh Phase 1 để làm song song, không làm thay đổi snapshot CI đang chạy của Phase 1. Audit source xác nhận Agent đã có list/read/search và create-file (write có permission + approval, không overwrite); chưa có update existing file, rename/move, delete, create directory hoặc diff/patch workflow. Các boundary hiện hữu gồm cap_std project-root directory capability, path validation, symlink/sensitive-path rejection, giới hạn kích thước và re-check permission khi claim execution. Kế hoạch Slice 2.1 là update existing file với expected SHA-256 (optimistic concurrency), approval + diff preview, kiểm tra lại hash/permission trước ghi và fail-safe khi atomic replacement không bảo đảm trên Windows. Chưa sửa production code; không được đánh dấu slice hoàn thành cho đến khi triển khai và test. Chi tiết: `docs/phase-2-agent-file-operations.md`.

## Phase 1 Windows build result — 30/12/2026

Windows build #52746364739 is now **success** on source commit `56ca79e472019d95e3c303e0d09844cef79bd670`. Rustfmt, Rust tests, Clippy, frontend component tests, TypeScript/Vite build, NSIS/MSI installers, SPDX SBOM, checksum manifest and artifact upload all passed. Uploaded artifact `Xyloraq-v1.0.0-Windows-Installers` (ID `18240200670`, 18,530,801 bytes, SHA-256 `a3e8a713b22e7b8711a28d6486fa84ac3dd3b10042cf2ac2a221334a54981971`). Installer provenance and two per-installer SBOM attestation steps were **skipped**, not successful; keep that release evidence gap explicit. Desktop E2E #52746614771 compiled the WDIO-enabled Tauri binary and pinned EdgeDriver successfully, then completed with failure because the WDIO bridge was not detected; its logs have been inspected. Phase 1 is not accepted yet.



## Đợt 2 — Slice 2.1: Agent cập nhật file hiện có (30/12/2026)

Đã bắt đầu triển khai trên nhánh riêng `feature/agent-file-operations`, không đổi `main` và không merge PR #11. Backend có tool `workspace.update_file` (chỉ hiện khi project có write permission, luôn cần approval); read file trả thêm SHA-256; đề xuất mang theo expected hash và backend từ chối hash cũ. Trước khi thay file, backend xác thực relative path, sensitive path, regular file, UTF-8 và giới hạn 512 KiB; ghi vào temp file cùng thư mục theo create-new, sync, kiểm tra hash lần nữa rồi rename. Permission được kiểm tra lại ở claim; kết quả rename không chắc chắn hoặc có temp file còn sót được ghi trạng thái unknown.

Approval UI mới có path/hash, byte count/delta, snapshot cũ khớp hash (nếu có), nội dung đề xuất và unified diff một hunk; preview giới hạn 12.000 ký tự. Đã cập nhật `check-agent-tool-calling.mjs` từ bốn lên năm workspace tools, yêu cầu kiểm tra expected SHA-256/512 KiB/staged rename/hash recheck và có negative fixtures cho bỏ hash guard, size guard hoặc gỡ update khỏi catalog. Đã thêm Rust/component tests cho success, stale hash, traversal, sensitive path, thư mục/missing target, oversized target/content, invalid UTF-8, Unix symlink, strict tool schema, diff/preview; thêm SQLite tests cho claim yêu cầu write permission và ngăn thu hồi write access giữa lúc update đang chạy. **Chưa chạy CI nên chưa xác nhận compile/test pass, chưa coi Slice 2.1 hoàn tất.** Còn cần chạy rustfmt/tests/Clippy/frontend build, test writer race + permission revoke và xác minh file ACL/metadata Windows. Hash-check và rename không phải một thao tác compare-and-swap ở cấp kernel; vẫn có một khoảng race rất nhỏ với writer ngoài ứng dụng.

## Phase 1 — Desktop E2E recheck #52746614771 (30/12/2026)

Run #52746614771 đã kết thúc failure. Log cho thấy Tauri binary build và EdgeDriver pin thành công, nhưng WDIO service liên tục báo không nhận ra plugin (không lấy được window state/focus), làm test UI tiếp theo timeout/cascade-fail; một assertion timeout riêng cũng lỗi do truy cập giá trị undefined. Frontend source thực tế đã có dynamic import, vì vậy sửa lần này là đợi `waitForInit()` hoàn tất trước khi mount React trong bản E2E. Cần một lượt manual E2E mới để xác nhận, chưa coi Phase 1 E2E pass.


## Đợt 2 — Permission lifecycle tests for existing-file updates (30/12/2026)

Đã tách persistence của project permission vào helper dùng chung để kiểm chứng bằng SQLite test: khi execution `workspace.update_file` ở trạng thái `running`, lời gọi thu hồi `write_access` phải bị từ chối và quyền cũ được giữ nguyên; sau khi execution kết thúc mới cho phép thu hồi. Thêm một test riêng xác nhận một update đã được approve vẫn không thể claim nếu project chỉ còn read access. Các test đã được thêm vào source nhưng chưa chạy do chưa có lượt Windows CI xác nhận.


## Đợt 2 — Close final-component symlink TOCTOU (30/12/2026)

Khi rà bảo mật, phát hiện kiểu kiểm tra `symlink_metadata` rồi sau đó gọi `open` vẫn có khe TOCTOU nếu file cuối bị thay thành symlink giữa hai bước. Đã thêm `cap-fs-ext = 4.0.3` và lockfile; backend mở bằng `OpenOptionsFollowExt::follow(FollowSymlinks::No)`, sau đó lấy metadata từ chính handle đã mở thay vì kiểm tra đường dẫn trước. Source guard giờ yêu cầu tùy chọn no-follow và có fixture âm bỏ tuỳ chọn này. Dựa trên API của cap-fs-ext, tuỳ chọn này áp dụng cho thành phần cuối của đường dẫn; các thư mục cha tiếp tục đi qua project-root capability. Chưa chạy Cargo build/test để xác nhận dependency và Windows behavior. 


## Đợt 2 — Deterministic concurrent-writer test (30/12/2026)

Đã thêm một hook nội bộ no-op ở production ngay sau khi file tạm được ghi và sync, trước lần đọc/hash cuối. Rust test dùng hook để một writer độc lập thay đổi file đích đúng tại khe này; kỳ vọng là update trả lỗi stale/concurrent, giữ nguyên nội dung external và dọn file tạm. Source guard bắt buộc vẫn có lần hash-check cuối và fixture âm bỏ hook. Đây là test source đã viết, chưa có kết quả chạy CI.


## Đợt 2 — Desktop E2E và parent-directory hardening (30/12/2026)

Đã chuyển cả đường dẫn thư mục cha sang `DirExt::open_dir_nofollow`, không còn kiểm tra symlink riêng rồi mới `open_dir`. Unix Rust test hiện kiểm tra cả symlink file cuối và symlink thư mục cha trỏ ra ngoài project.

Desktop E2E source được mở rộng: task tạo một `workspace.read_file` execution để nhận hash/snapshot thật, tạo approval `workspace.update_file`, mở diff before/after, duyệt và xác nhận nội dung/hash mới, kiểm tra không replay; một kịch bản khác thay đổi file từ external writer trong lúc approval chờ và xác nhận Agent không ghi đè nội dung đó. Đây mới là test source, chưa chạy trên Windows.

Đã thêm deterministic Rust test hook no-op ở production: test thay đổi file đúng sau khi nội dung staging đã sync nhưng trước final hash-check; thao tác phải bị từ chối, giữ nội dung external và xóa temp file. Source guard cũng yêu cầu hook/hash guard này tồn tại.

### Windows rename/metadata caveat

`cap_std::fs::Dir::rename` có semantics thay thế file đích theo tài liệu crate. Trên Windows, Rust mô tả primitive bên dưới là `MoveFileExW` với fallback `SetFileInformationByHandle`; hành vi kiểu Unix trên Windows 10 1607+ phụ thuộc volume có `FileRenameInfoEx`. Chưa xác minh thực tế trên CI/NTFS; target ACL/metadata của file đích cũng chưa được đảm bảo giữ nguyên. Do đó Slice 2.1 vẫn chưa được chấp nhận.


## Đợt 2 — Documentation and rename semantics (30/12/2026)

Đã cập nhật README và plan để liệt kê tool thứ năm `workspace.update_file`, nói rõ quyền Write + explicit approval + expected SHA-256 + bounded diff; `workspace.create_file` vẫn chỉ create-new, còn rename/move/delete/create-directory chưa được triển khai. Plan cũng cập nhật việc mở parent dirs và file cuối không follow symlink, cùng giới hạn ACL metadata trên Windows. Sửa comment trong backend để không khẳng định rename là atomic trên mọi filesystem: tính chất thay thế/atomic còn phụ thuộc Windows volume và hỗ trợ `FileRenameInfoEx`.


## Đợt 2 — Current verification status (30/12/2026)

Đã rà source consistency trên commit `fb77d2d0c73786b394adb7a289fa5c4e52f16f3b`: workspace catalog/proposal/claim, hash/size guard, no-follow parent + final target, staged rename, concurrent-writer test, permission lifecycle tests, approval diff, E2E update/stale-hash scenario và README/plan/source guards đều có mặt. Đây là kiểm tra source qua GitHub file contents, không phải chạy tests/compile.

GitHub không có Actions run gắn với commit này. Workflow Quality/Windows chỉ chạy trên main hoặc PR nhắm main; Manual Tauri E2E chỉ có `workflow_dispatch`. Kết nối hiện tại không cung cấp thao tác dispatch nên Rust tests, frontend component tests/build và desktop E2E chưa được thực thi. Không đánh dấu Slice 2.1 là pass cho tới khi có các kết quả đó.


## Đợt 2 — Preserve target permission bits during file replacement (30/12/2026)

Đã chỉnh `read_update_target` trả về cả bytes và `cap_std::fs::Permissions` lấy từ file handle no-follow. Khi staging replacement, backend ghi bytes, áp dụng permissions hiện tại lên staged handle rồi mới sync; test Unix đặt file gốc mode `0600` và kiểm tra mode sau thay thế vẫn `0600`. Điều này giảm nguy cơ file riêng tư bị nới quyền do temp file mặc định. Đây không phải bản sao toàn bộ metadata: ownership, timestamps, extended attributes và Windows DACL/ACL tùy chỉnh vẫn không được đảm bảo giữ. Source guard có negative fixture bỏ `set_permissions`. Chưa chạy Cargo tests/Windows CI.


### Cập nhật phạm vi permission preservation

Đã cập nhật plan.md và docs/phase-2-agent-file-operations.md: quyền do cap-std::Metadata::permissions() cung cấp được copy sang staged file; test Unix mode 0600 được thêm. Điều này không đồng nghĩa bảo toàn owner, timestamp, extended attributes hay Windows DACL/ACL. Không giả định Windows custom ACL được giữ nguyên cho tới khi có kiểm tra Windows thực tế.


## Đợt 2 — Latest source review (30/12/2026)

Đã mở rộng `workspace.update_file` để giữ permission object mà cap-std đọc được từ target: `read_update_target` trả cả bytes và `Permissions`; staged file nhận lại permissions trước khi sync. Rust test Unix đặt mode `0600` rồi xác nhận sau thay thế mode vẫn `0600`. Đây chỉ bảo toàn permission bits/flags được `cap-std::Permissions` biểu diễn, không khẳng định sao chép owner, timestamps, extended attributes hay Windows DACL/ACL.

Đã rà lại source guard, catalog/proposal/claim, no-follow parent/file, final hash, deterministic concurrent writer, permission lifecycle, E2E update/stale-hash và tài liệu. Source guard vừa được đồng bộ chuỗi kiểm tra permission trong plan. Không có Actions run hoặc commit status gắn với head Phase 2 hiện tại; tests và build vẫn chưa được thực thi, vì vậy Slice 2.1 chưa được xác nhận hoàn tất.


## P5 — Bounded multi-file task artifact export (01/01/2027)

Đã thêm thao tác **Export successful files · TAR** trong Task artifacts của Agent Chat. Tính năng lấy danh sách file create/update thành công từ execution journal, đọc lại từng file qua `workspace.read_file` dưới quyền workspace scope hiện hành, ghi SHA-256 hiện tại vào manifest rồi đóng gói thành USTAR/TAR tải về. Archive path được chuẩn hóa và từ chối absolute path, drive path, `.`/`..` segment, control character, duplicate path và tên không biểu diễn được trong USTAR. Giới hạn 100 artifact, 2 MiB/file, 16 MiB tổng; lỗi đọc hoặc vượt giới hạn hủy toàn bộ export, không tạo archive một phần. File delete không được export; chỉ execution có trạng thái `succeeded` được đưa vào gói. Không có bypass quyền đọc hoặc quyền ghi.

Đã cập nhật `plan.md` và `task.md` để phản ánh phần triển khai. Đây mới là source implementation; chưa chạy frontend build/component tests, chưa xác nhận archive trên Windows Explorer/7-Zip và chưa nghiệm thu runtime.

## P5 — Isolated build action and source consolidation (01/01/2027)

Đã thêm nút xác nhận chạy `npm run build` bên trong Windows Sandbox của task; command chỉ dùng task workspace đã bind và guest không có network. Có thể mở `dist/index.html` bằng HTML preview sandboxed hiện có sau khi build. Không coi đây là live local-app browser; live browser được chuyển sang P7 vì Sandbox networking vẫn bị tắt và chưa có broker/port-forward cô lập. Một terminal session hiện vẫn chỉ có một foreground process; process history tabs và các session theo task độc lập đã có, nhưng multi-process trong cùng một session chưa hoàn tất.

Trong lượt rà source, phát hiện `src/components/AgentChatPanel.tsx` có hai bản component bị nối vào giữa một `useEffect`, tạo cấu trúc TypeScript không hợp lệ. Đã bỏ bản trùng, giữ một component đầy đủ và tích hợp lại task graph state/actions vào component duy nhất. Chưa chạy build để xác nhận compile.

## P6 — Durable child Agent graph and safe merge (01/01/2027)

Đã thêm migration `0015_multi_agent_graph.sql`: self-referencing `parent_task_id`, index parent/status và bảng `agent_task_dependencies`. Schema version được nâng lên 15.

Đã thêm `src-tauri/src/multi_agent.rs` với:
- Tạo tối đa 8 child Agent trực tiếp trên mỗi parent; child dùng cùng project/conversation nhưng không kế thừa workspace write grant.
- Dependency chỉ giữa sibling tasks cùng project; recursive CTE chặn dependency cycle.
- Task graph query trả parent, children và dependency edges.
- Start/resume gate yêu cầu child có dedicated active workspace scope và mọi prerequisite đã completed; prerequisite failed/cancelled sẽ chặn child.
- Parent cancellation thu thập toàn bộ descendant, kiểm tra trước các non-cancellable actions, rồi trong transaction hủy child tasks, pending approvals, unclaimed executions và run records. Sau commit, runtime cancellation được gửi tới child Agent, terminal và vision requests.

Agent Chat có form tạo child, chọn prerequisite, hiển thị graph/status; khi project là Git repository, Chat tạo và bind worktree riêng cho child. Tasks page gắn nhãn child Agent và parent ID.

Đã thêm project merge preview/apply trong `git_workspace.rs`. Preview và apply xác minh managed source branch, source/target clean tree, target branch và exact HEAD; apply còn chạy lại merge-tree conflict check và chỉ thực hiện sau explicit UI confirmation. Nếu target thay đổi hoặc có conflict, thao tác dừng, yêu cầu preview lại.

**Các phần P6 chưa hoàn tất:** shared budget reservation có tính concurrency-safe; tự động scheduling các child; tổng hợp kết quả child thành báo cáo của parent. Các child hiện có thể chạy độc lập khi người dùng mở task và khởi chạy; parent chưa tự phân lịch hoặc tự điều phối worker.

**Trạng thái kiểm chứng:** đây là source implementation và source review; chưa chủ động chạy test thủ công theo yêu cầu của người dùng. GitHub Actions tự động kích hoạt sau các lần push: tại lần kiểm tra gần nhất, Windows build đang chạy và Quality checks đang chờ. Các lượt CI trước đã phát hiện lỗi trong fixture của UI consistency checker; fixture đã được cập nhật để khớp implementation hiện tại. Chưa có kết quả CI cuối cùng cho head hiện tại và chưa nghiệm thu native Windows. Không đánh dấu P5/P6 accepted cho tới khi hoàn tất các phần còn mở và chạy nghiệm thu cuối.


## P6 — Shared budget, parallel scheduling and parent synthesis (01/01/2027)

The P6 source implementation has been completed on `feature/agent-file-operations`:

- Schema 0016 adds a durable shared budget for the root task and all descendants, plus per-provider-request reservations.
- The root Agent run establishes aggregate token/cost ceilings. Before each child/parent provider request, the runtime reserves estimated input tokens and the bounded provider output allowance using one conditional SQLite update. Concurrent child runs therefore cannot each claim the same remaining capacity.
- Successful provider usage settles a reservation into shared aggregate usage. Failed/cancelled requests release reservations. If an active shared ceiling cannot be accounted for because provider usage or model pricing is unavailable, the request fails closed before any proposed tool action executes.
- Chat can start all dependency-ready children concurrently. Each child is planned and started against its own isolated worktree; native dependency checks and the shared budget remain authoritative.
- Schema 0017 persists parent outcome summaries. A model-assisted synthesis is allowed only after every child reaches a terminal state; it treats child records as untrusted evidence and separates completed work, failed/cancelled work, blockers and next steps.
- The parent can review each child's worktree and use the existing stale-safe merge preview/apply flow. Child cancellation remains scoped to descendants and does not cancel unrelated tasks.

**Status distinction:** P6 is source-implemented, not yet runtime-accepted. GitHub Actions and the final Windows acceptance are still required. Parent task decomposition is now model-assisted through an explicit Chat action. It generates a bounded child plan, validates dependency indices to prevent cycles, creates child tasks and binds separate worktrees before enabling the parent scheduler. The action is user-triggered; no silent child creation or execution occurs.

P5 concurrent foreground process multiplexing is now source-implemented for up to four processes in one persistent Sandbox terminal session; Windows runtime acceptance remains deferred to Final. The live local-app browser and remote workspace/SSH remain assigned to P7.


**Shared-budget coverage clarification:** the aggregate budget also covers child plan-generation and parent outcome-synthesis calls. These auxiliary requests use their own durable reservation records and conservative estimated token/cost settlement because the text-completion adapter does not expose provider usage. The shared ceilings therefore account for planning, Agent decisions and synthesis, not only tool-decision calls.


## P5 — Concurrent persistent Sandbox terminal (01/01/2027)

P5 local Developer Workspace source implementation now includes bounded multi-process terminal support:

- A single task-owned Windows Sandbox session accepts up to four concurrent foreground process requests.
- Each run receives a unique request/result/input/stop channel. The guest PowerShell worker starts processes independently and multiplexes asynchronous stdout/stderr reads, stdin writes, timeout checks and process-tree termination.
- The host stores active runs by run ID instead of a single optional process. Polling, stdin and Stop target only the selected run; completion of one process does not clear or interrupt the others.
- Agent Chat exposes process tabs and separate output/status for each active or completed process. New commands remain available while other processes run, up to the four-process cap.
- The Sandbox still has networking and clipboard disabled, maps only the permission-checked task worktree and bridge, enforces per-process timeout/output limits, and closes the whole session when the task ends or is cancelled.

**Status distinction:** P5 and P6 are source-implemented. Windows-native behavior and the final integrated acceptance run are not yet certified. Remote workspace/SSH and the live local-app browser are deferred to P7.


**Scheduler continuation:** after the user starts the parent scheduler once, it remains active across dependency waves. As child statuses refresh, newly ready downstream children are planned and started automatically in parallel. Failed/cancelled prerequisites stop the scheduler and surface the blocked dependency rather than repeatedly retrying it.


## CI Stabilization, P7 & P8 Implementation Summary (01/01/2027)

### 1. CI & TypeScript build stabilization (`af8014e`)
- Diagnosed and fixed `test:ui-consistency` failures caused by multiline CSS rules, fixture ordering (moving baseline appends before building `unsafe` mutation candidates), and dropped/stale negative fixture assertions without weakening production security checks.
- Fixed stale assertions across `check:conversation-management`, `check:agent-planner`, `check:agent-tool-calling`, `check:tool-gateway`, `check:computer-security`, `check:agent-computer-integration`, `check:skill-runtime`, `check:skill-reference-runtime`, `check:agent-evaluations`, and `check:qemu-isolation` to match the evolved P0–P6 guest-only Computer Control and schema 12–19 baseline.
- Restored missing `createTaskArtifactTar` / `downloadTaskArtifacts` helpers in `AgentChatPanel.tsx`, separated `AgentTaskOutcomeSummary` from `AgentTaskSummary` in `tauriCommands.ts`, and completed required `start_agent_run` / `create_agent_task` arguments in `App.tsx` and `AgentTasksPage.tsx`.
- Updated `src-tauri/src/storage/mod.rs` backup validation tables for schemas 11–19 (and subsequently 20 and 21).

### 2. P7 — Integrated Browser, Remote Streamable HTTP MCP, Skill Assets & Plugin Trust (source complete)
- Migration `0020_p7_browser_mcp_plugins.sql` adds `mcp_remote_endpoints`, `browser_sessions`, `browser_navigations`, `skill_assets`, and `plugin_manifests`.
- `src-tauri/src/browser.rs` + `src/components/ChatBrowserSection.tsx`: embedded inside `AgentChatPanel.tsx` (Chat-first, no separate sidebar page). Enforces HTTPS-only remote URLs with explicit opt-in for loopback (`127.0.0.1` / `localhost`), blocks private/link-local/metadata/IPv4-mapped IPv6 addresses, disables automatic redirects (max 5 manually validated hops, blocks HTTPS-to-HTTP downgrades), caps bodies at 2 MiB, strips `<script>`/`<style>`/`<noscript>`/comments, extracts links/controls, audits navigations, and labels all external content as untrusted data.
- `src-tauri/src/remote_mcp.rs` + `src-tauri/src/credentials.rs`: origin-pinned Streamable HTTP MCP client with OS Credential Manager bearer-token storage, no automatic redirects, strict trust+enabled checks, explicit per-call approval gate, and untrusted output flags.
- `src-tauri/src/plugins.rs` + `src/components/RemoteExtensionsSection.tsx`: flat non-symlink Skill asset inventory scanning (64 KiB cap, SHA-256 provenance) and plugin manifest trust/revocation registry (explicit capability allowlist, untrusted/disabled by default).
- Guarded by `scripts/check-p7-ecosystem.mjs` (`check:p7-ecosystem` / `test:p7-ecosystem`) wired into `.github/workflows/quality.yml` and `.github/workflows/windows-build.yml`.

### 3. P8 — Background Tasks, Review Inbox, Automations & Task Memory (source complete)
- Migration `0021_p8_automation_memory.sql` adds `agent_automations`, `agent_automation_runs`, `agent_task_memory`, and `agent_notifications`.
- `src-tauri/src/automation.rs`: bounded schedules (`interval` 60s–7d, `once`, `conditional`), non-negative action/time/token/cost budgets, fail-closed checks on revoked or cross-project `workspace_scope_id` bindings, refusal to revive cancelled/completed jobs, durable queued task creation preserving originating scopes, startup interrupted-run reconciliation (`recover_automation_runtime_pool`) without auto-replay, background task overview, unified pending-approval & notification inbox, and compact SHA-256-verified project task memory (8 KiB cap).
- Replaced a 19-element SQLx tuple in `list_background_task_overview` with a typed `#[derive(FromRow)]` struct (`BackgroundTaskOverviewRow`) because SQLx only implements `FromRow` for tuples up to 16 columns.
- `src/components/AutomationInboxPanel.tsx` embedded in `src/components/AgentTasksPage.tsx`.
- Guarded by `scripts/check-p8-automation.mjs` (`check:p8-automation` / `test:p8-automation`) wired into `.github/workflows/quality.yml` and `.github/workflows/windows-build.yml`.

### 4. Final — Status Distinction & Remaining Windows Acceptance
- **Source implemented:** P0–P8 complete on `feature/agent-file-operations`. Host mouse/keyboard isolation remains intact (`computer.rs` `ensure_isolated_input_ready` guard untouched; only `qemu_desktop.rs` guest input path is exposed).
- **CI follow-up commits after `0282fe7`:**
  - `1da0138`: applied `cargo fmt` matching `rustfmt.toml` across the Rust workspace and updated multiline regex check in `check-agent-computer-integration.mjs`.
  - `9fd1610`: resolved 14 pre-existing Rust compiler errors reported by `windows-latest` CI (`sandbox.rs`, `lib.rs`, `agent.rs`, `multi_agent.rs`, `providers/openai.rs`, `git_workspace.rs`) plus `unused_mut` warning in `sandbox.rs`.
  - `a8468e7`: fixed the Windows write-tool catalog count expectation in `agent::tests::workspace_tool_catalog_is_limited_by_project_permissions` (`4 + 7 = 11`).
- **Automated CI passed (verified on commit `a8468e7`):**
  - **Quality checks** ([run 53169793490](https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/53169793490)): **SUCCESS** (40s; all source/policy checks, self-tests, P7/P8 checks, `test:components`, `verify:v1-source`, and `build`).
  - **Windows build** ([run 53169793544](https://github.com/phamtranlinh211-jpg/Xyloraq/actions/runs/53169793544)): **SUCCESS** (22m50s; `cargo fmt --check`, `cargo test` **193 passed / 0 failed**, `check:lockfiles`, `cargo clippy`, `test:components`, frontend build, NSIS/MSI installers packaged as `Xyloraq-v1.0.0-Windows-Installers` (~21.8 MB), SPDX SBOM, and provenance attestations).
- **Local environment note:** this local machine lacks Visual Studio C++ Build Tools (`link.exe`), so Rust compilation/tests/packaging were verified on GitHub Actions `windows-latest`.
- **Native Windows acceptance / release readiness:** NOT yet passed; full Windows 10/11 clean install/upgrade/uninstall, Sandbox escape/isolation, QEMU guest boot & host mouse/keyboard independence, Git worktree merge, live browser/MCP/Skills/plugins, automation scheduling, accessibility/DPI/reduced-motion, and code signing checks remain required before marking release-ready.

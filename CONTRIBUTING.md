# Contributing to Xyloraq

## Before changing code

1. Read `README.md` for the current source milestone and run instructions.
2. Read `plan.md` for architecture, subsystem boundaries and deferred work.
3. Read `task.md` for current status, acceptance criteria and known validation gaps.
4. Read `SECURITY.md` before changing credentials, file access, terminal, MCP, Skills or process execution.
5. Keep Rust responsible for native operations and security-sensitive decisions; React owns presentation and view state.
6. Add or update focused tests for behavioral changes. Do not mark a feature complete merely because its UI exists.

## Local checks

From the repository root in PowerShell, begin with the aggregate source gate, then run native checks:

```powershell
npm run verify:v1-source
npm run test:v1-source
```

The aggregate report may list environment/release blockers; use `npm run verify:v1-source -- --strict` only when validating a fully provisioned Windows release runner.

```powershell
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets --all-features -- -D warnings
```

For a native desktop run:

```powershell
npm run tauri:dev
```

For a Windows installer build:

```powershell
npm run tauri:build
```

## Pull requests

- Explain the behavior change and why it belongs in the affected subsystem.
- Include reproduction steps for bug fixes and test evidence.
- Document new permissions, data flows and security implications in `SECURITY.md`.
- Update `plan.md` for architecture/roadmap changes and `task.md` for task state/acceptance evidence.
- Keep documentation consolidated; do not create duplicate update, notes or architecture files when the existing root documents are sufficient.
- Do not submit API keys, MCP secrets, local databases, personal files or build artifacts.

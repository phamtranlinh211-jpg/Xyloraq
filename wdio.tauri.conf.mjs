import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = dirname(fileURLToPath(import.meta.url));
const binaryFromEnvironment = process.env.XYLORAQ_E2E_APP_BINARY;
const appBinaryPath = resolve(
  repositoryRoot,
  binaryFromEnvironment ?? "src-tauri/target/debug/xyloraq.exe",
);

if (!existsSync(appBinaryPath)) {
  throw new Error(
    [
      "The Xyloraq E2E application binary was not found:",
      appBinaryPath,
      "Build the Windows app with:",
      "  npm ci",
      "  npm run build",
      "  cargo build --locked --manifest-path src-tauri/Cargo.toml",
      "Or set XYLORAQ_E2E_APP_BINARY to an existing executable.",
    ].join("\n"),
  );
}

export const config = {
  runner: "local",
  specs: ["./tests/e2e/**/*.e2e.mjs"],
  maxInstances: 1,
  capabilities: [{ browserName: "tauri" }],
  services: [
    [
      "@wdio/tauri-service",
      {
        driverProvider: "external",
        appBinaryPath,
        autoInstallTauriDriver: true,
        // The manual workflow prepends and verifies the exact driver before WDIO starts.
        autoDownloadEdgeDriver: false,
        captureBackendLogs: false,
        captureFrontendLogs: false,
        logLevel: "warn",
        commandTimeout: 30_000,
        startTimeout: 60_000,
      },
    ],
  ],
  framework: "mocha",
  reporters: ["spec"],
  mochaOpts: {
    ui: "bdd",
    timeout: 60_000,
  },
  logLevel: "warn",
  waitforTimeout: 10_000,
  connectionRetryTimeout: 120_000,
  connectionRetryCount: 1,
};

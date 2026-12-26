import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const configPath = resolve(root, "src-tauri/tauri.conf.json");
const config = JSON.parse(readFileSync(configPath, "utf8"));
const security = config?.app?.security;

function parseCsp(value, label) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${label} must be a non-empty CSP string.`);
  }

  const directives = new Map();
  for (const rawDirective of value.split(";")) {
    const parts = rawDirective.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) continue;

    const [name, ...sources] = parts;
    if (directives.has(name)) {
      throw new Error(`${label} contains duplicate directive: ${name}.`);
    }
    directives.set(name, sources);
  }
  return directives;
}

function requireSources(directives, directive, expected, label) {
  const actual = directives.get(directive) ?? [];
  for (const source of expected) {
    if (!actual.includes(source)) {
      throw new Error(`${label} ${directive} must include ${source}.`);
    }
  }
}

function requireExactSources(directives, directive, expected, label) {
  const actual = directives.get(directive) ?? [];
  const actualSet = new Set(actual);
  const expectedSet = new Set(expected);
  if (actualSet.size !== expectedSet.size || [...expectedSet].some((source) => !actualSet.has(source))) {
    throw new Error(`${label} ${directive} must be exactly: ${expected.join(" ")}.`);
  }
}

function forbidSources(directives, directive, forbidden, label) {
  const actual = directives.get(directive) ?? [];
  for (const source of forbidden) {
    if (actual.includes(source)) {
      throw new Error(`${label} ${directive} must not include ${source}.`);
    }
  }
}

if (!security || security.dangerousDisableAssetCspModification === true) {
  throw new Error("Tauri security configuration is missing or disables CSP asset protection.");
}

const production = parseCsp(security.csp, "Production CSP");
const development = parseCsp(security.devCsp, "Development CSP");

requireSources(production, "default-src", ["'self'"], "Production CSP");
requireSources(production, "base-uri", ["'self'"], "Production CSP");
requireSources(production, "object-src", ["'none'"], "Production CSP");
requireSources(production, "frame-src", ["'none'"], "Production CSP");
requireExactSources(production, "connect-src", ["ipc:", "http://ipc.localhost"], "Production CSP");
requireExactSources(production, "script-src", ["'self'"], "Production CSP");
forbidSources(production, "script-src", ["'unsafe-inline'", "'unsafe-eval'", "data:", "blob:"], "Production CSP");

requireExactSources(development, "connect-src", [
  "ipc:",
  "http://ipc.localhost",
  "http://127.0.0.1:1420",
  "ws://127.0.0.1:1420",
], "Development CSP");
requireExactSources(development, "script-src", ["'self'"], "Development CSP");
forbidSources(development, "script-src", ["'unsafe-inline'", "'unsafe-eval'", "data:", "blob:"], "Development CSP");

for (const [name, sources] of production) {
  if (name === "connect-src") continue;
  const devSources = development.get(name) ?? [];
  if (sources.join(" ") !== devSources.join(" ")) {
    throw new Error(`Development CSP unexpectedly changes production ${name} policy.`);
  }
}

const mainWindow = config?.app?.windows?.find((window) => window.label === "main");
if (!mainWindow || mainWindow.url) {
  throw new Error("Expected the main window to load the bundled local frontend, not a remote URL.");
}

console.log("Security configuration check passed: production CSP excludes Vite loopback origins; devCsp retains only the required dev-server access.");

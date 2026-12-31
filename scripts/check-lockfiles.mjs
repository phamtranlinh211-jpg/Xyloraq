import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packagePath = resolve(root, "package.json");
const npmLockPath = resolve(root, "package-lock.json");
const cargoLockPath = resolve(root, "src-tauri/Cargo.lock");
const cargoManifestPath = resolve(root, "src-tauri/Cargo.toml");

function fail(message) {
  console.error(`Lockfile check failed: ${message}`);
  process.exit(1);
}

for (const [path, label] of [
  [npmLockPath, "package-lock.json"],
  [cargoLockPath, "src-tauri/Cargo.lock"],
]) {
  if (!existsSync(path)) fail(`${label} is missing. Generate and review both lockfiles before enabling frozen CI installs.`);
}

let pkg;
let lock;
try {
  pkg = JSON.parse(readFileSync(packagePath, "utf8"));
  lock = JSON.parse(readFileSync(npmLockPath, "utf8"));
} catch (error) {
  fail(`Unable to parse package manifest or npm lockfile: ${error.message}`);
}

if (pkg.packageManager !== "npm@10.9.2") {
  fail(`package.json must pin npm@10.9.2 through packageManager; found ${pkg.packageManager ?? "no packageManager"}.`);
}
if (lock.lockfileVersion !== 3) {
  fail(`package-lock.json must use lockfileVersion 3; found ${lock.lockfileVersion}.`);
}
if (lock.name !== pkg.name || lock.version !== pkg.version) {
  fail("package-lock.json root name/version does not match package.json.");
}

const rootPackage = lock.packages?.[""];
if (!rootPackage || rootPackage.name !== pkg.name || rootPackage.version !== pkg.version) {
  fail("package-lock.json packages[''] metadata does not match package.json.");
}

for (const field of ["dependencies", "devDependencies", "optionalDependencies"]) {
  const expected = pkg[field] ?? {};
  const actual = rootPackage[field] ?? {};
  const expectedKeys = Object.keys(expected).sort();
  const actualKeys = Object.keys(actual).sort();
  if (JSON.stringify(expectedKeys) !== JSON.stringify(actualKeys)) {
    fail(`package-lock.json root ${field} entries do not match package.json.`);
  }
  for (const name of expectedKeys) {
    if (actual[name] !== expected[name]) {
      fail(`package-lock.json ${field}.${name} specifier does not match package.json.`);
    }
  }
}

const packages = Object.entries(lock.packages ?? {}).filter(([name]) => name !== "");
if (packages.length === 0) fail("package-lock.json contains no resolved package entries.");
for (const [name, entry] of packages) {
  if (entry.link === true) continue;
  if (typeof entry.resolved !== "string" || !/^https:\/\//.test(entry.resolved)) {
    fail(`${name} has no HTTPS resolved artifact URL.`);
  }
  if (typeof entry.integrity !== "string" || !/^(sha512|sha384|sha256)-/.test(entry.integrity)) {
    fail(`${name} has no supported integrity hash.`);
  }
}

const cargo = spawnSync("cargo", [
  "metadata",
  "--locked",
  "--format-version", "1",
  "--manifest-path", cargoManifestPath,
], {
  cwd: root,
  encoding: "utf8",
  maxBuffer: 32 * 1024 * 1024,
});
if (cargo.error) fail(`Unable to execute cargo metadata: ${cargo.error.message}`);
if (cargo.status !== 0) {
  const detail = (cargo.stderr || cargo.stdout || "Cargo metadata failed.").trim();
  fail(`Cargo.lock is not valid in locked mode. ${detail}`);
}

let metadata;
try {
  metadata = JSON.parse(cargo.stdout);
} catch (error) {
  fail(`Cargo metadata returned invalid JSON: ${error.message}`);
}
const rootCrate = metadata.packages?.find((item) => item.name === "xyloraq" && item.version === pkg.version);
if (!rootCrate) fail(`Cargo metadata does not contain xyloraq ${pkg.version}.`);

const platformIndependentRustDependencies = [
  "tauri",
  "reqwest",
  "tokio",
  "sqlx",
  "rmcp",
  "portable-pty",
  "tauri-plugin-wdio",
];
for (const name of platformIndependentRustDependencies) {
  const dependency = rootCrate.dependencies?.find((item) => item.name === name);
  if (!dependency || dependency.target !== null) {
    fail(`src-tauri dependency ${name} must remain available to all desktop targets; found target ${dependency?.target ?? "missing"}.`);
  }
}

const linuxOnlyRustix = rootCrate.dependencies?.find((item) => item.name === "rustix");
if (!linuxOnlyRustix || linuxOnlyRustix.target !== 'cfg(target_os = "linux")') {
  fail(`rustix must be scoped only to cfg(target_os = "linux"); found target ${linuxOnlyRustix?.target ?? "missing"}.`);
}

console.log(`Lockfile check passed: ${packages.length} npm package entries; Cargo resolves xyloraq ${pkg.version} in --locked mode with shared Tauri/runtime crates available to all desktop targets.`);

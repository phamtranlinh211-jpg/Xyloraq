import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const suppliedPath = process.argv[2];

if (!suppliedPath) {
  console.error("Usage: node scripts/finalize-installer-checksums.mjs <artifact-directory>");
  process.exit(2);
}

const artifactDirectory = path.resolve(root, suppliedPath);
const relativeDirectory = path.relative(root, artifactDirectory);
if (!relativeDirectory || relativeDirectory.startsWith("..") || path.isAbsolute(relativeDirectory)) {
  throw new Error("Artifact directory must be a child of the repository root.");
}

const directoryStat = await lstat(artifactDirectory);
if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink()) {
  throw new Error("Artifact directory must be a regular, non-symlink directory.");
}

const entries = await readdir(artifactDirectory, { withFileTypes: true });
const files = entries
  .filter((entry) => entry.isFile() && entry.name !== "SHA256SUMS.txt")
  .map((entry) => entry.name)
  .sort((left, right) => left.localeCompare(right, "en"));

if (files.length === 0) {
  throw new Error("No regular artifact files were found for checksum generation.");
}

const lines = [];
for (const name of files) {
  const filePath = path.join(artifactDirectory, name);
  const metadata = await lstat(filePath);
  if (!metadata.isFile() || metadata.isSymbolicLink()) {
    throw new Error(`Refusing to hash a non-regular artifact: ${name}`);
  }

  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  lines.push(`${hash.digest("hex")}  ${name}`);
}

await writeFile(path.join(artifactDirectory, "SHA256SUMS.txt"), `${lines.join("\n")}\n`, "utf8");
console.log(`Wrote SHA256SUMS.txt for ${files.length} regular artifact files.`);

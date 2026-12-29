import { copyFile, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { API, DiagnosticCategory, flattenDiagnosticMessage, JsxEmit, ModuleKind, ScriptTarget } from "typescript/sync";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export async function createTsxRuntime() {
  const runtimeRoot = await mkdtemp(join(repositoryRoot, ".component-test-runtime-"));
  let disposed = false;
  const compiler = new API({ cwd: repositoryRoot });

  async function load(relativePath) {
    const isComponent = relativePath.startsWith("src/components/") && relativePath.endsWith(".tsx");
    const isLibraryModule = relativePath.startsWith("src/lib/") && relativePath.endsWith(".ts");
    if ((!isComponent && !isLibraryModule) || relativePath.includes("..")) {
      throw new Error(`Only application component TSX modules can be loaded: ${relativePath}`);
    }

    const sourcePath = join(repositoryRoot, relativePath);
    const source = await readFile(sourcePath, "utf8");
    const outputPath = join(runtimeRoot, relativePath.replace(/\.(?:tsx|ts)$/, ".mjs"));
    const result = compiler.transpileModule(source, {
      fileName: sourcePath,
      reportDiagnostics: true,
      compilerOptions: {
        module: ModuleKind.ESNext,
        target: ScriptTarget.ES2022,
        jsx: JsxEmit.ReactJSX,
        verbatimModuleSyntax: true,
      },
    });
    const errors = (result.diagnostics ?? []).filter((diagnostic) => diagnostic.category === DiagnosticCategory.Error);
    if (errors.length) {
      const messages = errors.map((diagnostic) => flattenDiagnosticMessage(diagnostic, "\n"));
      throw new Error(`Could not transpile ${relativePath}:\n${messages.join("\n")}`);
    }

    await mkdir(dirname(outputPath), { recursive: true });
    const outputText = result.outputText.replace(
      /((?:from\s+|import\s*)["'])(\.{1,2}\/[^"']+)(["'])/g,
      (match, prefix, specifier, suffix) => `${prefix}${specifier.endsWith(".mjs") || specifier.endsWith(".js") ? specifier : `${specifier}.mjs`}${suffix}`,
    );
    await writeFile(outputPath, outputText, "utf8");
    return import(pathToFileURL(outputPath).href);
  }

  async function copy(relativePath) {
    if (!relativePath.startsWith("src/lib/") || !relativePath.endsWith(".mjs") || relativePath.includes("..")) {
      throw new Error(`Only local library ESM helpers can be copied: ${relativePath}`);
    }
    const sourcePath = join(repositoryRoot, relativePath);
    const outputPath = join(runtimeRoot, relativePath);
    await mkdir(dirname(outputPath), { recursive: true });
    await copyFile(sourcePath, outputPath);
    return outputPath;
  }

  return {
    load,
    copy,
    async dispose() {
      if (disposed) return;
      disposed = true;
      try {
        compiler.close();
      } finally {
        await rm(runtimeRoot, { recursive: true, force: true });
      }
    },
  };
}

import { randomUUID } from "node:crypto";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

export async function loadTsxComponent(sourcePath) {
  const source = readFileSync(sourcePath, "utf8");
  const result = ts.transpileModule(source, {
    fileName: sourcePath,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      verbatimModuleSyntax: true,
      useDefineForClassFields: true,
    },
  });
  const errors = (result.diagnostics ?? []).filter(
    (diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error,
  );
  if (errors.length > 0) {
    const message = ts.formatDiagnostics(errors, {
      getCanonicalFileName: (fileName) => fileName,
      getCurrentDirectory: () => process.cwd(),
      getNewLine: () => "\n",
    });
    throw new Error(`Could not transpile component ${sourcePath}:\n${message}`);
  }

  const temporaryPath = path.join(
    path.dirname(sourcePath),
    `.xyloraq-component-test-${randomUUID()}.mjs`,
  );
  writeFileSync(temporaryPath, result.outputText, "utf8");
  try {
    return await import(pathToFileURL(temporaryPath).href);
  } finally {
    rmSync(temporaryPath, { force: true });
  }
}

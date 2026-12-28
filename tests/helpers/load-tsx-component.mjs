import { randomUUID } from "node:crypto";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

function transpile(sourcePath) {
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
    throw new Error(`Could not transpile component dependency ${sourcePath}:\n${message}`);
  }
  return result.outputText;
}

export async function loadTsxComponent(sourcePath, dependencies = {}) {
  const temporaryPaths = [];
  const temporaryPath = path.join(
    path.dirname(sourcePath),
    `.xyloraq-component-test-${randomUUID()}.mjs`,
  );

  try {
    let outputText = transpile(sourcePath);
    for (const [specifier, dependencyPath] of Object.entries(dependencies)) {
      const dependencyOutput = transpile(dependencyPath);
      const dependencyTemporaryPath = path.join(
        path.dirname(dependencyPath),
        `.xyloraq-component-test-dependency-${randomUUID()}.mjs`,
      );
      temporaryPaths.push(dependencyTemporaryPath);
      writeFileSync(dependencyTemporaryPath, dependencyOutput, "utf8");

      const relativeDependency = path.relative(
        path.dirname(temporaryPath),
        dependencyTemporaryPath,
      ).split(path.sep).join("/");
      const moduleUrl = relativeDependency.startsWith(".")
        ? relativeDependency
        : `./${relativeDependency}`;
      const doubleQuotedImport = `"${specifier}"`;
      const singleQuotedImport = `'${specifier}'`;
      if (!outputText.includes(doubleQuotedImport) && !outputText.includes(singleQuotedImport)) {
        throw new Error(`Expected component import "${specifier}" was not found in ${sourcePath}.`);
      }
      outputText = outputText
        .split(doubleQuotedImport).join(`"${moduleUrl}"`)
        .split(singleQuotedImport).join(`'${moduleUrl}'`);
    }

    writeFileSync(temporaryPath, outputText, "utf8");
    temporaryPaths.push(temporaryPath);
    return await import(pathToFileURL(temporaryPath).href);
  } finally {
    for (const filePath of temporaryPaths.reverse()) {
      rmSync(filePath, { force: true });
    }
  }
}

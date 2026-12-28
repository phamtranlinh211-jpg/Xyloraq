import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadTsxComponent } from "../helpers/load-tsx-component.mjs";

test("errorText preserves plain string messages", async () => {
  const sourcePath = fileURLToPath(new URL("../../src/lib/errorText.ts", import.meta.url));
  const { errorText } = await loadTsxComponent(sourcePath);

  assert.equal(errorText("Provider request failed"), "Provider request failed");
});

test("errorText uses Error.message instead of the stack", async () => {
  const sourcePath = fileURLToPath(new URL("../../src/lib/errorText.ts", import.meta.url));
  const { errorText } = await loadTsxComponent(sourcePath);
  const error = new Error("Database is locked");

  assert.equal(errorText(error), "Database is locked");
});

test("errorText provides stable primitive fallbacks for unknown errors", async () => {
  const sourcePath = fileURLToPath(new URL("../../src/lib/errorText.ts", import.meta.url));
  const { errorText } = await loadTsxComponent(sourcePath);

  assert.equal(errorText(null), "null");
  assert.equal(errorText(undefined), "undefined");
  assert.equal(errorText(403), "403");
  assert.equal(errorText({ code: "E_PROVIDER" }), "[object Object]");
});

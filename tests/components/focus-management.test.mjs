import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadTsxComponent } from "../helpers/load-tsx-component.mjs";

function makeTarget({ connected = true, disabled = false, hiddenAncestor = false } = {}) {
  return {
    isConnected: connected,
    focusCount: 0,
    matches(selector) {
      assert.equal(selector, ":disabled");
      return disabled;
    },
    closest(selector) {
      assert.equal(selector, '[hidden], [inert], [aria-hidden="true"]');
      return hiddenAncestor ? {} : null;
    },
    focus() {
      this.focusCount += 1;
    },
  };
}

test("canReceiveFocus rejects detached, disabled and hidden descendants", async () => {
  const sourcePath = fileURLToPath(new URL("../../src/lib/focusManagement.ts", import.meta.url));
  const { canReceiveFocus } = await loadTsxComponent(sourcePath);

  assert.equal(canReceiveFocus(null), false);
  assert.equal(canReceiveFocus(makeTarget({ connected: false })), false);
  assert.equal(canReceiveFocus(makeTarget({ disabled: true })), false);
  assert.equal(canReceiveFocus(makeTarget({ hiddenAncestor: true })), false);
  assert.equal(canReceiveFocus(makeTarget()), true);
});

test("restoreFocus prefers the original target when it remains available", async () => {
  const sourcePath = fileURLToPath(new URL("../../src/lib/focusManagement.ts", import.meta.url));
  const { restoreFocus } = await loadTsxComponent(sourcePath);
  const target = makeTarget();
  const fallback = makeTarget();

  restoreFocus(target, fallback);

  assert.equal(target.focusCount, 1);
  assert.equal(fallback.focusCount, 0);
});

test("restoreFocus uses a valid fallback when the original target is unavailable", async () => {
  const sourcePath = fileURLToPath(new URL("../../src/lib/focusManagement.ts", import.meta.url));
  const { restoreFocus } = await loadTsxComponent(sourcePath);
  const unavailableTargets = [
    makeTarget({ connected: false }),
    makeTarget({ disabled: true }),
    makeTarget({ hiddenAncestor: true }),
  ];

  for (const target of unavailableTargets) {
    const fallback = makeTarget();
    restoreFocus(target, fallback);
    assert.equal(target.focusCount, 0);
    assert.equal(fallback.focusCount, 1);
  }
});

test("restoreFocus does nothing when neither target is available", async () => {
  const sourcePath = fileURLToPath(new URL("../../src/lib/focusManagement.ts", import.meta.url));
  const { restoreFocus } = await loadTsxComponent(sourcePath);
  const target = makeTarget({ connected: false });
  const fallback = makeTarget({ hiddenAncestor: true });

  assert.doesNotThrow(() => restoreFocus(target, fallback));
  assert.equal(target.focusCount, 0);
  assert.equal(fallback.focusCount, 0);
});

test("restoreFocus accepts a missing original target and focuses a valid fallback", async () => {
  const sourcePath = fileURLToPath(new URL("../../src/lib/focusManagement.ts", import.meta.url));
  const { restoreFocus } = await loadTsxComponent(sourcePath);
  const fallback = makeTarget();

  restoreFocus(null, fallback);

  assert.equal(fallback.focusCount, 1);
});

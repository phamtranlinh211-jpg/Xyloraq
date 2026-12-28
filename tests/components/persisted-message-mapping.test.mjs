import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadTsxComponent } from "../helpers/load-tsx-component.mjs";

test("persisted message mapping preserves user and completed assistant messages", async () => {
  const sourcePath = fileURLToPath(new URL("../../src/lib/mapPersistedMessages.ts", import.meta.url));
  const { mapPersistedMessages } = await loadTsxComponent(sourcePath);
  const mapped = mapPersistedMessages({
    messages: [
      {
        id: "user-1",
        role: "user",
        content: "Please summarize this file.",
        createdAt: 100,
        status: "complete",
        errorMessage: null,
        conversationId: "conversation-1",
        model: null,
        updatedAt: 101,
      },
      {
        id: "assistant-1",
        role: "assistant",
        content: "Here is the summary.",
        createdAt: 102,
        status: "complete",
        errorMessage: null,
        conversationId: "conversation-1",
        model: "gpt-example",
        updatedAt: 103,
      },
    ],
  });

  assert.deepEqual(mapped, [
    { id: "user-1", role: "user", content: "Please summarize this file.", createdAt: 100, status: "complete", errorMessage: undefined },
    { id: "assistant-1", role: "assistant", content: "Here is the summary.", createdAt: 102, status: "complete", errorMessage: undefined },
  ]);
});

test("persisted streaming messages recover as interrupted errors without losing partial output", async () => {
  const sourcePath = fileURLToPath(new URL("../../src/lib/mapPersistedMessages.ts", import.meta.url));
  const { mapPersistedMessages } = await loadTsxComponent(sourcePath);
  const mapped = mapPersistedMessages({
    messages: [{
      id: "assistant-streaming",
      role: "assistant",
      content: "Partial response before close.",
      createdAt: 200,
      status: "streaming",
      errorMessage: null,
      conversationId: "conversation-2",
      model: "gpt-example",
      updatedAt: 201,
    }],
  });

  assert.equal(mapped[0].content, "Partial response before close.");
  assert.equal(mapped[0].status, "error");
  assert.match(mapped[0].errorMessage, /Xyloraq was closed before this response finished/);
  assert.match(mapped[0].errorMessage, /partial output is preserved/);
});

test("persisted error and cancelled states retain their specific messages", async () => {
  const sourcePath = fileURLToPath(new URL("../../src/lib/mapPersistedMessages.ts", import.meta.url));
  const { mapPersistedMessages } = await loadTsxComponent(sourcePath);
  const mapped = mapPersistedMessages({
    messages: [
      {
        id: "assistant-error",
        role: "assistant",
        content: "",
        createdAt: 300,
        status: "error",
        errorMessage: "Provider returned an error.",
        conversationId: "conversation-3",
        model: "gpt-example",
        updatedAt: 301,
      },
      {
        id: "assistant-cancelled",
        role: "assistant",
        content: "Stopped by user.",
        createdAt: 302,
        status: "cancelled",
        errorMessage: null,
        conversationId: "conversation-3",
        model: "gpt-example",
        updatedAt: 303,
      },
    ],
  });

  assert.equal(mapped[0].status, "error");
  assert.equal(mapped[0].errorMessage, "Provider returned an error.");
  assert.equal(mapped[1].status, "cancelled");
  assert.equal(mapped[1].errorMessage, undefined);
});

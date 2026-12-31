import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import { execFileSync, spawn } from "node:child_process";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const axe = require("axe-core");
const { createProviderMockServer } = await import("../fixtures/provider-http-server.mjs");
const wcagTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function invokeNativeCommand(command, args = {}) {
  return browser.tauri.execute(
    ({ core }, commandName, payload) => core.invoke(commandName, payload),
    command,
    args,
  );
}

async function expectNoAxeViolations(selector, label) {
  await browser.execute(axe.source);
  const violations = await browser.execute(async (rootSelector, tags) => {
    const root = document.querySelector(rootSelector);
    if (!root) throw new Error(`Accessibility audit target not found: ${rootSelector}`);
    const report = await window.axe.run(root, { runOnly: { type: "tag", values: tags } });
    return report.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      nodes: violation.nodes.map((node) => ({ target: node.target, failureSummary: node.failureSummary })),
    }));
  }, selector, wcagTags);
  assert.deepEqual(violations, [], `${label} has axe accessibility violations:\n${JSON.stringify(violations, null, 2)}`);
}


describe("Xyloraq desktop shell", () => {
  it("starts with the labelled application shell and primary navigation", async () => {
    const titleBar = await $("header.titlebar");
    const sidebar = await $('aside[aria-label="Application sidebar"]');
    const newChat = await $('button[aria-label="New chat"]');
    const settings = await $('button[aria-label="Local profile and settings"]');

    await titleBar.waitForDisplayed({ timeout: 30_000 });
    await sidebar.waitForDisplayed({ timeout: 30_000 });
    await newChat.waitForDisplayed();
    await settings.waitForDisplayed();

    assert.equal(await titleBar.isDisplayed(), true);
    assert.equal(await sidebar.getAttribute("aria-label"), "Application sidebar");
    assert.equal(await newChat.getAttribute("aria-label"), "New chat");
    assert.equal(await settings.getAttribute("aria-label"), "Local profile and settings");
  });

  it("manages conversation pinning, read-only state, project movement, archive, export and deletion", async function () {
    this.timeout(120_000);
    const projectRoot = await mkdtemp(path.join(os.tmpdir(), "xyloraq-conversation-e2e-"));
    const exportPath = path.join(projectRoot, "conversation-export.md");
    const dialogHelper = path.resolve("tests/fixtures/complete-windows-file-dialog.ps1");
    const uniqueTitle = `Conversation Management ${Date.now()}`;
    const renamedTitle = `${uniqueTitle} Renamed`;
    let projectId = null;
    let conversationId = null;

    const completeNativeFileDialog = (title, targetPath) => {
      execFileSync("powershell.exe", [
        "-NoProfile",
        "-NoLogo",
        "-STA",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        dialogHelper,
        "-DialogTitle",
        title,
        "-FilePath",
        targetPath,
      ], {
        windowsHide: true,
        stdio: "pipe",
        timeout: 25_000,
      });
    };

    const findMenuItem = async (menu, label) => {
      const items = await menu.$$('[role="menuitem"]');
      for (const item of items) {
        if ((await item.getText()).includes(label)) return item;
      }
      throw new Error(`Conversation menu item not found: ${label}`);
    };

    const openConversationMenu = async (title) => {
      const trigger = await browser.$(`button[aria-label="Conversation actions for ${title}"]`);
      await trigger.waitForClickable();
      await trigger.click();
      const menu = await browser.$(`[role="menu"][aria-label="Actions for ${title}"]`);
      await menu.waitForDisplayed();
      return { trigger, menu };
    };

    const waitForConversation = async (predicate, message) => {
      await browser.waitUntil(async () => {
        const data = await invokeNativeCommand("load_conversation", { conversationId });
        return predicate(data.conversation);
      }, { timeout: 10_000, timeoutMsg: message });
    };

    try {
      const project = await invokeNativeCommand("create_project", {
        name: `Xyloraq Conversation E2E ${Date.now()}`,
        rootPath: projectRoot,
        instructions: "Disposable project for conversation management UI acceptance.",
      });
      projectId = project.id;

      const created = await invokeNativeCommand("create_conversation", { projectId: null });
      conversationId = created.id;
      await invokeNativeCommand("rename_conversation", {
        conversationId,
        title: uniqueTitle,
      });
      await browser.refresh();

      const conversationButton = await browser.$(`button[aria-label="Open conversation ${uniqueTitle}"]`);
      await conversationButton.waitForDisplayed({ timeout: 15_000 });
      await conversationButton.click();

      let { trigger, menu } = await openConversationMenu(uniqueTitle);
      assert.equal(await menu.getAttribute("role"), "menu");
      const copyLink = await findMenuItem(menu, "Copy link");
      assert.equal(await copyLink.isEnabled(), false, "Copy link must stay disabled until deep-link support exists.");
      assert.notEqual(await copyLink.getAttribute("disabled"), null);
      await expectNoAxeViolations(".conversation-action-menu", "Conversation action menu");

      await browser.waitUntil(async () => browser.execute(() => (
        document.activeElement?.getAttribute("role") === "menuitem"
        && (document.activeElement?.textContent ?? "").includes("Pin")
      )), {
        timeout: 5_000,
        timeoutMsg: "Opening conversation actions did not focus the first available menu item.",
      });
      await browser.keys("Escape");
      await menu.waitForDisplayed({ reverse: true });
      await browser.waitUntil(async () => (
        await browser.execute(() => document.activeElement?.getAttribute("aria-label"))
      ) === `Conversation actions for ${uniqueTitle}`, {
        timeout: 5_000,
        timeoutMsg: "Closing conversation actions did not return focus to its trigger.",
      });

      ({ menu } = await openConversationMenu(uniqueTitle));
      await (await findMenuItem(menu, "Pin")).click();
      await browser.waitUntil(async () => {
        const pinned = await $(".pinned-section").$$(".sidebar-conversation-title");
        for (const item of pinned) if ((await item.getText()) === uniqueTitle) return true;
        return false;
      }, { timeout: 10_000, timeoutMsg: "Pin did not move the conversation into Pinned." });

      ({ menu } = await openConversationMenu(uniqueTitle));
      await (await findMenuItem(menu, "Rename")).click();
      const renameDialog = await $('.conversation-dialog[role="dialog"]');
      await renameDialog.waitForDisplayed();
      await expectNoAxeViolations(".conversation-dialog", "Rename conversation dialog");
      const renameInput = await $("#conversation-rename-input");
      await browser.waitUntil(async () => browser.execute(() => (
        document.activeElement?.id === "conversation-rename-input"
      )), { timeout: 5_000, timeoutMsg: "Rename dialog did not focus its input." });
      await renameInput.setValue(renamedTitle);
      await renameDialog.$("button=Save name").click();
      const renamedButton = await browser.$(`button[aria-label="Open conversation ${renamedTitle}"]`);
      await renamedButton.waitForDisplayed();

      ({ menu } = await openConversationMenu(renamedTitle));
      await (await findMenuItem(menu, "Lock (read-only)")).click();
      const composer = await $('textarea[aria-label="Message Xyloraq"]');
      await browser.waitUntil(async () => !(await composer.isEnabled()), {
        timeout: 10_000,
        timeoutMsg: "Lock did not make the active conversation composer read-only.",
      });
      await assert.rejects(
        () => invokeNativeCommand("save_message", {
          input: {
            id: `e2e-locked-message-${Date.now()}`,
            conversationId,
            role: "user",
            content: "This message must be rejected while the conversation is locked.",
            status: "complete",
            model: null,
            createdAt: Date.now(),
          },
        }),
        /locked read-only/i,
        "The native persistence boundary must reject message writes while locked.",
      );
      const lockedConversation = await invokeNativeCommand("load_conversation", { conversationId });
      assert.equal(lockedConversation.conversation.lockedAt != null, true);
      assert.equal(lockedConversation.messages.length, 0);

      ({ menu } = await openConversationMenu(renamedTitle));
      await (await findMenuItem(menu, "Unlock")).click();
      await browser.waitUntil(async () => await composer.isEnabled(), {
        timeout: 10_000,
        timeoutMsg: "Unlock did not restore the active conversation composer.",
      });
      await waitForConversation(
        (conversation) => conversation.lockedAt == null,
        "The backend did not persist the unlocked state.",
      );

      ({ menu } = await openConversationMenu(renamedTitle));
      await (await findMenuItem(menu, "Move to project")).click();
      const moveSubmenu = await menu.$(".conversation-move-submenu");
      await moveSubmenu.waitForDisplayed();
      await expectNoAxeViolations(".conversation-action-menu", "Conversation move-to-project submenu");
      assert.ok(await moveSubmenu.$('button[role="menuitem"]').isExisting(), "Move destinations must be exposed as menu items.");
      await browser.keys("ArrowDown");
      await browser.waitUntil(async () => browser.execute(() => (
        document.activeElement?.getAttribute("role") === "menuitem"
        && (document.activeElement?.textContent ?? "").includes("Personal workspace")
      )), {
        timeout: 5_000,
        timeoutMsg: "Arrow navigation did not enter the Move-to-project destination submenu.",
      });
      const moveTargets = await moveSubmenu.$$("button");
      let projectTarget = null;
      for (const item of moveTargets) {
        if ((await item.getText()).includes(`Xyloraq Conversation E2E`)) {
          projectTarget = item;
          break;
        }
      }
      assert.ok(projectTarget, "The temporary destination project must be available in the Move submenu.");
      await projectTarget.click();
      await waitForConversation(
        (conversation) => conversation.projectId === projectId,
        "Move to project did not update the conversation's project association.",
      );

      ({ menu } = await openConversationMenu(renamedTitle));
      await (await findMenuItem(menu, "Unpin")).click();
      await browser.waitUntil(async () => {
        const recent = await $(".recent-section").$$(".sidebar-conversation-title");
        for (const item of recent) if ((await item.getText()) === renamedTitle) return true;
        return false;
      }, { timeout: 10_000, timeoutMsg: "Unpin did not return the conversation to Recents." });

      ({ menu } = await openConversationMenu(renamedTitle));
      await (await findMenuItem(menu, "Export / Share")).click();
      completeNativeFileDialog("Export Xyloraq conversation", exportPath);
      await browser.waitUntil(async () => {
        try {
          return (await readFile(exportPath)).length > 0;
        } catch {
          return false;
        }
      }, { timeout: 10_000, timeoutMsg: "Conversation Markdown export did not create its selected file." });
      const exportedMarkdown = await readFile(exportPath, "utf8");
      assert.ok(exportedMarkdown.includes(`# ${renamedTitle}`), "The exported Markdown must contain the conversation title.");

      ({ menu } = await openConversationMenu(renamedTitle));
      await (await findMenuItem(menu, "Archive")).click();
      await waitForConversation(
        (conversation) => conversation.archivedAt != null,
        "Archive did not persist the conversation's archived state.",
      );
      await browser.waitUntil(async () => !(await composer.isEnabled()), {
        timeout: 10_000,
        timeoutMsg: "An archived conversation must become read-only.",
      });

      const archivedHeading = await $(".archived-heading");
      await archivedHeading.click();
      const archivedButton = await browser.$(`.archived-section button[aria-label="Open conversation ${renamedTitle}"]`);
      await archivedButton.waitForDisplayed();
      ({ menu } = await openConversationMenu(renamedTitle));
      await (await findMenuItem(menu, "Restore")).click();
      await waitForConversation(
        (conversation) => conversation.archivedAt == null,
        "Restore did not clear the archived state.",
      );
      await browser.waitUntil(async () => await composer.isEnabled(), {
        timeout: 10_000,
        timeoutMsg: "Restoring an archived conversation did not restore its composer.",
      });

      ({ menu } = await openConversationMenu(renamedTitle));
      await (await findMenuItem(menu, "Delete")).click();
      const deleteDialog = await $('.conversation-dialog[role="dialog"]');
      await deleteDialog.waitForDisplayed();
      await expectNoAxeViolations(".conversation-dialog", "Delete conversation confirmation");
      assert.match(await deleteDialog.getText(), /cannot be undone/i);
      await deleteDialog.$("button=Delete permanently").click();
      await browser.waitUntil(async () => !(await browser.$(`button[aria-label="Open conversation ${renamedTitle}"]`).isExisting()), {
        timeout: 10_000,
        timeoutMsg: "The deleted conversation is still present in the sidebar.",
      });
      await assert.rejects(
        () => invokeNativeCommand("load_conversation", { conversationId }),
        /not found|no rows returned/i,
        "Delete must remove the conversation from persistent storage.",
      );
      conversationId = null;
    } finally {
      if (conversationId) {
        await invokeNativeCommand("set_conversation_locked", { conversationId, locked: false }).catch(() => undefined);
        await invokeNativeCommand("set_conversation_archived", { conversationId, archived: false }).catch(() => undefined);
        await invokeNativeCommand("delete_conversation", { conversationId }).catch(() => undefined);
      }
      try {
        if (projectId) await invokeNativeCommand("delete_project", { projectId }).catch(() => undefined);
      } finally {
        await rm(projectRoot, { recursive: true, force: true });
        await browser.refresh().catch(() => undefined);
      }
    }
  });

  it("routes Plan and Agent through the Work mode menu into Tasks without changing chat mode", async () => {
    const chatNavigation = await $('button[aria-label="New conversation"]');
    await chatNavigation.waitForClickable();
    await chatNavigation.click();

    const modeTrigger = await $('button[aria-label="Work mode: Ask"]');
    await modeTrigger.waitForClickable();
    await modeTrigger.click();

    const modeMenu = await $("#xyloraq-mode-menu");
    await modeMenu.waitForDisplayed();
    assert.equal(await modeMenu.getAttribute("role"), "menu");
    assert.equal(await modeMenu.getAttribute("aria-label"), "Work mode and Tasks navigation");
    assert.equal(await modeTrigger.getAttribute("aria-expanded"), "true");
    await expectNoAxeViolations("#xyloraq-mode-menu", "Work mode and Tasks navigation menu");

    const modeItems = await modeMenu.$('button[role="menuitem"]');
    assert.equal(modeItems.length, 4, "Ask, Plan, Agent and Goal must be represented.");
    let goalItem = null;
    for (const item of modeItems) {
      if ((await item.getText()).includes("Goal")) goalItem = item;
    }
    assert.ok(goalItem, "The unsupported Goal mode must remain explicitly visible.");
    assert.equal(await goalItem.isEnabled(), false, "Goal must remain disabled until implemented.");

    await browser.waitUntil(async () => browser.execute(() => (
      document.activeElement?.getAttribute("role") === "menuitem"
      && (document.activeElement?.textContent ?? "").includes("Ask")
    )), {
      timeout: 5_000,
      timeoutMsg: "Opening the Work mode menu did not focus Ask.",
    });
    await browser.keys("ArrowUp");
    await browser.waitUntil(async () => browser.execute(() => (
      document.activeElement?.getAttribute("role") === "menuitem"
      && (document.activeElement?.textContent ?? "").includes("Agent")
    )), {
      timeout: 5_000,
      timeoutMsg: "ArrowUp did not wrap from Ask to the last enabled Work mode item.",
    });
    await browser.keys("ArrowDown");
    await browser.waitUntil(async () => browser.execute(() => (
      document.activeElement?.getAttribute("role") === "menuitem"
      && (document.activeElement?.textContent ?? "").includes("Ask")
    )), {
      timeout: 5_000,
      timeoutMsg: "ArrowDown did not skip the disabled Goal item and wrap to Ask.",
    });
    await browser.keys("ArrowDown");
    await browser.waitUntil(async () => browser.execute(() => (
      document.activeElement?.getAttribute("role") === "menuitem"
      && (document.activeElement?.textContent ?? "").includes("Plan")
    )), {
      timeout: 5_000,
      timeoutMsg: "ArrowDown did not move focus from Ask to Plan.",
    });
    await browser.keys("Enter");

    const tasksHeading = await $("h1=Tasks");
    await tasksHeading.waitForDisplayed({ timeout: 10_000 });
    assert.equal(await tasksHeading.getText(), "Tasks");
    assert.equal(await $("#xyloraq-mode-menu").isExisting(), false);

    await chatNavigation.waitForClickable();
    await chatNavigation.click();
    const modeTriggerAfterPlan = await $('button[aria-label="Work mode: Ask"]');
    await modeTriggerAfterPlan.waitForClickable();
    assert.equal(await modeTriggerAfterPlan.getAttribute("aria-label"), "Work mode: Ask", "Plan navigation must not change the chat execution mode.");

    await modeTriggerAfterPlan.click();
    const agentMenu = await $("#xyloraq-mode-menu");
    await agentMenu.waitForDisplayed();
    const agentItems = await agentMenu.$('button[role="menuitem"]');
    let agentItem = null;
    for (const item of agentItems) {
      if ((await item.getText()).includes("Agent")) agentItem = item;
    }
    assert.ok(agentItem, "Agent must remain available as a Tasks navigation entry.");
    await agentItem.click();

    const secondTasksHeading = await $("h1=Tasks");
    await secondTasksHeading.waitForDisplayed({ timeout: 10_000 });
    assert.equal(await secondTasksHeading.getText(), "Tasks");
    assert.equal(await $("#xyloraq-mode-menu").isExisting(), false);

    await chatNavigation.click();
    const modeTriggerAfterAgent = await $('button[aria-label="Work mode: Ask"]');
    await modeTriggerAfterAgent.waitForClickable();
    assert.equal(await modeTriggerAfterAgent.getAttribute("aria-label"), "Work mode: Ask", "Agent navigation must not change the chat execution mode.");
  });

  it("defaults new workspaces to expanded navigation and preserves explicit saved preference", async () => {
    const storageKey = "xyloraq.sidebar-collapsed";
    const originalPreference = await browser.execute((key) => window.localStorage.getItem(key), storageKey);
    const restorePreference = async () => {
      await browser.execute(({ key, value }) => {
        if (value === null) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, value);
      }, { key: storageKey, value: originalPreference });
      await browser.refresh();
      await $('aside[aria-label="Application sidebar"]').waitForDisplayed({ timeout: 15_000 });
    };

    try {
      await browser.execute((key) => window.localStorage.removeItem(key), storageKey);
      await browser.refresh();
      const sidebar = await $('aside[aria-label="Application sidebar"]');
      await sidebar.waitForDisplayed({ timeout: 15_000 });
      await browser.waitUntil(async () => browser.execute((key) => (
        window.localStorage.getItem(key) === "false"
      ), storageKey), {
        timeout: 5_000,
        timeoutMsg: "The first-run expanded sidebar preference was not persisted.",
      });
      assert.equal(await $("#main-sidebar.sidebar-collapsed").isExisting(), false, "A new workspace must start with labelled navigation expanded.");

      await browser.execute((key) => window.localStorage.setItem(key, "true"), storageKey);
      await browser.refresh();
      await $('aside[aria-label="Application sidebar"]').waitForDisplayed({ timeout: 15_000 });
      await browser.waitUntil(async () => $("#main-sidebar.sidebar-collapsed").isExisting(), {
        timeout: 5_000,
        timeoutMsg: "The saved collapsed sidebar preference was not restored after reload.",
      });
      assert.equal(await $("#main-sidebar.sidebar-collapsed").isExisting(), true);
    } finally {
      await restorePreference();
    }
  });

  it("opens profile Diagnostics and About shortcuts and exposes native Quit safely", async () => {
    const profileTrigger = await $('button[aria-label="Local profile and settings"]');
    await profileTrigger.waitForClickable();
    await profileTrigger.click();

    let profileMenu = await $('div[role="menu"][aria-label="Local workspace menu"]');
    await profileMenu.waitForDisplayed();
    assert.equal(await profileTrigger.getAttribute("aria-expanded"), "true");

    const diagnosticsAction = await $('button[aria-label="Open Diagnostics and support"]');
    const aboutAction = await $('button[aria-label="Open About Xyloraq"]');
    const quitAction = await $('button[aria-label="Quit Xyloraq"]');
    assert.equal(await diagnosticsAction.isDisplayed(), true);
    assert.equal(await aboutAction.isDisplayed(), true);
    assert.equal(await quitAction.isDisplayed(), true);
    assert.equal(await quitAction.isEnabled(), true, "Native desktop runtime must expose the real Quit action.");

    await diagnosticsAction.click();
    const diagnosticsSection = await $("#settings-diagnostics");
    await diagnosticsSection.waitForDisplayed({ timeout: 10_000 });
    assert.equal(await diagnosticsSection.$("h3=Diagnostics & support").isDisplayed(), true);
    await browser.waitUntil(async () => browser.execute(() => document.activeElement?.id === "settings-diagnostics"), {
      timeout: 5_000,
      timeoutMsg: "Diagnostics navigation did not move keyboard focus to the target section.",
    });
    assert.equal(await $('div[role="menu"][aria-label="Local workspace menu"]').isExisting(), false);

    const reopenedProfileTrigger = await $('button[aria-label="Local profile and settings"]');
    await reopenedProfileTrigger.waitForClickable();
    await reopenedProfileTrigger.click();
    profileMenu = await $('div[role="menu"][aria-label="Local workspace menu"]');
    await profileMenu.waitForDisplayed();
    await $('button[aria-label="Open About Xyloraq"]').click();

    const aboutSection = await $("#settings-about");
    await aboutSection.waitForDisplayed({ timeout: 10_000 });
    assert.equal(await aboutSection.$("h3=About Xyloraq").isDisplayed(), true);
    assert.equal(await aboutSection.$(".version-pill").isDisplayed(), true);
    await browser.waitUntil(async () => browser.execute(() => document.activeElement?.id === "settings-about"), {
      timeout: 5_000,
      timeoutMsg: "About navigation did not move keyboard focus to the target section.",
    });
    assert.equal(await $('div[role="menu"][aria-label="Local workspace menu"]').isExisting(), false);

    const finalProfileTrigger = await $('button[aria-label="Local profile and settings"]');
    await finalProfileTrigger.click();
    const finalProfileMenu = await $('div[role="menu"][aria-label="Local workspace menu"]');
    await finalProfileMenu.waitForDisplayed();
    assert.equal(await finalProfileMenu.$('button[aria-label="Quit Xyloraq"]').isEnabled(), true);
    // Do not click Quit: the test runner must remain alive for the rest of the desktop suite.
    await finalProfileTrigger.click();
    await finalProfileMenu.waitForDisplayed({ reverse: true });
  });

  it("resizes the sidebar with keyboard controls and persists width", async () => {
    const originalWindow = await browser.getWindowSize();
    const wasCollapsed = await $("#main-sidebar.sidebar-collapsed").isExisting();
    let originalWidth = null;

    try {
      await browser.setWindowSize(1280, 800);
      if (wasCollapsed) await $('button[aria-label="Expand sidebar"]').click();

      const resizeHandle = await $('[role="separator"][aria-label="Resize sidebar"]');
      await resizeHandle.waitForDisplayed();
      originalWidth = Number(await resizeHandle.getAttribute("aria-valuenow"));
      assert.ok(Number.isInteger(originalWidth) && originalWidth >= 224 && originalWidth <= 360);

      const key = originalWidth <= 352 ? "ArrowRight" : "ArrowLeft";
      const inverseKey = key === "ArrowRight" ? "ArrowLeft" : "ArrowRight";
      const changedWidth = originalWidth + (key === "ArrowRight" ? 8 : -8);
      await browser.execute(() => {
        document.querySelector('[role="separator"][aria-label="Resize sidebar"]')?.focus();
      });
      await browser.keys(key);
      await browser.waitUntil(async () => Number(await resizeHandle.getAttribute("aria-valuenow")) === changedWidth, {
        timeout: 5_000,
        timeoutMsg: "Sidebar keyboard resizing did not update its accessible value.",
      });
      await browser.keys(inverseKey);
      await browser.waitUntil(async () => Number(await resizeHandle.getAttribute("aria-valuenow")) === originalWidth, {
        timeout: 5_000,
        timeoutMsg: "Sidebar width did not return to its original value.",
      });

      await browser.waitUntil(async () => {
        const persistedWidth = await browser.execute(() => window.localStorage.getItem("xyloraq.sidebar-width"));
        return Number(persistedWidth) === originalWidth;
      }, { timeout: 5_000, timeoutMsg: "Sidebar width was not persisted to local preferences." });
      assert.equal(await resizeHandle.getAttribute("aria-valuemin"), "224");
      assert.equal(await resizeHandle.getAttribute("aria-valuemax"), "360");
    } finally {
      if (originalWidth !== null) {
        const resizeHandle = await $('[role="separator"][aria-label="Resize sidebar"]');
        if (await resizeHandle.isExisting()) {
          const actualWidth = Number(await resizeHandle.getAttribute("aria-valuenow"));
          if (actualWidth !== originalWidth) {
            await browser.execute(() => {
              document.querySelector('[role="separator"][aria-label="Resize sidebar"]')?.focus();
            });
            await browser.keys(actualWidth > originalWidth ? "ArrowLeft" : "ArrowRight");
          }
        }
      }
      if (wasCollapsed && !(await $("#main-sidebar.sidebar-collapsed").isExisting())) {
        await $('button[aria-label="Collapse sidebar"]').click();
      }
      await browser.setWindowSize(originalWindow.width, originalWindow.height);
    }
  });

  it("passes axe WCAG A/AA checks for the collapsed sidebar", async () => {
    const wasCollapsed = await $("#main-sidebar.sidebar-collapsed").isExisting();
    const collapse = await $('button[aria-label="Collapse sidebar"]');
    if (!wasCollapsed && await collapse.isExisting()) await collapse.click();

    const expand = await $('button[aria-label="Expand sidebar"]');
    await expand.waitForDisplayed();
    await expectNoAxeViolations("#main-sidebar", "Collapsed Sidebar");

    if (!wasCollapsed) await expand.click();
  });

  it("opens Search Palette and dismisses it with Escape", async () => {
    const searchButton = await $('button[aria-label="Search"]');
    await searchButton.waitForClickable();
    await searchButton.click();

    const dialog = await $('section[role="dialog"][aria-label="Search Xyloraq"]');
    await dialog.waitForDisplayed();
    await expectNoAxeViolations('section[role="dialog"][aria-label="Search Xyloraq"]', "Search Palette dialog");

    const input = await dialog.$(
      'input[aria-label="Search pages, projects, conversations and actions"]',
    );
    await browser.waitUntil(async () => {
      const focusedLabel = await browser.execute(() => document.activeElement?.getAttribute("aria-label"));
      return focusedLabel === "Search pages, projects, conversations and actions";
    }, { timeout: 5_000, timeoutMsg: "Search Palette did not move focus to its search input." });
    const focusedLabel = await browser.execute(() => document.activeElement?.getAttribute("aria-label"));
    assert.equal(focusedLabel, "Search pages, projects, conversations and actions");
    assert.equal(await dialog.getAttribute("aria-modal"), "true");
    assert.equal(
      await input.getAttribute("aria-label"),
      "Search pages, projects, conversations and actions",
    );

    await browser.keys("Escape");
    await dialog.waitForDisplayed({ reverse: true });
    await browser.waitUntil(async () => {
      const returnedFocusLabel = await browser.execute(() => document.activeElement?.getAttribute("aria-label"));
      return returnedFocusLabel === "Search";
    }, { timeout: 5_000, timeoutMsg: "Search Palette did not return focus to its Search trigger." });
    const returnedFocusLabel = await browser.execute(() => document.activeElement?.getAttribute("aria-label"));
    assert.equal(returnedFocusLabel, "Search");
  });

  it("changes Motion through Ctrl+K commands and restores the original preference", async () => {
    const originalMotion = await browser.execute(() => document.documentElement.dataset.motionPreference ?? "system");
    const actions = [
      { label: "Reduce motion", value: "reduced" },
      { label: "Use full motion", value: "full" },
      { label: "Follow system motion preference", value: "system" },
    ];

    const runMotionCommand = async (label, expectedValue) => {
      const search = await $('button[aria-label="Search"]');
      await search.waitForClickable();
      await search.click();

      const dialog = await $('section[role="dialog"][aria-label="Search Xyloraq"]');
      await dialog.waitForDisplayed();
      const input = await dialog.$('input[aria-label="Search pages, projects, conversations and actions"]');
      await input.setValue(label);

      const command = await $(`//button[.//strong[normalize-space()="${label}"]]`);
      await command.waitForClickable();
      await command.click();
      await dialog.waitForDisplayed({ reverse: true });
      await browser.waitUntil(async () => {
        const actual = await browser.execute(() => document.documentElement.dataset.motionPreference ?? "system");
        return actual === expectedValue;
      }, { timeout: 5_000, timeoutMsg: `Ctrl+K did not apply Motion command: ${label}` });
    };

    const originalLabel = actions.find((item) => item.value === originalMotion)?.label
      ?? "Follow system motion preference";
    try {
      for (const action of actions) {
        await runMotionCommand(action.label, action.value);
      }
    } finally {
      await runMotionCommand(originalLabel, originalMotion);
    }
  });

  it("applies Theme and Motion preferences and restores the original values", async () => {
    const settingsButton = await $('button[aria-label="Local profile and settings"]');
    await settingsButton.waitForClickable();
    await settingsButton.click();

    const theme = await $('select[aria-label="Theme preference"]');
    const motion = await $('select[aria-label="Motion preference"]');
    await theme.waitForDisplayed();
    await motion.waitForDisplayed();

    const originalTheme = await theme.getValue();
    const originalMotion = await motion.getValue();

    try {
      for (const value of ["light", "dark", "system"]) {
        await theme.selectByAttribute("value", value);
        await browser.waitUntil(async () => {
          const actual = await browser.execute(() => document.documentElement.dataset.theme ?? "system");
          return actual === value;
        }, { timeout: 5_000, timeoutMsg: `Theme preference did not apply: ${value}` });
      }

      for (const value of ["reduced", "full", "system"]) {
        await motion.selectByAttribute("value", value);
        await browser.waitUntil(async () => {
          const actual = await browser.execute(() => document.documentElement.dataset.motionPreference);
          return actual === value;
        }, { timeout: 5_000, timeoutMsg: `Motion preference did not apply: ${value}` });

        const motionProbe = await browser.execute(() => {
          const target = document.querySelector('button[aria-label="Search"]');
          if (!target) throw new Error("Search control is missing for the motion-style probe.");
          const duration = window.getComputedStyle(target).transitionDuration.split(",")[0].trim();
          const parsedDuration = Number.parseFloat(duration);
          return {
            transitionDuration: duration,
            durationMs: duration.endsWith("ms") ? parsedDuration : parsedDuration * 1000,
            systemPrefersReducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          };
        });
        const shouldReduceMotion = value === "reduced"
          || (value === "system" && motionProbe.systemPrefersReducedMotion);
        if (shouldReduceMotion) {
          assert.ok(
            motionProbe.durationMs <= 0.01,
            `Reduced Motion should clamp transitions to 0.01ms or less; got ${motionProbe.transitionDuration}.`,
          );
        } else {
          assert.ok(
            motionProbe.durationMs > 0.01,
            `Full Motion should restore normal transition timing; got ${motionProbe.transitionDuration}.`,
          );
        }
      }

      await expectNoAxeViolations(".settings-section", "Settings Appearance section");
    } finally {
      await theme.selectByAttribute("value", originalTheme);
      await motion.selectByAttribute("value", originalMotion);
      await browser.waitUntil(async () => {
        const actualTheme = await browser.execute(() => document.documentElement.dataset.theme ?? "system");
        const actualMotion = await browser.execute(() => document.documentElement.dataset.motionPreference);
        return actualTheme === originalTheme && actualMotion === originalMotion;
      }, { timeout: 5_000, timeoutMsg: "Original Theme/Motion preferences were not restored." });
    }
  });

  it("keeps provider API keys masked and prevents empty-key submission", async () => {
    const accountsNavigation = await $('button[aria-label="Accounts"]');
    await accountsNavigation.waitForClickable();
    await accountsNavigation.click();

    const providerHub = await $(".provider-hub");
    await providerHub.waitForDisplayed();
    await browser.waitUntil(async () => (await providerHub.getAttribute("aria-busy")) === "false", {
      timeout: 15_000,
      timeoutMsg: "Provider account metadata did not finish loading.",
    });
    await expectNoAxeViolations(".provider-hub", "Provider Hub after account loading");

    const providerCard = await $(".provider-config-card");
    await providerCard.waitForDisplayed();
    await expectNoAxeViolations(".provider-config-card", "Provider credential form");

    const apiKey = await $("#provider-api-key");
    const submit = await providerCard.$('button[type="submit"]');
    const showKey = await $('button[aria-label="Show API key"]');

    assert.equal(await apiKey.getAttribute("type"), "password");
    assert.equal(await submit.isEnabled(), false);

    await showKey.click();
    assert.equal(await apiKey.getAttribute("type"), "text");
    assert.equal(await $('button[aria-label="Hide API key"]').isDisplayed(), true);

    await $('button[aria-label="Hide API key"]').click();
    assert.equal(await apiKey.getAttribute("type"), "password");
    assert.equal(await $('button[aria-label="Show API key"]').isDisplayed(), true);
    assert.equal(await submit.isEnabled(), false);
  });

  it("keeps Extensions tabs keyboard-operable and Skills search local", async () => {
    const pluginsNavigation = await $('button[aria-label="Plugins"]');
    await pluginsNavigation.waitForClickable();
    await pluginsNavigation.click();

    const workspace = await $(".extensions-workspace");
    await workspace.waitForDisplayed();
    const mcpTab = await $("#extension-tab-mcp");
    const skillsTab = await $("#extension-tab-skills");

    assert.equal(await mcpTab.getAttribute("aria-selected"), "true");
    assert.equal(await mcpTab.getAttribute("aria-controls"), "extension-panel-mcp");
    assert.equal(await skillsTab.getAttribute("aria-controls"), "extension-panel-skills");

    await browser.execute(() => document.querySelector("#extension-tab-mcp")?.focus());
    await browser.keys("ArrowRight");
    await browser.waitUntil(async () => (await skillsTab.getAttribute("aria-selected")) === "true", {
      timeout: 5_000,
      timeoutMsg: "ArrowRight did not select the Skills tab.",
    });
    assert.equal(await skillsTab.getAttribute("tabindex"), "0");
    assert.equal(await mcpTab.getAttribute("tabindex"), "-1");

    const skillsPanel = await $("#extension-panel-skills");
    await skillsPanel.waitForDisplayed();
    await browser.waitUntil(async () => {
      const busy = await skillsPanel.$(".extension-panel").getAttribute("aria-busy");
      return busy === "false";
    }, {
      timeout: 15_000,
      timeoutMsg: "Skills catalog did not finish its initial refresh.",
    });
    await expectNoAxeViolations("#extension-panel-skills", "Agent Skills tab panel");

    const search = await $('input[aria-label="Search skills"]');
    await search.waitForDisplayed();
    const initialSkillCards = await $$("#extension-panel-skills .skill-card");
    if (initialSkillCards.length > 0) {
      await search.setValue("__xyloraq_e2e_filter_no_match__");
      await browser.waitUntil(async () => await $("h3=No matching skills").isDisplayed(), {
        timeout: 5_000,
        timeoutMsg: "Skills search did not show its filtered-empty state.",
      });
      assert.equal(await $$("#extension-panel-skills .skill-card").length, 0);
      await $("button=Clear search").click();
      await browser.waitUntil(async () => {
        return (await search.getValue()) === ""
          && (await $$("#extension-panel-skills .skill-card").length) === initialSkillCards.length;
      }, {
        timeout: 5_000,
        timeoutMsg: "Clear search did not restore the original Skills catalog.",
      });
    } else {
      assert.equal(await $("h3=No skills discovered").isDisplayed(), true);
    }

    await mcpTab.click();
    await browser.waitUntil(async () => (await mcpTab.getAttribute("aria-selected")) === "true", {
      timeout: 5_000,
      timeoutMsg: "MCP tab did not become selected.",
    });
    const serverCards = await $$("#extension-panel-mcp .mcp-server-card");
    if (serverCards.length > 0) {
      await serverCards[0].click();
      const serverDetail = await $("#extension-panel-mcp .mcp-server-detail");
      await serverDetail.waitForDisplayed();
      await browser.waitUntil(async () => (await serverDetail.getAttribute("aria-busy")) === "false", {
        timeout: 10_000,
        timeoutMsg: "MCP tool details did not finish loading.",
      });
      const originalToolRows = await $$("#extension-panel-mcp .mcp-tool-row");
      if (originalToolRows.length > 0) {
        const toolFilter = await $('input[aria-label="Filter MCP tools"]');
        await toolFilter.setValue("__xyloraq_e2e_filter_no_tool_match__");
        await browser.waitUntil(async () => await $("h3=No matching tools").isDisplayed(), {
          timeout: 5_000,
          timeoutMsg: "MCP tools did not show the filtered-empty state.",
        });
        assert.equal((await $$("#extension-panel-mcp .mcp-tool-row")).length, 0);
        await $("button=Clear tool filter").click();
        await browser.waitUntil(async () => {
          return (await toolFilter.getValue()) === ""
            && (await $$("#extension-panel-mcp .mcp-tool-row")).length === originalToolRows.length;
        }, {
          timeout: 5_000,
          timeoutMsg: "Clear tool filter did not restore the discovered tools.",
        });
      }
    }

    const refresh = await $('button[aria-label="Refresh extensions"]');
    assert.equal(await browser.execute(() => {
      const tabs = document.querySelector(".extension-tablist");
      const button = document.querySelector('button[aria-label="Refresh extensions"]');
      return Boolean(tabs && button && tabs.contains(button));
    }), false, "Refresh must remain outside the tablist.");
    assert.equal(await refresh.isDisplayed(), true);
  });

  it("cancels the MCP process consent dialog without starting a server", async () => {
    await $('button[aria-label="Plugins"]').click();
    const mcpTab = await $("#extension-tab-mcp");
    await mcpTab.waitForDisplayed();
    if ((await mcpTab.getAttribute("aria-selected")) !== "true") await mcpTab.click();

    const serverCards = await $$("#extension-panel-mcp .mcp-server-card");
    let disconnectedServerCard = null;
    for (const card of serverCards) {
      if ((await card.getText()).includes("Disconnected")) {
        disconnectedServerCard = card;
        break;
      }
    }

    if (!disconnectedServerCard) return;

    await disconnectedServerCard.click();
    const serverDetail = await $("#extension-panel-mcp .mcp-server-detail");
    await serverDetail.waitForDisplayed();
    await browser.waitUntil(async () => (await serverDetail.getAttribute("aria-busy")) === "false", {
      timeout: 10_000,
      timeoutMsg: "MCP server details did not finish loading.",
    });

    const connect = await serverDetail.$("button=Connect & inspect");
    await connect.waitForClickable();
    await connect.click();

    const dialog = await $('section[role="dialog"][aria-labelledby="mcp-launch-dialog-title"]');
    await dialog.waitForDisplayed();
    await expectNoAxeViolations(".mcp-launch-dialog", "MCP process consent dialog");
    assert.match(await dialog.getText(), /This starts code on your computer/);
    assert.match(await dialog.getText(), /not sandboxed/);

    await browser.waitUntil(async () => {
      const focusedText = await browser.execute(() => document.activeElement?.textContent?.trim() ?? "");
      return focusedText === "Cancel";
    }, {
      timeout: 5_000,
      timeoutMsg: "MCP consent did not initially focus its safe Cancel action.",
    });

    await browser.keys("Escape");
    await dialog.waitForDisplayed({ reverse: true });
    assert.match(await disconnectedServerCard.getText(), /Disconnected/);
  });


  it("runs a disposable MCP echo process through consent, trust, approval and shutdown", async () => {
    const serverName = "Xyloraq E2E MCP " + Date.now();
    const fixturePath = path.resolve("tests/fixtures/mcp-echo-server.mjs");

    const findServerCard = async () => {
      const cards = await $$("#extension-panel-mcp .mcp-server-card");
      for (const card of cards) {
        if ((await card.getText()).includes(serverName)) return card;
      }
      return null;
    };

    const hasServerState = async (state) => {
      const card = await findServerCard();
      return Boolean(card && (await card.getText()).includes("Configured · " + state));
    };

    try {
      await $('button[aria-label="Plugins"]').click();
      const workspace = await $(".extensions-workspace");
      await workspace.waitForDisplayed();
      await browser.waitUntil(async () => (await workspace.getAttribute("aria-busy")) === "false", {
        timeout: 15_000,
        timeoutMsg: "Extensions did not finish loading before MCP fixture setup.",
      });

      const mcpTab = await $("#extension-tab-mcp");
      if ((await mcpTab.getAttribute("aria-selected")) !== "true") await mcpTab.click();

      const addServer = await $("#extension-panel-mcp").$("button=Add server");
      await addServer.waitForClickable();
      await addServer.click();

      const form = await $("#mcp-server-config-form");
      await form.waitForDisplayed();
      const inputs = await form.$$("input");
      const textareas = await form.$$("textarea");
      assert.equal(inputs.length, 3, "The MCP server form must expose name, executable and working-directory inputs.");
      assert.equal(textareas.length, 2, "The MCP server form must expose argv and environment editors.");

      await inputs[0].setValue(serverName);
      await inputs[1].setValue(process.execPath);
      await inputs[2].setValue(process.cwd());
      await textareas[0].setValue(JSON.stringify([fixturePath]));
      await form.$("button=Save configuration").click();

      await browser.waitUntil(async () => Boolean(await findServerCard()), {
        timeout: 10_000,
        timeoutMsg: "The disposable MCP server configuration was not saved.",
      });

      let serverCard = await findServerCard();
      assert.ok(serverCard);
      await serverCard.click();

      let detail = await $("#extension-panel-mcp .mcp-server-detail");
      await detail.waitForDisplayed();
      await browser.waitUntil(async () => (await detail.getAttribute("aria-busy")) === "false", {
        timeout: 10_000,
        timeoutMsg: "The disposable MCP server detail did not finish loading.",
      });

      await detail.$("button=Connect & inspect").click();
      const consent = await $('section[role="dialog"][aria-labelledby="mcp-launch-dialog-title"]');
      await consent.waitForDisplayed();
      await expectNoAxeViolations(".mcp-launch-dialog", "Disposable MCP process consent dialog");
      assert.match(await consent.getText(), /not sandboxed/);
      assert.match(await consent.getText(), /mcp-echo-server\.mjs/);
      await consent.$("button=Start this process").click();

      await browser.waitUntil(() => hasServerState("Connected"), {
        timeout: 15_000,
        timeoutMsg: "The local MCP echo fixture did not complete its initialize handshake.",
      });
      await browser.waitUntil(async () => (await detail.getAttribute("aria-busy")) === "false", {
        timeout: 10_000,
        timeoutMsg: "The MCP tool catalog did not finish loading.",
      });

      await detail.$("button=Trust server").click();
      await browser.waitUntil(async () => (await detail.getText()).includes("Trusted server"), {
        timeout: 5_000,
        timeoutMsg: "The explicit MCP trust decision was not reflected in the UI.",
      });
      await detail.$("button=Enable tools").click();
      await browser.waitUntil(async () => (await detail.getText()).includes("Tools enabled"), {
        timeout: 5_000,
        timeoutMsg: "The explicit MCP tool-enable decision was not reflected in the UI.",
      });

      const toolRows = await $$("#extension-panel-mcp .mcp-tool-row");
      let echoTool = null;
      for (const toolRow of toolRows) {
        if ((await toolRow.getText()).includes("echo")) {
          echoTool = toolRow;
          break;
        }
      }
      assert.ok(echoTool, "The fixture must advertise its harmless echo tool.");
      await echoTool.click();

      const callCard = await $(".mcp-tool-call-card");
      await callCard.waitForDisplayed();
      await callCard.$("textarea").setValue(JSON.stringify({ text: "approved-once" }));
      await callCard.$("button=Request approval").click();

      const approval = await $(".mcp-approval-card");
      await approval.waitForDisplayed();
      assert.match(await approval.getText(), /echo/);
      assert.match(await approval.getText(), /approved-once/);
      await approval.$("button=Allow & run once").click();

      await browser.waitUntil(async () => {
        const rows = await $$("#extension-panel-mcp .mcp-history-row");
        for (const row of rows) {
          const contents = await row.getText();
          if (contents.includes("echo") && contents.includes("succeeded")) return true;
        }
        return false;
      }, {
        timeout: 15_000,
        timeoutMsg: "The explicitly approved MCP echo call did not finish successfully.",
      });

      const historyRows = await $$("#extension-panel-mcp .mcp-history-row");
      let successfulEcho = null;
      for (const row of historyRows) {
        const contents = await row.getText();
        if (contents.includes("echo") && contents.includes("succeeded")) {
          successfulEcho = row;
          break;
        }
      }
      assert.ok(successfulEcho);
      const resultDetails = await successfulEcho.$("details.mcp-result-details");
      await resultDetails.$("summary=View result").click();
      await browser.waitUntil(async () => (await resultDetails.getText()).includes("xyloraq-e2e:approved-once"), {
        timeout: 5_000,
        timeoutMsg: "The MCP tool result did not contain the fixture's deterministic echo response.",
      });

      await detail.$("button=Disconnect").click();
      await browser.waitUntil(() => hasServerState("Disconnected"), {
        timeout: 10_000,
        timeoutMsg: "The disposable MCP server process did not disconnect.",
      });
    } finally {
      const openConsent = await $('section[role="dialog"][aria-labelledby="mcp-launch-dialog-title"]');
      if (await openConsent.isDisplayed()) {
        await browser.keys("Escape");
        await openConsent.waitForDisplayed({ reverse: true });
      }

      const existingCard = await findServerCard();
      if (existingCard) {
        await existingCard.click();
        const detail = await $("#extension-panel-mcp .mcp-server-detail");
        await detail.waitForDisplayed();
        await browser.waitUntil(async () => (await detail.getAttribute("aria-busy")) === "false", {
          timeout: 10_000,
          timeoutMsg: "The disposable MCP server detail did not load for cleanup.",
        });

        const disconnect = await detail.$("button=Disconnect");
        if (await disconnect.isExisting()) {
          await disconnect.click();
          await browser.waitUntil(() => hasServerState("Disconnected"), {
            timeout: 10_000,
            timeoutMsg: "The disposable MCP process could not be stopped during cleanup.",
          });
        }

        const remove = await detail.$('button[aria-label="Remove MCP server"]');
        if (await remove.isExisting()) {
          await remove.click();
          await browser.waitUntil(async () => browser.isAlertOpen(), {
            timeout: 5_000,
            timeoutMsg: "Removing the disposable MCP configuration did not request confirmation.",
          });
          await browser.acceptAlert();
          await browser.waitUntil(async () => !(await findServerCard()), {
            timeout: 10_000,
            timeoutMsg: "The disposable MCP configuration remained after cleanup.",
          });
        }
      }
    }
  });

  it("previews redacted diagnostics without exporting the report", async () => {
    const settingsButton = await $('button[aria-label="Local profile and settings"]');
    await settingsButton.waitForClickable();
    await settingsButton.click();

    const previewButton = await $("button=Preview report");
    await previewButton.waitForClickable();
    await previewButton.click();

    const previewRegion = await $('[role="region"][aria-label="Diagnostics report preview"]');
    await previewRegion.waitForDisplayed({ timeout: 15_000 });
    await expectNoAxeViolations('[role="region"][aria-label="Diagnostics report preview"]', "Diagnostics preview");

    const report = await browser.execute(() => {
      const source = document.querySelector(".diagnostics-preview-json")?.textContent ?? "";
      if (!source) throw new Error("Diagnostics JSON preview is empty.");
      return JSON.parse(source);
    });
    assert.equal(report.storage.integrityCheck, "not_run");
    assert.equal(report.providerConnectivity, "not_probed");
    assert.equal(report.privacy.userContentIncluded, false);
    assert.equal(report.privacy.credentialsIncluded, false);
    assert.equal(report.privacy.filesystemPathsIncluded, false);
    assert.equal(report.privacy.automaticUploadEnabled, false);

    const expectedEventKeys = ["durationMs", "operation", "operationId", "outcome", "subsystem", "timestampMs"];
    for (const event of report.recentEvents) {
      assert.deepEqual(Object.keys(event).sort(), expectedEventKeys);
    }

    const exportButton = await previewRegion.$("button=Confirm & export report");
    const closeButton = await previewRegion.$("button=Close preview");
    assert.equal(await exportButton.isDisplayed(), true);
    assert.equal(await closeButton.isDisplayed(), true);
    await closeButton.click();
    await previewRegion.waitForDisplayed({ reverse: true });
  });

  it("captures a Light/Dark visual review matrix at supported minimum window sizes", async () => {
    const settingsButton = await $('button[aria-label="Local profile and settings"]');
    await settingsButton.waitForClickable();
    await settingsButton.click();

    const theme = await $('select[aria-label="Theme preference"]');
    await theme.waitForDisplayed();
    const originalTheme = await theme.getValue();
    const originalWindow = await browser.getWindowSize();
    const screenshotDirectory = path.resolve("test-results/screenshots");
    const sizes = [
      { width: 980, height: 660 },
      { width: 1000, height: 680 },
      { width: 1024, height: 720 },
    ];

    await mkdir(screenshotDirectory, { recursive: true });
    try {
      for (const size of sizes) {
        await browser.setWindowSize(size.width, size.height);
        await browser.waitUntil(async () => {
          const actual = await browser.getWindowSize();
          return actual.width === size.width && actual.height === size.height;
        }, { timeout: 5_000, timeoutMsg: `Window size was not applied: ${size.width}x${size.height}` });

        for (const value of ["light", "dark"]) {
          await theme.selectByAttribute("value", value);
          await browser.waitUntil(async () => {
            const actual = await browser.execute(() => document.documentElement.dataset.theme ?? "system");
            return actual === value;
          }, { timeout: 5_000, timeoutMsg: `Theme was not applied before screenshot: ${value}` });

          await expectNoAxeViolations(".settings-layout", `Settings in ${value} theme at ${size.width}x${size.height}`);

          await browser.saveScreenshot(path.join(
            screenshotDirectory,
            `settings-${value}-${size.width}x${size.height}.png`,
          ));
        }
      }
    } finally {
      await theme.selectByAttribute("value", originalTheme);
      await browser.setWindowSize(originalWindow.width, originalWindow.height);
      await browser.waitUntil(async () => {
        const actual = await browser.getWindowSize();
        const actualTheme = await browser.execute(() => document.documentElement.dataset.theme ?? "system");
        return actual.width === originalWindow.width
          && actual.height === originalWindow.height
          && actualTheme === originalTheme;
      }, { timeout: 5_000, timeoutMsg: "Original window size or Theme preference was not restored." });
    }
  });

  it("keeps project creation closed until the user explicitly opens it", async () => {
    const projectsNavigation = await $('button[aria-label="Projects"]');
    await projectsNavigation.waitForClickable();
    await projectsNavigation.click();

    const createProject = await $("button=New project");
    await createProject.waitForDisplayed();
    assert.equal(await createProject.getAttribute("aria-expanded"), "false");
    assert.equal(await createProject.getAttribute("aria-controls"), "project-create-form");

    const form = await $("#project-create-form");
    assert.equal(await form.isDisplayed(), false);

    await createProject.click();
    await form.waitForDisplayed();
    await expectNoAxeViolations("#project-create-form", "Project creation form");
    assert.equal(await createProject.getAttribute("aria-expanded"), "true");
    assert.equal(await form.getAttribute("aria-labelledby"), "project-create-title");

    const cancel = await form.$("button=Cancel");
    await cancel.click();
    await form.waitForDisplayed({ reverse: true });
    assert.equal(await createProject.getAttribute("aria-expanded"), "false");
  });

  
  it("loads Projects and Library states before showing empty-data messages", async () => {
    const projectsNavigation = await $('button[aria-label="Projects"]');
    await projectsNavigation.click();
    const projectsSurface = await $(".projects-page-content");
    await projectsSurface.waitForDisplayed();
    const initialProjectsBusy = await projectsSurface.getAttribute("aria-busy");
    if (initialProjectsBusy === "true") {
      assert.equal(await projectsSurface.$('[role="status"][aria-live="polite"]').isDisplayed(), true);
      assert.equal(await $("h3=No projects yet").isExisting(), false);
    }
    await browser.waitUntil(async () => (await projectsSurface.getAttribute("aria-busy")) === "false", {
      timeout: 15_000,
      timeoutMsg: "Projects did not finish their initial workspace load.",
    });
    await expectNoAxeViolations(".projects-page-content", "Projects after workspace hydration");

    const libraryNavigation = await $('button[aria-label="Library"]');
    await libraryNavigation.click();
    const librarySurface = await $(".library-page-content");
    await librarySurface.waitForDisplayed();
    const initialLibraryBusy = await librarySurface.getAttribute("aria-busy");
    if (initialLibraryBusy === "true") {
      assert.equal(await librarySurface.$('[role="status"][aria-live="polite"]').isDisplayed(), true);
      assert.equal(await $("h3=Your library starts here").isExisting(), false);
    }
    await browser.waitUntil(async () => (await librarySurface.getAttribute("aria-busy")) === "false", {
      timeout: 15_000,
      timeoutMsg: "Library did not finish its initial workspace load.",
    });
    await expectNoAxeViolations(".library-page-content", "Library after workspace hydration");
  });

  it("passes axe WCAG A/AA checks for the idle Chat workspace", async () => {
    const chatNavigation = await $('button[aria-label="New conversation"]');
    await chatNavigation.waitForClickable();
    await chatNavigation.click();

    const chat = await $(".chat-workspace");
    await chat.waitForDisplayed();
    await expectNoAxeViolations(".chat-workspace", "Idle Chat workspace");

    const composer = await $('textarea[aria-label="Message Xyloraq"]');
    await composer.waitForDisplayed();
    assert.equal(await composer.getAttribute("aria-label"), "Message Xyloraq");

    const send = await $('button[aria-label="Send message"]');
    assert.equal(await send.isEnabled(), false, "An empty composer must not allow submission.");
  });

  it("resizes the Terminal panel with keyboard controls and persists height", async () => {
    await $('button[aria-label="Terminal"]').click();
    const separator = await $('[role="separator"][aria-label="Resize terminal panel"]');
    await separator.waitForDisplayed();

    const originalHeight = Number(await separator.getAttribute("aria-valuenow"));
    assert.ok(Number.isInteger(originalHeight) && originalHeight >= 260 && originalHeight <= 620);
    assert.equal(await separator.getAttribute("aria-controls"), "terminal-panel");
    assert.equal(await separator.getAttribute("aria-valuemin"), "260");
    assert.equal(await separator.getAttribute("aria-valuemax"), "620");

    const key = originalHeight <= 608 ? "ArrowDown" : "ArrowUp";
    const inverseKey = key === "ArrowDown" ? "ArrowUp" : "ArrowDown";
    const expectedHeight = originalHeight + (key === "ArrowDown" ? 12 : -12);
    await browser.execute(() => {
      document.querySelector('[role="separator"][aria-label="Resize terminal panel"]')?.focus();
    });

    try {
      await browser.keys(key);
      await browser.waitUntil(async () => Number(await separator.getAttribute("aria-valuenow")) === expectedHeight, {
        timeout: 5_000,
        timeoutMsg: "Terminal panel keyboard resizing did not update its accessible value.",
      });
      await browser.keys(inverseKey);
      await browser.waitUntil(async () => {
        const actual = Number(await separator.getAttribute("aria-valuenow"));
        const persisted = Number(await browser.execute(() => window.localStorage.getItem("xyloraq.terminal-panel-height")));
        return actual === originalHeight && persisted === originalHeight;
      }, {
        timeout: 5_000,
        timeoutMsg: "Terminal panel height did not return to and persist its original value.",
      });
    } finally {
      const actualHeight = Number(await separator.getAttribute("aria-valuenow"));
      if (actualHeight !== originalHeight) {
        await browser.execute(() => {
          document.querySelector('[role="separator"][aria-label="Resize terminal panel"]')?.focus();
        });
        const correction = actualHeight > originalHeight ? "ArrowUp" : "ArrowDown";
        const steps = Math.ceil(Math.abs(actualHeight - originalHeight) / 12);
        for (let step = 0; step < steps; step += 1) await browser.keys(correction);
      }
    }
  });

  it("passes axe WCAG A/AA checks for the idle Terminal workspace", async () => {
    const terminalNavigation = await $('button[aria-label="Terminal"]');
    await terminalNavigation.waitForClickable();
    await terminalNavigation.click();

    const terminal = await $(".terminal-workspace");
    await terminal.waitForDisplayed();
    await expectNoAxeViolations(".terminal-workspace", "Idle Terminal workspace");

    const terminalHost = await $('.terminal-xterm-host[role="region"]');
    await terminalHost.waitForDisplayed();
    assert.equal(await terminalHost.getAttribute("aria-label"), "Interactive terminal");
  });

  
  it("starts, streams output from, stops and closes a disposable Terminal PTY session", async () => {
    const projectRoot = await mkdtemp(path.join(os.tmpdir(), "xyloraq-terminal-e2e-"));
    const projectName = "Xyloraq Terminal E2E " + Date.now();
    let projectId = null;

    try {
      const project = await invokeNativeCommand("create_project", {
        name: projectName,
        rootPath: projectRoot,
        instructions: "Temporary project used only by the Terminal lifecycle E2E.",
      });
      projectId = project.id;
      assert.ok(projectId, "Native project creation must return a project ID.");

      // Reload once so the normal workspace hydration path supplies the new
      // temporary project to TerminalWorkspace; no production UI state is mocked.
      await browser.refresh();
      const terminalNavigation = await $('button[aria-label="Terminal"]');
      await terminalNavigation.waitForClickable();
      await terminalNavigation.click();

      const projectSelect = await $(".terminal-toolbar .terminal-select-wrap select");
      await projectSelect.waitForDisplayed();
      await browser.waitUntil(async () => (
        await projectSelect.$(`option[value="${projectId}"]`).isExisting()
      ), {
        timeout: 15_000,
        timeoutMsg: "The freshly registered Terminal E2E project was not hydrated into the project selector.",
      });
      await projectSelect.selectByAttribute("value", projectId);

      const shellSelect = await $(".terminal-shell-select select");
      await shellSelect.selectByAttribute("value", "cmd");

      const terminalTitle = await $(".terminal-card-title strong");
      const startButton = await $(".terminal-toolbar").$("button=Start terminal");
      await startButton.waitForClickable();
      await startButton.click();

      await browser.waitUntil(async () => (await terminalTitle.getText()).includes("Command Prompt · running"), {
        timeout: 15_000,
        timeoutMsg: "The native Command Prompt PTY session did not enter the running state.",
      });

      const terminalHost = await $('.terminal-xterm-host[role="region"]');
      await terminalHost.click();
      // %RANDOM% is expanded by cmd.exe. The full numeric marker is therefore
      // produced by the child process rather than being present in typed input.
      await browser.keys("echo XYLORAQ_TERMINAL_E2E_%RANDOM%");
      await browser.keys("Enter");

      await browser.waitUntil(async () => (
        /XYLORAQ_TERMINAL_E2E_\d{1,5}/.test(await terminalHost.getText())
      ), {
        timeout: 10_000,
        timeoutMsg: "The PTY did not stream the deterministic echo output from cmd.exe.",
      });

      const stopButton = await $(".terminal-toolbar").$("button=Stop");
      await stopButton.waitForClickable();
      await stopButton.click();
      await browser.waitUntil(async () => (await terminalTitle.getText()).includes("Command Prompt · stopped"), {
        timeout: 15_000,
        timeoutMsg: "Stopping the Terminal session did not produce a stopped process state.",
      });

      const closeButton = await $(".terminal-toolbar").$("button=Close");
      await closeButton.waitForClickable();
      await closeButton.click();
      await browser.waitUntil(async () => (await terminalTitle.getText()) === "Terminal session", {
        timeout: 5_000,
        timeoutMsg: "Closing the stopped Terminal session did not clear the active session view.",
      });
    } finally {
      try {
        if (projectId) {
          // Native fallback cleanup protects the runner if a WebDriver assertion
          // fails after the shell starts or while the UI is changing pages.
          try {
            const sessions = await invokeNativeCommand("list_terminal_sessions", {});
            const projectSessions = sessions.filter((session) => session.projectId === projectId);

            for (const session of projectSessions) {
              if (session.status === "running") {
                await invokeNativeCommand("stop_terminal_session", { sessionId: session.sessionId });
              }
            }

            if (projectSessions.some((session) => session.status === "running")) {
              await browser.waitUntil(async () => {
                const current = await invokeNativeCommand("list_terminal_sessions", {});
                return current
                  .filter((session) => session.projectId === projectId)
                  .every((session) => session.status !== "running");
              }, {
                timeout: 15_000,
                timeoutMsg: "The disposable Terminal PTY did not stop during fallback cleanup.",
              });
            }

            const stoppedSessions = await invokeNativeCommand("list_terminal_sessions", {});
            for (const session of stoppedSessions.filter((item) => item.projectId === projectId && item.status !== "running")) {
              await invokeNativeCommand("close_terminal_session", { sessionId: session.sessionId });
            }
          } finally {
            await invokeNativeCommand("delete_project", { projectId }).catch(() => undefined);
          }
        }
      } finally {
        await rm(projectRoot, { recursive: true, force: true });
      }
    }
  });

  it("passes axe WCAG A/AA checks for the Tasks page without creating a task", async () => {
    const tasksNavigation = await $('button[aria-label="Tasks"]');
    await tasksNavigation.waitForClickable();
    await tasksNavigation.click();

    const tasksPage = await $(".secondary-page");
    await tasksPage.waitForDisplayed();
    await expectNoAxeViolations(".secondary-page", "Tasks page");

    const createTask = await $("button=New task");
    if (await createTask.isExisting()) {
      assert.equal(await createTask.getAttribute("aria-expanded"), "false");
      assert.equal(await createTask.getAttribute("aria-controls"), "agent-task-create-form");
      const createForm = await $("#agent-task-create-form");
      assert.equal(await createForm.isDisplayed(), false);

      await createTask.click();
      await browser.waitUntil(async () => (await createTask.getAttribute("aria-expanded")) === "true", {
        timeout: 5_000,
        timeoutMsg: "New task disclosure did not open.",
      });
      await createForm.waitForDisplayed();
      await browser.waitUntil(async () => await browser.execute(() => document.activeElement?.id === "agent-task-project"), {
        timeout: 5_000,
        timeoutMsg: "Opening the New task form did not focus its first required field.",
      });
      await expectNoAxeViolations("#agent-task-create-form", "Task creation form open");
      assert.equal(await createForm.$("button=Create task").isEnabled(), false, "Task creation must remain disabled until the required inputs are supplied.");
      await createForm.$("button=Cancel").click();
      await browser.waitUntil(async () => (await createTask.getAttribute("aria-expanded")) === "false", {
        timeout: 5_000,
        timeoutMsg: "Cancel did not close the New task disclosure.",
      });
      assert.equal(await createForm.isDisplayed(), false);
      await browser.waitUntil(async () => await browser.execute(() => document.activeElement?.getAttribute("aria-controls") === "agent-task-create-form"), {
        timeout: 5_000,
        timeoutMsg: "Closing the New task form did not restore focus to its trigger.",
      });
    }
  });

  it("keeps Computer Control disabled by default and passes its axe audit", async () => {
    const computerNavigation = await $('button[aria-label="Computer Control"]');
    await computerNavigation.waitForClickable();
    await computerNavigation.click();

    const computerPage = await $(".computer-page");
    await computerPage.waitForDisplayed();
    await expectNoAxeViolations(".computer-page", "Computer Control default state");

    const controlState = await $(".computer-control-state strong");
    assert.equal(await controlState.getText(), "Control disabled");

    const capture = await $(".computer-screen-card button");
    const prepare = await $("button=Prepare for approval");
    const inspect = await $("button=Inspect UI");
    assert.equal(await capture.isEnabled(), false);
    assert.equal(await prepare.isEnabled(), false);
    assert.equal(await inspect.isEnabled(), false);
    assert.equal(await $(".computer-empty-preview").isDisplayed(), true);
  });

  it("captures the desktop, redacts UIA values, approves one-time input and honors Emergency Stop", async function () {
    this.timeout(90_000);
    const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "xyloraq-computer-control-e2e-"));
    const readyPath = path.join(fixtureRoot, "target-ready.txt");
    const outputPath = path.join(fixtureRoot, "target-output.txt");
    const focusSignalPath = path.join(fixtureRoot, "focus-target.txt");
    const targetScript = path.resolve("tests/fixtures/computer-control-target.ps1");
    const privateMarker = "XYLORAQ_PRIVATE_INPUT_SHOULD_REDACT";
    const approvedMarker = "XYLORAQ_APPROVED_INPUT_" + Date.now();
    let fixtureProcess = null;
    let stopAttempted = false;

    try {
      fixtureProcess = spawn("powershell.exe", [
        "-NoProfile",
        "-NoLogo",
        "-STA",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        targetScript,
        "-ReadyPath",
        readyPath,
        "-OutputPath",
        outputPath,
        "-FocusSignalPath",
        focusSignalPath,
      ], { windowsHide: true, stdio: "ignore" });

      await browser.waitUntil(async () => {
        try {
          return (await readFile(readyPath, "utf8")) === "ready";
        } catch {
          return false;
        }
      }, {
        timeout: 20_000,
        interval: 200,
        timeoutMsg: "The disposable WinForms input target did not become ready.",
      });

      const computerNavigation = await $('button[aria-label="Computer Control"]');
      await computerNavigation.waitForClickable();
      await computerNavigation.click();
      const computerPage = await $(".computer-page");
      await computerPage.waitForDisplayed();

      let status = await invokeNativeCommand("computer_get_status", {});
      assert.equal(status.supported, true, "The manual native E2E is expected to run on Windows.");
      assert.equal(status.enabled, false, "Computer Control must start disabled.");
      const initialMouseRuntime = await invokeNativeCommand("computer_get_mouse_runtime_status", {});
      assert.equal(initialMouseRuntime.running, false, "Mouse Runtime must remain stopped while Computer Control is disabled.");
      assert.equal(initialMouseRuntime.queued, 0);
      assert.equal(initialMouseRuntime.active, 0);
      assert.deepEqual(initialMouseRuntime.queuedJobIds, []);
      await $("button=Enable control").click();
      await browser.waitUntil(async () => (
        (await $(".computer-control-state strong").getText()) === "Control enabled"
      ), {
        timeout: 10_000,
        timeoutMsg: "Computer Control did not enter its explicit enabled state.",
      });
      status = await invokeNativeCommand("computer_get_status", {});
      assert.equal(status.enabled, true);
      assert.equal(status.stopped, false);

      await $("button=Capture").click();
      const capture = await $('img[alt="Manually captured Windows desktop preview"]');
      await capture.waitForDisplayed({ timeout: 15_000 });
      const captureSource = await capture.getAttribute("src");
      assert.match(captureSource, /^data:image\/bmp;base64,/);

      await $("button=Inspect UI").click();
      await browser.waitUntil(async () => await $(".computer-tree-meta").isDisplayed(), {
        timeout: 15_000,
        timeoutMsg: "The Windows UI Automation tree did not appear.",
      });
      const snapshot = await invokeNativeCommand("computer_inspect_ui_tree", {
        expectedGeneration: status.generation,
      });
      assert.ok(snapshot.itemCount > 0, "UI Automation should enumerate the isolated WinForms target.");
      const redactedEdit = snapshot.items.find((item) => (
        item.valueHidden
        && (
          item.controlType.toLowerCase().includes("edit")
          || item.className.toLowerCase().includes(".edit")
        )
      ));
      assert.ok(redactedEdit, "Text-edit UIA nodes must be marked as valueHidden.");
      assert.equal(
        JSON.stringify(snapshot).includes(privateMarker),
        false,
        "The UI Automation snapshot must not reveal the disposable text box value.",
      );

      const actionSelect = await $(".computer-action-form select");
      await actionSelect.selectByAttribute("value", "typeText");
      const textInput = await $(".computer-action-form textarea");
      await textInput.setValue(approvedMarker);
      await $("button=Prepare for approval").click();
      const approvalCard = await $(".computer-approval-card");
      await approvalCard.waitForDisplayed();
      assert.equal(await approvalCard.$(".computer-approval-preview").getText(), approvedMarker);
      const actionId = await approvalCard.getAttribute("data-action-id");
      assert.ok(actionId, "The prepared action should expose its non-secret one-shot ID for E2E replay assertions.");

      // The target only takes focus after this signal. The UI click starts the
      // 2.5-second native handoff, allowing the disposable form to become the
      // foreground application before any keyboard input is dispatched.
      await writeFile(focusSignalPath, "focus", "utf8");
      await approvalCard.$("button=Approve & run once").click();

      await browser.waitUntil(async () => {
        try {
          return (await readFile(outputPath, "utf8")).endsWith(approvedMarker);
        } catch {
          return false;
        }
      }, {
        timeout: 15_000,
        interval: 200,
        timeoutMsg: "The approved text was not delivered to the isolated WinForms target.",
      });
      const resultCard = await $(".computer-result");
      await resultCard.waitForDisplayed();
      assert.match(await resultCard.getText(), /Input dispatched/);
      let mouseRuntime = await invokeNativeCommand("computer_get_mouse_runtime_status", {});
      await browser.waitUntil(async () => {
        mouseRuntime = await invokeNativeCommand("computer_get_mouse_runtime_status", {});
        return mouseRuntime.running
          && mouseRuntime.active === 0
          && mouseRuntime.queued === 0
          && mouseRuntime.completed >= 1
          && mouseRuntime.lastCompletedJobId !== null;
      }, {
        timeout: 5_000,
        timeoutMsg: "The approved input did not settle into a completed Mouse Runtime job.",
      });
      assert.equal(mouseRuntime.running, true, "An explicitly approved native input should start the independent Mouse Runtime worker.");
      assert.equal(mouseRuntime.active, 0, "The runtime should report no active job after the approved action resolves.");
      assert.equal(mouseRuntime.queued, 0);
      assert.ok(mouseRuntime.completed >= 1, "The runtime should record the completed, approved input job.");
      assert.ok(mouseRuntime.lastCompletedJobId, "The runtime should expose the completed job identifier.");
      await browser.waitUntil(async () => await $(".computer-runtime-live").isDisplayed(), {
        timeout: 5_000,
        timeoutMsg: "The Computer Control page did not reflect the live Mouse Runtime worker.",
      });
      await assert.rejects(
        () => invokeNativeCommand("computer_approve_action", { actionId }),
        /no longer pending|not pending|not available/i,
        "A consumed Computer Control approval must never be replayable.",
      );

      const statusBeforeStop = await invokeNativeCommand("computer_get_status", {});
      const pendingAction = await invokeNativeCommand("computer_prepare_action", {
        action: { kind: "pressKey", key: "ENTER" },
        expectedGeneration: statusBeforeStop.generation,
      });
      assert.ok(pendingAction.id);
      const pendingStatus = await invokeNativeCommand("computer_get_status", {});
      assert.equal(pendingStatus.pendingActions, 1);

      await $("button=Stop now").click();
      await browser.waitUntil(async () => {
        const next = await invokeNativeCommand("computer_get_status", {});
        return next.stopped && !next.enabled && next.pendingActions === 0;
      }, {
        timeout: 10_000,
        timeoutMsg: "Emergency Stop did not disable input and clear its pending approval.",
      });
      stopAttempted = true;
      const stoppedStatus = await invokeNativeCommand("computer_get_status", {});
      assert.equal(stoppedStatus.stopped, true);
      assert.equal(stoppedStatus.enabled, false);
      assert.equal(stoppedStatus.pendingActions, 0);
      mouseRuntime = await invokeNativeCommand("computer_get_mouse_runtime_status", {});
      assert.equal(mouseRuntime.running, false, "Emergency Stop must stop the Mouse Runtime worker.");
      assert.equal(mouseRuntime.queued, 0);
      assert.equal(mouseRuntime.active, 0);
      assert.deepEqual(mouseRuntime.queuedJobIds, []);
      await assert.rejects(
        () => invokeNativeCommand("computer_approve_action", { actionId: pendingAction.id }),
        /no longer pending|not pending|emergency-stopped/i,
        "Emergency Stop must invalidate every prepared input action.",
      );
      await assert.rejects(
        () => invokeNativeCommand("computer_capture_screen", {
          expectedGeneration: statusBeforeStop.generation,
        }),
        /changed state|emergency-stopped|disabled/i,
        "A stale capture request must not run after Emergency Stop.",
      );
      await browser.waitUntil(async () => (
        await $(".computer-empty-preview").isDisplayed()
        && !(await $('img[alt="Manually captured Windows desktop preview"]').isExisting())
      ), {
        timeout: 5_000,
        timeoutMsg: "Emergency Stop did not clear the in-memory desktop capture.",
      });
    } finally {
      try {
        if (!stopAttempted) {
          await invokeNativeCommand("computer_emergency_stop", {}).catch(() => undefined);
        }
      } finally {
        if (fixtureProcess && fixtureProcess.exitCode === null) fixtureProcess.kill();
        await rm(fixtureRoot, { recursive: true, force: true });
      }
    }
  });

  it("backs up, verifies, stages and cancels a disposable SQLite restore and checks Preview diagnostics", async function () {
    this.timeout(120_000);
    const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "xyloraq-database-e2e-"));
    const backupPath = path.join(fixtureRoot, "xyloraq-e2e-backup.sqlite3");
    const dialogHelper = path.resolve("tests/fixtures/complete-windows-file-dialog.ps1");

    function completeNativeFileDialog(title, targetPath) {
      execFileSync("powershell.exe", [
        "-NoProfile",
        "-NoLogo",
        "-STA",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        dialogHelper,
        "-DialogTitle",
        title,
        "-FilePath",
        targetPath,
      ], {
        windowsHide: true,
        stdio: "pipe",
        timeout: 25_000,
      });
    }

    try {
      const settingsButton = await $('button[aria-label="Local profile and settings"]');
      await settingsButton.waitForClickable();
      await settingsButton.click();
      const settingsPage = await $(".settings-layout");
      await settingsPage.waitForDisplayed();

      const diagnosticsPreview = await invokeNativeCommand("get_diagnostics_preview", {});
      assert.equal(diagnosticsPreview.releaseChannel, "preview");
      assert.equal(diagnosticsPreview.updaterConfigured, false);
      assert.equal(diagnosticsPreview.storage.integrityCheck, "not_run");
      assert.equal(diagnosticsPreview.providerConnectivity, "not_probed");
      assert.deepEqual(diagnosticsPreview.privacy, {
        userContentIncluded: false,
        credentialsIncluded: false,
        filesystemPathsIncluded: false,
        automaticUploadEnabled: false,
      });
      await assert.rejects(
        () => invokeNativeCommand("export_diagnostics", { confirmed: false }),
        /Explicit confirmation is required/,
        "Diagnostics export must reject an unconfirmed request before opening a file dialog.",
      );

      const updaterCheck = await $("button=Check for updates");
      assert.equal(await updaterCheck.isEnabled(), false, "Preview builds without signing configuration must not query the Stable update feed.");
      await $("button=Preview report").click();
      const previewCard = await $('[aria-label="Diagnostics report preview"]');
      await previewCard.waitForDisplayed();
      const previewJson = await previewCard.$("pre").getText();
      assert.match(previewJson, /"releaseChannel": "preview"/);
      assert.match(previewJson, /"integrityCheck": "not_run"/);
      assert.match(previewJson, /"providerConnectivity": "not_probed"/);
      assert.match(previewJson, /"automaticUploadEnabled": false/);
      await previewCard.$("button=Close preview").click();
      await previewCard.waitForDisplayed({ reverse: true });

      await $("button=Check integrity").click();
      await browser.waitUntil(async () => (
        await browser.execute(() => document.body.innerText.includes("Database integrity check passed"))
      ), {
        timeout: 20_000,
        timeoutMsg: "The live SQLite integrity check did not return a clean result on the disposable Windows runner.",
      });

      await $("button=Create backup").click();
      completeNativeFileDialog("Save Xyloraq database backup", backupPath);
      await browser.waitUntil(async () => (
        await browser.execute(() => document.body.innerText.includes("Database backup created and verified"))
      ), {
        timeout: 20_000,
        timeoutMsg: "The native backup flow did not report a verified database snapshot.",
      });
      const backupBytes = await readFile(backupPath);
      assert.equal(
        backupBytes.subarray(0, 16).toString("binary"),
        "SQLite format 3\u0000",
        "The backup destination must contain a standalone SQLite database.",
      );

      await $("button=Verify backup").click();
      completeNativeFileDialog("Verify a Xyloraq database backup", backupPath);
      await browser.waitUntil(async () => (
        await browser.execute(() => document.body.innerText.includes("Backup verification passed"))
      ), {
        timeout: 20_000,
        timeoutMsg: "The selected SQLite backup did not pass migration/integrity verification.",
      });

      await $("button=Restore backup").click();
      completeNativeFileDialog("Choose a verified Xyloraq database backup", backupPath);
      await browser.waitUntil(async () => (
        await browser.execute(() => document.body.innerText.includes("Restore staged successfully"))
      ), {
        timeout: 20_000,
        timeoutMsg: "The verified backup was not staged for next-start restore.",
      });
      const storage = await invokeNativeCommand("get_storage_status", {});
      const stagedPath = storage.databasePath + ".restore-pending.sqlite3";
      const stagedBytes = await readFile(stagedPath);
      assert.equal(
        stagedBytes.subarray(0, 16).toString("binary"),
        "SQLite format 3\u0000",
        "The staged restore must be a standalone SQLite snapshot before cancellation.",
      );

      await $("button=Cancel staged restore").click();
      await browser.waitUntil(async () => (
        await browser.execute(() => document.body.innerText.includes("staged database restore was cancelled"))
      ), {
        timeout: 15_000,
        timeoutMsg: "Cancel staged restore did not remove the pending restore candidate.",
      });
      await assert.rejects(
        () => readFile(stagedPath),
        { code: "ENOENT" },
        "Cancelling restore must remove the staged candidate without changing the active database.",
      );

      await $("button=Check integrity").click();
      await browser.waitUntil(async () => (
        await browser.execute(() => document.body.innerText.includes("Database integrity check passed"))
      ), {
        timeout: 20_000,
        timeoutMsg: "The active SQLite database did not remain valid after staging and cancelling restore.",
      });
    } finally {
      await invokeNativeCommand("cancel_staged_database_restore", {}).catch(() => undefined);
      await rm(fixtureRoot, { recursive: true, force: true });
    }
  });

  it("denies and executes one-shot Agent file approvals without replaying completed actions", async function () {
    this.timeout(120_000);
    const projectRoot = await mkdtemp(path.join(os.tmpdir(), "xyloraq-agent-approval-e2e-"));
    const projectName = "Xyloraq Agent Approval E2E " + Date.now();
    let projectId = null;
    const createdTaskIds = [];

    async function createFileApproval(title, fileName, content) {
      const task = await invokeNativeCommand("create_agent_task", {
        projectId,
        conversationId: null,
        title,
        goal: "Exercise a single explicitly reviewed file creation inside this disposable E2E project.",
        mode: "agent",
      });
      createdTaskIds.push(task.id);
      const step = await invokeNativeCommand("add_agent_step", {
        taskId: task.id,
        title: "Review one temporary file action",
        description: null,
      });
      const proposal = await invokeNativeCommand("propose_project_tool", {
        taskId: task.id,
        toolName: "workspace.create_file",
        argumentsJson: JSON.stringify({ path: fileName, content }),
      });
      assert.equal(proposal.requiresApproval, true);
      assert.equal(proposal.status, "awaiting_approval");
      assert.ok(proposal.approvalId);
      return { taskId: task.id, stepId: step.id, ...proposal };
    }

    async function findApprovalCard(fileName) {
      const cards = await $(".task-approval-card");
      for (const card of cards) {
        if ((await card.getText()).includes(fileName)) return card;
      }
      return null;
    }

    async function createFileUpdateApproval(title, fileName, content) {
      const task = await invokeNativeCommand("create_agent_task", {
        projectId,
        conversationId: null,
        title,
        goal: "Read the current file, then exercise one explicitly approved, hash-guarded replacement of that exact snapshot.",
        mode: "agent",
      });
      createdTaskIds.push(task.id);
      const step = await invokeNativeCommand("add_agent_step", {
        taskId: task.id,
        title: "Read and review one existing-file replacement",
        description: null,
      });
      const readProposal = await invokeNativeCommand("propose_project_tool", {
        taskId: task.id,
        toolName: "workspace.read_file",
        argumentsJson: JSON.stringify({ path: fileName }),
      });
      assert.equal(readProposal.requiresApproval, false);
      assert.equal(readProposal.status, "approved");
      const readExecution = await invokeNativeCommand("execute_project_tool", {
        executionId: readProposal.executionId,
      });
      assert.equal(readExecution.status, "succeeded");
      assert.equal(readExecution.result.relativePath, fileName);
      const expectedSha256 = readExecution.result.sha256;
      assert.equal(
        expectedSha256,
        createHash("sha256").update(readExecution.result.content, "utf8").digest("hex"),
        "The native read result must expose the SHA-256 of the exact UTF-8 file snapshot.",
      );
      const proposal = await invokeNativeCommand("propose_project_tool", {
        taskId: task.id,
        toolName: "workspace.update_file",
        argumentsJson: JSON.stringify({
          path: fileName,
          expectedSha256,
          content,
        }),
      });
      assert.equal(proposal.requiresApproval, true);
      assert.equal(proposal.status, "awaiting_approval");
      assert.ok(proposal.approvalId);
      return { taskId: task.id, stepId: step.id, expectedSha256, ...proposal };
    }

    try {
      const project = await invokeNativeCommand("create_project", {
        name: projectName,
        rootPath: projectRoot,
        instructions: "Disposable Agent approval E2E project; only test-named files may be created.",
      });
      projectId = project.id;
      assert.ok(projectId);
      await invokeNativeCommand("set_project_permissions", {
        projectId,
        readAccess: true,
        writeAccess: true,
      });

      await browser.refresh();
      const tasksNavigation = await $('button[aria-label="Tasks"]');
      await tasksNavigation.waitForClickable();
      await tasksNavigation.click();
      const tasksPage = await $(".secondary-page");
      await tasksPage.waitForDisplayed();

      const denied = await createFileApproval(
        "E2E denied file approval",
        "xyloraq-agent-denied.txt",
        "This file must never be created because the user denies the action.",
      );
      await $("button=Refresh").click();
      await browser.waitUntil(async () => Boolean(await findApprovalCard("xyloraq-agent-denied.txt")), {
        timeout: 10_000,
        timeoutMsg: "The pending Agent file-write approval was not shown in Tasks.",
      });
      const deniedCard = await findApprovalCard("xyloraq-agent-denied.txt");
      assert.match(await deniedCard.getText(), /Review exact action arguments/);
      await deniedCard.$("button=Deny").click();
      await browser.waitUntil(async () => {
        const pending = await invokeNativeCommand("list_pending_tool_approvals", {});
        return !pending.some((item) => item.id === denied.approvalId);
      }, {
        timeout: 10_000,
        timeoutMsg: "Deny did not remove the Agent approval from the pending queue.",
      });
      const deniedDetail = await invokeNativeCommand("load_agent_task", { taskId: denied.taskId });
      assert.equal(deniedDetail.toolExecutions.find((item) => item.id === denied.executionId)?.status, "denied");
      await assert.rejects(
        () => readFile(path.join(projectRoot, "xyloraq-agent-denied.txt"), "utf8"),
        /ENOENT/,
        "A denied Agent action must not create its target file.",
      );

      const approved = await createFileApproval(
        "E2E approved file action",
        "xyloraq-agent-approved.txt",
        "Created exactly once after the E2E user approval.",
      );
      await $("button=Refresh").click();
      await browser.waitUntil(async () => Boolean(await findApprovalCard("xyloraq-agent-approved.txt")), {
        timeout: 10_000,
        timeoutMsg: "The second Agent approval was not shown after refresh.",
      });
      const approvedCard = await findApprovalCard("xyloraq-agent-approved.txt");
      await approvedCard.$("button=Approve & run").click();

      const approvedFile = path.join(projectRoot, "xyloraq-agent-approved.txt");
      await browser.waitUntil(async () => {
        try {
          return (await readFile(approvedFile, "utf8")) === "Created exactly once after the E2E user approval.";
        } catch {
          return false;
        }
      }, {
        timeout: 15_000,
        timeoutMsg: "The approved Agent action did not create the expected disposable project file.",
      });

      const approvedDetail = await invokeNativeCommand("load_agent_task", { taskId: approved.taskId });
      assert.equal(approvedDetail.toolExecutions.find((item) => item.id === approved.executionId)?.status, "succeeded");
      await assert.rejects(
        () => invokeNativeCommand("execute_project_tool", { executionId: approved.executionId }),
        /Only an approved, not-yet-run tool execution can run/,
        "A completed Agent tool execution must not be replayable.",
      );
      await browser.waitUntil(async () => {
        const pending = await invokeNativeCommand("list_pending_tool_approvals", {});
        return !pending.some((item) => item.id === approved.approvalId);
      }, {
        timeout: 10_000,
        timeoutMsg: "The executed Agent approval remained pending.",
      });

      const originalContent = "Created exactly once after the E2E user approval.";
      const proposedContent = "Updated exactly once after a separate E2E review.";
      const updateApproval = await createFileUpdateApproval(
        "E2E approved existing-file update",
        "xyloraq-agent-approved.txt",
        proposedContent,
      );
      const expectedSha256 = updateApproval.expectedSha256;
      await $("button=Refresh").click();
      await browser.waitUntil(async () => Boolean(await findApprovalCard("xyloraq-agent-approved.txt")), {
        timeout: 10_000,
        timeoutMsg: "The existing-file update approval was not shown in Tasks.",
      });
      const updateCard = await findApprovalCard("xyloraq-agent-approved.txt");
      const previewToggle = await updateCard.$("summary=Preview current and proposed file contents");
      await previewToggle.click();
      const previewText = await updateCard.getText();
      assert.match(previewText, /Expected current SHA-256/);
      assert.match(previewText, /Bounded text diff/);
      assert.ok(previewText.includes("-" + originalContent));
      assert.ok(previewText.includes("+" + proposedContent));

      await updateCard.$("button=Approve & run").click();
      await browser.waitUntil(async () => {
        try {
          return (await readFile(approvedFile, "utf8")) === proposedContent;
        } catch {
          return false;
        }
      }, {
        timeout: 15_000,
        timeoutMsg: "The explicitly approved existing-file update did not replace the original contents.",
      });

      const updatedDetail = await invokeNativeCommand("load_agent_task", { taskId: updateApproval.taskId });
      const updateExecution = updatedDetail.toolExecutions.find((item) => item.id === updateApproval.executionId);
      assert.equal(updateExecution?.status, "succeeded");
      const updateResult = JSON.parse(updateExecution.resultJson);
      assert.equal(updateResult.updated, true);
      assert.equal(updateResult.previousSha256, expectedSha256);
      assert.equal(updateResult.sha256, createHash("sha256").update(proposedContent, "utf8").digest("hex"));
      await assert.rejects(
        () => invokeNativeCommand("execute_project_tool", { executionId: updateApproval.executionId }),
        /Only an approved, not-yet-run tool execution can run/,
        "A completed existing-file update must not be replayable.",
      );
      await browser.waitUntil(async () => {
        const pending = await invokeNativeCommand("list_pending_tool_approvals", {});
        return !pending.some((item) => item.id === updateApproval.approvalId);
      }, {
        timeout: 10_000,
        timeoutMsg: "The executed existing-file update approval remained pending.",
      });

      const staleFileName = "xyloraq-agent-stale.txt";
      const staleOriginalContent = "Snapshot read before a simulated external edit.";
      const externalReplacement = "External writer changed this file while approval was pending.";
      const staleProposedContent = "This Agent content must not replace the external writer's version.";
      await writeFile(path.join(projectRoot, staleFileName), staleOriginalContent, "utf8");
      const staleApproval = await createFileUpdateApproval(
        "E2E stale existing-file update",
        staleFileName,
        staleProposedContent,
      );
      await $("button=Refresh").click();
      await browser.waitUntil(async () => Boolean(await findApprovalCard(staleFileName)), {
        timeout: 10_000,
        timeoutMsg: "The stale-hash update approval was not shown in Tasks.",
      });
      await writeFile(path.join(projectRoot, staleFileName), externalReplacement, "utf8");
      const staleCard = await findApprovalCard(staleFileName);
      await staleCard.$("button=Approve & run").click();
      await browser.waitUntil(async () => {
        const detail = await invokeNativeCommand("load_agent_task", { taskId: staleApproval.taskId });
        return detail.toolExecutions.find((item) => item.id === staleApproval.executionId)?.status === "failed";
      }, {
        timeout: 15_000,
        timeoutMsg: "An update based on a stale SHA-256 was not rejected after the external file change.",
      });
      assert.equal(
        await readFile(path.join(projectRoot, staleFileName), "utf8"),
        externalReplacement,
        "A stale Agent proposal must not overwrite the newer external file contents.",
      );
      await browser.waitUntil(async () => {
        const pending = await invokeNativeCommand("list_pending_tool_approvals", {});
        return !pending.some((item) => item.id === staleApproval.approvalId);
      }, {
        timeout: 10_000,
        timeoutMsg: "The stale-hash approval was not removed after its failed execution.",
      });
    } finally {
      try {
        if (projectId) {
          const pending = await invokeNativeCommand("list_pending_tool_approvals", {}).catch(() => []);
          for (const approval of pending.filter((item) => createdTaskIds.includes(item.taskId))) {
            await invokeNativeCommand("decide_tool_approval", {
              approvalId: approval.id,
              approved: false,
            }).catch(() => undefined);
          }
          await invokeNativeCommand("delete_project", { projectId }).catch(() => undefined);
        }
      } finally {
        await rm(projectRoot, { recursive: true, force: true });
      }
    }
  });

  it("connects a local OpenAI-compatible provider, streams chat and reports a provider timeout", async function () {
    this.timeout(100_000);
    const mock = await createProviderMockServer();
    const accountLabel = "Xyloraq E2E Local Provider " + Date.now();
    let accountId = null;

    try {
      await $('button[aria-label="Accounts"]').click();
      const providerHub = await $(".provider-hub");
      await providerHub.waitForDisplayed();
      await browser.waitUntil(async () => (await providerHub.getAttribute("aria-busy")) === "false", {
        timeout: 15_000,
        timeoutMsg: "Provider account metadata did not finish loading.",
      });

      await $("#provider-select").selectByAttribute("value", "custom");
      await $("#provider-account-label").setValue(accountLabel);
      await $("#provider-base-url").setValue(mock.baseUrl);
      await $("#provider-api-key").setValue("xyloraq-e2e-local-provider-key");
      await $("button=Add provider account").click();

      await browser.waitUntil(async () => {
        const accounts = await invokeNativeCommand("list_provider_accounts", {});
        const account = accounts.find((item) => item.label === accountLabel && item.provider === "custom");
        if (!account?.credentialConfigured) return false;
        accountId = account.id;
        return true;
      }, {
        timeout: 15_000,
        timeoutMsg: "The local-only custom provider account was not stored in the Windows credential store.",
      });
      assert.ok(accountId);
      await browser.waitUntil(async () => await $("button=Test & refresh").isDisplayed(), {
        timeout: 10_000,
        timeoutMsg: "The saved local provider account did not expose Test & refresh.",
      });
      assert.ok(mock.getStats().authorizedRequests >= 1, "The mock endpoint must receive the configured bearer credential.");

      mock.setModelMode("timeout");
      await $("button=Test & refresh").click();
      await browser.waitUntil(async () => (
        await browser.execute(() => document.body.innerText.toLowerCase().includes("timeout"))
      ), {
        timeout: 55_000,
        interval: 500,
        timeoutMsg: "The 40-second provider model-catalog timeout was not surfaced to the Accounts UI.",
      });

      mock.setModelMode("success");
      await $("button=Test & refresh").click();
      await browser.waitUntil(async () => (
        await browser.execute(() => document.body.innerText.includes("loaded 1 models."))
      ), {
        timeout: 15_000,
        timeoutMsg: "The provider catalog did not recover after the timed-out request.",
      });

      await $('button[aria-label="New conversation"]').click();
      const modelSelector = await $('button[aria-label^="AI model:"]');
      await modelSelector.waitForClickable();
      await modelSelector.click();
      const modelOptions = await $$(".model-option");
      let localModelOption = null;
      for (const option of modelOptions) {
        if ((await option.getText()).includes("xyloraq-e2e-local-model")) {
          localModelOption = option;
          break;
        }
      }
      assert.ok(localModelOption, "The local model catalog entry must be selectable in Chat.");
      await localModelOption.click();

      const composer = await $('textarea[aria-label="Message Xyloraq"]');
      await composer.setValue("Check the local provider streaming path.");
      await $('button[aria-label="Send message"]').click();
      await browser.waitUntil(async () => (
        await browser.execute(() => document.body.innerText.includes("XYLORAQ_PROVIDER_STREAM_FIRST_"))
      ), {
        timeout: 15_000,
        timeoutMsg: "The local provider did not stream its first response chunk into Chat.",
      });
      assert.equal(
        await browser.execute(() => document.body.innerText.includes("XYLORAQ_PROVIDER_STREAM_FIRST_SECOND")),
        false,
        "The delayed second SSE chunk must not appear before the first-chunk assertion.",
      );
      await browser.waitUntil(async () => (
        await browser.execute(() => document.body.innerText.includes("XYLORAQ_PROVIDER_STREAM_FIRST_SECOND"))
      ), {
        timeout: 10_000,
        timeoutMsg: "The second provider SSE chunk was not appended to the assistant response.",
      });
      const stats = mock.getStats();
      assert.equal(stats.chatRequests, 1);
      assert.ok(stats.modelRequests >= 3);
      assert.ok(stats.authorizedRequests >= 4);
    } finally {
      try {
        const savedAccounts = await invokeNativeCommand("list_provider_accounts", {}).catch(() => []);
        const savedAccount = savedAccounts.find((item) => item.label === accountLabel && item.provider === "custom");
        const cleanupAccountId = accountId ?? savedAccount?.id;
        if (cleanupAccountId) {
          await invokeNativeCommand("remove_provider_account", {
            provider: "custom",
            accountId: cleanupAccountId,
          }).catch(() => undefined);
          await browser.refresh().catch(() => undefined);
        }
      } finally {
        await mock.close();
      }
    }
  });

  it("inspects a disposable Git project and approves a prepared project check explicitly", async () => {
    const projectRoot = await mkdtemp(path.join(os.tmpdir(), "xyloraq-terminal-checks-e2e-"));
    const projectName = "Xyloraq Terminal Checks E2E " + Date.now();
    let projectId = null;

    try {
      await writeFile(path.join(projectRoot, "package.json"), JSON.stringify({
        name: "xyloraq-terminal-checks-e2e",
        version: "1.0.0",
        private: true,
        scripts: {
          test: "node -e \"console.log('XYLORAQ_PREPARED_CHECK_E2E')\"",
        },
      }, null, 2), "utf8");
      const emptyGitTemplate = path.join(projectRoot, ".xyloraq-empty-git-template");
      await mkdir(emptyGitTemplate);
      execFileSync("git", ["init", `--template=${emptyGitTemplate}`], { cwd: projectRoot, stdio: "pipe" });
      await rm(emptyGitTemplate, { recursive: true, force: true });
      execFileSync("git", [
        "-c", "user.name=Xyloraq E2E",
        "-c", "user.email=xyloraq-e2e@example.invalid",
        "commit", "--allow-empty", "-m", "Disposable Xyloraq E2E fixture",
      ], { cwd: projectRoot, stdio: "pipe" });

      const project = await invokeNativeCommand("create_project", {
        name: projectName,
        rootPath: projectRoot,
        instructions: "Disposable Terminal E2E project with a harmless, locally authored npm test script.",
      });
      projectId = project.id;
      await browser.refresh();

      const terminalNavigation = await $('button[aria-label="Terminal"]');
      await terminalNavigation.waitForClickable();
      await terminalNavigation.click();
      const projectSelect = await $(".terminal-toolbar .terminal-select-wrap select");
      await browser.waitUntil(async () => await projectSelect.$(`option[value="${projectId}"]`).isExisting(), {
        timeout: 15_000,
        timeoutMsg: "The temporary Git project was not loaded by Terminal.",
      });
      await projectSelect.selectByAttribute("value", projectId);

      const gitCard = (await $$(".developer-tool-card"))[0];
      await gitCard.$("button=Status").click();
      await browser.waitUntil(async () => (
        await browser.execute(() => document.body.innerText.includes("git status"))
      ), { timeout: 10_000, timeoutMsg: "Read-only Git status did not return." });
      await gitCard.$("button=Diff").click();
      await browser.waitUntil(async () => (
        await browser.execute(() => document.body.innerText.includes("git diff"))
      ), { timeout: 10_000, timeoutMsg: "Read-only Git diff did not return." });
      await gitCard.$("button=Log").click();
      await browser.waitUntil(async () => (
        await browser.execute(() => document.body.innerText.includes("git log -8"))
      ), { timeout: 10_000, timeoutMsg: "Read-only Git log did not return." });

      const checkRow = await $(".developer-check-row");
      await checkRow.waitForDisplayed();
      assert.match(await checkRow.getText(), /Node\.js tests/);
      assert.match(await checkRow.getText(), /npm test/);
      await checkRow.$("button=Review & run").click();
      let approval = await $(".developer-approval-card");
      await approval.waitForDisplayed();
      assert.match(await approval.getText(), /npm test/);
      assert.match(await approval.getText(), /project-defined code/);
      await approval.$("button=Cancel").click();
      await approval.waitForDisplayed({ reverse: true });

      await checkRow.$("button=Review & run").click();
      approval = await $(".developer-approval-card");
      await approval.waitForDisplayed();
      await approval.$("button=Approve and run").click();
      await browser.waitUntil(async () => (
        await browser.execute(() => document.body.innerText.includes("XYLORAQ_PREPARED_CHECK_E2E"))
      ), {
        timeout: 60_000,
        timeoutMsg: "The explicitly approved disposable npm test check did not return its output marker.",
      });
      const result = await $(".developer-result-card");
      assert.match(await result.getText(), /Completed successfully/);
      assert.match(await result.getText(), /XYLORAQ_PREPARED_CHECK_E2E/);
    } finally {
      try {
        if (projectId) {
          await invokeNativeCommand("delete_project", { projectId }).catch(() => undefined);
        }
      } finally {
        await rm(projectRoot, { recursive: true, force: true });
      }
    }
  });

});

import assert from "node:assert/strict";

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

  it("opens Search Palette and dismisses it with Escape", async () => {
    const searchButton = await $('button[aria-label="Search"]');
    await searchButton.waitForClickable();
    await searchButton.click();

    const dialog = await $('section[role="dialog"][aria-label="Search Xyloraq"]');
    await dialog.waitForDisplayed();

    const input = await dialog.$(
      'input[aria-label="Search pages, projects, conversations and actions"]',
    );
    assert.equal(await dialog.getAttribute("aria-modal"), "true");
    assert.equal(
      await input.getAttribute("aria-label"),
      "Search pages, projects, conversations and actions",
    );

    await browser.keys("Escape");
    await dialog.waitForDisplayed({ reverse: true });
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
    assert.equal(await createProject.getAttribute("aria-expanded"), "true");
    assert.equal(await form.getAttribute("aria-labelledby"), "project-create-title");

    const cancel = await form.$("button=Cancel");
    await cancel.click();
    await form.waitForDisplayed({ reverse: true });
    assert.equal(await createProject.getAttribute("aria-expanded"), "false");
  });
});

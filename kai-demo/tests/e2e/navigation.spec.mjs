// Every page in both languages, the language choice, the greyed-out controls, and the Ask and Paste-a-note layers.
import { test, expect, open, go, label } from "./fixtures.mjs";
import { LABELS } from "../../labels.js";

const PAGES = ["home", "library", "review", "delta", "earnings", "semantics", "catalysts", "observations", "thesis", "skills"];

for (const lang of ["en", "zh-CN"]) {
  test(`every page in the menu renders, in ${lang}`, async ({ page }) => {
    await open(page, "home", lang);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    for (const id of PAGES) {
      await go(page, id);
      await expect(page.getByTestId(`nav-${id}`)).toHaveAttribute("aria-current", "page");
      await expect(page.getByTestId(`page-${id}`).locator("h1")).toHaveText(LABELS[lang][`page.${id}`]);
      await expect(page.getByTestId("error")).toHaveCount(0);
    }
  });
}

test("the language choice switches the page and is remembered", async ({ page }) => {
  await open(page, "home", "en");
  await Promise.all([page.waitForEvent("load"), page.getByTestId("lang").selectOption("zh-CN")]);
  await expect(page.locator("body")).toHaveAttribute("data-state", "ready");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await expect(page.getByTestId("nav-home")).toHaveText(LABELS["zh-CN"]["page.home"]);
  await page.goto("index.html#/review"); // no ?lang=: the choice is remembered
  await expect(page.locator("body")).toHaveAttribute("data-state", "ready");
  await expect(page.getByTestId("page-review").locator("h1")).toHaveText(LABELS["zh-CN"]["page.review"]);
});

test("each greyed-out control says what it waits for", async ({ page }) => {
  for (const id of ["home", "library", "delta", "earnings", "semantics"]) {
    await open(page, id);
    const soon = page.getByTestId("screen").locator('[aria-disabled="true"]');
    expect(await soon.count(), `${id} has greyed-out controls`).toBeGreaterThan(0);
    const first = soon.first();
    const description = await first.getAttribute("aria-description");
    expect(description).toMatch(new RegExp(`^${label("soon.toast").split("{what}")[0].replace(/[.*+?^$()|[\]\\]/g, "\\$&")}`));
    await first.click({ force: true }); // a person can click it; Playwright treats aria-disabled as disabled
    await expect(page.getByTestId("toast")).toHaveText(description);
    await expect(page.getByTestId("screen")).toHaveAttribute("data-page", id); // nothing navigated away
  }
});

test("every 'not in the API yet' box is a note", async ({ page }) => {
  await open(page, "semantics");
  const gaps = page.getByTestId("gap");
  expect(await gaps.count()).toBeGreaterThan(0);
  for (const g of await gaps.all()) await expect(g).toHaveAttribute("role", "note");
});

test("Ask opens and closes without sending anything", async ({ page }) => {
  await open(page, "home");
  const drawer = page.getByTestId("ask-drawer");
  await expect(drawer).toHaveAttribute("inert", "");
  await page.getByTestId("open-ask").click();
  await expect(drawer).not.toHaveAttribute("inert", "");
  await expect(page.getByTestId("ask-input")).toBeFocused();
  await expect(page.getByTestId("ask-log")).toHaveText(label("desktop.ask_hint"));
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveAttribute("inert", "");
});

test("Paste a note opens its dialog and closes without storing", async ({ page }) => {
  await open(page, "home");
  await page.getByTestId("open-note").click();
  await expect(page.getByTestId("note-dialog")).toBeVisible();
  await expect(page.locator("#note-heading")).toHaveText(label("nav.notes_new"));
  await expect(page.getByTestId("note-submit")).toHaveText(label("mobile.process"));
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("note-dialog")).toBeHidden();
});

test("with an empty SQLite library, group 2 asks for a coverage company", async ({ page }) => {
  for (const id of ["catalysts", "observations", "thesis"]) {
    await open(page, id);
    await expect(page.getByTestId("empty")).toHaveText(label("choose_company"));
  }
});

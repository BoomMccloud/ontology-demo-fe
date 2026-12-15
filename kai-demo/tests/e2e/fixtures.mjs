// Shared e2e helpers: open a page and wait until it is on screen, fail a test on any console error it didn't expect,
// read labels the way the page does, and reach the backend's test stack (tests/stack/backend.py).
import { test as base, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { LABELS } from "../../labels.js";
import { amountFormat } from "../../lib.js";

export { expect };
export const API = process.env.API_URL || "http://127.0.0.1:18700";

// A label as the page shows it, in either language.
export const label = (key, vars = {}, lang = "en") =>
  (LABELS[lang][key] ?? LABELS.en[key]).replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
export const amount = (v, lang = "en") => amountFormat(lang)(v);

// The test stack's backend helper, run in the backend's environment. Its stand-ins are marked as such in each test.
export function stack(...args) {
  const script = new URL("../../../tests/stack/backend.py", import.meta.url).pathname;
  const out = execFileSync("uv", ["run", "--quiet", "--project", process.env.ONTALPHA_BE_DIR, "python", script, ...args],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  return out.trim() ? JSON.parse(out) : null;
}
export const standIn = (description) => base.info().annotations.push({ type: "stand-in", description });

export const test = base.extend({
  // Console errors fail the test, except the ones a test says it expects (allowConsole).
  allowed: async ({}, use) => { await use([]); }, // a fresh list per test
  page: async ({ page, allowed }, use, info) => {
    const errors = [];
    page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", e => errors.push(String(e)));
    page.allowConsole = pattern => allowed.push(pattern);
    await use(page);
    const unexpected = errors.filter(e => !allowed.some(p => p.test(e)));
    if (info.status === info.expectedStatus) expect(unexpected, "console errors").toEqual([]);
  },
});

// Open a page of the Kai demo in a language and wait until it is on screen.
export async function open(page, id = "home", lang = "en") {
  await page.goto(`index.html?lang=${lang}#/${id}`);
  await ready(page, id);
}
export async function ready(page, id) {
  await expect(page.locator("body")).toHaveAttribute("data-state", "ready");
  if (id) await expect(page.getByTestId("screen")).toHaveAttribute("data-page", id);
}
// Go to a page through the left menu, as a person would.
export async function go(page, id) {
  await page.getByTestId(`nav-${id}`).click();
  await ready(page, id);
}
// The API's own view, for checks the page can't show.
export const apiGet = async (request, path) => (await request.get(`${API}${path}`)).json();
export const queueCount = async request => (await apiGet(request, "/v1/review-queue")).items.length;
export const reviewItem = (page, name) => page.getByTestId("review-item").filter({ hasText: name });

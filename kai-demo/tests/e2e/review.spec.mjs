// The Review queue over the seeded items (tests/stack/backend.py seed): Home's top five, the menu count, the kind
// filter, accept, discard in Chinese, and an item someone else decided meanwhile.
import { test, expect, open, ready, label, queueCount, reviewItem, API } from "./fixtures.mjs";

test.describe.serial("Review queue", () => {
  test("Home lists the first five pending items, the menu counts them all, and Home links to the queue", async ({ page, request }) => {
    const n = await queueCount(request);
    expect(n).toBeGreaterThan(5); // the seed queues six
    await open(page, "home");
    await expect(page.getByTestId("card-home-new-info").getByTestId("queue-row")).toHaveCount(5);
    await expect(page.getByTestId("queue-more")).toHaveText(label("home.more_in_queue", { count: n - 5 }));
    await expect(page.getByTestId("nav-review").getByTestId("nav-badge")).toHaveText(String(n));
    await page.getByTestId("home-go-review").click();
    await ready(page, "review");
    await expect(page.getByTestId("review-item")).toHaveCount(n);
  });

  test("the kind filter shows only that kind, and says which is on", async ({ page, request }) => {
    await open(page, "review");
    for (const kind of ["record", "classification"]) {
      await page.getByTestId(`review-kind-${kind}`).click();
      await ready(page, "review");
      await expect(page.getByTestId(`review-kind-${kind}`)).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByTestId("review-kind-all")).toHaveAttribute("aria-pressed", "false");
      const kinds = await page.getByTestId("review-item").evaluateAll(els => els.map(e => e.dataset.kind));
      expect(kinds.length).toBeGreaterThan(0);
      expect(new Set(kinds)).toEqual(new Set([kind]));
    }
    await page.getByTestId("review-kind-all").click();
    await ready(page, "review");
    await expect(page.getByTestId("review-item")).toHaveCount(await queueCount(request));
  });

  test("accepting a record writes it, and the item and its count leave", async ({ page, request }) => {
    const n = await queueCount(request);
    await open(page, "review");
    const optics = reviewItem(page, "Seed Optics Co (test)");
    await optics.getByTestId("reason").fill("Seen in the note (test)");
    const [res] = await Promise.all([
      page.waitForResponse(r => /\/v1\/review-queue\/[0-9a-f-]+\/accept$/.test(r.url())),
      optics.getByTestId("accept").click(),
    ]);
    expect((await res.json()).record_id).toMatch(/^[0-9a-f-]{36}$/);
    await expect(page.getByTestId("toast")).toHaveText(label("queue.accepted"));
    await expect(optics).toHaveCount(0);
    await expect(page.getByTestId("nav-review").getByTestId("nav-badge")).toHaveText(String(n - 1));
  });

  test("discarding a flagged record, in Chinese", async ({ page }) => {
    await open(page, "review", "zh-CN");
    const lens = reviewItem(page, "Seed Lens Co (test)");
    await expect(lens).toContainText(label("queue.needs_analyst", {}, "zh-CN"));
    await expect(lens.getByTestId("reason")).toHaveAttribute("placeholder", label("queue.reason", {}, "zh-CN"));
    await lens.getByTestId("reason").fill("不是笔记所指的公司（测试）");
    await lens.getByTestId("discard").click();
    await expect(page.getByTestId("toast")).toHaveText(label("queue.discarded", {}, "zh-CN"));
    await expect(lens).toHaveCount(0);
  });

  test("an item someone else decided meanwhile says so, and the list reloads", async ({ page, request }) => {
    page.allowConsole(/status of 409/);
    await open(page, "review");
    const stale = reviewItem(page, "Seed Stale Co (test)");
    const id = await stale.getAttribute("data-item");
    const elsewhere = await request.post(`${API}/v1/review-queue/${id}/discard`, { data: { reason: "decided elsewhere (test)" } });
    expect(elsewhere.status()).toBe(200);
    await stale.getByTestId("accept").click();
    await expect(page.getByTestId("toast")).toHaveText(label("queue_error.ALREADY_DECIDED"));
    await expect(stale).toHaveCount(0);
  });
});

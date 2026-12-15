// Journey 1: a note from intake to settled. The researcher stores a page, the models propose entities and a
// classification from it, the researcher reviews them, then settles what the note changed. Stages the backend can't
// serve yet are `fixme` tests that name what they wait for; they turn into real steps as the endpoints land.
import { test, expect, open, ready, label, stack, standIn, queueCount } from "./fixtures.mjs";

test.describe.serial("Journey 1: a note from intake to settled", () => {
  const title = `Journey note ${Date.now()} (test data)`;
  const content = "Journey Optics Co (test) doubled its lens orders.\n\nJourney Glass Co (test) may become a second supplier.";
  let sourceId = "";
  let proposed = {};
  const item = (page, id) => page.locator(`[data-testid="review-item"][data-item="${id}"]`);

  test("1. the researcher stores a new page in the library", async ({ page }) => {
    await open(page, "library");
    await page.getByTestId("intake-page").click();
    const dialog = page.getByTestId("note-dialog");
    await expect(dialog).toBeVisible();
    await expect(page.locator("#note-heading")).toHaveText(label("intake.page_h"));
    await page.getByTestId("note-title").fill(title);
    await page.getByTestId("note-content").fill(content);
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith("/v1/documents/ingest") && r.request().method() === "POST"),
      page.getByTestId("note-submit").click(),
    ]);
    expect(response.status()).toBe(202);
    sourceId = (await response.json()).source_id;
    await expect(page.getByTestId("note-status")).toHaveText(label("intake.stored", { count: 2 }));

    // Storing the same page again changes nothing: it is already the current version.
    await page.getByTestId("note-submit").click();
    await expect(page.getByTestId("note-status")).toHaveText(label("intake.unchanged"));
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("2. the new source waits to be classified", async ({ page }) => {
    await open(page, "review");
    await expect(page.locator(`[data-testid="unclassified-source"][data-source="${sourceId}"]`)).toContainText(title);
  });

  test("3. extraction proposes two entities and a classification from it", async ({ page, request }) => {
    standIn("The notes-extraction producer is the backend's next ledger. tests/stack/backend.py propose queues what it "
      + "would propose for this source, through the backend's own queue_item.");
    const before = await queueCount(request);
    proposed = stack("propose", sourceId);
    await open(page, "home");
    await expect(page.getByTestId("nav-review").getByTestId("nav-badge")).toHaveText(String(before + 3));
    await page.getByTestId("home-go-review").click();
    await ready(page, "review");
    for (const id of Object.values(proposed)) await expect(item(page, id)).toBeVisible();
  });

  test("4. the researcher accepts one entity and discards the flagged one", async ({ page }) => {
    await open(page, "review");
    await page.getByTestId("review-kind-record").click();
    await ready(page, "review");
    await expect(page.getByTestId("review-kind-record")).toHaveAttribute("aria-pressed", "true");
    await expect(item(page, proposed.classification)).toHaveCount(0);

    const optics = item(page, proposed.optics);
    await expect(optics).toContainText("Journey Optics Co (test)");
    await optics.getByTestId("reason").fill("Named in the note's first paragraph (test)");
    const [accepted] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith(`/v1/review-queue/${proposed.optics}/accept`)),
      optics.getByTestId("accept").click(),
    ]);
    expect(accepted.status()).toBe(200);
    expect((await accepted.json()).record_id).toMatch(/^[0-9a-f-]{36}$/);
    await expect(page.getByTestId("toast")).toHaveText(label("queue.accepted"));
    await expect(optics).toHaveCount(0);

    const glass = item(page, proposed.glass);
    await expect(glass).toContainText(label("queue.needs_analyst"));
    await glass.getByTestId("reason").fill("Not the supplier the note means (test)");
    await glass.getByTestId("discard").click();
    await expect(page.getByTestId("toast")).toHaveText(label("queue.discarded"));
    await expect(glass).toHaveCount(0);
  });

  test("5. the researcher classifies the source, and it stops waiting", async ({ page }) => {
    await open(page, "review");
    await page.getByTestId("review-kind-classification").click();
    await ready(page, "review");
    const classification = item(page, proposed.classification);
    await expect(classification).toHaveAttribute("data-kind", "classification");
    await classification.getByTestId("accept").click();
    await expect(page.getByTestId("toast")).toHaveText(label("queue.accepted"));
    await expect(classification).toHaveCount(0);
    await expect(page.locator(`[data-testid="unclassified-source"][data-source="${sourceId}"]`)).toHaveCount(0);
  });

  test.fixme("6. each proposal shows the paragraph it cites (needs span text in review items, or GET /v1/sources/{id})", async () => {
    // Review queue: each item shows its source's title and the cited paragraph, so the researcher can check it in place.
  });
  test.fixme("7. the accepted entity appears among the records (needs GET /v1/entities)", async () => {
    // Semantics › records, or the Library's source card: "Journey Optics Co (test)" with the note as its evidence.
  });
  test.fixme("8. Delta shows what the note changed against the house view (needs the Delta endpoints, step 1c)", async () => {
    // Delta › attribution: the new evidence on Journey Optics Co, and the view it supports or contradicts.
  });
  test.fixme("9. the researcher settles each difference, and it leaves Delta (needs a settle endpoint)", async () => {
    // Delta: accept or dismiss each difference with a reason; Home ③ open views drops it.
  });
});

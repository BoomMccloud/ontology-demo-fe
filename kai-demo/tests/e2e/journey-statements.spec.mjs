// Journey 2: financial statements from intake to settled. Statements are loaded, the reported numbers show, a
// restatement replaces a number, then the researcher sees what changed and settles what is outstanding. Stages the
// backend can't serve yet are `fixme` tests that name what they wait for.
//
// The data is the backend's recorded FMP fixture for a made-up company, ZZPF (fabricated values), loaded through the
// real pull, offline: A as the seed, then B (FY2026 Q3 revenue restated from 35.40B to 35.65B, filing date unchanged),
// then C (only a field off the metric list changes).
import { test, expect, open, label, amount, stack, standIn, apiGet } from "./fixtures.mjs";
import { rangeKey, decimal } from "../../lib.js";

// period is the API's half-open DateRange (end excluded); the page shows its first and last day.
const Q3 = { metric: "Revenue", period: "2026-04-01/2026-07-01", days: "2026-04-01 – 2026-06-30", filed: "2026-07-31" };
const Q3_CELL = `td[data-metric="${Q3.metric}"][data-period="${Q3.period}"]`;
const q3 = page => page.getByTestId("actuals").locator(Q3_CELL);
// The API's current Q3 revenue: its as_of is when the value became available (the filing date, or the pull for a
// restatement that kept its filing date), never earlier.
const apiQ3 = async request => (await apiGet(request, "/v1/financials")).companies.find(c => c.fmp_symbol === "ZZPF")
  .values.find(v => v.metric === Q3.metric && rangeKey(v.period) === Q3.period);

test.describe.serial("Journey 2: financial statements from intake to settled", () => {
  test("1. statements are loaded and the reported numbers show", async ({ page }) => {
    standIn("No page starts a pull yet: the seed ran the real FMP pull over recorded fixture A, offline.");
    await open(page, "earnings");
    await expect(page.getByTestId("earnings-company")).toHaveCount(0); // one company: no chips
    await expect(page.getByTestId("actuals")).toBeVisible();
    await expect(q3(page)).toHaveText(amount(35_400_000_000));
    await expect(q3(page)).toHaveAttribute("title", label("earnings.as_of", { date: Q3.filed }));
    await expect(page.getByTestId("actuals").locator("tr").filter({ has: page.locator(Q3_CELL) })).toContainText(Q3.days);
    await expect(page.locator(".tbl-cap")).toContainText("USD");
  });

  test("2. a restatement replaces the current value, dated when it became known, in both languages", async ({ page, request }) => {
    standIn("FMP restates FY2026 Q3 revenue: the real pull runs over recorded fixture B, offline.");
    stack("fmp", "b");
    const restated = await apiQ3(request);
    expect(decimal(restated.low)).toBe(35_650_000_000);
    const known = restated.as_of.slice(0, 10);
    expect(known > Q3.filed, "a restatement isn't backdated to the first filing").toBe(true);
    await open(page, "earnings");
    await expect(q3(page)).toHaveText(amount(35_650_000_000));
    await expect(q3(page)).toHaveAttribute("title", label("earnings.as_of", { date: known }));
    await open(page, "earnings", "zh-CN");
    await expect(q3(page)).toHaveText(amount(35_650_000_000, "zh-CN"));
    await expect(q3(page)).toHaveAttribute("title", label("earnings.as_of", { date: known }, "zh-CN"));
  });

  test("3. a pull that changes no listed metric changes nothing on the page", async ({ page }) => {
    // Every cell: its metric, period, value and the date it became available.
    const cells = page => page.locator('[data-testid="actuals"] td[data-metric]').evaluateAll(tds =>
      tds.map(td => [td.dataset.metric, td.dataset.period, td.textContent, td.title]));
    await open(page, "earnings");
    const before = await cells(page);
    expect(before.length).toBeGreaterThan(20);
    standIn("The real pull runs over recorded fixture C, offline.");
    stack("fmp", "c");
    await open(page, "earnings");
    expect(await cells(page)).toEqual(before);
  });

  test.fixme("4. the researcher starts a statement pull from the page (needs a pull job endpoint)", async () => {
    // Earnings: choose a company, pull its statements, and follow the job until the table updates.
  });
  test.fixme("5. Earnings shows how a number changed (needs vintage history in GET /v1/financials)", async () => {
    // Earnings ② a: FY2026 Q3 revenue shows 35.65B with its earlier vintage, 35.40B, and when each was recorded.
  });
  test.fixme("6. forecasts built on the old number show as changed (needs forecasts in the Postgres API)", async () => {
    // Observations and forecasts: a forecast for FY2026 Q3 revenue is marked as resting on a restated actual.
  });
  test.fixme("7. a held row waits for the researcher to place or dismiss (needs held rows in the API and a settle endpoint)", async () => {
    // Fixture A's FY2025 "Q4" row ends 2025-08-30, outside ZZPF's fiscal calendar, so the pull holds it. The researcher
    // places it in a period or dismisses it, with a reason, and it leaves the list.
  });
  test.fixme("8. questions the restatement raises are answered and leave Home (needs questions on the Postgres API, step 1c)", async () => {
    // Home ①: a question about the restated quarter; the researcher answers it in Catalysts, and Home drops it.
  });
});

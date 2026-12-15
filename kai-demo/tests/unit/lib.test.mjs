// Unit tests for the Kai demo's pure helpers (kai-demo/lib.js). Run: npm run test:unit
process.env.TZ = "Asia/Taipei"; // when() shows local time; these expectations are for UTC+8
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  esc, pickLang, translator, errorText, ApiError, apiError, errorLabelKey, when, shortType, fieldRows, stance, amountFormat,
  isoDate, rangeKey, rangeText, decimal, enumTail,
} from "../../lib.js";

test("esc escapes the five HTML characters and shows null as empty", () => {
  assert.equal(esc(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  assert.equal(esc(null), "");
  assert.equal(esc(0), "0");
});

test("pickLang: the address wins, then the last choice, then the browser", () => {
  const langs = ["en", "zh-CN"];
  assert.equal(pickLang({ asked: "zh-CN", remembered: "en", browser: "en-US" }, langs), "zh-CN");
  assert.equal(pickLang({ asked: "fr", remembered: "zh-CN", browser: "en-US" }, langs), "zh-CN");
  assert.equal(pickLang({ browser: "zh-TW" }, langs), "zh-CN");
  assert.equal(pickLang({ browser: "de-DE" }, langs), "en");
  assert.equal(pickLang({}, langs), "en");
});

test("translator falls back to English, then the key, and keeps unknown placeholders", () => {
  const t = translator({ en: { a: "Hello {name}", b: "Only English" }, "zh-CN": { a: "你好 {name}" } }, "zh-CN");
  assert.equal(t("a", { name: "Kai" }), "你好 Kai");
  assert.equal(t("b"), "Only English");
  assert.equal(t("missing.key"), "missing.key");
  assert.equal(t("a"), "你好 {name}");
  assert.equal(t("a", { name: 0 }), "你好 0");
});

test("errorText reads both API error shapes", () => {
  assert.equal(errorText({ error: { code: "NOT_FOUND", message: "No item" } }), "No item");
  assert.equal(errorText({ detail: "Bad note" }), "Bad note");
  assert.equal(errorText({ detail: [{ msg: "x" }] }), "");
  assert.equal(errorText(undefined), "");
});

test("apiError keeps the status and the /v1 code, and falls back when the body says nothing", () => {
  const e = apiError(409, { error: { code: "ALREADY_DECIDED", message: "Review item x already has a decision" } }, "fallback");
  assert.ok(e instanceof ApiError && e instanceof Error);
  assert.equal(e.status, 409);
  assert.equal(e.code, "ALREADY_DECIDED");
  assert.equal(e.message, "Review item x already has a decision");
  const bare = apiError(500, {}, "Could not save");
  assert.equal(bare.message, "Could not save");
  assert.equal(bare.code, "");
  assert.equal(apiError(502, null).message, "502");
});

test("errorLabelKey names a label only when the action has its own words for that code", () => {
  const labels = { en: { "queue_error.ALREADY_DECIDED": "Someone else decided it." } };
  assert.equal(errorLabelKey(new ApiError("m", 409, "ALREADY_DECIDED"), labels, "queue_error"), "queue_error.ALREADY_DECIDED");
  assert.equal(errorLabelKey(new ApiError("m", 409, "ALREADY_DECIDED"), labels, "intake_error"), "");
  assert.equal(errorLabelKey(new ApiError("m", 500, "REVIEW_WRITE_FAILED"), labels, "queue_error"), "");
  assert.equal(errorLabelKey(new Error("plain"), labels, "queue_error"), "");
});

test("when shows an API moment in local time and leaves anything else as it came", () => {
  assert.equal(when("2026-12-15T11:42:53.242515+00:00"), "2026-12-15 19:42");
  assert.equal(when("2026-12-31T20:05:00Z"), "2027-01-01 04:05");
  assert.equal(when("not a date"), "not a date");
  assert.equal(when(null), "");
  assert.equal(when(""), "");
});

test("shortType drops the package", () => {
  assert.equal(shortType("ontalpha.ontology.v1.Entity"), "Entity");
  assert.equal(shortType(""), "");
  assert.equal(shortType(undefined), "");
});

test("fieldRows flattens nested fields by path and joins lists", () => {
  assert.deepEqual(fieldRows({ canonical_name: "Demo", period: { start: "2026-01-01", end: "2026-03-31" }, tags: ["a", "b"], spans: [{ id: 1 }] }), [
    ["canonical_name", "Demo"], ["period.start", "2026-01-01"], ["period.end", "2026-03-31"], ["tags", "a, b"], ["spans", '{"id":1}'],
  ]);
  assert.deepEqual(fieldRows(null), []);
  assert.deepEqual(fieldRows({ flag: false, n: 0 }), [["flag", false], ["n", 0]]);
});

test("stance maps the API's words to a direction", () => {
  assert.equal(stance("positive"), "up");
  assert.equal(stance("supports"), "up");
  assert.equal(stance("neutral"), "mixed");
  assert.equal(stance("negative"), "down");
  assert.equal(stance(""), "");
});

test("amountFormat is compact from a million up, in the reader's language", () => {
  assert.equal(amountFormat("en")(35_400_000_000), "35.4B");
  assert.equal(amountFormat("en")(35_650_000_000), "35.65B");
  assert.equal(amountFormat("en")(2.5), "2.5");
  assert.equal(amountFormat("en")(-1_200_000), "-1.2M");
  assert.equal(amountFormat("zh-CN")(35_400_000_000), "354亿");
});

test("isoDate and rangeKey keep the API's CalendarDate and half-open DateRange", () => {
  assert.equal(isoDate({ year: 2026, month: 4, day: 1 }), "2026-04-01");
  assert.equal(isoDate(undefined), "");
  assert.equal(rangeKey({ start: { year: 2026, month: 4, day: 1 }, end: { year: 2026, month: 7, day: 1 } }), "2026-04-01/2026-07-01");
  assert.equal(rangeKey(null), "");
});

test("rangeText shows a DateRange's first and last day, across month, year and leap-day ends", () => {
  const r = (s, e) => ({ start: { year: s[0], month: s[1], day: s[2] }, end: e && { year: e[0], month: e[1], day: e[2] } });
  assert.equal(rangeText(r([2026, 4, 1], [2026, 7, 1])), "2026-04-01 – 2026-06-30");
  assert.equal(rangeText(r([2025, 10, 1], [2026, 1, 1])), "2025-10-01 – 2025-12-31");
  assert.equal(rangeText(r([2028, 2, 1], [2028, 3, 1])), "2028-02-01 – 2028-02-29");
  assert.equal(rangeText(r([2026, 4, 1], null)), "2026-04-01 –");
  assert.equal(rangeText(undefined), "");
});

test("decimal reads a Decimal's string value; enumTail drops the enum's prefix", () => {
  assert.equal(decimal({ value: "35650000000" }), 35_650_000_000);
  assert.equal(decimal({ value: "-12.5" }), -12.5);
  assert.equal(decimal({}), null);
  assert.equal(decimal(undefined), null);
  assert.equal(enumTail("CURRENCY_USD", "CURRENCY"), "USD");
  assert.equal(enumTail("USD", "CURRENCY"), "USD");
  assert.equal(enumTail(undefined, "CURRENCY"), "");
});

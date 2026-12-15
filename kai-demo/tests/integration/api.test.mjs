// Integration tests: the backend endpoints the Kai demo calls answer with the fields and errors the page reads, over a
// freshly seeded test database (tests/stack/backend.py seed). They check the contract the page depends on, not the
// backend's rules. Run: npm run test:integration
import { test } from "node:test";
import assert from "node:assert/strict";

const API = process.env.API_URL || "http://127.0.0.1:18700";
const ORIGIN = process.env.FE_ORIGIN || "http://127.0.0.1:18701";
const get = async path => { const r = await fetch(`${API}${path}`); return { status: r.status, body: await r.json(), headers: r.headers }; };
const post = async (path, body) => {
  const r = await fetch(`${API}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const isMoment = s => typeof s === "string" && !Number.isNaN(Date.parse(s)) && /[+-]\d\d:\d\d$|Z$/.test(s);
const named = (items, name) => items.find(i => i.message?.canonical_name === name);

test("the API lets the front end's origin read it (CORS)", async () => {
  const r = await fetch(`${API}/v1/review-queue`, { headers: { Origin: ORIGIN } });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("access-control-allow-origin"), ORIGIN);
});

test("review queue: each item has what the Review queue page and Home show", async () => {
  const { status, body } = await get("/v1/review-queue");
  assert.equal(status, 200);
  assert.ok(Array.isArray(body.items) && body.items.length >= 6, `${body.items?.length} items`);
  for (const it of body.items) {
    assert.match(it.item_id, /^[0-9a-f-]{36}$/);
    assert.ok(["REVIEW_ITEM_KIND_RECORD", "REVIEW_ITEM_KIND_CLASSIFICATION"].includes(it.kind), it.kind);
    assert.match(it.message_type, /^ontalpha\.ontology\.v1\.\w+$/);
    assert.equal(typeof it.message, "object");
    assert.equal(typeof it.proposed_by, "string");
    assert.ok(isMoment(it.recorded_at), `recorded_at ${it.recorded_at} has no UTC offset`);
    assert.equal(typeof it.needs_analyst, it.needs_analyst === undefined ? "undefined" : "boolean");
  }
  const optics = named(body.items, "Seed Optics Co (test)");
  assert.equal(optics.source_title, "Seed note A (test data)"); // each item names its source
  const lens = named(body.items, "Seed Lens Co (test)");
  assert.equal(lens.needs_analyst, true);
  assert.ok(lens.analyst_reason);
});

test("review queue: the kind filter returns only that kind", async () => {
  for (const kind of ["REVIEW_ITEM_KIND_RECORD", "REVIEW_ITEM_KIND_CLASSIFICATION"]) {
    const { body } = await get(`/v1/review-queue?kind=${kind}`);
    assert.ok(body.items.length > 0, kind);
    assert.ok(body.items.every(i => i.kind === kind), kind);
  }
});

test("review queue: unclassified sources carry an id, a title and a moment", async () => {
  const { body } = await get("/v1/review-queue?unclassified=true");
  assert.ok(body.unclassified_sources.length >= 2);
  for (const s of body.unclassified_sources) {
    assert.match(s.source_id, /^[0-9a-f-]{36}$/);
    assert.equal(typeof s.title, "string");
    assert.ok(isMoment(s.recorded_at));
  }
});

test("intake: a new note is stored with its paragraph count; the same note again is unchanged", async () => {
  const note = { title: `Integration note ${Date.now()} (test data)`, content: "First paragraph (test).\n\nSecond paragraph (test)." };
  const first = await post("/v1/documents/ingest", note);
  assert.equal(first.status, 202);
  assert.equal(first.body.state, "stored");
  assert.equal(first.body.span_count, 2);
  assert.match(first.body.source_id, /^[0-9a-f-]{36}$/);
  const again = await post("/v1/documents/ingest", note);
  assert.equal(again.body.state, "unchanged");
  assert.equal(again.body.source_id, first.body.source_id);
  const { body } = await get("/v1/review-queue?unclassified=true");
  assert.ok(body.unclassified_sources.some(s => s.source_id === first.body.source_id), "the new note waits to be classified");
});

test("decide: accept writes the record; a second decision is refused with ALREADY_DECIDED", async () => {
  const { body } = await get("/v1/review-queue");
  const optics = named(body.items, "Seed Optics Co (test)");
  const accepted = await post(`/v1/review-queue/${optics.item_id}/accept`, { reason: "integration test" });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.action, "CHANGE_ACTION_ACCEPT");
  assert.match(accepted.body.record_id, /^[0-9a-f-]{36}$/);
  assert.equal(accepted.body.item_id, optics.item_id);
  const twice = await post(`/v1/review-queue/${optics.item_id}/discard`, {});
  assert.equal(twice.status, 409);
  assert.equal(twice.body.error.code, "ALREADY_DECIDED");
  assert.equal(typeof twice.body.error.message, "string");
  const after = await get("/v1/review-queue");
  assert.ok(!after.body.items.some(i => i.item_id === optics.item_id), "a decided item leaves the queue");
});

test("decide: discard writes no record; an unknown item is NOT_FOUND", async () => {
  const { body } = await get("/v1/review-queue");
  const glass = named(body.items, "Seed Glass Co (test)");
  const discarded = await post(`/v1/review-queue/${glass.item_id}/discard`, {});
  assert.equal(discarded.status, 200);
  assert.equal(discarded.body.action, "CHANGE_ACTION_DISCARD");
  assert.equal(discarded.body.record_id, undefined);
  const unknown = await post("/v1/review-queue/00000000-0000-4000-8000-000000000000/accept", {});
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.error.code, "NOT_FOUND");
});

test("decide: accepting a classification takes its source off the unclassified list", async () => {
  const { body } = await get("/v1/review-queue?kind=REVIEW_ITEM_KIND_CLASSIFICATION");
  const item = body.items[0];
  const accepted = await post(`/v1/review-queue/${item.item_id}/accept`, {});
  assert.equal(accepted.status, 200);
  const { body: after } = await get("/v1/review-queue?unclassified=true");
  assert.ok(!after.unclassified_sources.some(s => s.source_id === item.source_id));
});

test("financials: each value has what the Earnings table shows", async () => {
  const { status, body } = await get("/v1/financials");
  assert.equal(status, 200);
  const zzpf = body.companies.find(c => c.fmp_symbol === "ZZPF");
  assert.ok(zzpf, "the seeded fixture company");
  assert.match(zzpf.id, /^[0-9a-f-]{36}$/);
  assert.equal(typeof zzpf.name, "string");
  // Proto JSON: a DateRange of CalendarDates (end excluded), Decimals as strings, the currency as its enum name.
  const isDate = d => Number.isInteger(d?.year) && Number.isInteger(d?.month) && Number.isInteger(d?.day);
  for (const v of zzpf.values) {
    assert.equal(typeof v.metric, "string");
    assert.ok(isDate(v.period.start) && isDate(v.period.end), JSON.stringify(v.period));
    assert.match(v.low.value, /^-?\d+(\.\d+)?$/);
    assert.match(v.high.value, /^-?\d+(\.\d+)?$/);
    assert.match(v.currency, /^CURRENCY_[A-Z]{3}$/);
    assert.ok(isMoment(v.as_of));
  }
  const q3 = zzpf.values.find(v => v.metric === "Revenue" && v.fiscal_period === "FY2026 Q3");
  assert.deepEqual(q3.period, { start: { year: 2026, month: 4, day: 1 }, end: { year: 2026, month: 7, day: 1 } });
  assert.equal(q3.low.value, "35400000000");
  assert.equal(q3.currency, "CURRENCY_USD");
  assert.equal(q3.as_of.slice(0, 10), "2026-07-31");
});

test("home and coverage: the chrome's fields are there, empty with an empty SQLite library", async () => {
  const home = await get("/api/home");
  assert.equal(home.status, 200);
  for (const key of ["pm_choices", "changed", "upcoming"]) assert.ok(Array.isArray(home.body[key]), key);
  assert.match(home.body.today, /^\d{4}-\d{2}-\d{2}$/);
  const coverage = await get("/api/coverage");
  assert.equal(coverage.status, 200);
  assert.ok(Array.isArray(coverage.body.companies));
});

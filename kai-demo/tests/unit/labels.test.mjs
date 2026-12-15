// Every label the Kai demo uses exists in English and in Simplified Chinese (its own wording, not the English
// fallback), with the same {placeholders}. Run: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LABELS, LANGS } from "../../labels.js";

const read = f => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
const app = read("app.js"), html = read("index.html");

// Label keys the code names: every dotted lowercase string literal (localStorage keys excepted), the labels
// index.html names, and the families app.js builds from a variable.
function usedKeys() {
  const keys = new Set();
  for (const m of app.matchAll(/"([a-z][a-z0-9_]*\.[a-zA-Z0-9_.]+)"/g)) if (!m[1].startsWith("ontalpha.") && !m[1].endsWith(".js")) keys.add(m[1]);
  for (const m of html.matchAll(/data-(?:aria-)?label="([^"]+)"/g)) keys.add(m[1]);
  const pages = [...app.matchAll(/\{ id: "([a-z]+)", group:/g)].map(m => m[1]);
  assert.ok(pages.length >= 10, "PAGES not found in app.js");
  const families = {
    page: pages, "queue.kinds": ["all", "record", "classification"], "queue.kind": ["record", "classification"],
    delta: ["attr", "narrative", "catalyst", "watch", "files"], "delta.kpi": ["attr", "narrative", "catalyst", "watch"],
    "earnings.win": ["1d", "7d", "30d", "60d"],
  };
  for (const [family, names] of Object.entries(families)) for (const n of names) keys.add(family.includes(".") ? `${family}_${n}` : `${family}.${n}`);
  return [...keys];
}
const placeholders = s => [...String(s).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();

test("the languages are English and Simplified Chinese", () => {
  assert.deepEqual(LANGS, ["en", "zh-CN"]);
});

test("every label the code uses exists in both languages", () => {
  const keys = usedKeys();
  assert.ok(keys.length > 150, `only ${keys.length} keys found: the scan is broken`);
  for (const lang of LANGS) {
    const missing = keys.filter(k => !(k in LABELS[lang]));
    assert.deepEqual(missing, [], `${lang} lacks ${missing.join(", ")}`);
  }
});

test("both languages have the same placeholders in every label", () => {
  const differ = Object.keys(LABELS.en).filter(k => k in LABELS["zh-CN"])
    .filter(k => placeholders(LABELS.en[k]).join() !== placeholders(LABELS["zh-CN"][k]).join());
  assert.deepEqual(differ, []);
});

test("no label is empty", () => {
  for (const lang of LANGS) {
    const blank = Object.entries(LABELS[lang]).filter(([, v]) => !String(v).trim()).map(([k]) => k);
    assert.deepEqual(blank, [], `${lang}: ${blank.join(", ")}`);
  }
});

test("each error code the review queue explains has words in both languages", () => {
  for (const code of ["ALREADY_DECIDED", "NOT_FOUND"]) {
    for (const lang of LANGS) assert.ok(LABELS[lang][`queue_error.${code}`], `${lang} queue_error.${code}`);
  }
});

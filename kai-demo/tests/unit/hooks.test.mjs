// The DOM hooks kai-demo/WORKFLOWS.md promises to tests and agents exist in the markup, so the contract can't drift
// from the page. Run: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = f => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
const app = read("app.js"), html = read("index.html"), doc = read("WORKFLOWS.md");
const markup = app + html;

// The "Test ids" table: each row's first cell lists ids in backticks; a pattern such as nav-<page> stands for a family.
const table = doc.slice(doc.indexOf("### Test ids"));
const rows = table.split("\n").filter(l => l.startsWith("| `") && !l.startsWith("| `data-testid`"));

test("the doc lists test ids", () => {
  assert.ok(rows.length >= 20, `found ${rows.length} rows`);
});

test("every listed test id is in the markup", () => {
  const missing = [];
  for (const row of rows) {
    const [first, second] = row.split(/\s\|\s/).slice(0, 2).map(c => c.replace(/^\|\s*/, ""));
    for (const [, id] of first.matchAll(/`([^`]+)`/g)) {
      if (id.includes("<")) {
        const prefix = id.slice(0, id.indexOf("<"));
        if (!markup.includes(`data-testid="${prefix}\${`)) missing.push(id);
      } else if (!markup.includes(`data-testid="${id}"`)) {
        missing.push(id);
      }
    }
    // card-<name>: each fixed name the row lists is passed to card().
    if (first.includes("card-<name>")) {
      for (const [, name] of second.matchAll(/`([a-z-]+)`/g)) if (!app.includes(`"${name}")`)) missing.push(`card-${name}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("the page says when it is ready and which page is on screen", () => {
  assert.match(html, /<body data-state="loading">/);
  assert.match(app, /document\.body\.dataset\.state = "ready"/);
  assert.match(app, /screenEl\.dataset\.page = state\.page/);
});

test("greyed-out controls describe what they wait for, and chips say whether they are on", () => {
  assert.match(app, /setAttribute\("aria-description"/);
  assert.match(app, /setAttribute\("aria-pressed"/);
});

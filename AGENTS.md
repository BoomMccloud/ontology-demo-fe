# Ontalpha front end: agent instructions

See `README.md` for how to run it.

Each design is its own app in its own folder (`mobile/`, `kai-demo/`). A
change to one design stays in its folder. Designs share only `config.js` and
`shared/labels.js`, and never import from each other.

## Invariants

- Everything on screen is a value the backend API returned, or a fixed label.
  Never add facts to the page from memory, the web or imagination, and never
  type data into the HTML.
- Keep each record's `id` from the API. Links and actions use it.
- The backend owns every domain rule: thesis kind, group and whose dot, what
  changed, what is coming up, questions, differences. The app displays them and
  doesn't recompute them. If a screen needs something the API doesn't return,
  stop and say which endpoint or field is missing. Don't derive it here.
- Writes go only through the backend's write endpoints: its job endpoints
  (`POST /api/...`), note intake (`POST /v1/documents/ingest`) and the review
  queue's accept and discard (`POST /v1/review-queue/{id}/accept|discard`). The app
  never writes anything else.
- Leave out empty fields and show empty states.
- Shared labels live in `shared/labels.js`; a design may add its own in its
  folder. Copy new ones from the backend's `src/stock_ontology/locales/en.json`
  instead of inventing wording.
- The Kai demo's visual rules and tokens are in `kai-demo/DESIGN.md`. Style it only with the tokens
  in `kai-demo/style.css`, never raw values; a missing value is added to DESIGN.md first.
- The Kai demo keeps the DOM hooks in `kai-demo/WORKFLOWS.md` (`data-testid`, `body[data-state]`,
  `#screen[data-page]`, record ids, ARIA). A new control or region gets a test id there and in the markup;
  tests and agents select by those, never by visible text or CSS class.
- The Kai demo shows English and Simplified Chinese (`kai-demo/labels.js`).
  Add every new label in both. Copy Chinese from the backend's `locales/zh.json`
  where it has the key, else follow Kai R0 v2's own Chinese wording.
- `legacy/` is a frozen reference copy. Don't edit it or run it from here.

## Checks

- Kai demo: `npm test` runs its unit, integration and e2e tests against the
  real backend over a fresh test database (`tests/README.md`). A change to a
  page keeps them green; a new workflow gets a step in `kai-demo/WORKFLOWS.md`
  and an e2e test, and a stage the backend can't serve yet is a `fixme` test
  naming the endpoint it waits for.
- Mobile: no tests yet. Run the backend and this app together (see
  `README.md`), open Home, Coverage and a company with theses, with and
  without a PM chosen, and confirm the console shows no errors.

A change to `config.js` or `shared/` needs both designs checked.

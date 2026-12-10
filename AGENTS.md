# Ontalpha front end: agent instructions

See `README.md` for how to run it.

## Invariants

- Everything on screen is a value the backend API returned, or a fixed label.
  Never add facts to the page from memory, the web or imagination, and never
  type data into the HTML.
- Keep each record's `id` from the API. Links and actions use it.
- The backend owns every domain rule: thesis kind, group and whose dot, what
  changed, what is coming up, questions, differences. The app displays them and
  doesn't recompute them. If a screen needs something the API doesn't return,
  stop and say which endpoint or field is missing. Don't derive it here.
- Writes go only through the backend's job endpoints (`POST /api/...`). The app
  never writes anything else.
- Leave out empty fields and show empty states.
- Labels live in `src/labels.js`. Copy new ones from the backend's
  `src/stock_ontology/locales/en.json` instead of inventing wording.
- `legacy/` is a frozen reference copy. Don't edit it or run it from here.

## Checks

No build or test runner yet. Check a change by running the backend and this
app together (see `README.md`). Then open Home, Coverage and a company with
theses, with and without a PM chosen, and confirm the console shows no errors.

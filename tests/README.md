# Tests

The Kai demo has three layers of tests. The page needs no build step; the tests need Node 22, the backend checkout
(for integration and e2e), and Playwright (`npm install`, once).

| Layer | What it checks | Where | Needs |
| --- | --- | --- | --- |
| Unit | The pure helpers (`kai-demo/lib.js`), every label in both languages, and the DOM hooks `kai-demo/WORKFLOWS.md` promises | `kai-demo/tests/unit/` | Node only |
| Integration | The backend endpoints the page calls answer with the fields and errors it reads | `kai-demo/tests/integration/` | the test stack |
| End to end | The user workflows in a headless browser, including the two journeys in `kai-demo/WORKFLOWS.md` | `kai-demo/tests/e2e/` | the test stack and Playwright |

## Run them

```bash
npm install
```

```bash
npm run test:unit
```

```bash
ONTOLOGY_TEST_DATABASE_URL=… npm test
```

`npm test` runs all three layers; `npm run test:integration` and `npm run test:e2e` run one. Arguments after `--` go
to the layer's runner, e.g. `npm run test:e2e -- review.spec`. Logs, the e2e report and failure traces land in
`test-results/` (ignored by git).

## The test stack

`tests/stack/run.sh` starts everything the integration and e2e layers need, and stops it after:

1. Drops and recreates the database `ontalpha_fe_test` on the Postgres server that `ONTOLOGY_TEST_DATABASE_URL` names
   (a local Postgres 17 + pgvector admin login, the same variable the backend's tests use), and creates the ontology
   schema in it with `stock-ontology pg-init`. Nothing else on that server is touched.
2. Starts the backend's API on port 18700 over that database and an empty SQLite library, from an empty folder so no
   developer `.env` is read; IAM is off, so the workspace is `dev_user`.
3. Seeds it (`tests/stack/backend.py seed`): two notes through `POST /v1/documents/ingest`, six review items through
   the backend's own `queue_item`, and the backend's recorded FMP fixture for a made-up company, ZZPF, through the real
   pull with an offline transport. Every value is fabricated and marked "(test)".
4. Serves this repository on port 18701 with `config.js` pointing at that API (`tests/stack/serve.mjs`).

The database is reset and seeded again before each layer, so the layers never see each other's writes.

| Variable | Default |
| --- | --- |
| `ONTOLOGY_TEST_DATABASE_URL` | none: required for integration and e2e |
| `ONTALPHA_BE_DIR` | `../stock_ontology` |
| `API_PORT`, `FE_PORT` | `18700`, `18701` |

## Stand-ins

Two steps of the journeys have no backend yet. The tests stand in for them with the backend's own code, and mark each
use with a `stand-in` annotation in the report:

- `backend.py propose SOURCE` queues what the notes-extraction producer would propose for a source.
- `backend.py fmp a|b|c` runs the FMP pull over the recorded fixtures (B restates FY2026 Q3 revenue; C changes nothing
  listed), because no page starts a pull yet.

Stages the backend can't serve at all are `fixme` tests that name the endpoint they wait for.

## Writing tests

- Find elements by the hooks in `kai-demo/WORKFLOWS.md` (`data-testid`, `data-page`, `data-item`, roles), never by
  visible text or CSS class. Wait for `body[data-state="ready"]` (the `open`, `go` and `ready` helpers do).
- Compare text with the labels the page uses (`label()` in `kai-demo/tests/e2e/fixtures.mjs`), so a test holds in both
  languages and through wording changes.
- A console error fails an e2e test unless the test expects it (`page.allowConsole(/…/)`).
- Expected values come from the seed, the fixtures or the API, never from what the page happened to show.

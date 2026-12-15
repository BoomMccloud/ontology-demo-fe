# Ontalpha front end

Ontalpha's front-end designs. Each design is its own static app in its own
folder, and all of them read everything from the Ontalpha backend's JSON API.
None holds data or runs domain rules of its own.

| Design | Folder | Open |
| --- | --- | --- |
| Mobile | `mobile/` | <http://127.0.0.1:5173/mobile/> |
| Kai demo: the researcher desktop workbench from the client's mockup, Kai R0 v2 | `kai-demo/` | <http://127.0.0.1:5173/kai-demo/> |

The root `index.html` links to each one.

## Mobile

| Screen | Reads |
| --- | --- |
| Home | `GET /api/home?pm=` |
| Coverage | `GET /api/coverage?pm=` |
| Company, and its Theses, Market consensus, What changed, Coming up and Notes screens | `GET /api/companies/{id}?pm=` |
| Add a note (New button) | `POST /api/notes`, then `GET /api/jobs/{job_id}` until it finishes |

Thesis detail, the note reader and answering a question aren't in the API yet.
Tapping them says so. The backend no longer serves pages of its own.

## Kai demo

Kai R0 v2's top bar and left menu, for one researcher who is also the PM.
Group 1 follows Kai's researcher pages plus a Review queue, and reads the
Postgres ontology (`/v1`). Home and group 2 still read the SQLite API (`/api`).
`kai-demo/api-needs.md` lists what each page needs from the backend.

It speaks English and Simplified Chinese: pick one in the top bar, or open it
with `?lang=zh-CN` or `?lang=en`. The choice is remembered. Values from the
API, such as metric names, show as the API returns them.

| Page | Reads |
| --- | --- |
| Home | `GET /api/home?pm=`, in Kai's sections ① to ⑤; ② also lists the first five items of `GET /v1/review-queue`; meetings, PM tasks, open disagreements, skills and feedback are greyed-out placeholders |
| Review queue | `GET /v1/review-queue` (with `?kind=` for the filter) and `?unclassified=true`; Accept and Discard post to `/v1/review-queue/{id}/accept` and `/discard` with an optional reason |
| Source library, Delta | New page, Upload (`.md` or `.txt`, read in the browser) and Delta's Import store a note with `POST /v1/documents/ingest`; the pending count comes from `GET /v1/review-queue`; the source list, folders and differences wait for their endpoints |
| Semantics | Nothing yet: Kai's sections, each naming the `/v1` endpoint it waits for (steps 1b and 1c) |
| Menu badge on Review queue | the number of items in `GET /v1/review-queue` |
| Earnings | `GET /v1/financials` for section a's reported actuals; the calendar and sections b–d wait for their endpoints |
| Catalysts, Observations and forecasts, Thesis | `GET /api/home?pm=` and `GET /api/companies/{id}?pm=` for the coverage company chosen in the left menu |
| Coverage chips | `GET /api/coverage?pm=` |
| Ask | `POST /api/chat` |
| Paste a note | `POST /api/notes`, then `GET /api/jobs/{job_id}` until it finishes |

Skills, and parts of the other pages, need records or endpoints the API
doesn't have yet. Each says what is missing. Kai's controls that can't work
yet are greyed out; clicking one says what it waits for.

## Run it

1. Start the backend (the `stock_ontology` repo) and allow this app's address:

   ```bash
   CORS_ORIGINS=http://127.0.0.1:5173 uv run stock-ontology serve --host 127.0.0.1 --port 8000
   ```

   For the demo data, also set `TEAM_PMS='Ana Ruiz, Ben Cho'` and
   `ONTOLOGY_TODAY=2026-12-08`, and pass `--db` and `--data-dir`. Add a note
   also needs the backend's worker running.

2. Serve this folder:

   ```bash
   python3 -m http.server 5173 --bind 127.0.0.1
   ```

3. Open <http://127.0.0.1:5173> and choose a design.

`config.js` holds the backend address (`apiBase`). The backend's
`CORS_ORIGINS` must list the exact origin this app is served from, so
`localhost` and `127.0.0.1` count as different addresses.

## Layout

- `index.html`: links to each design.
- `config.js`: the backend address, shared by every design.
- `shared/labels.js`: fixed English labels shared by every design, copied from the backend's `locales/en.json`.
- `mobile/`: the mobile design. `app.js` holds its screens, routing
  (`#/home`, `#/coverage`, `#/company/{id}[/theses|market|changed|coming|notes]`) and sheets; `style.css` its look
  (from the backend's `mobile.css`).
- `kai-demo/`: the Kai demo. `app.js` holds its pages and routing (`#/home`, `#/library`, `#/review`, …);
  `lib.js` its pure helpers; `labels.js` its own labels on top of the shared ones; `style.css` the mockup's look.
  `WORKFLOWS.md` maps the user workflows across its pages and the DOM hooks tests and agents use; `tests/` holds
  its unit, integration and e2e tests.
- `tests/`: how to run the tests, and the stack that runs them against the real backend (`tests/README.md`).
- `legacy/`: the backend's old server-rendered front end, kept for reference. See `legacy/README.md`.

A new design gets its own folder with its own `index.html`, loading `../config.js` and importing
`../shared/labels.js`. Designs don't import from each other.
- `legacy/`: the backend's old server-rendered front end, kept for reference. See `legacy/README.md`.

There's no build step. The pages have no dependencies; the tests use Node 22 and Playwright (`npm install`).

## Tests

Unit, integration and end-to-end tests cover the Kai demo; `tests/README.md` says how to run them. The
integration and e2e tests run against the real backend over a fresh test database.

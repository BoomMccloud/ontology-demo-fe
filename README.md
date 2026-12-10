# Ontalpha front end

The mobile app for Ontalpha. It is a static page that reads everything from the
Ontalpha backend's JSON API. It holds no data and runs no domain rules of its own.

| Screen | Reads |
| --- | --- |
| Home | `GET /api/home?pm=` |
| Coverage | `GET /api/coverage?pm=` |
| Company, and its Theses, Market consensus, What changed, Coming up and Notes screens | `GET /api/companies/{id}?pm=` |
| Add a note (New button) | `POST /api/notes`, then `GET /api/jobs/{job_id}` until it finishes |

Thesis detail, the note reader and answering a question aren't in the API yet.
Tapping them says so. The backend no longer serves pages of its own.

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

3. Open <http://127.0.0.1:5173>.

`config.js` holds the backend address (`apiBase`). The backend's
`CORS_ORIGINS` must list the exact origin this app is served from, so
`localhost` and `127.0.0.1` count as different addresses.

## Layout

- `index.html`, `config.js`: the page and the backend address.
- `src/app.js`: screens, routing (`#/home`, `#/coverage`, `#/company/{id}[/theses|market|changed|coming|notes]`), sheets.
- `src/labels.js`: fixed English labels, copied from the backend's `locales/en.json`.
- `src/style.css`: the mobile design (from the backend's `mobile.css`).
- `legacy/`: the backend's old server-rendered front end, kept for reference. See `legacy/README.md`.

There's no build step and no dependencies.

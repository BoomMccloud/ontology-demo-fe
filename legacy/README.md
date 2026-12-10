# Legacy front end (reference only)

A frozen copy of the Ontalpha backend's old front end, taken from
`stock_ontology` commit `37d6d95`. It doesn't run here. Its pages are rendered
on the server in Python and call the backend's services directly, not the
JSON API.

| Folder | What it was |
| --- | --- |
| `web/` | `src/stock_ontology/web/`: the desktop library (research, notes, ontology, search, Clippy chat), the server-rendered mobile company page (`/m`), the JSON API routes, templates, CSS and JS |
| `prototypes/` | The HTML mockups (`mobile-company.html`, `ontolog.html`, `ontolog-signal.html`), their exported data files, the scripts that exported them, and the journey docs |
| `docs/` | `web.md` (what each screen reads) and `library-ia-principles.md` |

The data files in `prototypes/` (`*-data.js`) are exports of simulated demo
records, not real data.

Port what's useful into `src/`, reading through the API. The backend still
serves these pages until the new app covers them.

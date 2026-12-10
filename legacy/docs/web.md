# Web app

A FastAPI app with a 1990s library-style UI over the graph and a Clippy chat
that talks to the agent. Its database connections are read-only. It imports
services, never storage. It can add a pasted file under `ONTOLOGY_DATA_DIR`,
and it submits Process and corrections as worker jobs.

Every choice on screen comes from the graph contract. Each button or edit maps to
one ontology relation, registry enum or claim connection
([claims.md](claims.md)) with fixed endpoints and fixed values. A screen never
invents a choice, renames a value or rephrases what an answer writes. What each
screen reads is under [What each screen reads](#what-each-screen-reads).

## Files

The web layer is a shell plus one package per user-facing module. Each module
package holds `routes.py` (a `build_router(shell)` factory returning an
`APIRouter`) and, where it builds pages, `views.py` (its view models). Modules
render through the shell and share helpers only through `web/shared.py`, never
by importing another module's private code. Research imports
`build_search_filter_options` from Search because its overview embeds the
search bar. Screen rules live in the read service `services/screens.py`, which
any module may call: Research's view models import the rules they share from
it, and `/m` and the JSON API render it.

- `src/stock_ontology/web/app.py`: `create_app(settings, llm=None, *, note_actions=False)`.
  It builds the `WebShell`, includes the six module routers and the API router, and keeps the
  shell-level routes: `/set-language`, `POST /api/language`, and `/api/health`.
- `src/stock_ontology/web/shell.py`: `WebShell`, the per-app object every
  router receives. It resolves the request language, opens the read-only graph,
  loads the optional registry, and renders templates (`render` resolves
  navigation for every desktop page). `render_mobile` renders the `/m` pages from
  `web/mobile/templates/` with the `t` helper and the language, and no desktop
  navigation. It also holds `HTTP_STATUS` for typed service errors.
- `src/stock_ontology/web/shared.py`: view helpers used by more than one module:
  `build_rail_context`, `format_facet_value`, `format_facet_pairs`,
  `resolve_result_href`, and `format_source_citation` (with the note title
  extraction it needs).
- `src/stock_ontology/web/research/`: `/`, `/companies`, `/themes`,
  `/entity/{id}`, `/theme/{id}`, `/thesis/{id}`, and `POST /api/claims`. `views.py` turns graph results into template
  contexts. The entity page context holds only frozen presentation models
  (`EntityHeader`, `ConsensusSummary`, `EventRow`, `ViewRow`, `ThemeLinkRow`,
  `RelatedEntityRow`, `ObservationGroup`, and so on) and prepared label/value pairs, so its
  templates never read `facets`. Its Numbers section shows every Observation by
  metric and period, newest period first, with its kind, stored value, words and
  source, and calculates nothing. The theme page context does the same with
  `ThemeHeader`, `ThemeCompanyRow` (with its `ExposureNote`s and
  `ThemeEvidenceItem`s), `EventRow` and `ViewRow`. The theme page also lists
  the theme's theses (`ThesisLinkRow`: company, status, reason, `new_evidence`
  and `CatalystRow`s), the thesis form's `CompanyOption`s, and titles its
  stated-exposure list "Mentioned in Notes"; a row no thesis names is marked a
  suggested candidate (`ThemeCompanyRow.suggested`). The thesis page
  (`build_thesis_context`, `thesis.html`) holds a `ThesisHeader` (its one
  company, status, reason, and the kinds of New evidence on it once settled), its
  own `EvidenceRow`s, its `ForecastRow`s (each forecast's `PredictionTest`, the
  stored test and every actual Observation for its metric, company, period and
  currency, each with words and source, compared with nothing; its grade
  `followed`; `gradable` once its period has ended on a Watching thesis that isn't archived; and the
  catalysts that drive it), and its `CatalystRow`s: the event verdict, the matched
  event, the label worked out from records (`past_due`), its trigger, and the
  actions and records its state offers. The add-catalyst form asks which of the
  thesis's forecasts the catalyst drives, and offers a trigger test on the metrics
  `observations.measurable` gives for the company (`TestChoices`), or none. The company page lists
  its theses as `CompanyThesisRow`s with their owner, their catalysts and counted evidence for, against and forecasts graded, its House view as `HouseViewCount`s, and each record linked to a market thesis of its active market version as a `ConsensusEvidenceRow` (one per record and polarity) with its `ConsensusEvidenceLink`s to our theses. The labels are the data
  contract's fixed words, in every language. Home (`build_home_context`, `partials/home_claims.html`) adds,
  read only, Needs review (`HomeEventGroup`s of `HomeQuestion`s, then date questions), New evidence
  (`NewEvidenceRow`s with `NewEvidenceTarget`s and a rumor's `RumorLink`s) and Coming up (`ComingUpRow`s) over
  Watching theses that aren't archived. Pages and the worker's Did not occur check use the day `Settings.current_day()` gives:
  `ONTOLOGY_TODAY` (demo and test data only, reported by `/api/health` as `today`), else the real UTC day.
- `src/stock_ontology/web/search/`: `/search`. `build_search_results` shapes the
  shared search ([search.md](search.md)) into the search page's best-match card
  and sections; `build_search_filter_options` builds the filter choices and
  `build_active_filters` the applied-filter chips.
- `src/stock_ontology/web/notes/`: `/catalog`, `/notes/new`, and the `/api/notes*`
  routes. Job status, `/api/jobs/{job_id}`, is a shell route in `app.py` that
  Notes and Ontology both poll. `views.py` is the raw notes browser and
  XSS-safe Markdown rendering. Note paths go through the search module's
  `resolve_safe_note_path`. The note page (`?file=`) hands its reader partial
  one frozen `NoteDetail` (with `NoteCompanyChip`, `NoteAuthorChip` and
  `NoteLink`s), built by `_note_detail`. The reader shows the current ontology
  extraction above the source, with when a logged note was ingested and, when one
  is stored, its publish date, below any changed or missing notice. A note with no ingestion log entry shows **Not
  processed** and can be processed on demand; any other note is final. The
  reader and every catalog list mark one whose file changed or is missing
  (`data-note-state`).
  The reader also shows the state of the note's latest job (`data-job-state`),
  never its suggestion job.
  Note discovery and status come from `services.notes.scan_notes`, which also
  lists each logged note whose file is gone.
- `src/stock_ontology/web/ontology/`: `/ontology` and its model, registry, and
  audit tabs.
- `src/stock_ontology/web/mobile/`: the mobile web app, `/m/company/{id}`, with its
  own `templates/` and `web/static/mobile.css` and `mobile.js`. It renders the read
  service's Company screen (`services.screens.company`) through Research's public
  `build_mobile_company_context`. Its one write is saving a note from the Capture
  sheet. One response holds the company screen, its See all screens, the What
  changed sheets and the Capture sheet. `mobile.js` switches screens, filters and
  sorts the theses (All leaves archived theses out), opens a sheet, and hides a swiped suggestion with Undo, all on
  the client. The bottom bar is Home, Coverage, a center New (pen icon), Notes and
  Review. New opens a sheet with three choices for the company: add a note, ask,
  and add a thesis. **Add a note** opens the Capture sheet, a title and the note's
  text. **Process** posts them to `POST /api/notes`, the desktop paste route, which
  saves the note and queues its processing job, and the sheet follows that job and
  shows Processing, Processed or a failure. `mobile.js` posts and polls only through
  `StockEditor` (`editor.js`, which the page loads first), so the save and its job
  are the only requests the mobile page makes. The sheet sends the page's company as `company_id`, so
  the note is that company's primary note (`POST /api/notes` refuses an id that isn't a company, and
  `note save --company` does the same). Ask and Add a thesis are inert, and the other slots are disabled until their
  screens exist. Link and Dismiss in a sheet are inert too.
- `src/stock_ontology/web/api/`: the JSON read API for the screens, `GET /api/home`,
  `GET /api/coverage` and `GET /api/companies/{id}`, each with an optional `?pm=`. Each
  route renders the read service `services/screens.py` (`home`, `coverage`, `company`)
  and adds no rule of its own. Every value keeps the `id` of the record it comes from,
  a missing value is left out and an empty list stays `[]`. Its Pydantic response
  models publish the contract in `/openapi.json`. `today` is `Settings.current_day()`,
  the question labels follow the request language, and an unknown company is 404. It
  writes nothing and queues no job.
- `src/stock_ontology/services/screens.py`: the read service. It owns the screens'
  rules: the House view, forecast conflicts, the question a catalyst raises (the
  thesis page offers its answers from the same flags), Home's questions, New
  evidence and Coming up, and the Company, Home and Coverage screens. It returns
  frozen rows, reads a read-only `GraphStore`, and never imports the web layer.
- `src/stock_ontology/web/clippy/`: the chat dock's `POST /api/chat` and
  `/api/chat/reset`, and the `/ask` redirect. Chat history is kept per router,
  capped at 50 sessions.
- `src/stock_ontology/web/navigation.py`: the navigation registry. Every desktop HTML
  route maps to a workflow (top nav: Research, Notes, Ontology), an owning section
  (left nav), an archetype (`page` or `component`), and a breadcrumb trail.
  `WebShell.render` resolves it for every page, so templates never set navigation
  state themselves. `/m` routes have their own bottom bar and are not in it.
- Pasted notes are saved by `services.notes.save_pasted_note` in `_general/`.
  It writes a hidden temp file and publishes it with a hard link, so a note is
  never partial or overwritten. The paste route then queues the note's
  processing job and returns 201 `{"file", "job_id"}`.
- `src/stock_ontology/web/templates/` and `src/stock_ontology/web/static/`.

## Routes

Pages: `/`, `/companies`, `/themes`, `/entity/{id}`, `/theme/{id}`, `/thesis/{id}`, `/search`,
`/catalog`, `/notes/new`, `/ontology`, and the mobile `/m/company/{id}` (`?pm=<name>` chooses the PM).
`/ask` redirects to `/` with the Clippy
dock open and the page context carried. The Clippy dock is on every desktop page.

`/notes/new` posts JSON `{title, content}` to `POST /api/notes`, which returns
201 `{"file": "_general/<date>_<slug>.md", "job_id": ...}`. The reader uses
`POST /api/notes/process`, `/api/notes/relink`, and `/api/notes/relationship`.
The relationship table also uses `/api/notes/relationship/add` and
`/api/notes/relationship/delete` for confirmed note-scoped changes.
The entity list uses `/api/notes/entity/add` and `/api/notes/entity/delete`.
It attaches existing entities and removes membership and incident edges for the
selected note. The canonical entity stays in the ontology.
Each of these routes returns 202 `{"file", "job_id", "state"}` once the job is
submitted (404 for an unknown note, 503 without note actions); validation
happens in the job. `GET /api/jobs/{job_id}` reports the job, and the reader
polls it until the job succeeds, fails, or is waiting to retry. `serve` enables
these routes (`note_actions=True`). Corrections update the selected note's
links in the shared graph. These writes use the local demo's
shared account and require an access control layer before non-local hosting.

The theme page adds theses: one statement and one sentiment for one or more
companies, one thesis per company, each a Draft. The thesis page moves a Draft to Watching once it has a forecast,
and until then shows what it needs instead of the Watch form; it archives or unarchives it,
rewords, settles, reopens or removes it, adds, grades or removes a forecast, adds a catalyst that drives one or more of its forecasts, with a
trigger test if the PM gives one, or removes a Waiting one, matches an event or marks a past due one Did not
occur, and links and removes evidence. A form
renders only in a state that allows it, and the job checks the answer again.
`claims.js` posts JSON `{kind, params}` to `POST /api/claims`,
which submits it through `ProcessingService.submit_claim` and returns 202
`{"job_id", "state"}` (422 for a refused write, 503 without note actions), then
polls `/api/jobs/{job_id}`. The forms render only when note actions are enabled.
A suggested candidate on the theme page links to the theme page's thesis form
with the company preselected (`/theme/{id}?company=<id>#add-thesis`).

`/ontology` can review source-backed person or relationship edits when note
actions are enabled. Its correction endpoints bind the selected processed
note, graph values, and replacement fields to a short-lived review. Confirm
queues a worker correction. The worker checks the exact review and source
revision again within its transaction. Adding a relationship from a record
requires that the selected note already supports that record through extraction
membership, the node's source, or a sourced incident edge.
The review binds the supporting association and the worker rechecks it.

A theme's `stage` is changed through Registry editing. Company and theme Registry editing requires `serve --registry-actions` on a
literal loopback address. The web process checks the loopback peer and exact
Host and Origin before every review or confirmation. Forwarded requests are
refused. Publication and application have separate confirmations. Application
can use only a completed worker preview for an outstanding browser record edit.
The existing CLI can review and confirm a full registry proposal or rollout.

`/search` shows the functional results first: a best-match card, then
sections for entities and themes, items connected through relationships,
events and views, and note passages, each labeled with why it matched. The
Clippy dock behaves as on every other page: it floats in the lower right and
can be minimized. `clippy.js` moves the search note into the dock, opens the
dock, sends the search word to `/api/chat` once per word, and shows a failed
state if the run fails. Every page shares one chat session.

The advanced-search options come from `build_search_filter_options`: node
types from `search.NODE_TYPES`, every enum from `vocab.py`, and relations from
the registry the app loads. No value observed in the DB is offered; only the
connected-entity options are DB instances. Subtype and status options are
`<node_type>:<value>`. Without a registry file the relation select is hidden.

A new desktop HTML route must be added to `NAV_ROUTES` in `navigation.py`; a `/m`
route is not. `tests/test_web_navigation.py` fails on an unregistered desktop route, a page without
exactly one current workflow and section, a detail page without a breadcrumb,
an inline `style=` or `<style>`, or a class missing from `library.css`.

API: `/api/chat`, `/api/chat/reset`, `/api/health` (LLM chain diagnostics
without secrets), `/api/language`, and `/set-language`. The read API for the
screens is `/api/home`, `/api/coverage` and `/api/companies/{id}` (see `web/api/`
above).

Chat sessions are kept in memory, capped at `MAX_CHAT_SESSIONS` (50).

`/api/chat` uses only `OntologyAgent(...)` and `chat()`, and passes
`data_dir` so the agent can grep notes. It stores each
session's `ChatTurn.history` without reading it and passes it back on the next
request. `tests/test_web_clippy.py::test_web_chat_endpoint_uses_only_agent_chat`
enforces this.

## What each screen reads

Everything on screen is a stored record or computed from one, plus fixed labels.
A field that is empty on its record is left out, never filled with a placeholder.

### Field to record

| What the user sees | Read from | Author |
| --- | --- | --- |
| Watched event and deadline | `claim_catalysts.event`, `by_date` | Team |
| Why the event matters, and its effect on the thesis | `claim_catalysts.reason`, `polarity` | Team |
| Thesis forecast, its grade and the catalysts that drive it | `claim_forecasts` (with `followed`), `claim_forecast_catalysts`, and matching reported actuals. The app doesn't say whether the test is met; the PM grades it | Team and ingestion |
| Catalyst trigger and result | `claim_catalyst_triggers`, evaluated against matching actuals from the linked event's source | Team and ingestion |
| Forecast conflicts | Disjoint forecast bounds for the same company, metric, period, currency, `accounting_basis` and scenario on Accepted theses | Computed |
| Actuals beside a measurable test | `observations` of kind `actual` for the test's metric, the thesis's company, the period, the currency and the `accounting_basis`: the number or range, the note's words, and the note by `source_doc_id` | Ingestion |
| House view ring | Computed: records with a C6 link to the company's Accepted theses that aren't archived, each counted once, by `sentiment` | |
| PM view | `claim_theses` whose `owner` is the chosen PM (`?pm=`), at every status, archived ones hidden unless `?archived=1`. The chooser lists `TEAM_PMS` and any other stored owner | Computed |
| Evidence for and evidence against | Computed: C6 links on the thesis, counted by record | |
| Predictions graded | Computed: count of the thesis's forecasts whose `followed` is not `open`, out of all of them | |
| New evidence for, New evidence against | Computed from C6 on the thesis itself, when it's settled | |
| Evidence over time on market consensus | `claim_evidence` rows on the market theses of the active market version, stored per market thesis and shown as one list | Synthesis |
| Support and Conviction on market consensus | `support_strength`, `conviction` of the active market version | Synthesis |
| Market consensus and its market theses | The company's active row in `claim_market_versions`, which leaves out `pm_view`, and its `claim_market_theses`; superseded versions are the earlier-versions list | Synthesis |
| Linked event | `nodes.{name, summary}`, `event_date`, `source_doc_id` via `claim_catalysts.event_id` | Ingestion |
| Evidence item and summary | `nodes.{name, summary}`, `event_date` or `as_of`, `source_doc_id` via `claim_evidence.node_id` | Ingestion |
| Published, on a note | The note's publish date, stored once for the note | Ingestion |
| Ingested, on a note | `ingestion_log.ingested_at` | Ingestion |
| Numbers, on a company, by metric, period and `accounting_basis` | `observations`: metric, period, `accounting_basis`, number or range, currency, `kind`, the note's words, and the note by `source_doc_id` | Ingestion |
| Author credibility on a rumor | The `entity:person` it is `AUTHORED_BY`, and its `accuracy` as can trust, verify or don't trust (verify when none is stored) | Ingestion and person correction |
| Backing and challenges on a rumor | `SUPPORTS` and `CONTRADICTS` edges reaching that `view:rumor` | Ingestion and relationship correction |
| Thesis, verdict and reason | `claim_theses.{statement, status, reason}` | Team |
| Thesis owner, or No owner | `claim_theses.owner`, one of `TEAM_PMS`; NULL shows "No owner" | Team |
| Thesis created and last edited, on mobile | `claim_theses.created_at`, `updated_at` | Team |
| Mine, on Home and Coverage | Computed: the companies where the chosen PM owns a thesis that isn't archived, at any status. It stands in for a covering-PM field, which nothing stores | Computed |
| Coverage status | Computed for the chosen PM: `alert` if one of their theses differs from house, else `pm` if they own a Watching thesis, else `house` if any thesis is Accepted, else none. Archived theses count for nothing, and a Draft differs from nothing | Computed |
| Last change, on Coverage | Computed: the newest of the active market version's `as_of`, any thesis's `updated_at`, and the company's question and New evidence dates | Computed |
| What changed, on Home | Computed: one row per Mine company with a question, New evidence or a consensus rebuilt in the last 30 days, with their counts and the latest date, newest first | Computed |
| Differs from house, on mobile | Computed for the chosen PM's non-rejected theses against every Accepted thesis: first a forecast whose bounds can't hold alongside one on the Accepted thesis (same company, metric, period, currency, `accounting_basis` and scenario; a forecast is never compared with itself), then opposite stored `sentiment` for a pair no forecast already set apart | Computed |

### Screen to query

Screens marked **Not built** are in the design
(`docs/prototypes/ontolog-signal.html`) and have no route yet.

| Screen | What it reads | Left out |
| --- | --- | --- |
| **Home, Needs review** | The questions in [questions.md](../prototypes/questions.md), on Watching theses that aren't archived, grouped by the event they're about. Passed dates last | Thesis questions. Items from settled theses. Due soon cards. Link-by-link prompts |
| **Home, New evidence** | `suggested` C6 links on a Watching thesis that isn't archived, dated in the last 30 days. One row per record, with every thesis it bears on. A rumor shows what backs or contradicts it | Buttons. A row opens the thesis |
| **Home, Coming up** | Next 30 days: `by_date` of a Waiting event. Watching theses that aren't archived | Buttons. A row opens the thesis |
| **Recently changed**, Not built | Last 30 days: events and views by `created_at`, market consensus versions, and theses and catalysts by `updated_at` with their current state | What a value was before. No history is stored |
| **Company page** (`/entity/{id}`) | 1. Header: `name`, `ticker`, `sector`<br>2. `EXPOSED_TO` themes with `sentiment`, and `BUY`, `COMPETE` and `OWNS` peers<br>3. Market consensus: `sentiment` and `summary` of the company's active market version, its market thesis statements, its superseded versions, and each record linked to one of its market theses, excluding `pm_view`, with its C6 links to our theses<br>4. House view: the company's Accepted theses' C6 evidence and forecast conflicts; PM view: one owner's theses at every status; the theses, each with its owner, catalysts, matched events and C6 evidence. Archived theses are hidden from both lists unless `?archived=1`, and never in the House view or conflicts<br>5. Signals: `RELATES_TO` events and views by `event_date` or `as_of`, undated last, including `pm_view` and `rumor`<br>6. Numbers from Observations | Deduplicating events across notes: two notes are two rows. Which market thesis a record supports: links are stored per market thesis but shown as one list. Any score |
| **Mobile company** (`/m/company/{id}`) | 1. Header: `name`, `ticker`<br>2. Theses for the chosen PM (`?pm=`): Differs from house first, then their Watching theses, then the house view (Accepted theses, whoever owns them), at most 3, never an archived one; See all lists every thesis with its owner and created or edited date, filtered by status (Differs, Draft, Watching, Accepted, Rejected, Archived; All leaves archived theses out, and every count does too) and sorted by last edit, creation or status. No PM: the house view<br>3. Market consensus: `sentiment` and up to 3 market thesis statements of the company's active market version; its page adds the summary, the records linked to its market theses from the last 30 days excluding `pm_view`, and earlier versions<br>4. What changed, last 30 days: the Home questions and New evidence for this company (a suggestion's sheet adds the record's `summary` and its source's `author`), and the consensus if its `as_of` is in the window<br>5. Coming up: a Waiting event's `by_date`, today or later, on non-rejected theses that aren't archived, with no window<br>6. Notes: the notes whose primary company it is, then Mentioned in (notes whose extraction recorded it), each newest first by publish date, else the day ingested, titled from the file, at most 3; See all splits the two groups. A row opens the note reader | Other PMs' Watching theses and Rejected theses on the company screen. Writes other than the Capture sheet's note save: Link, Dismiss and a swipe act only on the page. Semantic difference beyond opposite sentiment |
| **API Company** (`GET /api/companies/{id}?pm=`) | The Mobile company screen's values as JSON: `company`; `lead` (thesis ids in panel order); `theses`, archived ones included, with `kind`, `group`, `whose`, `mine`, `archived` and a `difference` naming the Accepted thesis and both forecasts by `id`; `market` with the active version's `id`, its market theses' `id` and `sentiment`, the records linked in the last 30 days and the earlier versions' `id`; `changed` (a question, a suggestion's `record` and its `targets`, or the consensus's `market_version_id`); `upcoming`; `notes` (`file`, `doc_id`, `primary`, `date`, `ingested_at`, `publish_date`); `pm_choices`; and the question `labels` in the request language | The same as Mobile company, and `pm_view` |
| **API Home** (`GET /api/home?pm=`) | What changed: one row per Mine company with something in the last 30 days, its question and New evidence counts, whether the consensus was rebuilt, and the latest date, newest first. Coming up: the dates on the PM's own non-rejected theses, with no window. The PM chooser. No PM: only the chooser and empty lists | Waiting on you, for now |
| **API Coverage** (`GET /api/coverage?pm=`) | Every company entity, each with `mine`, its `status` for the PM, its active market version's `id` and `sentiment`, and its `last_change`, newest first and then by name. The client filters Mine and searches | — |
| **Thesis** (`/thesis/{id}`) | One thesis with its waiting questions, C6 evidence, catalysts, event verdicts and matched events, financial forecasts with their grades and source actuals, trigger tests, and actions | — |
| **Note page** (`/catalog?file=`) | The note's title and text, its publish date and when it was ingested, and the records extraction made | A reliability score. An empty publish date shows nothing. The note header (its primary company) is metadata and never shows as text, except in the raw view |
| **Theme page** (`/theme/{id}`) | 1. Header: `name`, `description`, `stage`<br>2. Theses grouped by Draft, Watching, Accept and Reject; archived theses hidden unless `?archived=1`<br>3. Uncovered companies, with Add thesis and Leave uncovered ([claims.md](claims.md))<br>4. Events and views that `RELATES_TO` the theme | — |
| **Rumor card**, Not built | `name`, `summary`, `as_of`, the author's `name`, title and employer from their `WORKS_AT` edge (its `role` and target), and `accuracy` as can trust, verify or don't trust, and the `SUPPORTS` and `CONTRADICTS` edges reaching it | A document reliability score. A "Confirm with another source" button |
| **Process note** | `pipeline.ingest` output: the nodes it created or matched, its `extracted` edges, refreshed market consensus, and suggested C6 links | A source reliability choice. A merge for duplicate events across notes |

### Question templates

One template shows every question: each is about a catalyst's event. A forecast's
grade is the PM's own action on the thesis page, with the forecast's actuals beside
it, and no question asks for it. A company, theme or event adds records and never
a screen.

| Slot | Event template (C4) |
| --- | --- |
| States | Event match, Past due with records, Past due without |
| Left, what we wrote | `event`, `by_date` |
| Right, what the records say | Event match: the suggested event. Past due: how many events are eligible, and how many are already matched |
| Below | `reason`, the forecasts it drives, polarity, thesis |
| Question, buttons | [questions.md](../prototypes/questions.md) |

Hovering or focusing a button shows the state it leads to. On touch, the state
sits in the button.

**Choosing a record** opens a list, one line for each eligible event of any type:
source title, `event_type` and `event_date`, newest first. Choosing a line shows
its text and source, and its fiscal period for `earnings`. Match then writes it.
Events already matched to another catalyst sit behind "Show N already matched"
and can still be chosen, because one event can resolve two catalysts.

**Needs review is grouped by event.** The list is on the left. Each heading is the
event node its questions are about: company, type, date and title. Under it is one
line for each question: its name, polarity and thesis. The card on the right shows
one question, and each answer writes to one catalyst. A passed date has no event,
so Past due comes last, one row for each catalyst. The
same event in two notes is two nodes, and two rows.

**Needs review is one component.** It loads suggestions from the states of the
records, fills the question, lists the choices and runs the writes of the one
chosen. It doesn't know which question it is showing, and the company page and the
thesis use the same component. It shows claim suggestions only. Registry
suggestions (companies, themes, relations, merges) stay with operators.

## Depends on

[storage.md](storage.md) (read-only), [search.md](search.md), [agent.md](agent.md), [llm.md](llm.md),
[ontology.md](ontology.md) (models and registry), [governance.md](governance.md)
(audit results for the ontology page), and config and i18n from
[shared.md](shared.md). It may not import the pipeline.

## Used by

The CLI `serve` command.

## Tests

`tests/test_web_*.py` (one file per module, shared fixtures in `tests/web_support.py`), plus web cases in
`tests/test_i18n.py` and `tests/test_relationships.py`.

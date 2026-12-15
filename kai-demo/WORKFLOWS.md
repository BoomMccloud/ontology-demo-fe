# Kai demo: user workflows and DOM hooks

What a researcher does across the Kai demo's screens, which API call each step makes, and which test covers it.
The second half is the contract the page keeps for tests and agents: the attributes they find things by.

Tests live in `kai-demo/tests/` (unit, integration, e2e) and run as described in `tests/README.md`.

## The researcher's loop

Kai's loop, as far as the API serves it today: take a source in, review what was proposed from it, read the
numbers, then decide. Steps marked *placeholder* are greyed out on the page and say what they wait for.

| # | Workflow | Screens and steps | API | Covered by |
| --- | --- | --- | --- | --- |
| W1 | Open the workbench | Any page loads the top bar, the menu (with the Review queue's pending count) and the page itself | `GET /api/home`, `GET /api/coverage`, `GET /v1/review-queue` | e2e `navigation` |
| W2 | Choose a language | Top bar › language: the page reloads in English or Simplified Chinese and remembers it; `?lang=` sets it too | none | unit `labels`, e2e `navigation` |
| W3 | Take in a source | Source library › New page, or › Upload (`.md`/`.txt`), or Delta › Import: the dialog fills, Save stores it, the status says how many paragraphs were stored, or that it is already the current version. The source then waits under Review queue › Sources not yet classified | `POST /v1/documents/ingest` | integration `api`, e2e `intake`, `journey-notes` |
| W4 | Review what was proposed | Home ② lists the first five pending items and links to the Review queue. There: filter by kind, read the proposed fields, type a reason, then Accept (the record is written; a classification writes a new version of its source) or Discard. The item leaves the list and the menu count drops. An item someone else decided meanwhile says so and the list reloads | `GET /v1/review-queue?kind=`, `?unclassified=true`, `POST /v1/review-queue/{id}/accept`, `/discard` | integration `api`, e2e `review`, `journey-notes` |
| W5 | Read reported numbers | Earnings ② a: pick a company, read the current value of each period and metric; hovering a value shows when it became available (its filing date, or the pull that found a restatement) | `GET /v1/financials` | integration `api`, e2e `journey-statements` |
| W6 | Start the day | Home ① (catalyst calendar and questions), ② (what changed); choose who you are in the top bar, then a coverage company in the menu | `GET /api/home?pm=`, `GET /api/coverage?pm=` | e2e `navigation` (empty states only) |
| W7 | Catalysts, observations, theses | Group 2 pages for the chosen coverage company | `GET /api/companies/{id}?pm=` | e2e `navigation` (empty states only) |
| W8 | Ask the reference desk | Top bar › Ask, or Home ⑤: the drawer opens; a question goes to the read-only agent | `POST /api/chat` | e2e `navigation` (open and close only) |
| W9 | Paste a note (SQLite) | Top bar › Paste a note: stores the note and follows its processing job | `POST /api/notes`, `GET /api/jobs/{id}` | not tested (needs the worker and a model) |
| W10 | See what Kai planned | Every greyed-out control says what it waits for when clicked | none | e2e `navigation` |

Placeholders today: Semantics (all of it), Delta's tabs and counts, Library's source list and folders, Earnings'
calendar and sections b–d, Home's meetings, PM tasks, open views and price moves, and Skills.

W6 and W7 read the SQLite stack, which the Postgres MVP replaces. The test stack starts the backend with an empty
SQLite library, so those pages are checked only for their empty states. W8 and W9 need a live model, which tests never
call.

## The two end-to-end journeys

Each journey is one serial e2e spec. A stage the backend can't serve yet is a `fixme` test whose title names the
endpoint it waits for, so the test report doubles as the list of what is missing. When the endpoint lands, the `fixme`
becomes a real step.

**Journey 1, a note from intake to settled** (`kai-demo/tests/e2e/journey-notes.spec.mjs`)

1. The researcher stores a new page in the Source library; storing it again says it is already current.
2. The source waits under Review queue › Sources not yet classified.
3. Extraction proposes two entities and a classification. *Stand-in:* the notes-extraction producer isn't built, so
   `tests/stack/backend.py propose` queues what it would propose, through the backend's own `queue_item`.
4. The researcher accepts one entity with a reason (the record is written) and discards the flagged one.
5. The researcher classifies the source, and it stops waiting.
6. *fixme:* each proposal shows the paragraph it cites (span text in review items, or `GET /v1/sources/{id}`).
7. *fixme:* the accepted entity appears among the records (`GET /v1/entities`).
8. *fixme:* Delta shows what the note changed against the house view (Delta endpoints, step 1c).
9. *fixme:* the researcher settles each difference (a settle endpoint).

**Journey 2, financial statements from intake to settled** (`kai-demo/tests/e2e/journey-statements.spec.mjs`)

1. Statements are loaded and Earnings shows the reported numbers. *Stand-in:* no page starts a pull yet; the seed runs
   the backend's real FMP pull over its recorded fixture for a made-up company, ZZPF, offline.
2. A restatement (FY2026 Q3 revenue, 35.40B to 35.65B) replaces the current value, dated when it became available, not
   backdated to the first filing; checked in both languages.
3. A pull that changes no listed metric changes nothing on the page.
4. *fixme:* the researcher starts a pull from the page (a pull job endpoint).
5. *fixme:* Earnings shows how a number changed, with its earlier vintage (vintage history in `GET /v1/financials`).
6. *fixme:* forecasts built on the old number show as changed (forecasts in the Postgres API).
7. *fixme:* a held row (fixture A's FY2025 "Q4", outside ZZPF's fiscal calendar) waits to be placed or dismissed (held
   rows in the API, and a settle endpoint).
8. *fixme:* questions the restatement raises are answered and leave Home (questions on the Postgres API, step 1c).

## DOM hooks

Tests and agents find things by these, never by visible text (it changes with the language) or by CSS class (it
changes with the design).

| Hook | Where | Meaning |
| --- | --- | --- |
| `body[data-state]` | `<body>` | `loading` while a page renders, `ready` once it is on screen, `error` when the API failed. Wait for `ready` |
| `#screen[data-page]` | `<main>` | The page on screen: `home`, `library`, `review`, `delta`, `earnings`, `semantics`, `catalysts`, `observations`, `thesis`, `skills` |
| `data-testid` | Elements below | A stable name, the same in every language |
| `data-item`, `data-kind` | Review items, Home queue rows | The review item's id from the API, and `record` or `classification` |
| `data-source` | Unclassified sources | The source's id from the API |
| `data-metric`, `data-period` | Earnings cells | The metric as the API names it, and the period as the API's half-open range `start/end` (end excluded), e.g. `2026-04-01/2026-07-01` |
| `aria-disabled="true"` + `aria-description` | Greyed-out controls | Not available yet; the description says what it waits for |
| `aria-pressed` | Chips and tabs | Which filter or tab is on |
| `role="note"` | "Not in the API yet" boxes | What the page would show, and the endpoint it waits for |

Headings follow the page: `h1` for the page, `h2` for each card, `h3` for each part of a card, so the accessibility
tree reads as an outline.

### Test ids

| `data-testid` | Element |
| --- | --- |
| `nav-<page>` | Menu link to a page |
| `nav-badge` | The count on a menu link |
| `lang`, `pm` | Top bar: language and "viewing as" |
| `open-ask`, `open-note` | Top bar: Ask, Paste a note |
| `coverage-chip` | A coverage company in the menu (`data-cov` is its id) |
| `refresh` | Home: re-read the API |
| `card-<name>` | A card, by a fixed name: `home-todo`, `home-new-info`, `home-open-views`, `home-price-moves`, `home-interact`, `review-pending`, `review-unclassified`, `earnings-calendar`, `earnings-reports`, … |
| `queue-row` | Home ②: one pending item |
| `review-kind-<all\|record\|classification>` | Review queue: kind filter |
| `review-item` | Review queue: one pending item |
| `reason`, `accept`, `discard` | Inside a review item |
| `unclassified-source` | Review queue: a source not yet classified |
| `intake-page`, `intake-upload` | Library: New page, Upload; Delta: Import |
| `note-dialog`, `note-title`, `note-content`, `note-submit`, `note-status` | The note and intake dialog |
| `delta-tab-<tab>` | Delta: a tab |
| `earnings-company` | Earnings: a company chip |
| `actuals` | Earnings: the table of reported actuals |
| `ask-drawer`, `ask-input`, `ask-log` | The Ask drawer |
| `gap` | A "Not in the API yet" box |
| `empty` | An empty state |
| `toast` | The message that appears after an action |
| `error` | The box shown when the API can't be read |

A new control or region gets a test id from this list's pattern, and the list grows with it.

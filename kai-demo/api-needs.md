# Kai demo: what each page needs from the API

Written 2026-12-15, for the backend session building steps 1b and 1c on `yunta-labs/ontalpha-be`
(`feature/boom_20261214_researcher_mvp`). Each of Kai's five researcher pages (mockup `Kai-R0-v2.html`) is
listed with what it shows, what it reads, and whether the API serves that today. The front end only displays what
the API returns (`AGENTS.md`), so every 🟡 and 🔴 below needs backend work before its page can be built.

Status: ✅ served today · 🟡 stored, no endpoint yet · 🔴 not stored yet (the step that stores it) · ⛔ not in the
ontology (needs a decision).

## 1. Use the protobuf ontology as the contract

The mockup read everything through an `Onto` SDK whose shapes (claims with a `perspective`, `value_num` and `unit`,
conflicts with `side_a`/`side_b`) aren't ours. We already have a protobuf message for nearly every one of those
things, with generated Python (`src/ontalpha/`) and TypeScript (`src/gen/`, `@bufbuild/protobuf` v2) in the
backend repo. So:

- **Responses are ontology messages.** A page endpoint returns the stored messages (`Source`, `MetricObservation`,
  `GuidanceRecord`, …) as they are, wrapped in a small response message only where a page needs a grouping. A
  wrapper lives in a new proto package, e.g. `proto/ontalpha/api/v1/pages.proto`, so it is generated for both sides
  and checked by `buf lint`. Don't define a second, page-only shape for something the ontology already has.
- **JSON is protobuf's JSON mapping**, with the proto field names (`value_point`, `target_period`) as the store and
  `/v1/schema` already use them. Enums use the proto name (`MEASURE_MONEY`) in API JSON (decision 2).
- **The backend owns every rule a page would otherwise compute:** the current vintage, the fiscal label
  (`fiscal.period_of`, as `/v1/financials` already does), which values form one report, beat/miss, which bucket a
  difference falls in. The page displays them.
- `/v1/financials` (step 1a) predates this and returns its own JSON; it should move to a proto response message
  when the Earnings page is rebuilt.

### Mockup concept → our message

| Mockup | Our protobuf | Notes |
|---|---|---|
| source (`title`, `publish_date`, `source_class`) | `Source` (`title`, `observed_at`, `origin_domain`, `payload_type`, `source_channel`, `sensitivity`) | `source_class` maps to the Taxonomy fields, not one field |
| span (`span_uid`, `quote`, `locator`) | `SourceSpan` (`span_id`, `text`, `char_start`/`char_end`, `page`, `slide`, `media_timestamp`) | |
| entity (`entity_id`, `canonical_name`, `entity_type`) | `Entity` (`canonical_id`, `canonical_name`, `object_type`, `external_ids.fmp_symbol`) + `EntityAlias` | |
| claim, `official_reported`, past period | `MetricObservation` (Ground Truth) | value is a `Quantity` |
| claim, `official_reported`, future period | `GuidanceRecord` | three-part test (step 1b) |
| claim, `external_claim` / expert / broker | `ResearchView` (`view_kind`, `author_id`) | |
| claim, `market_consensus` | `ExpectationView` (`track_type` sellside_consensus) | Expectation layer, later |
| claim, `internal_expectation`; thesis drivers | `ExpectationView` (in_house_view); `ThesisVersion` | step 2 / later |
| `value_num` + `unit` | `Quantity` (`value_point` or `value_low`/`value_high`, `unit.measure`, `unit.currency`) | exact numbers |
| `period_label` | `target_period` (`DateRange`) + the fiscal label the backend rebuilds | |
| event (`title`, `status`, `announce_date`, `effective_date`) | `Entity` with `object_type` Event + `EventProperties` (`announce_date`, `effective_date`, `period_affected`, `event_status`) | `materiality` isn't in the schema |
| narrative | `NarrativeVersion` | later in the plan |
| thesis | `ThesisVersion` | later in the plan |
| drives (`from`, `to`, `direction`, `lag_quarters`, `mechanism`) | `Edge` with `relation_type` DRIVES, `direction`, `is_human_locked` + `DrivesProperties` (`lag_quarters`, `lag_days`, `elasticity`, `sensitivity`, `driver_weight`) | no `mechanism` field: the cited span holds the wording |
| SPLC upstream / downstream / competitors | `Edge` SUPPLIES_TO / COMPETES_WITH | |
| `confidence`, `reliability_prior` | `CredibilityAssessment` (`system_score`, `human_score`) | step 2 |
| conflict (`side_a`/`side_b`, `bucket`) | not stored: computed by comparison (1c); `CONTRADICTS` edges; verdicts (step 2) | |

## 2. Page by page

### Researcher home (研究员主页)

| Section | Needs | Status | Endpoint (proposed) |
|---|---|---|---|
| ① a. Catalyst calendar (催化剂日历): upcoming events on covered companies, top 6 | Event entities with `EventProperties`, future `effective_date`, ordered | 🔴 events come from notes (1b) | `GET /v1/home` → `HomeResponse{repeated Entity upcoming_events}` |
| ① b. Meetings to attend (要听的会议) | static placeholder in the mockup | — | none |
| ① c. PM tasks (PM 交办事项) | tasks: target, priority, question, due date | ⛔ not in the ontology | parked (decision 4): empty state |
| ② New information, unreviewed, top 5 (主要新信息) | new sources and new events not yet reviewed | ✅ the first five items of `GET /v1/review-queue` (notes-intake) | `GET /v1/review-queue` |
| ③ Unresolved views and disagreements, top 5 (主要未解决观点 / 分歧) | open differences: subject, attribute, period, summary | 🔴 comparison (1c), verdicts (step 2) | `HomeResponse.open_differences` |
| ④ Price moves (主要异动) | daily range vs ±2σ | ⛔ needs `Quote` data (later) | none yet |
| ⑤ Ask (提问) | the agent, with citations to spans | ✅ `POST /api/chat` (SQLite agent); Postgres-aware agent later | — |
| ⑤ New skill / routine, feedback | skills and feedback records | ⛔ not in the ontology | parked (decision 4): empty state |

### Library (原文目录与资料库)

| Section | Needs | Status | Endpoint (proposed) |
|---|---|---|---|
| Source list (cards): title, date, format badge, visibility, lock, confidence | `Source` list with a span count | 🔴 Postgres sources arrive in 1b (FMP responses are stored today) | `GET /v1/sources?filter=&q=` → `repeated Source` |
| Inbox, "pending review" (待审新增) | sources or extractions awaiting review | ✅ the Review queue page | `GET /v1/review-queue` |
| Folders, libraries, visibility (私有草稿 / 团队共享 / 合规受限), lock, archive | folder tree, `visibility`, `is_human_locked`, `hidden_archived` on a source | ⛔ not in Kyle's schema; Context owns libraries (`Source.context_library_id`) | stored here, kept movable to Context (decision 3) |
| Source drawer: text, spans, uploaded original | `Source.content` + `SourceSpan`s | 🔴 1b | `GET /v1/sources/{id}` → `SourceDetail{Source source; repeated SourceSpan spans; …}` |
| Drawer: what was extracted (属性提取, 结构化 Claim) | the records citing this source's spans: `MetricObservation`, `GuidanceRecord`, `ResearchView`, `Edge` | 🔴 1b | `SourceDetail.records` (a `oneof` per record type) |
| Upload a file, new page | intake | ✅ `POST /v1/documents/ingest`, into Postgres since notes-intake; the page reads `.md` and `.txt` in the browser (other formats need parsing in the backend) | — |

### Delta (增量采信与信息差)

| Section | Needs | Status | Endpoint (proposed) |
|---|---|---|---|
| 1. Attribute differences (属性差异) in four buckets: ① self update, ② team vs individual, ③ vs market expectation, ④ attribute info inside events | pairs of values on one key (subject, metric, period), older and newer, each with its source span; the bucket; the quantitative difference | 🔴 comparison is 1c; ② needs authors and several researchers (step 2); ③ needs consensus (later) | `GET /v1/differences?bucket=` → `repeated Difference{earlier, later (each a oneof of MetricObservation / GuidanceRecord / ResearchView), bucket, change}` |
| Company guidance next to a difference (公司指引) | the latest `GuidanceRecord` on the same key | 🔴 1b | inside `Difference` |
| 2. Narratives and causality (叙事与因果): narratives with evidence, beat/miss attribution, new relationships | `NarrativeVersion`; events; new `Edge`s (not human-locked) | 🔴 edges and events 1b; narratives later | `GET /v1/differences?kind=relation` first |
| 3. Catalyst expectation gaps (催化剂预期差) | events whose timing or likelihood changed | 🔴 1b events, 1c comparison | `Difference` on events |
| Watchlist (观察库) | items a researcher chose to watch | 🔴 step 2 (verdicts); localStorage in the mockup | — |
| Raw-file acceptance (原始文件采信) | review state of each source, accept | ✅ the Review queue page | `GET /v1/review-queue`, `POST /v1/review-queue/{id}/accept` |
| Decisions (采信 / 两者都对 / 观察 / 不采信) with a reason | stored verdicts with author | 🔴 step 2 | `POST /v1/verdicts` |

### Earnings (财报事件)

| Section | Needs | Status | Endpoint (proposed) |
|---|---|---|---|
| ① Calendar (财报日历): last report, next report date, researcher's correction | last filing per company; next date | 🟡 last filing is in `MetricObservation.observed_at`; 🔴 next date needs FMP's earnings calendar (`/stable/earnings`), not pulled; correction parked (decision 4) | `GET /v1/earnings/calendar` |
| ② Report tabs by window (1d / 7d / 30d / 60d) | reports: company, period, filing date, its values | 🟡 the values are stored; grouping into reports is a backend rule | `GET /v1/earnings/reports?window=` → `repeated EarningsReport{Entity company; DateRange period; Timestamp filed; repeated MetricObservation actuals; …}` |
| a. This period's update: actual \| market expectation \| team view \| compare | actuals ✅; consensus; team expectations; beat/miss | actuals 🟡; consensus 🔴 later; team 🔴 step 2 | `EarningsReport.actuals` (+ later fields) |
| b. Outlook: guidance, market, team | `GuidanceRecord` for later periods | 🔴 1b (guidance from transcripts) | `EarningsReport.guidance` |
| c. Narrative updates | `NarrativeVersion` | 🔴 later | — |
| d. Impact on others: causal chain, peers, supply chain | DRIVES and SUPPLIES_TO / COMPETES_WITH `Edge`s around the company | 🔴 edges 1b | `GET /v1/entities/{id}/network` |
| Today's stand-in (this branch) | per-period actuals | ✅ `GET /v1/financials` | — |

### Semantics graph (语义产物图谱)

| Section | Needs | Status | Endpoint (proposed) |
|---|---|---|---|
| Entity tree (语义实体树) and company detail | `Entity` list; one entity's records, theses, sources | 🟡 entities stored (FMP creates companies); more from 1b | `GET /v1/entities`, `GET /v1/entities/{id}` |
| SPLC: upstream suppliers, focal company, downstream customers, competitors | `Edge`s SUPPLIES_TO / COMPETES_WITH with the other `Entity` | 🔴 edges 1b | `GET /v1/entities/{id}/network` → `repeated Edge` + the `Entity`s they name |
| DRIVES network and what-if | DRIVES `Edge`s; propagation | 🔴 edges 1b; propagation is a rule (later) | same |
| Lock an edge, add an edge | `Edge.is_human_locked`; a new `Edge` | 🔴 writes; the writer can't update rows, so a lock is a new record | the change record (decision 5) |

### Review queue (new page, not in the mockup)

Wired on 2026-12-15 to the notes-intake API. Nothing produces items until `notes-extraction`; the local check used mock items.

The mockup only shows pieces of review (Library's inbox, Delta's raw-file acceptance). A page of its own lists what
the models proposed and lets a researcher accept or discard each item (decision 1).

| Section | Needs | Status | Endpoint (proposed) |
|---|---|---|---|
| Pending items: the proposed record, its source span, the model, when | the queue's items, each holding a proposed ontology message and the span it cites | ✅ served (notes-intake); 🔴 the source's title and the cited span's text aren't returned | `GET /v1/review-queue`; title and span text need `GET /v1/sources/{id}` or span text in each item |
| Accept or discard, with a reason | a write that stores the decision; accept also writes the ontology record | ✅ served (notes-intake) | `POST /v1/review-queue/{id}/accept`, `…/discard` |
| The same review over MCP | list, accept, discard as MCP tools for agents | ✅ served (notes-intake) | MCP tools that call the same backend path as the two endpoints |

## 3. Decisions from Mr. User (2026-12-15)

1. **Review queue.** Proposals wait in a review queue, read as the separate queue outside the ontology (option A).
   They are reviewed on a page of their own (above) and through an MCP API; both go through one backend path.
   - The question was: a separate queue (recommended), or statuses on ontology rows.
2. **Enums in API JSON: the proto name** (`MEASURE_MONEY`), so the generated TypeScript parses responses. The
   literal (`money`) stays the storage and SQL form.
3. **Library organization** (folders, visibility, lock, archive): **stored in this service for now, built so it can
   move to Context later.** Our reading of "movable":
   - its own proto package and tables, apart from the ontology's;
   - a library row points at a `Source` by id; no ontology record points at a library row;
   - `Source.context_library_id` stays the link to Context.
4. **Things outside the ontology** (PM tasks, skills, feedback, earnings-date corrections): **parked.** Their
   sections show empty states.
5. **Changes under the insert-only writer: one record type** for every change: an edge lock, a visibility change,
   an archive, an accept or discard. The backend Frame names it. Changes to library rows must be able to move to
   Context with them (decision 3).

## 4. Suggested order

- **1b (intake, extraction, review queue):** `GET /v1/sources`, `GET /v1/sources/{id}` (with extracted records),
  `GET /v1/review-queue` + accept/discard, the same review as MCP tools, and the change record. This makes Library,
  the drawer and the Review page real. Library folders and visibility can follow in 1c.
- **1c (comparison and pages):** `GET /v1/differences`, `GET /v1/earnings/reports`, `GET /v1/earnings/calendar`,
  `GET /v1/entities/{id}/network`, `GET /v1/home`. This makes Delta (buckets ① and ④), Earnings (a, b) and Home.
- **Step 2 (researchers):** verdicts, watchlist, team bucket ②, credibility.
- **Later:** consensus (③ and market columns), narratives, theses, price moves.

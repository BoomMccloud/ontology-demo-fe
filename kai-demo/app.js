// Kai demo: the researcher desktop workbench from the client's mockup (Kai R0 v2), read from the backend's JSON
// API. Every value on screen is a record the API returned (with its id) or a fixed label. The app holds no data and
// applies no domain rule. Where a page needs something the API doesn't return, it says which.
import { LABELS, LANGS } from "./labels.js";
import { esc, pickLang, translator, apiError, errorLabelKey, when, shortType, fieldRows, stance, amountFormat, rangeKey, rangeText, decimal, enumTail } from "./lib.js";

const API = (window.ONTALPHA_CONFIG?.apiBase || "").replace(/\/$/, "");

const remember = {
  get: key => { try { return localStorage.getItem(key) || ""; } catch { return ""; } },
  set: (key, value) => { try { localStorage.setItem(key, value); } catch { /* private window */ } },
};

// ---- Language: ?lang= in the address, else the last choice, else the browser's language ----
const asked = new URLSearchParams(location.search).get("lang");
if (LANGS.includes(asked)) remember.set("ontalpha.lang", asked);
const lang = pickLang({ asked, remembered: remember.get("ontalpha.lang"), browser: navigator.language }, LANGS);
document.documentElement.lang = lang;
const t = translator(LABELS, lang);
// An error in the action's own words when it has them for the API's error code (labels <scope>.<CODE>), else the API's
// text, else the fallback.
const errorMessage = (err, scope, fallback) => { const key = errorLabelKey(err, LABELS, scope); return key ? t(key) : err?.message || fallback; };

// ---- API ----
const cache = new Map();
async function api(path) {
  const pm = state.pm && path.startsWith("/api/") ? `${path.includes("?") ? "&" : "?"}pm=${encodeURIComponent(state.pm)}` : "";
  const url = `${API}${path}${pm}`;
  if (!cache.has(url)) {
    cache.set(url, fetch(url).then(async r => {
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw apiError(r.status, body, `${r.status} ${r.statusText}`);
      return body;
    }).catch(err => { cache.delete(url); throw err; }));
  }
  return cache.get(url);
}
async function postJson(path, body, fallback) {
  const r = await fetch(`${API}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await r.json().catch(() => ({}));
  if (!r.ok && !result.reply) throw apiError(r.status, result, fallback);
  return result;
}
async function waitForJob(jobId, fallback) {
  for (;;) {
    const r = await fetch(`${API}/api/jobs/${encodeURIComponent(jobId)}`);
    const job = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(job.detail || fallback);
    if (job.state === "succeeded") return job.result || {};
    if (["failed", "superseded"].includes(job.state) || (job.state === "queued" && job.attempts > 0)) throw new Error(job.error || fallback);
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
}

// ---- Fixed marks ----
const OP = { above: ">", at_least: "≥", below: "<", at_most: "≤" };
const GLYPH = { up: "▲", down: "▼", mixed: "◆" };
const STANCE_LABEL = { up: t("thesis.sentiment_positive"), down: t("thesis.sentiment_negative"), mixed: t("mobile.mixed") };
const glyph = v => { const s = stance(v); return s ? `<span class="g ${s}" role="img" aria-label="${STANCE_LABEL[s]}">${GLYPH[s]}</span> ` : ""; };
const bound = f => `${esc(f.metric)} ${OP[f.operator] || esc(f.operator)} ${esc(f.threshold)}`;
const GROUP_LABEL = { alert: t("mobile.filter_alert"), draft: t("mobile.filter_draft"), watching: t("thesis.status_watching"),
  accept: t("mobile.filter_accept"), reject: t("mobile.filter_reject"), archived: t("mobile.filter_archived") };
const GROUP_ORDER = ["alert", "draft", "watching", "accept", "reject", "archived"];
const GROUP_PILL = { alert: "warn", draft: "", watching: "brand", accept: "ok", reject: "", archived: "" };
const pill = (text, cls = "") => `<span class="pill ${cls}">${text}</span>`;
// A card: its title is the card's h2 and names it; `id` is its fixed name for tests and agents (data-testid card-<id>).
const card = (title, inner, extra = "", cls = "", id = "") => {
  const named = id && title ? ` aria-labelledby="h-${id}"` : "";
  return `<section class="card ${cls}"${id ? ` data-testid="card-${id}"` : ""}${named}>${title ? `<div class="card-h"><h2 class="card-t"${id ? ` id="h-${id}"` : ""}>${title}</h2>${extra}</div>` : ""}${inner}</section>`;
};
const empty = text => `<div class="empty" data-testid="empty">${esc(text)}</div>`;
// A sub-section inside a card: an h3 with a rule under it, an optional control on its right, then its body.
const sub = (title, inner, extra = "") => `<section class="sub"><div class="sub-h"><h3>${title}</h3>${extra}</div>${inner}</section>`;
// A part of the page the API can't fill yet: says what is missing, never invents it.
const gap = text => `<div class="gap" role="note" data-testid="gap"><b>${t("missing")}</b> ${esc(text)}</div>`;
const pageHead = (title, lead, actions = "") => `<div class="page-head"><div><h1>${title}</h1>${lead ? `<p class="lead">${esc(lead)}</p>` : ""}</div>${actions}</div>`;

// ---- Navigation (Kai R0 v2's left menu, plus the Review queue) ----
// Library, Review, Delta, Earnings and Semantics read the Postgres ontology (/v1). Home and group 2 still read the
// SQLite API (/api).
const PAGES = [
  { id: "home", group: null },
  { id: "library", group: "desktop.group_input" },
  { id: "review", group: "desktop.group_input" },
  { id: "delta", group: "desktop.group_input" },
  { id: "earnings", group: "desktop.group_input" },
  { id: "semantics", group: "desktop.group_input" },
  { id: "catalysts", group: "desktop.group_decide" },
  { id: "observations", group: "desktop.group_decide" },
  { id: "thesis", group: "desktop.group_decide" },
  { id: "skills", group: "desktop.group_decide" },
];

// ---- State ----
const state = {
  pm: remember.get("ontalpha.pm"),
  cov: remember.get("ontalpha.desktop.company"),
  page: "home",
  deltaTab: "attr",
  reviewKind: "all",
  thesisFilter: "all",
  earnings: "",
  chat: { session: "", log: [], busy: false },
};
const screenEl = document.getElementById("screen");

// ---- Chrome: PM chooser, coverage chips, menu ----
async function renderChrome(home, coverage, queue) {
  const sel = document.getElementById("pm");
  sel.innerHTML = [`<option value="">${t("desktop.no_pm")}</option>`, ...home.pm_choices.map(p => `<option${p === state.pm ? " selected" : ""}>${esc(p)}</option>`)].join("");
  document.getElementById("today").textContent = t("desktop.today", { date: home.today });
  const mine = coverage.companies.filter(c => c.mine);
  const list = mine.length ? mine : coverage.companies;
  if (!list.some(c => c.id === state.cov)) state.cov = list[0]?.id || "";
  document.getElementById("cov-chips").innerHTML = list.map(c =>
    `<button type="button" class="cov-chip${c.id === state.cov ? " on" : ""}" data-testid="coverage-chip" data-cov="${esc(c.id)}" aria-pressed="${c.id === state.cov}" title="${esc(c.name)}">${esc(c.ticker || c.name)}</button>`).join("")
    || `<span class="sb-note">${t("choose_pm")}</span>`;
  const badge = { home: home.changed.length, catalysts: home.upcoming.length, review: queue?.items.length };
  let last = null;
  document.getElementById("nav").innerHTML = PAGES.map(p => {
    const head = p.group && p.group !== last ? `<div class="sb-group">${t(p.group)}</div>` : "";
    last = p.group;
    return `${head}<a class="nav-item${p.id === state.page ? " on" : ""}" href="#/${p.id}" data-testid="nav-${p.id}"${p.id === state.page ? ' aria-current="page"' : ""}>
      <span>${t(`page.${p.id}`)}</span>${badge[p.id] ? `<span class="nav-badge" data-testid="nav-badge">${badge[p.id]}</span>` : ""}</a>`;
  }).join("");
}

// ---- Pages ----
// Home, in Kai's sections ① to ⑤. What the SQLite API serves (questions, coming up, what changed) sits in the
// matching section; the rest are greyed-out placeholders that say what they wait for.
async function homePage(home, queue) {
  const coming = home.upcoming.map(r => `<a class="row click" href="#/catalysts" data-go-cov="${esc(r.company.id)}">
      <div class="row-h"><b>${glyph(r.polarity)}${esc(r.text)}</b>${pill(esc(r.date), r.date_kind === "by_date" ? "brand" : "")}</div>
      <div class="meta">${esc(r.company.name)} · ${r.date_kind === "by_date" ? t("mobile.event_due") : esc(r.date_kind)}</div></a>`).join("");
  const questions = home.changed.filter(r => r.questions);
  const todo = questions.map(r => `<a class="row click" href="#/delta" data-go-cov="${esc(r.company.id)}" data-delta="catalyst">
      <div class="row-h"><b>${esc(r.company.name)}</b>${pill(t(r.questions > 1 ? "home.question_count" : "home.question_one", { count: r.questions }), "warn")}</div></a>`).join("");
  const changed = home.changed.map(r => {
    const parts = [r.new_evidence && t("home.new_evidence_count", { count: r.new_evidence }),
      r.questions && t(r.questions > 1 ? "home.question_count" : "home.question_one", { count: r.questions }), r.consensus_rebuilt && t("mobile.consensus_rebuilt")].filter(Boolean);
    return `<a class="row click" href="#/delta" data-go-cov="${esc(r.company.id)}"><div class="row-h"><b>${esc(r.company.name)}</b>${r.last ? pill(esc(r.last)) : ""}</div>
      <div class="meta">${esc(parts.join(" · "))}</div></a>`;
  }).join("");
  const meetings = ["home.today", "home.tomorrow", "home.this_week"].map(d => `<div class="row soon-row">
      <div class="row-h"><b>${t(d)}</b><span class="meta">— : —</span></div>
      <div class="meta">${t("home.meeting_row")}</div>
      <div class="actions">${soonBtn(t("home.add_calendar"), "soon.meetings", "btn-sm")}${soonBtn(t("home.send_bot"), "soon.meetings", "btn-sm")}</div></div>`).join("");
  const ix = `<div class="sub-tabs"><button type="button" class="sub-tab on">${t("home.ask")}</button>`
    + `<button type="button" class="sub-tab" aria-disabled="true" data-soon="${esc(t("soon.skill"))}">${t("home.ix_skill")}</button>`
    + `<button type="button" class="sub-tab" aria-disabled="true" data-soon="${esc(t("soon.feedback"))}">${t("home.ix_feedback")}</button></div>`;
  const link = (href, key, id) => `<a class="btn btn-sm" href="${href}" data-testid="${id}">${t(key)}</a>`;
  return pageHead(t("page.home"), t("lead.home"), `<div class="actions"><button type="button" class="btn" data-refresh data-testid="refresh">${t("home.refresh")}</button></div>`)
    + `<div class="grid-2">`
    + card(`① ${t("home.todo")}`, `<div class="grid-3 inner">`
      + sub(t("home.catalyst_calendar"), (todo ? `<div class="sub-l">${t("mobile.question")}</div>${todo}<div class="sub-l">${t("home.coming_up")}</div>` : "")
        + (coming || empty(t("mobile.empty_coming"))))
      + sub(t("home.meetings"), meetings)
      + sub(t("home.pm_tasks"), gap(t("gap.pm_tasks")))
      + `</div>`, "", "span", "home-todo")
    + card(`② ${t("home.new_info")}`,
      sub(t("home.unreviewed"), !queue ? gap(t("home.queue_failed"))
          : queue.items.length ? queue.items.slice(0, 5).map(queueRow).join("")
            + (queue.items.length > 5 ? `<div class="meta" data-testid="queue-more">${t("home.more_in_queue", { count: queue.items.length - 5 })}</div>` : "")
          : empty(t("queue.none")), queue ? pill(queue.items.length) : "")
      + sub(t("mobile.what_changed"), changed || empty(t("mobile.empty_changed")), pill(t("mobile.last_30_days"))),
      link("#/review", "home.go_review", "home-go-review"), "", "home-new-info")
    + card(`③ ${t("home.open_views")}`, gap(t("gap.home_open_views")), link("#/delta", "home.go_handle", "home-go-delta"), "", "home-open-views")
    + card(`④ ${t("home.price_moves")}`, gap(t("gap.price_moves")), "", "", "home-price-moves")
    + card(`⑤ ${t("home.interact")}`, ix + `<p class="meta">${t("desktop.ask_hint")}</p>
        <form class="ask-inline" id="home-ask" data-testid="home-ask"><textarea class="textarea" name="q" rows="3" aria-label="${esc(t("aria.question"))}"></textarea>
        <div class="right"><button type="submit" class="btn btn-brand">${t("desktop.send")}</button></div></form>`, soonCheck(t("common.dry_run"), "soon.dry_run"), "", "home-interact")
    + `</div>`;
}

// Library, Review, Delta and Semantics read the Postgres ontology. None of their endpoints exist yet, so each
// section of Kai's layout says which endpoint it waits for (kai-demo/api-needs.md).
// A control Kai's layout has but the API can't serve yet: greyed out, and a click says what it waits for.
const soonBtn = (label, key, cls = "") => `<button type="button" class="btn ${cls}" aria-disabled="true" data-soon="${esc(t(key))}">${label}</button>`;
const soonField = (field, key) => `<span class="soon" data-soon="${esc(t(key))}">${field}</span>`;

function libraryPage(queue) {
  const actions = `<div class="actions">${soonBtn(t("library.connectors"), "soon.connectors")}`
    + `<button type="button" class="btn" data-intake="page" data-testid="intake-page">${t("library.new_page")}</button>`
    + `${soonBtn(t("library.new_folder"), "soon.new_folder")}<button type="button" class="btn btn-brand" data-intake="upload" data-testid="intake-upload">${t("library.upload")}</button></div>`;
  return pageHead(t("page.library"), t("lead.library"), actions)
    + `<div class="lib-frame">`
    + card("", sub(t("library.libraries"),
        soonField(`<select class="sel" disabled><option>${t("library.all_libraries")}</option></select>`, "soon.library_scope")
        + soonField(`<input class="input" disabled placeholder="${esc(t("library.search"))}">`, "soon.search")
        + `<div class="side-links"><a class="side-link on" href="#/library">${t("library.all")}</a>
          <a class="side-link" href="#/review" data-testid="library-inbox">${t("library.inbox")}${queue?.items.length ? ` ${pill(queue.items.length, "brand")}` : ""}</a>
          <span class="side-link off" data-soon="${esc(t("soon.archived"))}">${t("library.archived")}</span>
          <a class="side-link" href="#/semantics">${t("page.semantics")} ↗</a></div>`)
      + sub(t("library.folder_list"), gap(t("gap.library_folders")), soonBtn(t("library.new"), "soon.new_folder", "btn-sm")), "", "", "library-nav")
    + card(t("library.all"),
      gap(t("gap.library_sources"))
      + gap(t("gap.library_source_detail")), "", "", "library-sources")
    + `</div>`;
}

// Review queue: what the models proposed, waiting outside the ontology (GET /v1/review-queue). A researcher accepts
// or discards each item (POST /v1/review-queue/{id}/accept or /discard); agents use the same path through MCP.
const REVIEW_KINDS = [["all", ""], ["record", "REVIEW_ITEM_KIND_RECORD"], ["classification", "REVIEW_ITEM_KIND_CLASSIFICATION"]];
const kindOf = it => it.kind === "REVIEW_ITEM_KIND_CLASSIFICATION" ? "classification" : "record";
// One queue item on Home: its type, kind and first fields, linking to the Review queue page.
const queueRow = it => `<a class="row click" href="#/review" data-testid="queue-row" data-item="${esc(it.item_id)}" data-kind="${kindOf(it)}"><div class="row-h"><b>${esc(shortType(it.message_type))}</b>`
  + `${pill(t(`queue.kind_${kindOf(it)}`), kindOf(it) === "record" ? "brand" : "")}</div>`
  + `<div class="meta">${esc(fieldRows(it.message).slice(0, 2).map(([k, v]) => `${k}: ${v}`).join(" · "))}</div></a>`;
// One pending item on the Review queue page, an article named by its type, with its reason, Accept and Discard.
function reviewItem(it) {
  const kind = kindOf(it), id = esc(it.item_id);
  const fields = fieldRows(it.message).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("");
  return `<article class="row review-item" data-testid="review-item" data-item="${id}" data-kind="${kind}" aria-labelledby="ri-${id}">
    <div class="row-h"><b id="ri-${id}">${esc(shortType(it.message_type))}</b><span class="actions tight">${pill(t(`queue.kind_${kind}`), kind === "record" ? "brand" : "")}${it.needs_analyst ? pill(t("queue.needs_analyst"), "warn") : ""}</span></div>
    ${fields ? `<dl class="fields">${fields}</dl>` : ""}
    ${it.needs_analyst && it.analyst_reason ? `<div class="meta">${esc(it.analyst_reason)}</div>` : ""}
    <div class="meta">${esc(t("queue.proposed_by", { who: it.proposed_by, when: when(it.recorded_at) }))}</div>
    <div class="verdict"><input class="input" name="reason" maxlength="2000" data-testid="reason" placeholder="${esc(t("queue.reason"))}" aria-label="${esc(t("queue.reason"))}">
      <button type="button" class="btn btn-sm btn-brand" data-decide="accept" data-testid="accept">${t("queue.accept")}</button>
      <button type="button" class="btn btn-sm" data-decide="discard" data-testid="discard">${t("queue.discard")}</button></div>
  </article>`;
}
async function reviewQueuePage() {
  const kind = (REVIEW_KINDS.find(([k]) => k === state.reviewKind) || REVIEW_KINDS[0])[1];
  const [queue, unclassified] = await Promise.all([
    api(`/v1/review-queue${kind ? `?kind=${kind}` : ""}`),
    api("/v1/review-queue?unclassified=true"),
  ]);
  const tabs = `<div class="sub-tabs chips">${REVIEW_KINDS.map(([k]) =>
    `<button type="button" class="sub-tab${(state.reviewKind || "all") === k ? " on" : ""}" data-review-kind="${k}" data-testid="review-kind-${k}">${t(`queue.kinds_${k}`)}</button>`).join("")}</div>`;
  const sources = unclassified.unclassified_sources || [];
  return pageHead(t("page.review"), t("lead.review_queue"))
    + card(t("queue.pending"), tabs
        + (queue.items.length ? queue.items.map(reviewItem).join("") : empty(t("queue.none")))
        + gap(t("gap.queue_source_text")), pill(queue.items.length), "", "review-pending")
    + card(t("queue.unclassified"), sources.length
        ? sources.map(s => `<div class="row" data-testid="unclassified-source" data-source="${esc(s.source_id)}"><div class="row-h"><b>${esc(s.title || s.source_id)}</b><span class="meta">${esc(when(s.recorded_at))}</span></div></div>`).join("")
        : empty(t("queue.unclassified_none")), pill(sources.length), "", "review-unclassified");
}

const soonCheck = (label, key) => `<label class="soon-check" data-soon="${esc(t(key))}"><input type="checkbox" disabled> ${label}</label>`;
const soonChips = (keys, soonKey) => `<div class="sub-tabs chips">${keys.map((k, n) =>
  `<button type="button" class="sub-tab${n ? "" : " on"}" aria-disabled="true" data-soon="${esc(t(soonKey))}">${t(k)}</button>`).join("")}</div>`;

const DELTA_TABS = ["attr", "narrative", "catalyst", "watch", "files"];
function deltaPage() {
  const body = {
    attr: soonChips(["delta.bucket_all", "delta.bucket_self", "delta.bucket_team", "delta.bucket_market", "delta.bucket_event"], "soon.delta_bucket")
      + gap(t("gap.delta_attr"))
      + gap(t("gap.delta_guidance"))
      + gap(t("gap.delta_verdicts")),
    narrative: gap(t("gap.delta_narrative")),
    catalyst: gap(t("gap.delta_catalyst")),
    watch: gap(t("gap.delta_watch")),
    files: card("", `<p class="meta">${t("delta.files_hint")}</p><div class="actions"><a class="btn" href="#/review">${t("page.review")}</a></div>`, "", "", "delta-panel"),
  }[state.deltaTab] || "";
  const panel = state.deltaTab === "files" ? body : card("", body, "", "", "delta-panel");
  const actions = `<div class="actions">${soonCheck(t("delta.show_handled"), "soon.show_handled")}${soonCheck(t("common.dry_run"), "soon.dry_run")}`
    + `<button type="button" class="btn btn-brand" data-intake="upload" data-testid="intake-upload">${t("delta.import")}</button></div>`;
  const kpis = ["attr", "narrative", "catalyst", "watch"].map(k =>
    `<button type="button" class="kpi" aria-disabled="true" data-soon="${esc(t("soon.delta_counts"))}"><span class="kpi-v">—</span><span class="kpi-l">${t(`delta.kpi_${k}`)}</span></button>`).join("");
  return pageHead(t("page.delta"), t("lead.delta"), actions)
    + `<div class="kpis">${kpis}</div>`
    + `<div class="sub-tabs">${DELTA_TABS.map(k => `<button type="button" class="sub-tab${state.deltaTab === k ? " on" : ""}" data-delta-tab="${k}" data-testid="delta-tab-${k}">${t(`delta.${k}`)}</button>`).join("")}</div>`
    + panel;
}

function semanticsPage() {
  const actions = `<div class="actions">${soonBtn(t("semantics.add_edge"), "soon.add_edge")}${soonBtn(t("semantics.run_impact"), "soon.run_impact", "btn-brand")}</div>`;
  return pageHead(t("page.semantics"), t("lead.semantics"), actions)
    + `<div class="lib-frame">`
    + card(t("semantics.tree"), gap(t("gap.semantics_tree")), "", "", "semantics-tree")
    + `<div>`
    + card(t("semantics.splc"), gap(t("gap.semantics_splc")), "", "", "semantics-splc")
    + card(t("semantics.drives"), soonChips(["semantics.dir_all", "semantics.dir_pos", "semantics.dir_neg"], "soon.drives_dir")
      + gap(t("gap.semantics_drives"))
      + `<div class="actions">${soonBtn(t("semantics.shock_up"), "soon.run_impact", "btn-sm")}${soonBtn(t("semantics.shock_down"), "soon.run_impact", "btn-sm")}</div>`, "", "", "semantics-drives")
    + card(t("semantics.records"), gap(t("gap.semantics_records")), "", "", "semantics-records")
    + `</div></div>`;
}

async function catalystsPage(home, c) {
  const byId = Object.fromEntries(c.theses.map(x => [x.id, x]));
  const questions = c.changed.filter(r => r.kind === "question");
  const mine = home.upcoming;
  const coming = mine.map(r => card(`${glyph(r.polarity)}${esc(r.text)}`,
    `<div class="meta">${esc(r.company.name)} · ${t("mobile.event_due")} ${esc(r.date)}</div>
     <div class="actions"><button type="button" class="btn btn-sm" aria-disabled="true" data-soon="${esc(t("soon.catalyst_mark"))}">${t("catalyst.mark")}</button></div>`,
    pill(esc(r.date), "brand"), r.company.id === state.cov ? "focus" : "")).join("");
  const asked = questions.map(r => card(esc(c.labels[`question_${r.question.number}`] || ""),
    `<div class="side">${glyph(r.question.polarity)}${esc(r.question.subject)}</div>${byId[r.question.thesis_id] ? `<div class="meta">${esc(byId[r.question.thesis_id].statement)}</div>` : ""}
     <div class="actions"><button type="button" class="btn btn-sm btn-brand" aria-disabled="true" data-soon="${esc(t("soon.answer"))}">${t("mobile.answer")}</button></div>`,
    r.date ? pill(esc(r.date), "warn") : "")).join("");
  return pageHead(t("page.catalysts"), t("lead.catalysts"))
    + (home.pm ? "" : empty(t("choose_pm")))
    + (asked ? `<h2 class="group-h">${t("mobile.question")} · ${esc(c.company.name)}</h2>${asked}` : "")
    + `<h2 class="group-h">${t("home.coming_up")}</h2><div class="grid-2">${coming || empty(t("mobile.empty_coming"))}</div>`;
}

async function observationsPage(c) {
  const m = c.market;
  const diffs = c.theses.filter(x => x.difference?.pm_forecast);
  return pageHead(t("page.observations"), t("lead.observations", { name: c.company.name }))
    + `<div class="grid-2">`
    + card(`${m ? glyph(m.sentiment) : ""}${t("obs.market")}`, m ? `<p class="stmt">${esc(m.summary)}</p>
        <div class="sub-l">${t("mobile.theses")}</div>
        ${m.market_theses.map(x => `<div class="side">${glyph(x.sentiment)}${esc(x.statement)}</div>`).join("") || empty(t("mobile.empty_stored"))}
        <div class="sub-l">${t("mobile.earlier_versions")}</div>
        ${m.earlier_versions.map(p => `<div class="side"><span class="meta">${esc(p.as_of)}</span> ${glyph(p.sentiment)}${esc(p.summary)}</div>`).join("") || empty(t("mobile.empty_stored"))}`
        : empty(t("mobile.empty_market")), m?.as_of ? pill(esc(m.as_of)) : "", "", "observations-market")
    + card(t("obs.differences"), diffs.map(x => `<div class="row"><b>${glyph(x.sentiment)}${esc(x.statement)}</b>
        <div class="meta">${pill(t("obs.yours"), "brand")} ${bound(x.difference.pm_forecast)} &nbsp; ${pill(t("obs.house"), "ok")} ${bound(x.difference.house_forecast)}</div></div>`).join("") || empty(t("mobile.empty_stored")), "", "", "observations-differences")
    + card("", gap(t("gap.observations", { name: c.company.name })), "", "span")
    + `</div>`;
}

// Earnings, in Kai's layout: ① calendar, ② report analysis with a–d. Section a shows each company's reported actuals
// from GET /v1/financials, the current value (latest vintage) of every period and metric as the backend chose it.
const amount = amountFormat(lang);
async function earningsPage() {
  const { companies } = await api("/v1/financials");
  const section = (key, inner) => sub(t(key), inner);
  let actuals = empty(t("earnings.none"));
  if (companies.length) {
    const c = companies.find(x => x.id === state.earnings) || companies[0];
    const chips = companies.length > 1 ? `<div class="sub-tabs">${companies.map(x =>
      `<button type="button" class="sub-tab${x.id === c.id ? " on" : ""}" data-earnings-company="${esc(x.id)}" data-testid="earnings-company">${esc(x.fmp_symbol || x.name)}</button>`).join("")}</div>` : "";
    const metrics = [...new Set(c.values.map(v => v.metric))];
    // Periods are DateRanges: rangeKey keeps the API's half-open bounds, rangeText shows the first and last day.
    const periods = [...new Map(c.values.map(v => [rangeKey(v.period), v])).values()];
    const cell = (p, m) => {
      const v = c.values.find(x => x.metric === m && rangeKey(x.period) === rangeKey(p.period));
      const low = decimal(v?.low), high = decimal(v?.high);
      if (low == null) return '<td class="num"></td>';
      const shown = high == null || low === high ? amount(low) : `${amount(low)} – ${amount(high)}`;
      return `<td class="num" data-metric="${esc(m)}" data-period="${esc(rangeKey(p.period))}" title="${esc(t("earnings.as_of", { date: (v.as_of || "").slice(0, 10) }))}">${esc(shown)}</td>`;
    };
    const rows = periods.map(p => `<tr><td><b>${esc(p.fiscal_period || rangeText(p.period))}</b>
        <div class="meta">${esc(rangeText(p.period))}</div></td>${metrics.map(m => cell(p, m)).join("")}</tr>`).join("");
    const currency = [...new Set(c.values.map(v => enumTail(v.currency, "CURRENCY")).filter(Boolean))].join(", ");
    actuals = chips + `<div class="tbl-cap"><span>${esc(c.name)}${currency ? ` · ${esc(currency)}` : ""}</span>${pill(t("earnings.actuals"), "ok")}</div>`
      + `<div class="tbl-wrap"><table class="tbl" data-testid="actuals"><thead><tr><th>${t("earnings.period")}</th>${metrics.map(m => `<th class="num">${esc(m)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;
  }
  const windows = `<div class="sub-tabs chips tight">${["1d", "7d", "30d", "60d"].map((w, n) =>
    `<button type="button" class="sub-tab${n ? "" : " on"}" aria-disabled="true" data-soon="${esc(t("soon.earnings_window"))}">${t(`earnings.win_${w}`)}</button>`).join("")}</div>`;
  return pageHead(t("page.earnings"), t("lead.earnings"), `<div class="actions">${soonCheck(t("common.dry_run"), "soon.dry_run")}</div>`)
    + card(t("earnings.calendar"), gap(t("gap.earnings_calendar")), "", "", "earnings-calendar")
    + card(t("earnings.reports"),
      gap(t("gap.earnings_reports"))
      + section("earnings.a", actuals + gap(t("gap.earnings_a")))
      + section("earnings.b", gap(t("gap.earnings_b")))
      + section("earnings.c", `<div class="actions">${soonBtn(t("earnings.ai_narrative"), "soon.earnings_ai", "btn-sm")}</div>` + gap(t("gap.earnings_c")))
      + section("earnings.d", gap(t("gap.earnings_d"))), windows, "", "earnings-reports");
}

async function thesisPage(c) {
  const live = c.theses.filter(x => !x.archived);
  const counts = GROUP_ORDER.map(g => [g, c.theses.filter(x => x.group === g).length]).filter(([, n]) => n);
  const shown = state.thesisFilter === "all" ? live : c.theses.filter(x => x.group === state.thesisFilter);
  const chip = (k, label) => `<button type="button" class="sub-tab${state.thesisFilter === k ? " on" : ""}" data-thesis-filter="${k}" data-testid="thesis-filter-${k}">${label}</button>`;
  const rows = shown.map(x => `<tr data-soon="${esc(t("soon.thesis_detail"))}" class="click">
      <td>${glyph(x.sentiment)}${esc(x.statement)}</td>
      <td>${pill(esc(GROUP_LABEL[x.group] || x.group), GROUP_PILL[x.group])}</td>
      <td>${x.mine ? pill(t("mobile.you"), "brand") : esc(x.owner || t("thesis.no_owner"))}</td>
      <td class="meta">${esc(x.updated_at.slice(0, 10))}</td></tr>`).join("");
  return pageHead(t("page.thesis"), t("lead.thesis", { name: c.company.name }),
      `<button type="button" class="btn btn-brand" aria-disabled="true" data-soon="${esc(t("soon.thesis_add"))}">${t("thesis.add")}</button>`)
    + `<div class="sub-tabs">${chip("all", `${t("mobile.filter_all")} (${live.length})`)}${counts.map(([g, n]) => chip(g, `${GROUP_LABEL[g]} (${n})`)).join("")}</div>`
    + card("", rows ? `<table class="tbl"><thead><tr><th>${t("thesis.statement")}</th><th>${t("thesis.status")}</th><th>${t("thesis.owner")}</th><th>${t("mobile.sort_edited")}</th></tr></thead><tbody>${rows}</tbody></table>` : empty(t("mobile.empty_theses")), "", "", "thesis-list")
    + gap(t("gap.thesis"));
}

const gapPage = (id, lead, text) => pageHead(t(`page.${id}`), lead) + gap(text);

// ---- Router ----
// ARIA that follows from the markup: a chip or tab that is on is pressed; a greyed-out control describes what it
// waits for, so an agent reading the accessibility tree learns what a click would only toast.
function annotate(root) {
  root.querySelectorAll(".sub-tab").forEach(el => el.setAttribute("aria-pressed", String(el.classList.contains("on"))));
  root.querySelectorAll("[data-soon]").forEach(el => el.setAttribute("aria-description", t("soon.toast", { what: el.dataset.soon })));
}
// body[data-state] says whether the page on screen is loading, ready or failed; #screen[data-page] says which page.
let rendering = 0;
async function render() {
  const page = location.hash.replace(/^#\/?/, "").split("/")[0] || "home";
  state.page = PAGES.some(p => p.id === page) ? page : "home";
  const mine = ++rendering;
  document.body.dataset.state = "loading";
  try {
    const [home, coverage, queue] = await Promise.all([api("/api/home"), api("/api/coverage"), api("/v1/review-queue").catch(() => null)]);
    await renderChrome(home, coverage, queue);
    const company = state.cov ? await api(`/api/companies/${encodeURIComponent(state.cov)}`) : null;
    const needs = fn => company ? fn(company) : pageHead(t(`page.${state.page}`), "") + empty(t("choose_company"));
    const html = `<div class="page" data-testid="page-${state.page}">${await ({
      home: () => homePage(home, queue),
      library: () => libraryPage(queue),
      review: () => reviewQueuePage(),
      delta: () => deltaPage(),
      earnings: () => earningsPage(),
      semantics: () => semanticsPage(),
      catalysts: () => needs(c => catalystsPage(home, c)),
      observations: () => needs(observationsPage),
      thesis: () => needs(thesisPage),
      skills: () => gapPage("skills", t("lead.skills"), t("gap.skills")),
    }[state.page])()}</div>`;
    if (mine !== rendering) return; // a newer render started meanwhile; it owns the screen
    screenEl.innerHTML = html;
    screenEl.dataset.page = state.page;
    annotate(screenEl);
    document.body.dataset.state = "ready";
  } catch (err) {
    if (mine !== rendering) return;
    screenEl.innerHTML = `<div class="page"><div class="error" role="alert" data-testid="error">${t("error.backend", { api: `<code>${esc(API || t("error.not_set"))}</code>`, message: esc(err.message) })}<br><br>
      ${t("error.backend_check", { config: "<code>config.js</code>", cors: "<code>CORS_ORIGINS</code>", origin: `<code>${esc(location.origin)}</code>` })}</div></div>`;
    screenEl.dataset.page = state.page;
    document.body.dataset.state = "error";
  }
  screenEl.scrollTop = 0;
}
addEventListener("hashchange", render);

// ---- Toast, drawer, modal ----
let timer;
function toast(text) {
  const el = document.getElementById("toast");
  el.textContent = text; el.classList.add("on");
  clearTimeout(timer); timer = setTimeout(() => el.classList.remove("on"), 2600);
}
const bg = document.getElementById("drawer-bg"), drawer = document.getElementById("ask-drawer"), modal = document.getElementById("note-modal");
function openLayer(el) { el.inert = false; el.classList.add("open"); bg.classList.add("open"); el.querySelector("input, textarea")?.focus(); }
function closeLayers() { [drawer, modal].forEach(el => { el.inert = true; el.classList.remove("open"); }); bg.classList.remove("open"); }
bg.onclick = closeLayers;
document.addEventListener("keydown", e => { if (e.key === "Escape") closeLayers(); });
document.querySelectorAll("[data-close]").forEach(b => { b.onclick = closeLayers; });

// Ask: the backend's read-only agent (POST /api/chat).
function paintChat() {
  document.getElementById("ask-log").innerHTML = state.chat.log.map(m => `<div class="msg ${m.who}">${esc(m.text)}</div>`).join("")
    || `<p class="meta">${t("desktop.ask_hint")}</p>`;
}
async function ask(question) {
  if (!question.trim() || state.chat.busy) return;
  openLayer(drawer);
  state.chat.busy = true;
  state.chat.log.push({ who: "me", text: question }, { who: "bot", text: t("desktop.asking") });
  paintChat();
  try {
    const r = await postJson("/api/chat", { message: question, session_id: state.chat.session || null }, t("error.ask_failed"));
    state.chat.session = r.session_id || state.chat.session;
    state.chat.log[state.chat.log.length - 1].text = r.reply || r.error || "";
  } catch (err) {
    state.chat.log[state.chat.log.length - 1].text = err.message;
  }
  state.chat.busy = false; paintChat();
}
document.getElementById("open-ask").onclick = () => { paintChat(); openLayer(drawer); };
document.getElementById("ask-form").onsubmit = e => {
  e.preventDefault(); const input = document.getElementById("ask-input"); ask(input.value); input.value = "";
};

// Paste a note: POST /api/notes for the focus company, then follow its job.
async function openNote() {
  const c = state.cov ? await api(`/api/companies/${encodeURIComponent(state.cov)}`).catch(() => null) : null;
  document.getElementById("note-heading").textContent = c ? t("mobile.new_note", { name: c.company.name }) : t("nav.notes_new");
  modal.dataset.company = c?.company.id || "";
  modal.dataset.target = "";
  modal.querySelector('button[type="submit"]').textContent = t("mobile.process");
  document.getElementById("note-status").textContent = "";
  openLayer(modal);
}
// Library and Delta intake: the same dialog, stored into the Postgres ontology as a source with its paragraphs
// (POST /v1/documents/ingest). An upload reads a .md or .txt file in the browser and fills the dialog to check first.
function openIntake(mode, title = "", content = "") {
  const form = document.getElementById("note-form");
  document.getElementById("note-heading").textContent = t(mode === "upload" ? "intake.upload_h" : "intake.page_h");
  modal.dataset.target = "source";
  form.elements.title.value = title; form.elements.content.value = content;
  modal.querySelector('button[type="submit"]').textContent = t("intake.save");
  document.getElementById("note-status").textContent = "";
  openLayer(modal);
}
const picker = Object.assign(document.createElement("input"), { type: "file", accept: ".md,.markdown,.txt,text/plain,text/markdown" });
picker.onchange = async () => {
  const file = picker.files[0]; picker.value = "";
  if (!file) return;
  if (!/\.(md|markdown|txt)$/i.test(file.name)) return toast(t("intake.file_type"));
  openIntake("upload", file.name.replace(/\.(md|markdown|txt)$/i, ""), await file.text());
};
document.getElementById("open-note").onclick = openNote;
document.getElementById("note-form").onsubmit = async e => {
  e.preventDefault();
  const form = e.target, status = document.getElementById("note-status"), button = form.querySelector('button[type="submit"]');
  if (button.disabled) return;
  button.disabled = true; status.textContent = t("mobile.saving");
  if (modal.dataset.target === "source") {
    try {
      const out = await postJson("/v1/documents/ingest", { title: form.elements.title.value, content: form.elements.content.value }, t("intake.failed"));
      status.textContent = out.state === "unchanged" ? t("intake.unchanged") : t("intake.stored", { count: out.span_count });
      cache.clear(); render();
    } catch (err) { status.textContent = err.message || t("intake.failed"); }
    button.disabled = false; return;
  }
  let saved;
  try {
    saved = await postJson("/api/notes", { title: form.elements.title.value, content: form.elements.content.value, company_id: modal.dataset.company || null }, t("mobile.save_failed"));
  } catch (err) { status.textContent = err.message || t("mobile.save_failed"); button.disabled = false; return; }
  status.textContent = t("mobile.processing");
  try { await waitForJob(saved.job_id, t("mobile.process_failed")); status.textContent = t("mobile.processed"); cache.clear(); render(); }
  catch (err) { status.textContent = `${t("mobile.process_failed")} ${err.message || ""}`; }
  button.disabled = false;
};

// Accept or discard a review item, with the reason typed beside it, then read the queue again. An item someone else
// decided (409) or that is gone (404) can't be decided here any more: say so and read the queue again too.
async function decide(button) {
  const row = button.closest("[data-item]"); if (!row || button.disabled) return;
  const reason = row.querySelector('[name="reason"]').value.trim();
  row.querySelectorAll("button, input").forEach(el => { el.disabled = true; });
  try {
    await postJson(`/v1/review-queue/${encodeURIComponent(row.dataset.item)}/${button.dataset.decide}`, reason ? { reason } : {}, t("queue.decide_failed"));
    toast(t(button.dataset.decide === "accept" ? "queue.accepted" : "queue.discarded"));
    cache.clear(); render();
  } catch (err) {
    toast(errorMessage(err, "queue_error", t("queue.decide_failed")));
    if (err.status === 404 || err.status === 409) { cache.clear(); render(); return; }
    row.querySelectorAll("button, input").forEach(el => { el.disabled = false; });
  }
}

// ---- Page events ----
document.getElementById("pm").onchange = e => { state.pm = e.target.value; remember.set("ontalpha.pm", state.pm); cache.clear(); render(); };
document.getElementById("cov-chips").onclick = e => {
  const b = e.target.closest("[data-cov]"); if (!b) return;
  state.cov = b.dataset.cov; remember.set("ontalpha.desktop.company", state.cov); render();
};
screenEl.addEventListener("click", e => {
  const go = e.target.closest("[data-go-cov]");
  if (go) { state.cov = go.dataset.goCov; remember.set("ontalpha.desktop.company", state.cov); if (go.dataset.delta) state.deltaTab = go.dataset.delta; }
  const soon = e.target.closest("[data-soon]"); if (soon) { e.preventDefault(); return toast(t("soon.toast", { what: soon.dataset.soon })); }
  const dt = e.target.closest("[data-delta-tab]"); if (dt) { state.deltaTab = dt.dataset.deltaTab; return render(); }
  const rk = e.target.closest("[data-review-kind]"); if (rk) { state.reviewKind = rk.dataset.reviewKind; return render(); }
  const dec = e.target.closest("[data-decide]"); if (dec) return decide(dec);
  const tf = e.target.closest("[data-thesis-filter]"); if (tf) { state.thesisFilter = tf.dataset.thesisFilter; return render(); }
  const ec = e.target.closest("[data-earnings-company]"); if (ec) { state.earnings = ec.dataset.earningsCompany; return render(); }
  if (e.target.closest("[data-open-note]")) return openNote();
  const ik = e.target.closest("[data-intake]"); if (ik) return ik.dataset.intake === "upload" ? picker.click() : openIntake("page");
  if (e.target.closest("[data-refresh]")) { cache.clear(); render(); return toast(t("home.refreshed")); }
});
screenEl.addEventListener("submit", e => {
  if (e.target.id !== "home-ask") return;
  e.preventDefault(); ask(e.target.elements.q.value); e.target.elements.q.value = "";
});

document.querySelectorAll("[data-label]").forEach(el => { el.textContent = t(el.dataset.label); });
document.querySelectorAll("[data-aria-label]").forEach(el => { el.setAttribute("aria-label", t(el.dataset.ariaLabel)); });
const langSel = document.getElementById("lang"); // absent from an index.html cached before the picker existed
if (langSel) {
  langSel.value = lang;
  langSel.onchange = () => {
    remember.set("ontalpha.lang", langSel.value);
    const url = new URL(location.href); url.searchParams.delete("lang");
    history.replaceState(null, "", url); location.reload();
  };
}
document.getElementById("ask-input").placeholder = t("desktop.ask_hint");
render();

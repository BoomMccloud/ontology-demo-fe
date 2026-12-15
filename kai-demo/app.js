// Kai demo: the researcher desktop workbench from the client's mockup (Kai R0 v2), read from the backend's JSON
// API. Every value on screen is a record the API returned (with its id) or a fixed label. The app holds no data and
// applies no domain rule. Where a page needs something the API doesn't return, it says which.
import { LABELS } from "./labels.js";

const API = (window.ONTALPHA_CONFIG?.apiBase || "").replace(/\/$/, "");
const t = (key, vars = {}) => (LABELS[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const remember = {
  get: key => { try { return localStorage.getItem(key) || ""; } catch { return ""; } },
  set: (key, value) => { try { localStorage.setItem(key, value); } catch { /* private window */ } },
};

// ---- API ----
const cache = new Map();
async function api(path) {
  const pm = state.pm ? `${path.includes("?") ? "&" : "?"}pm=${encodeURIComponent(state.pm)}` : "";
  const url = `${API}${path}${pm}`;
  if (!cache.has(url)) {
    cache.set(url, fetch(url).then(async r => {
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(typeof body.detail === "string" ? body.detail : `${r.status} ${r.statusText}`);
      return body;
    }).catch(err => { cache.delete(url); throw err; }));
  }
  return cache.get(url);
}
async function postJson(path, body, fallback) {
  const r = await fetch(`${API}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await r.json().catch(() => ({}));
  if (!r.ok && !result.reply) throw new Error(typeof result.detail === "string" ? result.detail : fallback);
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
const stance = v => ["positive", "supports"].includes(v) ? "up" : ["mixed", "neutral"].includes(v) ? "mixed" : v ? "down" : "";
const glyph = v => { const s = stance(v); return s ? `<span class="g ${s}" role="img" aria-label="${STANCE_LABEL[s]}">${GLYPH[s]}</span> ` : ""; };
const bound = f => `${esc(f.metric)} ${OP[f.operator] || esc(f.operator)} ${esc(f.threshold)}`;
const GROUP_LABEL = { alert: t("mobile.filter_alert"), draft: t("mobile.filter_draft"), watching: t("thesis.status_watching"),
  accept: t("mobile.filter_accept"), reject: t("mobile.filter_reject"), archived: t("mobile.filter_archived") };
const GROUP_ORDER = ["alert", "draft", "watching", "accept", "reject", "archived"];
const GROUP_PILL = { alert: "warn", draft: "", watching: "brand", accept: "ok", reject: "", archived: "" };
const pill = (text, cls = "") => `<span class="pill ${cls}">${text}</span>`;
const card = (title, inner, extra = "", cls = "") => `<section class="card ${cls}">${title ? `<div class="card-h"><span class="card-t">${title}</span>${extra}</div>` : ""}${inner}</section>`;
const empty = text => `<div class="empty">${esc(text)}</div>`;
// A part of the page the API can't fill yet: says what is missing, never invents it.
const gap = text => `<div class="gap"><b>${t("missing")}</b> ${esc(text)}</div>`;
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
  thesisFilter: "all",
  earnings: "",
  chat: { session: "", log: [], busy: false },
};
const screenEl = document.getElementById("screen");

// ---- Chrome: PM chooser, coverage chips, menu ----
async function renderChrome(home, coverage) {
  const sel = document.getElementById("pm");
  sel.innerHTML = [`<option value="">${t("desktop.no_pm")}</option>`, ...home.pm_choices.map(p => `<option${p === state.pm ? " selected" : ""}>${esc(p)}</option>`)].join("");
  document.getElementById("today").textContent = t("desktop.today", { date: home.today });
  const mine = coverage.companies.filter(c => c.mine);
  const list = mine.length ? mine : coverage.companies;
  if (!list.some(c => c.id === state.cov)) state.cov = list[0]?.id || "";
  document.getElementById("cov-chips").innerHTML = list.map(c =>
    `<button type="button" class="cov-chip${c.id === state.cov ? " on" : ""}" data-cov="${esc(c.id)}" title="${esc(c.name)}">${esc(c.ticker || c.name)}</button>`).join("")
    || `<span class="sb-note">${t("choose_pm")}</span>`;
  const badge = { home: home.changed.length, catalysts: home.upcoming.length };
  let last = null;
  document.getElementById("nav").innerHTML = PAGES.map(p => {
    const head = p.group && p.group !== last ? `<div class="sb-group">${t(p.group)}</div>` : "";
    last = p.group;
    return `${head}<a class="nav-item${p.id === state.page ? " on" : ""}" href="#/${p.id}"${p.id === state.page ? ' aria-current="page"' : ""}>
      <span>${t(`page.${p.id}`)}</span>${badge[p.id] ? `<span class="nav-badge">${badge[p.id]}</span>` : ""}</a>`;
  }).join("");
}

// ---- Pages ----
async function homePage(home) {
  if (!home.pm) return pageHead(t("page.home"), t("lead.home")) + empty(t("choose_pm"));
  const coming = home.upcoming.map(r => `<a class="row click" href="#/catalysts" data-go-cov="${esc(r.company.id)}">
      <div class="row-h"><b>${glyph(r.polarity)}${esc(r.text)}</b>${pill(esc(r.date), r.date_kind === "by_date" ? "brand" : "")}</div>
      <div class="meta">${esc(r.company.name)} · ${r.date_kind === "by_date" ? t("mobile.event_due") : esc(r.date_kind)}</div></a>`).join("");
  const questions = home.changed.filter(r => r.questions);
  const todo = questions.map(r => `<a class="row click" href="#/delta" data-go-cov="${esc(r.company.id)}" data-delta="catalyst">
      <div class="row-h"><b>${esc(r.company.name)}</b>${pill(`${r.questions} ${t("mobile.question").toLowerCase()}${r.questions > 1 ? "s" : ""}`, "warn")}</div></a>`).join("");
  const changed = home.changed.map(r => {
    const parts = [r.new_evidence && `${r.new_evidence} ${t("home.new_evidence").toLowerCase()}`, r.questions && `${r.questions} ${t("mobile.question").toLowerCase()}`, r.consensus_rebuilt && t("mobile.consensus_rebuilt")].filter(Boolean);
    return `<a class="row click" href="#/delta" data-go-cov="${esc(r.company.id)}"><div class="row-h"><b>${esc(r.company.name)}</b>${r.last ? pill(esc(r.last)) : ""}</div>
      <div class="meta">${esc(parts.join(" · "))}</div></a>`;
  }).join("");
  return pageHead(t("page.home"), t("lead.home"))
    + `<div class="grid-2">`
    + card(`① ${t("home.todo")}`, `<div class="grid-2 inner">
        <div><div class="sub-t">${t("mobile.question")}</div>${todo || empty(t("mobile.empty_changed"))}</div>
        <div><div class="sub-t">${t("home.coming_up")}</div>${coming || empty(t("mobile.empty_coming"))}</div></div>`, "", "span")
    + card(`② ${t("mobile.what_changed")}`, changed || empty(t("mobile.empty_changed")), pill(t("mobile.last_30_days")))
    + card(`③ ${t("home.price_moves")}`, gap("Daily prices and target prices for each coverage company. No price records are stored."))
    + card(`④ ${t("home.ask")}`, `<p class="meta">${t("desktop.ask_hint")}</p>
        <form class="ask-inline" id="home-ask"><textarea class="textarea" name="q" rows="3" aria-label="Question"></textarea>
        <div class="right"><button type="submit" class="btn btn-brand">${t("desktop.send")}</button></div></form>`, "", "span")
    + `</div>`;
}

// Library, Review, Delta and Semantics read the Postgres ontology. None of their endpoints exist yet, so each
// section of Kai's layout says which endpoint it waits for (kai-demo/api-needs.md).
function libraryPage() {
  return pageHead(t("page.library"), t("lead.library"))
    + `<div class="lib-frame">`
    + card(t("library.folders"), `<a class="side-link on" href="#/library">${t("library.all")}</a>
        <a class="side-link" href="#/review">${t("library.inbox")}</a>`
      + gap("Libraries, folders, visibility (private draft, team shared, compliance restricted), lock and archive. Stored in this service and movable to Context later (decision 3); no endpoint yet."))
    + card(t("library.all"),
      gap("Every source as a card: title, date, format, visibility, lock, and how many spans were read from it: GET /v1/sources?filter=&q= (step 1b). FMP responses are stored as sources today, with no endpoint.")
      + gap("Opening a source: its text, its spans, and the records read from them (observations, guidance, views, edges): GET /v1/sources/{id}, a SourceDetail (step 1b)."))
    + `</div>`;
}

function reviewQueuePage() {
  return pageHead(t("page.review"), t("lead.review_queue"))
    + card(t("queue.pending"),
      gap("Each proposal the models made from a new source: the proposed record, the span it cites, the model and when: GET /v1/review-queue, a list of ReviewItem (step 1b).")
      + gap("Accept, which writes the record to the ontology, or discard, with a reason: POST /v1/review-queue/{id}/accept and /discard (step 1b). Agents use the same path through MCP tools."));
}

const DELTA_TABS = ["attr", "narrative", "catalyst", "watch", "files"];
function deltaPage() {
  const body = {
    attr: gap("Two values on one key (subject, metric, period), earlier and later, each with its source span, in four buckets: ① your own update, ② team against individual, ③ against market expectation, ④ attribute news inside events: GET /v1/differences?bucket= (step 1c; ② needs step 2's researchers, ③ market consensus later).")
      + gap("The company's guidance on the same key next to each difference: the latest GuidanceRecord (step 1b), inside each Difference.")
      + gap("Accept, Both right, Watch or Reject, with a reason: POST /v1/verdicts (step 2)."),
    narrative: gap("Narratives with their evidence, beat or miss attribution, and new relationships between companies: GET /v1/differences?kind=relation (edges in step 1b, comparison in 1c; narratives later)."),
    catalyst: gap("Events whose timing or likelihood changed: a Difference on events (events in step 1b, comparison in 1c)."),
    watch: gap("Items a researcher chose to watch, and each new value matched against them: stored verdicts (step 2)."),
    files: card("", `<p class="meta">${t("delta.files_hint")}</p><div class="actions"><a class="btn" href="#/review">${t("page.review")}</a></div>`),
  }[state.deltaTab] || "";
  return pageHead(t("page.delta"), t("lead.delta"))
    + `<div class="sub-tabs">${DELTA_TABS.map(k => `<button type="button" class="sub-tab${state.deltaTab === k ? " on" : ""}" data-delta-tab="${k}">${t(`delta.${k}`)}</button>`).join("")}</div>`
    + body;
}

function semanticsPage() {
  return pageHead(t("page.semantics"), t("lead.semantics"))
    + `<div class="lib-frame">`
    + card(t("semantics.tree"), gap("Companies, sectors and other entities as a tree: GET /v1/entities. FMP creates companies today; step 1b adds the entities notes name."))
    + `<div>`
    + card(t("semantics.splc"), gap("Suppliers upstream, customers downstream and competitors of the chosen company: SUPPLIES_TO and COMPETES_WITH edges with the entities they name, GET /v1/entities/{id}/network (edges in step 1b)."))
    + card(t("semantics.drives"), gap("What drives what, with sensitivity and lag (DRIVES edges), and how a change travels through the network: the same endpoint; the propagation is a backend rule (later)."))
    + card(t("semantics.records"), gap("The company's current observations, guidance and views: GET /v1/entities/{id} (step 1b). Locking or adding an edge stores a change record (decision 5)."))
    + `</div></div>`;
}

async function catalystsPage(home, c) {
  const byId = Object.fromEntries(c.theses.map(x => [x.id, x]));
  const questions = c.changed.filter(r => r.kind === "question");
  const mine = home.upcoming;
  const coming = mine.map(r => card(`${glyph(r.polarity)}${esc(r.text)}`,
    `<div class="meta">${esc(r.company.name)} · ${t("mobile.event_due")} ${esc(r.date)}</div>
     <div class="actions"><button type="button" class="btn btn-sm" aria-disabled="true" data-soon="Marking a catalyst's event by hand, with no matching event, needs a job for it (researcher-ontology-changes ledger)">${t("catalyst.mark")}</button></div>`,
    pill(esc(r.date), "brand"), r.company.id === state.cov ? "focus" : "")).join("");
  const asked = questions.map(r => card(esc(c.labels[`question_${r.question.number}`] || ""),
    `<div class="side">${glyph(r.question.polarity)}${esc(r.question.subject)}</div>${byId[r.question.thesis_id] ? `<div class="meta">${esc(byId[r.question.thesis_id].statement)}</div>` : ""}
     <div class="actions"><button type="button" class="btn btn-sm btn-brand" aria-disabled="true" data-soon="Answering a question">${t("mobile.answer")}</button></div>`,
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
        <div class="sub-t">${t("mobile.theses")}</div>
        ${m.market_theses.map(x => `<div class="side">${glyph(x.sentiment)}${esc(x.statement)}</div>`).join("") || empty(t("mobile.empty_stored"))}
        <div class="sub-t">${t("mobile.earlier_versions")}</div>
        ${m.earlier_versions.map(p => `<div class="side"><span class="meta">${esc(p.as_of)}</span> ${glyph(p.sentiment)}${esc(p.summary)}</div>`).join("") || empty(t("mobile.empty_stored"))}`
        : empty(t("mobile.empty_market")), m?.as_of ? pill(esc(m.as_of)) : "")
    + card(t("obs.differences"), diffs.map(x => `<div class="row"><b>${glyph(x.sentiment)}${esc(x.statement)}</b>
        <div class="meta">${pill(t("obs.yours"), "brand")} ${bound(x.difference.pm_forecast)} &nbsp; ${pill(t("obs.house"), "ok")} ${bound(x.difference.house_forecast)}</div></div>`).join("") || empty(t("mobile.empty_stored")))
    + card("", gap(`The observations on ${c.company.name} (reported actuals, guidance and what each source said), and each thesis's forecasts, need endpoints. Today the API returns a forecast only where it differs from the house.`), "", "span")
    + `</div>`;
}

// Earnings, in Kai's layout: ① calendar, ② report analysis with a–d. Section a shows each company's reported actuals
// from GET /v1/financials, the current value (latest vintage) of every period and metric as the backend chose it.
const amount = v => Math.abs(v) >= 1e6
  ? new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 2 }).format(v)
  : new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(v);
async function earningsPage() {
  const { companies } = await api("/v1/financials");
  const section = (key, inner) => `<div class="sec-h">${t(key)}</div>${inner}`;
  let actuals = empty(t("earnings.none"));
  if (companies.length) {
    const c = companies.find(x => x.id === state.earnings) || companies[0];
    const chips = companies.length > 1 ? `<div class="sub-tabs">${companies.map(x =>
      `<button type="button" class="sub-tab${x.id === c.id ? " on" : ""}" data-earnings-company="${esc(x.id)}">${esc(x.fmp_symbol || x.name)}</button>`).join("")}</div>` : "";
    const metrics = [...new Set(c.values.map(v => v.metric))];
    const days = v => v.period ? `${v.period.start} – ${v.period.end}` : "";
    const periods = [...new Map(c.values.map(v => [days(v), v])).values()];
    const cell = (p, m) => {
      const v = c.values.find(x => x.metric === m && days(x) === days(p));
      if (!v) return "<td></td>";
      const shown = v.low === v.high ? amount(v.low) : `${amount(v.low)} – ${amount(v.high)}`;
      return `<td title="${esc(t("earnings.as_of", { date: v.as_of || "" }))}">${esc(shown)}</td>`;
    };
    const rows = periods.map(p => `<tr><td><b>${esc(p.fiscal_period || days(p))}</b>
        <div class="meta">${esc(days(p))}</div></td>${metrics.map(m => cell(p, m)).join("")}</tr>`).join("");
    const currency = [...new Set(c.values.map(v => v.currency).filter(Boolean))].join(", ");
    actuals = chips + `<div class="row-h"><b>${esc(c.name)}${currency ? ` · ${esc(currency)}` : ""}</b>${pill(t("earnings.actuals"), "ok")}</div>`
      + `<table class="tbl"><thead><tr><th>${t("earnings.period")}</th>${metrics.map(m => `<th>${esc(m)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>`;
  }
  return pageHead(t("page.earnings"), t("lead.earnings"))
    + card(t("earnings.calendar"), gap("Each company's last report and next report date: GET /v1/earnings/calendar (step 1c). Next dates need FMP's earnings calendar, which isn't pulled yet. A researcher's date correction is parked."))
    + card(t("earnings.reports"),
      gap("Reports in a window (1d, 7d, 30d, 60d), one tab per filing with its company, period and filing date: GET /v1/earnings/reports?window= (step 1c). Until then, section a shows every reported period.")
      + section("earnings.a", actuals + gap("Market expectation, team view and beat or miss next to each actual: consensus later, team views in step 2, the comparison in GET /v1/earnings/reports."))
      + section("earnings.b", gap("Company guidance for the next period and later: GuidanceRecord from transcripts (step 1b), in each EarningsReport. Market and team expectations later."))
      + section("earnings.c", gap("How the report changes existing narratives, with evidence: NarrativeVersion (later)."))
      + section("earnings.d", gap("Where a beat or miss reaches other companies through DRIVES, SUPPLIES_TO and COMPETES_WITH: GET /v1/entities/{id}/network (edges in step 1b).")));
}

async function thesisPage(c) {
  const live = c.theses.filter(x => !x.archived);
  const counts = GROUP_ORDER.map(g => [g, c.theses.filter(x => x.group === g).length]).filter(([, n]) => n);
  const shown = state.thesisFilter === "all" ? live : c.theses.filter(x => x.group === state.thesisFilter);
  const chip = (k, label) => `<button type="button" class="sub-tab${state.thesisFilter === k ? " on" : ""}" data-thesis-filter="${k}">${label}</button>`;
  const rows = shown.map(x => `<tr data-soon="Thesis detail and editing" class="click">
      <td>${glyph(x.sentiment)}${esc(x.statement)}</td>
      <td>${pill(esc(GROUP_LABEL[x.group] || x.group), GROUP_PILL[x.group])}</td>
      <td>${x.mine ? pill(t("mobile.you"), "brand") : esc(x.owner || t("thesis.no_owner"))}</td>
      <td class="meta">${esc(x.updated_at.slice(0, 10))}</td></tr>`).join("");
  return pageHead(t("page.thesis"), t("lead.thesis", { name: c.company.name }),
      `<button type="button" class="btn btn-brand" aria-disabled="true" data-soon="Adding a thesis from this app">${t("thesis.add")}</button>`)
    + `<div class="sub-tabs">${chip("all", `${t("mobile.filter_all")} (${live.length})`)}${counts.map(([g, n]) => chip(g, `${GROUP_LABEL[g]} (${n})`)).join("")}</div>`
    + card("", rows ? `<table class="tbl"><thead><tr><th>${t("thesis.statement")}</th><th>${t("thesis.status")}</th><th>${t("thesis.owner")}</th><th>${t("mobile.sort_edited")}</th></tr></thead><tbody>${rows}</tbody></table>` : empty(t("mobile.empty_theses")))
    + gap("Thesis detail (its forecasts, catalysts and evidence), editing, settling, and a weight among the narratives you believe.");
}

const gapPage = (id, lead, text) => pageHead(t(`page.${id}`), lead) + gap(text);

// ---- Router ----
async function render() {
  const page = location.hash.replace(/^#\/?/, "").split("/")[0] || "home";
  state.page = PAGES.some(p => p.id === page) ? page : "home";
  try {
    const [home, coverage] = await Promise.all([api("/api/home"), api("/api/coverage")]);
    await renderChrome(home, coverage);
    const company = state.cov ? await api(`/api/companies/${encodeURIComponent(state.cov)}`) : null;
    const needs = fn => company ? fn(company) : pageHead(t(`page.${state.page}`), "") + empty(t("choose_company"));
    screenEl.innerHTML = `<div class="page">${await ({
      home: () => homePage(home),
      library: () => libraryPage(),
      review: () => reviewQueuePage(),
      delta: () => deltaPage(),
      earnings: () => earningsPage(),
      semantics: () => semanticsPage(),
      catalysts: () => needs(c => catalystsPage(home, c)),
      observations: () => needs(observationsPage),
      thesis: () => needs(thesisPage),
      skills: () => gapPage("skills", t("lead.skills"), "Skill records. Their rules aren't defined yet."),
    }[state.page])()}</div>`;
  } catch (err) {
    screenEl.innerHTML = `<div class="page"><div class="error">Couldn't reach the backend at <code>${esc(API || "(not set)")}</code>: ${esc(err.message)}.<br><br>
      Check that it is running, that <code>config.js</code> points at it, and that its <code>CORS_ORIGINS</code> lists <code>${esc(location.origin)}</code>.</div></div>`;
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
    const r = await postJson("/api/chat", { message: question, session_id: state.chat.session || null }, "The question could not be sent.");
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
  document.getElementById("note-status").textContent = "";
  openLayer(modal);
}
document.getElementById("open-note").onclick = openNote;
document.getElementById("note-form").onsubmit = async e => {
  e.preventDefault();
  const form = e.target, status = document.getElementById("note-status"), button = form.querySelector('button[type="submit"]');
  if (button.disabled) return;
  button.disabled = true; status.textContent = t("mobile.saving");
  let saved;
  try {
    saved = await postJson("/api/notes", { title: form.elements.title.value, content: form.elements.content.value, company_id: modal.dataset.company || null }, t("mobile.save_failed"));
  } catch (err) { status.textContent = err.message || t("mobile.save_failed"); button.disabled = false; return; }
  status.textContent = t("mobile.processing");
  try { await waitForJob(saved.job_id, t("mobile.process_failed")); status.textContent = t("mobile.processed"); cache.clear(); render(); }
  catch (err) { status.textContent = `${t("mobile.process_failed")} ${err.message || ""}`; }
  button.disabled = false;
};

// ---- Page events ----
document.getElementById("pm").onchange = e => { state.pm = e.target.value; remember.set("ontalpha.pm", state.pm); cache.clear(); render(); };
document.getElementById("cov-chips").onclick = e => {
  const b = e.target.closest("[data-cov]"); if (!b) return;
  state.cov = b.dataset.cov; remember.set("ontalpha.desktop.company", state.cov); render();
};
screenEl.addEventListener("click", e => {
  const go = e.target.closest("[data-go-cov]");
  if (go) { state.cov = go.dataset.goCov; remember.set("ontalpha.desktop.company", state.cov); if (go.dataset.delta) state.deltaTab = go.dataset.delta; }
  const soon = e.target.closest("[data-soon]"); if (soon) { e.preventDefault(); return toast(`${t("missing")}: ${soon.dataset.soon}.`); }
  const dt = e.target.closest("[data-delta-tab]"); if (dt) { state.deltaTab = dt.dataset.deltaTab; return render(); }
  const tf = e.target.closest("[data-thesis-filter]"); if (tf) { state.thesisFilter = tf.dataset.thesisFilter; return render(); }
  const ec = e.target.closest("[data-earnings-company]"); if (ec) { state.earnings = ec.dataset.earningsCompany; return render(); }
  if (e.target.closest("[data-open-note]")) return openNote();
});
screenEl.addEventListener("submit", e => {
  if (e.target.id !== "home-ask") return;
  e.preventDefault(); ask(e.target.elements.q.value); e.target.elements.q.value = "";
});

document.querySelectorAll("[data-label]").forEach(el => { el.textContent = t(el.dataset.label); });
document.getElementById("ask-input").placeholder = t("desktop.ask_hint");
render();

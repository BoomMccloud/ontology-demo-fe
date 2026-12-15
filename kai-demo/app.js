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
const fileTitle = file => file.replace(/\.(md|txt)$/i, "").replace(/\//g, " / ");

// ---- Navigation (Kai's left menu, from core-journey.md's desktop table) ----
const PAGES = [
  { id: "home", group: null },
  { id: "library", group: "desktop.group_input" },
  { id: "review", group: "desktop.group_input" },
  { id: "earnings", group: "desktop.group_input" },
  { id: "graph", group: "desktop.group_input" },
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
  reviewTab: "narratives",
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
  const todo = questions.map(r => `<a class="row click" href="#/review" data-go-cov="${esc(r.company.id)}" data-review="catalysts">
      <div class="row-h"><b>${esc(r.company.name)}</b>${pill(`${r.questions} ${t("mobile.question").toLowerCase()}${r.questions > 1 ? "s" : ""}`, "warn")}</div></a>`).join("");
  const changed = home.changed.map(r => {
    const parts = [r.new_evidence && `${r.new_evidence} ${t("home.new_evidence").toLowerCase()}`, r.questions && `${r.questions} ${t("mobile.question").toLowerCase()}`, r.consensus_rebuilt && t("mobile.consensus_rebuilt")].filter(Boolean);
    return `<a class="row click" href="#/review" data-go-cov="${esc(r.company.id)}"><div class="row-h"><b>${esc(r.company.name)}</b>${r.last ? pill(esc(r.last)) : ""}</div>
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

async function libraryPage(c) {
  const primary = c.notes.filter(n => n.primary), mentioned = c.notes.filter(n => !n.primary);
  const noteCard = n => `<button type="button" class="file-card" data-soon="The note reader (the note's text and what was read from it)">
      <div class="row-h">${pill("MD", "brand")}${n.primary ? pill(t("mobile.notes_primary"), "ok") : pill(t("mobile.mentioned_in"))}</div>
      <b>${esc(fileTitle(n.file))}</b><div class="meta">${esc(n.publish_date || n.date)}</div></button>`;
  return pageHead(t("page.library"), t("lead.library", { name: c.company.name }),
      `<button type="button" class="btn btn-brand" data-open-note>${t("nav.notes_new")}</button>`)
    + `<div class="grid-3 tight">`
    + card(t("mobile.notes_primary"), primary.length ? `<div class="files">${primary.map(noteCard).join("")}</div>` : empty(t("mobile.empty_notes")), pill(primary.length), "span3")
    + card(t("mobile.mentioned_in"), mentioned.length ? `<div class="files">${mentioned.map(noteCard).join("")}</div>` : empty(t("mobile.empty_notes")), pill(mentioned.length), "span3")
    + card("", gap("Held notes waiting to be accepted, and the job that accepts one (researcher-ontology-changes ledger). Every processed note counts at once today.")
        + gap("All notes across companies, with search: needs a notes list endpoint such as GET /api/notes."), "", "span3")
    + `</div>`;
}

function verdictBar(id) {
  return `<div class="verdict" data-verdict-for="${esc(id)}">
    <input class="input" placeholder="${esc(t("verdict.reason"))}" aria-label="${esc(t("verdict.reason"))}" disabled>
    ${["accept", "both", "watch", "reject"].map(v => `<button type="button" class="btn btn-sm${v === "accept" ? " btn-brand" : ""}" aria-disabled="true"
      data-soon="Saving a verdict (Accept, Watch, Reject or Both right) needs a stored verdict record and a job for it">${t(`verdict.${v}`)}</button>`).join("")}
  </div>`;
}

async function reviewPage(c) {
  const byId = Object.fromEntries(c.theses.map(x => [x.id, x]));
  const suggestions = c.changed.filter(r => r.kind === "suggestion");
  const questions = c.changed.filter(r => r.kind === "question");
  const rebuilt = c.changed.filter(r => r.kind === "consensus");
  const tabs = [["attr", null], ["narratives", suggestions.length], ["catalysts", questions.length], ["market", rebuilt.length], ["watchlist", null]];
  let body = "";
  if (state.reviewTab === "attr") {
    body = gap("Observations that disagree for one subject, attribute and period, each with its direction and note. They need observations with direction, on any subject, in the API (researcher-ontology-changes ledger).");
  } else if (state.reviewTab === "narratives") {
    body = suggestions.map(r => {
      const s = r.record;
      return card(`${esc(s.name)}`, `${s.summary ? `<p class="stmt">${esc(s.summary)}</p>` : ""}
        <div class="meta">${esc(s.date)}${s.author ? ` · ${esc(s.author)}` : ""}</div>
        <div class="sub-t" style="margin-top:8px">${t("mobile.suggested_link")}</div>
        ${s.targets.map(tg => `<div class="side">${pill(esc(t(`thesis.evidence_${tg.polarity}`)), tg.polarity === "supports" ? "ok" : "warn")} ${glyph(byId[tg.thesis_id]?.sentiment)}${esc(byId[tg.thesis_id]?.statement || "")}</div>`).join("")}
        ${verdictBar(s.id)}`, pill(t("home.new_evidence"), "brand"));
    }).join("") || empty(t("mobile.empty_changed"));
  } else if (state.reviewTab === "catalysts") {
    body = questions.map(r => {
      const q = r.question;
      return card(esc(c.labels[`question_${q.number}`] || t(`home.question_${q.number}`)),
        `<div class="side"><span class="lbl-inline">${t("mobile.prediction")}</span> ${glyph(q.polarity)}${esc(q.subject)}</div>
         ${byId[q.thesis_id] ? `<div class="side"><span class="lbl-inline">${t("mobile.thesis")}</span> ${esc(byId[q.thesis_id].statement)}</div>` : ""}
         <div class="actions"><button type="button" class="btn btn-sm btn-brand" aria-disabled="true" data-soon="Answering a question">${t("mobile.answer")}</button></div>`,
        r.date ? pill(esc(r.date)) : "");
    }).join("") || empty(t("mobile.empty_changed"));
    body += gap("A change in a catalyst's timing, likelihood or cause needs each catalyst's earlier expectation in the API.");
  } else if (state.reviewTab === "market") {
    const m = c.market;
    body = (m ? card(`${glyph(m.sentiment)}${t("consensus.heading")}`, `<p class="stmt">${esc(m.summary)}</p>
        ${m.recent_records.map(e => `<div class="side">${pill(esc(e.side === "supports" ? t("mobile.supporting_record") : t("mobile.contradicting_record")), e.side === "supports" ? "ok" : "warn")} ${esc(e.name)} <span class="meta">${esc(e.date || "")}</span></div>`).join("")}`,
        m.as_of ? pill(`${t("mobile.rebuilt")} ${esc(m.as_of)}`) : "") : empty(t("mobile.empty_market")))
      + gap("Market expectations split by source (company guidance, sell-side, survey notes) need observations by who said them in the API.");
  } else {
    body = gap("Watched items, and matching a new observation against them, need a stored watchlist.");
  }
  return pageHead(t("page.review"), t("lead.review", { name: c.company.name }))
    + `<div class="sub-tabs">${tabs.map(([k, n]) => `<button type="button" class="sub-tab${state.reviewTab === k ? " on" : ""}" data-review-tab="${k}">${t(`review.${k}`)}${n != null ? ` (${n})` : ""}</button>`).join("")}</div>`
    + body;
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

// Earnings: each company's reported actuals from GET /v1/financials, the current value (latest vintage) of every
// period and metric as the backend chose it. Guidance and expectations aren't stored yet.
const amount = v => Math.abs(v) >= 1e6
  ? new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 2 }).format(v)
  : new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(v);
async function earningsPage() {
  const { companies } = await api("/v1/financials");
  const head = pageHead(t("page.earnings"), t("lead.earnings_actuals"));
  const later = card("", gap("Earnings dates, guidance and the outlook against expectations aren't stored yet: they will come from notes."), "", "span");
  if (!companies.length) return head + card("", empty(t("earnings.none"))) + later;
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
  return head + chips
    + card(`${esc(c.name)}${currency ? ` · ${esc(currency)}` : ""}`, `<table class="tbl"><thead><tr><th>${t("earnings.period")}</th>${metrics.map(m => `<th>${esc(m)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>`, pill(t("earnings.actuals"), "ok"))
    + later;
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
      library: () => needs(libraryPage),
      review: () => needs(reviewPage),
      earnings: () => earningsPage(),
      graph: () => gapPage("graph", company ? t("lead.graph", { name: company.company.name }) : "", "A company's links (suppliers, customers, themes it is exposed to). Adding or locking a link would go through the corrections endpoint, which exists."),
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
  if (go) { state.cov = go.dataset.goCov; remember.set("ontalpha.desktop.company", state.cov); if (go.dataset.review) state.reviewTab = go.dataset.review; }
  const soon = e.target.closest("[data-soon]"); if (soon) { e.preventDefault(); return toast(`${t("missing")}: ${soon.dataset.soon}.`); }
  const rt = e.target.closest("[data-review-tab]"); if (rt) { state.reviewTab = rt.dataset.reviewTab; return render(); }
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

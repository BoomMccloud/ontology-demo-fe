// Ontalpha mobile: Home, Coverage and Company, read from the backend's JSON API. Every value on screen is a
// record the API returned (with its id) or a fixed label. The app holds no data and applies no domain rule: the
// backend decides each thesis's kind, group and whose dot, what changed, and what is coming up.
import { LABELS } from "../shared/labels.js";

const API = (window.ONTALPHA_CONFIG?.apiBase || "").replace(/\/$/, "");
const t = (key, vars = {}) => (LABELS[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const short = (iso, today) => {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${MON[m - 1]}${today && y === +today.slice(0, 4) ? "" : ` ${y}`}`;
};

// ---- Storage: the chosen PM is a per-viewer convenience, so it may be lost. ----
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
  if (!r.ok) throw new Error(typeof result.detail === "string" ? result.detail : fallback);
  return result;
}
// Poll a worker job until it finishes, like the backend's own editor.js.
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
// Screens the API doesn't cover yet (thesis detail, the note reader, answering a question) say so when tapped.
const SOON = { thesis: "Thesis detail", note: "The note reader", answer: "Answering a question" };

// ---- Fixed marks ----
const ICON = {
  question: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7"/><path d="M12 17h.01"/>',
  source: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/>',
  consensus: '<path d="M3 17l5-5 4 3 8-8"/><path d="M15 7h5v5"/>',
  due: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  settle: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  alert: '<path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.5h.01"/>',
  pm: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  house: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.8 2.8L16.5 9"/>',
  reject: '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>',
  draft: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  archived: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v12h14V8M10 12h4"/>',
};
const OP = { above: ">", at_least: "≥", below: "<", at_most: "≤" };
const KIND_LABEL = { alert: t("mobile.status_alert"), pm: t("mobile.status_pm"), house: t("entity.house_view"), none: t("mobile.status_none") };
const GROUP_LABEL = { alert: t("mobile.filter_alert"), draft: t("mobile.filter_draft"), watching: t("thesis.status_watching"),
  accept: t("mobile.filter_accept"), reject: t("mobile.filter_reject"), archived: t("mobile.filter_archived") };
const GROUP_ICON = { alert: "alert", draft: "draft", watching: "pm", accept: "house", reject: "reject", archived: "archived" };
const GROUP_ORDER = ["alert", "draft", "watching", "accept", "reject", "archived"];
const WHOSE = { pm: t("mobile.whose_pm"), house: t("entity.house_view"), none: t("mobile.whose_none"), market: t("mobile.whose_market"), alert: t("mobile.status_alert") };
const STANCE_LABEL = { up: t("thesis.sentiment_positive"), down: t("thesis.sentiment_negative"), mixed: t("mobile.mixed") };
const GLYPH = { up: "▲", down: "▼", mixed: "◆" };

const stance = v => ["positive", "supports"].includes(v) ? "up" : ["mixed", "neutral"].includes(v) ? "mixed" : v ? "down" : "";
const glyph = v => { const s = stance(v); return s ? `<span class="g ${s}" role="img" aria-label="${STANCE_LABEL[s]}">${GLYPH[s]}</span> ` : ""; };
const dot = kind => `<span class="tag ${kind}" role="img" aria-label="${esc(WHOSE[kind])}"></span>`;
const svg = (cls, name, label) => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${esc(label)}">${ICON[name] || ""}</svg>`;
const icon = (name, label) => svg("ic", name, label);
const statusIcon = (color, name, label) => svg(`st ${color}`, name, label);
const bound = f => `${OP[f.operator] || esc(f.operator)} ${esc(f.threshold)}`;
const bar = (label, n = "") => `<div class="bar"><span>${label}</span><span class="n">${n}</span></div>`;
const panel = (kind, label, n, inner) => `<section class="panel ${kind}">${bar(label, n)}<div class="body">${inner}</div></section>`;
const empty = text => `<div class="empty">${esc(text)}</div>`;
const seeAll = (href, count) => `<a class="seeall" href="${href}">${count == null ? t("mobile.see_all") : t("mobile.see_all_count", { count })} ›</a>`;
const back = (href, label) => `<a class="back" href="${href}">‹ ${esc(label)}</a>`;
const head = (title, ticker) => `<div class="head"><h1>${esc(title)}</h1>${ticker ? `<span class="ticker">${esc(ticker)}</span>` : ""}</div>`;
const chev = `<span class="chev" aria-hidden="true">›</span>`;
const linkRow = (href, inner, cls = "") => `<a class="item row ${cls}" href="${href}"><span class="main b">${inner}</span>${chev}</a>`;
const soonRow = (what, id, inner, cls = "", end = chev) => `<button type="button" class="item row ${cls}" data-soon="${what}" data-id="${esc(id)}"><span class="main b">${inner}</span>${end}</button>`;
// The API gives a note's file, not its title: show the path, so two notes with one file name differ.
const fileTitle = file => file.replace(/\.(md|txt)$/i, "").replace(/\//g, " / ");

// ---- State ----
const state = {
  pm: remember.get("ontalpha.pm"),
  cov: "", q: "",
  filter: "all", sort: "edited",
  hidden: new Set(),   // suggestions hidden on this visit; nothing is written
};
let sheets = {};
const screenEl = document.getElementById("screen");

// ---- Screens ----
function whoami(choices) {
  if (!choices?.length) return "";
  const opts = [`<option value="">No PM</option>`, ...choices.map(p => `<option${p === state.pm ? " selected" : ""}>${esc(p)}</option>`)];
  return `<label class="whoami">Viewing as <select id="pm">${opts.join("")}</select></label>`;
}

async function homeScreen(all) {
  const d = await api("/api/home");
  const top = whoami(d.pm_choices) + head(t("rail.home"));
  if (!d.pm) return top + empty("Choose who you are above to see your Home.");
  const changed = d.changed.map(r => {
    const parts = [r.questions && `${r.questions} question${r.questions > 1 ? "s" : ""}`,
      r.new_evidence && `${r.new_evidence} new evidence`, r.consensus_rebuilt && t("mobile.consensus_rebuilt")].filter(Boolean);
    return linkRow(`#/company/${encodeURIComponent(r.company.id)}`,
      `<span class="when b">${short(r.last, d.today)}</span><span class="stmt b">${esc(r.company.name)}</span><span class="sub b">${esc(parts.join(" · "))}</span>`);
  });
  const coming = d.upcoming.map(r => linkRow(`#/company/${encodeURIComponent(r.company.id)}`,
    `<span class="when b">${r.date_kind === "by_date" ? icon("due", t("mobile.event_due")) : icon("settle", "Settle by")}${short(r.date, d.today)} · ${esc(r.company.name)}</span>
     <span class="clamp b">${glyph(r.polarity)}${esc(r.text)}</span>`));
  if (all) return whoami(d.pm_choices) + back("#/home", t("rail.home")) + head(t("home.coming_up"))
    + panel("plain", t("mobile.next_dates"), "", coming.join("") || empty(t("mobile.empty_coming")));
  return top
    + panel("plain", t("mobile.what_changed"), changed.length || "", changed.join("") || empty(t("mobile.empty_changed")))
    + panel("plain", t("home.coming_up"), coming.length || "",
      (coming.slice(0, 3).join("") + (coming.length > 3 ? seeAll("#/home/coming", coming.length) : "")) || empty(t("mobile.empty_coming")));
}

async function coverageScreen() {
  const d = await api("/api/coverage");
  const home = await api("/api/home");   // only for the PM chooser's names
  const filter = state.cov || (d.pm ? "mine" : "all");
  const mine = d.companies.filter(c => c.mine);
  const chip = (key, label) => `<button type="button" class="chip${filter === key ? " on" : ""}" data-cov="${key}" aria-pressed="${filter === key}">${label}</button>`;
  return whoami(home.pm_choices) + head(t("mobile.coverage")) + `<div class="controls">
    <input type="search" class="search" id="covq" placeholder="Search name or ticker" aria-label="Search companies by name or ticker" value="${esc(state.q)}" autocomplete="off">
    <div class="chips">${chip("mine", d.pm ? `Mine ${mine.length}` : "Mine")}${chip("all", `All ${d.companies.length}`)}</div></div>
    <div id="covlist">${coverageList(d, filter)}</div>`;
}
function coverageList(d, filter) {
  const q = state.q.trim().toLowerCase();
  const list = (filter === "mine" ? d.companies.filter(c => c.mine) : d.companies)
    .filter(c => !q || c.name.toLowerCase().includes(q) || (c.ticker || "").toLowerCase().includes(q));
  const rows = list.map(c => {
    const line = [c.market && `<span class="mk" role="img" aria-label="Market: ${esc(c.market.sentiment)}" title="Market: ${esc(c.market.sentiment)}">${GLYPH[stance(c.market.sentiment)] || ""}</span>`,
      c.status && statusIcon(c.status, c.status, KIND_LABEL[c.status] || c.status), c.last_change && short(c.last_change)].filter(Boolean).join("");
    return linkRow(`#/company/${encodeURIComponent(c.id)}`,
      `<span class="stmt b">${esc(c.name)}${c.ticker ? ` <span class="ticker">${esc(c.ticker)}</span>` : ""}</span>${line ? `<span class="sub b">${line}</span>` : ""}`);
  });
  const none = filter === "mine" && !d.pm ? "Choose who you are above to see your companies."
    : q ? "No company matches your search" : filter === "mine" ? "None of yours yet" : "No companies yet";
  return panel("plain", filter === "mine" ? "Mine" : "All", list.length, rows.join("") || empty(none));
}

async function companyScreen(id, sub) {
  const d = await api(`/api/companies/${encodeURIComponent(id)}`);
  const c = d.company, base = `#/company/${encodeURIComponent(id)}`;
  const byId = Object.fromEntries(d.theses.map(x => [x.id, x]));
  const whose = tid => byId[tid]?.whose || "none";
  const live = d.theses.filter(x => !x.archived);
  const changed = d.changed.filter(r => r.kind !== "suggestion" || !state.hidden.has(r.record.id));
  const subHead = title => whoami(d.pm_choices) + back(base, c.name) + head(title);

  // What changed rows: a question or a suggestion opens its sheet; a rebuilt consensus opens Market.
  sheets = { new: newSheet(c) };
  const changedRow = (r, i) => {
    if (r.kind === "question") {
      const q = r.question, key = `q${i}`;
      sheets[key] = `<div class="grab"></div><div class="when">${icon("question", t("mobile.question"))}${esc(r.date || "")}</div>
        <h2 id="sheet-title">${esc(d.labels[`question_${q.number}`] || t(`home.question_${q.number}`))}</h2>
        <div class="label">${t("mobile.prediction")}</div><div class="full">${dot(whose(q.thesis_id))}${glyph(q.polarity)}${esc(q.subject)}</div>
        ${byId[q.thesis_id] ? `<div class="label">${t("mobile.thesis")}</div><div class="full">${esc(byId[q.thesis_id].statement)}</div>` : ""}
        <div class="ctas"><button type="button" class="cta primary" aria-disabled="true" data-soon="answer">${t("mobile.answer")}</button></div>`;
      return `<button type="button" class="item row" data-sheet="${key}"><span class="main b">
        <span class="when b">${icon("question", t("mobile.question"))}${esc(r.date || "")}</span>
        <span class="stmt b">${dot(whose(q.thesis_id))}${esc(d.labels[`question_${q.number}`] || "")}</span>
        <span class="sub b">${glyph(q.polarity)}${esc(q.subject)}</span></span>${chev}</button>`;
    }
    if (r.kind === "suggestion") {
      const s = r.record, key = `s${i}`;
      const targets = s.targets.map(tg => `${dot(whose(tg.thesis_id))}${glyph(tg.polarity)}${esc(byId[tg.thesis_id]?.statement || "")}`);
      sheets[key] = `<div class="grab"></div><div class="when">${icon("source", t("home.new_evidence"))}${esc(s.date)}${s.author ? ` · ${esc(s.author)}` : ""}</div>
        <h2 id="sheet-title">${esc(s.name)}</h2>${s.summary ? `<div class="full">${esc(s.summary)}</div>` : ""}
        <div class="label">${t("mobile.suggested_link")}</div>
        ${s.targets.map(tg => `<div class="full">${dot(whose(tg.thesis_id))}${glyph(tg.polarity)}${esc(t(`thesis.evidence_${tg.polarity}`))} ${esc(byId[tg.thesis_id]?.statement || "")}</div>`).join("")}
        <div class="ctas"><button type="button" class="cta primary" aria-disabled="true">${t("mobile.link")}</button><button type="button" class="cta ghost" data-hide="${esc(s.id)}">${t("mobile.dismiss")}</button></div>`;
      return `<div class="swipe" data-id="${esc(s.id)}"><div class="under" aria-hidden="true">${t("mobile.dismiss")}</div>
        <button type="button" class="item row" data-sheet="${key}"><span class="main b">
        <span class="when b">${icon("source", t("home.new_evidence"))}${esc(s.date)}</span><span class="clamp b">${esc(s.name)}</span>
        ${targets.map(x => `<span class="sub b">${x}</span>`).join("")}</span>${chev}</button></div>`;
    }
    return linkRow(`${base}/market`, `<span class="when b">${icon("consensus", t("mobile.consensus_rebuilt"))}${esc(r.date || "")}</span>
      <span class="b">${dot("market")}${glyph(d.market?.sentiment)}${t("consensus.heading")}</span>`);
  };
  const comingRow = r => `<div class="item"><div class="when">${icon("due", t("mobile.event_due"))}${esc(r.date)}</div>
    <div class="clamp">${dot(whose(r.thesis_id))}${glyph(r.polarity)}${esc(r.text)}</div></div>`;
  const noteRow = (n, mark) => soonRow("note", n.doc_id,
    `<span class="stmt b">${esc(fileTitle(n.file))}</span><span class="sub b">${esc(n.date)}${mark && !n.primary ? ` · ${t("mobile.mentioned_in")}` : ""}</span>`);

  if (sub === "theses") return subHead(t("mobile.theses")) + thesesList(d, live);
  if (sub === "notes") {
    const primary = d.notes.filter(n => n.primary), mentioned = d.notes.filter(n => !n.primary);
    return subHead(t("nav.notes"))
      + (primary.length ? panel("plain", t("mobile.notes_primary"), primary.length, primary.map(n => noteRow(n)).join("")) : "")
      + (mentioned.length ? panel("plain", t("mobile.mentioned_in"), mentioned.length, mentioned.map(n => noteRow(n)).join("")) : "")
      + (d.notes.length ? "" : empty(t("mobile.empty_notes")));
  }
  if (sub === "market") {
    const m = d.market;
    if (!m) return subHead(t("consensus.heading")) + empty(t("mobile.empty_market"));
    const rebuilt = d.changed.find(r => r.kind === "consensus");
    const recent = [rebuilt && `<div class="item"><div class="when">${icon("consensus", t("mobile.rebuilt"))}${esc(m.as_of || rebuilt.date || "")}</div><div>${glyph(m.sentiment)}${t("mobile.rebuilt")}</div></div>`,
      ...m.recent_records.map(e => `<div class="item"><div class="when">${icon("source", e.side === "supports" ? t("mobile.supporting_record") : t("mobile.contradicting_record"))}${esc(e.date || "")}</div><div>${glyph(e.side)}${esc(e.name)}</div></div>`)].filter(Boolean);
    return subHead(t("consensus.heading"))
      + panel("market", t("consensus.heading"), GLYPH[stance(m.sentiment)] || "", `<div class="full">${esc(m.summary)}</div>`)
      + panel("market", t("mobile.theses"), m.market_theses.length || "", m.market_theses.map(x => `<div class="item">${glyph(x.sentiment)}${esc(x.statement)}</div>`).join("") || empty(t("mobile.empty_stored")))
      + panel("plain", t("mobile.recent_changes"), recent.length || "", recent.join("") || empty(t("mobile.empty_changed")))
      + panel("plain", t("mobile.earlier_versions"), m.earlier_versions.length || "",
        m.earlier_versions.map(p => `<div class="item">${p.as_of ? `<div class="when">${esc(p.as_of)}</div>` : ""}<div>${glyph(p.sentiment)}<span class="clamp">${esc(p.summary)}</span></div></div>`).join("") || empty(t("mobile.empty_stored")));
  }
  if (sub === "changed") return subHead(t("mobile.what_changed"))
    + panel("plain", t("mobile.last_30_days"), "", changed.map(changedRow).join("") || empty(t("mobile.empty_changed")));
  if (sub === "coming") return subHead(t("home.coming_up"))
    + panel("plain", t("mobile.next_dates"), "", d.upcoming.map(comingRow).join("") || empty(t("mobile.empty_coming")));

  const lead = d.lead.map(tid => byId[tid]).filter(Boolean);
  const leadRow = x => soonRow("thesis", x.id, `<span class="stmt b">${glyph(x.sentiment)}${x.kind === "house" && x.mine ? dot("pm") : ""}${esc(x.statement)}</span>
    ${x.difference?.pm_forecast ? `<span class="sub b">${esc(x.difference.pm_forecast.metric)}: ${dot("pm")}${bound(x.difference.pm_forecast)}&nbsp;&nbsp;${dot("house")}${bound(x.difference.house_forecast)}</span>` : ""}`,
    `k-${x.kind}`, statusIcon(x.kind, x.kind, KIND_LABEL[x.kind]));
  const m = d.market;
  return whoami(d.pm_choices) + back("#/coverage", t("mobile.coverage")) + head(c.name, c.ticker)
    + panel("lead", t("mobile.theses"), live.length || "",
      (lead.slice(0, 3).map(leadRow).join("") || empty(d.theses.length ? t("mobile.empty_theses_lead") : t("mobile.empty_theses")))
      + (d.theses.length ? seeAll(`${base}/theses`, live.length) : ""))
    + (m ? panel("market", t("consensus.heading"), GLYPH[stance(m.sentiment)] || "",
        (m.market_theses.length ? m.market_theses.map(x => x.statement) : [m.summary]).slice(0, 3).map(p => `<div class="market-thesis"><span>${esc(p)}</span></div>`).join("") + seeAll(`${base}/market`))
      : panel("market", t("consensus.heading"), "", empty(t("mobile.empty_market"))))
    + panel("plain", t("mobile.what_changed"), changed.length || "",
      (changed.slice(0, 3).map(changedRow).join("") + (changed.length > 3 ? seeAll(`${base}/changed`, changed.length) : "")) || empty(t("mobile.empty_changed")))
    + panel("plain", t("home.coming_up"), d.upcoming.length || "",
      (d.upcoming.slice(0, 3).map(comingRow).join("") + (d.upcoming.length > 3 ? seeAll(`${base}/coming`, d.upcoming.length) : "")) || empty(t("mobile.empty_coming")))
    + panel("plain", t("nav.notes"), d.notes.length || "",
      d.notes.length ? d.notes.slice(0, 3).map(n => noteRow(n, true)).join("") + seeAll(`${base}/notes`, d.notes.length) : empty(t("mobile.empty_notes")));
}

function thesesList(d, live) {
  if (!d.theses.length) return empty(t("mobile.empty_theses"));
  const counts = GROUP_ORDER.map(g => [g, d.theses.filter(x => x.group === g).length]).filter(([, n]) => n);
  const shown = (state.filter === "all" ? live : d.theses.filter(x => x.group === state.filter)).slice();
  const key = { edited: x => x.updated_at, created: x => x.created_at }[state.sort];
  shown.sort(key ? (a, b) => key(b).localeCompare(key(a)) : (a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
  const chip = (attr, value, label, on) => `<button type="button" class="chip${on ? " on" : ""}" data-${attr}="${value}" aria-pressed="${on}">${label}</button>`;
  const rows = shown.map(x => {
    const color = x.group === "reject" ? "none" : x.kind;
    const date = state.sort === "created" ? t("mobile.created_on", { date: x.created_at.slice(0, 10) }) : t("mobile.edited_on", { date: x.updated_at.slice(0, 10) });
    return soonRow("thesis", x.id, `<span class="stmt b">${glyph(x.sentiment)}${esc(x.statement)}</span>
      <span class="sub b">${x.mine ? `${dot("pm")}${t("mobile.you")} · ` : x.owner ? `${esc(x.owner)} · ` : ""}${esc(date)}</span>`,
      `k-${color}`, statusIcon(color, GROUP_ICON[x.group], GROUP_LABEL[x.group]));
  });
  const label = state.filter === "all" ? t("mobile.filter_all") : GROUP_LABEL[state.filter];
  return `<div class="controls"><div class="chips">${chip("filter", "all", `${t("mobile.filter_all")} ${live.length}`, state.filter === "all")}
    ${counts.map(([g, n]) => chip("filter", g, `${GROUP_LABEL[g]} ${n}`, state.filter === g)).join("")}</div>
    <div class="chips sort"><span>${t("mobile.sort")}</span>${[["edited", "mobile.sort_edited"], ["created", "mobile.sort_created"], ["status", "mobile.sort_status"]]
      .map(([k, l]) => chip("sort", k, t(l), state.sort === k)).join("")}</div></div>`
    + panel("lead", esc(label), shown.length, rows.join("") || empty(t("mobile.empty_theses")));
}

// New: Add a note posts to /api/notes and follows its processing job. Ask and Add a thesis have no screens yet.
function newSheet(company) {
  const title = company ? t("mobile.new_note", { name: company.name }) : "Add a note";
  sheets.note = `<div class="grab"></div><h2 id="sheet-title">${esc(title)}</h2>
    <form class="capture" data-company="${esc(company?.id || "")}">
    <label class="label" for="note-title">${t("mobile.note_title")}</label><input id="note-title" name="title" type="text" required>
    <label class="label" for="note-text">${t("mobile.note_text")}</label><textarea id="note-text" name="content" rows="8" required></textarea>
    <p class="sub" data-note-status role="status" aria-live="polite"></p>
    <div class="ctas"><button type="submit" class="cta primary">${t("mobile.process")}</button></div></form>`;
  const inert = company ? ["mobile.new_ask", "mobile.new_thesis"].map(k => `<button type="button" class="item row" aria-disabled="true"><span class="main b"><span class="stmt b">${esc(t(k, { name: company.name }))}</span></span></button>`).join("") : "";
  return `<div class="grab"></div><h2 id="sheet-title">${t("mobile.new")}</h2>
    <button type="button" class="item row" data-sheet="note"><span class="main b"><span class="stmt b">${esc(title)}</span></span></button>${inert}`;
}

// ---- Router ----
async function render() {
  const [, root, id, sub] = (location.hash.replace(/^#\/?/, "#/") || "#/home").split("/");
  const route = root || "home";
  closeSheet();
  sheets = { new: newSheet(null) };
  document.getElementById("tab-home").classList.toggle("on", route === "home");
  document.getElementById("tab-coverage").classList.toggle("on", route === "coverage");
  try {
    screenEl.innerHTML = route === "coverage" ? await coverageScreen()
      : route === "company" && id ? await companyScreen(decodeURIComponent(id), sub)
      : await homeScreen(id === "coming");
  } catch (err) {
    screenEl.innerHTML = `<div class="error">Couldn't reach the backend at <code>${esc(API || "(not set)")}</code>: ${esc(err.message)}.<br><br>
      Check that it is running, that <code>config.js</code> points at it, and that its <code>CORS_ORIGINS</code> lists <code>${esc(location.origin)}</code>.</div>`;
  }
  screenEl.scrollTop = 0; window.scrollTo(0, 0);
}
addEventListener("hashchange", render);

// ---- Sheet, toast and events ----
const sheet = document.getElementById("sheet"), tabbar = document.querySelector(".tabbar");
let opener = null, timer;
function openSheet(key) {
  if (!sheets[key]) return;
  opener = document.activeElement;
  sheet.innerHTML = sheets[key];
  sheet.inert = false; screenEl.inert = true; tabbar.inert = true;
  document.body.classList.add("open"); sheet.focus({ preventScroll: true });
  bindNoteForm();
}
function closeSheet() {
  if (!document.body.classList.contains("open")) return;
  document.body.classList.remove("open"); sheet.inert = true; screenEl.inert = false; tabbar.inert = false;
  (opener?.isConnected ? opener : screenEl).focus({ preventScroll: true }); opener = null;
}
function toast(text, undo) {
  const el = document.getElementById("toast");
  el.innerHTML = `<span>${esc(text)}</span>${undo ? `<button type="button">${t("mobile.undo")}</button>` : ""}`;
  if (undo) el.querySelector("button").onclick = () => { undo(); el.classList.remove("on"); };
  el.classList.add("on");
  clearTimeout(timer); timer = setTimeout(() => el.classList.remove("on"), undo ? 4000 : 2200);
}
// Hide a suggestion on this visit, with Undo. Nothing is stored: it is back after a reload.
function hide(id) {
  state.hidden.add(id); closeSheet(); render();
  toast(t("mobile.suggestion_hidden"), () => { state.hidden.delete(id); render(); });
}
function bindNoteForm() {
  const form = sheet.querySelector("form.capture");
  if (!form) return;
  const status = form.querySelector("[data-note-status]"), button = form.querySelector('button[type="submit"]');
  const say = text => { if (form.isConnected) status.textContent = text; };
  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (button.disabled) return;
    button.disabled = true; say(t("mobile.saving"));
    let saved;
    try {
      saved = await postJson("/api/notes", { title: form.elements.title.value, content: form.elements.content.value,
        company_id: form.dataset.company || null }, t("mobile.save_failed"));
    } catch (err) { say(err.message || t("mobile.save_failed")); button.disabled = false; return; }
    form.elements.title.disabled = form.elements.content.disabled = true;
    say(t("mobile.processing"));
    try { await waitForJob(saved.job_id, t("mobile.process_failed")); say(t("mobile.processed")); cache.clear(); }
    catch (err) { say(`${t("mobile.process_failed")}${err.message && err.message !== t("mobile.process_failed") ? ` ${err.message}` : ""}`); }
  });
}

document.getElementById("scrim").onclick = closeSheet;
document.addEventListener("keydown", e => { if (e.key === "Escape") closeSheet(); });
document.getElementById("new").onclick = () => openSheet("new");
document.getElementById("tab-home").onclick = () => { location.hash = "#/home"; };
document.getElementById("tab-coverage").onclick = () => { location.hash = "#/coverage"; };
// A tap on something the API doesn't cover yet says so instead of going nowhere.
const soon = el => toast(`${SOON[el.dataset.soon] || "This"} isn't in the API yet.`);
sheet.addEventListener("click", e => {
  const n = e.target.closest("[data-soon]"); if (n) return soon(n);
  const h = e.target.closest("[data-hide]"); if (h) return hide(h.dataset.hide);
  const s = e.target.closest("[data-sheet]"); if (s && s.getAttribute("aria-disabled") !== "true") openSheet(s.dataset.sheet);
});
let dragged = false;
screenEl.addEventListener("click", e => {
  if (dragged) { dragged = false; e.preventDefault(); return; }
  const s = e.target.closest("[data-sheet]"); if (s) return openSheet(s.dataset.sheet);
  const n = e.target.closest("[data-soon]"); if (n) return soon(n);
  const cv = e.target.closest("[data-cov]"); if (cv) { state.cov = cv.dataset.cov; return render(); }
  const f = e.target.closest("[data-filter]"); if (f) { state.filter = f.dataset.filter; return render(); }
  const so = e.target.closest("[data-sort]"); if (so) { state.sort = so.dataset.sort; return render(); }
});
screenEl.addEventListener("change", e => {
  if (e.target.id !== "pm") return;
  state.pm = e.target.value; state.cov = ""; remember.set("ontalpha.pm", state.pm); cache.clear(); render();
});
// Coverage search: redraw only the list, so the field keeps focus while typing.
screenEl.addEventListener("input", async e => {
  if (e.target.id !== "covq") return;
  state.q = e.target.value;
  const d = await api("/api/coverage");
  document.getElementById("covlist").innerHTML = coverageList(d, state.cov || (d.pm ? "mine" : "all"));
});
// Swipe a suggestion left past a third of the row to hide it.
screenEl.addEventListener("pointerdown", e => {
  const wrap = e.target.closest(".swipe"); if (!wrap) return;
  const row = wrap.querySelector(".item"), x0 = e.clientX, y0 = e.clientY;
  let dx = 0, horizontal = null;
  const move = ev => {
    const mx = ev.clientX - x0, my = ev.clientY - y0;
    if (horizontal === null && Math.abs(mx) + Math.abs(my) > 6) horizontal = Math.abs(mx) > Math.abs(my);
    if (!horizontal) return;
    dx = Math.min(0, mx); row.classList.remove("snap"); row.style.transform = `translateX(${dx}px)`;
  };
  const up = () => {
    removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up);
    if (!horizontal) return;
    dragged = true; setTimeout(() => { dragged = false; }, 0);
    row.classList.add("snap");
    if (dx < -wrap.offsetWidth / 3) { row.style.transform = "translateX(-100%)"; setTimeout(() => hide(wrap.dataset.id), 180); }
    else row.style.transform = "";
  };
  addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
});

document.querySelectorAll("[data-label]").forEach(el => { el.textContent = t(el.dataset.label); });
document.getElementById("new").setAttribute("aria-label", t("mobile.new_label"));
render();

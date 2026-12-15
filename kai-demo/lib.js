// The Kai demo's pure helpers: no DOM, no network, no state. app.js uses them in the browser; the unit tests import
// them in Node (kai-demo/tests/unit/).

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---- Language ----
// ?lang= in the address, else the last choice, else the browser's language.
export const pickLang = ({ asked, remembered, browser }, langs) =>
  langs.includes(asked) ? asked : langs.includes(remembered) ? remembered : /^zh\b/i.test(browser || "") ? "zh-CN" : "en";
// A label missing in the chosen language falls back to English, then to its key; an unknown {placeholder} stays as
// written.
export const translator = (labels, lang) => (key, vars = {}) =>
  (labels[lang]?.[key] ?? labels.en[key] ?? key).replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);

// ---- API errors ----
// The API's own error text: /v1 answers {error: {code, message}}, /api answers {detail}.
export const errorText = body => body?.error?.message || (typeof body?.detail === "string" ? body.detail : "");
// An API failure, carrying the HTTP status and the /v1 error code when the API gave one.
export class ApiError extends Error {
  constructor(message, status = 0, code = "") { super(message); this.name = "ApiError"; this.status = status; this.code = code; }
}
export const apiError = (status, body, fallback) =>
  new ApiError(errorText(body) || fallback || `${status}`, status, typeof body?.error?.code === "string" ? body.error.code : "");
// The label for an error code an action explains in its own words ("<scope>.<CODE>", e.g. queue_error.ALREADY_DECIDED),
// or "" to show the API's own text.
export const errorLabelKey = (err, labels, scope) => err?.code && labels.en[`${scope}.${err.code}`] ? `${scope}.${err.code}` : "";

// ---- Values from the API ----
// A moment (ISO 8601 with its UTC offset) in the reader's local time, e.g. 2026-12-15 19:42.
export const pad = n => String(n).padStart(2, "0");
export const when = iso => {
  const d = new Date(iso);
  return iso == null || iso === "" || Number.isNaN(d.getTime()) ? String(iso ?? "")
    : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
// A CalendarDate ({year, month, day}) as 2026-04-01, or "" when it is empty.
export const isoDate = d => d && d.year ? `${d.year}-${pad(d.month || 1)}-${pad(d.day || 1)}` : "";
// A DateRange as the API sends it, half-open (end is the day after the last day): "2026-04-01/2026-07-01". Keeps the
// API's own bounds, for machine reading (data-period).
export const rangeKey = r => r ? `${isoDate(r.start)}/${isoDate(r.end)}` : "";
// A DateRange for people: its first and last day, "2026-04-01 – 2026-06-30"; an open range shows only its start.
export const rangeText = r => {
  if (!r?.start) return "";
  if (!r.end?.year) return `${isoDate(r.start)} –`;
  const last = new Date(Date.UTC(r.end.year, (r.end.month || 1) - 1, (r.end.day || 1) - 1));
  return `${isoDate(r.start)} – ${last.toISOString().slice(0, 10)}`;
};
// A Decimal ({value: "35650000000"}) as a number for display; null when it is empty.
export const decimal = d => d?.value == null || d.value === "" ? null : Number(d.value);
// An enum value's name without its type's prefix: CURRENCY_USD → USD.
export const enumTail = (name, prefix) => String(name || "").replace(new RegExp(`^${prefix}_`), "");
// A protobuf message's full name without its package: ontalpha.ontology.v1.Entity → Entity.
export const shortType = name => String(name || "").split(".").pop();
// A proposed message's fields as returned, a nested field by its path, a list joined with commas.
export const fieldRows = (obj, prefix = "") => Object.entries(obj || {}).flatMap(([k, v]) =>
  v && typeof v === "object" && !Array.isArray(v) ? fieldRows(v, `${prefix}${k}.`)
    : [[`${prefix}${k}`, Array.isArray(v) ? v.map(x => typeof x === "object" ? JSON.stringify(x) : x).join(", ") : v]]);
// Which way a stance or sentiment from the API points, for its glyph: up, down or mixed.
export const stance = v => ["positive", "supports"].includes(v) ? "up" : ["mixed", "neutral"].includes(v) ? "mixed" : v ? "down" : "";
// An amount in the reader's language: compact from a million up (39.9B, 399亿), plain below.
export const amountFormat = lang => {
  const compact = new Intl.NumberFormat(lang, { notation: "compact", maximumFractionDigits: 2 });
  const plain = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
  return v => (Math.abs(v) >= 1e6 ? compact : plain).format(v);
};

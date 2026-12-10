import { getStore } from "@netlify/blobs";

/* ---- helpers ---- */
const STORE = "csm-feedback";
const store = () => getStore({ name: STORE, consistency: "strong" });

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

function slug(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "x";
}

const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const rating = (v) => (Number.isInteger(v) && v >= 1 && v <= 5 ? v : null);
const yn = (v) => (v === "yes" || v === "no" ? v : null);
const list = (v, n, max) => (Array.isArray(v) ? v.map((x) => str(x, max)).filter(Boolean).slice(0, n) : []);

/* ---- question sets by month (keep in step with index.html and results.html) ----
   October 2026: monthly questions, archived (no new answers).
   November 2026: annual review 2026. December 2026 onward: monthly questions again. */
const FIRST_OPEN_MONTH = "2026-11";
const LAST_OPEN_MONTH = "2026-11";   /* answers are accepted only for months from FIRST to LAST */
const SET_BY_MONTH = { "2026-11": "annual2026" };
const setFor = (month) => SET_BY_MONTH[month] || "monthly";
const FACTORS = ["newCustomers", "range", "price", "promotions", "stock", "marketing", "online", "fairs", "team", "demand", "other"];
const NEG_FACTORS = ["lostCustomers", "demand", "footfall", "price", "competition", "online", "stock", "range", "marketing", "payments", "other"];
const REASONS = ["price", "range", "brand", "marketing", "availability", "online", "terms"];
const AREAS = ["product", "pricing", "marketing", "salesSupport", "logistics", "online", "internal", "other"];
const SUGG_AREAS = AREAS.filter((a) => a !== "internal");
const VS = ["better", "same", "worse"];

const pick = (v, allowed, n) => (Array.isArray(v) ? [...new Set(v.filter((x) => allowed.includes(x)))].slice(0, n) : []);
const areaRows = (v, areas, n) => (Array.isArray(v) ? v : [])
  .map((x) => ({ area: x && areas.includes(x.area) ? x.area : "", text: str(x && x.text, 1000) }))
  .filter((x) => x.text).slice(0, n);

/* Returns { rec } or { error:"invalid", field } */
function validate(b) {
  if (!b || typeof b !== "object") return { error: "invalid", field: "body" };
  const base = { name: str(b.name, 80), country: str(b.country, 60), month: str(b.month, 7) };
  if (base.name.length < 2) return { error: "invalid", field: "name" };
  if (!base.country) return { error: "invalid", field: "country" };
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(base.month)) return { error: "invalid", field: "month" };
  if (base.month < FIRST_OPEN_MONTH || base.month > LAST_OPEN_MONTH) return { error: "closed_month", field: "month" };
  const set = setFor(base.month);
  return set === "annual2026" ? validateAnnual(b, base) : validateMonthly(b, base);
}

function validateMonthly(b, base) {
  const r = {
    ...base,
    set: "monthly",
    salesRating: rating(b.salesRating),
    campaign: yn(b.campaign),
    campaignRating: null,
    event: yn(b.event),
    eventRating: null,
    positive: str(b.positive, 1500),
    negatives: list(b.negatives, 2, 1500),
    wishes: list(b.wishes, 3, 1000),
    biB2B: yn(b.biB2B),
    stockInfo: yn(b.stockInfo),
  };
  if (!r.salesRating) return { error: "invalid", field: "salesRating" };
  if (!r.campaign) return { error: "invalid", field: "campaign" };
  if (r.campaign === "yes" && !(r.campaignRating = rating(b.campaignRating))) return { error: "invalid", field: "campaignRating" };
  if (!r.event) return { error: "invalid", field: "event" };
  if (r.event === "yes" && !(r.eventRating = rating(b.eventRating))) return { error: "invalid", field: "eventRating" };
  if (r.positive.length < 3) return { error: "invalid", field: "positive" };
  if (!r.biB2B) return { error: "invalid", field: "biB2B" };
  if (!r.stockInfo) return { error: "invalid", field: "stockInfo" };
  return { rec: r };
}

function validateAnnual(b, base) {
  const r = {
    ...base,
    set: "annual2026",
    yearRating: rating(b.yearRating),
    vs2025: VS.includes(b.vs2025) ? b.vs2025 : null,
    posFactors: pick(b.posFactors, FACTORS, 3),
    posOther: "",
    posDetail: str(b.posDetail, 1500),
    negFactors: pick(b.negFactors, NEG_FACTORS, 3),
    negOther: "",
    negDetail: str(b.negDetail, 1500),
    competitors: (Array.isArray(b.competitors) ? b.competitors : [])
      .map((c) => ({ name: str(c && c.name, 80), reasons: pick(c && c.reasons, REASONS, REASONS.length), comment: str(c && c.comment, 300) }))
      .filter((c) => c.name).slice(0, 10),
    suggestions: areaRows(b.suggestions, SUGG_AREAS, 3),
    measures: areaRows(b.measures, AREAS, 3),
  };
  if (r.posFactors.includes("other")) r.posOther = str(b.posOther, 200);
  if (r.negFactors.includes("other")) r.negOther = str(b.negOther, 200);
  if (!r.yearRating) return { error: "invalid", field: "yearRating" };
  if (!r.vs2025) return { error: "invalid", field: "vs2025" };
  if (!r.posFactors.length) return { error: "invalid", field: "posFactors" };
  if (r.posFactors.includes("other") && !r.posOther) return { error: "invalid", field: "posOther" };
  if (!r.negFactors.length) return { error: "invalid", field: "negFactors" };
  if (r.negFactors.includes("other") && !r.negOther) return { error: "invalid", field: "negOther" };
  if (r.competitors.some((c) => !c.reasons.length)) return { error: "invalid", field: "competitors" };
  if (r.suggestions.some((x) => !x.area)) return { error: "invalid", field: "suggestions" };
  if (!r.measures.length) return { error: "invalid", field: "measures" };
  if (r.measures.some((x) => !x.area)) return { error: "invalid", field: "measures" };
  return { rec: r };
}

/* RESULTS_KEY can hold one password or several separated by ";" */
function authorized(req) {
  const cfg = (process.env.RESULTS_KEY || globalThis.Netlify?.env?.get?.("RESULTS_KEY") || "").trim();
  if (!cfg) return "not_configured";
  const given = req.headers.get("x-results-key") || "";
  const ok = cfg.split(";").map((s) => s.trim()).filter(Boolean).some((k) => safeEq(k, given));
  return ok ? "ok" : "unauthorized";
}
function safeEq(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/* ---- function ---- */
export default async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const raw = await req.text();
  if (raw.length > 40000) return json({ error: "too_large" }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: "bad_json" }, 400); }

  if (body && typeof body.website === "string" && body.website.trim()) return json({ ok: true }); // bot trap

  const v = validate(body);
  if (v.error) return json(v, 400);
  const rec = v.rec;

  const key = `${rec.month}/${slug(rec.country)}--${slug(rec.name)}`;
  const s = store();
  const prev = await s.get(key, { type: "json" });
  const now = new Date().toISOString();
  const out = {
    ...rec,
    key,
    submittedAt: now,
    firstSubmittedAt: prev?.firstSubmittedAt || now,
    revisions: prev ? (prev.revisions || 0) + 1 : 0,
  };
  await s.setJSON(key, out);
  return json({ ok: true, key, updated: !!prev });
};

export const config = { path: "/api/submit" };

// saas-pricing-page-extract ($0.03 proposed): structured extraction of plans and prices from a public SaaS pricing page.
// Clones the pricing-snapshot job inside Kompyte / Crayon competitive intelligence: an agent gets plans, prices,
// currencies, billing periods, free tier / trial signals and enterprise "contact sales" without reading the page itself.
import { guardedFetch, readCapped, parsePublicUrl, stripTags, decodeEntities, UA } from "./clones-shared.mjs";

export const DISCLAIMER = "Prices as published in the static HTML of the page at check time; pages rendered only by JavaScript, geo-priced or A/B tested pages can differ. Not a quote.";
const MAX_BYTES = 4_000_000;

export function validateQuery(q = {}) {
  const raw = String(q.url ?? "").trim();
  if (!raw) return { ok: false, error: "missing_url", hint: "Provide ?url=https://example.com/pricing" };
  const p = parsePublicUrl(raw);
  if (!p.ok) return { ok: false, error: p.error, hint: "url must be a public http(s) URL on port 80 or 443 without credentials" };
  return { ok: true, value: { url: p.url.toString() } };
}

const CUR = { "$": "USD", "US$": "USD", "€": "EUR", "£": "GBP", "¥": "JPY", "₹": "INR", "C$": "CAD", "A$": "AUD", "CA$": "CAD", "AU$": "AUD", "CHF": "CHF", "zł": "PLN", "kr": "SEK", "R$": "BRL" };
const CODES = "USD|EUR|GBP|JPY|INR|CAD|AUD|CHF|PLN|SEK|NOK|DKK|BRL|MXN";
const NUM = "(\\d{1,3}(?:[ ,.]\\d{3})*(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)";
const PRICE_RE = new RegExp("(?:(US\\$|CA\\$|AU\\$|C\\$|A\\$|[$€£¥₹])\\s?" + NUM + "|\\b(" + CODES + ")\\s?" + NUM + "|" + NUM + "\\s?(€|" + CODES + "))", "g");

function toNumber(s) {
  let t = String(s).replace(/\s/g, "");
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, "");
  else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(",", ".");
  else t = t.replace(/,/g, "");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function findPrices(text) {
  const out = [];
  PRICE_RE.lastIndex = 0;
  let m;
  while ((m = PRICE_RE.exec(text))) {
    const sym = m[1], code1 = m[3], tail = m[6];
    const numStr = m[2] ?? m[4] ?? m[5];
    const amount = toNumber(numStr);
    if (amount === null) continue;
    const currency = sym ? CUR[sym] || sym : code1 || (tail === "€" ? "EUR" : tail);
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 40).toLowerCase();
    const before = text.slice(Math.max(0, m.index - 30), m.index).toLowerCase();
    let period = null;
    if (/^\s*(\/|per |a )\s*(mo\b|month|monthly|monat|mois|mes)/.test(after) || /\/mo\b|per month|monthly|\/month|a month/.test(after.slice(0, 25))) period = "month";
    else if (/^\s*(\/|per |a )\s*(yr|year|annual|yearly|annum)/.test(after) || /\/yr|per year|annually|\/year|a year/.test(after.slice(0, 25))) period = "year";
    else if (/per user|\/user|\/seat|per seat/.test(after.slice(0, 25))) period = "user";
    else if (/\/week|per week/.test(after.slice(0, 20))) period = "week";
    const perUnit = /per (user|seat|member|editor|agent)|\/(user|seat|member|editor)/.test(after.slice(0, 40)) || /per (user|seat)/.test(before) ? "per_user" : null;
    const billedAnnually = /billed (annually|yearly)|annual billing|paid annually|billed yearly/.test(text.slice(m.index, m.index + 120).toLowerCase());
    out.push({ raw: m[0].trim(), amount, currency, period, unit: perUnit, billed_annually_note: billedAnnually, index: m.index });
  }
  return out;
}

function jsonLdOffers(html) {
  const offers = [];
  const re = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  const walk = (n, depth = 0) => {
    if (!n || depth > 8) return;
    if (Array.isArray(n)) return n.forEach((x) => walk(x, depth + 1));
    if (typeof n !== "object") return;
    const t = [].concat(n["@type"] || []).map(String);
    if (t.some((x) => /Offer|PriceSpecification|AggregateOffer|UnitPriceSpecification/.test(x))) {
      const price = n.price ?? n.lowPrice ?? n.minPrice;
      if (price !== undefined && price !== null && price !== "") offers.push({ name: n.name || null, price: toNumber(String(price)), high_price: n.highPrice !== undefined ? toNumber(String(n.highPrice)) : null, currency: n.priceCurrency || null, billing_period: n.billingDuration || (n.referenceQuantity && n.referenceQuantity.unitText) || null, type: t.join(",") });
    }
    for (const v of Object.values(n)) if (v && typeof v === "object") walk(v, depth + 1);
  };
  while ((m = re.exec(html))) { try { walk(JSON.parse(decodeEntities(m[1]).trim())); } catch {} }
  return offers;
}

const PLAN_WORDS = /^(free|hobby|starter|basic|personal|pro|professional|plus|team|teams|business|premium|enterprise|growth|scale|standard|hobby|developer|individual|agency|ultimate|advanced|essential|lite|creator|company|custom|startup)s?(\s+(plan|tier))?$/i;

export function extractPlans(html) {
  const clean = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(\w+)\b[^>]*\saria-hidden\s*=\s*["']true["'][^>]*>[\s\S]*?<\/\1>/gi, " ").replace(/<script\b(?![^>]*ld\+json)[\s\S]*?<\/script>/gi, " ").replace(/<style\b[\s\S]*?<\/style>/gi, " ").replace(/<(s|del|strike)\b[^>]*>[\s\S]*?<\/\1>/gi, " ").replace(/<svg\b[\s\S]*?<\/svg>/gi, " ");
  // Headings and elements that look like plan names.
  const heads = [];
  const hre = /<(h[1-6]|p|span|div|strong|a)\b([^>]*)>([^<]{1,60})<\/\1>/gi;
  let m;
  while ((m = hre.exec(clean))) {
    const txt = stripTags(m[3]);
    if (!txt || txt.length > 32) continue;
    const cls = (m[2].match(/class\s*=\s*["']([^"']*)/i) || [])[1] || "";
    if (PLAN_WORDS.test(txt) || (/plan|tier|pricing[-_ ]?(card|name|title)|package/i.test(cls) && /^[\w][\w .+&-]{1,30}$/.test(txt) && !/\d/.test(txt))) heads.push({ name: txt, index: m.index });
  }
  const textParts = [];
  // Build a text projection with index mapping: replace tags with spaces keeps offsets stable.
  const proj = clean.replace(/<[^>]+>/g, (s) => " ".repeat(s.length));
  const text = decodeEntities(proj).length === proj.length ? decodeEntities(proj) : proj;
  const prices = findPrices(text).filter((p) => p.amount < 1_000_000);
  const plans = [];
  for (const p of prices) {
    let best = null;
    // Prefer the closest preceding plan heading; if the price comes before its heading (price above name), take the closest following heading within 300 chars.
    for (const h of heads) { if (h.index <= p.index && p.index - h.index < 6000) best = h; }
    if (!best || p.index - best.index > 1500) {
      const after = heads.find((h) => h.index > p.index && h.index - p.index < 300);
      if (after && (!best || p.index - best.index > 1500)) best = after;
    }
    const name = best ? best.name : null;
    const ctx = text.slice(Math.max(0, p.index - 50), p.index + p.raw.length + 50).replace(/\s+/g, " ").trim();
    const near = text.slice(p.index + p.raw.length, p.index + p.raw.length + 30).toLowerCase();
    const usage = /\/\s*(team|month|mo|yr|year|user|seat|member)\b/.test(near) ? false : /\bper\s+(\d|hour|hr|gb|mb|tb|1m|1k|1,000|request|minute|min|view|write|read|check|trigger|token|unit|credit|event|seat-hour|gb-hr)|starting at|additional|included|worth|regular price/.test(near + " " + text.slice(Math.max(0, p.index - 25), p.index).toLowerCase());
    const kind = !usage && (p.period || p.amount === 0 || (best && p.index - best.index < 1500)) ? "plan_price" : "other_amount";
    if (!p.period && /first month|\/\s*mo\b|per month|\/\s*month/.test(near)) p.period = "month";
    const key = (name || "?") + "|" + p.amount + "|" + p.currency + "|" + (p.period || "");
    if (plans.some((x) => x._k === key)) continue;
    plans.push({ _k: key, plan: name, kind, context: ctx, price: p.amount, currency: p.currency, period: p.period, unit: p.unit, billed_annually_note: p.billed_annually_note, raw: p.raw });
  }
  // Free plans named without a visible 0 price.
  for (const h of heads) if (/^free/i.test(h.name) && !plans.some((x) => x.plan && /^free/i.test(x.plan))) plans.push({ _k: "free", plan: h.name, kind: "plan_price", context: h.name, price: 0, currency: null, period: null, unit: null, billed_annually_note: false, raw: h.name });
  const lower = stripTags(clean).toLowerCase();
  return {
    plans: plans.map(({ _k, ...r }) => r),
    plan_names_seen: [...new Set(heads.map((h) => h.name))],
    prices_found: prices.length,
    signals: {
      free_tier: /\bfree (plan|tier|forever)\b|\bfree forever\b|\$0\b|€0\b|get started free|start for free/.test(lower) || heads.some((h) => /^free/i.test(h.name)),
      free_trial: /free trial|\b\d+[- ]day (free )?trial|try (it )?free|start (your )?trial/.test(lower),
      trial_days: Number((lower.match(/(\d{1,2})[- ]day (free )?trial/) || [])[1]) || null,
      annual_discount: /(save|saving|discount|off)\s*(up to\s*)?\d{1,2}\s?%|\d{1,2}\s?%\s*(off|discount|savings?)/.test(lower) && /annual|yearly/.test(lower),
      billing_toggle_monthly_annual: /monthly/.test(lower) && /(annual|yearly)/.test(lower),
      enterprise_contact_sales: /contact (sales|us)|talk to sales|custom pricing|let's talk|get a quote|request a demo|book a demo/.test(lower),
      per_user_pricing: /per (user|seat|member)|\/(user|seat)|per editor/.test(lower),
      usage_based_pricing: /usage[- ]based|pay as you go|per (request|api call|1,?000|credit|gb|event|token)/.test(lower),
    },
  };
}

export async function runPricingExtract(val, deps = {}) {
  let r;
  try { r = await guardedFetch(val.url, { headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,*/*;q=0.5" } }, { ...deps, timeoutMs: 10000 }); }
  catch (e) {
    const msg = String(e && e.message || e);
    return { ok: false, status: msg === "host_not_allowed" ? 400 : 424, error: msg === "host_not_allowed" ? "host_not_allowed" : "target_unreachable", details: msg.slice(0, 160), note: "Could not fetch the page; no payment was taken." };
  }
  const { response, finalUrl } = r;
  if (response.status >= 400) return { ok: false, status: 424, error: "target_http_" + response.status, note: "Target answered HTTP " + response.status + "; no payment was taken." };
  const ct = response.headers.get("content-type") || "";
  if (ct && !/html|xml|text\/plain/i.test(ct)) return { ok: false, status: 422, error: "not_an_html_page", details: ct, note: "URL is not an HTML page; no payment was taken." };
  const body = await readCapped(response, MAX_BYTES);
  const html = body.text;
  const visible = stripTags(html);
  if (/cf-chl|captcha|attention required|access denied/i.test(html.slice(0, 5000)) && visible.length < 3000) return { ok: false, status: 424, error: "bot_wall", note: "A bot wall answered instead of the page; no payment was taken." };
  const ex = extractPlans(html);
  const ld = jsonLdOffers(html);
  if (!ex.plans.length && !ld.length) return { ok: false, status: 422, error: "no_pricing_found", details: "no plan prices in static HTML (page may render prices with JavaScript)", note: "No prices could be extracted; no payment was taken." };
  const currencies = [...new Set([...ex.plans.map((p) => p.currency), ...ld.map((o) => o.currency)].filter(Boolean))];
  const title = stripTags((html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "").slice(0, 160) || null;
  return { ok: true, result: {
    input_url: val.url, final_url: finalUrl, title, plans: ex.plans.filter((p) => p.kind === "plan_price"), other_amounts: ex.plans.filter((p) => p.kind !== "plan_price").slice(0, 40), plan_names_seen: ex.plan_names_seen, structured_data_offers: ld,
    currencies, signals: ex.signals, truncated: body.truncated, method: "static HTML fetch, no JavaScript rendering", checked_at: new Date().toISOString(), disclaimer: DISCLAIMER,
  } };
}

export const saasPricingPageExtractTool = {
  slug: "saas-pricing-page-extract",
  path: "/api/x402/saas-pricing-page-extract",
  method: "GET",
  priceAtomic: 30000,
  priceLabel: "0.03",
  serviceName: "Sipiteno SaaS Pricing Page Extract",
  tags: ["pricing", "competitive-intelligence", "saas", "extraction", "market-research", "plans"],
  description: "saas-pricing-page-extract: pricing snapshot of a public SaaS pricing page. Returns structured plans with price, currency, billing period, JSON-LD offers, plus free-tier, trial, annual-discount and contact-sales signals. $0.03 USDC per call on Base/BSC or MPP. Not charged when the page cannot be read or no prices are in the static HTML.",
  params: { url: { description: "Public pricing page URL, e.g. https://www.github.com/pricing" } },
  required: ["url"],
  exampleInput: { url: "https://github.com/pricing" },
  exampleQuery: { url: "https://github.com/pricing" },
  outputSchema: {
    type: "object",
    properties: {
      final_url: { type: "string" },
      plans: { type: "array" },
      signals: { type: "object" },
      currencies: { type: "array" },
    },
    required: ["final_url", "plans", "signals"],
  },
  outputExample: { final_url: "https://github.com/pricing", plans: [{ plan: "Team", price: 4, currency: "USD", period: "user" }], signals: { free_tier: true, enterprise_contact_sales: true } },
  validate(q) { return validateQuery(q); },
  async run(q, deps = {}) { return runPricingExtract(q, deps); },
};

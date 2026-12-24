// Store Policy Card: the six answers a shopping agent needs before a buyer checks out, read from the
// store's own Shopify Storefront MCP endpoint (https://<store>/api/mcp, tool search_shop_policies_and_faqs).
// Two MCP calls per check (refund policy, shipping policy). No storefront scraping.
import { assertPublicHost } from "./net.mjs";

const UA = "SipitenoStorePolicyCard/1.0 (+https://sipiteno.com)";
export const DOMAIN_RE = /^[a-z0-9][a-z0-9.-]{1,120}\.[a-z]{2,}$/;
const MAX = 400;

const MONTHS = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec";
const MONTH = `(?:${MONTHS})\\.?`;
const DATE_RE = new RegExp(`\\b(?:${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH})\\b`, "i");
const CUTOFF_HINT = new RegExp(
  `(cut-?\\s?off|last (?:day|date)\\s+(?:to|for)\\s+(?:order|ship|deliver)|last order|deadline|order(?:s)?\\s+(?:placed\\s+)?(?:by|before|after|on or before)\\s+(?:${MONTH}|\\d)|(?:before|by|for)\\s+christmas|christmas\\s+(?:delivery|eve|day)|guarantee[d]?\\s+(?:delivery|by)|holiday\\s+(?:shipping|order|delivery)|(?:shipping|order)\\s+deadline)`,
  "i",
);
const RETURN_WINDOW_RES = [
  /\bwithin\s+(?:the\s+(?:first|next)\s+)?(\d{1,3})[\s-]*(?:calendar[\s-]+)?days?\b(?![\s-]*(?:business|working))/i,
  /\b(\d{1,3})[\s-]*(?:calendar[\s-]+)?days?[\s-]*(?:return|refund|money|exchange|guarantee|window|policy)/i,
  /\b(\d{1,3})[\s-]*(?:calendar[\s-]+)?days?\s+(?:of|from|after|since)\s+(?:the\s+)?(?:date\s+of\s+)?(?:delivery|purchase|receipt|receiving|order|shipment|original)/i,
];
const RETURN_HINT = /(return|refund|exchange|send (?:it|them|items?) back|money back)/i;
const NOT_WINDOW = /(bank|transfer the funds|to be processed|processing time|to process)/i;
const EXCH_NO = /\b(?:do(?:es)? not|don't|cannot|can't|no longer)\s+(?:offer|accept|do|provide|process)\s+(?:any\s+)?exchanges?\b|\bno exchanges\b|\bexchanges are not (?:offered|accepted|available)\b/i;
const EXCH_YES = /\bexchang(?:e|es|ed|ing)\b(?!\s+rates?)/i;
const EXCH_CONTEXT = /(return|item|size|product|order|purchase|color|colour|refund)/i;
const SHIPS_TO = /ships to the following locations:\s*([A-Z]{2}(?:\s*,\s*[A-Z]{2})*)/;
const RS_STORE = /\bfree returns?\b|\bprepaid (?:return )?(?:shipping )?label\b|\bwe(?:'ll| will)? (?:cover|pay(?: for)?)\s+(?:the\s+)?return shipping\b|\breturn shipping is (?:free|on us)\b/i;
const RS_CUSTOMER = /\b(?:customer|buyer|you)(?: will)?(?: be)?(?: are)?\s+(?:is\s+)?responsible for\s+(?:paying\s+(?:for\s+)?)?(?:the\s+)?(?:cost of\s+)?return shipping\b|\breturn shipping (?:costs?|fees?) (?:are|is|will be) (?:non-?refundable|deducted|the customer's|your responsibility)\b|\bat (?:the customer's|your) (?:own )?(?:cost|expense)\b/i;
const INTL_NO = /\b(?:only|currently only)\s+ship\s+(?:to\s+|within\s+)(?:the\s+)?(?:continental\s+|contiguous\s+)?(?:united states|us|usa|u\.s\.|canada|uk|united kingdom|australia|eu|europe)\b|\b(?:do not|don't|cannot|can't)\s+(?:currently\s+)?ship\s+(?:internationally|outside|overseas|abroad)\b|\bno international shipping\b/i;
const INTL_YES = /\b(?:ship|shipping|deliver)\s+(?:internationally|worldwide|globally|overseas)\b|\binternational (?:shipping|orders|delivery)\b|\bto over \d+ countries\b|\bship to \d+\+? countries\b/i;
const FREE_ALL = /\bfree (?:standard |ground |domestic )?shipping on (?:all|every) (?:orders?|purchases?)\b/i;
const FREE_THRESHOLD = /\bfree (?:standard |ground |domestic |us |uk |eu )?(?:shipping|delivery)(?:[^.]{0,40}?)\b(?:on|for)\s+(?:all\s+)?(?:orders?|purchases?)\s+(?:of\s+|over\s+|above\s+|exceeding\s+|totaling\s+)?(?:over\s+|above\s+|more than\s+)?([$£€]|usd\s?|cad\s?|aud\s?|gbp\s?|eur\s?)?\s?(\d{1,4}(?:[.,]\d{2})?)\s?([$£€]|usd|cad|aud|gbp|eur)?(?:\s+or more|\+)?/i;
const CUR = { "$": "USD", "£": "GBP", "€": "EUR", usd: "USD", cad: "CAD", aud: "AUD", gbp: "GBP", eur: "EUR" };

export const QUESTIONS = [
  { key: "returns_window", question: "How many days does a buyer have to return an item?", call: "refund" },
  { key: "exchanges", question: "Can a buyer exchange an item?", call: "refund" },
  { key: "return_shipping", question: "Who pays for return shipping?", call: "refund" },
  { key: "international_shipping", question: "Does the store ship internationally?", call: "shipping" },
  { key: "free_shipping_threshold", question: "Is there free shipping, and above what order value?", call: "shipping" },
  { key: "holiday_cutoff", question: "What is the last day to order for delivery before Christmas?", call: "shipping" },
];
const CALLS = {
  refund: { query: "What is your return and exchange policy: how many days do I have, can I exchange, and who pays return shipping?", policy_types: ["refund"] },
  shipping: { query: "Do you ship internationally, is there free shipping above an order amount, and what is the last day to order for delivery before Christmas?", policy_types: ["shipping"] },
};

export function itemText(it) {
  const t = it.answer || it.body_summary || it.body || "";
  return String(t).replace(/\\n/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}
export function sentences(text) {
  return text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
}
function trim(s, n = MAX) {
  return s.length <= n ? s : s.slice(0, n - 1).trimEnd() + "…";
}
function ordered(items) {
  const usable = items.filter((i) => itemText(i));
  const policies = usable.filter((i) => i.type === "Policy");
  const faqs = usable.filter((i) => i.type !== "Policy" && !/self-serve returns/i.test(itemText(i)));
  return { list: [...faqs, ...policies], policies };
}
function firstMatch(items, test) {
  for (const it of items) for (const s of sentences(itemText(it))) { const m = test(s, it); if (m) return { s, it, m }; }
  return null;
}
const NONE = (what) => ({ answer: `The store's agent endpoint returned no ${what} text that answers this.`, verdict: "missing", found: false });

export function extractAll(byCall) {
  const out = {};
  const refund = ordered(byCall.refund.items || []);
  const ship = ordered(byCall.shipping.items || []);

  // returns window
  let hit = firstMatch(refund.list, (s, it) => {
    if (NOT_WINDOW.test(s)) return null;
    for (const rx of RETURN_WINDOW_RES) { const m = rx.exec(s); if (m && (RETURN_HINT.test(s + " " + (it.title || "")) || it.policy_type === "refund")) return m; }
    return null;
  });
  out.returns_window = hit
    ? { answer: trim(hit.s), verdict: "present", found: true, window_days: Number(hit.m[1]), source_url: hit.it.url || null }
    : NONE("return/refund policy");

  hit = firstMatch(refund.list, (s) => (EXCH_NO.test(s) ? "no" : null)) || firstMatch(refund.list, (s) => (EXCH_YES.test(s) && EXCH_CONTEXT.test(s) && !/currenc|exchange fee|foreign exchange/i.test(s) ? "yes" : null));
  out.exchanges = hit ? { answer: trim(hit.s), verdict: "present", found: true, value: hit.m, source_url: hit.it.url || null } : NONE("exchange");

  hit = firstMatch(refund.list, (s) => (RS_CUSTOMER.test(s) ? "customer" : RS_STORE.test(s) ? (/prepaid/i.test(s) && !/free returns?|on us|we(?:'ll| will)? (?:cover|pay)/i.test(s) ? "prepaid_label_offered_fee_unknown" : "store") : null));
  out.return_shipping = hit ? { answer: trim(hit.s), verdict: "present", found: true, paid_by: hit.m, source_url: hit.it.url || null } : NONE("return shipping cost");

  // Shopify's MCP states shipping zones as "The store ships to the following locations: AT, AU, ..."
  const zones = firstMatch(ship.list, (s) => SHIPS_TO.exec(s));
  if (zones) {
    const countries = zones.m[1].split(/\s*,\s*/);
    out.international_shipping = { answer: trim(zones.s), verdict: "present", found: true, value: countries.length > 1 ? "yes" : "no", ships_to: countries, source_url: zones.it.url || null };
  } else {
    hit = firstMatch(ship.list, (s) => (INTL_NO.test(s) ? "no" : null)) || firstMatch(ship.list, (s) => (INTL_YES.test(s) ? "yes" : null));
    out.international_shipping = hit ? { answer: trim(hit.s), verdict: "present", found: true, value: hit.m, source_url: hit.it.url || null } : NONE("international shipping");
  }

  hit = firstMatch(ship.list, (s) => {
    if (FREE_ALL.test(s)) return { amount: 0, currency: null };
    const m = FREE_THRESHOLD.exec(s);
    if (!m) return null;
    const sym = (m[1] || m[3] || "").trim().toLowerCase();
    return { amount: Number(m[2].replace(",", ".")), currency: CUR[sym] || null };
  });
  out.free_shipping_threshold = hit
    ? { answer: trim(hit.s), verdict: "present", found: true, threshold: hit.m.amount, currency: hit.m.currency, source_url: hit.it.url || null }
    : NONE("free-shipping");

  hit = firstMatch(ship.list, (s) => (CUTOFF_HINT.test(s) && DATE_RE.test(s) ? "dated" : null));
  if (hit) out.holiday_cutoff = { answer: trim(hit.s), verdict: "present", found: true, source_url: hit.it.url || null };
  else {
    const g = firstMatch(ship.list, (s) => (CUTOFF_HINT.test(s) ? "generic" : null));
    out.holiday_cutoff = g ? { answer: trim(g.s), verdict: "generic", found: true, source_url: g.it.url || null } : NONE("holiday cutoff");
  }

  // errors override
  for (const q of QUESTIONS) {
    const c = byCall[q.call];
    if (c.error) out[q.key] = { answer: c.error, verdict: "error", found: false };
  }
  // add written policy URLs if the sentence came without one
  const policyUrl = { refund: (refund.policies[0] || {}).url || null, shipping: (ship.policies[0] || {}).url || null };
  return QUESTIONS.map((q) => ({ key: q.key, question: q.question, ...out[q.key], source_url: out[q.key].source_url || (out[q.key].verdict !== "error" ? policyUrl[q.call] : null) }));
}

export async function askStore(fetchImpl, domain, call) {
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "search_shop_policies_and_faqs", arguments: CALLS[call] } });
  let lastErr = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const r = await fetchImpl(`https://${domain}/api/mcp`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": UA },
        body,
        redirect: "follow",
        signal: AbortSignal.timeout(12000),
      });
      if (!r.ok) return { items: [], error: `ERROR: store agent endpoint answered HTTP ${r.status}` };
      const data = await r.json();
      if (data.error) return { items: [], error: "ERROR: MCP error: " + JSON.stringify(data.error).slice(0, 160) };
      const text = (((data.result || {}).content || [])[0] || {}).text || "";
      if (!text) return { items: [], error: null };
      let parsed;
      try { parsed = JSON.parse(text); } catch { return { items: [{ answer: text }], error: null }; }
      if (!Array.isArray(parsed)) parsed = [parsed];
      return { items: parsed.filter((x) => x && typeof x === "object"), error: null };
    } catch (e) {
      lastErr = e;
    }
  }
  return { items: [], error: "ERROR: " + String((lastErr && (lastErr.name + ": " + lastErr.message)) || lastErr).slice(0, 160) };
}

export function label(score, total) {
  if (score === total) return "Ready - an agent can answer every buyer question here";
  if (score >= total - 2) return "Mostly ready - a few answers are missing";
  if (score > 0) return "Partly ready - most buyer questions go unanswered";
  return "Not ready - an agent gets nothing to quote";
}

export const storePolicyTool = {
  slug: "store-policy",
  path: "/api/x402/store-policy",
  priceAtomic: 20000,
  priceLabel: "0.02",
  serviceName: "Sipiteno Store Policy Card",
  tags: ["shopify", "ecommerce", "shopping-agents", "returns", "shipping", "ai-agents"],
  description:
    "Six answers a shopping agent needs before checkout, read from a Shopify store's own Storefront MCP (/api/mcp): return window in days, exchanges, who pays return shipping, international shipping, free-shipping threshold and holiday order cutoff. Each answer quotes the store's sentence and policy URL, plus a 0-6 score. $0.02 USDC on Base. Not charged if the store cannot be reached.",
  params: { domain: { description: "Shopify store domain, e.g. mudwtr.com", pattern: "^[a-z0-9.-]+\\.[a-z]{2,}$" } },
  required: ["domain"],
  exampleQuery: { domain: "mudwtr.com" },
  outputSchema: {
    type: "object",
    properties: {
      domain: { type: "string" },
      checked_at: { type: "string" },
      answers: { type: "array", items: { type: "object", properties: { key: { type: "string" }, question: { type: "string" }, answer: { type: "string" }, verdict: { type: "string", enum: ["present", "generic", "missing", "error"] }, source_url: { type: ["string", "null"] } }, required: ["key", "answer", "verdict"] } },
      score: { type: "integer", minimum: 0, maximum: 6 },
      verdict_label: { type: "string" }, "max_score": { "type": "number" }, "source": { "type": "string" } },
    required: ["domain", "answers", "score", "verdict_label"],
  },
  outputExample: null, // set below from a real run
  validate(q) {
    let d = String(q.domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (/[^\x00-\x7f]/.test(d)) {
      try { d = new URL("http://" + d).hostname; } catch { d = ""; }
    }
    if (!DOMAIN_RE.test(d)) return { ok: false, error: "invalid_domain", hint: "?domain=mudwtr.com" };
    return { ok: true, value: { domain: d } };
  },
  async run({ domain }, { fetch: fetchImpl, lookup }) {
    let publicHost = false;
    try { publicHost = await assertPublicHost(domain, lookup); } catch { publicHost = false; }
    if (!publicHost) return { ok: false, status: 424, error: "store_unreachable", note: "the domain does not resolve to a public host, so no payment was taken" };
    const [refund, shipping] = await Promise.all([askStore(fetchImpl, domain, "refund"), askStore(fetchImpl, domain, "shipping")]);
    if (refund.error && shipping.error) {
      return { ok: false, status: 424, error: "store_unreachable", note: "the store's agent endpoint (/api/mcp) could not be reached, so no payment was taken", details: [refund.error, shipping.error] };
    }
    const answers = extractAll({ refund, shipping });
    const score = answers.filter((a) => a.verdict === "present").length;
    return {
      ok: true,
      result: { domain, checked_at: new Date().toISOString(), answers, score, max_score: answers.length, verdict_label: label(score, answers.length), source: `https://${domain}/api/mcp (search_shop_policies_and_faqs)` },
    };
  },
};

// Real output for ?domain=allbirds.com (local run 4 Dec 2026, ships_to list shortened), used as the Bazaar output example.
export const STORE_POLICY_OUTPUT_EXAMPLE = {
  "domain": "allbirds.com",
  "checked_at": "2026-12-04T09:40:00.000Z",
  "answers": [
    {
      "key": "returns_window",
      "question": "How many days does a buyer have to return an item?",
      "answer": "The store accepts returns within 15 days days of delivery.",
      "verdict": "present",
      "found": true,
      "window_days": 15,
      "source_url": "https://www.allbirds.com/policies/refund-policy"
    },
    {
      "key": "exchanges",
      "question": "Can a buyer exchange an item?",
      "answer": "You can return or exchange items that are unworn and unwashed with original product tags attached within 15 days from the date your order was delivered.",
      "verdict": "present",
      "found": true,
      "value": "yes",
      "source_url": "https://www.allbirds.com/policies/refund-policy"
    },
    {
      "key": "return_shipping",
      "question": "Who pays for return shipping?",
      "answer": "The customer is responsible for return shipping.",
      "verdict": "present",
      "found": true,
      "paid_by": "customer",
      "source_url": "https://www.allbirds.com/policies/refund-policy"
    },
    {
      "key": "international_shipping",
      "question": "Does the store ship internationally?",
      "answer": "The store ships to the following locations: AT, AU, BE, BG, CA, CZ, DE, DK, EE, ES, FI, FR, GR, HR, HU, IE, IT, LT, LU, LV, MT, NL, NZ, PL, PT, RO, SE, SI, SK, US",
      "verdict": "present",
      "found": true,
      "value": "yes",
      "ships_to": [
        "AT",
        "AU",
        "BE",
        "BG",
        "CA",
        "CZ",
        "..."
      ],
      "source_url": "https://www.allbirds.com/policies/shipping-policy"
    },
    {
      "key": "free_shipping_threshold",
      "question": "Is there free shipping, and above what order value?",
      "answer": "The store's agent endpoint returned no free-shipping text that answers this.",
      "verdict": "missing",
      "found": false,
      "source_url": "https://www.allbirds.com/policies/shipping-policy"
    },
    {
      "key": "holiday_cutoff",
      "question": "What is the last day to order for delivery before Christmas?",
      "answer": "The store's agent endpoint returned no holiday cutoff text that answers this.",
      "verdict": "missing",
      "found": false,
      "source_url": "https://www.allbirds.com/policies/shipping-policy"
    }
  ],
  "score": 4,
  "max_score": 6,
  "verdict_label": "Mostly ready - a few answers are missing",
  "source": "https://allbirds.com/api/mcp (search_shop_policies_and_faqs)"
};
storePolicyTool.outputExample = STORE_POLICY_OUTPUT_EXAMPLE;

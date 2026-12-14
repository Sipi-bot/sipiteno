// Grants Search: US federal grants & cooperative-agreement awards search, backed by
// USAspending.gov (official, no key required). Answers "who received federal grant
// money for X, how much, from which agency" for grant-writing research and benchmarks.
// If a GRANTS_GOV_API_KEY env is present it also fetches open grant OPPORTUNITIES from
// Grants.gov (search API v2) so the niche "grants search" is covered end to end; the
// USAspending section works without any key. Charged only when the upstream responds.
//
// Honest scope note (kept in the description): this returns past awards, not open calls,
// unless the Grants.gov key is configured.

const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const AWARD_CODES = ["02", "03", "04", "05"]; // block/formula/project grants + cooperative agreements

function isoDaysAgo(days) {
  return new Date(Date.now() - days * 86400e3).toISOString().slice(0, 10);
}

async function usaspendingFetch(keyword, limit, from, to, fetchImpl) {
  const body = {
    filters: {
      keywords: [keyword],
      award_type_codes: AWARD_CODES,
      time_period: [{ start_date: from, end_date: to }],
    },
    fields: ["Award ID", "Recipient Name", "Award Amount", "Description", "Start Date", "End Date", "Awarding Agency"],
    limit,
    page: 1,
  };
  const res = await fetchImpl("https://api.usaspending.gov/api/v2/search/spending_by_award/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`usaspending ${res.status}: ${t.slice(0, 120)}`);
  }
  const d = await res.json();
  const awards = (d.results || []).map((r) => ({
    award_id: r["Award ID"] ?? null,
    recipient: r["Recipient Name"] ?? null,
    amount_usd: typeof r["Award Amount"] === "number" ? r["Award Amount"] : null,
    amount_display: typeof r["Award Amount"] === "number" ? USD.format(r["Award Amount"]) : null,
    description: (r["Description"] || "").slice(0, 240) || null,
    agency: r["Awarding Agency"] ?? null,
    start_date: r["Start Date"] ?? null,
    end_date: r["End Date"] ?? null,
  }));
  return { awards, total_found: d.page_metadata?.total ?? (d.results || []).length };
}

async function grantsGovOpportunities(keyword, limit, fetchImpl) {
  const key = process.env.GRANTS_GOV_API_KEY || "";
  if (!key) return null;
  const res = await fetchImpl("https://api.grants.gov/v2/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Api-Key": key },
    body: JSON.stringify({ query: keyword, limit, statusFilters: ["posted"], fields: ["grantNumber", "title", "agencyName", "closeDate", "opportunityStatus"] }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) return { open_opportunities: [], note: `grants.gov lookup skipped (HTTP ${res.status})` };
  const d = await res.json();
  const rows = d?.data?.opportunities || [];
  return {
    open_opportunities: rows.map((r) => ({
      grant_number: r.grantNumber ?? null,
      title: r.title ?? null,
      agency: r.agencyName ?? null,
      close_date: r.closeDate ?? null,
      status: r.opportunityStatus ?? null,
    })),
    note: "open calls from Grants.gov (apply window)",
  };
}

export const grantsSearchTool = {
  slug: "grants-search",
  path: "/api/x402/grants-search",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Grants Search",
  tags: ["grants", "funding", "federal", "usaspending", "nonprofit", "research", "procurement"],
  description:
    "Search US federal grants and cooperative-agreement awards by keyword: who received the money, how much, from which agency, when. Official USAspending.gov data, useful for grant-writing research, benchmark amounts and finding funders already paying for a topic. Also returns open Grants.gov calls when configured. Past awards by default, not a list of open calls. $0.005 USDC on Base.",
  params: {
    q: { description: "Keyword, e.g. 'youth literacy', 'renewable energy', 'small business'" },
    limit: { description: "1-10 awards, default 5" },
    from: { description: "Optional YYYY-MM-DD start of award period (default: 2 years ago)" },
    to: { description: "Optional YYYY-MM-DD end (default: today)" },
  },
  required: ["q"],
  exampleQuery: { q: "youth literacy" },
  outputSchema: {
    type: "object",
    properties: {
      keyword: { type: "string" },
      total_found: { type: "number" },
      awards: { type: "array" },
      source: { type: "string" }, "note": { "type": "string" }, "checked_at": { "type": "string" } },
    required: ["awards"],
  },
  outputExample: {
      "keyword": "youth literacy",
      "total_found": 3,
      "awards": [
        {
          "award_id": "NAB-256538-OLS-24",
          "recipient": "CONFEDERATED TRIBES AND BANDS OF THE YAKAMA NATION",
          "amount_usd": 10000,
          "amount_display": "$10,000",
          "description": "THE CONFEDERATED TRIBES AND BANDS OF THE YAKAMA NATION WILL USE GRANT FUNDS TO EXPAND ITS COLLECTION OF BOOKS, EBOOK SUBSCRIPTIONS, AND SUPPLIES TO MAINTAIN CORE LIBRARY SERVICES TO ITS COMMUNITY. THE LIBRARY WILL HOLD A SUMMER READING PROG",
          "agency": "Institute of Museum and Library Services",
          "start_date": "2024-08-15",
          "end_date": "2026-03-31"
        },
        {
          "award_id": "NAB-254816-OLS-23",
          "recipient": "CONFEDERATED TRIBES AND BANDS OF THE YAKAMA NATION",
          "amount_usd": 4568.86,
          "amount_display": "$4,569",
          "description": "THE CONFEDERATED TRIBES AND BANDS OF THE YAKAMA NATION WILL USE GRANT FUNDS TO EXPAND ITS COLLECTION OF BOOKS, EBOOK SUBSCRIPTIONS, AND SUPPLIES TO HELP MANAGE ITS GROWING COLLECTION AND MAINTAIN CORE LIBRARY SERVICES TO ITS COMMUNITY. THE ",
          "agency": "Institute of Museum and Library Services",
          "start_date": "2023-08-01",
          "end_date": "2024-08-30"
        },
        {
          "award_id": "NAB-253806-OLS-23",
          "recipient": "NOME ESKIMO COMMUNITY",
          "amount_usd": 10000,
          "amount_display": "$10,000",
          "description": "THE NOME ESKIMO COMMUNITY LIBRARY WILL PURCHASE BOOKS FOR THE COLLECTION, INCLUDING ALASKA NATIVE AND AMERICAN INDIAN RESOURCES, AND CHILDREN’S AND YOUNG ADULT BOOKS. IT WILL ALSO SUPPORT SUMMER READING PROGRAMS TO HELP PREVENT THE SUMMER S",
          "agency": "Institute of Museum and Library Services",
          "start_date": "2023-08-01",
          "end_date": "2026-02-28"
        }
      ],
      "source": "USAspending.gov (past awards)",
      "note": "Past awards, not open calls (open calls included when a Grants.gov key is configured). Amounts are award totals.",
      "checked_at": "2026-12-14T12:48:47.454Z"
    },
  validate(q) {
    const keyword = String(q.q ?? "").trim();
    if (keyword.length < 2 || keyword.length > 120) return { ok: false, error: "invalid_q", hint: "2..120 chars keyword" };
    const limit = Math.min(Math.max(parseInt(q.limit, 10) || 5, 1), 10);
    const from = /^\d{4}-\d{2}-\d{2}$/.test(String(q.from || "")) ? String(q.from) : isoDaysAgo(730);
    const to = /^\d{4}-\d{2}-\d{2}$/.test(String(q.to || "")) ? String(q.to) : new Date().toISOString().slice(0, 10);
    return { ok: true, value: { keyword, limit, from, to } };
  },
  async run(v, { fetch: fetchImpl } = {}) {
    if (!v || typeof v !== "object" || typeof v.keyword !== "string") {
      const c = this.validate(v && typeof v === "object" ? v : {});
      if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
      v = c.value;
    }
    const { keyword, limit, from, to } = v;
    const out = { keyword };
    const us = await usaspendingFetch(keyword, limit, from, to, fetchImpl);
    out.total_found = us.total_found;
    out.awards = us.awards;
    out.source = "USAspending.gov (past awards)";
    const gg = await grantsGovOpportunities(keyword, limit, fetchImpl).catch(() => null);
    if (gg) out.grants_gov = gg;
    return { ok: true, result: { ...out, note: "Past awards, not open calls (open calls included when a Grants.gov key is configured). Amounts are award totals.", checked_at: new Date().toISOString() } };
  },
};

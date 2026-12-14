// x402-docs-decay-cost: stale docs feed agents wrong answers and every wrong
// answer costs a human fix. Price the leak before budgeting a Notion/Guru
// refresh: stale share of the KB times agent query volume times wrong-answer
// rate times fix cost. One call answers "how much is stale documentation
// actually costing per month": refresh_now / refresh_top_20 / monitor.
// Pure math, no network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function docsVerdict(monthly_waste) {
  if (monthly_waste >= 1000) return "refresh_now";
  if (monthly_waste >= 100) return "refresh_top_20";
  return "monitor";
}

export function docsDecayCost({ pages, stale_pct, agent_queries_per_month, wrong_answer_rate_pct_on_stale, fix_cost_usd } = {}) {
  const pageCount = Number(pages);
  const stalePct = Number(stale_pct);
  const queries = Number(agent_queries_per_month);
  const numOr = (v, d) => (v === undefined || String(v).trim() === "" || Number.isNaN(Number(v)) ? d : Number(v));
  const rate = numOr(wrong_answer_rate_pct_on_stale, 15);
  const fix = numOr(fix_cost_usd, 25);

  const stale_pages = Math.ceil((pageCount * stalePct) / 100);
  const exposed_queries = r2(queries * (stale_pages / pageCount));
  const wrong_answers = Math.ceil((exposed_queries * rate) / 100);
  const monthly_waste = r2(wrong_answers * fix);
  const refresh_priority_pages = Math.ceil(stale_pages * 0.2);
  const verdict = docsVerdict(monthly_waste);

  const copy = {
    refresh_now: {
      money_note: "docs decay cost: stale pages are quietly paying an agent-error tax every month - the human fix bill outruns any refresh budget, so rewriting the stale 20% now is cheaper than one more quarter of wrong answers",
      headline: `refresh_now: ${stale_pages} of ${pageCount} pages are stale, feeding ~${wrong_answers} wrong agent answers a month at ${monthly_waste.toFixed(2)} USD of fix work - refresh pays for itself immediately`,
      action: `start with the ${refresh_priority_pages} highest-traffic stale pages - that slice faces most agent queries and clears the bulk of the ${monthly_waste.toFixed(2)} USD monthly leak`,
    },
    refresh_top_20: {
      money_note: "docs decay cost: the stale-docs bill is visible but not on fire - a targeted pass over the hottest pages kills most of the leak without a full knowledge-base rewrite",
      headline: `refresh_top_20: ${stale_pages} of ${pageCount} pages are stale, costing ~${monthly_waste.toFixed(2)} USD a month in human fixes for wrong agent answers - worth a targeted refresh`,
      action: `schedule a refresh of the ${refresh_priority_pages} top-traffic stale pages this sprint - clear them before the wrong-answer rate compounds with query volume`,
    },
    monitor: {
      money_note: "docs decay cost: the current stale slice is too small to justify a refresh sprint - tag it, watch the query volume, and re-run when either grows",
      headline: `monitor: ${stale_pages} of ${pageCount} pages are stale, ~${monthly_waste.toFixed(2)} USD a month in fix work - below the line where a refresh sprint pays`,
      action: "keep the stale pages tagged and re-run after agent query volume or the stale share grows - the math flips fast once volume scales",
    },
  };

  return {
    stale_pages,
    exposed_queries,
    wrong_answers,
    monthly_waste,
    refresh_priority_pages,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const docsDecayTool = {
  slug: "x402-docs-decay-cost",
  path: "/api/x402/x402-docs-decay-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Docs Decay Cost",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "Stale docs feed AI agents wrong answers, and every wrong answer costs a human fix. x402-docs-decay-cost prices that leak: stale share of the knowledge base times agent query volume times wrong-answer rate times fix cost. Use when budgeting a Notion/Guru refresh. Returns stale_pages, wrong_answers, monthly_waste, refresh_now / refresh_top_20 / monitor. Pure math, no network. $0.002 on Base. Params: pages=, stale_pct=, agent_queries_per_month= required.",
  params: {
    pages: { description: "total documentation pages, required, integer >= 1" },
    stale_pct: { description: "percent of pages believed stale or unverified, required, 0-100" },
    agent_queries_per_month: { description: "agent queries hitting the knowledge base per month, required, integer >= 1" },
    wrong_answer_rate_pct_on_stale: { description: "percent of stale-page queries that produce a wrong answer, default 15, 0-100" },
    fix_cost_usd: { description: "human cost to catch and fix one wrong agent answer in USD, default 25, >= 0" },
  },
  required: ["pages", "stale_pct", "agent_queries_per_month"],
  exampleQuery: {
    pages: "400",
    stale_pct: "30",
    agent_queries_per_month: "5000",
    wrong_answer_rate_pct_on_stale: "15",
    fix_cost_usd: "25",
  },
  outputSchema: {
    type: "object",
    properties: {
      stale_pages: { type: "number" },
      exposed_queries: { type: "number" },
      wrong_answers: { type: "number" },
      monthly_waste: { type: "number" },
      refresh_priority_pages: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["stale_pages", "exposed_queries", "wrong_answers", "monthly_waste", "refresh_priority_pages", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "stale_pages": 120,
      "exposed_queries": 1500,
      "wrong_answers": 225,
      "monthly_waste": 5625,
      "refresh_priority_pages": 24,
      "verdict": "refresh_now",
      "money_note": "docs decay cost: stale pages are quietly paying an agent-error tax every month - the human fix bill outruns any refresh budget, so rewriting the stale 20% now is cheaper than one more quarter of wrong answers",
      "headline": "refresh_now: 120 of 400 pages are stale, feeding ~225 wrong agent answers a month at 5625.00 USD of fix work - refresh pays for itself immediately",
      "action": "start with the 24 highest-traffic stale pages - that slice faces most agent queries and clears the bulk of the 5625.00 USD monthly leak"
    },
  validate(q) {
    if (q?.pages === undefined || String(q.pages).trim() === "") return { ok: false, error: "PAGES_REQUIRED" };
    const pages = Number(q.pages);
    if (!Number.isInteger(pages) || pages < 1) return { ok: false, error: "PAGES_INVALID (INTEGER >= 1)" };
    if (q.stale_pct === undefined || String(q.stale_pct).trim() === "") return { ok: false, error: "STALE_PCT_REQUIRED" };
    const stalePct = Number(q.stale_pct);
    if (!Number.isFinite(stalePct) || stalePct < 0 || stalePct > 100) return { ok: false, error: "STALE_PCT_INVALID (NUMBER 0-100)" };
    if (q.agent_queries_per_month === undefined || String(q.agent_queries_per_month).trim() === "") return { ok: false, error: "AGENT_QUERIES_PER_MONTH_REQUIRED" };
    const queries = Number(q.agent_queries_per_month);
    if (!Number.isInteger(queries) || queries < 1) return { ok: false, error: "AGENT_QUERIES_PER_MONTH_INVALID (INTEGER >= 1)" };
    const rateRaw = q.wrong_answer_rate_pct_on_stale;
    if (rateRaw !== undefined && String(rateRaw).trim() !== "") {
      const rate = Number(rateRaw);
      if (!Number.isFinite(rate) || rate < 0 || rate > 100) return { ok: false, error: "WRONG_ANSWER_RATE_PCT_ON_STALE_INVALID (NUMBER 0-100)" };
    }
    const fixRaw = q.fix_cost_usd;
    if (fixRaw !== undefined && String(fixRaw).trim() !== "") {
      const fix = Number(fixRaw);
      if (!Number.isFinite(fix) || fix < 0) return { ok: false, error: "FIX_COST_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      pages,
      stale_pct: stalePct,
      agent_queries_per_month: queries,
      wrong_answer_rate_pct_on_stale: rateRaw === undefined || String(rateRaw).trim() === "" ? 15 : Number(rateRaw),
      fix_cost_usd: fixRaw === undefined || String(fixRaw).trim() === "" ? 25 : Number(fixRaw),
    } };
  },
  async run(v) {
    return docsDecayCost(v);
  },
};

export default docsDecayTool;

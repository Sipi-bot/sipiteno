// x402-agent-captcha-cost: 2Captcha-per-solve bill analog for agentic economy
// - what does one actually-solved captcha cost? Solves x per-1000 price with
// retry waste, returning fix_payload / switch_solver / captcha_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;
const round4 = (n) => Math.round(n * 10000) / 10000;

function captchaCost(v) {
  const base_cost_usd = round2((v.solves_per_month / 1000) * v.price_per_1000_usd);
  const retry_waste_usd = round2(base_cost_usd * (v.retry_pct / 100));
  const total_monthly_usd = round2(base_cost_usd + retry_waste_usd);
  const per_1000_effective_usd = round4(total_monthly_usd / (v.solves_per_month / 1000));
  let verdict;
  if (v.retry_pct >= 30) verdict = "fix_payload";
  else if (total_monthly_usd > 500) verdict = "switch_solver";
  else verdict = "captcha_healthy";
  const copy = {
    fix_payload: {
      money_note: "captcha: a third or more of solves are retries on the same challenge - dirty payloads trigger harder puzzles",
      action: "dedupe requests and reuse sessions so the solver sees each challenge once",
    },
    switch_solver: {
      money_note: "captcha: the solver bill passed five hundred a month - per-solve pricing has no volume break",
      action: "bench two solver vendors on your live target mix and route by price per solved type",
    },
    captcha_healthy: {
      money_note: "captcha: cost per solve and retry share are under control",
      action: "no action needed; re-check when the target mix changes",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month for ${v.solves_per_month} solves (${retry_waste_usd.toFixed(2)} burned on retries, ${per_1000_effective_usd.toFixed(2)} per 1000 effective)`;
  return {
    base_cost_usd,
    retry_waste_usd,
    total_monthly_usd,
    per_1000_effective_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const captchaCostTool = {
  slug: "x402-agent-captcha-cost",
  path: "/api/x402/x402-agent-captcha-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Captcha Cost",
  tags: ["agent-tools", "automation", "cost"],
  description:
    "x402-agent-captcha-cost: what does one actually-solved captcha cost? Solves x per-1000 price with retry waste, returning cost per 1000 effective solves and fix_payload / switch_solver / captcha_healthy. Params: solves_per_month= (required), price_per_1000_usd=, retry_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    solves_per_month: { description: "captcha solves per month, required" },
    price_per_1000_usd: { description: "price per 1000 solves, default 2.99" },
    retry_pct: { description: "percent of solves that are retries 0-100, default 25" },
  },
  required: ["solves_per_month"],
  exampleQuery: { solves_per_month: "200000", price_per_1000_usd: "2.99", retry_pct: "25" },
  outputSchema: { type: "object", properties: { base_cost_usd: { type: "number" }, retry_waste_usd: { type: "number" }, total_monthly_usd: { type: "number" }, per_1000_effective_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "per_1000_effective_usd"] },
  outputExample: {
    base_cost_usd: 598,
    retry_waste_usd: 149.5,
    total_monthly_usd: 747.5,
    per_1000_effective_usd: 3.7375,
    verdict: "switch_solver",
    money_note: "captcha: the solver bill passed five hundred a month - per-solve pricing has no volume break",
    headline: "switch_solver: 747.50 USD/month for 200000 solves (149.50 burned on retries, 3.74 per 1000 effective)",
    action: "bench two solver vendors on your live target mix and route by price per solved type",
  },
  validate(q) {
    const solves_per_month = Number(q?.solves_per_month);
    if (!Number.isInteger(solves_per_month) || solves_per_month < 1) return { ok: false, error: "SOLVES_PER_MONTH_INVALID (integer >= 1)" };
    const price_per_1000_usd = q.price_per_1000_usd !== undefined && q.price_per_1000_usd !== "" ? Number(q.price_per_1000_usd) : 2.99;
    if (!Number.isFinite(price_per_1000_usd) || price_per_1000_usd <= 0) return { ok: false, error: "PRICE_PER_1000_USD_INVALID (positive number)" };
    const retry_pct = q.retry_pct !== undefined && q.retry_pct !== "" ? Number(q.retry_pct) : 25;
    if (!Number.isFinite(retry_pct) || retry_pct < 0 || retry_pct > 100) return { ok: false, error: "RETRY_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { solves_per_month, price_per_1000_usd, retry_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return captchaCost(w.value);
  },
};

export default captchaCostTool;

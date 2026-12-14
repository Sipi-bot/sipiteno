// x402-agent-egress-cost: Cloudflare-bandwidth-bill-shock analog for agentic
// economy - what does serving agent traffic cost in egress? GB x per-GB
// pricing with free allowance and CDN offload, with offload_static / add_cdn /
// egress_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;
const round4 = (n) => Math.round(n * 10000) / 10000;

function egressCost(v) {
  const served_gb = round2(v.gb_per_month * (1 - v.cdn_offload_pct / 100));
  const billable_gb = round2(Math.max(0, served_gb - v.free_allowance_gb));
  const total_monthly_usd = round2(billable_gb * v.price_per_gb_usd);
  const effective_per_gb_usd = v.gb_per_month > 0 ? round4(total_monthly_usd / v.gb_per_month) : 0;
  let verdict;
  if (total_monthly_usd > 500) verdict = "offload_static";
  else if (total_monthly_usd > 100) verdict = "add_cdn";
  else verdict = "egress_healthy";
  const copy = {
    offload_static: {
      money_note: "egress: the bandwidth bill passed five hundred - most of those bytes are static files your origin should never serve",
      action: "put a CDN in front for static and cacheable assets and re-score with the offload percent",
    },
    add_cdn: {
      money_note: "egress: hundreds per month in bandwidth - real money, and a CDN offload is the one-move fix",
      action: "offload images and repeated payload slices to a CDN with free egress and re-score",
    },
    egress_healthy: {
      money_note: "egress: bandwidth is pocket change at this traffic volume - not worth engineering time",
      action: "no action needed; re-check after any rollout that multiplies payload size or traffic",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month for ${v.gb_per_month} GB (${effective_per_gb_usd.toFixed(4)} USD/GB effective)`;
  return {
    served_gb,
    billable_gb,
    total_monthly_usd,
    effective_per_gb_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const egressCostTool = {
  slug: "x402-agent-egress-cost",
  path: "/api/x402/x402-agent-egress-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Egress Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-agent-egress-cost: what does serving agent traffic cost in egress? GB x per-GB pricing after free allowance and CDN offload, returning effective per-GB cost and offload_static / add_cdn / egress_healthy. Params: gb_per_month=, price_per_gb_usd= (required), free_allowance_gb=, cdn_offload_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    gb_per_month: { description: "egress GB per month, required" },
    price_per_gb_usd: { description: "egress price per GB, required" },
    free_allowance_gb: { description: "free egress allowance per month, default 100" },
    cdn_offload_pct: { description: "percent served from CDN 0-100, default 0" },
  },
  required: ["gb_per_month", "price_per_gb_usd"],
  exampleQuery: {
    gb_per_month: "20000",
    price_per_gb_usd: "0.05",
    free_allowance_gb: "100",
    cdn_offload_pct: "0",
  },
  outputSchema: { type: "object", properties: { served_gb: { type: "number" }, billable_gb: { type: "number" }, total_monthly_usd: { type: "number" }, effective_per_gb_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "billable_gb"] },
  outputExample: {
    served_gb: 20000,
    billable_gb: 19900,
    total_monthly_usd: 995,
    effective_per_gb_usd: 0.0498,
    verdict: "offload_static",
    money_note: "egress: the bandwidth bill passed five hundred - most of those bytes are static files your origin should never serve",
    headline: "offload_static: 995.00 USD/month for 20000 GB (0.0498 USD/GB effective)",
    action: "put a CDN in front for static and cacheable assets and re-score with the offload percent",
  },
  validate(q) {
    const gb_per_month = Number(q?.gb_per_month);
    if (!Number.isFinite(gb_per_month) || gb_per_month < 1) return { ok: false, error: "GB_PER_MONTH_INVALID (number >= 1)" };
    const price_per_gb_usd = Number(q.price_per_gb_usd);
    if (!Number.isFinite(price_per_gb_usd) || price_per_gb_usd <= 0) return { ok: false, error: "PRICE_PER_GB_USD_INVALID (positive number)" };
    const free_allowance_gb = q.free_allowance_gb !== undefined && q.free_allowance_gb !== "" ? Number(q.free_allowance_gb) : 100;
    if (!Number.isFinite(free_allowance_gb) || free_allowance_gb < 0) return { ok: false, error: "FREE_ALLOWANCE_GB_INVALID (number >= 0)" };
    const cdn_offload_pct = q.cdn_offload_pct !== undefined && q.cdn_offload_pct !== "" ? Number(q.cdn_offload_pct) : 0;
    if (!Number.isFinite(cdn_offload_pct) || cdn_offload_pct < 0 || cdn_offload_pct > 100) return { ok: false, error: "CDN_OFFLOAD_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { gb_per_month, price_per_gb_usd, free_allowance_gb, cdn_offload_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return egressCost(w.value);
  },
};

export default egressCostTool;

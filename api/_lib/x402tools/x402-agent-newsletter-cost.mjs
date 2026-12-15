// x402-agent-newsletter-cost: Beehiiv/Substack analog for agentic economy -
// what does the newsletter bill waste on ghost subscribers? Subscribers x
// platform tier vs open rate, returning prune_ghosts / move_tier /
// newsletter_healthy.

const round2 = (n) => Math.round(n * 100) / 100;

function newsletterCost(v) {
  const platform_cost_usd = round2((v.subscribers / 1000) * v.per_1k_usd);
  const ghost_cost_usd = round2(platform_cost_usd * (1 - v.open_rate_pct / 100) * 0.8);
  let verdict;
  if (v.open_rate_pct < 25) verdict = "prune_ghosts";
  else if (v.subscribers > 50000) verdict = "move_tier";
  else verdict = "newsletter_healthy";
  const copy = {
    prune_ghosts: {
      money_note: "newsletter: under 25 percent opens means a third of the list is dead weight billed every month",
      action: "sunset subscribers with no opens in 90 days - most platforms bill them like readers until you remove them",
    },
    move_tier: {
      money_note: "newsletter: past 50k subscribers the percentage plans flip - the same list is cheaper on a flat tier",
      action: "price a flat-tier migration before the next billing cycle and keep the archive on your own domain",
    },
    newsletter_healthy: {
      money_note: "newsletter: open rate and subscriber count are both in a sane band",
      action: "no action needed; re-check after the next big send",
    },
  };
  const headline = `${verdict}: ${platform_cost_usd.toFixed(2)} USD/month on ${v.subscribers.toLocaleString("en-US")} subscribers at ${v.open_rate_pct} percent opens (${ghost_cost_usd.toFixed(2)} ghost waste)`;
  return {
    platform_cost_usd,
    ghost_cost_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const newsletterCostTool = {
  slug: "x402-agent-newsletter-cost",
  path: "/api/x402/x402-agent-newsletter-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Newsletter Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-agent-newsletter-cost: what does the newsletter bill waste on ghost subscribers? Subscribers x platform tier vs open rate, returning prune_ghosts / move_tier / newsletter_healthy. Params: subscribers=, open_rate_pct= (required), per_1k_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    subscribers: { description: "active subscribers, required" },
    open_rate_pct: { description: "average open rate percent, required" },
    per_1k_usd: { description: "platform cost per 1000 subscribers USD, default 15" },
  },
  required: ["subscribers", "open_rate_pct"],
  exampleQuery: {
    subscribers: "25000",
    open_rate_pct: "22",
  },
  outputSchema: { type: "object", properties: { platform_cost_usd: { type: "number" }, ghost_cost_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "platform_cost_usd"] },
  outputExample: {
    platform_cost_usd: 375,
    ghost_cost_usd: 234,
    verdict: "prune_ghosts",
    money_note: "newsletter: under 25 percent opens means a third of the list is dead weight billed every month",
    headline: "prune_ghosts: 375.00 USD/month on 25,000 subscribers at 22 percent opens (234.00 ghost waste)",
    action: "sunset subscribers with no opens in 90 days - most platforms bill them like readers until you remove them",
  },
  validate(q) {
    const subscribers = Number(q?.subscribers);
    if (!Number.isFinite(subscribers) || subscribers < 1) return { ok: false, error: "SUBSCRIBERS_INVALID (number >= 1)" };
    const open_rate_pct = Number(q?.open_rate_pct);
    if (!Number.isFinite(open_rate_pct) || open_rate_pct < 0 || open_rate_pct > 100) return { ok: false, error: "OPEN_RATE_PCT_INVALID (number 0-100)" };
    const per_1k_usd = q.per_1k_usd !== undefined && q.per_1k_usd !== "" ? Number(q.per_1k_usd) : 15;
    if (!Number.isFinite(per_1k_usd) || per_1k_usd <= 0) return { ok: false, error: "PER_1K_USD_INVALID (positive number)" };
    return { ok: true, value: { subscribers, open_rate_pct, per_1k_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return newsletterCost(w.value);
  },
};

export default newsletterCostTool;

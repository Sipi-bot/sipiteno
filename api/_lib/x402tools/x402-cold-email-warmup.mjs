// x402-cold-email-warmup: before an agent buys Instantly/Smartlead warmup or
// cranks cold volume to the target, price the warmup ramp. Domains deliver
// safely at ~150 emails/day each and only after a ~20 emails/day per week
// ramp; skipping it burns bounce rates and sender reputation. One call answers
// "how long and how much to warm before this volume is safe": need_warmup /
// ramp_ready / split_volume. Pure math, no network. $0.002 USDC on Base.
// Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const WEEKLY_RAMP = 20; // safe extra emails/day added per week of warmup
const DOMAIN_DAILY_CAP = 150; // safe cold emails/day per warmed domain
const BOUNCE_HIGH_PCT = 5; // bounce_risk_pct at or above this = high risk

export function warmupVerdict(current_daily_volume, daily_volume_target, bounce_risk_pct) {
  if (current_daily_volume < daily_volume_target && bounce_risk_pct >= BOUNCE_HIGH_PCT) return "need_warmup";
  if (daily_volume_target > 300) return "split_volume";
  if (current_daily_volume >= daily_volume_target * 0.8) return "ramp_ready";
  return "ramp_in_progress";
}

export function coldEmailWarmup({ daily_volume_target, current_daily_volume = 0, warmup_weeks = 3, reply_rate_pct = 2, bounce_risk_pct = 8, domain_cost_usd = 12 } = {}) {
  const num = (x, dflt) => { const n = Number(x); return Number.isFinite(n) ? n : dflt; };
  const target = num(daily_volume_target, 0);
  const current = num(current_daily_volume, 0);
  const weeks = num(warmup_weeks, 3);
  const replyRate = num(reply_rate_pct, 2);
  const bounce = num(bounce_risk_pct, 8);
  const domainCost = num(domain_cost_usd, 12);

  // 20/week ramp: after warmup_weeks of warming you can safely send this much
  const safe_daily_volume_now = Math.round(current + weeks * WEEKLY_RAMP);
  // weeks of ramp needed from current to target at 20 emails/day per week
  const weeks_to_target = Math.max(0, Math.ceil((target - current) / WEEKLY_RAMP));
  // every email sent while climbing the ramp: 7 days at each weekly step, capped at target
  let dailySum = 0;
  for (let i = 1; i <= weeks_to_target; i++) dailySum += Math.min(current + WEEKLY_RAMP * i, target);
  const emails_sent_during_warmup = Math.round(dailySum * 7);
  const expected_replies_warmup_window = r2((emails_sent_during_warmup * replyRate) / 100);
  // ~150 cold emails/day per warmed domain
  const warmed_domains_needed = Math.max(1, Math.ceil(target / DOMAIN_DAILY_CAP));
  // extra spend beyond the primary domain you already own
  const extra_domain_cost = r2((warmed_domains_needed - 1) * domainCost);
  const verdict = warmupVerdict(current, target, bounce);

  const headline = `${verdict}: ${current}/day now vs ${target}/day target - ${weeks_to_target} weeks to target at 20/week, ${warmed_domains_needed} warmed domain${warmed_domains_needed === 1 ? "" : "s"}, ${extra_domain_cost.toFixed(2)} USD extra, ${expected_replies_warmup_window.toFixed(2)} replies during warmup`;

  const copy = {
    need_warmup: {
      money_note: "cold email warmup: jumping to target volume on cold domains at this bounce risk torches sender reputation before replies compound - buy the warmed domains, run the 20/week ramp, and hold cold volume at the safe level until the ramp catches the target",
      action: "start the 20/week ramp on warmed domains and hold cold volume at safe_daily_volume_now; re-run weekly as current_daily_volume climbs toward daily_volume_target",
    },
    split_volume: {
      money_note: "cold email warmup: the target crosses the ~150/day per-domain deliverability ceiling - split the volume across warmed domains instead of stacking one domain past the cap, which is where bounces and spam-foldering start",
      action: `split daily volume across ${warmed_domains_needed} warmed domains at or under 150/day each and keep the 20/week ramp on any new domain; re-run when the target changes`,
    },
    ramp_ready: {
      money_note: "cold email warmup: current volume is already within 80 percent of target with bounce risk under control - the remaining gap closes in a couple weeks of 20/week ramp, so no new domains needed",
      action: "push the remaining gap at 20/week without buying new domains; re-run if bounce_risk_pct rises or the target moves",
    },
    ramp_in_progress: {
      money_note: "cold email warmup: you are mid-ramp with bounce risk under control - keep climbing 20/week and re-run as current_daily_volume moves; the math flips to need_warmup if bounce risk rises",
      action: "continue the 20/week ramp and re-run after each weekly step; add domains only if warmed_domains_needed grows past your current rotation",
    },
  };

  return {
    safe_daily_volume_now,
    weeks_to_target,
    emails_sent_during_warmup,
    expected_replies_warmup_window,
    warmed_domains_needed,
    extra_domain_cost,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const coldEmailWarmupTool = {
  slug: "x402-cold-email-warmup",
  path: "/api/x402/x402-cold-email-warmup",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Cold Email Warmup",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-cold-email-warmup prices the warmup ramp before cold volume: safe daily send now, weeks to target at 20/week, warmup emails, expected replies, domains at 150/day each. Use before Instantly/Smartlead warmup or scaling outbound. Returns safe_daily_volume_now, weeks_to_target, need_warmup / ramp_ready / split_volume. Pure math, no network. $0.002 on Base. Params: daily_volume_target= (required), current_daily_volume=, warmup_weeks=, reply_rate_pct=, bounce_risk_pct=, domain_cost_usd=.",
  params: {
    daily_volume_target: { description: "cold emails/day you want to send, required, number >= 1" },
    current_daily_volume: { description: "cold emails/day you send today, default 0" },
    warmup_weeks: { description: "weeks of warmup already banked or planned, default 3" },
    reply_rate_pct: { description: "expected reply rate percent during warmup, default 2" },
    bounce_risk_pct: { description: "expected bounce rate percent, >= 5 counts as high risk, default 8" },
    domain_cost_usd: { description: "cost per extra warmed domain in USD, default 12" },
  },
  required: ["daily_volume_target"],
  exampleQuery: {
    daily_volume_target: "400",
    current_daily_volume: "60",
    warmup_weeks: "3",
    reply_rate_pct: "2",
    bounce_risk_pct: "8",
    domain_cost_usd: "12",
  },
  outputSchema: {
    type: "object",
    properties: {
      safe_daily_volume_now: { type: "number" },
      weeks_to_target: { type: "number" },
      emails_sent_during_warmup: { type: "number" },
      expected_replies_warmup_window: { type: "number" },
      warmed_domains_needed: { type: "number" },
      extra_domain_cost: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["safe_daily_volume_now", "weeks_to_target", "emails_sent_during_warmup", "expected_replies_warmup_window", "warmed_domains_needed", "extra_domain_cost", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "safe_daily_volume_now": 120,
      "weeks_to_target": 17,
      "emails_sent_during_warmup": 28560,
      "expected_replies_warmup_window": 571.2,
      "warmed_domains_needed": 3,
      "extra_domain_cost": 24,
      "verdict": "need_warmup",
      "money_note": "cold email warmup: jumping to target volume on cold domains at this bounce risk torches sender reputation before replies compound - buy the warmed domains, run the 20/week ramp, and hold cold volume at the safe level until the ramp catches the target",
      "headline": "need_warmup: 60/day now vs 400/day target - 17 weeks to target at 20/week, 3 warmed domains, 24.00 USD extra, 571.20 replies during warmup",
      "action": "start the 20/week ramp on warmed domains and hold cold volume at safe_daily_volume_now; re-run weekly as current_daily_volume climbs toward daily_volume_target"
    },
  validate(q) {
    if (q?.daily_volume_target === undefined || String(q.daily_volume_target).trim() === "") return { ok: false, error: "DAILY_VOLUME_TARGET_REQUIRED" };
    const target = Number(q.daily_volume_target);
    if (!Number.isFinite(target) || target < 1) return { ok: false, error: "DAILY_VOLUME_TARGET_INVALID (NUMBER >= 1)" };
    const currentRaw = q.current_daily_volume;
    if (currentRaw !== undefined && String(currentRaw).trim() !== "") {
      const current = Number(currentRaw);
      if (!Number.isFinite(current) || current < 0) return { ok: false, error: "CURRENT_DAILY_VOLUME_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const weeksRaw = q.warmup_weeks;
    if (weeksRaw !== undefined && String(weeksRaw).trim() !== "") {
      const weeks = Number(weeksRaw);
      if (!Number.isFinite(weeks) || weeks < 1) return { ok: false, error: "WARMUP_WEEKS_INVALID (NUMBER >= 1)" };
    }
    const replyRaw = q.reply_rate_pct;
    if (replyRaw !== undefined && String(replyRaw).trim() !== "") {
      const reply = Number(replyRaw);
      if (!Number.isFinite(reply) || reply < 0) return { ok: false, error: "REPLY_RATE_PCT_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const bounceRaw = q.bounce_risk_pct;
    if (bounceRaw !== undefined && String(bounceRaw).trim() !== "") {
      const bounce = Number(bounceRaw);
      if (!Number.isFinite(bounce) || bounce < 0) return { ok: false, error: "BOUNCE_RISK_PCT_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const costRaw = q.domain_cost_usd;
    if (costRaw !== undefined && String(costRaw).trim() !== "") {
      const cost = Number(costRaw);
      if (!Number.isFinite(cost) || cost <= 0) return { ok: false, error: "DOMAIN_COST_USD_INVALID (POSITIVE NUMBER)" };
    }
    return { ok: true, value: {
      daily_volume_target: target,
      current_daily_volume: currentRaw === undefined || String(currentRaw).trim() === "" ? 0 : Number(currentRaw),
      warmup_weeks: weeksRaw === undefined || String(weeksRaw).trim() === "" ? 3 : Number(weeksRaw),
      reply_rate_pct: replyRaw === undefined || String(replyRaw).trim() === "" ? 2 : Number(replyRaw),
      bounce_risk_pct: bounceRaw === undefined || String(bounceRaw).trim() === "" ? 8 : Number(bounceRaw),
      domain_cost_usd: costRaw === undefined || String(costRaw).trim() === "" ? 12 : Number(costRaw),
    } };
  },
  async run(v) {
    return coldEmailWarmup(v);
  },
};

export default coldEmailWarmupTool;

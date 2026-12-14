// x402-agent-secrets-cost: 1Password/Doppler-bill-shock analog for agentic
// economy - what does secrets management cost an agent team? Seats + manual
// rotation hours against the monthly total, with automate_rotation /
// consolidate_seats / secrets_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function secretsCost(v) {
  const seat_cost_usd = round2(v.team_members * v.seat_cost_usd);
  const manual_rotation_cost_usd = round2(v.rotation_hours * v.hourly_rate_usd);
  const total_monthly_usd = round2(seat_cost_usd + manual_rotation_cost_usd);
  let verdict;
  if (manual_rotation_cost_usd > 200) verdict = "automate_rotation";
  else if (seat_cost_usd > v.team_members * 15) verdict = "consolidate_seats";
  else verdict = "secrets_healthy";
  const copy = {
    automate_rotation: {
      money_note: "secrets: engineer hours on manual rotation cost more than the tool - hand-rolled rotation is the expensive kind of careful",
      action: "automate rotation on the highest-churn secrets first (API keys for paid services) and drop manual rotation hours to exceptions",
    },
    consolidate_seats: {
      money_note: "secrets: premium seats outweigh the rotation work at your size - right-size the plan before automating",
      action: "move machine-only secrets to a service account or CI-level store and reprice the seat plan",
    },
    secrets_healthy: {
      money_note: "secrets: management cost is pocket change at your size - not worth engineering time",
      action: "no action needed; re-check when secret count or team size doubles",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month (${seat_cost_usd.toFixed(2)} seats + ${manual_rotation_cost_usd.toFixed(2)} rotation labor)`;
  return {
    seat_cost_usd,
    manual_rotation_cost_usd,
    total_monthly_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const secretsCostTool = {
  slug: "x402-agent-secrets-cost",
  path: "/api/x402/x402-agent-secrets-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Secrets Cost",
  tags: ["agent-tools", "security", "cost"],
  description:
    "x402-agent-secrets-cost: what does secrets management cost an agent team? Seats x price plus manual rotation hours x rate, returning total monthly USD and automate_rotation / consolidate_seats / secrets_healthy. Params: secrets_count=, team_members= (required), seat_cost_usd=, rotation_hours=, hourly_rate_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    secrets_count: { description: "secrets under management, required" },
    team_members: { description: "people or agents with vault access, required" },
    seat_cost_usd: { description: "per-seat monthly price, default 8" },
    rotation_hours: { description: "manual rotation hours per month, default 3" },
    hourly_rate_usd: { description: "engineer hourly rate, default 85" },
  },
  required: ["secrets_count", "team_members"],
  exampleQuery: {
    secrets_count: "250",
    team_members: "8",
    seat_cost_usd: "8",
    rotation_hours: "3",
    hourly_rate_usd: "85",
  },
  outputSchema: { type: "object", properties: { seat_cost_usd: { type: "number" }, manual_rotation_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "manual_rotation_cost_usd"] },
  outputExample: {
    seat_cost_usd: 64,
    manual_rotation_cost_usd: 255,
    total_monthly_usd: 319,
    verdict: "automate_rotation",
    money_note: "secrets: engineer hours on manual rotation cost more than the tool - hand-rolled rotation is the expensive kind of careful",
    headline: "automate_rotation: 319.00 USD/month (64.00 seats + 255.00 rotation labor)",
    action: "automate rotation on the highest-churn secrets first (API keys for paid services) and drop manual rotation hours to exceptions",
  },
  validate(q) {
    const secrets_count = Number(q?.secrets_count);
    if (!Number.isInteger(secrets_count) || secrets_count < 1) return { ok: false, error: "SECRETS_COUNT_INVALID (integer >= 1)" };
    const team_members = Number(q.team_members);
    if (!Number.isInteger(team_members) || team_members < 1) return { ok: false, error: "TEAM_MEMBERS_INVALID (integer >= 1)" };
    const seat_cost_usd = q.seat_cost_usd !== undefined && q.seat_cost_usd !== "" ? Number(q.seat_cost_usd) : 8;
    if (!Number.isFinite(seat_cost_usd) || seat_cost_usd <= 0) return { ok: false, error: "SEAT_COST_USD_INVALID (positive number)" };
    const rotation_hours = q.rotation_hours !== undefined && q.rotation_hours !== "" ? Number(q.rotation_hours) : 3;
    if (!Number.isFinite(rotation_hours) || rotation_hours < 0) return { ok: false, error: "ROTATION_HOURS_INVALID (number >= 0)" };
    const hourly_rate_usd = q.hourly_rate_usd !== undefined && q.hourly_rate_usd !== "" ? Number(q.hourly_rate_usd) : 85;
    if (!Number.isFinite(hourly_rate_usd) || hourly_rate_usd <= 0) return { ok: false, error: "HOURLY_RATE_USD_INVALID (positive number)" };
    return { ok: true, value: { secrets_count, team_members, seat_cost_usd, rotation_hours, hourly_rate_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return secretsCost(w.value);
  },
};

export default secretsCostTool;

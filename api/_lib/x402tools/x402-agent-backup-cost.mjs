// x402-agent-backup-cost: Veeam/Backblaze-bill-shock analog for agentic
// economy - what does protecting agent data cost? Storage with retention
// multiplier plus restore-drill labor, with tier_storage / automate_drills /
// backup_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function backupCost(v) {
  const storage_cost_usd = round2(v.data_gb * v.price_per_gb_usd * v.retention_multiplier);
  const drill_cost_usd = round2(v.restore_drill_hours * v.hourly_rate_usd);
  const total_monthly_usd = round2(storage_cost_usd + drill_cost_usd);
  let verdict;
  if (storage_cost_usd > 1000) verdict = "tier_storage";
  else if (drill_cost_usd > 300) verdict = "automate_drills";
  else verdict = "backup_healthy";
  const copy = {
    tier_storage: {
      money_note: "backup: storage passed four figures at full retention - hot storage is holding data nobody will ever restore",
      action: "tier snapshots older than 90 days to cold storage and keep full retention without the full price",
    },
    automate_drills: {
      money_note: "backup: engineer hours on manual restore drills cost more than the storage - the drill is the expensive part of being safe",
      action: "automate a monthly restore drill on one sample dataset and cut drill hours to a review only",
    },
    backup_healthy: {
      money_note: "backup: protection cost is pocket change at this data size",
      action: "no action needed; re-check when data volume grows an order of magnitude",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month (${storage_cost_usd.toFixed(2)} storage x${v.retention_multiplier} retention + ${drill_cost_usd.toFixed(2)} drill labor)`;
  return {
    storage_cost_usd,
    drill_cost_usd,
    total_monthly_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const backupCostTool = {
  slug: "x402-agent-backup-cost",
  path: "/api/x402/x402-agent-backup-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Backup Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-agent-backup-cost: what does protecting agent data cost? Data GB x per-GB price x retention multiplier plus restore-drill labor x rate, returning tier_storage / automate_drills / backup_healthy. Params: data_gb=, price_per_gb_usd= (required), retention_multiplier=, restore_drill_hours=, hourly_rate_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    data_gb: { description: "primary data GB to protect, required" },
    price_per_gb_usd: { description: "backup storage price per GB-month, required" },
    retention_multiplier: { description: "storage multiplier from retention copies, default 2" },
    restore_drill_hours: { description: "manual restore drill hours per month, default 4" },
    hourly_rate_usd: { description: "engineer hourly rate, default 85" },
  },
  required: ["data_gb", "price_per_gb_usd"],
  exampleQuery: {
    data_gb: "5000",
    price_per_gb_usd: "0.006",
    retention_multiplier: "2",
    restore_drill_hours: "4",
    hourly_rate_usd: "85",
  },
  outputSchema: { type: "object", properties: { storage_cost_usd: { type: "number" }, drill_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd"] },
  outputExample: {
    storage_cost_usd: 60,
    drill_cost_usd: 340,
    total_monthly_usd: 400,
    verdict: "automate_drills",
    money_note: "backup: engineer hours on manual restore drills cost more than the storage - the drill is the expensive part of being safe",
    headline: "automate_drills: 400.00 USD/month (60.00 storage x2 retention + 340.00 drill labor)",
    action: "automate a monthly restore drill on one sample dataset and cut drill hours to a review only",
  },
  validate(q) {
    const data_gb = Number(q?.data_gb);
    if (!Number.isFinite(data_gb) || data_gb < 1) return { ok: false, error: "DATA_GB_INVALID (number >= 1)" };
    const price_per_gb_usd = Number(q.price_per_gb_usd);
    if (!Number.isFinite(price_per_gb_usd) || price_per_gb_usd <= 0) return { ok: false, error: "PRICE_PER_GB_USD_INVALID (positive number)" };
    const retention_multiplier = q.retention_multiplier !== undefined && q.retention_multiplier !== "" ? Number(q.retention_multiplier) : 2;
    if (!Number.isFinite(retention_multiplier) || retention_multiplier < 1) return { ok: false, error: "RETENTION_MULTIPLIER_INVALID (number >= 1)" };
    const restore_drill_hours = q.restore_drill_hours !== undefined && q.restore_drill_hours !== "" ? Number(q.restore_drill_hours) : 4;
    if (!Number.isFinite(restore_drill_hours) || restore_drill_hours < 0) return { ok: false, error: "RESTORE_DRILL_HOURS_INVALID (number >= 0)" };
    const hourly_rate_usd = q.hourly_rate_usd !== undefined && q.hourly_rate_usd !== "" ? Number(q.hourly_rate_usd) : 85;
    if (!Number.isFinite(hourly_rate_usd) || hourly_rate_usd <= 0) return { ok: false, error: "HOURLY_RATE_USD_INVALID (positive number)" };
    return { ok: true, value: { data_gb, price_per_gb_usd, retention_multiplier, restore_drill_hours, hourly_rate_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return backupCost(w.value);
  },
};

export default backupCostTool;

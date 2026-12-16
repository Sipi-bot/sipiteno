// x402-kya-tier-fit: Know-Your-Agent went mainstream in December 2026 - NIST
// guidance formalized agent identity verification tiers, and commercial KYC
// pricing landed around $0.33 per check. A seller of paid APIs now has four
// real tiers for buyer agents: anonymous, session-bound, KYA-light (signed
// agent attestation), and full KYC. The decision is pure margin math: every
// tier cuts fraud/dispute loss but adds a per-check cost. This tool picks the
// tier that maximizes net margin at the seller's transaction size. News ->
// product lane from the December 2026 agentic-economy sweep (NIST October
// 2026 KYA guidance; didit.me published $0.33/check market pricing).

const round2 = (n) => Math.round(n * 100) / 100;

function kyaTierFit(v) {
  const tiers = [
    { key: "anonymous", verify_cost_per_check: 0, fraud_multiplier: 1.0 },
    { key: "session_bound", verify_cost_per_check: 0.01, fraud_multiplier: 0.5 },
    { key: "kya_light", verify_cost_per_check: 0.05, fraud_multiplier: 0.2 },
    { key: "full_kyc", verify_cost_per_check: v.kyc_cost_per_check_usd, fraud_multiplier: 0.05 },
  ];
  const rows = tiers.map((t) => {
    const fraud_pct = v.anon_fraud_loss_pct * t.fraud_multiplier;
    const revenue_usd_month = round2(v.avg_transaction_usd * v.transactions_per_day * 30);
    const fraud_usd_month = round2(revenue_usd_month * (fraud_pct / 100));
    const verify_usd_month = round2(v.transactions_per_day * 30 * t.verify_cost_per_check);
    const net_usd_month = round2(revenue_usd_month - fraud_usd_month - verify_usd_month);
    const net_per_tx = round2(v.avg_transaction_usd * (1 - fraud_pct / 100) - t.verify_cost_per_check);
    return { tier: t.key, fraud_pct, fraud_usd_month, verify_usd_month, net_usd_month, net_per_tx };
  });
  const best = rows.reduce((a, b) => (b.net_per_tx > a.net_per_tx ? b : a));
  const revenue_usd_month = round2(v.avg_transaction_usd * v.transactions_per_day * 30);
  const savings = round2(best.net_usd_month - rows[0].net_usd_month);

  const copy = {
    anonymous: {
      money_note:
        "KYA tier: at your transaction size, verification costs more than the fraud it prevents - anonymous buyers are your profit-maximizing tier, spend the saved margin on delivery proofs instead",
      action:
        "skip identity checks, keep the x402 delivery-proof and hash-receipt flow tight, and re-run this tool when fraud or transaction size grows",
    },
    session_bound: {
      money_note:
        "KYA tier: cheap session binding is your sweet spot - it halves fraud exposure for a cent per call while heavyweight KYC would eat the margin",
      action:
        "bind each buyer agent to a signed session at first payment, require the same session key on rebuys, and review the tier choice monthly",
    },
    kya_light: {
      money_note:
        "KYA tier: signed agent attestation is your profit-maximizing tier - it cuts roughly 80% of anonymous-tier fraud for pennies per call, well before full KYC pays for itself",
      action:
        "require a signed agent attestation (issuer key + agent id) on paid calls, price it into your manifest as a buyer requirement, and re-run this tool after your first fraud incidents",
    },
    full_kyc: {
      money_note:
        "KYA tier: your transaction size is large enough that fraud dollars dominate check costs - full KYC on buyer agents nets more than every lighter tier",
      action:
        "add a KYC gate to your largest transaction class only, keep lighter tiers for small calls, and re-check as KYC pricing moves below $0.33 per check",
    },
  };
  const verdict = best.tier;
  const headline = `KYA tier fit: ${v.transactions_per_day}/day at $${v.avg_transaction_usd} nets $${best.net_per_tx}/tx at tier ${verdict}, $${savings}/mo better than anonymous buyers - fraud $${best.fraud_usd_month}/mo + verify $${best.verify_usd_month}/mo`;
  return {
    revenue_usd_month,
    best_tier: verdict,
    net_per_tx: best.net_per_tx,
    savings_vs_anonymous_usd_month: savings,
    tiers: rows,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "per tier: fraud_pct = anon_fraud_loss_pct * multiplier (anon 1.0, session_bound 0.5, kya_light 0.2, full_kyc 0.05); verify_usd_month = transactions_per_day * 30 * verify_cost_per_check (anon $0, session_bound $0.01, kya_light $0.05, full_kyc = kyc_cost_per_check_usd); net_per_tx = avg_transaction_usd * (1 - fraud_pct/100) - verify_cost_per_check; verdict = tier with max net_per_tx.",
  };
}

export const kyaTierFitTool = {
  slug: "x402-kya-tier-fit",
  path: "/api/x402/x402-kya-tier-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 KYA Tier Fit",
  tags: ["x402", "payments", "apis"],
  description:
    "x402-kya-tier-fit: Know-Your-Agent went mainstream in December 2026 (NIST KYA guidance; ~$0.33 per KYC check). Pick the buyer-verification tier that maximizes net margin: anonymous, session-bound, KYA-light attestation, or full KYC. Send avg_transaction_usd=, transactions_per_day=, anon_fraud_loss_pct=, kyc_cost_per_check_usd= to get the winning tier, per-tier fraud and verify costs in USD, and the margin verdict. Deterministic math, no account, $0.002 on Base.",
  params: {
    avg_transaction_usd: { description: "average paid transaction in USD, required" },
    transactions_per_day: { description: "paid transactions per day, integer, required" },
    anon_fraud_loss_pct: { description: "fraud+dispute loss share at the anonymous tier, percent, required" },
    kyc_cost_per_check_usd: { description: "your cost per full KYC check in USD, e.g. 0.33, required" },
  },
  required: ["avg_transaction_usd", "transactions_per_day", "anon_fraud_loss_pct", "kyc_cost_per_check_usd"],
  exampleQuery: {
    avg_transaction_usd: "5",
    transactions_per_day: "200",
    anon_fraud_loss_pct: "4",
    kyc_cost_per_check_usd: "0.33",
  },
  outputSchema: {
    type: "object",
    properties: {
      revenue_usd_month: { type: "number" },
      best_tier: { type: "string" },
      net_per_tx: { type: "number" },
      savings_vs_anonymous_usd_month: { type: "number" },
      tiers: { type: "array", items: { type: "object" } },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["revenue_usd_month", "best_tier", "net_per_tx", "savings_vs_anonymous_usd_month", "tiers", "money_note", "headline", "action", "formula_note"],
  },
  outputExample: {
    revenue_usd_month: 30000,
    best_tier: "kya_light",
    net_per_tx: 4.91,
    savings_vs_anonymous_usd_month: 660,
    tiers: [
      { tier: "anonymous", fraud_pct: 4, fraud_usd_month: 1200, verify_usd_month: 0, net_usd_month: 28800, net_per_tx: 4.8 },
      { tier: "session_bound", fraud_pct: 2, fraud_usd_month: 600, verify_usd_month: 60, net_usd_month: 29340, net_per_tx: 4.89 },
      { tier: "kya_light", fraud_pct: 0.8, fraud_usd_month: 240, verify_usd_month: 300, net_usd_month: 29460, net_per_tx: 4.91 },
      { tier: "full_kyc", fraud_pct: 0.2, fraud_usd_month: 60, verify_usd_month: 1980, net_usd_month: 27960, net_per_tx: 4.66 },
    ],
    money_note:
      "KYA tier: signed agent attestation is your profit-maximizing tier - it cuts roughly 80% of anonymous-tier fraud for pennies per call, well before full KYC pays for itself",
    headline:
      "KYA tier fit: 200/day at $5 nets $4.91/tx at tier kya_light, $660/mo better than anonymous buyers - fraud $240/mo + verify $300/mo",
    action:
      "require a signed agent attestation (issuer key + agent id) on paid calls, price it into your manifest as a buyer requirement, and re-run this tool after your first fraud incidents",
    formula_note:
      "per tier: fraud_pct = anon_fraud_loss_pct * multiplier (anon 1.0, session_bound 0.5, kya_light 0.2, full_kyc 0.05); verify_usd_month = transactions_per_day * 30 * verify_cost_per_check (anon $0, session_bound $0.01, kya_light $0.05, full_kyc = kyc_cost_per_check_usd); net_per_tx = avg_transaction_usd * (1 - fraud_pct/100) - verify_cost_per_check; verdict = tier with max net_per_tx.",
  },
  validate(q) {
    const num = (k, opts = {}) => {
      const raw = q?.[k];
      const n = Number(raw);
      if (raw === undefined || raw === "" || !Number.isFinite(n)) return { ok: false, error: `missing_${k}`, hint: `send ${k}= as a number` };
      if (opts.int && !Number.isInteger(n)) return { ok: false, error: `bad_${k}`, hint: `${k} must be an integer` };
      if (opts.min !== undefined && n < opts.min) return { ok: false, error: `bad_${k}`, hint: `${k} must be >= ${opts.min}` };
      if (opts.max !== undefined && n > opts.max) return { ok: false, error: `bad_${k}`, hint: `${k} must be <= ${opts.max}` };
      return { ok: true, n };
    };
    const tx = num("avg_transaction_usd", { min: 0.01, max: 100000 });
    if (!tx.ok) return tx;
    const day = num("transactions_per_day", { int: true, min: 1, max: 100000000 });
    if (!day.ok) return day;
    const fraud = num("anon_fraud_loss_pct", { min: 0, max: 100 });
    if (!fraud.ok) return fraud;
    const kyc = num("kyc_cost_per_check_usd", { min: 0.01, max: 100 });
    if (!kyc.ok) return kyc;
    return {
      ok: true,
      value: {
        avg_transaction_usd: tx.n,
        transactions_per_day: day.n,
        anon_fraud_loss_pct: fraud.n,
        kyc_cost_per_check_usd: kyc.n,
      },
    };
  },
  run(v) {
    return kyaTierFit(v);
  },
};

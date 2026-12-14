// x402-delegation-cap: the "butler agent with 100 sub-agents" panel check.
// A parent agent with a wallet keeps hiring sub-agents; one runaway sub-agent
// can drain the whole budget before anyone notices. This tool computes how much
// authority the parent may delegate: worst-case exposure with no per-subagent
// cap, exposure with a cap, the share of exposure the cap removes, whether
// human checkpoints are in the loop, and a verdict: contained / watch /
// runaway. Deterministic math, no account. $0.002 USDC on Base.

// --- pure helpers (unit-tested) ---

export function delegationCap({ parent_budget_usd, subagents_count, subagents_paid_access, max_per_subagent_usd = 0, human_checkpoint_every_n = 0 } = {}) {
  const budget = Number(parent_budget_usd);
  const count = Number(subagents_count);
  const paid = Number(subagents_paid_access);
  const cap = max_per_subagent_usd === undefined || max_per_subagent_usd === null ? 0 : Number(max_per_subagent_usd);
  const checkpoint = human_checkpoint_every_n === undefined || human_checkpoint_every_n === null ? 0 : Number(human_checkpoint_every_n);

  const round2 = (x) => Math.round(x * 100) / 100;

  // Worst case: every paid sub-agent spends the entire parent budget.
  const exposure_uncapped = round2(paid * budget);
  // With a cap: each paid sub-agent can spend at most max_per_subagent_usd.
  const exposure_capped = cap > 0 ? round2(paid * cap) : exposure_uncapped;
  // Share of worst-case exposure the cap removes (1dp).
  const cap_gap_pct = exposure_uncapped > 0 ? Math.round((1 - exposure_capped / exposure_uncapped) * 1000) / 10 : 0;
  const checkpoint_bonus = checkpoint > 0 ? 1 : 0;

  let verdict;
  if (exposure_capped <= budget * 0.5 && checkpoint_bonus === 1) verdict = "contained";
  else if (exposure_capped <= budget * 0.5) verdict = "watch";
  else verdict = "runaway";

  return { exposure_uncapped_usd: exposure_uncapped, exposure_capped_usd: exposure_capped, cap_gap_pct, checkpoint_bonus, verdict };
}

export function capCopy(verdict, { exposure_uncapped_usd, exposure_capped_usd, cap_gap_pct } = {}) {
  const copy = {
    contained: {
      money_note: "delegation cap: capped exposure stays under half the parent budget and a human checkpoints the loop - one runaway sub-agent cannot drain the wallet",
      headline: `contained: worst case $${exposure_uncapped_usd} vs $${exposure_capped_usd} capped (${cap_gap_pct}% of exposure removed) with human checkpoints in the loop`,
      action: "keep the per-subagent cap and checkpoint cadence; re-run this check whenever a new sub-agent gets paid access",
    },
    watch: {
      money_note: "delegation cap: the cap holds exposure under half the budget, but no human checkpoint means a bug can burn the capped amount unattended",
      headline: `watch: $${exposure_capped_usd} capped exposure is under half the budget, yet no human checkpoint guards the loop`,
      action: "set human_checkpoint_every_n to a small N so a person reviews the loop before the capped exposure is spent",
    },
    runaway: {
      money_note: "delegation cap: paid sub-agents can spend more than half the parent budget - one runaway loop drains the wallet before anyone reads the log",
      headline: `runaway: worst case $${exposure_uncapped_usd} uncapped vs $${exposure_capped_usd} capped - exposure exceeds half the budget`,
      action: "set max_per_subagent_usd to a small fraction of the budget and add human_checkpoint_every_n before granting more paid access",
    },
  };
  return copy[verdict];
}

export function buildDelegationCap(v) {
  const r = delegationCap(v);
  const copy = capCopy(r.verdict, r);
  const budget = Number(v.parent_budget_usd);
  const count = Number(v.subagents_count);
  const paid = Number(v.subagents_paid_access);
  const cap = v.max_per_subagent_usd === undefined || v.max_per_subagent_usd === null ? 0 : Number(v.max_per_subagent_usd);
  const checkpoint = v.human_checkpoint_every_n === undefined || v.human_checkpoint_every_n === null ? 0 : Number(v.human_checkpoint_every_n);
  const record_lines = [
    `- parent budget: $${budget}`,
    `- sub-agents: ${count} with paid access: ${paid}`,
    `- per-subagent cap: ${cap > 0 ? `$${cap}` : "none (uncapped)"}`,
    `- human checkpoint every: ${checkpoint > 0 ? `${checkpoint} steps` : "none"}`,
    `- worst-case exposure: $${r.exposure_uncapped_usd} vs capped: $${r.exposure_capped_usd} (${r.cap_gap_pct}% removed)`,
    `- verdict: ${r.verdict}`,
  ];
  return {
    verdict: r.verdict,
    exposure_uncapped_usd: r.exposure_uncapped_usd,
    exposure_capped_usd: r.exposure_capped_usd,
    cap_gap_pct: r.cap_gap_pct,
    money_note: copy.money_note,
    headline: copy.headline,
    action: copy.action,
    record_lines,
  };
}

// --- tool object ---

export const delegationCapTool = {
  slug: "x402-delegation-cap",
  path: "/api/x402/x402-delegation-cap",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Delegation Cap",
  tags: ["agent-tools", "safety", "delegation"],
  description:
    "A parent agent with a wallet hires sub-agents; one runaway sub can drain it. x402-delegation-cap computes worst-case exposure (paid x budget), capped exposure, % the cap removes and whether human checkpoints guard the loop. Verdict contained / watch / runaway. Pure math, no account. $0.002 on Base. Params: parent_budget_usd= subagents_count= subagents_paid_access= (all required), max_per_subagent_usd=, human_checkpoint_every_n=.",
  params: {
    parent_budget_usd: { description: "parent agent budget in USD, required, must be > 0" },
    subagents_count: { description: "total sub-agents the parent runs, required integer >= 1" },
    subagents_paid_access: { description: "sub-agents with paid/spending access, required integer 0..subagents_count" },
    max_per_subagent_usd: { description: "spend cap per sub-agent in USD, default 0 = uncapped" },
    human_checkpoint_every_n: { description: "human review every N steps, default 0 = none" },
  },
  required: ["parent_budget_usd", "subagents_count", "subagents_paid_access"],
  exampleQuery: {
    parent_budget_usd: "200",
    subagents_count: "100",
    subagents_paid_access: "30",
    max_per_subagent_usd: "2",
    human_checkpoint_every_n: "10",
  },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string" },
      exposure_uncapped_usd: { type: "number" },
      exposure_capped_usd: { type: "number" },
      cap_gap_pct: { type: "number" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" }, "record_lines": { "type": "array" } },
    required: ["verdict", "exposure_uncapped_usd", "exposure_capped_usd", "cap_gap_pct", "money_note", "headline", "action"],
  },
  outputExample: {
      "verdict": "contained",
      "exposure_uncapped_usd": 6000,
      "exposure_capped_usd": 60,
      "cap_gap_pct": 99,
      "money_note": "delegation cap: capped exposure stays under half the parent budget and a human checkpoints the loop - one runaway sub-agent cannot drain the wallet",
      "headline": "contained: worst case $6000 vs $60 capped (99% of exposure removed) with human checkpoints in the loop",
      "action": "keep the per-subagent cap and checkpoint cadence; re-run this check whenever a new sub-agent gets paid access",
      "record_lines": [
        "- parent budget: $200",
        "- sub-agents: 100 with paid access: 30",
        "- per-subagent cap: $2",
        "- human checkpoint every: 10 steps",
        "- worst-case exposure: $6000 vs capped: $60 (99% removed)",
        "- verdict: contained"
      ]
    },
  validate(q) {
    for (const k of ["parent_budget_usd", "subagents_count", "subagents_paid_access"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k.toUpperCase()}_REQUIRED` };
    }
    const budget = Number(q.parent_budget_usd);
    if (!Number.isFinite(budget) || budget <= 0) return { ok: false, error: "PARENT_BUDGET_USD_INVALID (must be a number > 0)" };
    const count = Number(q.subagents_count);
    if (!Number.isFinite(count) || count < 1 || Math.round(count) !== count) return { ok: false, error: "SUBAGENTS_COUNT_INVALID (integer >= 1)" };
    const paid = Number(q.subagents_paid_access);
    if (!Number.isFinite(paid) || paid < 0 || Math.round(paid) !== paid) return { ok: false, error: "SUBAGENTS_PAID_ACCESS_INVALID (non-negative integer)" };
    if (paid > count) return { ok: false, error: "SUBAGENTS_PAID_ACCESS_EXCEEDS_SUBAGENTS_COUNT (paid access cannot exceed subagents_count)" };
    const cap = q.max_per_subagent_usd === undefined || q.max_per_subagent_usd === null ? 0 : Number(q.max_per_subagent_usd);
    if (!Number.isFinite(cap) || cap < 0) return { ok: false, error: "MAX_PER_SUBAGENT_USD_INVALID (non-negative number, 0 = uncapped)" };
    const checkpoint = q.human_checkpoint_every_n === undefined || q.human_checkpoint_every_n === null ? 0 : Number(q.human_checkpoint_every_n);
    if (!Number.isFinite(checkpoint) || checkpoint < 0 || Math.round(checkpoint) !== checkpoint) return { ok: false, error: "HUMAN_CHECKPOINT_EVERY_N_INVALID (non-negative integer)" };
    return { ok: true, value: {
      parent_budget_usd: budget,
      subagents_count: count,
      subagents_paid_access: paid,
      max_per_subagent_usd: cap,
      human_checkpoint_every_n: checkpoint,
    } };
  },
  async run(v) {
    return buildDelegationCap(v);
  },
};

export default delegationCapTool;

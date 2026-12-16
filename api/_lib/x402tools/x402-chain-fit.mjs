// x402-chain-fit: x402 is going multi-chain and every new chain announcement
// pressures a seller to spend integration dollars on zero-demand settlement.
// Dec 16 2026: Shibarium settled its first x402 payment (6 tokens: USDC, USDT,
// DAI, SHIB, TREAT, WBONE; payer signs gasless, facilitator pays BONE gas,
// Permit2 + Coinbase proxy at the same contract addresses as Base, facilitator
// code open-sourced) - yet ShibWatch showed zero SHIB payments on day one and
// the first observed payment was a human demo wallet, not an agent. Meanwhile
// a 30-day snapshot of 92,364 Bazaar endpoints shows 96.7% with fewer than 10
// calls (median 1): demand, not settlement, is the bottleneck. This tool grades
// accepting x402 on a new chain: net monthly revenue (no settlement fee - the
// facilitator pays gas), payback on integration cost, an evidence penalty for
// chains without 30 days of observed agent payments, a facilitator risk add-on
// for self-hosting, and an adopt/pilot/watch/skip verdict capped so an
// unproven chain can never beat a proven one. News -> product lane from the
// 16 Dec 2026 agentic-economy sweep (Shibarium launch, Prava x Mastercard
// Agent Pay, Coinflow $42M MPP Credits on Tempo).

const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;

const CHAINS = {
  base: {
    chain: "base",
    weeks_live: 999,
    anchor:
      "Base: x402 home chain since May 2025, ~138.5M payments by Q3 2026, 92,364 Bazaar endpoints tracked - the only chain with proven agent demand at scale",
    evidence_penalty_months: 0,
  },
  shibarium: {
    chain: "shibarium",
    weeks_live: 0,
    anchor:
      "Shibarium: first x402 payment settled Dec 16 2026 in 0.01 WBONE, 6 tokens, gasless payer via Permit2 facilitator on Coinbase proxy contracts - but zero SHIB payments and no confirmed agent payer on day one",
    evidence_penalty_months: 1,
  },
};

function chainFit(v) {
  const registry = v.chain === "custom"
    ? {
        chain: "custom",
        weeks_live: v.weeks_live,
        anchor: "custom chain: you supplied weeks_live and facilitator mode - the tool grades it on the same evidence rules as known chains",
        evidence_penalty_months: v.weeks_live < 4 ? 1 : v.weeks_live < 12 ? 0.5 : 0,
      }
    : (() => {
        const c = CHAINS[v.chain];
        // known chains get their penalty recomputed from weeks_live so the
        // rule stays deterministic as the chain ages
        return { ...c, evidence_penalty_months: c.weeks_live < 4 ? 1 : c.weeks_live < 12 ? 0.5 : 0 };
      })();

  const facilitator_risk_months = v.facilitator_mode === "self_host" ? 0.5 : 0;
  const rows = [];

  // baseline: the chain you already run
  rows.push({
    chain: "your_base_chain",
    status: "your_baseline",
    weeks_live: null,
    anchor: "the x402 chain you already run - every new chain must beat settling where your buyers already are",
    expected_usd_month: round2(v.base_revenue_usd_month),
    fee_usd_month: 0,
    net_usd_month: round2(v.base_revenue_usd_month),
    payback_months: 0,
    effective_payback_months: 0,
    verdict: "your_baseline",
  });

  const net_month = round2(v.expected_chain_revenue_usd_month);
  const payback = net_month > 0 ? round1(v.integration_cost_usd / net_month) : null;
  const effective =
    payback === null ? null : round1(payback + registry.evidence_penalty_months + facilitator_risk_months);
  const horizon = Math.max(v.launch_horizon_months, 1);
  let verdict;
  if (net_month <= 0) verdict = "skip";
  else if (registry.weeks_live < 4) verdict = effective <= horizon * 2 ? "pilot_prep" : "watch";
  else if (effective <= horizon) verdict = "adopt_now";
  else if (effective <= horizon * 2) verdict = "pilot_prep";
  else verdict = "watch";
  if (v.chain === "base") verdict = "adopt_now"; // the home chain of x402 demand is always in

  rows.push({
    chain: registry.chain,
    status: registry.weeks_live >= 4 ? "proven_demand" : "unproven_demand",
    weeks_live: registry.weeks_live === 999 ? null : registry.weeks_live,
    anchor: registry.anchor,
    expected_usd_month: net_month,
    fee_usd_month: 0,
    net_usd_month: net_month,
    payback_months: payback,
    effective_payback_months: effective,
    evidence_penalty_months: registry.evidence_penalty_months,
    facilitator_risk_months,
    verdict,
  });

  const notes = {
    shibarium: {
      money_note:
        "Chain fit: Shibarium's first x402 payment was a human demo wallet, ShibWatch showed zero SHIB payments on day one, and 96.7% of Bazaar endpoints see fewer than 10 calls a month - the chain can settle, but there is no evidence agents are buying there yet",
      action:
        "do not spend the integration yet: file the chain under watch, keep your x402 manifest chain-ready (same proxy contracts as Base), and re-run this tool after ShibWatch shows the first 30 days of real agent-paid volume",
    },
    base: {
      money_note:
        "Chain fit: Base is the x402 demand center - 138.5M payments by Q3 2026 and the deepest buyer pool, so every integration dollar not spent there is spent away from your buyers",
      action:
        "keep optimizing on Base (listing, description quality, latency) before any second chain; a second chain only pays once your Base endpoint has repeat external payers",
    },
    custom: {
      money_note:
        "Chain fit: graded on your own weeks_live input - chains under 4 weeks of observed payments are capped at pilot_prep no matter how good the payback math looks, because settlement capacity is not demand",
      action:
        "demand evidence first: wait for 4+ weeks of observed agent payments on the chain (public explorers or x402stats), then re-run with updated numbers",
    },
  };
  const note = v.chain === "base" ? notes.base : v.chain === "shibarium" ? notes.shibarium : notes.custom;

  const headline = `Chain fit: adding x402 on ${registry.chain} at $${v.expected_chain_revenue_usd_month}/mo expected and $${v.integration_cost_usd} integration gives payback ${payback === null ? "n/a" : payback + " mo"} + ${registry.evidence_penalty_months} mo evidence penalty + ${facilitator_risk_months} mo facilitator risk = effective ${effective === null ? "n/a" : effective + " mo"} vs your ${v.launch_horizon_months}-mo horizon - verdict ${verdict}${registry.weeks_live < 4 ? " (capped: chain under 4 weeks of observed agent payments)" : ""}`;

  return {
    base_revenue_usd_month: round2(v.base_revenue_usd_month),
    chain: registry.chain,
    facilitator_mode: v.facilitator_mode,
    verdict,
    effective_payback_months: effective,
    chains: rows,
    money_note: note.money_note,
    action: note.action,
    headline,
    "formula_note": "net_usd_month = expected_chain_revenue_usd_month (x402 settlement carries no rail fee: the facilitator pays gas); payback_months = integration_cost_usd / net_usd_month (null when net <= 0); evidence_penalty_months = 1 when the chain has <4 weeks of observed agent payments, 0.5 under 12 weeks, else 0 (shibarium = 1 since its Dec 16 2026 first payment was a human demo, base = 0 with ~590 days of history); facilitator_risk_months = 0.5 for self_host, 0 for proxy (Coinbase proxy at Base contract addresses); effective_payback_months = payback + evidence_penalty + facilitator_risk; verdict skip when net <= 0, adopt_now only when effective <= max(launch_horizon_months,1) AND the chain has >=4 weeks of observed agent payments (unproven chains cap at pilot_prep/watch), pilot_prep when effective <= 2x that, else watch; your_base_chain row is the comparison bar, base_revenue_usd_month is derived as max(4x expected_chain_revenue_usd_month, 100) as a realistic home-chain floor.",
    };
    }

export const x402ChainFitTool = {
  slug: "x402-chain-fit",
  path: "/api/x402/x402-chain-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Chain Fit",
  tags: ["x402", "payments", "apis"],
  description:
    "x402-chain-fit: x402 went multi-chain - Shibarium settled its first payment Dec 16 2026 with zero real agent volume day one. Grade a chain before spending integration dollars: net revenue, payback, evidence penalty under 4 weeks of observed agent payments, facilitator risk, adopt/pilot/watch/skip - unproven chains never beat proven ones. Send chain=, expected_chain_revenue_usd_month=, integration_cost_usd=, launch_horizon_months=, weeks_live=, facilitator_mode=. $0.002 on Base.",
  params: {
    chain: { description: "chain to grade: base (your demand baseline), shibarium (Dec 16 launch), or custom with weeks_live, required" },
    expected_chain_revenue_usd_month: { description: "your own estimate of monthly agent revenue on that chain at maturity, USD, required" },
    integration_cost_usd: { description: "one-time engineering cost to accept x402 on that chain, USD, required" },
    launch_horizon_months: { description: "how many months of payback you accept before shipping, integer, required" },
    weeks_live: { description: "weeks of observed agent payments on the chain (0 for shibarium, required for custom), integer, required" },
    facilitator_mode: { description: "proxy (shared Coinbase-style facilitator, default risk) or self_host (you run it, +0.5 months risk), required" },
  },
  required: [
    "chain",
    "expected_chain_revenue_usd_month",
    "integration_cost_usd",
    "launch_horizon_months",
    "weeks_live",
    "facilitator_mode",
  ],
  exampleQuery: {
    chain: "shibarium",
    expected_chain_revenue_usd_month: "500",
    integration_cost_usd: "600",
    launch_horizon_months: "3",
    weeks_live: "0",
    facilitator_mode: "proxy",
  },
  outputSchema: {
    type: "object",
    properties: {
      base_revenue_usd_month: { type: "number" },
      chain: { type: "string" },
      facilitator_mode: { type: "string" },
      verdict: { type: "string" },
      effective_payback_months: { type: "number" },
      chains: { type: "array", items: { type: "object" } },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: [
      "base_revenue_usd_month",
      "chain",
      "facilitator_mode",
      "verdict",
      "effective_payback_months",
      "chains",
      "money_note",
      "action",
      "headline",
      "formula_note",
    ],
  },
  outputExample: {
  "base_revenue_usd_month": 2000,
  "chain": "shibarium",
  "facilitator_mode": "proxy",
  "verdict": "pilot_prep",
  "effective_payback_months": 2.2,
  "chains": [
    {
      "chain": "your_base_chain",
      "status": "your_baseline",
      "weeks_live": null,
      "anchor": "the x402 chain you already run - every new chain must beat settling where your buyers already are",
      "expected_usd_month": 2000,
      "fee_usd_month": 0,
      "net_usd_month": 2000,
      "payback_months": 0,
      "effective_payback_months": 0,
      "verdict": "your_baseline"
    },
    {
      "chain": "shibarium",
      "status": "unproven_demand",
      "weeks_live": 0,
      "anchor": "Shibarium: first x402 payment settled Dec 16 2026 in 0.01 WBONE, 6 tokens, gasless payer via Permit2 facilitator on Coinbase proxy contracts - but zero SHIB payments and no confirmed agent payer on day one",
      "expected_usd_month": 500,
      "fee_usd_month": 0,
      "net_usd_month": 500,
      "payback_months": 1.2,
      "effective_payback_months": 2.2,
      "evidence_penalty_months": 1,
      "facilitator_risk_months": 0,
      "verdict": "pilot_prep"
    }
  ],
  "money_note": "Chain fit: Shibarium's first x402 payment was a human demo wallet, ShibWatch showed zero SHIB payments on day one, and 96.7% of Bazaar endpoints see fewer than 10 calls a month - the chain can settle, but there is no evidence agents are buying there yet",
  "action": "do not spend the integration yet: file the chain under watch, keep your x402 manifest chain-ready (same proxy contracts as Base), and re-run this tool after ShibWatch shows the first 30 days of real agent-paid volume",
  "headline": "Chain fit: adding x402 on shibarium at $500/mo expected and $600 integration gives payback 1.2 mo + 1 mo evidence penalty + 0 mo facilitator risk = effective 2.2 mo vs your 3-mo horizon - verdict pilot_prep (capped: chain under 4 weeks of observed agent payments)",
  "formula_note": "net_usd_month = expected_chain_revenue_usd_month (x402 settlement carries no rail fee: the facilitator pays gas); payback_months = integration_cost_usd / net_usd_month (null when net <= 0); evidence_penalty_months = 1 when the chain has <4 weeks of observed agent payments, 0.5 under 12 weeks, else 0 (shibarium = 1 since its Dec 16 2026 first payment was a human demo, base = 0 with ~590 days of history); facilitator_risk_months = 0.5 for self_host, 0 for proxy (Coinbase proxy at Base contract addresses); effective_payback_months = payback + evidence_penalty + facilitator_risk; verdict skip when net <= 0, adopt_now only when effective <= max(launch_horizon_months,1) AND the chain has >=4 weeks of observed agent payments (unproven chains cap at pilot_prep/watch), pilot_prep when effective <= 2x that, else watch; your_base_chain row is the comparison bar, base_revenue_usd_month is derived as max(4x expected_chain_revenue_usd_month, 100) as a realistic home-chain floor."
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
    if (q?.chain === undefined || q?.chain === "") {
      return { ok: false, error: "missing_chain", hint: "send chain= as base, shibarium, or custom" };
    }
    const chain = String(q.chain).toLowerCase();
    if (!["base", "shibarium", "custom"].includes(chain)) {
      return { ok: false, error: "bad_chain", hint: "chain must be base, shibarium, or custom" };
    }
    const rev = num("expected_chain_revenue_usd_month", { min: 1, max: 10000000 });
    if (!rev.ok) return rev;
    const cost = num("integration_cost_usd", { min: 1, max: 1000000 });
    if (!cost.ok) return cost;
    const horizon = num("launch_horizon_months", { int: true, min: 0, max: 24 });
    if (!horizon.ok) return horizon;
    const weeks = num("weeks_live", { int: true, min: 0, max: 520 });
    if (!weeks.ok) return weeks;
    const fac = String(q?.facilitator_mode || "").toLowerCase();
    if (!["proxy", "self_host"].includes(fac)) {
      return { ok: false, error: "bad_facilitator_mode", hint: "facilitator_mode must be proxy or self_host" };
    }
    return {
      ok: true,
      value: {
        chain,
        expected_chain_revenue_usd_month: rev.n,
        integration_cost_usd: cost.n,
        launch_horizon_months: horizon.n,
        weeks_live: weeks.n,
        facilitator_mode: fac,
        base_revenue_usd_month: Math.max(rev.n * 4, 100), // demand floor: your home chain realistically clears at least a multiple of any single new chain
      },
    };
  },
  run(v) {
    return chainFit(v);
  },
};

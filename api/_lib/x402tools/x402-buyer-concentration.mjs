// x402-buyer-concentration: before an agent leans on one big x402 customer,
// grade the whale risk from a CSV of buyer revenues. Shares, top1/top3 share
// and HHI answer "is this book healthy or does one wallet own it". The
// Visa/Artemis April 2026 finding says the top 0.02% of x402 buyers move ~48%
// of adjusted volume, so whale dependence is the norm to manage: whale_dependent /
// concentrated / healthy. Pure math, no network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function parseRevenues(csv) {
  return String(csv)
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "")
    .map(Number);
}

export function buyerConcentrationVerdict(top1_share_pct, hhi) {
  if (top1_share_pct >= 50 || hhi >= 2500) return "whale_dependent";
  if (top1_share_pct >= 30 || hhi >= 1500) return "concentrated";
  return "healthy";
}

export function buyerConcentration({ buyer_revenues_csv } = {}) {
  const revenues = parseRevenues(buyer_revenues_csv ?? "");
  const total = r2(revenues.reduce((a, b) => a + b, 0));
  const shares = revenues.map((v) => r2((v / revenues.reduce((a, b) => a + b, 0)) * 100));
  const sorted = [...shares].sort((a, b) => b - a);
  const top1_share_pct = sorted[0];
  const top3_share_pct = r2(sorted.slice(0, 3).reduce((a, b) => a + b, 0));
  const hhi = r2(shares.reduce((a, s) => a + s * s, 0));
  const verdict = buyerConcentrationVerdict(top1_share_pct, hhi);

  const market_context =
    "top 0.02% of x402 buyers = ~48% of adjusted volume per Visa/Artemis (April 2026), so whale dependence is the norm to manage, not a shame";
  const copy = {
    whale_dependent: {
      money_note:
        "buyer concentration: one wallet is half the book or the HHI says near-monopoly - in x402 that is common since the top 0.02% of buyers move ~48% of adjusted volume, but it is still single-point-of-failure revenue",
      headline: `whale_dependent: top buyer is ${top1_share_pct}% of ${total} USD volume (HHI ${hhi}) - the book rides on one wallet`,
      action:
        "do not churn the whale - cap new whale share, pull mid-tier buyers up, and hold enough runway that one paused wallet cannot stop the service",
    },
    concentrated: {
      money_note:
        "buyer concentration: revenue tilts toward a few wallets - workable, but worth diversifying before the top buyer renegotiates or pauses",
      headline: `concentrated: top buyer is ${top1_share_pct}% of ${total} USD volume (HHI ${hhi}) - tilted, not captive`,
      action:
        "grow the mid tier and onboard more small buyers so no single wallet crosses half the book",
    },
    healthy: {
      money_note:
        "buyer concentration: revenue is spread wide enough that one wallet pausing is a rounding error, not an incident",
      headline: `healthy: top buyer is ${top1_share_pct}% of ${total} USD volume (HHI ${hhi}) - no whale dependency`,
      action:
        "keep the spread - re-run when a large buyer lands or after any quarter where one wallet's share jumps",
    },
  };

  return {
    total,
    shares,
    top1_share_pct,
    top3_share_pct,
    hhi,
    verdict,
    market_context,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const buyerConcentrationTool = {
  slug: "x402-buyer-concentration",
  path: "/api/x402/x402-buyer-concentration",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Buyer Concentration Risk",
  tags: ["agent-tools", "x402"],
  description:
    "x402 buyer concentration score: Before an agent leans on one big x402 customer, x402-buyer-concentration grades whale risk from a CSV of buyer revenues: per-buyer shares, top1_share_pct, top3_share_pct and HHI. Use when pricing concentration risk or planning diversification. Returns whale_dependent / concentrated / healthy plus market_context: top 0.02% of x402 buyers move ~48% of adjusted volume (Visa/Artemis). Pure math, no network. $0.002 on Base. Param: buyer_revenues_csv= (required, >=2 positive USD values).",
  params: {
    buyer_revenues_csv: {
      description: "comma-separated positive USD revenues per buyer, required, at least 2 values, e.g. 5000,3000,1200",
    },
  },
  required: ["buyer_revenues_csv"],
  exampleQuery: {
    buyer_revenues_csv: "5000,3000,1200,400,250",
  },
  outputSchema: {
    type: "object",
    properties: {
      total: { type: "number" },
      shares: { type: "array", items: { type: "number" } },
      top1_share_pct: { type: "number" },
      top3_share_pct: { type: "number" },
      hhi: { type: "number" },
      verdict: { type: "string" },
      market_context: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["total", "shares", "top1_share_pct", "top3_share_pct", "hhi", "verdict", "market_context", "money_note", "headline", "action"],
  },
  outputExample: {
      "total": 9850,
      "shares": [
        50.76,
        30.46,
        12.18,
        4.06,
        2.54
      ],
      "top1_share_pct": 50.76,
      "top3_share_pct": 93.4,
      "hhi": 3675.68,
      "verdict": "whale_dependent",
      "market_context": "top 0.02% of x402 buyers = ~48% of adjusted volume per Visa/Artemis (April 2026), so whale dependence is the norm to manage, not a shame",
      "money_note": "buyer concentration: one wallet is half the book or the HHI says near-monopoly - in x402 that is common since the top 0.02% of buyers move ~48% of adjusted volume, but it is still single-point-of-failure revenue",
      "headline": "whale_dependent: top buyer is 50.76% of 9850 USD volume (HHI 3675.68) - the book rides on one wallet",
      "action": "do not churn the whale - cap new whale share, pull mid-tier buyers up, and hold enough runway that one paused wallet cannot stop the service"
    },
  validate(q) {
    if (q?.buyer_revenues_csv === undefined || String(q.buyer_revenues_csv).trim() === "") {
      return { ok: false, error: "BUYER_REVENUES_CSV_REQUIRED" };
    }
    const raw = String(q.buyer_revenues_csv).split(",");
    const values = raw.map((s) => s.trim()).filter((s) => s !== "");
    if (values.length < 2) return { ok: false, error: "BUYER_REVENUES_CSV_TOO_FEW (MIN 2 VALUES)" };
    const revenues = values.map(Number);
    if (revenues.some((v) => !Number.isFinite(v) || v <= 0)) {
      return { ok: false, error: "BUYER_REVENUES_CSV_INVALID (COMMA-SEPARATED POSITIVE NUMBERS)" };
    }
    return { ok: true, value: { buyer_revenues_csv: values.join(",") } };
  },
  async run(v) {
    return buyerConcentration(v);
  },
};

export default buyerConcentrationTool;

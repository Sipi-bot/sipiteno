// x402-split-net: multi-payee split math for x402 sellers, after the PayAPI
// multi-payee guide landed splits on Solana + EIP-3009 "upto" on 8+ EVM chains.
// Question it answers: the invoice says $1.00 with 40/35/25 payees and a
// facilitator fee - what does each payee actually net, and is the split worth
// running at all? Verdicts: split_ok / thin_margin / fees_eat_split.
// $0.005 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

// parses "40,35,25" or "fee:10,alice:35,bob:20,carol:35"
export function parsePayees(payees) {
  if (!payees || String(payees).trim() === "") return { ok: false, error: "payees_required" };
  const parts = String(payees).split(",").map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return { ok: false, error: "payees_required" };
  if (parts.length > 8) return { ok: false, error: "payees_max_8" };
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    const m = parts[i].match(/^(?:([A-Za-z0-9_-]{1,24}):)?\s*(-?\d+(?:\.\d+)?)\s*%?$/);
    if (!m) return { ok: false, error: `payees_invalid (item ${i + 1}: "${parts[i]}")` };
    out.push({ name: m[1] || `payee${i + 1}`, share: Number(m[2]) });
  }
  const total = out.reduce((s, p) => s + p.share, 0);
  return { ok: true, payees: out, total };
}

export function splitVerdict({ distributable, feesTotal, gross, shareTotal } = {}) {
  if (Math.abs(shareTotal - 100) > 0.01) return "shares_do_not_sum_100";
  if (distributable <= 0) return "fees_eat_split";
  if (feesTotal / gross > 0.25) return "thin_margin";
  return "split_ok";
}

export function splitVerdictCopy(v, fields) {
  const copy = {
    split_ok: {
      money_note: "split net: fees stay small enough that every payee keeps a meaningful share; the split is worth running",
      headline: "split_ok: run the split - fees take under a quarter and every payee nets a real amount",
      action: "wire the split as-is; re-run when you add a payee or the facilitator fee changes",
    },
    thin_margin: {
      money_note: "split net: fees take over a quarter of gross; the smallest payee share may round to dust on-chain",
      headline: "thin_margin: fees eat a big slice - smallest payees may net rounding dust",
      action: `renegotiate the facilitator fee, batch payouts, or merge small payees; weak spots: ${fields.join(", ")}`,
    },
    fees_eat_split: {
      money_note: "split net: fees are bigger than gross - the split pays out nothing and each charge loses money",
      headline: "fees_eat_split: do not run this split - fees exceed gross",
      action: `drop the split or reprice; weak spots: ${fields.join(", ")}`,
    },
  };
  return copy[v];
}

export function payeeLines(payees, distributable) {
  return payees.map((p) => {
    const net = (distributable * p.share) / 100;
    return { name: p.name, share_pct: p.share, net_usdc: Number(net.toFixed(6)) };
  });
}

export function buildSplit({ price_usdc, protocol_fee_bps, gas_fee_usdc, payees } = {}) {
  const gross = price_usdc;
  const feeBps = Number.isFinite(protocol_fee_bps) && protocol_fee_bps > 0 ? protocol_fee_bps : 0;
  const gas = Number.isFinite(gas_fee_usdc) && gas_fee_usdc > 0 ? gas_fee_usdc : 0;
  const protocolFee = (gross * feeBps) / 10000;
  const feesTotal = protocolFee + gas;
  const distributable = gross - feesTotal;
  const parsed = parsePayees(payees);
  const vLevel = splitVerdict({ distributable, feesTotal, gross, shareTotal: parsed.total });
  const gaps = [];
  if (feeBps === 0) gaps.push("protocol_fee_bps not set (assumed 0)");
  if (gas === 0) gaps.push("gas_fee_usdc not set (assumed 0)");
  const copy = splitVerdictCopy(vLevel, gaps);
  const lines = parsed.ok ? payeeLines(parsed.payees, Math.max(distributable, 0)) : [];
  const result = {
    ok: true,
    verdict: vLevel,
    gross_usdc: gross,
    fees_total_usdc: Number(feesTotal.toFixed(6)),
    distributable_usdc: Number(distributable.toFixed(6)),
    share_total_pct: Number(parsed.total.toFixed(2)),
    payee_lines: lines,
    ...copy,
  };
  result.headline = [
    `gross ${gross.toFixed(2)} USDC`,
    `- protocol fee ${protocolFee.toFixed(6)} (${feeBps} bps)`,
    `- gas ${gas.toFixed(6)}`,
    `= distributable ${distributable.toFixed(6)}`,
    `${parsed.payees.length} payees @ ${parsed.payees.map((p) => p.share).join("/")}`,
  ].join(" ");
  return { ok: true, result };
}

// --- tool descriptor ---

export const splitNetTool = {
  slug: "x402-split-net",
  path: "/api/x402/x402-split-net",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Split Net",
  tags: ["agent-tools", "payments", "economics"],
  description:
    "x402-split-net Multi-payee x402 splits landed (Solana, EIP-3009 upto, USDC on 8+ EVM chains). Before you wire one: what does each payee actually net after facilitator fee and gas, and is the split worth running? Verdicts split_ok / thin_margin / fees_eat_split. $0.005 on Base. Params: price_usdc= (required), payees= (required, comma list like fee:10,alice:35), protocol_fee_bps=, gas_fee_usdc=.",
  params: {
    price_usdc: { description: "gross price of the paid call in USDC" },
    payees: { description: "comma list of shares, e.g. fee:10,alice:35,bob:55 (max 8, must sum ~100)" },
    protocol_fee_bps: { description: "facilitator fee in basis points of gross" },
    gas_fee_usdc: { description: "settler gas cost per call in USDC" },
  },
  required: ["price_usdc", "payees"],
  exampleQuery: {
    price_usdc: "1.00",
    payees: "fee:10,alice:35,bob:20,carol:35",
    protocol_fee_bps: "250",
    gas_fee_usdc: "0.004",
  },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, distributable_usdc: { type: "number" }, payee_lines: { type: "array" }, "ok": { "type": "boolean" }, "gross_usdc": { "type": "number" }, "fees_total_usdc": { "type": "number" }, "share_total_pct": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } }, required: ["verdict", "payee_lines"] },
  outputExample: {
      "ok": true,
      "verdict": "split_ok",
      "gross_usdc": 1,
      "fees_total_usdc": 0.029,
      "distributable_usdc": 0.971,
      "share_total_pct": 100,
      "payee_lines": [
        {
          "name": "fee",
          "share_pct": 10,
          "net_usdc": 0.0971
        },
        {
          "name": "alice",
          "share_pct": 35,
          "net_usdc": 0.33985
        },
        {
          "name": "bob",
          "share_pct": 20,
          "net_usdc": 0.1942
        },
        {
          "name": "carol",
          "share_pct": 35,
          "net_usdc": 0.33985
        }
      ],
      "money_note": "split net: fees stay small enough that every payee keeps a meaningful share; the split is worth running",
      "headline": "gross 1.00 USDC - protocol fee 0.025000 (250 bps) - gas 0.004000 = distributable 0.971000 4 payees @ 10/35/20/35",
      "action": "wire the split as-is; re-run when you add a payee or the facilitator fee changes"
    },
  validate(q) {
    if (q?.price_usdc === undefined || q.price_usdc === "") return { ok: false, error: "price_usdc_required" };
    const price = Number(q.price_usdc);
    if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "price_usdc_invalid (positive number)" };
    const parsed = parsePayees(q.payees);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    const feeBps = q.protocol_fee_bps !== undefined && q.protocol_fee_bps !== "" ? Number(q.protocol_fee_bps) : null;
    if (feeBps !== null && (!Number.isFinite(feeBps) || feeBps < 0)) return { ok: false, error: "protocol_fee_bps_invalid (non-negative number)" };
    const gas = q.gas_fee_usdc !== undefined && q.gas_fee_usdc !== "" ? Number(q.gas_fee_usdc) : null;
    if (gas !== null && (!Number.isFinite(gas) || gas < 0)) return { ok: false, error: "gas_fee_usdc_invalid (non-negative number)" };
    return { ok: true, value: { price_usdc: price, protocol_fee_bps: feeBps ?? 0, gas_fee_usdc: gas ?? 0, payees: String(q.payees).trim() } };
  },
  async run(v) {
    if (!v || typeof v !== "object" || typeof v.price_usdc !== "number") {
      const c = this.validate(v && typeof v === "object" ? v : {});
      if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
      v = c.value;
    }
    return buildSplit(v);
  },
};

export default splitNetTool;

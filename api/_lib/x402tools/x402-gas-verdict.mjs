// x402-gas-verdict: premium verdict on "should my agent execute this Base/Ethereum tx now?"
// Reads live gas from public RPCs + live ETH-USD spot, sizes the tx, and returns a
// go/wait verdict with the cost math spelled out. The free gas-fees tool returns quotes;
// this one answers the payer question: execute now or wait. Free preview at
// /api/x402/x402-gas-verdict-preview returns the same shape with verdict redacted.
// Charged only when the chain resolves.

const RPCS = {
  base: ["https://mainnet.base.org", "https://base-rpc.publicnode.com"],
  ethereum: ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org"],
};
const UA = { "User-Agent": "sipiteno-x402/2.2", Accept: "application/json" };

const CHAINS = { base: "base", ethereum: "ethereum" };
const TX_KINDS = {
  native_transfer: { units: 21000, label: "native transfer (21k gas)" },
  erc20_transfer: { units: 65000, label: "ERC-20 transfer (65k gas)" },
  usdc_swap: { units: 250000, label: "USDC swap (250k gas, router-level)" },
};
// Rough baseline gwei observed on each chain; >5x baseline reads as elevated congestion.
const BASELINE_GWEI = { base: 0.01, ethereum: 10 };

async function ethSpot(fetchImpl) {
  try {
    const res = await fetchImpl("https://api.coinbase.com/v2/prices/ETH-USD/spot", { headers: UA, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`http_${res.status}`);
    const d = await res.json();
    const p = Number(d?.data?.amount);
    if (!Number.isFinite(p) || p <= 0) throw new Error("bad_spot");
    return p;
  } catch {
    return null; // caller applies a fixed honest fallback and says so
  }
}

async function chainGas(chain, fetchImpl) {
  let lastErr = "no_rpc";
  for (const rpc of RPCS[chain]) {
    try {
      const res = await fetchImpl(rpc, { method: "POST", headers: { ...UA, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_gasPrice", params: [] }), signal: AbortSignal.timeout(12000) });
      if (!res.ok) { lastErr = `http_${res.status}`; continue; }
      const d = await res.json();
      const wei = d?.result;
      if (!wei) { lastErr = d?.error?.message?.slice(0, 60) || "bad_result"; continue; }
      return Number(wei) / 1e9;
    } catch (e) { lastErr = String(e?.message || e).slice(0, 60); }
  }
  throw new Error(`${chain}_${lastErr}`);
}

export function gasVerdict({ chain, tx_kind, usd_amount }, live) {
  const kind = TX_KINDS[tx_kind];
  const spot = live.eth_usd ?? (chain === "ethereum" ? 3200 : 0.42);
  const gwei = live.gas_gwei;
  const r2 = (x) => Math.round(x * 100) / 100;
  const r4 = (x) => Math.round(x * 10000) / 10000;

  // cost_eth = gas price (gwei) x gas units / 1e9  (1 gwei = 1e9 wei, 1 ETH = 1e18 wei)
  const costEth = (gwei * kind.units) / 1e9;
  const costUsd2 = costEth * spot;
  const costShare = usd_amount > 0 ? (costUsd2 / usd_amount) * 100 : 0;
  const elevated = gwei > BASELINE_GWEI[chain] * 5;

  let verdict, reason, action;
  if (costShare > 5) {
    verdict = "wait";
    reason = `gas is ${r4(costUsd2)} USD (${r2(costShare)}% of a ${usd_amount} USD tx)${elevated ? " and congestion is elevated" : ""} - executing now burns more than the rail should cost`;
    action = elevated
      ? "wait for the congestion spike to clear and re-check before signing; if the payment is time-critical, cap it: only proceed if a fresh check shows the gas cost under 5% of tx value"
      : "wait and re-check before signing; only proceed if a fresh check shows the gas cost under 5% of tx value, or move the payment to a rail with flat sub-cent settlement";
  } else if (costShare > 1 || elevated) {
    verdict = "wait_watch";
    reason = `gas is ${r4(costUsd2)} USD (${r2(costShare)}% of the tx)${elevated ? " with elevated congestion" : " - tolerable but near the top of the normal band"}`;
    action = "acceptable to execute if the payment is time-critical; otherwise re-check in a few minutes - the trend, not the level, decides here";
  } else if (costUsd2 <= 0.05) {
    verdict = "go_now";
    reason = `gas is ${r4(costUsd2)} USD (${r2(costShare)}% of the tx) - settlement cost is noise at this level`;
    action = "execute now; re-checking would cost more in latency than it saves";
  } else {
    verdict = "go";
    reason = `gas is ${r4(costUsd2)} USD (${r2(costShare)}% of the tx) - inside the normal band for this rail`;
    action = "execute; the cost is proportionate to the payment";
  }

  const spotNote = live.eth_usd
    ? `cost uses live ETH-USD spot $${spot} (Coinbase) fetched at this call`
    : `cost uses a fixed fallback spot ($${spot}); live spot was unavailable`;

  return {
    chain,
    tx_kind,
    tx_kind_label: kind.label,
    usd_amount: r2(usd_amount),
    gas_price_gwei: r4(gwei),
    gas_units: kind.units,
    congestion: elevated ? "elevated" : "normal",
    est_tx_cost_eth: r4(costEth),
    est_tx_cost_usd: r4(costUsd2),
    cost_share_pct: r2(costShare),
    eth_usd_spot: live.eth_usd,
    verdict,
    reason,
    action,
    checked_at: new Date().toISOString(),
    headline: `${chain} gas verdict: ${verdict} - ${r4(costUsd2)} USD gas on a ${usd_amount} USD ${tx_kind}`,
    source: "Public JSON-RPC gas + Coinbase ETH-USD spot",
    formula_note: `verdicts: go_now (gas <= $0.05 and cost_share <= 1%), go (cost_share <= 1% and not elevated), wait_watch (cost_share 1-5% or congestion elevated), wait (cost_share > 5%). congestion = elevated when gas gwei is > 5x the chain baseline (${BASELINE_GWEI[chain]} gwei on ${chain}). ${spotNote}. Charged only when the chain resolves.`,
  };
}

export const gasVerdictTool = {
  slug: "x402-gas-verdict",
  path: "/api/x402/x402-gas-verdict",
  priceAtomic: 50000,
  priceLabel: "0.05",
  serviceName: "Sipiteno Gas Verdict",
  tags: ["gas", "gas-verdict", "base", "ethereum", "payments", "agents", "verdict", "go-or-wait"],
  description:
    "Premium verdict for agent payments: live gas on Base or Ethereum plus live ETH spot, sized to your exact tx kind and value, answered as go_now / go / wait_watch / wait with the cost math and the action. The free gas-fees tool gives quotes; this one tells the agent whether to sign now. $0.05 USDC on Base. Free preview at /api/x402/x402-gas-verdict-preview. Charged only when the chain resolves.",
  params: {
    chain: { type: "string", enum: ["base", "ethereum"], description: "Chain the tx runs on" },
    tx_kind: { type: "string", enum: ["native_transfer", "erc20_transfer", "usdc_swap"], description: "Kind of transaction" },
    usd_amount: { type: "number", description: "Value of the tx in USD, e.g. 250" },
  },
  required: ["chain", "tx_kind", "usd_amount"],
  exampleQuery: { chain: "base", tx_kind: "usdc_swap", usd_amount: "250" },
  outputSchema: {
    type: "object",
    properties: {
      chain: { type: "string" }, tx_kind: { type: "string" }, tx_kind_label: { type: "string" },
      usd_amount: { type: "number" }, gas_price_gwei: { type: "number" }, gas_units: { type: "number" },
      congestion: { type: "string" }, est_tx_cost_eth: { type: "number" }, est_tx_cost_usd: { type: "number" },
      cost_share_pct: { type: "number" }, eth_usd_spot: { type: ["number", "null"] },
      verdict: { type: "string" }, reason: { type: "string" }, action: { type: "string" },
      checked_at: { type: "string" }, headline: { type: "string" }, source: { type: "string" }, formula_note: { type: "string" },
    },
    required: ["chain", "tx_kind", "usd_amount", "gas_price_gwei", "est_tx_cost_usd", "cost_share_pct", "verdict", "reason", "action", "checked_at", "headline"],
  },
  outputExample: {
    chain: "base", tx_kind: "usdc_swap", tx_kind_label: "USDC swap (250k gas, router-level)",
    usd_amount: 250, gas_price_gwei: 0.008, gas_units: 250000, congestion: "normal",
    est_tx_cost_eth: 0.000002, est_tx_cost_usd: 0.0084, cost_share_pct: 0, eth_usd_spot: 4200,
    verdict: "go_now", reason: "gas is 0.0084 USD (0% of the tx) - settlement cost is noise at this level",
    action: "execute now; re-checking would cost more in latency than it saves",
    checked_at: "2026-12-19T10:30:00.000Z",
    headline: "base gas verdict: go_now - 0.0084 USD gas on a 250 USD usdc_swap",
    source: "Public JSON-RPC gas + Coinbase ETH-USD spot",
    formula_note: "verdicts: go_now (gas <= $0.05 and cost_share <= 1%), go (cost_share <= 1% and not elevated), wait_watch (cost_share 1-5% or congestion elevated), wait (cost_share > 5%).",
  },
  validate(v) {
    const errors = [];
    if (!CHAINS[String(v.chain || "").toLowerCase()]) errors.push("CHAIN_INVALID (base OR ethereum)");
    if (!TX_KINDS[String(v.tx_kind || "").toLowerCase()]) errors.push("TX_KIND_INVALID (native_transfer OR erc20_transfer OR usdc_swap)");
    const amt = Number(v.usd_amount);
    if (!Number.isFinite(amt) || amt <= 0) errors.push("USD_AMOUNT_INVALID (POSITIVE NUMBER)");
    if (errors.length) return { ok: false, error: errors.join("; ") };
    return {
      ok: true,
      value: {
        chain: String(v.chain).toLowerCase(),
        tx_kind: String(v.tx_kind).toLowerCase(),
        usd_amount: amt,
      },
    };
  },
  async run(_q, { fetch: fetchImpl } = {}) {
    const f = fetchImpl || fetch;
    const q = _q || {};
    const spotPromise = ethSpot(f);
    const gasPromise = chainGas(CHAINS[String(q.chain).toLowerCase()], f);
    const [spotRes, gasRes] = await Promise.allSettled([spotPromise, gasPromise]);
    if (gasRes.status !== "fulfilled") {
      return { ok: false, status: 502, error: "chain_unresolved", note: "no payment was taken" };
    }
    const live = { gas_gwei: gasRes.value, eth_usd: spotRes.status === "fulfilled" ? spotRes.value : null };
    return { ok: true, result: gasVerdict(q, live) };
  },
};

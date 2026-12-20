// x402-trade-verdict: premium execution decision for Base token trades.
// Combines three live checks into ONE answer an agent can act on: token safety
// (on-chain facts via token-safety), gas timing (via x402-gas-verdict), and
// whether the trade size fits the pool depth. Output: trade_now / trade_with_limits /
// avoid, with a concrete limits block. token-safety tells you WHAT the token is;
// this tells you whether to SIGN the trade right now. Charged only when both
// live checks resolve.
import { tokenSafetyTool } from "./token-safety.mjs";
import { gasVerdictTool } from "./x402-gas-verdict.mjs";

export function combineTradeVerdict({ usd_amount }, tokenIn, gas) {
  const r4 = (x) => Math.round(x * 10000) / 10000;
  const r2 = (x) => Math.round(x * 100) / 100;
  // token-safety exposes depth as liquidity.quote_side_usd; tests pass flat shape
  const token = { ...tokenIn, liquidity_quote_side_usd: tokenIn.liquidity ? tokenIn.liquidity.quote_side_usd : tokenIn.liquidity_quote_side_usd };
  const flags = {
    avoid: [...((token.flags && token.flags.avoid) || [])],
    review: [...((token.flags && token.flags.review) || [])],
    info: [...((token.flags && token.flags.info) || [])],
  };
  const limits = { max_size_usd: null, gas_timing: null, recheck_gas_before_sign: false, notes: [] };

  if (token.verdict === "avoid") {
    return {
      verdict: "avoid",
      reason: `token safety scan says avoid: ${flags.avoid.join("; ")}`,
      action: "do not trade this token; re-run only if the avoid flags above are resolved on-chain",
      limits,
      gas: { est_tx_cost_usd: gas ? gas.est_tx_cost_usd : null, verdict: gas ? gas.verdict : null },
      token: { verdict: token.verdict, liquidity_quote_side_usd: token.liquidity_quote_side_usd },
      headline: `avoid - token safety flags block this trade regardless of size or gas`,
      checked_at: new Date().toISOString(),
    };
  }

  // gas timing
  if (gas && (gas.verdict === "wait" || gas.verdict === "wait_watch")) {
    limits.recheck_gas_before_sign = true;
    limits.gas_timing = gas.verdict;
    flags.review.push(`gas_${gas.verdict}_gas_${r4(gas.est_tx_cost_usd)}_usd`);
  }

  // depth vs size
  const depth = token.liquidity_quote_side_usd;
  let depthVerdict = null;
  if (depth !== null && depth !== undefined) {
    const sizePctOfDepth = depth > 0 ? (usd_amount / depth) * 100 : 100;
    limits.max_size_usd = Math.max(0, Math.round(depth * 0.01 * 100) / 100);
    if (sizePctOfDepth > 2) {
      depthVerdict = "too_deep_for_pool";
      flags.review.push(`trade_size_${r2(sizePctOfDepth)}_pct_of_quote_side_liquidity_over_2_pct`);
      limits.notes.push("sizing over 2% of quote-side depth moves the price against you; cap at ~1% of depth");
    } else if (sizePctOfDepth > 1) {
      depthVerdict = "sized_ok_watch_slippage";
      limits.notes.push("size between 1-2% of depth: set slippage tolerance deliberately, do not accept defaults");
    } else {
      depthVerdict = "sized_ok";
    }
  } else {
    depthVerdict = "depth_unknown";
    flags.review.push("no_uniswap_v3_or_aerodrome_v2_depth_found_for_sizing");
  }

  const blocking = flags.review.filter((f) => f.startsWith("gas_") || f.includes("trade_size") || f.includes("depth"));
  const verdict = token.verdict === "review" || blocking.length ? "trade_with_limits" : "trade_now";

  let reason, action;
  if (verdict === "trade_now") {
    reason = `token safety clean (${token.verdict}), gas ${r4(gas ? gas.est_tx_cost_usd : 0)} USD is noise, and the ${usd_amount} USD size fits pool depth`;
    action = "sign now; no artificial delay needed";
  } else {
    const bits = [];
    if (limits.gas_timing) bits.push(`gas says ${limits.gas_timing} (${r4(gas.est_tx_cost_usd)} USD for the swap)`);
    if (depthVerdict === "too_deep_for_pool") bits.push("size is over 2% of quote-side liquidity");
    if (depthVerdict === "depth_unknown") bits.push("no known pool depth to size against");
    if (token.verdict === "review") bits.push(`token scan flags: ${flags.review.filter((f) => !f.startsWith("gas_") && !f.includes("trade_size")).slice(0, 2).join("; ")}`);
    reason = bits.join("; ");
    action = limits.max_size_usd !== null && depthVerdict === "too_deep_for_pool"
      ? `either cut the trade to ~${r2(limits.max_size_usd)} USD (1% of depth) or split it; re-check gas before signing${limits.gas_timing === "wait" ? " and prefer waiting out the gas spike" : ""}`
      : "proceed only with the limits above; re-check gas before signing if flagged";
  }

  return {
    verdict,
    reason,
    action,
    limits: { ...limits, notes: limits.notes.length ? limits.notes : undefined },
    gas: { est_tx_cost_usd: gas ? gas.est_tx_cost_usd : null, verdict: gas ? gas.verdict : null },
    token: { verdict: token.verdict, liquidity_quote_side_usd: token.liquidity_quote_side_usd },
    headline: `${verdict} - ${usd_amount} USD trade${depth !== null && depth !== undefined ? ` against ${depth} USD quote-side depth` : ""}${gas ? `, gas ${r4(gas.est_tx_cost_usd)} USD` : ""}`,
    checked_at: new Date().toISOString(),
  };
}

export const tradeVerdictTool = {
  slug: "x402-trade-verdict",
  path: "/api/x402/x402-trade-verdict",
  priceAtomic: 50000,
  priceLabel: "0.05",
  serviceName: "Sipiteno Trade Verdict",
  tags: ["trade", "trade-verdict", "token-safety", "base", "defi", "agents", "verdict", "risk"],
  description:
    "Premium execution verdict for Base token trades: live on-chain token safety, gas timing for the swap, and whether your trade size fits the pool depth, answered as trade_now / trade_with_limits / avoid with a concrete limits block (max size, gas re-check). $0.05 USDC on Base. Free preview at /api/x402/x402-trade-verdict-preview. Charged only when both live checks resolve.",
  params: {
    address: { type: "string", description: "Base ERC-20 token contract address, 0x..." },
    usd_amount: { type: "number", description: "Trade size in USD, e.g. 500" },
  },
  required: ["address", "usd_amount"],
  exampleQuery: { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", usd_amount: "500" },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string" }, reason: { type: "string" }, action: { type: "string" },
      limits: { type: "object" }, gas: { type: "object" }, token: { type: "object" },
      headline: { type: "string" }, checked_at: { type: "string" },
      usd_amount: { type: "number" }, source: { type: "string" },
      formula_note: { type: "string" }, chain: { type: "string" }, address: { type: "string" },
    },
    required: ["verdict", "reason", "action", "limits", "headline", "checked_at"],
  },
  outputExample: {
    verdict: "trade_now",
    reason: "token safety clean (ok), gas 0.0023 USD is noise, and the 500 USD size fits pool depth",
    action: "sign now; no artificial delay needed",
    limits: { max_size_usd: 48200, gas_timing: null, recheck_gas_before_sign: false },
    gas: { est_tx_cost_usd: 0.0023, verdict: "go_now" },
    token: { verdict: "ok", liquidity_quote_side_usd: 4820233 },
    headline: "trade_now - 500 USD trade against 4820233 USD quote-side depth, gas 0.0023 USD",
    checked_at: "2026-12-19T11:00:00.000Z",
  },
  validate(v) {
    const errors = [];
    if (!/^0x[0-9a-fA-F]{40}$/.test(String(v.address || ""))) errors.push("ADDRESS_INVALID (0x + 40 hex, Base token contract)");
    const amt = Number(v.usd_amount);
    if (!Number.isFinite(amt) || amt <= 0) errors.push("USD_AMOUNT_INVALID (POSITIVE NUMBER)");
    if (errors.length) return { ok: false, error: errors.join("; ") };
    return { ok: true, value: { address: String(v.address), usd_amount: amt } };
  },
  async run(q, { fetch: fetchImpl, env } = {}) {
    const opts = { fetch: fetchImpl, env };
    // Sequential on purpose: token-safety fires two heavy RPC batches; running gas
    // concurrently doubles pressure on public RPCs and can silently drop the second
    // batch (depth -> null). Token first, gas after; one retry when depth is missing.
    const depthOf = (r) => (r.ok && r.result && r.result.liquidity && r.result.liquidity.quote_side_usd) ?? null;
    const depthMissing = (r) => r.ok && r.result && depthOf(r) === null;
    let tokenRes = await tokenSafetyTool.run({ address: q.address }, opts);
    if (depthMissing(tokenRes)) {
      await new Promise((r) => setTimeout(r, 400));
      const retry = await tokenSafetyTool.run({ address: q.address }, opts);
      if (retry.ok && !depthMissing(retry)) tokenRes = retry;
    }
    const gasRes = await gasVerdictTool.run({ chain: "base", tx_kind: "usdc_swap", usd_amount: q.usd_amount }, opts);
    if (!tokenRes.ok) {
      return { ok: false, status: 502, error: "token_scan_unresolved", note: "no payment was taken", details: String(tokenRes.error || "").slice(0, 120) };
    }
    const gas = gasRes.ok ? gasRes.result : null;
    const combined = combineTradeVerdict({ usd_amount: q.usd_amount }, tokenRes.result, gas);
    return { ok: true, result: { ...combined, address: q.address, chain: "base", usd_amount: q.usd_amount, source: "token-safety on-chain scan + x402-gas-verdict + pool depth", formula_note: "avoid wins over everything (token safety flags). Otherwise trade_with_limits when gas says wait/wait_watch, size is over 2% of quote-side depth, depth is unknown, or the token scan itself says review. trade_now only when all three are clean. max_size_usd = 1% of quote-side liquidity. Charged only when both live checks resolve." } };
  },
};

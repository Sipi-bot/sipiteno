// Bridge Quote: per-call cross-chain route quote via the LI.FI aggregator (keyless).
// An agent gets the best route to move a token from one chain to another: expected receive
// amount (min guaranteed), fees, and execution time. Charged only when LI.FI returns a route.

const BASE = "https://li.quest/v1/quote";
const CHAINS = {
  base: 8453, ethereum: 1, eth: 1, arbitrum: 42161, optimism: 10, polygon: 137,
  avalanche: 43114, bsc: 56, solana: 1151111081099710, linea: 59144, scroll: 534352,
  zksync: 324, unichain: 130, worldchain: 480, gnosis: 100, sei: 1329, hyperliquid: 999,
};

export const bridgeQuoteTool = {
  slug: "bridge-quote",
  path: "/api/x402/bridge-quote",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Bridge Quote",
  tags: ["bridge", "cross-chain", "quote", "lifi", "crypto", "agents"],
  description:
    "Per-call cross-chain bridge quote from the LI.FI aggregator (keyless): the best route to move a token between chains with the expected receive amount, the minimum guaranteed amount, fee breakdown, and execution time. Use it before moving capital across chains. Charged only when a route is found. $0.005 USDC on Base. Free preview at /api/x402/bridge-quote-preview.",
  params: {
    from_chain: { description: "Source chain: base (default), ethereum, arbitrum, optimism, polygon, avalanche, bsc, solana, ..." },
    to_chain: { description: "Destination chain" },
    from_token: { description: "Token symbol, e.g. USDC, ETH" },
    to_token: { description: "Destination token symbol" },
    from_amount: { description: "Human amount to send, e.g. 5" },
    from_address: { description: "0x sending address" },
  },
  required: ["to_chain", "from_token", "to_token", "from_amount", "from_address"],
  exampleQuery: { to_chain: "ethereum", from_token: "USDC", to_token: "USDC", from_amount: "5", from_address: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85" },
  outputSchema: {
    type: "object",
    properties: { to_amount: { type: "number" }, "from": { "type": "string" }, "to": { "type": "string" }, "route": { "type": "string" }, "to_amount_min": { "type": "number" }, "execution_seconds": { "type": "number" }, "fees_usd": { "type": "array" }, "gas_needed": { "type": ["string", "null"] }, "transaction_ready": { "type": "boolean" }, "recommended_slippage": { "type": "number" }, "source": { "type": "string" }, "note": { "type": "string" } },
    required: ["to_amount"],
  },
  outputExample: {
      "from": "USDC on chain 8453",
      "to": "USDC on chain 1",
      "route": "AcrossV4",
      "to_amount": 4.965795,
      "to_amount_min": 4.965795,
      "execution_seconds": 7,
      "fees_usd": [
        {
          "name": "LIFI Fixed Fee",
          "amount_usd": 0.0125
        },
        {
          "name": "Relayer fee",
          "amount_usd": 0.0005
        },
        {
          "name": "Relayer gas fee",
          "amount_usd": 0.0211
        }
      ],
      "gas_needed": null,
      "transaction_ready": true,
      "recommended_slippage": 0.005,
      "source": "LI.FI aggregator (keyless)",
      "note": "to_amount_min is the guaranteed minimum after slippage. transaction_ready means the quote includes a ready-to-sign transaction. Charged only when a route was found."
    },
  validate(q) {
    const fc = String(q?.from_chain ?? "base").trim().toLowerCase();
    const tc = String(q?.to_chain ?? "").trim().toLowerCase();
    if (!CHAINS[tc]) return { ok: false, error: "unknown_to_chain", hint: "base, ethereum, arbitrum, optimism, polygon, avalanche, bsc, solana, linea, scroll, zksync, unichain, worldchain, gnosis, sei, hyperliquid" };
    if (!CHAINS[fc]) return { ok: false, error: "unknown_from_chain", hint: "base, ethereum, arbitrum, optimism, polygon, avalanche, bsc, solana, linea, scroll, zksync, unichain, worldchain, gnosis, sei, hyperliquid" };
    const ft = String(q?.from_token ?? "").trim();
    const tt = String(q?.to_token ?? "").trim();
    if (!ft || !tt) return { ok: false, error: "missing_token", hint: "token symbols, e.g. USDC, ETH" };
    const amt = Number(String(q?.from_amount ?? "").trim());
    if (!isFinite(amt) || amt <= 0 || amt > 1e12) return { ok: false, error: "invalid_amount", hint: "positive decimal, e.g. 5" };
    const addr = String(q?.from_address ?? "").trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) return { ok: false, error: "invalid_address", hint: "0x sending address" };
    return {
      ok: true,
      value: {
        fromChain: CHAINS[fc], toChain: CHAINS[tc],
        fromToken: ft, toToken: tt,
        fromAmount: BigInt(Math.round(amt * 1e6)).toString(),
        humanAmount: amt, fromAddress: addr,
      },
    };
  },
  async run(v, { fetch: fetchImpl = fetch }) {
    const params = new URLSearchParams({
      fromChain: String(v.fromChain), toChain: String(v.toChain),
      fromToken: v.fromToken, toToken: v.toToken,
      fromAmount: v.fromAmount, fromAddress: v.fromAddress,
      integrator: "sipiteno-x402",
    });
    let d;
    try {
      const r = await fetchImpl(BASE + "?" + params.toString(), { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" } });
      if (r.status === 429) return { ok: false, status: 502, error: "aggregator_rate_limited", note: "no payment was taken" };
      if (!r.ok) {
        const body = await r.json().catch(() => ({}));
        return { ok: false, status: r.status === 400 ? 404 : 502, error: r.status === 400 ? (body.message || "no_route_found") : "aggregator_unavailable", note: "no payment was taken", hint: r.status === 400 ? "check token symbol spelling on both chains and the amount" : undefined };
      }
      d = await r.json();
    } catch (e) {
      return { ok: false, status: 502, error: "aggregator_unreachable", note: "no payment was taken", detail: String(e).slice(0, 60) };
    }
    const est = d.estimate || {};
    const action = d.action || {};
    const fees = (est.feeCosts || []).map((f) => ({ name: f.name || "fee", amount_usd: Math.round(Number(f.amountUSD || 0) * 10000) / 10000 }));
    return {
      ok: true,
      result: {
        from: `${action.fromToken?.symbol || v.fromToken} on chain ${action.fromChainId || v.fromChain}`,
        to: `${action.toToken?.symbol || v.toToken} on chain ${action.toChainId || v.toChain}`,
        route: d.toolDetails?.name || d.tool || null,
        to_amount: Number(est.toAmount || 0) / 10 ** (action.toToken?.decimals || 6),
        to_amount_min: Number(est.toAmountMin || 0) / 10 ** (action.toToken?.decimals || 6),
        execution_seconds: est.executionDuration ?? null,
        fees_usd: fees,
        gas_needed: d.estimate?.fromAmount ? null : null,
        transaction_ready: !!d.transactionRequest,
        recommended_slippage: d.recommendedSlippage ?? null,
        source: "LI.FI aggregator (keyless)",
        note: "to_amount_min is the guaranteed minimum after slippage. transaction_ready means the quote includes a ready-to-sign transaction. Charged only when a route was found.",
      },
    };
  },
};

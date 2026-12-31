// USDC Deliverability Check: before an agent sends USDC to an address, answer
// can it arrive - land / hold / stop. Sources: live isBlacklisted() calls to
// the native USDC (FiatToken) contract on Ethereum, Base, Arbitrum and Polygon
// (Circle can freeze an address on one chain and leave it open on another, so
// every major chain is checked), plus the OFAC SDN digital-currency address
// set. Inspired by the "Safe Landing" pattern (Blockhain IQ build contest,
// Dec 2026); implemented on our own sources. Charged on every well-formed check.
// v1 covers EVM chains; Solana freeze state is not queryable per-address
// on-chain and is answered as "unknown" for that chain.

import { OFAC_EVM, OFAC_EVM_SNAPSHOT_DATE } from "./ofac-evm.mjs";

const CHAINS = [
  { chain: "ethereum", caip: "eip155:1", name: "Ethereum", usdc: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", rpc: "https://ethereum-rpc.publicnode.com" },
  { chain: "base", caip: "eip155:8453", name: "Base", usdc: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", rpc: "https://base-rpc.publicnode.com" },
  { chain: "arbitrum", caip: "eip155:42161", name: "Arbitrum", usdc: "0xaf88d065e77c8cc2239327c5edb3a432268e5831", rpc: "https://arbitrum-one-rpc.publicnode.com" },
  { chain: "polygon", caip: "eip155:137", name: "Polygon", usdc: "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359", rpc: "https://polygon-bor-rpc.publicnode.com" },
];

// keccak256("isBlacklisted(address)") first 4 bytes
const SELECTOR = "0xfe575a87";
const EVM_RE = /^0x[0-9a-fA-F]{40}$/;
const SOL_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

async function isBlacklisted(chain, address, fetchImpl) {
  const data = SELECTOR + "000000000000000000000000" + address.toLowerCase().replace(/^0x/, "");
  const r = await fetchImpl(chain.rpc, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: chain.usdc, data }, "latest"] }),
    signal: AbortSignal.timeout(6000),
  });
  if (!r.ok) throw new Error("rpc " + r.status);
  const j = await r.json();
  const out = j && j.result;
  if (typeof out !== "string" || out.length < 66) throw new Error("bad_result");
  // last byte of the 32-word return: 01 = blacklisted
  return out.slice(-2) !== "00";
}

export const usdcDeliverabilityTool = {
  slug: "usdc-deliverability-check",
  path: "/api/x402/usdc-deliverability-check",
  priceAtomic: 20000,
  priceLabel: "0.02",
  serviceName: "Sipiteno USDC Deliverability Check",
  tags: ["usdc", "stablecoin", "sanctions", "circle", "freeze", "payments", "agents"],
  description:
    "Before an agent sends USDC, check whether the payment can actually arrive. Circle freezes addresses one chain at a time, so the same address can be frozen on Ethereum and still open on Base. This check calls isBlacklisted() live on the native USDC contracts of Ethereum, Base, Arbitrum and Polygon, and screens the address against the OFAC SDN digital-currency list. Returns land, hold or stop with per-chain detail. $0.02 USDC on Base. Free preview at /api/x402/usdc-deliverability-check-preview.",
  params: {
    address: { description: "Destination address: EVM 0x... (checked live) or Solana base58 (EVM chains checked only)" },
  },
  required: ["address"],
  exampleQuery: { address: "0x0330070fd38ec3bb94f58fa55d40368271e9e54a" },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["land", "hold", "stop"] },
      ofac_match: { type: "boolean" },
      chains: { type: "array" },
      sources: { type: "array" },
      note: { type: "string" },
    },
    required: ["verdict"],
  },
  outputExample: {
    verdict: "stop",
    ofac_match: true,
    chains: [
      { chain: "Ethereum", usdc_blacklisted: true },
      { chain: "Base", usdc_blacklisted: false },
      { chain: "Arbitrum", usdc_blacklisted: true },
      { chain: "Polygon", usdc_blacklisted: true },
    ],
    sources: ["live isBlacklisted() on native USDC contracts (4 chains)", "OFAC SDN digital-currency addresses, snapshot " + OFAC_EVM_SNAPSHOT_DATE],
    note: "stop = blocked now; hold = some chains could not be checked; land = nothing blocks arrival today. Freeze state changes; re-check before each large transfer.",
  },
  validate(q) {
    const a = String(q?.address ?? "").trim();
    if (EVM_RE.test(a)) return { ok: true, value: { address: a, kind: "evm" } };
    if (SOL_RE.test(a)) return { ok: true, value: { address: a, kind: "solana" } };
    return { ok: false, error: "invalid_address", hint: "EVM 0x address (40 hex) or Solana base58 address" };
  },
  async run(v, { fetch: fetchImpl = fetch }) {
    const isEvm = v.kind === "evm";
    const ofac = isEvm && OFAC_EVM.has(v.address.toLowerCase());
    const chains = [];
    let fails = 0;
    if (isEvm) {
      const checks = await Promise.allSettled(CHAINS.map((c) => isBlacklisted(c, v.address, fetchImpl)));
      CHAINS.forEach((c, i) => {
        const s = checks[i];
        if (s.status === "fulfilled") chains.push({ chain: c.name, caip: c.caip, usdc_blacklisted: s.value });
        else { chains.push({ chain: c.name, caip: c.caip, error: "check_failed" }); fails += 1; }
      });
    }
    const anyBlacklisted = chains.some((c) => c.usdc_blacklisted === true);
    const verdict = isEvm ? (anyBlacklisted || ofac ? "stop" : fails > 0 ? "hold" : "land") : "hold";
    const result = {
      verdict,
      address_kind: v.kind,
      ofac_match: Boolean(ofac),
      chains,
      sources: isEvm
        ? ["live isBlacklisted() on native USDC contracts (Ethereum, Base, Arbitrum, Polygon)", "OFAC SDN digital-currency addresses, snapshot " + OFAC_EVM_SNAPSHOT_DATE]
        : ["OFAC EVM not applicable to Solana addresses", "Solana per-address freeze state is not on-chain queryable in v1"],
      note: isEvm
        ? "stop = blocked now; hold = some chains could not be checked, decide with care; land = nothing blocks arrival today. Freeze state changes without notice; re-check before each large transfer."
        : "EVM verdict unavailable for Solana addresses. Use an EVM address for a live multi-chain freeze check.",
      fetched_at: new Date().toISOString(),
    };
    return { ok: true, result };
  },
};

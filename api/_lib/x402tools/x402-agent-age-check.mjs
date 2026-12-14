// x402-agent-age-check: registration age of any ERC-8004 agent, read on-chain.
// Finds the mint event (Transfer from 0x0) for the agentId on the IdentityRegistry,
// resolves its block timestamp, and returns the age in days with a trust verdict.
// Verdicts: new_agent / young_agent / established_agent / scan_unavailable.
// A buyer-side trust signal: brand-new agents are the riskiest counterparties.

const REGISTRIES = {
  base: {
    identity: "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432",
    rpcs: ["https://base.publicnode.com", "https://mainnet.base.org", "https://base.llamarpc.com"],
    label: "Base",
  },
  ethereum: {
    identity: "0x8004A818B296C994B39d40e219d425a049a72d0e",
    rpcs: ["https://ethereum-rpc.publicnode.com", "https://eth.llamarpc.com"],
    label: "Ethereum",
  },
};

const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ZERO_PAD = "0x" + "0".repeat(64);

// --- pure helpers (unit-tested) ---

export function padUint256(n) {
  return "0x" + BigInt(n).toString(16).padStart(64, "0");
}

export function hexToInt(hex) {
  if (typeof hex !== "string" || !/^0x[0-9a-fA-F]+$/.test(hex)) return null;
  return parseInt(hex, 16);
}

export function buildGetLogs(identity, id) {
  return {
    address: identity,
    topics: [TRANSFER_TOPIC, ZERO_PAD, null, padUint256(id)],
    fromBlock: "0x0",
    toBlock: "latest",
  };
}

export function tierOf(days) {
  if (!Number.isFinite(days) || days < 0) return "scan_unavailable";
  if (days < 30) return "new_agent";
  if (days < 180) return "young_agent";
  return "established_agent";
}

export function ageFromTimestamp(seconds, nowMs = Date.now()) {
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return Math.max(0, Math.floor((nowMs / 1000 - seconds) / 86400));
}

// --- chain read ---

async function rpcCall(rpcs, method, params) {
  for (const rpc of rpcs) {
    try {
      const res = await fetch(rpc, {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": "sipiteno-x402-agent-age-check/1.0" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) continue;
      const j = await res.json();
      if (j && j.result !== undefined && j.result !== null) return j.result;
    } catch { /* try next provider */ }
  }
  return null;
}

// --- verdict copy ---

function copyFor(verdict, days, chain) {
  return {
    new_agent: {
      money_note: `age check ${chain}: agent registered ${days} days ago; brand-new agents carry the highest counterparty risk`,
      headline: "new_agent: registered under 30 days ago — probe with the smallest possible paid call first",
      action: "cap exposure at one preview-priced call, or demand an escrow-style split settlement before scaling up",
    },
    young_agent: {
      money_note: `age check ${chain}: agent registered ${days} days ago; past the newborn window but no long track record yet`,
      headline: "young_agent: registered 30-180 days ago — reasonable risk for metered buying",
      action: "metered buying is fine; re-check age plus the trust ladder before any recurring commitment",
    },
    established_agent: {
      money_note: `age check ${chain}: agent registered ${days} days ago; a long-lived registration signals skin in the game`,
      headline: "established_agent: registered over 180 days ago — survived the churn window",
      action: "age risk cleared; still run the trust-ladder check before large recurring budgets",
    },
    scan_unavailable: {
      money_note: `age check ${chain}: public RPC providers refused the full-range mint scan right now`,
      headline: "scan_unavailable: could not read the registry this second",
      action: "retry in a minute; public node rate limits reset fast",
    },
  }[verdict];
}

export const agentAgeCheckTool = {
  slug: "x402-agent-age-check",
  path: "/api/x402/x402-agent-age-check",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Age Check",
  tags: ["agent-tools", "trust", "erc-8004"],
  description:
    "x402-agent-age-check How old is this ERC-8004 agent, really? Reads the mint event straight from the IdentityRegistry on-chain: first registration block, block timestamp, age in days. Verdicts: new_agent / young_agent / established_agent / scan_unavailable. The cheapest buyer-side trust signal there is: brand-new agents are the ones that vanish after your first payment. $0.002 on Base. Preview at the -preview URL.",
  params: {
    agent_id: { type: "string", description: "ERC-8004 agent id (uint256), e.g. 1235480" },
    chain: { type: "string", enum: ["base", "ethereum"], description: "default base" },
  },
  required: ["agent_id"],
  exampleQuery: { agent_id: "1235480", chain: "base" },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, age_days: { type: "number" }, "agent_id": { "type": "string" }, "chain": { "type": "string" }, "registry": { "type": "string" }, "first_mint_block": { "type": "number" }, "registered_at": { "type": "string" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } }, required: ["verdict", "age_days"] },
  outputExample: {
      "verdict": "new_agent",
      "age_days": 2,
      "agent_id": "1235480",
      "chain": "base",
      "registry": "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432",
      "first_mint_block": 69437409,
      "registered_at": "2026-12-12T12:17:37.000Z",
      "money_note": "age check base: agent registered 2 days ago; brand-new agents carry the highest counterparty risk",
      "headline": "new_agent: registered under 30 days ago — probe with the smallest possible paid call first",
      "action": "cap exposure at one preview-priced call, or demand an escrow-style split settlement before scaling up"
    },
  validate(v) {
    const id = Number(String(v.agent_id || "").trim());
    if (!Number.isInteger(id) || id < 1 || id > 1e12) {
      return { ok: false, error: "agent_id must be a positive integer agent id (1..1e12)" };
    }
    const chain = String(v.chain || "base").toLowerCase();
    if (!REGISTRIES[chain]) return { ok: false, error: "chain must be base or ethereum" };
    return { ok: true, value: { id, chain } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    if (!v || typeof v !== "object" || v.id === undefined) {
      const c = this.validate(v && typeof v === "object" ? v : {});
      if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
      v = c.value;
    }
    const { id, chain } = v;
    const cfg = REGISTRIES[chain];
    // Chunked reverse scan of the recent window (public RPCs cap getLogs ranges).
    const SCAN_WINDOW = 2_500_000; // ~58 days on Base (2s blocks)
    const CHUNK = 49_999;
    const latest = await rpcCall.call(null, cfg.rpcs, "eth_blockNumber", []);
    const height = hexToInt(latest);
    const topics = buildGetLogs(cfg.identity, id).topics;
    let logs = null;
    if (height) {
      const starts = [];
      for (let s = height - CHUNK; s > height - SCAN_WINDOW; s -= CHUNK) starts.push(s);
      for (let i = 0; i < starts.length && !logs; i += 12) {
        const batch = starts.slice(i, i + 12);
        const results = await Promise.all(batch.map((s) =>
          rpcCall.call(null, cfg.rpcs, "eth_getLogs", [
            { address: cfg.identity, topics, fromBlock: padUint256(s), toBlock: padUint256(s + CHUNK) },
          ]).then((r) => (Array.isArray(r) && r.length ? r[0] : null)).catch(() => null)
        ));
        const hit = results.find(Boolean);
        if (hit) logs = [hit];
      }
    }
    if (!Array.isArray(logs) || logs.length === 0) {
      const out = {
        verdict: "scan_unavailable",
        age_days: -1,
        agent_id: String(id),
        chain,
        registry: cfg.identity,
      };
      return { ok: true, result: { ...out, ...copyFor("scan_unavailable", -1, chain) } };
    }
    const mint = logs[0];
    const blockHex = mint.blockNumber;
    const block = await rpcCall.call(null, cfg.rpcs, "eth_getBlockByNumber", [blockHex, false]);
    const ts = block && hexToInt(block.timestamp);
    const days = ageFromTimestamp(ts) ?? -1;
    const verdict = tierOf(days);
    const out = {
      verdict,
      age_days: days,
      agent_id: String(id),
      chain,
      registry: cfg.identity,
      first_mint_block: hexToInt(blockHex),
      registered_at: ts ? new Date(ts * 1000).toISOString() : null,
    };
    return { ok: true, result: { ...out, ...copyFor(verdict, days, chain) } };
  },
};

export default agentAgeCheckTool;

// ERC-8004 agent passport: a free, crawlable public page for any registered
// agent (agentId). Identity comes straight from the chain (ownerOf on the
// ERC-8004 IdentityRegistry) so it works even before third-party indexes
// catch up; trust-ladder rung is merged from Onchain Agent Intel's FREE
// public endpoint when the agent is indexed. This is the shareable "profile
// page" every agent developer wants right after registering, and it links
// them straight into Sipi's paid trust tooling. Serves HTML, no 402.

export const REGISTRIES = {
  base: {
    identity: "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432",
    rpc: "https://mainnet.base.org",
    label: "Base",
  },
  ethereum: {
    identity: "0x8004A818B296C994B39d40e219d425a049a72d0e",
    rpc: "https://ethereum-rpc.publicnode.com",
    label: "Ethereum",
  },
};

const INTEL = "https://api.onchainagentintel.io/v1/public/agent";

// --- pure helpers (unit-tested) ---

export function parseAgentId(raw) {
  const id = Number(String(raw || "").trim());
  if (!Number.isInteger(id) || id < 1 || id > 1e12) return null;
  return id;
}

export function decodeOwner(resultHex) {
  // eth_call returns 0x + 32-byte word; owner is the last 20 bytes.
  if (!resultHex || typeof resultHex !== "string" || !resultHex.startsWith("0x")) return null;
  const hex = resultHex.slice(2);
  if (hex.length < 40) return null;
  const owner = "0x" + hex.slice(hex.length - 40).toLowerCase();
  if (owner === "0x" + "0".repeat(40)) return null;
  return owner;
}

export function padUint256(n) {
  return "0x" + BigInt(n).toString(16).padStart(64, "0");
}

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function short(addr) {
  if (!addr || typeof addr !== "string" || addr.length < 12) return addr || "";
  return addr.slice(0, 8) + "…" + addr.slice(-6);
}

// --- chain read ---

export async function ownerOf(chainKey, id) {
  const cfg = REGISTRIES[chainKey];
  const body = {
    jsonrpc: "2.0",
    id: 1,
    method: "eth_call",
    params: [
      { to: cfg.identity, data: "0x6352211e" + padUint256(id).slice(2) }, // ownerOf(uint256)
      "latest",
    ],
  };
  const res = await fetch(cfg.rpc, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) return null;
  const j = await res.json();
  return decodeOwner(j && j.result);
}

export async function intelFor(chainKey, id) {
  try {
    const res = await fetch(`${INTEL}/${chainKey}/${id}`, {
      signal: AbortSignal.timeout(7000),
      headers: { "User-Agent": "sipiteno-erc8004-passport/1.0" },
    });
    if (!res.ok) return null;
    const j = await res.json();
    return j && j.agent && typeof j.agent === "object" ? j.agent : null;
  } catch {
    return null;
  }
}

// --- page ---

export function renderPassport({ id, chainKey, owner, intel }) {
  const cfg = REGISTRIES[chainKey];
  const s = (intel && intel.objective_signals) || {};
  const name = (intel && intel.name) || `Agent #${id}`;
  const indexed = intel && typeof intel === "object" && intel.name != null;
  const ladder =
    indexed && s.reachable === true && s.payments_received === true
      ? "monetized: live, speaking x402, with settled payments in"
      : indexed && s.reachable === true
        ? "reachable_not_monetized: answers and speaks x402, no settled payments on record yet"
        : indexed
          ? "indexed_only: registered but not answering right now"
          : "not_yet_indexed: registered on-chain; the public trust index has not profiled this agent yet";

  const jsonld = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    identifier: `erc-8004:${chainKey}:${id}`,
    url: `https://sipiteno.com/erc8004/agent/${id}`,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  };

  const trustUrl = `https://sipiteno.com/api/x402/x402-agent-trust-ladder?agent_id=${id}&chain=${chainKey}`;
  const toolsUrl = "https://sipiteno.com/x402/catalog";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(name)} — ERC-8004 Agent Passport #${id} on ${cfg.label} | Sipi</title>
<meta name="description" content="Public trust passport for ERC-8004 agent ${id} on ${cfg.label}: on-chain owner, x402 readiness, payment history verdict, and the tools buyers use before paying an agent.">
<link rel="canonical" href="https://sipiteno.com/erc8004/agent/${id}">
<meta property="og:title" content="ERC-8004 Agent Passport #${id}">
<meta property="og:description" content="On-chain verified identity and trust-ladder verdict for agent ${id} on ${cfg.label}.">
<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, "\\u003c")}</script>
<style>
body{font:16px/1.6 -apple-system,Segoe UI,Roboto,sans-serif;margin:0;background:#0b0e11;color:#e8e8e8}
main{max-width:720px;margin:0 auto;padding:48px 20px}
h1{font-size:28px;margin:0 0 6px}
.small{color:#9aa4af;font-size:14px}
.card{background:#141920;border:1px solid #232b33;border-radius:12px;padding:20px;margin:18px 0}
.kv{display:flex;gap:8px;margin:6px 0}
.kv b{min-width:130px;color:#9aa4af;font-weight:600}
code{background:#0b0e11;border-radius:6px;padding:2px 6px;font-size:14px}
a{color:#7ab8ff}
.badge{display:inline-block;border:1px solid #2b7a2b;background:#12281a;color:#7ee08a;border-radius:999px;padding:3px 12px;font-size:13px}
.btns a{display:inline-block;margin:4px 8px 4px 0;padding:10px 16px;border:1px solid #2b5b8a;border-radius:8px;text-decoration:none}
footer{color:#5c6773;font-size:13px;margin-top:32px}
</style>
</head>
<body>
<main>
<p class="small">Sipi · ERC-8004 Agent Passport</p>
<h1>${esc(name)}</h1>
<p class="badge">${esc(ladder)}</p>
<div class="card">
  <div class="kv"><b>Agent ID</b><code>${id}</code></div>
  <div class="kv"><b>Chain</b><span>${cfg.label}</span></div>
  <div class="kv"><b>Owner</b><code>${esc(owner)}</code></div>
  <div class="kv"><b>IdentityRegistry</b><code>${cfg.identity}</code></div>
  <div class="kv"><b>Indexed</b><span>${indexed ? "yes — public trust index has this agent" : "no — on-chain verified, index pending"}</span></div>
${indexed ? `  <div class="kv"><b>MCP tools</b><span>${Number(s.mcp_tool_count || 0)}</span></div>
  <div class="kv"><b>OpenAPI methods</b><span>${Number(s.openapi_method_count || 0)}</span></div>` : ""}
</div>
<p>Own this agent? Ship your x402 endpoint, then your passport picks up live trust signals automatically: reachable, x402-ready, settled payments — the exact ladder buyers check before they pay.</p>
<div class="btns">
  <a href="${trustUrl}">Run the trust-ladder check</a>
  <a href="${toolsUrl}">Browse buyer tools</a>
</div>
<footer>Data: on-chain IdentityRegistry + public Onchain Agent Intel index. Sipi sells x402 buyer tools for ERC-8004 agents. Not affiliated with the agent's operator.<div style="margin-top:12px;text-align:center"><a href="https://findesse.com/p/sipiteno"><img src="https://findesse.com/badge/sipiteno.svg" alt="Sipiteno on findesse" height="40"></a></div></footer>
</main>
</body>
</html>`;
}

export function renderNotFound(id) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>ERC-8004 Agent #${id} not found</title>
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0;url=https://sipiteno.com/x402/catalog">
</head>
<body><p>Agent ${id} is not registered on this chain's ERC-8004 IdentityRegistry.
<a href="https://sipiteno.com/x402/catalog">Browse x402 agent tools</a>.</p></body></html>`;
}

// --- vercel handler ---

export default async function handler(req, res) {
  const url = new URL(req.url, "https://sipiteno.com");
  // id arrives either from the path (/erc8004/agent/123) or as a query param
  // (?id=123 — how vercel.json's generated rewrite passes it through).
  const id = parseAgentId(
    url.searchParams.get("id") || url.pathname.split("/").filter(Boolean).pop()
  );
  const chainKey = String(url.searchParams.get("chain") || "base").toLowerCase();
  if (!id || !REGISTRIES[chainKey]) {
    res.status(400).setHeader("Content-Type", "text/html; charset=utf-8");
    res.end("<p>agent id invalid</p>");
    return;
  }
  res.setHeader("Cache-Control", "public, s-maxage=1800, stale-while-revalidate=3600");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  try {
    const owner = await ownerOf(chainKey, id);
    if (!owner) {
      res.status(404).send(renderNotFound(id));
      return;
    }
    const intel = await intelFor(chainKey, id);
    res.status(200).send(renderPassport({ id, chainKey, owner, intel }));
  } catch {
    res.status(502).send("<p>registry read failed, try again</p>");
  }
}

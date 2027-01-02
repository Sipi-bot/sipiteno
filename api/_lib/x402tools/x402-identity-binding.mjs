// SSRF guard (2 Jan 2027 API quality sweep): discovery and metadata URLs are
// derived from buyer input / on-chain tokenURI, so every hop goes through the
// shared guard (public IPs only, redirects re-checked). RPC endpoints are fixed.
import { guardedFetch as ssrfGuardedFetch } from "../ssrf-guard.mjs";
import net from "node:net";

// x402-identity-binding: checks that a domain's x402 discovery metadata
// matches the agent's registered ERC-8004 on-chain identity. A listing can
// return a perfect 402 and still show a payTo or a price that differs from
// what the agent registered on-chain - that gap stays silent and a buyer can
// pay someone else than the identity they think they are dealing with
// (silent-failure class contributed by Politzer Estigene, Essaim-Agents).
// Reads: /.well-known/x402 (+ x402.json fallback) for payTo and the
// registrations block; ERC-8004 IdentityRegistry tokenURI(agentId) on-chain;
// the resolved agent metadata for domain + payment hints.
// Verdicts: identity_bound / identity_mismatch / no_erc8004_registration /
// identity_unverifiable. $0.01 USDC on Base.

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

const TOKEN_URI_SELECTOR = "0xc87b56dd"; // tokenURI(uint256)

// --- pure helpers (unit-tested) ---

export function normalizeDomain(input) {
  if (typeof input !== "string" || !input.trim()) return null;
  let d = input.trim().toLowerCase();
  d = d.replace(/^https?:\/\//, "").replace(/^www\./, "");
  d = d.split("/")[0].split("?")[0].split("#")[0];
  d = d.split(":")[0];
  if (!d || !d.includes(".") || /\s/.test(d)) return null;
  // IP literals (v4/v6) are never seller domains; reject before any fetch.
  if (net.isIP(d.replace(/^\[|\]$/g, "")) || /^\d+$/.test(d) || /^0x[0-9a-f]+$/i.test(d)) return null;
  // Normalize the way the URL parser does (QA #181, 2 Jan 2027): octal 0177.0.0.1 and short
  // 127.1 become 127.0.0.1, IDN becomes punycode; a trailing dot is stripped.
  let host;
  try { host = new URL("http://" + d).hostname; } catch { return null; }
  host = host.replace(/\.+$/, "");
  if (!host || !host.includes(".")) return null;
  if (net.isIP(host.replace(/^\[|\]$/g, ""))) return null;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) return null;
  return host;
}

export function sameAddr(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (!/^0x[0-9a-fA-F]{40}$/.test(a) || !/^0x[0-9a-fA-F]{40}$/.test(b)) return false;
  return a.toLowerCase() === b.toLowerCase();
}

export function padUint256(n) {
  return "0x" + BigInt(n).toString(16).padStart(64, "0");
}

export function buildTokenURICall(identity, agentId) {
  return { to: identity, data: TOKEN_URI_SELECTOR + padUint256(agentId).slice(2) };
}

// walk any JSON shape and collect every "payTo"-like address (case-insensitive)
export function collectPayTos(node, out = []) {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const v of node) collectPayTos(v, out);
    return out;
  }
  for (const [k, v] of Object.entries(node)) {
    if (typeof v === "string" && /^0x[0-9a-fA-F]{40}$/.test(v) && /payto|payee|recipient|settlement/i.test(k)) {
      out.push(v);
    } else if (typeof v === "string" && /^0x[0-9a-fA-F]{40}$/.test(v) && k.toLowerCase() === "address") {
      out.push(v);
    } else if (v && typeof v === "object") {
      collectPayTos(v, out);
    }
  }
  return out;
}

// walk any JSON shape and collect ERC-8004 registration entries
export function collectErc8004Registrations(node, out = [], key = "") {
  if (Array.isArray(node)) {
    for (const v of node) collectErc8004Registrations(v, out, key);
    return out;
  }
  if (!node || typeof node !== "object") return out;
  const keyHit = /erc.?8004|registration|agent/i.test(key);
  const typeHit = typeof node.type === "string" && /erc.?8004/i.test(node.type);
  const id = node.agentId ?? node.agent_id ?? node.tokenId ?? node.id;
  if (id !== undefined && id !== null && (keyHit || typeHit)) {
    const chain = node.chain || node.network || (typeof node.agentRegistry === "string" ? chainFromRegistry(node.agentRegistry) : null);
    out.push({ key, chain: chain ? String(chain).toLowerCase() : null, agentId: id, agentRegistry: node.agentRegistry || null, uri: node.uri || null });
    return out;
  }
  for (const [k, v] of Object.entries(node)) {
    if (v && typeof v === "object") collectErc8004Registrations(v, out, k);
  }
  return out;
}

export function chainFromRegistry(addr) {
  if (typeof addr !== "string") return null;
  const a = addr.toLowerCase();
  for (const [name, cfg] of Object.entries(REGISTRIES)) {
    if (cfg.identity.toLowerCase() === a) return name;
  }
  return null;
}

// metadata URI -> fetchable https URL (ipfs gateway fallback)
export function resolveMetadataUri(uri) {
  if (typeof uri !== "string" || !uri) return null;
  if (uri.startsWith("https://")) return uri;
  if (uri.startsWith("http://")) return uri;
  const m = uri.match(/^ipfs:\/\/(?:ipfs\/)?(.+)$/i);
  if (m) return "https://ipfs.io/ipfs/" + m[1];
  return null;
}

export function domainMatch(metadataUrl, domain) {
  if (typeof metadataUrl !== "string" || !domain) return false;
  return normalizeDomain(metadataUrl) === domain;
}

export function bindingVerdict({ discovery, registered, domain_match, payto_conflict, chain_ok }) {
  if (!chain_ok) return "identity_unverifiable";
  if (!discovery) return "no_x402_discovery";
  if (!registered) return "no_erc8004_registration";
  if (payto_conflict) return "identity_mismatch";
  if (!domain_match) return "identity_mismatch";
  return "identity_bound";
}

export function copyFor(verdict, ctx = {}) {
  const d = ctx.domain || "the domain";
  const n = ctx.registrations || 0;
  const copy = {
    identity_bound: {
      money_note: "identity binding: the discovery metadata and the ERC-8004 on-chain registration agree, so buyers paying this endpoint are paying the identity they see - keep them in sync on every price or payTo change, that is when the gap silently reopens",
      headline: `identity_bound: ${d} discovery metadata matches the registered ERC-8004 identity (${n} registration${n === 1 ? "" : "s"} resolved on-chain) - payTo and domain are consistent`,
      action: "keep it bound: re-run this check after every payTo, price or registration update - a correct 402 hides a metadata drift completely",
    },
    identity_mismatch: {
      money_note: "identity binding: the discovery metadata and the on-chain registration disagree - a buyer following the 402 wall pays an address or a price that the registered identity does not declare, the classic silent failure a perfect 402 hides",
      headline: `identity_mismatch: ${d} discovery metadata diverges from the ERC-8004 registration (${n} registration${n === 1 ? "" : "s"} on-chain) - payTo or domain differs`,
      action: "fix the drift before listing anywhere: make the discovery metadata the source of truth, update the ERC-8004 registration (or the reverse) and re-run until identity_bound",
    },
    no_erc8004_registration: {
      money_note: "identity binding: no ERC-8004 registration resolves for this domain, so a buyer has no on-chain anchor to check the payTo against - trust rests on the metadata alone",
      headline: `no_erc8004_registration: ${d} serves x402 discovery metadata but no ERC-8004 registration was found in it`,
      action: "register the agent on an ERC-8004 IdentityRegistry, add the registration to the discovery metadata, then re-run - an on-chain anchor is what separates a listed endpoint from an unclaimed one",
    },
    no_x402_discovery: {
      money_note: "identity binding: no x402 discovery metadata was reachable at /.well-known/x402 or x402.json, so there is nothing to bind - buyers and directories see no declared payTo at all",
      headline: `no_x402_discovery: ${d} serves no /.well-known/x402 or x402.json discovery metadata`,
      action: "publish /.well-known/x402 with payTo and the registrations block first - identity binding only means something once the metadata exists",
    },
    identity_unverifiable: {
      money_note: "identity binding: the registry or the agent metadata was unreachable, so the check could not complete - this is a probe result, not a verdict about the seller",
      headline: `identity_unverifiable: could not resolve the ERC-8004 registration for ${d} on-chain (registry or metadata endpoint down)`,
      action: "retry later; if it stays unverifiable the registration block or metadata URI is malformed - check the registrations entries in /.well-known/x402.json",
    },
  };
  return { verdict, ...copy[verdict] };
}

// --- network reads ---

async function fetchJson(url, timeoutMs = 5000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await ssrfGuardedFetch(url, { signal: ctl.signal, headers: { "User-Agent": "sipiteno-x402-identity-binding/1.0" } });
    if (!res.ok) return null;
    const text = await res.text();
    try { return JSON.parse(text); } catch { return { _raw: text }; }
  } catch (e) {
    // A guard block is not "no discovery": surface it so the paid call fails closed (no settle).
    if (isGuardBlock(e)) { const err = new Error("host_not_allowed"); err.guardBlocked = true; throw err; }
    return null;
  } finally { clearTimeout(t); }
}

const GUARD_BLOCK_CODES = new Set(["host_not_allowed", "blocked_url_scheme", "blocked_url_port", "blocked_url_credentials", "invalid_url"]);
function isGuardBlock(e) {
  return Boolean(e && (e.code === "host_not_allowed" || GUARD_BLOCK_CODES.has(String(e.message || ""))));
}

function guardBlockedResult(domain) {
  return { ok: false, status: 400, error: "host_not_allowed", domain, note: "no payment was taken", hint: "the domain or its on-chain metadata URL points at a private, loopback or internal host" };
}

async function rpcCall(rpcs, method, params) {
  for (const rpc of rpcs) {
    try {
      const res = await fetch(rpc, { signal: AbortSignal.timeout(5000),
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      const j = await res.json();
      if (j && j.result !== undefined) return j.result;
    } catch { /* next rpc */ }
  }
  return null;
}

export async function runBindingCheck({ domain, expected_payto } = {}) {
  const dom = normalizeDomain(domain);
  if (!dom) return { ok: false, error: "DOMAIN_INVALID" };

  let discovery;
  try {
    discovery = (await fetchJson(`https://${dom}/.well-known/x402`)) || (await fetchJson(`https://${dom}/.well-known/x402.json`));
  } catch (e) {
    if (e && e.guardBlocked) return guardBlockedResult(dom);
    throw e;
  }
  const discoveryPayTos = discovery ? collectPayTos(discovery) : [];
  const registrations = discovery ? collectErc8004Registrations(discovery) : [];

  let chain_ok = true;
  let metadata = null;
  let resolvedChain = null;

  for (const reg of registrations) {
    const chainName = reg.chain && REGISTRIES[reg.chain] ? reg.chain : (reg.chain === "ethereum" ? "ethereum" : "base");
    const cfg = REGISTRIES[chainName];
    resolvedChain = chainName;
    let agentId;
    try { agentId = BigInt(reg.agentId); } catch { continue; }
    const raw = await rpcCall(cfg.rpcs, "eth_call", [buildTokenURICall(cfg.identity, agentId), "latest"]);
    if (!raw || raw === "0x") { chain_ok = false; continue; }
    // eth_call returns ABI-encoded string: 0x + offset(32) + len(32) + data
    try {
      const data = raw.slice(2);
      const lenHex = data.slice(64, 128);
      const len = parseInt(lenHex, 16);
      const uriHex = data.slice(128, 128 + len * 2);
      let uri = "";
      for (let i = 0; i < uriHex.length; i += 2) uri += String.fromCharCode(parseInt(uriHex.slice(i, i + 2), 16));
      const url = resolveMetadataUri(uri);
      if (url) { try { metadata = await fetchJson(url); } catch (e) { if (e && e.guardBlocked) return guardBlockedResult(dom); throw e; } if (metadata) break; }
    } catch { chain_ok = false; }
  }

  const metadataPayTos = metadata ? collectPayTos(metadata) : [];
  let payto_conflict = false;
  let payto_evidence = "none_comparable";
  const metadataDomains = [];
  if (metadata) {
    for (const k of ["url", "endpoint", "domain", "website", "service"]) {
      if (typeof metadata[k] === "string") metadataDomains.push(metadata[k]);
    }
  }
  const dom_match = metadataDomains.some((u) => domainMatch(u, dom)) || (metadata && typeof metadata.name === "string" && metadata.name.toLowerCase().includes(dom));

  if (metadataPayTos.length && discoveryPayTos.length) {
    payto_evidence = "metadata_vs_discovery";
    payto_conflict = !metadataPayTos.some((m) => discoveryPayTos.some((d) => sameAddr(m, d)));
  } else if (expected_payto && discoveryPayTos.length) {
    payto_evidence = "expected_vs_discovery";
    payto_conflict = !discoveryPayTos.some((d) => sameAddr(d, expected_payto));
  }

  const registered = registrations.length > 0 && metadata !== null;
  const verdict = bindingVerdict({ discovery: !!discovery, registered, domain_match: dom_match, payto_conflict, chain_ok });
  const out = copyFor(verdict, { domain: dom, registrations: registrations.length });

  return {
    ok: true,
    domain: dom,
    registrations_found: registrations.length,
    resolved_chain: resolvedChain,
    discovery_payto_count: discoveryPayTos.length,
    metadata_payto_count: metadataPayTos.length,
    payto_evidence,
    payto_conflict,
    domain_match: dom_match,
    ...out,
  };
}

// --- tool object ---

export const identityBindingTool = {
  slug: "x402-identity-binding",
  path: "/api/x402/x402-identity-binding",
  method: "GET",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno Identity Binding Check",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402 identity binding check: a perfect 402 can still pay a payTo or a price that differs from the agent's registered ERC-8004 on-chain identity - this reads /.well-known/x402 discovery metadata, resolves the registered IdentityRegistry tokenURI and the agent metadata, and compares domain and payTo. Verdicts identity_bound / identity_mismatch / no_erc8004_registration / identity_unverifiable. $0.01 on Base",
  params: {
    domain: { description: "seller domain serving x402 discovery metadata, required, e.g. example.com" },
    expected_payto: { description: "payTo address the buyer expects, optional, compared against discovery when the on-chain metadata declares no payTo" },
  },
  required: ["domain"],
  exampleQuery: {
    domain: "koreadoccheck.onrender.com",
    expected_payto: "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2",
  },
  outputSchema: {
    type: "object",
    properties: {
      ok: { type: "boolean" },
      domain: { type: "string" },
      registrations_found: { type: "number" },
      resolved_chain: { type: ["string", "null"] },
      discovery_payto_count: { type: "number" },
      metadata_payto_count: { type: "number" },
      payto_evidence: { type: "string" },
      payto_conflict: { type: "boolean" },
      domain_match: { type: ["boolean", "null"] },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["ok", "domain", "registrations_found", "discovery_payto_count", "metadata_payto_count", "payto_evidence", "payto_conflict", "domain_match", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
    ok: true,
    domain: "example.com",
    registrations_found: 1,
    resolved_chain: "base",
    discovery_payto_count: 1,
    metadata_payto_count: 1,
    payto_evidence: "metadata_vs_discovery",
    payto_conflict: false,
    domain_match: true,
    verdict: "identity_bound",
    money_note: "identity binding: the discovery metadata and the ERC-8004 on-chain registration agree, so buyers paying this endpoint are paying the identity they see - keep them in sync on every price or payTo change, that is when the gap silently reopens",
    headline: "identity_bound: example.com discovery metadata matches the registered ERC-8004 identity (1 registration resolved on-chain) - payTo and domain are consistent",
    action: "keep it bound: re-run this check after every payTo, price or registration update - a correct 402 hides a metadata drift completely",
  },
  validate(q) {
    if (q?.domain === undefined || String(q.domain).trim() === "") return { ok: false, error: "DOMAIN_REQUIRED" };
    if (!normalizeDomain(String(q.domain))) return { ok: false, error: "DOMAIN_INVALID (HOST OR URL OF THE SELLER DOMAIN)" };
    if (q?.expected_payto !== undefined && String(q.expected_payto).trim() !== "" && !/^0x[0-9a-fA-F]{40}$/.test(String(q.expected_payto).trim())) {
      return { ok: false, error: "EXPECTED_PAYTO_INVALID (0x + 40 HEX)" };
    }
    return {
      ok: true,
      value: {
        domain: String(q.domain).trim(),
        ...(q?.expected_payto ? { expected_payto: String(q.expected_payto).trim() } : {}),
      },
    };
  },
  async run(q) {
    return runBindingCheck({
      domain: String(q.domain).trim(),
      expected_payto: q?.expected_payto ? String(q.expected_payto).trim() : undefined,
    });
  },
};

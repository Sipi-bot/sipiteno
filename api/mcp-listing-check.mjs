// Free MCP Listing Check - second inbound funnel for the x402 Listing Kit.
// 12,770 MCP servers exist; fewer than 5% are monetized (SettleGrid, Dec 2026).
// Most owners publish a server nobody can find, connect to, or pay. This grades
// the 4 signals agent clients and marketplaces need: registry discoverability,
// a working streamable-http handshake, an x402 payment wall, and a machine-readable
// price surface. Free here (browser-facing). Agents get the deterministic verdict
// via the paid x402 endpoints in the catalog.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const FETCH_TIMEOUT_MS = 6000;
const MAX_TXT_BYTES = 120000;

function badRequest(res, message) {
  res.status(400).json({ error: message });
}

// SSRF guard: public hostnames only, no credentials, no private IPs.
function normalizeDomain(raw) {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 253) return null;
  let host = raw.trim().toLowerCase();
  host = host.replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "");
  if (host.includes("@") || host.includes(":") || /\s/.test(host)) return null;
  if (!/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/.test(host)) return null;
  if (/^(localhost|.*\.local|.*\.internal|.*\.localhost)$/.test(host)) return null;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return null;
  if (host.endsWith(".zip") || host.length > 100) return null;
  return host;
}

async function fetchUrl(url, { method = "GET", body, headers = {}, maxBytes = MAX_TXT_BYTES } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method,
      body,
      signal: controller.signal,
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; MCPListingCheck/1.0; +https://sipiteno.com/mcp-listing-check)", ...headers },
    });
    const reader = res.body?.getReader();
    let text = "";
    if (reader) {
      let total = 0;
      while (total < maxBytes) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        text += new TextDecoder("utf-8", { fatal: false }).decode(value);
      }
      try { await reader.cancel(); } catch {}
    }
    return { status: res.status, text, headers: res.headers };
  } catch {
    return { status: 0, text: "", headers: new Headers() };
  } finally {
    clearTimeout(timer);
  }
}

const INIT_BODY = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "MCPListingCheck", version: "1.0" } },
});

export default async function handler(req, res) {
  const url = new URL(req.url, "https://sipiteno.com");
  const domain = normalizeDomain(url.searchParams.get("domain") || "");
  if (!domain) return badRequest(res, "send domain= as a public domain, e.g. domain=acmetools.dev");

  const mcpPaths = ["/mcp", "/api/mcp", "/mcp-server"];
  const brand = domain.split(".")[0];
  const [registryHit, registryBrandHit, wellKnown, ...mcpProbes] = await Promise.all([
    // Official MCP registry: agent clients and marketplaces index it directly.
    fetchUrl(`https://registry.modelcontextprotocol.io/v0/servers?search=${encodeURIComponent(domain)}`),
    // Registry search matches names/titles, not URLs - also try the brand label.
    fetchUrl(`https://registry.modelcontextprotocol.io/v0/servers?search=${encodeURIComponent(brand)}`),
    // Self-publishable discovery manifest (DNS/HTTP route into the registry ecosystem).
    fetchUrl(`https://${domain}/.well-known/mcp-registry`),
    ...mcpPaths.map((p) =>
      fetchUrl(`https://${domain}${p}`, {
        method: "POST",
        body: INIT_BODY,
        headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      })
    ),
  ]);

  // Registry listing: any entry naming this domain (domain search, then brand search).
  let registryListed = false;
  let registryName = null;
  const scanRegistry = (text) => {
    try {
      for (const row of JSON.parse(text).servers || []) {
        const blob = JSON.stringify(row).toLowerCase();
        if (blob.includes(domain)) {
          registryListed = true;
          registryName = row.server?.title || row.server?.name || registryName;
          return;
        }
      }
    } catch { /* registry unreachable - treated as not listed */ }
  };
  scanRegistry(registryHit.text);
  if (!registryListed) scanRegistry(registryBrandHit.text);

  // Manifest discoverability.
  let manifestOk = false;
  try {
    const parsed = JSON.parse(wellKnown.text);
    manifestOk = wellKnown.status >= 200 && wellKnown.status < 400 && (parsed?.endpoint || parsed?.remotes || parsed?.url || parsed?.name) ? true : manifestOk;
    if (!manifestOk && wellKnown.status >= 200 && wellKnown.status < 400 && wellKnown.text.trim().startsWith("{")) manifestOk = true;
  } catch { /* not JSON */ }

  // Live MCP handshake on any common path.
  let handshakeOk = false;
  let handshakePath = null;
  let handshakeNote = "no /mcp, /api/mcp or /mcp-server endpoint answered an MCP initialize - agent clients cannot connect";
  for (let i = 0; i < mcpProbes.length; i++) {
    const probe = mcpProbes[i];
    const looksMcp =
      probe.text.includes('"jsonrpc"') || probe.text.includes('"serverInfo"') || probe.text.includes('"protocolVersion"') || probe.text.includes("event: message");
    if (probe.status >= 200 && probe.status < 300 && looksMcp) {
      handshakeOk = true;
      handshakePath = mcpPaths[i];
      handshakeNote = `${mcpPaths[i]} answered an MCP initialize - agent clients can connect`;
      break;
    }
    if (probe.status >= 400 && probe.status < 500 && probe.status !== 404 && looksMcp) {
      handshakeOk = true;
      handshakePath = mcpPaths[i];
      handshakeNote = `${mcpPaths[i]} responds like an MCP server (status ${probe.status}) - clients can likely connect`;
      break;
    }
  }

  // Payment wall: an MCP path or /.well-known/x402 advertising paid calls.
  const x402 = await fetchUrl(`https://${domain}/.well-known/x402`);
  const x402Ok = x402.status >= 200 && x402.status < 400 && (x402.text.includes("x402") || x402.text.includes("402"));
  const mcpWall = mcpProbes.some((p) => p.status === 402 || p.text.includes('"x402"') || /payment-required/i.test(p.text));
  const monetized = x402Ok || mcpWall;
  const monetizedNote = monetized
    ? x402Ok
      ? "a machine-readable payment surface (/.well-known/x402) is live - agents can pay per call"
      : "the MCP endpoint itself exposes a payment wall - agents can pay per call"
    : "no payment wall found - every call would be free, so there is no revenue and no listing fee to fund marketplace placement";

  const checks = [
    { check: "registry_discoverability", pass: registryListed, note: registryListed ? `listed in the official MCP registry${registryName ? ` as "${registryName}"` : ""}` : "not found in the official MCP registry - most agent clients will never see this server" },
    { check: "well_known_manifest", pass: manifestOk, note: manifestOk ? "self-published discovery manifest present" : "no /.well-known/mcp-registry manifest - directories have nothing to crawl" },
    { check: "agent_handshake", pass: handshakeOk, note: handshakeNote },
    { check: "payment_wall", pass: monetized, note: monetizedNote },
  ];
  const passed = checks.filter((c) => c.pass).length;

  let verdict, headline;
  if (!handshakeOk && !registryListed) {
    verdict = "agent_invisible";
    headline = `No working MCP endpoint and no registry entry found - agents cannot find or connect to this server.`;
  } else if (passed === 4) {
    verdict = "agent_ready";
    headline = "Agents can find, connect to and pay this MCP server today.";
  } else if (passed >= 2) {
    verdict = "partially_ready";
    headline = `The server is findable but ${4 - passed} signal${4 - passed > 1 ? "s are" : " is"} missing - calls leak to free or better-listed competitors.`;
  } else {
    verdict = "barely_listed";
    headline = `Only ${passed}/4 monetization signals - this server is effectively invisible to paying agents.`;
  }

  return res.status(200).json({
    domain,
    signals_passed: passed,
    checks,
    verdict,
    headline,
    what_next: passed === 4
      ? "You are agent-ready. Keep the registry entry fresh with each release and watch your position in marketplace search - the x402 Listing Kit includes the update checklist."
      : "The x402 Listing Kit walks a solo dev through all four signals with copy-paste files: registry entry, manifest, handshake, and a priced x402 wall - no protocol study needed.",
    kit_url: "https://buy.stripe.com/28E14m5cLdVKeMS8E00x21z",
    paid_endpoint: "x402 catalog: search mcp or listing at sipiteno.com/x402-tools",
  });
}

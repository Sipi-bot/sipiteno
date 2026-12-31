import { wrapFetch } from "../ssrf-guard.mjs";
// Outcome bundle: preflight + llms.txt + MCP listing + well-known x402 manifest.
import { preflightTool } from "./preflight.mjs";
import { llmsTxtVerdictTool } from "./x402-llms-txt-verdict.mjs";
import { mcpListingCheckTool } from "./x402-mcp-listing-check.mjs";
import { runSub, hostFromUrl } from "./bundle-run.mjs";
import { parsePublicUrl } from "./net.mjs";

async function fetchManifest(origin, deps) {
  const fetchImpl = wrapFetch((deps && deps.fetch) || fetch);
  const urls = [origin + "/.well-known/x402", origin + "/.well-known/x402.json"];
  for (const url of urls) {
    try {
      const r = await fetchImpl(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(5000) });
      if (r.status !== 200) continue;
      const json = await r.json().catch(() => null);
      if (!json || typeof json !== "object") continue;
      const resources = Array.isArray(json.resources) ? json.resources.length : Array.isArray(json.services) ? json.services.length : 0;
      return { status: "ok", url, resources, has_payto: Boolean(json.payTo || json.pay_to), version: json.x402Version || json.version || null };
    } catch { /* try next */ }
  }
  return { status: "missing", url: urls[0], resources: 0 };
}

async function fetchPaidByBots(host, deps) {
  if (!host) return { status: "invalid", listed: false, checked_listings: 0 };
  const fetchImpl = wrapFetch((deps && deps.fetch) || fetch);
  let checked = 0;
  try {
    for (let offset = 0; offset < 10000; offset += 1000) {
      const r = await fetchImpl(`https://paidbybots.com/api/catalog?limit=1000&offset=${offset}`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(5000),
      });
      if (r.status !== 200) return { status: "unavailable", listed: false, checked_listings: checked };
      const json = await r.json().catch(() => null);
      const listings = json && Array.isArray(json.listings) ? json.listings : [];
      checked += listings.length;
      if (listings.some((row) => String(row && row.endpoint_url || "").includes(host))) {
        return { status: "ok", listed: true, checked_listings: checked };
      }
      if (!listings.length || listings.length < 1000) break;
    }
    return { status: "ok", listed: false, checked_listings: checked };
  } catch {
    return { status: "unavailable", listed: false, checked_listings: checked };
  }
}

export async function runSellerAudit(value, deps = {}) {
  const url = value.url;
  const host = hostFromUrl(url);
  const origin = host ? "https://" + host : null;
  const preflight = await runSub(preflightTool, { url }, deps, { timeoutMs: 5000, critical: true });
  const llms = host ? await runSub(llmsTxtVerdictTool, { domain: host }, deps, { timeoutMs: 5000, critical: false }) : { status: "invalid", error: "no_host" };
  const mcp = origin ? await runSub(mcpListingCheckTool, { url: origin }, deps, { timeoutMs: 5000, critical: false }) : { status: "invalid", error: "no_host" };
  const manifest = origin ? await fetchManifest(origin, deps) : { status: "missing", resources: 0 };
  const paidbybots = host ? await fetchPaidByBots(host, deps) : { status: "invalid", listed: false, checked_listings: 0 };

  let score = 100;
  const findings = [];
  if (preflight.status !== "ok") { score -= 40; findings.push("preflight_unavailable"); }
  else {
    const v = String(preflight.result.verdict || "");
    if (v === "block") { score -= 35; findings.push("preflight_block"); }
    else if (v === "warn") { score -= 15; findings.push("preflight_warn"); }
    const bazaar = preflight.result.bazaar;
    if (bazaar && bazaar.checked && bazaar.listed === false) { score -= 8; findings.push("not_listed_on_bazaar"); }
  }
  if (llms.status !== "ok") { score -= 10; findings.push("llms_txt_unavailable"); }
  else if (llms.result.verdict && llms.result.verdict !== "ready") {
    score -= 10;
    findings.push("llms_txt_" + llms.result.verdict);
  }
  if (mcp.status !== "ok") { score -= 10; findings.push("mcp_listing_unavailable"); }
  else if (Number(mcp.result.score) < 60) { score -= 12; findings.push("mcp_listing_weak"); }
  if (manifest.status !== "ok") { score -= 12; findings.push("x402_manifest_missing"); }
  else if (!(manifest.resources > 0)) { score -= 8; findings.push("x402_manifest_empty"); }
  if (paidbybots.status !== "ok") { score -= 4; findings.push("paidbybots_unavailable"); }
  else if (!paidbybots.listed) { score -= 6; findings.push("not_listed_on_paidbybots"); }

  score = Math.max(0, Math.min(100, score));
  let verdict = "ready";
  if (preflight.status !== "ok") verdict = "review";
  if (score < 70) verdict = "review";
  if (score < 40) verdict = "not_ready";

  return {
    url,
    host,
    score,
    verdict,
    findings,
    checks: {
      preflight: preflight.status === "ok" ? preflight.result : { status: preflight.status, error: preflight.error },
      llms_txt: llms.status === "ok" ? llms.result : { status: llms.status, error: llms.error },
      mcp: mcp.status === "ok" ? mcp.result : { status: mcp.status, error: mcp.error },
      manifest,
      paidbybots,
    },
    checked_at: new Date().toISOString(),
    note: "Readiness scorecard from public discovery files and an unpaid 402 probe. A timed-out preflight returns review or not_ready, never ready.",
  };
}

export const bundleX402SellerAuditTool = {
  slug: "bundle-x402-seller-audit",
  path: "/api/x402/bundle-x402-seller-audit",
  priceAtomic: 500000,
  priceLabel: "0.50",
  serviceName: "Sipiteno x402 Seller Audit Bundle",
  tags: ["bundle", "x402", "seller", "preflight", "llms.txt", "mcp", "bazaar"],
  description:
    "One call that audits an x402 seller: unpaid preflight on Base/BSC/Tempo, llms.txt verdict, MCP listing check, well-known x402 manifest, Bazaar listing signals from preflight, and a PaidByBots catalog host check. Returns a 0-100 readiness score. $0.50 USDC. Fail-closed if preflight times out.",
  params: { url: { description: "Paid x402 endpoint URL, e.g. https://sipiteno.com/api/x402/fx-rate" } },
  required: ["url"],
  exampleQuery: { url: "https://sipiteno.com/api/x402/fx-rate" },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" },
      score: { type: "integer" },
      verdict: { type: "string", enum: ["ready", "review", "not_ready"] },
      findings: { type: "array" },
      checks: { type: "object" },
      checked_at: { type: "string" },
    },
    required: ["url", "score", "verdict", "findings", "checks", "checked_at"],
  },
  outputExample: {
    url: "https://sipiteno.com/api/x402/fx-rate",
    host: "sipiteno.com",
    score: 88,
    verdict: "ready",
    findings: [],
    checks: {},
    checked_at: "2026-12-24T12:00:00.000Z",
  },
  validate(q) {
    const raw = String((q && q.url) || "").trim();
    if (!raw) return { ok: false, error: "missing_url", hint: "url=https://host/path" };
    const candidate = /^https?:\/\//i.test(raw) ? raw : "https://" + raw;
    const parsed = parsePublicUrl(candidate);
    if (!parsed.ok || !parsed.url.hostname.includes(".")) {
      return { ok: false, error: parsed.ok ? "invalid_url" : parsed.error, hint: "public http(s) URL required, e.g. url=https://host/path" };
    }
    return { ok: true, value: { url: parsed.url.toString() } };
  },
  async run(value, deps) {
    const safeDeps = { ...(deps || {}), fetch: wrapFetch((deps && deps.fetch) || fetch) };
    return { ok: true, result: await runSellerAudit(value, safeDeps) };
  },
};

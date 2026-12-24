import { assertPublicHttpUrl, mapGuardError, UPSTREAM_DEADLINE_MS } from "../ssrf-guard.mjs";
import { parsePublicUrl } from "./net.mjs";
// x402-directory-coverage: seller-side audit - which keyless x402/agent
// directories actually carry your API right now? Directories are the main
// way agents discover paid APIs (every seller guide says so), but sellers
// register once and never re-check: catalogs lose listings (x402-list
// delists after 30 days offline), merge into aggregators like
// agent-tools.cloud, or never indexed you at all. This tool queries the
// keyless public search APIs we verified (x402-list.com /api/v1/services,
// agent-tools.cloud /api/v1/search, mppscan.com /api/mpp/search) for the
// seller's host and grades presence per directory with evidence lines.
// Verdicts: wide_coverage (all reachable directories carry you),
// partial_coverage (some), invisible (none found). Offline grading is pure;
// network calls are keyless GETs with graceful unavailable fallbacks.
// $0.002 on Base. Preview at /api/x402/x402-directory-coverage-preview.

const UA = "sipiteno-directory-coverage/1.0 (contact: sales@sipiteno.com)";

function hostOf(raw) {
  try {
    const u = new URL(String(raw).includes("://") ? String(raw) : "https://" + String(raw));
    return u.hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

// Pure grading: separated from fetch so tests run offline.
export function gradeCoverage(flags) {
  const found = flags.filter((f) => f.found);
  const unreachable = flags.filter((f) => f.status === "unavailable");
  const checked = flags.length - unreachable.length;
  let verdict;
  if (checked > 0 && found.length === checked) verdict = "wide_coverage";
  else if (found.length >= 1) verdict = "partial_coverage";
  else verdict = "invisible";
  return { verdict, found_count: found.length, checked, unreachable: unreachable.length };
}

async function getJson(url) {
  const r = await fetch(await assertPublicHttpUrl(url), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(UPSTREAM_DEADLINE_MS) });
  if (!r.ok) throw new Error(`http_${r.status}`);
  return r.json();
}

async function checkX402List(host) {
  const d = await getJson(`https://x402-list.com/api/v1/services?q=${encodeURIComponent(host)}&per_page=10`);
  const items = Array.isArray(d?.data) ? d.data : [];
  const hit = items.find((s) => String(s.base_url || "").includes(host));
  return hit
    ? { found: true, detail: `listed as "${hit.name}" (slug ${hit.slug}), uptime 24h ${hit.uptime_24h != null ? hit.uptime_24h + "%" : "n/a"}, ${hit.payment_ready ? "payment_ready" : "not payment-ready"}` }
    : { found: false, detail: "no service record for this host" };
}

async function checkAgentTools(host) {
  const d = await getJson(`https://agent-tools.cloud/api/v1/search?q=${encodeURIComponent(host)}`);
  const items = Array.isArray(d?.services) ? d.services : [];
  return items.length > 0
    ? { found: true, detail: `${items.length} listing${items.length === 1 ? "" : "s"} in the agent-tools.cloud index (merged from 40 directories)` }
    : { found: false, detail: "0 listings in the agent-tools.cloud index" };
}

async function checkMppscan(host) {
  const r = await fetch("https://mppscan.com/api/mpp/search", {
    method: "POST",
    headers: { "User-Agent": UA, "Content-Type": "application/json" },
    body: JSON.stringify({ query: host }),
    signal: AbortSignal.timeout(UPSTREAM_DEADLINE_MS),
  });
  if (!r.ok) throw new Error(`http_${r.status}`);
  const d = await r.json();
  const text = JSON.stringify(d).toLowerCase();
  const hit = text.includes(host.toLowerCase());
  return hit
    ? { found: true, detail: "host appears in the MPPScan registry search" }
    : { found: false, detail: "not in the MPPScan registry search (MPP-family catalogs closed to x402-only rails)" };
}

export const directoryCoverageTool = {
  slug: "x402-directory-coverage",
  path: "/api/x402/x402-directory-coverage",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Directory Coverage",
  tags: ["distribution", "discovery", "ai-agents"],
  description:
    "x402-directory-coverage: which x402/agent directories actually carry your API right now? Queries keyless public search APIs (x402-list, agent-tools.cloud, MPPScan) for your host and grades presence per directory with evidence lines. Verdicts wide_coverage / partial_coverage / invisible / source_unavailable. Send url. $0.002 on Base.",
  params: {
    url: { description: "seller origin or endpoint URL, e.g. https://seller.example.com" },
  },
  required: ["url"],
  exampleQuery: { url: "https://sipiteno.com" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, directories: { type: "array" }, "host": { "type": "string" }, "found_count": { "type": "number" }, "checked": { "type": "number" }, "unreachable_count": { "type": "number" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" } },
  },
  outputExample: {
      "verdict": "wide_coverage",
      "host": "sipiteno.com",
      "found_count": 2,
      "checked": 2,
      "unreachable_count": 1,
      "directories": [
        {
          "directory": "x402-list.com",
          "found": true,
          "status": "ok",
          "detail": "listed as \"Sipiteno agent pre-checks\" (slug sipiteno-agent-pre-checks), uptime 24h 100%, payment_ready",
          "note": "monitored directory with uptime + on-chain traction"
        },
        {
          "directory": "agent-tools.cloud",
          "found": true,
          "status": "ok",
          "detail": "4 listings in the agent-tools.cloud index (merged from 40 directories)",
          "note": "aggregator merging 40+ directories, ~98k listings"
        },
        {
          "directory": "mppscan.com",
          "found": null,
          "status": "unavailable",
          "detail": "http_402",
          "note": "MPP-family registry (Tempo rail)"
        }
      ],
      "headline": "wide coverage: every reachable directory carries sipiteno.com - your distribution base is in place, now it is a freshness job (re-run weekly, delists happen at 30 days offline)",
      "action": "keep it: re-run this check weekly and after any catalog policy change; pair with x402-payto-stability so a payTo swap cannot quietly burn the reputation you built",
      "source_note": "live keyless queries to x402-list.com (CC BY 4.0), agent-tools.cloud, mppscan.com on call time; presence is a point-in-time answer, not a contract",
      "context_note": "pair with x402-preflight before submitting anywhere, x402-listing-quality to score the draft, and x402-payto-stability to keep the listing you already have"
    },
  validate(q) {
    const out = {};
    const url = String(q?.url || "").trim();
    if (!url) return { ok: false, error: "url_required" };
    if (!/^https?:\/\//i.test(url) && !/^[a-z0-9.-]+\.[a-z]{2,}/i.test(url)) {
      return { ok: false, error: "url_must_be_origin_or_endpoint" };
    }
    if (!hostOf(url)) return { ok: false, error: "url_host_not_parseable" };
    const normalized = /^https?:\/\//i.test(url) ? url : "https://" + url;
    const parsed = parsePublicUrl(normalized);
    if (!parsed.ok) return { ok: false, error: parsed.error === "invalid_url" ? "url_host_not_parseable" : "host_not_allowed" };
    out.url = url;
    return { ok: true, value: out };
  },
  async run(v) {
    const normalized = /^https?:\/\//i.test(v.url) ? v.url : "https://" + v.url;
    try {
      await assertPublicHttpUrl(normalized);
    } catch (e) {
      const mapped = mapGuardError(e);
      if (mapped) return mapped;
      return { ok: false, status: 400, error: "host_not_allowed" };
    }
    const host = hostOf(v.url);
    const checks = [
      { name: "x402-list.com", note: "monitored directory with uptime + on-chain traction", fn: checkX402List },
      { name: "agent-tools.cloud", note: "aggregator merging 40+ directories, ~98k listings", fn: checkAgentTools },
      { name: "mppscan.com", note: "MPP-family registry (Tempo rail)", fn: checkMppscan },
    ];
    const flags = [];
    const directories = [];
    for (const c of checks) {
      try {
        const res = await c.fn(host);
        flags.push({ name: c.name, found: res.found, status: "ok" });
        directories.push({ directory: c.name, found: res.found, status: "ok", detail: res.detail, note: c.note });
      } catch (e) {
        flags.push({ name: c.name, found: false, status: "unavailable" });
        directories.push({ directory: c.name, found: null, status: "unavailable", detail: String(e && e.message || e).slice(0, 80), note: c.note });
      }
    }

    if (flags.every((f) => f.status === "unavailable")) {
      return {
        ok: true,
        result: {
          verdict: "source_unavailable",
          host,
          directories,
          headline: "all directory search APIs unreachable right now, no coverage audit possible",
          action: "retry in a few minutes; all three sources re-index on their own cadence",
        },
      };
    }

    const graded = gradeCoverage(flags);
    const headline =
      graded.verdict === "wide_coverage"
        ? `wide coverage: every reachable directory carries ${host} - your distribution base is in place, now it is a freshness job (re-run weekly, delists happen at 30 days offline)`
        : graded.verdict === "partial_coverage"
          ? `partial coverage: ${graded.found_count} of ${graded.checked} reachable director${graded.checked === 1 ? "y" : "ies"} carry ${host} - each missing one is agent demand you are silently not receiving`
          : `invisible: no reachable directory carries ${host} - agents cannot discover you by search, your only traffic is whatever you link yourself`;

    const action =
      graded.verdict === "wide_coverage"
        ? `keep it: re-run this check weekly and after any catalog policy change; pair with x402-payto-stability so a payTo swap cannot quietly burn the reputation you built`
        : graded.verdict === "partial_coverage"
          ? `close the gaps above one by one (each submission is free except nohumans' paid lane), then re-run: distribution compounds and every missing directory is a whole agent population`
          : `start with the free submissions - x402-list /submit and a clean /.well-known/x402 manifest (x402-manifest-forge builds one) - aggregators like agent-tools.cloud merge from those sources, so one good manifest can cascade into several listings`;

    return {
      ok: true,
      result: {
        verdict: graded.verdict,
        host,
        found_count: graded.found_count,
        checked: graded.checked,
        unreachable_count: graded.unreachable,
        directories,
        headline,
        action,
        source_note: "live keyless queries to x402-list.com (CC BY 4.0), agent-tools.cloud, mppscan.com on call time; presence is a point-in-time answer, not a contract",
        context_note:
          "pair with x402-preflight before submitting anywhere, x402-listing-quality to score the draft, and x402-payto-stability to keep the listing you already have",
      },
    };
  },
};

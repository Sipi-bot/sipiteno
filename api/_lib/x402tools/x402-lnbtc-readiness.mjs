import { wrapFetch } from "../ssrf-guard.mjs";
// x402-lnbtc-readiness: is this paid endpoint ready for the Lightning x402
// channel that the AgentPay402 MCP alpha (x402 Inc., 13-14 Dec 2026) put in
// front of Claude and Muse agents - L402 / lnbtc scheme extension over
// Lightning? 3 of 7 seller services tested on that channel failed data
// retrieval; this scan tells a seller if they are ready before agents churn.
// Four plain keyless GETs:
//   1) https://<origin>/.well-known/x402 manifest - lightning/lnbtc/L402
//      mentions in resource descriptions or the manifest itself
//   2) bare GET of the url - 402 challenge accepts[] scheme lnbtc|l402,
//      howto lightning mentions
//   3) challenge extensions - lightning rails
//   4) /.well-known/ai-plugin.json and /llms.txt - lightning mentions
// Verdict ready / partial / absent + 1-3 concrete steps. Cached 15 min.
// Charged $0.002 when the scan resolves. Preview at
// /api/x402/x402-lnbtc-readiness-preview.

import { Buffer } from "node:buffer";

const LIGHTNING_RE = /lightning|lnbtc|l402/i;
const SCHEME_RE = /^(lnbtc|l402)$/i;
const TTL_MS = 15 * 60 * 1000;
let cache = { byUrl: new Map() };

function maybeParse(x) {
  if (x && typeof x === "object") return x;
  try {
    const v = JSON.parse(String(x ?? ""));
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

function decodeB64(s) {
  try {
    return maybeParse(Buffer.from(String(s).trim(), "base64").toString("utf8"));
  } catch {
    return null;
  }
}

function headerGet(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === "function") return headers.get(name);
  return headers[name] ?? headers[name.toLowerCase()] ?? null;
}

async function getText(f, url) {
  try {
    const res = await f(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(5000) });
    const text = await res.text().catch(() => "");
    return { status: res.status, ok: res.ok, text: String(text || ""), headers: res.headers };
  } catch {
    return null;
  }
}

// Pull the x402 challenge out of a bare GET: JSON body with accepts[], or a
// base64 PAYMENT-REQUIRED header (x402 v2), or a bare JSON object.
function extractChallenge(res) {
  const body = maybeParse(res.text);
  if (body && (Array.isArray(body.accepts) || body.accepts || body.extensions)) return body;
  const h = headerGet(res.headers, "payment-required");
  if (h) {
    const d = decodeB64(h);
    if (d && typeof d === "object") return d;
  }
  return body;
}

function asText(x) {
  if (x == null) return "";
  if (typeof x === "string") return x;
  try { return JSON.stringify(x); } catch { return String(x); }
}

export function gradeChecks(checks) {
  const okCount = checks.filter((c) => c.ok).length;
  const scheme = checks.find((c) => c.id === "accepts_scheme");
  const ready = !!(scheme?.ok && okCount >= 2);
  const verdict = ready ? "ready" : okCount > 0 ? "partial" : "absent";
  return { ready, verdict, okCount };
}

export function buildSteps(checks, origin, url) {
  const steps = [];
  const scheme = checks.find((c) => c.id === "accepts_scheme");
  const howto = checks.find((c) => c.id === "howto_lightning");
  const manifest = checks.find((c) => c.id === "manifest_lightning");
  const docs = checks.find((c) => c.id === "docs_lightning");
  if (!scheme?.ok) steps.push(`add an accepts[] entry with scheme "lnbtc" (or "l402") to the 402 challenge at ${url} so Lightning-paying agents (AgentPay402 / L402 channel) can pay you`);
  if (scheme?.ok && !howto?.ok) steps.push("document the Lightning preimage flow in the challenge howto so agents can verify settlement after paying");
  if (!manifest?.ok) steps.push(`mention lnbtc/L402 support in ${origin}/.well-known/x402 so discovery agents see the Lightning rail before they probe`);
  if (!docs?.ok) steps.push("list the endpoint with its lnbtc scheme in AgentPay402 and mention lightning support in /.well-known/ai-plugin.json or llms.txt");
  if (!steps.length) steps.push("no steps needed: endpoint answers the AgentPay402 Lightning x402 channel; re-scan after any pricing or scheme change");
  return steps.slice(0, 3);
}

export const lnbtcReadinessTool = {
  slug: "x402-lnbtc-readiness",
  path: "/api/x402/x402-lnbtc-readiness",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno lnbtc Readiness",
  tags: ["x402", "lightning", "lnbtc", "l402", "agents", "readiness"],
  description:
    "x402-lnbtc-readiness: is your paid endpoint ready for Lightning x402 buyers? Send a URL and we probe, keyless: your /.well-known/x402 manifest, the bare 402 challenge (accepts[] scheme lnbtc or l402, howto, extensions) and ai-plugin.json / llms.txt for lightning mentions. Verdict ready / partial / absent plus 1-3 concrete fixes: add an lnbtc accept, document the preimage flow, list in AgentPay402. Charged $0.002 when the scan resolves.",
  params: {
    url: { description: "paid endpoint (or site origin) to scan, e.g. https://seller.com/api/weather" },
  },
  required: ["url"],
  exampleQuery: { url: "https://sipiteno.com/api/x402/x402-seller-score" },
  outputSchema: {
    type: "object",
    properties: { url: { type: "string" }, ready: { type: "boolean" }, checks: { type: "array" }, verdict: { type: "string" }, steps: { type: "array" }, checked_at: { type: "string" } },
    required: ["url", "ready", "verdict", "checks", "steps"],
  },
  outputExample: {
    url: "https://seller.com/api/weather",
    ready: true,
    checks: [
      { id: "manifest_lightning", ok: true, detail: "manifest mentions lightning/lnbtc/L402" },
      { id: "accepts_scheme", ok: true, detail: "challenge accepts[] includes scheme lnbtc" },
      { id: "howto_lightning", ok: true, detail: "howto mentions lightning settlement" },
      { id: "extensions_lightning", ok: true, detail: "challenge extensions mention lightning rails" },
      { id: "docs_lightning", ok: true, detail: "ai-plugin.json or llms.txt mentions lightning" },
    ],
    verdict: "ready",
    steps: ["no steps needed: endpoint answers the AgentPay402 Lightning x402 channel; re-scan after any pricing or scheme change"],
    checked_at: "2026-12-15T10:00:00.000Z",
  },
  validate(q) {
    let u = String(q?.url ?? "").trim();
    if (!u) return { ok: false, error: "url_required", hint: "a paid endpoint or origin, e.g. https://seller.com/api/tool" };
    if (!/^https?:\/\//.test(u)) u = "https://" + u;
    try {
      const p = new URL(u);
      if (!/^https?:$/.test(p.protocol) || !p.hostname.includes(".")) throw new Error();
      if (u.length > 500) return { ok: false, error: "bad_url" };
      return { ok: true, value: { url: u, origin: p.origin } };
    } catch {
      return { ok: false, error: "bad_url", hint: "a URL like https://seller.com/api/tool" };
    }
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = wrapFetch(fetchImpl);
    const now = Date.now();
    const hit = cache.byUrl.get(v.url);
    if (hit && now - hit.at < TTL_MS) {
      return { ok: true, result: { ...hit.core, checked_at: new Date(now).toISOString() } };
    }
    const origin = v.origin || new URL(v.url).origin;
    // (1) /.well-known/x402 manifest
    const man = await getText(_f, origin + "/.well-known/x402");
    const manHit = !!(man && man.text && LIGHTNING_RE.test(man.text));
    // (2) bare GET -> challenge
    const bare = await getText(_f, v.url);
    const challenge = bare ? extractChallenge(bare) : null;
    const accepts = Array.isArray(challenge?.accepts) ? challenge.accepts.filter((a) => a && typeof a === "object") : [];
    const schemes = accepts.map((a) => String(a.scheme || "").trim().toLowerCase());
    const schemeHit = accepts.some((a) => SCHEME_RE.test(String(a.scheme || "").trim()));
    const howtoText = asText(challenge?.howto ?? challenge?.how_to ?? challenge?.error ?? "");
    const howtoHit = !!(challenge && howtoText && LIGHTNING_RE.test(howtoText));
    // (3) challenge extensions -> lightning rails
    const extText = asText(challenge?.extensions ?? "");
    const extHit = !!(challenge && extText && LIGHTNING_RE.test(extText));
    // (4) ai-plugin.json / llms.txt
    const plugin = await getText(_f, origin + "/.well-known/ai-plugin.json");
    const llms = await getText(_f, origin + "/llms.txt");
    const docsHit = !!((plugin && plugin.text && LIGHTNING_RE.test(plugin.text)) || (llms && llms.text && LIGHTNING_RE.test(llms.text)));

    // settle only on a real answer: endpoint and well-known files all dead -> no charge
    if (!bare && !man && !plugin && !llms) {
      return { ok: false, status: 502, error: "target_unreachable", note: "no payment was taken", detail: `could not reach ${v.url} or the ${origin} well-known files` };
    }

    const checks = [
      { id: "manifest_lightning", ok: manHit, detail: manHit ? "manifest mentions lightning/lnbtc/L402" : man && man.text ? "manifest found, no lightning/lnbtc/L402 mention" : "no /.well-known/x402 manifest found" },
      {
        id: "accepts_scheme",
        ok: schemeHit,
        detail: schemeHit
          ? `challenge accepts[] includes scheme ${schemes.filter((s) => SCHEME_RE.test(s)).join(" and ")}`
          : bare
            ? challenge
              ? accepts.length
                ? `challenge accepts[] schemes: ${schemes.join(", ") || "(none)"} - no lnbtc/l402`
                : "challenge has no accepts[] entries"
              : "endpoint answered but returned no x402 challenge"
            : "bare GET of the endpoint failed",
      },
      { id: "howto_lightning", ok: howtoHit, detail: howtoHit ? "howto mentions lightning settlement" : challenge ? "no lightning mention in the challenge howto" : "no challenge to read a howto from" },
      { id: "extensions_lightning", ok: extHit, detail: extHit ? "challenge extensions mention lightning rails" : challenge ? "challenge extensions do not mention lightning rails" : "no challenge extensions found" },
      { id: "docs_lightning", ok: docsHit, detail: docsHit ? "ai-plugin.json or llms.txt mentions lightning" : "no lightning mention in ai-plugin.json / llms.txt (or files absent)" },
    ];
    const { ready, verdict } = gradeChecks(checks);
    const steps = buildSteps(checks, origin, v.url);
    const core = { url: v.url, ready, checks, verdict, steps };
    cache.byUrl.set(v.url, { at: now, core });
    return { ok: true, result: { ...core, checked_at: new Date(now).toISOString() } };
  },
};

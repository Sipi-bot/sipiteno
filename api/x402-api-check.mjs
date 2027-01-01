// Free x402 API Check - third inbound funnel (analog of securityheaders.com).
// Sellers launch paid endpoints that answer 402 but with an envelope agents
// cannot parse, or a payTo address that is not a valid address. The catalog
// scanner kept finding such cases. This grades the 4 signals an x402 agent
// client needs before it will ever pay: a 402 response, a machine-readable
// envelope (WWW-Authenticate X-402 header or accepts[] JSON body), a valid
// EVM payTo address, and a sane positive price. Free here (browser-facing);
// agents get the deterministic verdict via the paid catalog endpoints.
import { pinnedRedirectFetch } from "./_lib/ssrf-pinned-fetch.mjs";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  clientIp, probeRateLimit, verifyOwnership, runBypassProbes, howToProve,
  logProbeRun, pathShape, FIX_TEXT, SOURCES, OWNERSHIP_PATH, PROBE_CAP, PROBE_WINDOW_MS,
} from "./_lib/api-check-bypass-probes.mjs";

const FETCH_TIMEOUT_MS = 6000;
const MAX_TXT_BYTES = 60000;

function badRequest(res, message) {
  res.status(400).json({ error: message });
}

// SSRF guard: public http(s) URLs only - no credentials, no private hosts.
function normalizeTarget(raw) {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 300) return null;
  let url = raw.trim();
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  let parsed;
  try { parsed = new URL(url); } catch { return null; }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (parsed.username || parsed.password || parsed.port || parsed.search) return null;
  const host = parsed.hostname.toLowerCase();
  if (!/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/.test(host)) return null;
  if (/^(localhost|.*\.local|.*\.internal|.*\.localhost)$/.test(host)) return null;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return null;
  parsed.pathname = parsed.pathname.replace(/\/+$/, "") || "/";
  parsed.hash = "";
  return parsed.toString();
}

// DNS-pinned fetch: the socket connects only to a validated public address,
// every redirect hop is re-validated, https->http downgrades are refused.
// Any guard error fails closed to the existing unreachable result.
async function fetchUrl(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await pinnedRedirectFetch(url, {
      signal: controller.signal,
      redirect: "manual",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; X402ApiCheck/1.0; +https://sipiteno.com/x402-api-check)" },
    }, { deadlineMs: FETCH_TIMEOUT_MS });
    const reader = res.body?.getReader();
    let text = "";
    if (reader) {
      let total = 0;
      while (total < MAX_TXT_BYTES) {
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

const HEX40 = /^0x[a-fA-F0-9]{40}$/;

export default async function handler(req, res) {
  const url = new URL(req.url, "https://sipiteno.com");
  const target = normalizeTarget(url.searchParams.get("url") || "");
  if (!target) return badRequest(res, "send url= as a public http(s) endpoint, e.g. url=https://acme.dev/api/meteo");

  const probe = await fetchUrl(target);
  const wwwAuth = probe.headers.get("www-authenticate") || "";
  const isHeaderEnvelope = /^x-402\b/i.test(wwwAuth.trim());
  let bodyEnvelope = null;
  if (!isHeaderEnvelope && probe.status === 402) {
    try {
      const body = JSON.parse(probe.text);
      const acc = body?.accepts || body?.x402Version && body?.accepts;
      if (Array.isArray(acc) && acc.length > 0) bodyEnvelope = acc[0];
    } catch { /* body is not an x402 JSON envelope */ }
  }
  const envelope = isHeaderEnvelope ? { header: wwwAuth } : bodyEnvelope;

  // payTo: from header params or JSON body.
  let payTo = null;
  if (isHeaderEnvelope) {
    const m = wwwAuth.match(/payTo\s*=\s*"([^"]+)"/i) || wwwAuth.match(/pay_to\s*=\s*"([^"]+)"/i);
    if (m) payTo = m[1];
  } else if (envelope) {
    payTo = envelope.payTo || envelope.pay_to || null;
  }
  const payToValid = typeof payTo === "string" && HEX40.test(payTo);

  // price: maxAmountRequired (base units string) or amount.
  let priceRaw = null;
  if (isHeaderEnvelope) {
    const m = wwwAuth.match(/(?:maxAmountRequired|amount)\s*=\s*"([^"]+)"/i);
    if (m) priceRaw = m[1];
  } else if (envelope) {
    priceRaw = envelope.maxAmountRequired || envelope.amount || null;
  }
  let priceOk = false;
  let priceUsd = null;
  if (priceRaw !== null && priceRaw !== undefined) {
    const n = Number(priceRaw);
    if (Number.isFinite(n) && n > 0) {
      // x402 spec: maxAmountRequired is in atomic units of the asset (USDC = 6 decimals),
      // so integer values are base units; values with a decimal point are plain dollars.
      priceUsd = n % 1 !== 0 ? n : n / 1e6;
      priceOk = priceUsd > 0 && priceUsd <= 500;
    }
  }

  const responds402 = probe.status === 402;
  const parseable = Boolean(envelope);

  const checks = [
    { check: "payment_required", pass: responds402, note: responds402
      ? "endpoint answers HTTP 402 - agents treat it as a paid resource"
      : probe.status === 200
        ? "endpoint answers 200 with no payment wall - agents will consume it free and never see a paid tier"
        : `endpoint answered HTTP ${probe.status === 0 ? "nothing (unreachable)" : probe.status} - agents cannot evaluate payment at all` },
    { check: "parseable_x402_envelope", pass: parseable, note: parseable
      ? (isHeaderEnvelope ? "WWW-Authenticate X-402 header present - agent clients read payment terms from it" : "JSON accepts[] envelope present - agent clients read payment terms from it")
      : "no machine-readable x402 envelope found (need WWW-Authenticate X-402 header or accepts[] JSON on the 402) - agents cannot tell what to pay" },
    { check: "valid_pay_to", pass: payToValid, note: payToValid
      ? `payTo ${payTo.slice(0, 8)}...${payTo.slice(-6)} is a valid EVM address`
      : payTo ? `payTo "${String(payTo).slice(0, 20)}" is not a valid 0x address - payment would fail or funds would be unrecoverable`
        : "no payTo address in the envelope - agents cannot route payment" },
    { check: "sane_price", pass: priceOk, note: priceOk
      ? `price parses to ~$${priceUsd} per call - inside a range agents can approve`
      : priceRaw === null ? "no price field found in the envelope - agents cannot size the spend against their budget"
        : `price "${String(priceRaw).slice(0, 24)}" does not parse to a positive per-call amount under $500 (integer values are read as USDC base units)` },
  ];
  const passed = checks.filter((c) => c.pass).length;

  let verdict, headline;
  if (responds402 && passed === 4) {
    verdict = "x402_ready";
    headline = "Agents can parse, route and pay this endpoint today.";
  } else if (responds402 && passed >= 2) {
    verdict = "partial_x402";
    headline = `The endpoint asks for payment but ${4 - passed} envelope signal${4 - passed > 1 ? "s are" : " is"} broken - agents will skip it at the payment step.`;
  } else if (probe.status === 200) {
    verdict = "free_endpoint";
    headline = "This endpoint is free - there is no paid tier for agents to buy, and no revenue.";
  } else {
    verdict = "not_selling";
    headline = passed >= 2 ? `Partial signals only (${passed}/4) - agents cannot buy this endpoint.` : "No working payment flow found - agents cannot buy this endpoint.";
  }

  const bypass = await gatedBypassProbes(req, res, target);

  return res.status(200).json({
    target,
    status_probed: probe.status,
    signals_passed: passed,
    checks,
    verdict,
    headline,
    what_next: verdict === "x402_ready"
      ? "Your endpoint is x402-ready. Keep the envelope stable across deploys - agents cache payment terms, and a silent change breaks returning buyers."
      : "The x402 Listing Kit includes the exact 402 envelope snippets (header and JSON form) that pass every agent client we tested - copy-paste, no protocol study.",
    kit_url: "https://buy.stripe.com/28E14m5cLdVKeMS8E00x21z",
    paid_endpoint: "x402 catalog: search listing or discovery audit at sipiteno.com/x402-tools",
    bypass_probes: bypass,
  });
}

// HEAD and %2F probes run only after the caller proves control of the target host.
async function gatedBypassProbes(req, res, target) {
  const host = new URL(target).hostname.toLowerCase();
  const url = new URL(req.url, "https://sipiteno.com");
  const token = url.searchParams.get("ownership_token");
  const base = {
    ownership_proof: {
      method: "well-known token file",
      file: "https://" + host + OWNERSHIP_PATH,
      parameter: "ownership_token",
    },
  };
  if (token === null || token === "") {
    return {
      status: "skipped_no_ownership",
      ...base,
      how_to_prove_ownership: howToProve(host),
    };
  }

  const ip = clientIp(req);
  const rl = probeRateLimit(ip);
  res.setHeader("X-RateLimit-Limit", String(PROBE_CAP));
  res.setHeader("X-RateLimit-Remaining", String(rl.remaining));
  if (!rl.ok) {
    res.setHeader("Retry-After", String(rl.retry_after_s));
    logProbeRun({ ip, host, path_shape: pathShape(target), outcome: "rate_limited", flagged: false });
    return {
      status: "skipped_rate_limited",
      ...base,
      retry_after_s: rl.retry_after_s,
      limit: PROBE_CAP + " gated probe requests per IP per " + Math.round(PROBE_WINDOW_MS / 60000) + " minutes",
      how_to_prove_ownership: howToProve(host),
    };
  }

  const own = await verifyOwnership(host, token);
  logProbeRun({ ip, host, ownership_check: own.verified ? "verified" : "failed" });
  if (!own.verified) {
    return {
      status: "skipped_no_ownership",
      ...base,
      ownership_verified: false,
      ownership_detail: own.reason,
      how_to_prove_ownership: howToProve(host),
    };
  }

  const { probes, flagged } = await runBypassProbes(target);
  logProbeRun({
    ip,
    host,
    path_shape: pathShape(target),
    outcome: "ran",
    statuses: probes.map((p) => ({ probe: p.probe, status: p.status })),
    flagged,
  });
  return {
    status: "ran",
    ...base,
    ownership_verified: true,
    probes,
    flagged,
    label: flagged ? "possible unpaid access" : null,
    fix: flagged ? FIX_TEXT : null,
    sources: SOURCES,
    note: "Results describe only the requests made here. Redirects are not followed. Response bodies are not stored or returned.",
  };
}

// GET /api/preflight-check?url=<endpoint>
// Instant free 402 Preflight: unpaid probes only, never pays, signs or settles.
// SSRF: parsePublicUrl + guardedFetch from _lib/x402tools/net.mjs refuse private,
// localhost, metadata and credential URLs. Rate limited per IP, in memory.
import { guardedFetch, parsePublicUrl } from "./_lib/x402tools/net.mjs";
import { preflightTool } from "./_lib/x402tools/preflight.mjs";

const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 3600e3);
  arr.push(now); hits.set(ip, arr);
  return arr.length > 20;
}
const LEAK_FIX = {
  returned_content_without_payment: "Endpoint returned content without payment. Return HTTP 402 with an x402 challenge for unpaid calls.",
  not_a_402_response: "Unpaid call did not return 402. Buyer agents cannot discover price or payTo. Return a valid 402 challenge.",
  "402_without_x402_challenge": "402 without a parseable x402 challenge. Add accepts with scheme, network, asset, amount and payTo.",
  header_and_body_challenge_differ: "Header and body challenges differ. Make PAYMENT-REQUIRED header and JSON body agree on version, price and payTo.",
  no_payment_options: "Challenge has no payment options. Add at least one accepts entry.",
  no_known_usdc_option: "No known USDC option. Offer native USDC on a supported network.",
  testnet_only: "Testnet only. Add a mainnet USDC option for real buyers.",
  multiple_pay_to_addresses_on_one_network: "Multiple payTo addresses on one network. Use one stable payTo per network.",
  price_above_your_max: "Price is high for a first paid call. Consider a cheaper hero task.",
};
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  const ip = String(req.headers["x-forwarded-for"] || "unknown").split(",")[0].trim();
  if (rateLimited(ip)) return res.status(429).json({ ok: false, error: "rate_limited", detail: "20 checks per hour. Recheck later." });
  const raw = (req.query && req.query.url) || "";
  const parsed = parsePublicUrl(/^https?:\/\//i.test(String(raw)) ? String(raw) : "https://" + String(raw).trim());
  if (!parsed.ok) return res.status(400).json({ ok: false, error: parsed.error || "invalid_url", detail: "Public https endpoint URL required. Private, localhost and credential URLs are refused." });
  const url = parsed.url.href;
  const origin = parsed.url.origin;
  try {
    const out = await preflightTool.run({ url, maxUsd: 1, method: null }, { fetch });
    const result = (out && out.result) || {};
    const flags = result.flags || result.analysis?.flags || [];
    const verdict = String(result.verdict || "").toLowerCase();
    let score = verdict === "allow" || verdict === "pass" ? Math.max(80, 100 - flags.length * 4)
      : verdict === "warn" ? Math.max(50, 75 - flags.length * 5)
      : Math.max(10, 40 - flags.length * 5);
    const checks = [];
    for (const [path, label] of [["/llms.txt", "llms.txt discovery"], ["/.well-known/x402.json", "x402.json discovery"]]) {
      try {
        const r = await fetch(origin + path, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Sipiteno-Preflight/1.0 (+https://sipiteno.com/preflight)" } });
        checks.push({ check: label, status: r.status, pass: r.status === 200 });
        if (r.status !== 200) score -= 5;
      } catch { checks.push({ check: label, status: null, pass: false, note: "not checked, fetch failed" }); }
    }
    score = Math.max(0, Math.min(100, score));
    const leaks = flags.slice(0, 3).map((f) => ({ code: f, fix: LEAK_FIX[f] || "See evidence in the full report." }));
    for (const c of checks) if (!c.pass && leaks.length < 3) leaks.push({ code: "missing_discovery", fix: "Publish " + c.check.split(" ")[0] + " so agents can find your routes and prices." });
    return res.status(200).json({
      ok: true, url, checked_at: new Date().toISOString(), rubric: "v1.0-instant",
      score, band: score >= 90 ? "Agent-ready" : score >= 75 ? "Payable, leaking" : score >= 50 ? "Listed but bouncing" : score >= 25 ? "Broken for buyers" : "Unreachable or not payable",
      verdict: result.verdict || null, flags, top_leaks: leaks, discovery_checks: checks,
      evidence: result, paid_path_tested: false,
      note: "Unpaid probes only. We never pay, sign or settle. Score is not certification and not a revenue promise.",
      next: "Fix and recheck free. Done for you: Fix Pack $29 credited toward Sprint or Audit, see /audit. Full report: email sales@sipiteno.com with this URL.",
    });
  } catch (e) {
    return res.status(200).json({ ok: true, url, checked_at: new Date().toISOString(), score: 19, band: "Unreachable or not payable", top_leaks: [{ code: "unreachable", fix: "Endpoint did not answer an unpaid probe. Check uptime, TLS and timeouts, then recheck free." }], paid_path_tested: false, note: "Unpaid probe failed, capped at 19. Not checked means not checked." });
  }
}

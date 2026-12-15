// x402-payee-binding-check: is this x402 endpoint actually bound to one stable payee?
// Given a URL, fetch it twice with a plain GET (no payment header, the endpoint is never
// paid) and check the unpaid 402 challenge for a consistent single-wallet binding:
//  1. status 402 present,
//  2. exactly one accept with a payTo field (single wallet),
//  3. payTo identical across the two fetches (stability, no wallet swap),
//  4. amount identical across fetches and a positive integer string,
//  5. resource.url matches the requested URL (no downgrade/substitution),
//  6. x402Version === 2,
//  7. scheme === "exact" and network starts with "eip155:".
// Verdict: bound (all 7 pass) / partial / unbound. Target responses cached 5 min per URL.
// Charged $0.003 when the checks resolve.
import { wrapFetch } from "../ssrf-guard.mjs";
import net from "node:net";

const UA = "SipitenoX402PayeeBindingCheck/1.0 (+https://sipiteno.com; read-only, never pays)";
const NOTE =
  "The endpoint was fetched twice without paying. bound = the same single wallet asked for the same price on both fetches; partial = some checks failed; unbound = none held. Signals, not guarantees: a bound verdict does not prove the API returns correct data.";
const CACHE_TTL = 5 * 60 * 1000;
const cache = new Map(); // url -> { at, snaps }

function cacheGet(url) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.snaps;
  if (hit) cache.delete(url);
  return null;
}

function cacheSet(url, snaps) {
  if (cache.size > 500) cache.clear();
  cache.set(url, { at: Date.now(), snaps });
}

async function toSnap(r) {
  const headers = {};
  const h = r.headers;
  if (h && typeof h.forEach === "function") h.forEach((v, k) => { headers[String(k).toLowerCase()] = v; });
  else if (h && typeof h.get === "function") { const v = h.get("payment-required"); if (v != null) headers["payment-required"] = v; }
  else if (h) for (const [k, v] of Object.entries(h)) headers[String(k).toLowerCase()] = v;
  let bodyText = "";
  try { bodyText = String(await r.text()).slice(0, 100000); } catch {}
  return { status: r.status, headers, bodyText };
}

// x402 v2 keeps the challenge in the PAYMENT-REQUIRED header; older/partial servers put it in the body.
function parseChallenge(snap) {
  const h = snap.headers["payment-required"];
  if (h) {
    try {
      const j = JSON.parse(h);
      if (j && typeof j === "object") return j;
    } catch {}
  }
  try {
    const j = JSON.parse(snap.bodyText);
    if (j && typeof j === "object" && (j.accepts || j.x402Version != null || j.resource)) return j;
  } catch {}
  return null;
}

const short = (s) => (s && String(s).length > 16 ? String(s).slice(0, 10) + "…" + String(s).slice(-6) : String(s ?? "none"));
const isPosIntAmount = (a) => typeof a === "string" && /^[0-9]+$/.test(a) && BigInt(a) > 0n;

export function buildChecks(url, snaps) {
  const [s1, s2] = snaps;
  const c1 = parseChallenge(s1);
  const c2 = parseChallenge(s2);
  const acc1 = c1 && Array.isArray(c1.accepts) ? c1.accepts : [];
  const acc2 = c2 && Array.isArray(c2.accepts) ? c2.accepts : [];
  const withPayTo1 = acc1.filter((a) => a && a.payTo != null && String(a.payTo).length > 0);
  const withPayTo2 = acc2.filter((a) => a && a.payTo != null && String(a.payTo).length > 0);
  const payTo1 = withPayTo1[0] ? String(withPayTo1[0].payTo).toLowerCase() : null;
  const payTo2 = withPayTo2[0] ? String(withPayTo2[0].payTo).toLowerCase() : null;
  const amt1 = withPayTo1[0] ? withPayTo1[0].amount : undefined;
  const amt2 = withPayTo2[0] ? withPayTo2[0].amount : undefined;
  const resUrl = c1 && c1.resource ? c1.resource.url : undefined;
  const best = withPayTo1[0] || acc1[0] || null;

  const checks = [];
  const add = (id, ok, detail) => checks.push({ id, ok: Boolean(ok), detail });

  add(
    "status_402_present",
    s1.status === 402 && s2.status === 402,
    `unpaid fetches returned HTTP ${s1.status} and ${s2.status} (both must be 402)`
  );
  add(
    "single_pay_to_accept",
    withPayTo1.length === 1,
    withPayTo1.length === 1
      ? "challenge has exactly one accept with a payTo wallet"
      : `challenge has ${withPayTo1.length} accepts with a payTo field (need exactly one)`
  );
  add(
    "pay_to_stable",
    payTo1 != null && payTo1 === payTo2,
    payTo1 != null && payTo1 === payTo2
      ? `same wallet ${short(payTo1)} on both fetches`
      : `wallet not stable across fetches (${short(payTo1)} -> ${short(payTo2)})`
  );
  add(
    "amount_stable_positive_int",
    amt1 != null && amt1 === amt2 && isPosIntAmount(amt1),
    amt1 === amt2 && isPosIntAmount(amt1)
      ? `same amount ${amt1} (atomic units) on both fetches`
      : `amount not a stable positive integer string (${JSON.stringify(amt1)} vs ${JSON.stringify(amt2)})`
  );
  add(
    "resource_url_matches",
    typeof resUrl === "string" && resUrl === url,
    typeof resUrl === "string" && resUrl === url
      ? "challenge resource.url matches the requested URL"
      : `challenge resource.url ${JSON.stringify(resUrl ?? null)} does not match the requested URL ${JSON.stringify(url)}`
  );
  add(
    "x402_version_2",
    c1 != null && c1.x402Version === 2,
    c1 && c1.x402Version === 2 ? "challenge advertises x402Version 2" : `x402Version is ${JSON.stringify(c1 ? c1.x402Version : null)} (need 2)`
  );
  add(
    "scheme_exact_eip155",
    Boolean(best) && best.scheme === "exact" && String(best.network || "").startsWith("eip155:"),
    best ? `scheme ${JSON.stringify(best.scheme ?? null)}, network ${JSON.stringify(best.network ?? null)} (need exact + eip155:*)` : "no accept entry to check scheme/network"
  );

  return checks;
}

export const payeeBindingCheckTool = {
  slug: "x402-payee-binding-check",
  path: "/api/x402/x402-payee-binding-check",
  method: "GET",
  priceAtomic: 3000,
  priceLabel: "0.003",
  serviceName: "Sipiteno x402 Payee Binding Check",
  tags: ["x402", "trust", "payee", "wallet", "payments", "agents"],
  description:
    "x402 payee binding check: verify an x402 endpoint keeps asking one stable wallet for one stable price before you pay. We GET the URL twice unpaid and check: 402 challenge, one accept with a payTo wallet, same wallet and same integer amount both fetches, resource.url matching the request, x402Version 2, scheme exact on eip155. Returns per-check results and a bound / partial / unbound verdict. Params: url (required). $0.003 USDC on Base. Free preview at /api/x402/x402-payee-binding-check-preview.",
  params: {
    url: { description: "The x402 endpoint URL to check (https public host).", pattern: "^https?://" },
  },
  required: ["url"],
  exampleQuery: { url: "https://sipiteno.com/api/x402/email-check" },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" },
      checks: { type: "array", items: { type: "object", properties: { id: { type: "string" }, ok: { type: "boolean" }, detail: { type: "string" } }, required: ["id", "ok"] } },
      bound: { type: "integer", minimum: 0, maximum: 7 },
      verdict: { type: "string", enum: ["bound", "partial", "unbound"] },
      checked_at: { type: "string" },
      note: { type: "string" },
    },
    required: ["url", "checks", "bound", "verdict", "checked_at"],
  },
  outputExample: {
    url: "https://sipiteno.com/api/x402/email-check",
    checks: [
      { id: "status_402_present", ok: true, detail: "unpaid fetches returned HTTP 402 and 402 (both must be 402)" },
      { id: "single_pay_to_accept", ok: true, detail: "challenge has exactly one accept with a payTo wallet" },
      { id: "pay_to_stable", ok: true, detail: "same wallet 0xe30f9cf8…8e4b85 on both fetches" },
      { id: "amount_stable_positive_int", ok: true, detail: "same amount 5000 (atomic units) on both fetches" },
      { id: "resource_url_matches", ok: true, detail: "challenge resource.url matches the requested URL" },
      { id: "x402_version_2", ok: true, detail: "challenge advertises x402Version 2" },
      { id: "scheme_exact_eip155", ok: true, detail: 'scheme "exact", network "eip155:8453" (need exact + eip155:*)' },
    ],
    bound: 7,
    verdict: "bound",
    checked_at: "2026-12-15T10:00:00.000Z",
    note: NOTE,
  },
  validate(q) {
    const raw = String(q?.url || "").trim();
    let u;
    try { u = new URL(raw); } catch { return { ok: false, error: "invalid_url", hint: "pass ?url=https://host/path of the x402 endpoint" }; }
    if (u.protocol !== "http:" && u.protocol !== "https:") return { ok: false, error: "invalid_url", hint: "only http(s) URLs are checked" };
    if (u.username || u.password) return { ok: false, error: "invalid_url", hint: "URLs with credentials are not checked" };
    if (u.port && u.port !== "80" && u.port !== "443") return { ok: false, error: "invalid_url", hint: "only default ports 80/443" };
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host || host.includes("@")) return { ok: false, error: "invalid_url", hint: "pass ?url=https://host/path of the x402 endpoint" };
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return { ok: false, error: "invalid_url", hint: "public hosts only" };
    if (net.isIPv4(host)) {
      const [a, b] = host.split(".").map(Number);
      const priv = a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
      if (priv) return { ok: false, error: "invalid_url", hint: "private IP literals are not checked" };
    } else if (host.includes(":")) {
      const s = host.toLowerCase();
      if (s === "::" || s === "::1" || s.startsWith("fe80") || s.startsWith("fc") || s.startsWith("fd")) return { ok: false, error: "invalid_url", hint: "private IP literals are not checked" };
    } else if (!host.includes(".")) {
      return { ok: false, error: "invalid_url", hint: "a public hostname like api.seller.com" };
    }
    return { ok: true, value: { url: u.toString() } };
  },
  async run({ url }, { fetch: fetchImpl } = {}) {
    const _f = wrapFetch(fetchImpl || globalThis.fetch);
    const headers = { Accept: "application/json, text/plain", "User-Agent": UA };
    let snaps = cacheGet(url);
    if (!snaps) {
      try {
        const r1 = await _f(url, { method: "GET", headers, signal: AbortSignal.timeout(10000) });
        const r2 = await _f(url, { method: "GET", headers, signal: AbortSignal.timeout(10000) });
        snaps = [await toSnap(r1), await toSnap(r2)];
        cacheSet(url, snaps);
      } catch (e) {
        const code = String((e && e.message) || e);
        if (/^(blocked_|invalid_url|dns_failure|too_many_redirects)/.test(code)) {
          return { ok: false, status: 400, error: code, note: "this URL is not fetchable by the checker; no payment was taken" };
        }
        return { ok: false, status: 424, error: "endpoint_unreachable", note: "the URL could not be reached, so no payment was taken", detail: code.slice(0, 120) };
      }
    }
    const checks = buildChecks(url, snaps);
    const bound = checks.filter((c) => c.ok).length;
    const verdict = bound === checks.length ? "bound" : bound === 0 ? "unbound" : "partial";
    return { ok: true, result: { url, checks, bound, verdict, checked_at: new Date().toISOString(), note: NOTE } };
  },
};

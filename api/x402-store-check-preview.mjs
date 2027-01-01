// Free preview for the paid store-check route: GET /api/x402-store-check-preview?domain=
// Runs the real backend check for the requested domain (or the demo domain), returns a
// truncated taste. No payment, nothing stored, rate limited. Paid endpoint is untouched.
import { runAgenticHealth, isValidStoreDomain, AUDIT_DEADLINE_MS } from "./_lib/store-agentic-health.mjs";
import { storeCheckWouldCharge } from "./_lib/store-check-result.mjs";
import { mergeStoreResult } from "./x402-store-check.mjs";

const DEFAULT_DOMAIN = "mudwtr.com";
const DOMAIN_RE = /^[a-z0-9.-]+\.[a-z]{2,}$/;
const hits = new Map();
const RATE = 10; // real backend calls are expensive: previews per hour per IP
const WINDOW = 3600e3;

function truncate(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    if (value.length <= 140) return value;
    return value.slice(0, 140) + "…(truncated)";
  }
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) return { _note: `array of ${value.length}`, first: value.slice(0, 2).map((v) => truncate(v, depth + 1)) };
  if (depth > 3) return "(deep object truncated)";
  const out = {};
  for (const [k, v] of Object.entries(value)) out[k] = truncate(v, depth + 1);
  return out;
}

export default async function handler(req, res, deps = {}) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  const ip = String((req.headers && (req.headers["x-forwarded-for"] || req.headers["x-real-ip"])) || "local").split(",")[0].trim();
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < WINDOW);
  if (list.length >= RATE) return res.status(429).json({ error: "preview_limit", limit: `${RATE} previews per hour per IP`, paid: "/api/x402-store-check", charged: false });
  list.push(now); hits.set(ip, list);
  const domain = String(req.query.domain || DEFAULT_DOMAIN).trim().toLowerCase();
  if (!isValidStoreDomain(domain)) return res.status(400).json({ preview: true, charged: false, error: "invalid_domain", hint: "example: ?domain=example.com", paid_endpoint: "/api/x402-store-check" });
  const fetchImpl = deps.fetch || fetch;
  const deadlineAt = Date.now() + (deps.auditDeadlineMs || AUDIT_DEADLINE_MS);
  let result = null;
  let backendAnswered = false;
  try {
    const budget = Math.max(1, Math.min(5000, deadlineAt - Date.now()));
    const backend = await fetchImpl(`https://store-check.fly.dev/api/check?domain=${encodeURIComponent(domain)}`, { signal: AbortSignal.timeout(budget) });
    if (backend.ok) {
      result = await backend.json().catch(() => null);
      backendAnswered = Boolean(result && typeof result === "object");
    }
  } catch (e) {
    result = { error: String((e && e.message) || e).slice(0, 140) };
  }
  const health = await runAgenticHealth(domain, { fetch: fetchImpl, lookup: deps.lookup, deadlineAt }).catch((e) => ({ reachable: false, error: String((e && e.message) || e).slice(0, 80) }));
  const wouldCharge = storeCheckWouldCharge(result, health);
  if (wouldCharge) result = mergeStoreResult(domain, result, health, { answered: backendAnswered });
  else if (result && typeof result === "object") {
    result = { ...result, agentic_health: { status: "unavailable", error: (health && health.error) || (health && health.store_evidence === false ? "no_store_evidence" : null) } };
  }
  const body = {
    preview: true,
    charged: false,
    domain,
    would_charge: wouldCharge,
    decision: wouldCharge ? "paid call would settle $0.05 with the policy answers and the agentic health checklist" : "paid call would NOT be charged: neither the store's Shopify agent endpoint nor real store content on its homepage could be read" + (health && health.error ? " (" + health.error + ")" : ""),
    result: wouldCharge ? truncate(result) : result,
    paid_endpoint: "/api/x402-store-check",
    full_call: `GET /api/x402-store-check?domain=${domain}`,
  };
  return res.status(200).json(body);
}

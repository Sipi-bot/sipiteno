import { billingUnavailable, missingStripeVars } from "./billing-config.mjs";

export function setBillingCors(res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type,Stripe-Signature,X-API-Key");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
}

export function sendBillingUnconfigured(res, env, { webhook = false } = {}) {
  const missing = missingStripeVars(env, { webhook });
  return res.status(503).json(billingUnavailable(missing.length ? missing : ["STRIPE_SECRET_KEY"]));
}

export function requestOrigin(req, env = process.env) {
  const fromEnv = String(env.SIPI_PUBLIC_ORIGIN || env.PUBLIC_ORIGIN || "").replace(/\/$/, "");
  if (fromEnv) return fromEnv;
  const host = String((req && req.headers && (req.headers["x-forwarded-host"] || req.headers.host)) || "").split(",")[0].trim();
  const proto = String((req && req.headers && req.headers["x-forwarded-proto"]) || "https").split(",")[0].trim();
  if (host && !/localhost|127\.0\.0\.1/.test(host)) return `${proto}://${host}`;
  return "https://sipiteno.com";
}

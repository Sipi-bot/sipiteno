// GET/POST /api/billing/checkout?plan=starter|pro
// Creates a Stripe Checkout Session (mode=subscription). 503 if Stripe env is missing.
import { stripeCheckoutConfigured, planById, prepaidPackById, prepaidCheckoutConfigured, allAccessCheckoutConfigured } from "../_lib/billing-config.mjs";
import { createCheckoutSession, createPrepaidCheckoutSession } from "../_lib/stripe-billing.mjs";
import { setBillingCors, sendBillingUnconfigured, requestOrigin } from "../_lib/billing-http.mjs";

export default async function handler(req, res, deps = {}) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetch || fetch;
  setBillingCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST, OPTIONS");
    return res.status(405).json({ error: "method_not_allowed" });
  }
  const q = req.query || {};
  let plan = q.plan;
  if (!plan && req.body && typeof req.body === "object") plan = req.body.plan;
  const prepaid = prepaidPackById(plan);
  const paidPlan = planById(plan);
  if (prepaid) {
    if (!prepaidCheckoutConfigured(prepaid, env)) {
      return res.status(503).json({
        error: "billing_not_configured",
        missing: [prepaid.price_env, "STRIPE_SECRET_KEY"].filter((k) => !String(env[k] || "").trim()),
        note: "Prepaid checkout stays off until the Stripe prepaid price IDs are set.",
      });
    }
  } else if (paidPlan && paidPlan.id === "all_access_annual") {
    if (!allAccessCheckoutConfigured(env)) {
      return res.status(503).json({
        error: "billing_not_configured",
        missing: ["STRIPE_SECRET_KEY"].filter((k) => !String(env[k] || "").trim()),
        note: "All-Access checkout needs STRIPE_SECRET_KEY. The live price id is used when STRIPE_PRICE_ALL_ACCESS_ANNUAL is unset.",
      });
    }
  } else {
    if (!stripeCheckoutConfigured(env)) return sendBillingUnconfigured(res, env);
    if (!paidPlan || paidPlan.id === "partner") {
      return res.status(400).json({ error: "invalid_plan", hint: "Use ?plan=starter, pro, all_access_annual, prepaid_10, prepaid_29, or credits_49" });
    }
  }

  const created = prepaid
    ? await createPrepaidCheckoutSession({
      plan: prepaid.id,
      env,
      fetch: fetchImpl,
      origin: requestOrigin(req, env),
    })
    : await createCheckoutSession({
      plan,
      env,
      fetch: fetchImpl,
      origin: requestOrigin(req, env),
    });
  if (!created.ok) {
    const status = created.status === 503 ? 503 : created.status >= 400 && created.status < 500 ? created.status : 502;
    return res.status(status).json({ error: created.error || "checkout_failed" });
  }
  const session = created.data || {};
  const accept = String((req.headers && req.headers.accept) || "");
  if (req.method === "GET" && session.url && !accept.includes("application/json")) {
    res.setHeader("Location", session.url);
    return res.status(303).end();
  }
  return res.status(200).json({
    id: session.id,
    url: session.url,
    plan: prepaid ? prepaid.id : String(plan).toLowerCase(),
  });
}

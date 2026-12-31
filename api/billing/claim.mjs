// GET /api/billing/claim?session_id=cs_...
// Success page calls this once to reveal the API key. The plaintext is deleted after the first read.
import { stripeEnv, planById, prepaidPackFromStripeSession } from "../_lib/billing-config.mjs";
import { getBillingStore } from "../_lib/billing-store.mjs";
import { retrieveCheckoutSession } from "../_lib/stripe-billing.mjs";
import { issueOrRenewKey, issuePrepaidKey, periodFromSubscription, planFromStripeObject } from "../_lib/billing-issue.mjs";
import { setBillingCors, sendBillingUnconfigured } from "../_lib/billing-http.mjs";

export default async function handler(req, res, deps = {}) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetch || fetch;
  setBillingCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, OPTIONS");
    return res.status(405).json({ error: "method_not_allowed" });
  }

  if (!stripeEnv(env).secret) return sendBillingUnconfigured(res, env);

  const store = getBillingStore(env, { ...deps, fetch: fetchImpl });
  if (!store) {
    return res.status(503).json({
      error: "billing_store_not_configured",
      note: "Set SOS_SUPABASE_URL / SOS_SUPABASE_KEY / SOS_DB_KEY, or KV_REST_API_URL + KV_REST_API_TOKEN.",
    });
  }

  const sessionId = String((req.query && req.query.session_id) || "").trim();
  const sessionRes = await retrieveCheckoutSession(sessionId, { env, fetch: fetchImpl });
  if (!sessionRes.ok) {
    return res.status(sessionRes.status === 400 ? 400 : 502).json({ error: sessionRes.error || "session_lookup_failed" });
  }
  const session = sessionRes.data || {};
  const paid = session.payment_status === "paid" || session.status === "complete";
  if (!paid) return res.status(402).json({ error: "checkout_not_paid" });

  const pack = prepaidPackFromStripeSession(session, env);
  if (pack || String(session.mode || "") === "payment") {
    if (!pack) return res.status(502).json({ error: "prepaid_pack_missing" });
    await issuePrepaidKey(store, {
      session_id: session.id,
      customer_id: typeof session.customer === "string" ? session.customer : null,
      pack,
    });
    const apiKey = await store.takeClaim(session.id);
    const isCalls = pack.billing_mode === "calls";
    const planType = isCalls ? "prepaid_calls" : "prepaid";
    if (!apiKey) {
      return res.status(200).json({
        ok: true,
        shown: false,
        note: "This API key was already shown once. Use the key you saved, or email sales@sipiteno.com.",
        plan: pack.id,
        plan_type: planType,
      });
    }
    return res.status(200).json({
      ok: true,
      shown: true,
      api_key: apiKey,
      plan: pack.id,
      plan_type: planType,
      credits: pack.credits,
      calls_limit: isCalls ? pack.calls : null,
      calls_remaining: isCalls ? pack.calls : null,
      credits_remaining_millicents: isCalls ? null : pack.millicents,
      note: isCalls
        ? "Copy this key now. It is shown once and stored only as a hash. Your 5,000-call balance works on every paid endpoint for 12 months."
        : "Copy this key now. It is shown once and stored only as a hash. Prepaid credits work on every paid endpoint for 12 months.",
    });
  }

  const sub = session.subscription && typeof session.subscription === "object"
    ? session.subscription
    : { id: typeof session.subscription === "string" ? session.subscription : null };
  const plan = planById(session.metadata && session.metadata.plan) || planFromStripeObject(sub, env);
  if (!plan || !sub.id) return res.status(502).json({ error: "subscription_missing" });

  const period = periodFromSubscription(sub, plan);
  await issueOrRenewKey(store, {
    subscription_id: sub.id,
    customer_id: typeof session.customer === "string" ? session.customer : null,
    plan,
    period_start: period.period_start,
    period_end: period.period_end,
    session_id: session.id,
  });

  const apiKey = (await store.takeClaim(session.id)) || (await store.takeClaim("sub:" + sub.id));
  if (apiKey) await store.takeClaim(session.id).catch(() => {});
  if (apiKey) await store.takeClaim("sub:" + sub.id).catch(() => {});

  if (!apiKey) {
    return res.status(200).json({
      ok: true,
      shown: false,
      note: "This API key was already shown once. Use the key you saved, or email sales@sipiteno.com.",
      plan: plan.id,
    });
  }
  return res.status(200).json({
    ok: true,
    shown: true,
    api_key: apiKey,
    plan: plan.id,
    quota: plan.quota,
    note: "Copy this key now. It is shown once and stored only as a hash.",
  });
}

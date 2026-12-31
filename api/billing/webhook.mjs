// POST /api/billing/webhook — Stripe subscription events. Verifies STRIPE_WEBHOOK_SECRET.
import { stripeWebhookConfigured, planById, prepaidPackById } from "../_lib/billing-config.mjs";
import { getBillingStore } from "../_lib/billing-store.mjs";
import { verifyStripeSignature, readRawBody, retrieveSubscription } from "../_lib/stripe-billing.mjs";
import { issueOrRenewKey, issuePrepaidKey, periodFromSubscription, planFromStripeObject } from "../_lib/billing-issue.mjs";
import { setBillingCors, sendBillingUnconfigured } from "../_lib/billing-http.mjs";

export const config = { api: { bodyParser: false } };

function subIdOf(obj) {
  if (!obj) return null;
  if (typeof obj.subscription === "string") return obj.subscription;
  if (obj.subscription && obj.subscription.id) return obj.subscription.id;
  if (obj.id && String(obj.object) === "subscription") return obj.id;
  return null;
}

async function loadSubscription(obj, env, fetchImpl) {
  if (obj && obj.subscription && typeof obj.subscription === "object") return obj.subscription;
  const id = subIdOf(obj);
  if (!id) return typeof obj === "object" && obj.object === "subscription" ? obj : null;
  const got = await retrieveSubscription(id, { env, fetch: fetchImpl });
  return got.ok ? got.data : { id };
}

export default async function handler(req, res, deps = {}) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetch || fetch;
  setBillingCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(405).json({ error: "method_not_allowed" });
  }
  if (!stripeWebhookConfigured(env)) return sendBillingUnconfigured(res, env, { webhook: true });

  const store = getBillingStore(env, { ...deps, fetch: fetchImpl });
  if (!store) {
    return res.status(503).json({
      error: "billing_store_not_configured",
      note: "Set SOS_SUPABASE_URL / SOS_SUPABASE_KEY / SOS_DB_KEY, or KV_REST_API_URL + KV_REST_API_TOKEN.",
    });
  }

  const raw = deps.rawBody != null ? String(deps.rawBody) : await readRawBody(req);
  const sig = (req.headers && (req.headers["stripe-signature"] || req.headers["Stripe-Signature"])) || "";
  const verified = verifyStripeSignature(raw, sig, env.STRIPE_WEBHOOK_SECRET);
  if (!verified.ok) return res.status(400).json({ error: verified.error || "invalid_signature" });

  let event;
  try { event = JSON.parse(raw); } catch { return res.status(400).json({ error: "invalid_json" }); }
  if (!event || typeof event !== "object") return res.status(400).json({ error: "invalid_event" });

  const eventId = String(event.id || "");
  if (eventId) {
    const fresh = await store.rememberEvent(eventId);
    if (!fresh) return res.status(200).json({ received: true, duplicate: true });
  }

  const type = String(event.type || "");
  const obj = event.data && event.data.object ? event.data.object : {};

  try {
    if (type === "checkout.session.completed") {
      const pack = prepaidPackById(obj.metadata && obj.metadata.plan) || (obj.metadata && obj.metadata.plan_type === "prepaid" ? prepaidPackById(obj.client_reference_id) : null);
      if (pack || String(obj.mode || "") === "payment") {
        if (!pack) return res.status(200).json({ received: true, ignored: true });
        if (String(obj.payment_status || "paid") !== "paid" && obj.payment_status) {
          return res.status(200).json({ received: true, ignored: true });
        }
        await issuePrepaidKey(store, {
          session_id: obj.id || null,
          customer_id: typeof obj.customer === "string" ? obj.customer : (obj.customer && obj.customer.id) || null,
          pack,
        });
        return res.status(200).json({ received: true, prepaid: true });
      }
      if (String(obj.mode || "") !== "subscription" && obj.mode) {
        return res.status(200).json({ received: true, ignored: true });
      }
      const sub = await loadSubscription(obj, env, fetchImpl);
      const plan = planById(obj.metadata && obj.metadata.plan) || planFromStripeObject(sub, env) || planFromStripeObject(obj, env);
      if (!plan || (!subIdOf(obj) && !(sub && sub.id))) {
        return res.status(200).json({ received: true, ignored: true });
      }
      const period = periodFromSubscription(sub || {}, plan);
      await issueOrRenewKey(store, {
        subscription_id: (sub && sub.id) || subIdOf(obj),
        customer_id: typeof obj.customer === "string" ? obj.customer : (obj.customer && obj.customer.id) || null,
        plan,
        period_start: period.period_start,
        period_end: period.period_end,
        session_id: obj.id || null,
      });
      return res.status(200).json({ received: true });
    }

    if (type === "invoice.paid") {
      const sub = await loadSubscription(obj, env, fetchImpl);
      const plan = planFromStripeObject(sub, env) || planFromStripeObject(obj, env) || planById(obj.metadata && obj.metadata.plan);
      const subscription_id = (sub && sub.id) || subIdOf(obj);
      if (!plan || !subscription_id) return res.status(200).json({ received: true, ignored: true });
      const period = periodFromSubscription(sub || {}, plan);
      await issueOrRenewKey(store, {
        subscription_id,
        customer_id: typeof obj.customer === "string" ? obj.customer : null,
        plan,
        period_start: period.period_start,
        period_end: period.period_end,
        session_id: null,
      });
      return res.status(200).json({ received: true });
    }

    if (type === "customer.subscription.created" || type === "customer.subscription.updated") {
      const status = String(obj.status || "");
      if (status && status !== "active" && status !== "trialing") {
        return res.status(200).json({ received: true, ignored: true });
      }
      const plan = planFromStripeObject(obj, env) || planById(obj.metadata && obj.metadata.plan);
      const subscription_id = subIdOf(obj) || obj.id;
      if (!plan || !subscription_id) return res.status(200).json({ received: true, ignored: true });
      const period = periodFromSubscription(obj, plan);
      const existing = await store.getBySubscription(subscription_id);
      if (existing && existing.period_end === period.period_end && existing.plan === plan.id) {
        return res.status(200).json({ received: true });
      }
      await issueOrRenewKey(store, {
        subscription_id,
        customer_id: typeof obj.customer === "string" ? obj.customer : (obj.customer && obj.customer.id) || null,
        plan,
        period_start: period.period_start,
        period_end: period.period_end,
        session_id: null,
      });
      return res.status(200).json({ received: true });
    }

    if (type === "customer.subscription.deleted") {
      const subscription_id = subIdOf(obj) || obj.id;
      if (subscription_id) await store.revokeSubscription(subscription_id);
      return res.status(200).json({ received: true });
    }
  } catch {
    if (eventId && typeof store.forgetEvent === "function") {
      await store.forgetEvent(eventId).catch(() => {});
    }
    return res.status(500).json({ error: "webhook_handler_failed" });
  }

  return res.status(200).json({ received: true, ignored: true });
}

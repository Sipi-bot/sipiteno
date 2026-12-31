// Issue / renew / revoke card-rail keys from Stripe subscription state.
import { generateApiKey, generateKeyId, hashApiKey } from "./billing-keys.mjs";
import { planById, planFromPriceId, isPrepaidRecord } from "./billing-config.mjs";

function iso(d) {
  return (d instanceof Date ? d : new Date(d)).toISOString();
}

export function periodFromSubscription(sub, plan) {
  const start = sub && (sub.current_period_start || (sub.items && sub.items.data && sub.items.data[0] && sub.items.data[0].current_period_start));
  const end = sub && (sub.current_period_end || (sub.items && sub.items.data && sub.items.data[0] && sub.items.data[0].current_period_end));
  const startMs = start ? Number(start) * (Number(start) < 1e12 ? 1000 : 1) : Date.now();
  const fallbackDays = plan && plan.interval === "year" ? 365 : 32;
  const endMs = end ? Number(end) * (Number(end) < 1e12 ? 1000 : 1) : Date.now() + fallbackDays * 86400 * 1000;
  return { period_start: iso(startMs), period_end: iso(endMs) };
}

export function planFromStripeObject(obj, env) {
  const metaPlan = obj && obj.metadata && obj.metadata.plan;
  const fromMeta = planById(metaPlan);
  if (fromMeta) return fromMeta;
  const priceId =
    (obj && obj.metadata && obj.metadata.price_id) ||
    (obj && obj.items && obj.items.data && obj.items.data[0] && obj.items.data[0].price && (obj.items.data[0].price.id || obj.items.data[0].price)) ||
    (obj && obj.lines && obj.lines.data && obj.lines.data[0] && obj.lines.data[0].price && obj.lines.data[0].price.id) ||
    (obj && obj.plan && obj.plan.id);
  return planFromPriceId(priceId, env);
}

export async function issueOrRenewKey(store, {
  subscription_id,
  customer_id,
  plan,
  period_start,
  period_end,
  session_id,
}) {
  if (!store || !subscription_id || !plan) return { ok: false, error: "missing_subscription" };
  const existing = await store.getBySubscription(subscription_id);
  if (existing) {
    const renewed = await store.renewSubscription({
      subscription_id,
      plan: plan.id,
      quota_limit: plan.quota,
      period_start,
      period_end,
      quota_window_start: period_start,
      stripe_customer_id: customer_id || existing.stripe_customer_id,
    });
    return { ok: true, created: false, record: renewed || existing, api_key: null };
  }
  const api_key = generateApiKey();
  const rec = {
    key_hash: hashApiKey(api_key),
    key_id: generateKeyId(),
    plan: plan.id,
    quota_limit: plan.quota,
    quota_remaining: plan.quota,
    period_start,
    period_end,
    quota_window_start: period_start,
    stripe_customer_id: customer_id || null,
    stripe_subscription_id: subscription_id,
    stripe_session_id: session_id || null,
    status: "active",
    plan_type: "subscription",
    credits_remaining_millicents: null,
  };
  await store.upsertKey(rec);
  if (session_id) await store.putClaim(session_id, api_key);
  await store.putClaim("sub:" + subscription_id, api_key);
  return { ok: true, created: true, record: rec, api_key };
}

const MONTH_MS = 30 * 86400 * 1000;

export async function refreshAnnualMonthlyQuota(store, rec) {
  if (!store || !rec || rec.plan !== "all_access_annual") return rec;
  const windowStart = Date.parse(rec.quota_window_start || rec.period_start);
  if (!Number.isFinite(windowStart) || Date.now() - windowStart < MONTH_MS) return rec;
  if (typeof store.resetMonthlyQuota !== "function") return rec;
  const reset = await store.resetMonthlyQuota(rec.key_hash, {
    quota_remaining: rec.quota_limit,
    quota_window_start: iso(Date.now()),
  });
  return reset || rec;
}

export async function authorizeCardKey(store, rawKey) {
  if (!store || !rawKey) return { ok: false };
  let rec = await store.getByHash(hashApiKey(rawKey));
  if (!rec || rec.status !== "active") return { ok: false };
  if (isPrepaidRecord(rec)) return { ok: false };
  if (Date.parse(rec.period_end) <= Date.now()) return { ok: false };
  rec = await refreshAnnualMonthlyQuota(store, rec);
  if (!(rec.quota_remaining > 0)) return { ok: false };
  return { ok: true, record: rec };
}

export async function issuePrepaidKey(store, {
  session_id,
  customer_id,
  pack,
}) {
  if (!store || !session_id || !pack) return { ok: false, error: "missing_prepaid_session" };
  if (typeof store.getBySession === "function") {
    const existing = await store.getBySession(session_id);
    if (existing) return { ok: true, created: false, record: existing, api_key: null };
  }
  const api_key = generateApiKey();
  const now = Date.now();
  const isCalls = pack.billing_mode === "calls";
  const rec = {
    key_hash: hashApiKey(api_key),
    key_id: generateKeyId(),
    plan: pack.id,
    plan_type: isCalls ? "prepaid_calls" : "prepaid",
    quota_limit: isCalls ? Number(pack.calls || pack.credits || 0) : 0,
    quota_remaining: isCalls ? Number(pack.calls || pack.credits || 0) : 0,
    credits_remaining_millicents: isCalls ? null : pack.millicents,
    period_start: iso(now),
    period_end: iso(now + pack.months_valid * 30.4375 * 86400 * 1000),
    stripe_customer_id: customer_id || null,
    stripe_subscription_id: null,
    stripe_session_id: session_id,
    status: "active",
  };
  await store.upsertKey(rec);
  await store.putClaim(session_id, api_key);
  return { ok: true, created: true, record: rec, api_key };
}

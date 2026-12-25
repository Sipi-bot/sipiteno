// Card-rail branch for servePaid. Returns a handled result or null to fall through
// to the existing x402 / MPP 402 flow. Never logs the API key.
import { stripeCheckoutConfigured, isCardComplianceSlug, cardHint, isProLevelPlan } from "./billing-config.mjs";
import { extractSipiKey } from "./billing-keys.mjs";
import { getBillingStore } from "./billing-store.mjs";
import { authorizeCardKey } from "./billing-issue.mjs";
import { attachPaidReceipt } from "./paid-receipt.mjs";

export function advertiseCardOnChallenge(tool, env, challenge) {
  if (!stripeCheckoutConfigured(env) || !isCardComplianceSlug(tool && tool.slug)) return challenge;
  const extensions = { ...(challenge.extensions || {}), card: cardHint(env) };
  return { ...challenge, extensions };
}

export async function tryCardRail({ tool, req, res, env, deps, valid, runTool, record, emit }) {
  if (!stripeCheckoutConfigured(env) || !isCardComplianceSlug(tool.slug)) return null;
  const raw = extractSipiKey(req);
  if (!raw) return null;
  const store = getBillingStore(env, deps);
  if (!store) return null;
  let auth;
  try { auth = await authorizeCardKey(store, raw); } catch { return null; }
  if (!auth.ok) return null;

  let out;
  try {
    out = await runTool(valid.value);
  } catch (e) {
    await record(502, { billed: "card-error", payer: auth.record.key_id });
    return res.status(502).json({
      error: tool.slug + "_unavailable",
      charged: false,
      note: "no quota was used; please retry",
      details: String((e && e.message) || e).slice(0, 200),
    });
  }
  if (!out || !out.ok) {
    await emit({ mode: "paid", payer: auth.record.key_id, verdict: out && out.body && out.body.verdict, settled: false, error: (out && out.error) || "error", rail: "card" });
    await record((out && out.status) || 502, { billed: "card-error", payer: auth.record.key_id });
    return res.status((out && out.status) || 502).json({
      error: (out && out.error) || tool.slug + "_unavailable",
      charged: false,
      note: (out && out.note) || "no quota was used; please retry",
      ...(out && out.body ? out.body : {}),
      ...(out && out.details ? { details: out.details } : {}),
    });
  }

  let remaining = auth.record.quota_remaining;
  try {
    const dec = await store.decrement(auth.record.key_hash);
    if (!dec) return null;
    remaining = dec.quota_remaining;
    if (isProLevelPlan(auth.record.plan)) {
      await store.addAudit({ key_id: auth.record.key_id, route: tool.path, remaining }).catch(() => {});
    }
  } catch {
    return null;
  }
  res.setHeader("X-RateLimit-Remaining", String(remaining));
  await emit({ mode: "paid", payer: auth.record.key_id, verdict: out.result && out.result.verdict, settled: true, error: null, rail: "card" });
  await record(200, { billed: "card-paid", payer: auth.record.key_id, amount: null, network: "card" });
  const cardBody = await attachPaidReceipt({
    req, res, env, fetch: (deps && deps.fetch) || fetch,
    body: {
      ...out.result,
      x402: {
        paid: true,
        rail: "card",
        plan: auth.record.plan,
        quota_remaining: remaining,
        service: "sipiteno " + tool.slug,
        feedback: "https://sipiteno.com/api/x402-feedback?tool=" + tool.slug,
      },
    },
    endpoint: tool.path, rail: "stripe-key", network: "card", billed: "card-paid",
    amountLabel: tool.priceLabel, keyId: auth.record.key_id,
  });
  return res.status(200).json(cardBody);
}

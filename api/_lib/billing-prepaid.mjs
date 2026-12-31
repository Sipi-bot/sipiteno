// Prepaid credit rail for sipi_ keys. Works on every paid slug (millicents packs
// and call-balance credits packs). Subscription keys stay on the existing card rail.
// Never logs the API key.
import { extractSipiKey, hashApiKey } from "./billing-keys.mjs";
import { getBillingStore } from "./billing-store.mjs";
import {
  isPrepaidRecord,
  isCallBalancePrepaidRecord,
  priceMillicents,
  PUBLIC_ORIGIN,
  CREDITS_49_PAYMENT_LINK,
} from "./billing-config.mjs";
import { attachPaidReceipt } from "./paid-receipt.mjs";

export function prepaidTopupHint() {
  return {
    checkout_prepaid_10: PUBLIC_ORIGIN + "/api/billing/checkout?plan=prepaid_10",
    checkout_prepaid_29: PUBLIC_ORIGIN + "/api/billing/checkout?plan=prepaid_29",
    checkout_credits_49: PUBLIC_ORIGIN + "/api/billing/checkout?plan=credits_49",
    payment_link_credits_49: CREDITS_49_PAYMENT_LINK,
    pricing: PUBLIC_ORIGIN + "/pricing",
    note: "All-Tools Credits Pack: $49 for 5,000 calls valid on every paid endpoint for 12 months. Prepaid $10/$29 packs credit the pack amount in millicents.",
  };
}

export async function tryPrepaidRail({ tool, req, res, env, deps, valid, runTool, record, emit }) {
  const raw = extractSipiKey(req);
  if (!raw) return null;
  const store = getBillingStore(env, deps);
  if (!store) return null;
  let rec;
  try { rec = await store.getByHash(hashApiKey(raw)); } catch { return null; }
  if (!isPrepaidRecord(rec)) return null;

  const isCallPack = isCallBalancePrepaidRecord(rec);
  const expired = Date.parse(rec.period_end) <= Date.now();

  if (isCallPack) {
    const remainingCalls = Number(rec.quota_remaining || 0);
    if (rec.status !== "active" || expired || remainingCalls < 1) {
      await record(402, { billed: "prepaid-calls-insufficient", payer: rec.key_id });
      return res.status(402).json({
        error: expired ? "prepaid_expired" : rec.status !== "active" ? "prepaid_inactive" : "insufficient_calls",
        charged: false,
        calls_remaining: remainingCalls,
        calls_limit: Number(rec.quota_limit || 0),
        topup: prepaidTopupHint(),
      });
    }

    let out;
    try {
      out = await runTool(valid.value);
    } catch (e) {
      await record(502, { billed: "prepaid-calls-error", payer: rec.key_id });
      return res.status(502).json({
        error: tool.slug + "_unavailable",
        charged: false,
        note: "no calls were deducted; please retry",
        details: String((e && e.message) || e).slice(0, 200),
      });
    }
    if (!out || !out.ok) {
      await emit({ mode: "paid", payer: rec.key_id, verdict: out && out.body && out.body.verdict, settled: false, error: (out && out.error) || "error", rail: "prepaid_calls" });
      await record((out && out.status) || 502, { billed: "prepaid-calls-error", payer: rec.key_id });
      return res.status((out && out.status) || 502).json({
        error: (out && out.error) || tool.slug + "_unavailable",
        charged: false,
        note: (out && out.note) || "no calls were deducted; please retry",
        ...(out && out.body ? out.body : {}),
        ...(out && out.details ? { details: out.details } : {}),
      });
    }

    let afterCalls = remainingCalls;
    try {
      const dec = await store.decrement(rec.key_hash);
      if (!dec) {
        return res.status(402).json({
          error: "insufficient_calls",
          charged: false,
          calls_remaining: 0,
          calls_limit: Number(rec.quota_limit || 0),
          topup: prepaidTopupHint(),
        });
      }
      afterCalls = Number(dec.quota_remaining);
      await store.addAudit({ key_id: rec.key_id, route: tool.path, remaining: afterCalls }).catch(() => {});
    } catch {
      return res.status(503).json({ error: "prepaid_store_unavailable", charged: false });
    }

    res.setHeader("X-Calls-Remaining", String(afterCalls));
    res.setHeader("X-RateLimit-Remaining", String(afterCalls));
    await emit({ mode: "paid", payer: rec.key_id, verdict: out.result && out.result.verdict, settled: true, error: null, rail: "prepaid_calls" });
    await record(200, { billed: "prepaid-calls-paid", payer: rec.key_id, amount: null, network: "prepaid_calls" });
    const callBody = await attachPaidReceipt({
      req, res, env, fetch: (deps && deps.fetch) || fetch,
      body: {
        ...out.result,
        x402: {
          paid: true,
          rail: "prepaid_calls",
          plan: rec.plan,
          calls_used: 1,
          calls_remaining: afterCalls,
          calls_limit: Number(rec.quota_limit || 0),
          service: "sipiteno " + tool.slug,
          feedback: "https://sipiteno.com/api/x402-feedback?tool=" + tool.slug,
        },
      },
      endpoint: tool.path, rail: "prepaid_calls", network: "prepaid_calls", billed: "prepaid-calls-paid",
      amountLabel: tool.priceLabel, keyId: rec.key_id,
    });
    return res.status(200).json(callBody);
  }

  const price = priceMillicents(tool);
  const remaining = Number(rec.credits_remaining_millicents || 0);
  if (rec.status !== "active" || expired || remaining < price) {
    await record(402, { billed: "prepaid-insufficient", payer: rec.key_id });
    return res.status(402).json({
      error: expired ? "prepaid_expired" : rec.status !== "active" ? "prepaid_inactive" : "insufficient_credits",
      charged: false,
      credits_remaining_millicents: remaining,
      price_millicents: price,
      price_usd: price / 1000,
      topup: prepaidTopupHint(),
    });
  }

  let out;
  try {
    out = await runTool(valid.value);
  } catch (e) {
    await record(502, { billed: "prepaid-error", payer: rec.key_id });
    return res.status(502).json({
      error: tool.slug + "_unavailable",
      charged: false,
      note: "no credits were used; please retry",
      details: String((e && e.message) || e).slice(0, 200),
    });
  }
  if (!out || !out.ok) {
    await emit({ mode: "paid", payer: rec.key_id, verdict: out && out.body && out.body.verdict, settled: false, error: (out && out.error) || "error", rail: "prepaid" });
    await record((out && out.status) || 502, { billed: "prepaid-error", payer: rec.key_id });
    return res.status((out && out.status) || 502).json({
      error: (out && out.error) || tool.slug + "_unavailable",
      charged: false,
      note: (out && out.note) || "no credits were used; please retry",
      ...(out && out.body ? out.body : {}),
      ...(out && out.details ? { details: out.details } : {}),
    });
  }

  let after = remaining;
  try {
    const dec = await store.deductMillicents(rec.key_hash, price);
    if (!dec) {
      return res.status(402).json({
        error: "insufficient_credits",
        charged: false,
        credits_remaining_millicents: remaining,
        price_millicents: price,
        topup: prepaidTopupHint(),
      });
    }
    after = Number(dec.credits_remaining_millicents);
    await store.addAudit({ key_id: rec.key_id, route: tool.path, remaining: after }).catch(() => {});
  } catch {
    return res.status(503).json({ error: "prepaid_store_unavailable", charged: false });
  }

  res.setHeader("X-Credits-Remaining-Millicents", String(after));
  await emit({ mode: "paid", payer: rec.key_id, verdict: out.result && out.result.verdict, settled: true, error: null, rail: "prepaid" });
  await record(200, { billed: "prepaid-paid", payer: rec.key_id, amount: null, network: "prepaid" });
  const prepaidBody = await attachPaidReceipt({
    req, res, env, fetch: (deps && deps.fetch) || fetch,
    body: {
      ...out.result,
      x402: {
        paid: true,
        rail: "prepaid",
        plan: rec.plan,
        credits_remaining_millicents: after,
        credits_remaining_usd: after / 1000,
        service: "sipiteno " + tool.slug,
        feedback: "https://sipiteno.com/api/x402-feedback?tool=" + tool.slug,
      },
    },
    endpoint: tool.path, rail: "prepaid", network: "prepaid", billed: "prepaid-paid",
    amountLabel: tool.priceLabel, keyId: rec.key_id,
  });
  return res.status(200).json(prepaidBody);
}

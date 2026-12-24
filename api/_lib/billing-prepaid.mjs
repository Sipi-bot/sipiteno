// Prepaid credit rail for sipi_ keys. Works on every paid slug. Subscription
// keys stay on the existing card rail. Never logs the API key.
import { extractSipiKey, hashApiKey } from "./billing-keys.mjs";
import { getBillingStore } from "./billing-store.mjs";
import { isPrepaidRecord, priceMillicents, PUBLIC_ORIGIN } from "./billing-config.mjs";
import { attachPaidReceipt } from "./paid-receipt.mjs";

export function prepaidTopupHint() {
  return {
    checkout_prepaid_10: PUBLIC_ORIGIN + "/api/billing/checkout?plan=prepaid_10",
    checkout_prepaid_29: PUBLIC_ORIGIN + "/api/billing/checkout?plan=prepaid_29",
    pricing: PUBLIC_ORIGIN + "/pricing",
    note: "Prepaid packs credit the pack amount in millicents. $10 credits $10.00 of API usage (500 calls at $0.02). $29 credits $29.00 of usage. Packs stay valid for 12 months.",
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

  const price = priceMillicents(tool);
  const remaining = Number(rec.credits_remaining_millicents || 0);
  const expired = Date.parse(rec.period_end) <= Date.now();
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

// Attach referral attribution and an optional Ed25519 receipt to a successful
// paid response. Never throws into the paid path.
import { parseReferral, parseAttributionHeaders, railFromNetwork, amountUsdFromLabel } from "./referral.mjs";
import { signReceipt, payloadSha256, newReceiptId, receiptsConfigured } from "./receipts.mjs";
import { logAttribution, logReceipt } from "./attribution.mjs";

function decisionFrom(body) {
  if (!body || typeof body !== "object") return "pass";
  const d = body.decision || body.verdict || (body.result && (body.result.decision || body.result.verdict));
  return d ? String(d) : "pass";
}

export async function attachPaidReceipt({
  req,
  res,
  body,
  endpoint,
  rail,
  network,
  billed,
  amountUsd,
  amountLabel,
  txHash,
  keyId,
  payer,
  destination,
  env = process.env,
  fetch: fetchImpl = fetch,
} = {}) {
  const original = body && typeof body === "object" ? body : {};
  try {
    const referrer = parseReferral(req);
    const resolvedRail = rail || railFromNetwork(network, billed);
    const amount = amountUsd != null ? String(amountUsd) : amountUsdFromLabel(amountLabel);
    const tx = txHash || keyId || null;
    const issued = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    let receipt = null;
    if (receiptsConfigured(env)) {
      receipt = signReceipt({
        receipt_id: newReceiptId(),
        issued_at: issued,
        endpoint: endpoint || "",
        referrer,
        rail: resolvedRail,
        tx_hash: tx,
        amount_usd: amount,
        decision: decisionFrom(original),
        payload_sha256: payloadSha256(original),
      }, env);
    }
    const { captured } = parseAttributionHeaders(req);
    await logAttribution({
      referrer,
      marker: captured.paidbybots_ref || captured.sipi_referral || referrer,
      payer_wallet: payer || null,
      network: network || null,
      destination: destination || null,
      endpoint: endpoint || "",
      rail: resolvedRail,
      amount_usd: amount,
      tx_hash_or_key_id: tx,
      timestamp_utc: issued,
      receipt_id: receipt ? receipt.receipt_id : null,
    }, { env, fetch: fetchImpl });
    if (receipt) {
      await logReceipt(receipt, { env, fetch: fetchImpl });
      if (res && typeof res.setHeader === "function") {
        res.setHeader("X-Sipi-Receipt-Sig", receipt.sig_b64);
      }
      return { ...original, _receipt: receipt };
    }
    return original;
  } catch {
    return original;
  }
}

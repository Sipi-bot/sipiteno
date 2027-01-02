// x402 v2 paid endpoint: Sipiteno research list ($50 per 100 rows, Base USDC).
// Same x402 setup as /api/x402-store-check (402 challenge -> verify+settle via facilitator).
// This route does NOT generate the 100-row file. A paid call returns a 10-row sample in the
// delivery CSV shape plus instructions; the full 100-row list is prepared and emailed manually.
import { settleOutcomeUncertain, settlementTransaction } from "./_lib/x402-paid.mjs";
import { verifyBaseSettlement, sendSettlementProofError, recordSettlementProofFailure, replayStoreUnavailable, sendReplayStoreUnavailable, sendVerifyRateLimited, reserveReplaySlot, releaseReplaySlot, markReplayDelivered, sendReplayAlreadyUsed, keepReservationForReconciliation, beginReplaySettlement, markReplaySettlementStarted } from "./_lib/settlement-transfer-proof.mjs";
import { logCall, isHealthProbe } from "./_lib/call-log.mjs";
import { attachPaidReceipt } from "./_lib/paid-receipt.mjs";
import { sanitizeInnerPaymentPayload, innerSchemeForRequirements } from "./_lib/x402-inner-payload.mjs";
const SAMPLE_ROWS = [
  {
    "business": "The Service People",
    "trade": "Plumbing",
    "website": "https://theservicepeople.biz/",
    "public_phone_on_site": "614-484-9248",
    "public_email_on_site": "contactus@theservicepeople.biz",
    "service_area_mentions_on_site": "Columbus, Dublin, Hilliard",
    "source_checked": "homepage HTTP 200, phone and email as listed re-checked against the homepage HTML on 28 Nov 2026"
  },
  {
    "business": "DrainMaster",
    "trade": "Plumbing / drain",
    "website": "https://drainmasterohio.com/",
    "public_phone_on_site": "614-276-1510",
    "public_email_on_site": "service@drainmasterohio.com",
    "service_area_mentions_on_site": "Columbus, Dublin, Grove City, Hilliard",
    "source_checked": "homepage HTTP 200, phone and email as listed re-checked against the homepage HTML on 28 Nov 2026"
  },
  {
    "business": "RonJon Plumbing",
    "trade": "Plumbing",
    "website": "https://ronjonplumbing.com/",
    "public_phone_on_site": "740-810-1652",
    "public_email_on_site": "Office@ronJonPlumbing.com; ronjonplumbing@gmail.com",
    "service_area_mentions_on_site": "Columbus, Dublin",
    "source_checked": "homepage HTTP 200, phone and email as listed re-checked against the homepage HTML on 28 Nov 2026"
  },
  {
    "business": "Fritz Baumann & Sons",
    "trade": "Plumbing",
    "website": "https://www.fritzbaumannplumbinginc.com/",
    "public_phone_on_site": "614-444-5522",
    "public_email_on_site": "none on homepage",
    "service_area_mentions_on_site": "Columbus",
    "source_checked": "homepage HTTP 200, phone and email as listed re-checked against the homepage HTML on 28 Nov 2026"
  },
  {
    "business": "PH Cleaning Co",
    "trade": "House cleaning",
    "website": "https://phcleaningco.com/",
    "public_phone_on_site": "614-300-0346",
    "public_email_on_site": "hello@phcleaningco.com",
    "service_area_mentions_on_site": "Columbus, Dublin, Grove City, Hilliard",
    "source_checked": "homepage HTTP 200, phone and email as listed re-checked against the homepage HTML on 28 Nov 2026"
  },
  {
    "business": "LemonMaid Cleaning",
    "trade": "House cleaning",
    "website": "https://www.lemonmaidcleaning.com/",
    "public_phone_on_site": "614-756-2656",
    "public_email_on_site": "support@lemonmaidcleaning.com",
    "service_area_mentions_on_site": "Columbus, Dublin, Hilliard",
    "source_checked": "homepage HTTP 200, phone and email as listed re-checked against the homepage HTML on 28 Nov 2026"
  },
  {
    "business": "MH Cleaning Columbus",
    "trade": "House cleaning",
    "website": "https://www.mhcleaningcolumbus.com/",
    "public_phone_on_site": "614-401-6370",
    "public_email_on_site": "info@mhcleaningcolumbus.com",
    "service_area_mentions_on_site": "Columbus, Dublin, Grove City, Hilliard",
    "source_checked": "homepage HTTP 200, phone and email as listed re-checked against the homepage HTML on 28 Nov 2026"
  },
  {
    "business": "Dean & Co Electrical",
    "trade": "Electrical",
    "website": "https://deancoelectrical.com/",
    "public_phone_on_site": "614-699-4125",
    "public_email_on_site": "info@deancoelectrical.com",
    "service_area_mentions_on_site": "Columbus",
    "source_checked": "homepage HTTP 200, phone and email as listed re-checked against the homepage HTML on 28 Nov 2026"
  },
  {
    "business": "Speedy Electric",
    "trade": "Electrical",
    "website": "https://speedselectric.net/",
    "public_phone_on_site": "614-784-1304",
    "public_email_on_site": "info@speedselectric.net",
    "service_area_mentions_on_site": "Columbus",
    "source_checked": "homepage HTTP 200, phone and email as listed re-checked against the homepage HTML on 28 Nov 2026"
  },
  {
    "business": "James M. Hartley Electric LLC",
    "trade": "Electrical",
    "website": "https://jamesmhartleyelectricllc.com/",
    "public_phone_on_site": "614-554-6223 (also 740-928-6177 on site)",
    "public_email_on_site": "none on homepage",
    "service_area_mentions_on_site": "Central Ohio / Columbus (title: Residential Electrician in Columbus, OH)",
    "source_checked": "homepage HTTP 200, phone and email as listed re-checked against the homepage HTML on 28 Nov 2026"
  }
];

export default async function handler(req, res) {
  const requestStartedAt = Date.now();
  const PAY_TO = (process.env.SIPI_X402_PAY_TO_WALLET || "").trim();
  const PRICE_USD = 50;
  const PUBLIC_URL = "https://sipiteno.com";
  const FACILITATOR = (process.env.AGENTMAIL_X402_FACILITATOR || "https://facilitator.payai.network").replace(/\/$/, "");
  const RESOURCE_URL = PUBLIC_URL + "/api/research-list";
  const BASE_CHAIN = "eip155:8453";
  const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type,X-PAYMENT,PAYMENT-SIGNATURE,X-Sipi-Referral,X-Referrer");
  res.setHeader("Access-Control-Expose-Headers", "PAYMENT-REQUIRED,PAYMENT-RESPONSE,X-Sipi-Receipt-Sig");
  res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "method_not_allowed", allow: "GET" });

  if (!PAY_TO) return res.status(503).json({ error: "not_configured" });

  const requirements = {
    scheme: "exact",
    network: BASE_CHAIN,
    amount: String(PRICE_USD * 1000000),
    asset: USDC_BASE,
    payTo: PAY_TO,
    maxTimeoutSeconds: 60,
    extra: { name: "USD Coin", version: "2" },
  };

  const paymentHeader = req.headers["x-payment"] || req.headers["payment-signature"] || "";

  // One server-side challenge / Bazaar object, built once and used by BOTH the
  // unpaid 402 response and the paid path (the facilitator payload carries the
  // server's own resource and extensions, never buyer-supplied discovery data).
  const challenge = {
    x402Version: 2,
    error: "Payment required",
    resource: {
      url: RESOURCE_URL,
      description: "Research list for agencies and call centres: 100 US local-service businesses for one trade and one US city, $50 USDC on Base. This route returns a 10-row sample in the delivery CSV shape plus instructions. The full 100-row list is prepared and emailed manually to the contact you give (email sales@sipiteno.com with the payment transaction hash, trade, city and contact). No delivery time is guaranteed.",
      mimeType: "application/json",
      serviceName: "Sipiteno Research List (manual delivery)",
      tags: ["lead-list", "local-business", "research", "sample", "x402"],
    },
    accepts: [requirements],
    extensions: {
      bazaar: {
        info: {
          input: { type: "http", method: "GET" },
          output: { type: "object", format: "application/json" },
        },
        schema: {
          type: "object",
          properties: {
            input: { type: "object", properties: {} },
            output: { type: "object", properties: { sample: { type: "object" }, next_step: { type: "string" } } },
          },
          required: ["input", "output"],
        },
      },
    },
  };

  if (!paymentHeader) {
    res.setHeader("Payment-Required", Buffer.from(JSON.stringify(challenge)).toString("base64"));
    return res.status(402).json(challenge);
  }

  let payload = {};
  try {
    const h = String(paymentHeader).trim();
    payload = h.startsWith("{") ? JSON.parse(h) : JSON.parse(Buffer.from(h, "base64").toString("utf-8"));
  } catch {
    return res.status(402).json({ error: "invalid_payment_signature" });
  }

  async function facilitator(endpoint) {
    if (endpoint === "settle" && typeof reservation !== "undefined") markReplaySettlementStarted(reservation);
    // Allowlist: only the payment protocol fields needed to pay, plus the
    // server's own resource and Bazaar extensions. Buyer-supplied resource,
    // description, mimeType, metadata, bazaar, extensions and arbitrary
    // top-level fields never reach the facilitator; the signed inner payload
    // is forwarded unchanged, and a buyer-echoed `accepted` is replaced with
    // the server's own payment requirements.
    const v = payload && typeof payload === "object" ? payload : {};
    const inner = v.payload && typeof v.payload === "object" ? v.payload : undefined;
    const forwarded = { x402Version: 2 };
    if (typeof v.scheme === "string" && v.scheme) forwarded.scheme = requirements.scheme;
    if (typeof v.network === "string" && v.network) forwarded.network = requirements.network;
    if (v.accepted && typeof v.accepted === "object") forwarded.accepted = requirements;
    if (inner) forwarded.payload = sanitizeInnerPaymentPayload(inner, innerSchemeForRequirements(requirements));
    forwarded.resource = challenge.resource;
    forwarded.extensions = { bazaar: challenge.extensions.bazaar };
    const r = await fetch(FACILITATOR + "/" + endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": "sipiteno-x402/1.0" },
      body: JSON.stringify({
        x402Version: 2,
        paymentPayload: forwarded,
        paymentRequirements: requirements,
      }),
    });
    const body = await r.text();
    let parsed;
    try { parsed = JSON.parse(body); } catch { return { transportError: "facilitator_http_" + r.status, detail: body.slice(0, 400) }; }
    if (endpoint !== "settle") return parsed;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { transportError: "facilitator_http_" + r.status, detail: "malformed settlement response" };
    }
    return { ...parsed, facilitatorHttpStatus: r.status };
  }

  // Research List settles on Base only. Reserve the signed payment before verify/settle.
  const reservation = await reserveReplaySlot({ payload, requirements, env: process.env, fetch, verify: () => facilitator("verify"), req });
  if (reservation.state === "unavailable") {
    return sendReplayStoreUnavailable(res);
  }
  if (reservation.state === "rate_limited") {
    return sendVerifyRateLimited(res);
  }
  if (reservation.state === "already_used") {
    return sendReplayAlreadyUsed(res);
  }
  if (reservation.state === "invalid_signature") {
    return res.status(402).json({ error: "invalid_payment_signature", charged: false });
  }

  const verified = reservation.verified || await facilitator("verify");
  if (!verified.isValid) {
    await releaseReplaySlot(reservation, process.env, fetch);
    return res.status(402).json({ error: verified.invalidReason || verified.transportError || "payment_verification_failed" });
  }
  // Settlement may already have happened if this request fails: never invite a new payment.
  if (!(await beginReplaySettlement(reservation, process.env, fetch))) return sendReplayStoreUnavailable(res);
  let settled;
  try {
    settled = await facilitator("settle");
  } catch {
    settled = { transportError: "facilitator_unavailable" };
  }
  if (settled.success !== true) {
    if (settleOutcomeUncertain(settled)) keepReservationForReconciliation(reservation, settled, settled.payer || verified.payer);
    else { reservation.definiteFailure = true; await releaseReplaySlot(reservation, process.env, fetch); }
    if (settleOutcomeUncertain(settled)) {
      res.setHeader("Retry-After", "60");
      return res.status(503).json({
        x402Version: 2,
        error: "Facilitator unavailable",
        code: "facilitator_unavailable",
        charged: "unknown",
        retry_after: 60,
        note: "do not re-sign: your authorization was verified but settlement failed on our side; retry later or use another facilitator",
        ...(settlementTransaction(settled) ? { transaction: settlementTransaction(settled) } : {}),
        detail: settled.errorReason || settled.transportError || "payment_settlement_failed",
      });
    }
    return res.status(402).json({ error: settled.errorReason || settled.transportError || "payment_settlement_failed" });
  }

  const proof = await verifyBaseSettlement({ settled, verified, payload, requirements, fetch, env: process.env, startedAt: requestStartedAt, reservation });
  if (!proof.ok) {
    await recordSettlementProofFailure(() => logCall({
      route: "/api/research-list",
      http_status: 503,
      billed: isHealthProbe(req) ? "health" : "settlement_unverified",
      amount: null,
      network: requirements.network,
      tx_hash: settlementTransaction(settled) || null,
      payer: verified.payer || null,
    }, { env: process.env, fetch, req }), requestStartedAt);
    return sendSettlementProofError(res, proof, settled);
  }

  const q = req.query || {};
  const clip = (v) => String(v || "").slice(0, 120);
  const tx = settlementTransaction(settled) || settled.payout || null;
  res.setHeader("Payment-Response", Buffer.from(JSON.stringify({ success: settled.success, transaction: tx })).toString("base64"));
  const paidBody = await attachPaidReceipt({
    req, res, env: process.env, fetch,
    body: {
      service: "Sipiteno research list, sample plus manual delivery",
      paid: { amount: String(PRICE_USD), currency: "USDC", network: BASE_CHAIN, transaction: tx },
      what_this_response_is: "A 10-row sample (Columbus, OH: plumbing, house cleaning, electrical) showing the CSV shape of the list. It is not the 100-row file.",
      next_step: "The full list is 100 rows for one trade and one US city. It is not generated by this endpoint. To get it, email sales@sipiteno.com with: the transaction hash above, the trade, the US city, and the contact email the list should be sent to. The list is prepared manually and emailed to that contact. No delivery time is guaranteed.",
      contact: "sales@sipiteno.com",
      received_query_not_stored: { trade: clip(q.trade || q.niche), city: clip(q.city), contact_email: clip(q.contact_email), note: "This endpoint does not store these values. Include them in your email." },
      sample: {
        format: "csv-shaped rows",
        columns: ["business", "trade", "website", "public_phone_on_site", "public_email_on_site", "service_area_mentions_on_site", "source_checked"],
        rows: SAMPLE_ROWS,
      },
    },
    endpoint: "/api/research-list", network: BASE_CHAIN, billed: "paid",
    amountUsd: String(PRICE_USD), txHash: tx,
  });
  await markReplayDelivered(reservation, process.env, fetch);
  return res.status(200).json(paidBody);
}

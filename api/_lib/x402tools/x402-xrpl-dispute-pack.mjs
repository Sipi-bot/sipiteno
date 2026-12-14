// x402-xrpl-dispute-pack: the XRP Seoul panel's single most important named gap -
// "XRP went through the rail, this is not what I ordered, I want my money back".
// XRPL payments are final: there is no chargeback, so the dispute must be built
// from the memo fields AT PAYMENT TIME. One call grades whether a payment's memo
// carries enough evidence to dispute later - core completeness %, missing fields,
// refund window open or closed - with a verdict disputable / evidence_partial /
// blind. $0.002 USDC on Base. Pure math, no network.

// --- pure helpers (unit-tested) ---

export const MEMO_VOCAB = [
  "merchant_id",
  "order_id",
  "item_list",
  "price_breakdown",
  "delivery_deadline",
  "refund_window_hours",
  "agent_id",
  "session_ref",
];

export const REQUIRED_CORE = ["merchant_id", "order_id", "item_list", "price_breakdown"];

export function disputePack({ memo_fields_present, paid_items, delivered_items, payment_final_hours, refund_window_hours_declared } = {}) {
  const present = String(memo_fields_present || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const presentSet = new Set(present);
  const presentCore = REQUIRED_CORE.filter((f) => presentSet.has(f));
  const missingCore = REQUIRED_CORE.filter((f) => !presentSet.has(f));
  const completenessPct = Math.round((presentCore.length / REQUIRED_CORE.length) * 1000) / 10;
  const windowOpen = Number(refund_window_hours_declared || 0) > 0;
  const paid = Number(paid_items);
  const delivered = Number(delivered_items);

  let verdict;
  if (presentCore.length === REQUIRED_CORE.length && windowOpen && delivered < paid) verdict = "disputable";
  else if (completenessPct >= 50) verdict = "evidence_partial";
  else verdict = "blind";

  const copy = {
    disputable: {
      money_note:
        "XRPL panel point: on XRPL there is no chargeback - the memo IS the dispute; a payment without core memo fields cannot be argued, only apologized for. This payment carries the full core record, the refund window is open and delivery fell short - the memo argues for you.",
      headline: `disputable (${completenessPct}% memo evidence, window open, ${delivered}/${paid} delivered): the memo carries the argument - file the refund demand inside the window`,
      action: "build the dispute from these memo fields (merchant_id, order_id, item_list, price_breakdown) plus the delivered/paid shortfall and send it before the refund window closes",
    },
    evidence_partial: {
      money_note:
        "XRPL panel point: on XRPL there is no chargeback - the memo IS the dispute; a payment without core memo fields cannot be argued, only apologized for. The core record is partial - you can argue from what the memo carries, but expect the seller to attack the gaps.",
      headline: `evidence_partial (${completenessPct}% memo evidence, missing: ${missingCore.join(", ") || "none"}): argue from what the memo carries`,
      action: "collect any off-rail corroboration (emails, session logs, delivery receipts) to patch the missing memo fields, then open the refund conversation",
    },
    blind: {
      money_note:
        "XRPL panel point: on XRPL there is no chargeback - the memo IS the dispute; a payment without core memo fields cannot be argued, only apologized for. This payment is blind: without the core memo fields there is nothing on the rail to argue with.",
      headline: `blind (${completenessPct}% memo evidence, missing: ${missingCore.join(", ")}): no chargeback exists on XRPL and the memo cannot carry a dispute`,
      action: "accept the loss as tuition; for the next payment, refuse to pay unless the memo carries merchant_id, order_id, item_list and price_breakdown",
    },
  };

  return {
    verdict,
    completeness_pct: completenessPct,
    present_core_count: presentCore.length,
    missing_core: missingCore,
    window_open: windowOpen,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const xrplDisputePackTool = {
  slug: "x402-xrpl-dispute-pack",
  path: "/api/x402/x402-xrpl-dispute-pack",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno XRPL Dispute Pack",
  tags: ["agent-tools", "xrpl", "disputes"],
  description:
    "x402 xrpl dispute pack: XRPL payments are final - no chargeback, so the memo fields at payment time are the whole dispute. x402-xrpl-dispute-pack grades if a memo carries enough evidence to dispute later: core completeness %, missing fields, refund window open or closed, verdict disputable / evidence_partial / blind. Pure math, no network. $0.002 on Base. Params: memo_fields_present=, paid_items=, delivered_items=, payment_final_hours=, refund_window_hours_declared=.",
  params: {
    memo_fields_present: { description: "comma-separated memo fields carried at payment time, from the fixed vocabulary (case-sensitive): merchant_id,order_id,item_list,price_breakdown,delivery_deadline,refund_window_hours,agent_id,session_ref - required" },
    paid_items: { description: "items paid for, integer >= 1, required" },
    delivered_items: { description: "items actually delivered, integer 0..paid_items, required" },
    payment_final_hours: { description: "hours since the payment became final, number >= 0, required" },
    refund_window_hours_declared: { description: "refund window the seller declared in hours, 0-8760, optional, default 0 = none" },
  },
  required: ["memo_fields_present", "paid_items", "delivered_items", "payment_final_hours"],
  exampleQuery: {
    memo_fields_present: "merchant_id,order_id,item_list,price_breakdown,agent_id",
    paid_items: "2",
    delivered_items: "1",
    payment_final_hours: "1",
    refund_window_hours_declared: "72",
  },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, completeness_pct: { type: "number" }, missing_core: { type: "array" }, "present_core_count": { "type": "number" }, "window_open": { "type": "boolean" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } }, required: ["verdict", "completeness_pct"] },
  outputExample: {
      "verdict": "disputable",
      "completeness_pct": 100,
      "present_core_count": 4,
      "missing_core": [],
      "window_open": true,
      "money_note": "XRPL panel point: on XRPL there is no chargeback - the memo IS the dispute; a payment without core memo fields cannot be argued, only apologized for. This payment carries the full core record, the refund window is open and delivery fell short - the memo argues for you.",
      "headline": "disputable (100% memo evidence, window open, 1/2 delivered): the memo carries the argument - file the refund demand inside the window",
      "action": "build the dispute from these memo fields (merchant_id, order_id, item_list, price_breakdown) plus the delivered/paid shortfall and send it before the refund window closes"
    },
  validate(q) {
    if (q?.memo_fields_present === undefined) return { ok: false, error: "MEMO_FIELDS_PRESENT_REQUIRED" };
    if (typeof q.memo_fields_present !== "string" || !q.memo_fields_present.trim()) {
      return { ok: false, error: "MEMO_FIELDS_PRESENT_INVALID (comma-separated from the fixed vocabulary)" };
    }
    const fields = q.memo_fields_present.split(",").map((s) => s.trim()).filter(Boolean);
    const unknown = fields.filter((f) => !MEMO_VOCAB.includes(f));
    if (unknown.length) return { ok: false, error: `MEMO_FIELDS_PRESENT_INVALID (unknown field: ${unknown.join(", ")})` };
    if (!fields.length) return { ok: false, error: "MEMO_FIELDS_PRESENT_INVALID (no vocabulary fields found)" };

    if (q?.paid_items === undefined) return { ok: false, error: "PAID_ITEMS_REQUIRED" };
    const paid = Number(q.paid_items);
    if (!Number.isFinite(paid) || Math.round(paid) !== paid || paid < 1) return { ok: false, error: "PAID_ITEMS_INVALID (integer >= 1)" };

    if (q?.delivered_items === undefined) return { ok: false, error: "DELIVERED_ITEMS_REQUIRED" };
    const delivered = Number(q.delivered_items);
    if (!Number.isFinite(delivered) || Math.round(delivered) !== delivered || delivered < 0) return { ok: false, error: "DELIVERED_ITEMS_INVALID (integer 0..paid_items)" };
    if (delivered > paid) return { ok: false, error: "DELIVERED_ITEMS_EXCEEDS_PAID (delivered_items cannot exceed paid_items)" };

    if (q?.payment_final_hours === undefined) return { ok: false, error: "PAYMENT_FINAL_HOURS_REQUIRED" };
    const finalHours = Number(q.payment_final_hours);
    if (!Number.isFinite(finalHours) || finalHours < 0) return { ok: false, error: "PAYMENT_FINAL_HOURS_INVALID (number >= 0)" };

    let windowHours = 0;
    if (q?.refund_window_hours_declared !== undefined && q.refund_window_hours_declared !== "") {
      windowHours = Number(q.refund_window_hours_declared);
      if (!Number.isFinite(windowHours) || windowHours < 0 || windowHours > 8760) return { ok: false, error: "REFUND_WINDOW_HOURS_DECLARED_INVALID (number 0..8760)" };
    }

    return { ok: true, value: {
      memo_fields_present: fields.join(","),
      paid_items: paid,
      delivered_items: delivered,
      payment_final_hours: finalHours,
      refund_window_hours_declared: windowHours,
    } };
  },
  async run(v) {
    return disputePack(v);
  },
};

export default xrplDisputePackTool;

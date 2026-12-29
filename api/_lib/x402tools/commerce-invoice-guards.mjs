// Commerce invoice guards: pre-purchase verdicts for the paid jobs around a
// dynamic digital-goods invoice (gift card, product detail, invoice create,
// checkout total, top-up, eSIM, invoice status). Each tool checks supplied
// fields only. None sells inventory, fetches a catalog, pays, delivers a
// code, or verifies a seller. The job is the second before money moves:
// wrong country, price above face value, arithmetic drift, expired lock,
// or paying again for an invoice that already settled.

export const COMMERCE_GUARD_DISCLAIMER =
  "Checks supplied fields only; does not fetch a catalog or invoice, sell inventory, pay, deliver a code, or verify the seller. A proceed verdict means the supplied fields are consistent, not that the product or seller is genuine.";

const round6 = (n) => Math.round(n * 1e6) / 1e6;
const clean = (raw, max = 128) => {
  if (raw === undefined || raw === null) return null;
  const s = String(raw).trim();
  return s ? s.slice(0, max) : null;
};
const num = (raw) => {
  if (raw === undefined || raw === null || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(String(raw).trim());
  return Number.isFinite(n) ? n : NaN;
};
const bool = (raw) => {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw === "boolean") return raw;
  const s = String(raw).trim().toLowerCase();
  if (["true", "1", "yes"].includes(s)) return true;
  if (["false", "0", "no"].includes(s)) return false;
  return NaN;
};
const norm = (s) => (s ? s.trim().toLowerCase() : null);

function makeValidator(fields) {
  return (q = {}) => {
    const value = {};
    for (const [name, kind, required] of fields) {
      const raw = q[name];
      if (kind === "number") {
        const n = num(raw);
        if (Number.isNaN(n) || (required && (n === null || n <= 0)) || (!required && n !== null && n < 0)) {
          return { ok: false, error: `invalid_${name}`, hint: `${name}=25 (${required ? "positive number, required" : "number, optional"})` };
        }
        value[name] = n;
      } else if (kind === "bool") {
        const b = bool(raw);
        if (Number.isNaN(b) || (required && b === null)) {
          return { ok: false, error: `invalid_${name}`, hint: `${name}=true or ${name}=false${required ? " (required)" : ""}` };
        }
        value[name] = b;
      } else {
        const s = clean(raw);
        if (required && !s) return { ok: false, error: `invalid_${name}`, hint: `${name} is required` };
        value[name] = s;
      }
    }
    return { ok: true, value };
  };
}

function finish(issues, goodVerdict, badVerdict, nextAction, extra = {}) {
  let score = 100;
  for (const i of issues) score -= i.severity === "critical" ? 40 : 10;
  score = Math.max(0, score);
  const verdict = issues.some((i) => i.severity === "critical") ? badVerdict : issues.length ? "review" : goodVerdict;
  return { verdict, score, issues, next_action: verdict === goodVerdict ? nextAction : verdict === "review" ? "confirm_the_flagged_fields_before_paying" : "do_not_pay_fix_the_critical_fields_first", ...extra };
}
const crit = (issues, code, detail) => issues.push({ code, severity: "critical", detail });
const rev = (issues, code, detail) => issues.push({ code, severity: "review", detail });

function premiumCheck(issues, face, price, label) {
  if (face === null || price === null) return;
  const premium = round6(price - face);
  if (price > face * 1.15 && premium > 0.5) crit(issues, "price_far_above_face_value", `${label} price ${price} USD is ${premium} USD above face value ${face} USD (more than 15%); confirm the markup is intended`);
  else if (premium > 0) rev(issues, "price_above_face_value", `${label} price ${price} USD is ${premium} USD above face value ${face} USD; confirm fees or markup are intended`);
}
function countryCheck(issues, a, b, aName, bName) {
  if (a && b && norm(a) !== norm(b)) crit(issues, "country_mismatch", `${aName} ${a} does not match ${bName} ${b}; digital goods are usually region locked`);
  else if (!a || !b) rev(issues, "country_missing", `supply both ${aName} and ${bName} so region lock can be checked`);
}

const audits = {
  gift(v) {
    const issues = [];
    countryCheck(issues, v.country, v.redeem_country, "country", "redeem_country");
    premiumCheck(issues, v.denomination_usd, v.price_usd, "gift card");
    if (v.expiry_days !== null && v.expiry_days < 30) rev(issues, "short_expiry", `expiry is ${v.expiry_days} days; confirm the recipient can redeem in time`);
    if (v.expiry_days === null) rev(issues, "expiry_missing", "no expiry_days supplied, so redemption window cannot be checked");
    if (!v.delivery_method) rev(issues, "delivery_missing", "no delivery_method supplied; confirm how the code reaches the recipient");
    if (v.refundable === false) rev(issues, "non_refundable", "marked non-refundable; a wrong country or denomination cannot be undone");
    return finish(issues, "buy", "do_not_buy", "create_the_invoice_then_run_invoice_pay_guard_before_signing", { safe_max_price_usd: round6(v.denomination_usd * 1.05), premium_usd: round6(v.price_usd - v.denomination_usd) });
  },
  detail(v) {
    const issues = [];
    premiumCheck(issues, v.denomination_usd, v.price_usd, "product");
    if (!v.country) rev(issues, "country_missing", "product detail has no country; region lock is the top digital-goods failure");
    if (v.expiry_days === null) rev(issues, "expiry_missing", "product detail has no expiry_days");
    else if (v.expiry_days < 30) rev(issues, "short_expiry", `expiry is ${v.expiry_days} days`);
    if (!v.delivery_method) rev(issues, "delivery_missing", "product detail has no delivery_method");
    if (!v.terms_present) rev(issues, "terms_missing", "no terms_present=true; redemption restrictions are not visible in the detail");
    if (v.in_stock === false) crit(issues, "out_of_stock", "detail says out of stock; do not create an invoice against it");
    return finish(issues, "proceed", "do_not_proceed", "detail_is_complete_enough_to_create_an_invoice", { premium_usd: round6(v.price_usd - v.denomination_usd) });
  },
  create(v) {
    const issues = [];
    const expected = round6(v.items_total_usd + (v.fees_usd || 0));
    const delta = round6(v.quoted_total_usd - expected);
    if (Math.abs(delta) > 0.5 && Math.abs(delta) > expected * 0.02) crit(issues, "total_arithmetic_drift", `quoted total ${v.quoted_total_usd} USD differs from items plus fees ${expected} USD by ${delta} USD`);
    else if (delta !== 0) rev(issues, "total_rounding_drift", `quoted total differs from items plus fees by ${delta} USD; confirm rounding or an unstated fee`);
    if (v.price_lock_minutes !== null && v.price_lock_minutes < 5) rev(issues, "short_price_lock", `price lock is ${v.price_lock_minutes} minutes; payment may race expiry`);
    if (v.price_lock_minutes === null) rev(issues, "price_lock_missing", "no price_lock_minutes supplied; invoice expiry cannot be planned");
    if (!v.currency) rev(issues, "currency_missing", "no currency supplied");
    if (v.refund_policy_present === false) rev(issues, "refund_policy_missing", "no refund policy visible before invoice creation");
    return finish(issues, "create", "do_not_create", "create_the_invoice_then_run_invoice_pay_guard_before_signing", { expected_total_usd: expected, amount_delta_usd: delta });
  },
  checkout(v) {
    const issues = [];
    const expected = round6(v.subtotal_usd + (v.fees_usd || 0) + (v.tax_usd || 0) - (v.discount_usd || 0));
    const delta = round6(v.quoted_total_usd - expected);
    if (Math.abs(delta) > 0.5 && Math.abs(delta) > expected * 0.02) crit(issues, "checkout_total_drift", `quoted total ${v.quoted_total_usd} USD differs from subtotal plus fees and tax minus discount ${expected} USD by ${delta} USD`);
    else if (delta !== 0) rev(issues, "checkout_rounding_drift", `quoted total differs from the itemised sum by ${delta} USD`);
    if (v.fees_usd !== null && v.subtotal_usd > 0 && v.fees_usd > v.subtotal_usd * 0.15) rev(issues, "fees_above_15pct", `fees ${v.fees_usd} USD exceed 15% of subtotal ${v.subtotal_usd} USD`);
    if (!v.currency) rev(issues, "currency_missing", "no currency supplied");
    if (!v.payment_network) rev(issues, "network_missing", "no payment_network supplied; settlement rail cannot be checked");
    return finish(issues, "proceed", "do_not_proceed", "totals_reconcile_run_invoice_pay_guard_before_signing", { expected_total_usd: expected, amount_delta_usd: delta });
  },
  topup(v) {
    const issues = [];
    countryCheck(issues, v.country, v.phone_country, "country", "phone_country");
    premiumCheck(issues, v.amount_usd, v.price_usd, "top-up");
    if (!v.operator) rev(issues, "operator_missing", "no operator supplied; a top-up to the wrong operator cannot be recalled");
    if (v.recipient_confirmed !== true) rev(issues, "recipient_not_confirmed", "recipient_confirmed is not true; confirm the phone number digit by digit before paying");
    return finish(issues, "buy", "do_not_buy", "create_the_invoice_then_run_invoice_pay_guard_before_signing", { safe_max_price_usd: round6(v.amount_usd * 1.05), premium_usd: round6(v.price_usd - v.amount_usd) });
  },
  esim(v) {
    const issues = [];
    countryCheck(issues, v.country, v.travel_country, "country", "travel_country");
    if (v.validity_days < 1) crit(issues, "invalid_validity", "validity_days must cover the trip");
    if (v.trip_days !== null && v.validity_days < v.trip_days) crit(issues, "validity_shorter_than_trip", `eSIM validity ${v.validity_days} days is shorter than the ${v.trip_days} day trip`);
    if (!v.activation_method) rev(issues, "activation_missing", "no activation_method supplied; confirm QR or code delivery before travel");
    if (v.data_gb !== null && v.data_gb > 0 && v.price_usd / v.data_gb > 10) rev(issues, "price_per_gb_high", `price is ${round6(v.price_usd / v.data_gb)} USD per GB; compare before buying`);
    if (v.hotspot_allowed === false) rev(issues, "hotspot_not_allowed", "hotspot is not allowed; confirm the traveller does not need tethering");
    return finish(issues, "buy", "do_not_buy", "create_the_invoice_then_run_invoice_pay_guard_before_signing", { price_per_gb_usd: v.data_gb ? round6(v.price_usd / v.data_gb) : null });
  },
  status(v) {
    const issues = [];
    const status = norm(v.status);
    let action = "check_status_again_before_any_payment";
    if (["paid", "delivered", "complete", "completed"].includes(status)) {
      crit(issues, "already_settled_do_not_repay", `status is ${status}; paying again would double-pay`);
      action = v.code_received ? "use_the_delivered_code_do_not_repay" : "retrieve_the_code_with_the_original_payment_proof_do_not_repay";
    } else if (status === "expired") {
      if (v.paid_amount_usd !== null && v.paid_amount_usd > 0) { crit(issues, "paid_but_expired", "invoice expired after payment; contact the seller with the tx hash, do not pay a second invoice blindly"); action = "contact_seller_with_tx_hash_do_not_repay"; }
      else action = "create_a_fresh_invoice_the_old_lock_is_dead";
    } else if (status === "failed") {
      action = "confirm_no_settlement_on_chain_then_create_a_fresh_invoice";
      rev(issues, "failed_status", "status is failed; verify no settlement landed before retrying");
    } else if (status === "refunded") {
      crit(issues, "refunded_do_not_reuse", "invoice was refunded; its code must not be used or repaid");
      action = "start_a_new_purchase_if_still_needed";
    } else if (status === "pending") {
      action = v.minutes_since_payment !== null && v.minutes_since_payment > 30 ? "escalate_to_seller_with_tx_hash_do_not_repay" : "wait_and_poll_status_do_not_repay";
      if (v.minutes_since_payment !== null && v.minutes_since_payment > 30) rev(issues, "pending_over_30m", `pending for ${v.minutes_since_payment} minutes; escalate with the tx hash instead of paying again`);
    } else {
      rev(issues, "unknown_status", `status ${v.status} is not recognised; do not pay until it is understood`);
    }
    if (v.paid_amount_usd !== null && v.invoice_amount_usd !== null && v.paid_amount_usd > v.invoice_amount_usd) crit(issues, "overpaid", `paid ${v.paid_amount_usd} USD against a ${v.invoice_amount_usd} USD invoice`);
    const out = finish(issues, "proceed", "do_not_proceed", action, { status });
    out.next_action = action;
    return out;
  },
};

function tool(cfg) {
  const validate = makeValidator(cfg.fields);
  const params = {};
  for (const [name, kind, required, description] of cfg.fields) {
    params[name] = { description: `${description}${required ? " (required)" : " (optional)"}` };
    if (kind === "number") params[name].pattern = "^[0-9]+(\\.[0-9]+)?$";
    if (kind === "bool") params[name].pattern = "^(true|false)$";
  }
  return {
    slug: cfg.slug,
    path: `/api/x402/${cfg.slug}`,
    priceAtomic: cfg.priceAtomic,
    priceLabel: cfg.priceLabel,
    serviceName: cfg.serviceName,
    tags: cfg.tags,
    description: `${cfg.copy} Inputs: ${cfg.fields.map(([n, , r]) => `${n}${r ? " required" : ""}`).join(", ")}. For ${cfg.buyer}. Checks supplied fields only; does not fetch a catalog or invoice, sell inventory, pay, or deliver a code. $${cfg.priceLabel} USDC. Free preview at /api/x402/${cfg.slug}-preview.`,
    params,
    required: cfg.fields.filter((f) => f[2]).map((f) => f[0]),
    exampleQuery: cfg.example,
    outputSchema: {
      type: "object",
      properties: {
        verdict: { type: "string" },
        score: { type: "integer" },
        issues: { type: "array" },
        next_action: { type: "string" },
        checked_at: { type: "string" },
      },
      required: ["verdict", "score", "issues", "next_action", "checked_at"],
    },
    outputExample: { verdict: cfg.goodVerdict, score: 100, issues: [], next_action: cfg.exampleNext, checked_at: "2026-12-29T00:00:00.000Z", disclaimer: COMMERCE_GUARD_DISCLAIMER },
    validate,
    async run(input = {}) {
      const v = validate(input);
      if (!v.ok) return v;
      return { ok: true, result: { ...audits[cfg.audit](v.value), checked_at: new Date().toISOString(), disclaimer: COMMERCE_GUARD_DISCLAIMER } };
    },
  };
}

export const giftCardBuyGuardTool = tool({
  slug: "gift-card-buy-guard", audit: "gift", priceAtomic: 20000, priceLabel: "0.02", goodVerdict: "buy", exampleNext: "create_the_invoice_then_run_invoice_pay_guard_before_signing",
  serviceName: "Sipiteno Gift Card Buy Guard", tags: ["commerce", "gift-card", "agent-wallet", "seller"],
  copy: "Before your agent buys a gift card it cannot refund, check region lock, price above face value, expiry and delivery. One verdict: buy, do_not_buy, or review, with the safe max price.",
  buyer: "shopping agents and wallet operators buying digital gift cards for a recipient in a specific country",
  fields: [["brand", "string", true, "Gift card brand"], ["country", "string", true, "Country the card is sold for"], ["redeem_country", "string", true, "Country where the recipient will redeem"], ["denomination_usd", "number", true, "Face value in USD"], ["price_usd", "number", true, "Price the agent would pay in USD"], ["expiry_days", "number", false, "Days until the card expires"], ["delivery_method", "string", false, "How the code is delivered"], ["refundable", "bool", false, "Whether the purchase is refundable"]],
  example: { brand: "Example Store", country: "US", redeem_country: "US", denomination_usd: "25", price_usd: "25", expiry_days: "365", delivery_method: "code", refundable: "true" },
});

export const digitalProductDetailGuardTool = tool({
  slug: "digital-product-detail-guard", audit: "detail", priceAtomic: 20000, priceLabel: "0.02", goodVerdict: "proceed", exampleNext: "detail_is_complete_enough_to_create_an_invoice",
  serviceName: "Sipiteno Digital Product Detail Guard", tags: ["commerce", "digital-goods", "agent-wallet", "seller"],
  copy: "A product detail that hides country, expiry, delivery or terms is where agent purchases die. Check completeness and price above face value before creating an invoice.",
  buyer: "shopping agents reading a digital-goods product detail before invoice creation",
  fields: [["product_type", "string", true, "Product type, for example gift_card, esim, topup"], ["denomination_usd", "number", true, "Face value in USD"], ["price_usd", "number", true, "Listed price in USD"], ["country", "string", false, "Country or region the product works in"], ["expiry_days", "number", false, "Days until expiry"], ["delivery_method", "string", false, "How the code is delivered"], ["terms_present", "bool", false, "Whether redemption terms are visible"], ["in_stock", "bool", false, "Whether the detail says in stock"]],
  example: { product_type: "gift_card", denomination_usd: "25", price_usd: "25", country: "US", expiry_days: "365", delivery_method: "code", terms_present: "true", in_stock: "true" },
});

export const invoiceCreateGuardTool = tool({
  slug: "invoice-create-guard", audit: "create", priceAtomic: 20000, priceLabel: "0.02", goodVerdict: "create", exampleNext: "create_the_invoice_then_run_invoice_pay_guard_before_signing",
  serviceName: "Sipiteno Invoice Create Guard", tags: ["commerce", "invoice", "agent-wallet", "seller"],
  copy: "Before creating a price-locked invoice, reconcile items plus fees against the quoted total and check the lock is long enough to pay inside it.",
  buyer: "shopping agents about to create a dynamic invoice for digital goods",
  fields: [["items_total_usd", "number", true, "Sum of items in USD"], ["quoted_total_usd", "number", true, "Total the seller quoted in USD"], ["fees_usd", "number", false, "Fees in USD"], ["currency", "string", false, "Invoice currency"], ["price_lock_minutes", "number", false, "Minutes the price stays locked"], ["refund_policy_present", "bool", false, "Whether a refund policy is visible"]],
  example: { items_total_usd: "25", quoted_total_usd: "25.25", fees_usd: "0.25", currency: "USD", price_lock_minutes: "15", refund_policy_present: "true" },
});

export const checkoutTotalGuardTool = tool({
  slug: "checkout-total-guard", audit: "checkout", priceAtomic: 20000, priceLabel: "0.02", goodVerdict: "proceed", exampleNext: "totals_reconcile_run_invoice_pay_guard_before_signing",
  serviceName: "Sipiteno Checkout Total Guard", tags: ["commerce", "checkout", "agent-wallet", "merchant"],
  copy: "Reconcile subtotal, fees, tax and discount against the quoted checkout total before your agent signs. Arithmetic drift is caught here, not after settlement.",
  buyer: "shopping agents and merchant agents verifying a checkout total before payment",
  fields: [["subtotal_usd", "number", true, "Subtotal in USD"], ["quoted_total_usd", "number", true, "Quoted total in USD"], ["fees_usd", "number", false, "Fees in USD"], ["tax_usd", "number", false, "Tax in USD"], ["discount_usd", "number", false, "Discount in USD"], ["currency", "string", false, "Checkout currency"], ["payment_network", "string", false, "Settlement network, for example eip155:8453"]],
  example: { subtotal_usd: "25", quoted_total_usd: "26.5", fees_usd: "0.5", tax_usd: "1", discount_usd: "0", currency: "USD", payment_network: "eip155:8453" },
});

export const topupBuyGuardTool = tool({
  slug: "topup-buy-guard", audit: "topup", priceAtomic: 20000, priceLabel: "0.02", goodVerdict: "buy", exampleNext: "create_the_invoice_then_run_invoice_pay_guard_before_signing",
  serviceName: "Sipiteno Top-Up Buy Guard", tags: ["commerce", "topup", "agent-wallet", "seller"],
  copy: "A phone top-up to the wrong country, operator or number cannot be recalled. Check all three plus price above face value before your agent pays.",
  buyer: "agents buying mobile top-ups for a named recipient",
  fields: [["country", "string", true, "Country the top-up is sold for"], ["phone_country", "string", true, "Country of the recipient phone number"], ["amount_usd", "number", true, "Top-up face amount in USD"], ["price_usd", "number", true, "Price the agent would pay in USD"], ["operator", "string", false, "Mobile operator"], ["recipient_confirmed", "bool", false, "Whether the recipient number was confirmed digit by digit"]],
  example: { country: "GR", phone_country: "GR", amount_usd: "10", price_usd: "10", operator: "Example Mobile", recipient_confirmed: "true" },
});

export const esimBuyGuardTool = tool({
  slug: "esim-buy-guard", audit: "esim", priceAtomic: 20000, priceLabel: "0.02", goodVerdict: "buy", exampleNext: "create_the_invoice_then_run_invoice_pay_guard_before_signing",
  serviceName: "Sipiteno eSIM Buy Guard", tags: ["commerce", "esim", "travel", "agent-wallet"],
  copy: "Before your agent buys travel data, check the eSIM country matches the trip, validity covers every day, activation is clear and price per GB is sane.",
  buyer: "travel and shopping agents buying eSIM data for a named trip",
  fields: [["country", "string", true, "Country the eSIM covers"], ["travel_country", "string", true, "Country the traveller visits"], ["price_usd", "number", true, "Price in USD"], ["validity_days", "number", true, "Days the eSIM stays valid"], ["data_gb", "number", false, "Data allowance in GB"], ["trip_days", "number", false, "Length of the trip in days"], ["activation_method", "string", false, "How the eSIM activates, for example QR"], ["hotspot_allowed", "bool", false, "Whether tethering is allowed"]],
  example: { country: "GR", travel_country: "GR", price_usd: "12", validity_days: "15", data_gb: "10", trip_days: "7", activation_method: "QR", hotspot_allowed: "true" },
});

export const invoiceStatusGuardTool = tool({
  slug: "invoice-status-guard", audit: "status", priceAtomic: 10000, priceLabel: "0.01", goodVerdict: "proceed", exampleNext: "create_a_fresh_invoice_the_old_lock_is_dead",
  serviceName: "Sipiteno Invoice Status Guard", tags: ["commerce", "invoice", "agent-wallet", "seller"],
  copy: "Paid, pending, expired, failed or refunded: one next action for an invoice status, with double-pay blocked when it already settled.",
  buyer: "agents polling a digital-goods invoice after payment",
  fields: [["status", "string", true, "Invoice status: pending, paid, delivered, expired, failed, refunded"], ["invoice_amount_usd", "number", false, "Invoice amount in USD"], ["paid_amount_usd", "number", false, "Amount already paid in USD"], ["minutes_since_payment", "number", false, "Minutes since payment was sent"], ["code_received", "bool", false, "Whether the redemption code was received"]],
  example: { status: "expired", invoice_amount_usd: "25", paid_amount_usd: "0", minutes_since_payment: "20", code_received: "false" },
});

export const commerceInvoiceGuardTools = [
  giftCardBuyGuardTool,
  digitalProductDetailGuardTool,
  invoiceCreateGuardTool,
  checkoutTotalGuardTool,
  topupBuyGuardTool,
  esimBuyGuardTool,
  invoiceStatusGuardTool,
];

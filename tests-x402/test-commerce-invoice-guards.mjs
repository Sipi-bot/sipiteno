import assert from "node:assert";
import { commerceInvoiceGuardTools } from "../api/_lib/x402tools/commerce-invoice-guards.mjs";

assert.equal(commerceInvoiceGuardTools.length, 7);
for (const tool of commerceInvoiceGuardTools) {
  const clean = await tool.run(tool.exampleQuery);
  assert.equal(clean.ok, true, tool.slug);
  assert.equal(clean.result.score, 100, `${tool.slug} example must be clean: ${JSON.stringify(clean.result.issues)}`);
  assert.ok(clean.result.next_action, tool.slug);
  const bad = await tool.run({});
  assert.equal(bad.ok, false, `${tool.slug} empty input must fail validation`);
}

const bySlug = Object.fromEntries(commerceInvoiceGuardTools.map((t) => [t.slug, t]));
let r = await bySlug["gift-card-buy-guard"].run({ brand: "X", country: "US", redeem_country: "GR", denomination_usd: 25, price_usd: 40 });
assert.equal(r.result.verdict, "do_not_buy");
r = await bySlug["checkout-total-guard"].run({ subtotal_usd: 25, quoted_total_usd: 40, fees_usd: 0, currency: "USD", payment_network: "eip155:8453" });
assert.equal(r.result.verdict, "do_not_proceed");
r = await bySlug["invoice-status-guard"].run({ status: "paid", invoice_amount_usd: 25, paid_amount_usd: 25, code_received: false });
assert.equal(r.result.verdict, "do_not_proceed");
assert.match(r.result.next_action, /do_not_repay/);
r = await bySlug["esim-buy-guard"].run({ country: "GR", travel_country: "GR", price_usd: 12, validity_days: 3, trip_days: 7, data_gb: 10, activation_method: "QR", hotspot_allowed: true });
assert.equal(r.result.verdict, "do_not_buy");
r = await bySlug["topup-buy-guard"].run({ country: "GR", phone_country: "US", amount_usd: 10, price_usd: 10, operator: "X", recipient_confirmed: true });
assert.equal(r.result.verdict, "do_not_buy");

console.log("commerce-invoice-guards tests pass");

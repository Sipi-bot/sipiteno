import assert from "node:assert";
import { auditInvoicePay, invoicePayGuardTool } from "../api/_lib/x402tools/invoice-pay-guard.mjs";

const NOW = new Date("2026-12-29T00:00:00Z");
const clean = {
  expected_amount_usd: 25,
  quoted_amount_usd: 25,
  max_authorized_usd: 25,
  scheme: "upto",
  payee: "0xAbC0000000000000000000000000000000000001",
  expected_payee: "0xabc0000000000000000000000000000000000001",
  network: "eip155:8453",
  expires_at: "2026-12-29T01:00:00Z",
  already_paid: false,
  invoice_id: "inv-1",
};

let r = auditInvoicePay(clean, NOW);
assert.equal(r.verdict, "pay", "clean invoice pays");
assert.equal(r.score, 100, "clean invoice scores 100");
assert.equal(r.issues.length, 0, "clean invoice has no issues");
assert.equal(r.safe_authorization_cap_usd, 25, "safe cap equals quoted");
assert.equal(r.amount_delta_usd, 0, "clean delta is zero");

r = auditInvoicePay({ ...clean, quoted_amount_usd: 30, expected_amount_usd: 30 }, NOW);
assert.equal(r.verdict, "do_not_pay", "quoted above authorized cap is do_not_pay");
assert.ok(r.issues.some((i) => i.code === "quoted_above_max_authorized" && i.severity === "critical"), "over-cap issue present");

r = auditInvoicePay({ ...clean, expires_at: "2026-12-28T23:59:00Z" }, NOW);
assert.equal(r.verdict, "do_not_pay", "expired price lock is do_not_pay");
assert.ok(r.issues.some((i) => i.code === "price_lock_expired"), "expired issue present");

r = auditInvoicePay({ ...clean, payee: "0x0000000000000000000000000000000000000002" }, NOW);
assert.equal(r.verdict, "do_not_pay", "payee mismatch is do_not_pay");
assert.ok(r.issues.some((i) => i.code === "payee_mismatch"), "payee mismatch issue present");

r = auditInvoicePay({ ...clean, max_authorized_usd: 1000 }, NOW);
assert.equal(r.verdict, "review", "upto cap 1000 vs quoted 25 is review");
assert.ok(r.issues.some((i) => i.code === "cap_far_above_invoice" && i.severity === "review"), "cap far above invoice issue present");
assert.equal(r.safe_authorization_cap_usd, 25, "safe cap recommends quoted");

r = auditInvoicePay({ ...clean, already_paid: true }, NOW);
assert.equal(r.verdict, "do_not_pay", "already paid is do_not_pay");
assert.ok(r.issues.some((i) => i.code === "already_paid"), "already paid issue present");

r = auditInvoicePay({ ...clean, expected_amount_usd: 20 }, NOW);
assert.equal(r.verdict, "do_not_pay", "quoted more than 2% and $0.50 above expected is do_not_pay");
assert.ok(r.issues.some((i) => i.code === "amount_above_expected"), "amount above expected issue present");

assert.equal(invoicePayGuardTool.validate({ quoted_amount_usd: "25" }).ok, false, "missing expected amount rejected");
assert.equal(invoicePayGuardTool.validate({ expected_amount_usd: "25", quoted_amount_usd: "abc" }).ok, false, "non-numeric quoted rejected");
assert.equal(invoicePayGuardTool.validate({ expected_amount_usd: "25", quoted_amount_usd: "25", scheme: "later" }).ok, false, "unknown scheme rejected");
assert.equal(invoicePayGuardTool.validate({ expected_amount_usd: "25", quoted_amount_usd: "25" }).ok, true, "required pair accepted");

const run = await invoicePayGuardTool.run({ ...clean, expected_amount_usd: "25", quoted_amount_usd: "25" });
assert.equal(run.ok, true, "run ok on clean input");
assert.equal(run.result.verdict, "pay", "run verdict pay");
assert.ok(run.result.checked_at, "run stamps checked_at");
assert.ok(run.result.disclaimer.includes("does not fetch the invoice"), "honest limit present");

console.log("invoice-pay-guard tests pass");

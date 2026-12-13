// tests-x402/test-invoice-dispute.mjs — offline checks for x402-invoice-dispute
import { invoiceDisputeVerdict, buildInvoiceDispute, invoiceDisputeTool } from "../api/_lib/x402tools/x402-invoice-dispute.mjs";

const base = {
  invoice_id: "INV-2041-88",
  invoice_total: 25,
  amount_paid: 25,
  delivered_calls: 118,
  disputed_reason: "services_not_received",
  evidence_tx: "0x9c2f4b7a1e8d6c3b5a09f7e2d4c6b8a0f3e5d7c9b1a3f5e7d9c2b4a6f8e0d3c5b",
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", invoiceDisputeTool.slug === "x402-invoice-dispute");
ok("priceAtomic", invoiceDisputeTool.priceAtomic === 5000);
ok("description length", invoiceDisputeTool.description.length <= 500);
ok("description has slug", invoiceDisputeTool.description.includes("x402-invoice-dispute"));
ok("required present", Array.isArray(invoiceDisputeTool.required) && invoiceDisputeTool.required.length >= 4);
ok("exampleQuery all strings", Object.values(invoiceDisputeTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing invoice_id", invoiceDisputeTool.validate({ ...base, invoice_id: undefined }).error === "invoice_id_required");
ok("bad total", invoiceDisputeTool.validate({ ...base, invoice_total: -1 }).error === "invoice_total_invalid (positive number)");
ok("bad paid", invoiceDisputeTool.validate({ ...base, amount_paid: "x" }).error === "amount_paid_invalid (non-negative number)");
ok("bad reason", invoiceDisputeTool.validate({ ...base, disputed_reason: "vibes" }).error.startsWith("disputed_reason_invalid"));
ok("bad calls", invoiceDisputeTool.validate({ ...base, delivered_calls: -5 }).error === "delivered_calls_invalid (non-negative number)");
ok("bad tx", invoiceDisputeTool.validate({ ...base, evidence_tx: "nothex" }).error === "evidence_tx_invalid (want 0x + 40-66 hex chars)");
ok("valid passes", invoiceDisputeTool.validate(base).ok === true);
ok("value coerced", invoiceDisputeTool.validate({ ...base, invoice_total: "25.00", amount_paid: "25.00", delivered_calls: "118" }).value.delivered_calls === 118);

// verdict branches
ok("logs answer not_received", invoiceDisputeVerdict(base) === "dispute_invalid");
ok("zero logs valid", invoiceDisputeVerdict({ ...base, delivered_calls: 0 }) === "dispute_valid");
ok("overpaid partial", invoiceDisputeVerdict({ ...base, disputed_reason: "duplicate_charge", amount_paid: 50 }) === "dispute_partial");
ok("paid once invalid", invoiceDisputeVerdict({ ...base, disputed_reason: "duplicate_charge" }) === "dispute_invalid");
ok("mismatch equal invalid", invoiceDisputeVerdict({ ...base, disputed_reason: "amount_mismatch" }) === "dispute_invalid");
ok("mismatch underpaid partial", invoiceDisputeVerdict({ ...base, disputed_reason: "amount_mismatch", amount_paid: 20 }) === "dispute_partial");
ok("unauthorized no tx valid", invoiceDisputeVerdict({ ...base, disputed_reason: "unauthorized", evidence_tx: null }) === "dispute_valid");
ok("unauthorized with tx invalid", invoiceDisputeVerdict({ ...base, disputed_reason: "unauthorized" }) === "dispute_invalid");

// build outputs
const r = buildInvoiceDispute(base, "2026-12-13T16:00:00.000Z");
ok("build verdict", r.verdict === "dispute_invalid");
ok("letter mentions invoice", r.letter_markdown.includes("INV-2041-88"));
ok("letter cites call count", r.letter_markdown.includes("118"));
ok("partial carries delta", buildInvoiceDispute({ ...base, disputed_reason: "amount_mismatch", amount_paid: 20 }).delta === 5);
ok("valid headline", buildInvoiceDispute({ ...base, delivered_calls: 0 }).headline.startsWith("dispute_valid"));
ok("proof lines", Array.isArray(r.proof_lines) && r.proof_lines.length === 6);

// outputExample must equal a real compute on exampleQuery (PayAPI repair wave)
ok("exampleQuery validates", invoiceDisputeTool.validate(invoiceDisputeTool.exampleQuery).ok === true);
{
  const ev = invoiceDisputeTool.validate(invoiceDisputeTool.exampleQuery).value;
  const er = buildInvoiceDispute(ev, "2026-12-13T16:00:00.000Z");
  ok("outputExample verdict matches compute", invoiceDisputeTool.outputExample.verdict === er.verdict);
  ok("outputExample delta matches compute", invoiceDisputeTool.outputExample.delta === er.delta);
  ok("outputExample headline matches compute", invoiceDisputeTool.outputExample.headline === er.headline);
}

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);

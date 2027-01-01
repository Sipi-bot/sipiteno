// tests-x402/test-x402-receipt-verdict.mjs — offline checks for x402-receipt-verdict
import { receiptVerdict, receiptVerdictTool } from "../api/_lib/x402tools/x402-receipt-verdict.mjs";

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// tool shape
ok("slug", receiptVerdictTool.slug === "x402-receipt-verdict");
ok("path", receiptVerdictTool.path === "/api/x402/x402-receipt-verdict");
ok("priceAtomic 0.05", receiptVerdictTool.priceAtomic === 50000);
ok("description <= 500", receiptVerdictTool.description.length <= 500);
ok("required trio", JSON.stringify(receiptVerdictTool.required) === JSON.stringify(["tx", "pay_to", "amount"]));

// outputSchema covers required output keys
const schemaKeys = Object.keys(receiptVerdictTool.outputSchema.properties);
for (const k of ["verdict", "checks", "amount_usdc", "expected_amount_usdc", "dispute_window_hours", "exhibit", "dispute_note", "checked_at", "headline"]) {
  ok(`schema has ${k}`, schemaKeys.includes(k));
}

// validate()
ok("bad tx rejected", receiptVerdictTool.validate({ tx: "nothex", pay_to: "0x" + "1".repeat(40), amount: "5" }).error !== undefined);
ok("bad pay_to rejected", receiptVerdictTool.validate({ tx: "0x" + "a".repeat(64), pay_to: "0x123", amount: "5" }).error !== undefined);
ok("bad amount rejected", receiptVerdictTool.validate({ tx: "0x" + "a".repeat(64), pay_to: "0x" + "1".repeat(40), amount: "abc" }).error !== undefined);
ok("valid passes", receiptVerdictTool.validate({ tx: "0x" + "a".repeat(64), pay_to: "0x" + "1".repeat(40), amount: "5" }).ok === true);

// verdict logic against a synthetic Base receipt
const TX = "0x" + "a".repeat(64);
const PAYEE = "0x" + "1".repeat(40);
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913".toLowerCase();
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const padTopic = (addr) => "0x" + "0".repeat(24) + addr.toLowerCase().slice(2);
const payer = "0x" + "3".repeat(40);

const liveFor = (amountAtomic, toAddr = PAYEE, over = {}) => ({
  status: "0x1",
  logs: [{ address: USDC, topics: [TRANSFER_TOPIC, padTopic(payer), padTopic(toAddr)], data: "0x" + BigInt(amountAtomic).toString(16).padStart(64, "0") }],
  block_number: 999,
  block_time: new Date(Date.now() - 3600 * 1000).toISOString(),
  ...over,
});

const r1 = receiptVerdict({ tx: TX, pay_to: PAYEE, amount: "5" }, liveFor(5000000));
ok("receipt_valid", r1.verdict === "receipt_valid");
ok("exhibit populated", r1.exhibit && r1.exhibit.amount_usdc === 5 && r1.exhibit.verdict === "receipt_valid");
ok("dispute_note cites tx", r1.dispute_note.includes(TX.slice(0, 10)));

const r2 = receiptVerdict({ tx: TX, pay_to: "0x" + "2".repeat(40), amount: "5" }, liveFor(5000000));
ok("payee mismatch", r2.verdict === "receipt_mismatch");

const r3 = receiptVerdict({ tx: TX, pay_to: PAYEE, amount: "9" }, liveFor(5000000));
ok("amount mismatch", r3.verdict === "receipt_mismatch");

const r4 = receiptVerdict({ tx: TX, pay_to: PAYEE, amount: "5" }, liveFor(5000000, PAYEE, { status: "0x0" }));
ok("reverted detected", r4.verdict === "receipt_reverted");

const r5 = receiptVerdict({ tx: TX, pay_to: PAYEE, amount: "5" }, liveFor(5000000, PAYEE, { block_time: new Date(Date.now() - 400 * 24 * 3600 * 1000).toISOString() }));
ok("stale detected", r5.verdict === "receipt_stale");

const r6 = receiptVerdict({ tx: TX, pay_to: PAYEE, amount: "5" }, liveFor(6000000));
ok("overpay -> mismatch", r6.verdict === "receipt_mismatch");
ok("overpay action reconciles", r6.action.includes("overpays"));

console.log(`test-x402-receipt-verdict: ${pass} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);

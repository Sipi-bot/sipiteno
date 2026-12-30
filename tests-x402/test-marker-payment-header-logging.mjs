import assert from "node:assert/strict";
import { requestLogFields } from "../api/_lib/referral.mjs";

// Unpaid marker test: marker stored, payment header absent.
assert.deepEqual(
  requestLogFields({ headers: { "x-paidbybots-ref": "pbb_macaroon_test_20261230" } }),
  { marker: "pbb_macaroon_test_20261230", payment_header_present: false, payment_header_name: null },
);
// Paid retry: presence and header name only, value never returned.
const paid = requestLogFields({ headers: { "x-sipi-referral": "macaroon-network", "payment-signature": "SECRET-SIGNED-BLOB" } });
assert.deepEqual(paid, { marker: "macaroon-network", payment_header_present: true, payment_header_name: "payment-signature" });
assert.ok(!JSON.stringify(paid).includes("SECRET"));
// Legacy header, case-insensitive names, invalid marker dropped.
assert.deepEqual(
  requestLogFields({ headers: { "X-Payment": "blob", "X-PaidByBots-Ref": "bad marker!" } }),
  { marker: null, payment_header_present: true, payment_header_name: "x-payment" },
);
// No request: unknown, not false.
assert.deepEqual(requestLogFields(null), { marker: null, payment_header_present: null, payment_header_name: null });
// Empty payment header counts as absent.
assert.equal(requestLogFields({ headers: { "x-payment": "  " } }).payment_header_present, false);
console.log("marker/payment-header logging: ok");

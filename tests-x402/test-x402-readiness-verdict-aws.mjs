// tests for aws-fiat flavor detection in x402-readiness-verdict
import { readinessVerdict } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-readiness-verdict.mjs";

let passed = 0;
let failed = 0;
function check(name, cond) {
  if (cond) passed++;
  else { failed++; console.log(`FAIL: ${name}`); }
}

// fake quote token: header.payload.signature (payload carries price)
const qtPayload = Buffer.from(JSON.stringify({ iss: "https://seller.example.com", aud: "aws:marketplace", price: { amount: "0.01", currency: "USD" } })).toString("base64url");
const quoteToken = `eyJhbGciOiJFUzI1NiJ9.${qtPayload}.c2ln`;

// 1. full aws-fiat wall: aws:* network + sentinel payTo + iso4217 asset + quote token -> pass, flavor aws-fiat
const awsWall = {
  reachable: true, status: 402, url: "https://seller.example.com/api/paid", final_url: null,
  body_json: {
    x402Version: 2,
    accepts: [{ scheme: "exact", network: "aws:base", asset: "iso4217:USD", amount: "0.01", payTo: "urn:x402:agentic-commerce:see-quote", maxTimeoutSeconds: 300 }],
    extra: { quoteToken },
  },
  www_authenticate_count: 1,
  www_authenticate: 'X402 realm="aws", method="tempo"',
  content_type: "application/json",
  payment_required: null,
  access_control_allow_origin: "*",
};
const v1 = readinessVerdict({ url: "https://seller.example.com/api/paid" }, awsWall);
check("aws flavor detected", v1.flavor === "aws-fiat");
check("aws fiat_amount ok", v1.criteria.find((c) => c.id === "fiat_amount")?.ok === true);
check("aws fiat_pay_to ok", v1.criteria.find((c) => c.id === "fiat_pay_to")?.ok === true);
check("aws quote token ok", v1.criteria.find((c) => c.id === "aws_quote_token")?.ok === true);
check("no crypto amount_sane criterion on aws wall", !v1.criteria.some((c) => c.id === "amount_sane"));
check("no crypto pay_to_address criterion on aws wall", !v1.criteria.some((c) => c.id === "pay_to_address"));
check("aws wall can pass", v1.verdict === "pass" && v1.score === 100);

// 2. aws wall with 0x payTo (crypto mislabelled) -> fiat_pay_to fails
const mislabelled = JSON.parse(JSON.stringify(awsWall));
mislabelled.body_json.accepts[0].payTo = "0x" + "a".repeat(40);
const v2 = readinessVerdict({ url: "https://seller.example.com/api/paid" }, mislabelled);
check("mislabelled 0x payTo fails fiat_pay_to", v2.criteria.find((c) => c.id === "fiat_pay_to")?.ok === false);
check("mislabelled wall verdict fail", v2.verdict === "fail");

// 3. aws wall without quote token -> aws_quote_token fails
const noQt = JSON.parse(JSON.stringify(awsWall));
delete noQt.body_json.extra;
const v3 = readinessVerdict({ url: "https://seller.example.com/api/paid" }, noQt);
check("missing quote token fails aws_quote_token", v3.criteria.find((c) => c.id === "aws_quote_token")?.ok === false);

// 4. plain crypto wall unchanged: flavor crypto, crypto criteria intact
const cryptoWall = {
  reachable: true, status: 402, url: "https://seller.example.com/api/paid", final_url: null,
  body_json: {
    x402Version: 2,
    accepts: [{ scheme: "exact", network: "eip155:8453", asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", amount: "100000", payTo: "0x" + "a".repeat(40), maxTimeoutSeconds: 3600 }],
  },
  www_authenticate_count: 1,
  www_authenticate: 'X402 realm="base", method="tempo"',
  content_type: "application/json",
  payment_required: null,
  access_control_allow_origin: "*",
};
const v4 = readinessVerdict({ url: "https://seller.example.com/api/paid" }, cryptoWall);
check("crypto flavor detected", v4.flavor === "crypto");
check("crypto amount_sane ok", v4.criteria.find((c) => c.id === "amount_sane")?.ok === true);
check("crypto pay_to_address ok", v4.criteria.find((c) => c.id === "pay_to_address")?.ok === true);
check("no fiat criteria on crypto wall", !v4.criteria.some((c) => c.id === "fiat_amount"));
check("crypto wall can pass", v4.verdict === "pass");

// 5. non-402 response: flavor stays null
const notFound = { ...cryptoWall, status: 200, body_json: { ok: true } };
const v5 = readinessVerdict({ url: "https://seller.example.com/api/paid" }, notFound);
check("flavor null on non-402", v5.flavor === null);

console.log(`\naws-fiat verdict tests: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

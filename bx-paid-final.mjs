// Paid call with correct v2 payload; tries header envelope variants until 2xx.
import { privateKeyToAccount } from "viem/accounts";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const EXPECTED = "0x7875afC948336F767d5dcbB6824Bbf7D5d5B1145".toLowerCase();
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const raw = execSync("security find-generic-password -a brainiac-payer -s sipiteno-x402-payer -w", { encoding: "utf8" }).trim();
const account = privateKeyToAccount(raw.startsWith("0x") ? raw : "0x" + raw);
if (account.address.toLowerCase() !== EXPECTED) { console.error("key mismatch"); process.exit(2); }

const ch = JSON.parse(readFileSync("/tmp/bx_challenge.json", "utf8"));
const req = JSON.parse(readFileSync("/tmp/bx_req.json", "utf8"));
const rail = ch.accepts.find((a) => a.network === "eip155:8453");

function makePayload() {
  const now = Math.floor(Date.now() / 1000);
  const validAfter = String(now - 10);
  const validBefore = String(now + 50);
  const nonce = "0x" + Array.from({ length: 32 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, "0")).join("");
  return { signaturePromise: account.signTypedData({
    domain: { name: "USD Coin", version: "2", chainId: 8453, verifyingContract: USDC },
    types: {
      TransferWithAuthorization: [
        { name: "from", type: "address" },
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
        { name: "validAfter", type: "uint256" },
        { name: "validBefore", type: "uint256" },
        { name: "nonce", type: "bytes32" },
      ],
    },
    primaryType: "TransferWithAuthorization",
    message: { from: account.address, to: rail.payTo, value: BigInt(rail.amount), validAfter: Number(validAfter), validBefore: Number(validBefore), nonce },
  }), auth: { from: account.address, to: rail.payTo, value: rail.amount, validAfter, validBefore, nonce } };
}

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";
const variants = [
  { name: "F-numeric-times", build: (pp) => { pp.payload.authorization.validAfter = Number(pp.payload.authorization.validAfter); pp.payload.authorization.validBefore = Number(pp.payload.authorization.validBefore); return { x402Version: 2, resource: ch.resource, accepted: rail, payload: pp.payload }; } },
  { name: "G-with-extensions", build: (pp) => ({ x402Version: 2, resource: ch.resource, accepted: rail, extensions: ch.extensions, payload: pp.payload }) },
];

for (const v of variants) {
  const { signaturePromise, auth } = makePayload();
  const signature = await signaturePromise;
  const pp = { x402Version: 2, payload: { signature, authorization: auth } };
  const headerVal = Buffer.from(JSON.stringify(v.build(pp))).toString("base64");
  const r = await fetch("https://www.brainiac.software/api/v1/procurement-intelligence/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": UA,
      "Idempotency-Key": req.idempotency,
      "payment-signature": headerVal,
    },
    body: JSON.stringify(req.body),
    signal: AbortSignal.timeout(60000),
  });
  const text = await r.text();
  console.log("VARIANT", v.name, "status:", r.status);
  let h = null;
  r.headers.forEach((val, k) => { if (/payment/i.test(k)) h = val; });
  if (h) console.log("payment-hdr:", h.slice(0, 400));
  console.log("body:", text.slice(0, 600), "\n");
  if (r.ok) { console.log("SUCCESS VARIANT:", v.name); break; }
}

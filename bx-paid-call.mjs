// Buyer-side x402 v2 paid call to Brainiac procurement search (Base USDC rail).
// Loads payer key from macOS keychain (sipiteno-x402-payer/brainiac-payer), never prints it.
import { privateKeyToAccount } from "viem/accounts";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const EXPECTED = "0x7875afC948336F767d5dcbB6824Bbf7D5d5B1145".toLowerCase();
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

const raw = execSync("security find-generic-password -a brainiac-payer -s sipiteno-x402-payer -w", { encoding: "utf8" }).trim();
const account = privateKeyToAccount(raw.startsWith("0x") ? raw : "0x" + raw);
if (account.address.toLowerCase() !== EXPECTED) {
  console.error("keychain key does not match expected payer", account.address);
  process.exit(2);
}
console.log("payer:", account.address);

const ch = JSON.parse(readFileSync("/tmp/bx_challenge.json", "utf8"));
const rail = ch.accepts.find((a) => a.network === "eip155:8453");
if (!rail) { console.error("no Base rail"); process.exit(2); }

const now = Math.floor(Date.now() / 1000);
const validBefore = now + (rail.maxTimeoutSeconds || 60);
const validAfter = now - 60;
const nonce = "0x" + Array.from({ length: 32 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, "0")).join("");
const auth = {
  from: account.address,
  to: rail.payTo,
  value: rail.value ?? rail.amount,
  validAfter: validAfter,
  validBefore: validBefore,
  nonce: nonce,
};

const signature = await account.signTypedData({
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
  message: {
    from: auth.from,
    to: auth.to,
    value: BigInt(auth.value),
    validAfter: validAfter,
    validBefore: validBefore,
    nonce: nonce,
  },
});

const payload = {
  x402Version: 2,
  resource: ch.resource,
  accepted: rail,
  payload: { signature, authorization: auth },
};

const req = JSON.parse(readFileSync("/tmp/bx_req.json", "utf8"));
const t0 = Date.now();
const r = await fetch("https://www.brainiac.software/api/v1/procurement-intelligence/search", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15",
    "Idempotency-Key": req.idempotency,
    "PAYMENT-SIGNATURE": Buffer.from(JSON.stringify(payload)).toString("base64"),
  },
  body: JSON.stringify(req.body),
  signal: AbortSignal.timeout(55000),
});
const text = await r.text();
const respHeaders = {};
r.headers.forEach((v, k) => { respHeaders[k] = v; });
console.log("status:", r.status, "elapsed_ms:", Date.now() - t0);
console.log("PAYMENT-RESPONSE:", respHeaders["payment-response"] || respHeaders["x-payment-response"] || "none");
console.log("body head:", text.slice(0, 900));

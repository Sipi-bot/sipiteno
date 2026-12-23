// Ask the ultravioletadao facilitator /verify directly for the rejection reason.
import { privateKeyToAccount } from "viem/accounts";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const EXPECTED = "0x7875afC948336F767d5dcbB6824Bbf7D5d5B1145".toLowerCase();
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const raw = execSync("security find-generic-password -a brainiac-payer -s sipiteno-x402-payer -w", { encoding: "utf8" }).trim();
const account = privateKeyToAccount(raw.startsWith("0x") ? raw : "0x" + raw);
if (account.address.toLowerCase() !== EXPECTED) { console.error("key mismatch", account.address); process.exit(2); }

const ch = JSON.parse(readFileSync("/tmp/bx_challenge.json", "utf8"));
const rail = ch.accepts.find((a) => a.network === "eip155:8453");
const now = Math.floor(Date.now() / 1000);
const validBefore = now + 50;
const validAfter = now - 10;
const nonce = "0x" + Array.from({ length: 32 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, "0")).join("");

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
  message: { from: account.address, to: rail.payTo, value: BigInt(rail.amount), validAfter, validBefore, nonce },
});

const paymentPayload = {
  x402Version: 2,
  payload: {
    signature,
    authorization: { from: account.address, to: rail.payTo, value: rail.amount, validAfter: String(validAfter), validBefore: String(validBefore), nonce },
  },
};

const variants = [
  { name: "v2-envelope", body: { x402Version: 2, paymentPayload, resource: ch.resource, accepted: rail } },
];
for (const v of variants) {
  const r = await fetch("https://facilitator.ultravioletadao.xyz/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 (Macintosh)" },
    body: JSON.stringify(v.body),
    signal: AbortSignal.timeout(30000),
  });
  const t = await r.text();
  console.log("VARIANT", v.name, "status:", r.status);
  console.log(t.slice(0, 900), "\n");
}

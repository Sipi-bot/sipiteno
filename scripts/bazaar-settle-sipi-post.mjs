// Base x402 payer: settle sipiteno paid routes through the CDP facilitator.
// Flow per route: GET -> 402 (slim PAYMENT-REQUIRED header) -> sign an EIP-3009
// transferWithAuthorization for accepts[0] (Base USDC, payTo, amount) -> retry
// with PAYMENT-SIGNATURE = base64(paymentPayload). The server relays to CDP
// verify/settle; settlement happens only after a successful tool run (B6).
import { privateKeyToAccount } from "viem/accounts";
import { createPublicClient, http, formatUnits } from "viem";

const pk = process.env.PK;
if (!pk || !pk.startsWith("0x")) throw new Error("PK env missing");
const account = privateKeyToAccount(pk);
const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const BASE_ID = 8453;

const routes = process.argv.slice(2);
if (!routes.length) throw new Error("usage: node bazaar-settle-payer.mjs /api/x402/<slug>?params... [...]");

const types = {
  TransferWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
};

for (const route of routes) {
  const url = "https://sipi.bot" + route;
  const first = await fetch(url, { signal: AbortSignal.timeout(25000) });
  if (first.status !== 402) {
    console.log(route, "-> unexpected status", first.status);
    continue;
  }
  const pr = first.headers.get("payment-required");
  const challenge = JSON.parse(Buffer.from(pr, "base64").toString());
  const acc = challenge.accepts[0];
  const network = acc.network || "eip155:8453";
  const chainId = Number(network.split(":")[1]);
  const value = acc.amount;
  const now = Math.floor(Date.now() / 1000);
  const authorization = {
    from: account.address,
    to: acc.payTo,
    value,
    validAfter: String(now - 60),
    validBefore: String(now + 600),
    nonce: account._signTypedData ? undefined : undefined,
  };
  const nonce = crypto.randomUUID ? null : null;
  // random 32-byte nonce
  const nonceHex = "0x" + [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
  authorization.nonce = nonceHex;
  const signature = await account.signTypedData({
    domain: { name: "USD Coin", version: "2", chainId: chainId, verifyingContract: acc.asset || USDC_BASE },
    types,
    primaryType: "TransferWithAuthorization",
    message: authorization,
  });
  const paymentPayload = {
    x402Version: 2,
    resource: challenge.resource,
    accepted: acc,
    payload: { signature, authorization },
  };
  const sig = Buffer.from(JSON.stringify(paymentPayload)).toString("base64");
  const paid = await fetch(url, {
    method: "POST",
    headers: {
      "PAYMENT-SIGNATURE": sig,
      "Content-Type": "application/json",
      "User-Agent": "sipiteno-self-settle/1.0",
    },
    body: JSON.stringify({ amount: 10, merchant: "bazaar-indexing-probe", description: "spend-firewall evaluate settlement probe" }),
    signal: AbortSignal.timeout(60000),
  });
  const body = await paid.text();
  let paid_402_error = null;
  if (paid.status === 402) {
    try {
      const b = JSON.parse(body);
      paid_402_error = b.error || b.detail || null;
    } catch {}
  }
  console.log(route, "->", paid.status,
    paid.status === 200 ? "SETTLED" : "not settled",
    paid_402_error ? "| error: " + paid_402_error : "",
    paid.headers.get("payment-response") ? "| payment-response present" : "");
  if (paid.status === 200) {
    try {
      const j = JSON.parse(body);
      const tx = j.x402 && j.x402.transaction ? "tx " + j.x402.transaction : "";
      console.log("  x402:", JSON.stringify(j.x402 || {}).slice(0, 200), tx);
    } catch {}
  } else {
    console.log("  body head:", body.slice(0, 260));
  }
}

// payer balance after - poll until two consecutive reads match so a pending
// settlement tx is never missed (a racing read once made an already-settled
// route look unsettled and caused a duplicate $0.002 re-settle).
const pub = createPublicClient({ transport: http("https://mainnet.base.org") });
async function readBal() {
  return formatUnits(
    await pub.readContract({
      address: USDC_BASE,
      abi: [{ name: "balanceOf", type: "function", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] }],
      args: [account.address],
    }),
    6,
  );
}
let bal = await readBal();
for (let i = 0; i < 12; i++) {
  await new Promise((r) => setTimeout(r, 1000));
  const next = await readBal();
  if (next === bal) break;
  bal = next;
}
console.log("payer Base USDC balance:", bal, "(stable)");

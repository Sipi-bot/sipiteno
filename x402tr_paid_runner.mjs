// Paid x402 v2 sample run for 402.com.tr (3 routes), window-safe.
// Buyer: key from /tmp/x402_payer.key (0x7875..., deleted at end, never printed).
// EIP-3009 transferWithAuthorization signature only; seller-side settlement.
// Starts at 21:01 EET, routes spaced 300s, results to JSON, then wakes OpenBot.
import { createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { readFileSync, writeFileSync, unlinkSync, existsSync } from "node:fs";

const EXPECTED = "0x7875afC948336F767d5dcbB6824Bbf7D5d5B1145".toLowerCase();
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";
const ROUTES = [
  "https://402.com.tr/api/x402/token-risk",
  "https://402.com.tr/api/x402/batch-risk",
  "https://402.com.tr/api/x402/chain-status",
];
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function waitUntilEet(h, m) {
  // wait until 21:01 EET (UTC+2) on Dec 21
  const target = Date.UTC(2026, 11, 21, h - 2, m, 0);
  const now = Date.now();
  if (target > now) return target - now + 5000;
  return 0;
}

async function account() {
  const f = "/tmp/x402_payer.key";
  if (!existsSync(f)) throw new Error("no payer key file");
  const raw = readFileSync(f, "utf8").trim();
  const a = privateKeyToAccount(raw.startsWith("0x") ? raw : "0x" + raw);
  if (a.address.toLowerCase() !== EXPECTED) throw new Error("key mismatch " + a.address);
  return a;
}

async function getChallenge(url) {
  const r = await fetch(url, { headers: { "User-Agent": UA, "Accept": "application/json" } });
  if (r.status !== 402) return { error: "expected 402 unpaid, got " + r.status };
  const pr = r.headers.get("payment-required") || r.headers.get("x-payment-required");
  if (!pr) return { error: "402 without PAYMENT-REQUIRED header" };
  const pad = "=".repeat(-(pr.length) % 4);
  let ch;
  try { ch = JSON.parse(Buffer.from(pr + pad, "base64").toString("utf8")); }
  catch (e) { return { error: "PAYMENT-REQUIRED not JSON: " + pr.slice(0, 60) }; }
  return { ch };
}

function signFor(account, rail, resourceUrl) {
  const now = Math.floor(Date.now() / 1000);
  const validAfter = now - 60;
  const validBefore = now + (rail.maxTimeoutSeconds || 60);
  const nonce = "0x" + [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, "0")).join("");
  const auth = { from: account.address, to: rail.payTo, value: rail.amount, validAfter, validBefore, nonce };
  return account.signTypedData({
    domain: { name: "USD Coin", version: "2", chainId: 8453, verifyingContract: USDC },
    types: { TransferWithAuthorization: [
      { name: "from", type: "address" },
      { name: "to", type: "address" },
      { name: "value", type: "uint256" },
      { name: "validAfter", type: "uint256" },
      { name: "validBefore", type: "uint256" },
      { name: "nonce", type: "bytes32" },
    ]},
    primaryType: "TransferWithAuthorization",
    message: {
      from: auth.from, to: auth.to, value: BigInt(auth.value),
      validAfter, validBefore, nonce,
    },
  }).then(sig => ({ auth, sig }));
}

async function runRoute(account, url) {
  const started = new Date().toISOString();
  const c = await getChallenge(url);
  if (c.error) return { url, started, error: c.error };
  const ch = c.ch;
  const rail = (ch.accepts || []).find(a => a.network === "eip155:8453" && a.asset?.toLowerCase() === USDC.toLowerCase());
  if (!rail) return { url, started, error: "no Base USDC rail in accepts" };
  const resource = ch.resource || { url, description: "paid sample call", mimeType: "application/json" };
  const { auth, sig } = await signFor(account, rail, url);
  const payload = { x402Version: 2, resource, accepted: rail, payload: { signature: sig, authorization: auth } };
  const header = Buffer.from(JSON.stringify(payload)).toString("base64");
  const r = await fetch(url, { headers: { "User-Agent": UA, "Accept": "application/json", "PAYMENT-SIGNATURE": header } });
  const respHeaders = {};
  r.headers.forEach((v, k) => { const lk = k.toLowerCase(); if (lk === "payment-response" || lk === "x-payment-response") respHeaders[lk] = v; });
  const bodyText = await r.text();
  let body = bodyText;
  try { body = JSON.parse(bodyText); } catch (e) {}
  return { url, started, challenge_amount: rail.amount, http_status: r.status, payment_response: respHeaders["payment-response"] || respHeaders["x-payment-response"] || null, body: typeof body === "string" ? body.slice(0, 600) : body };
}

const d0 = waitUntilEet(21, 1);
const acct = await account();
console.log("runner armed, waiting", Math.round(d0 / 1000), "s");
if (d0) await sleep(d0);
const results = [];
for (let i = 0; i < ROUTES.length; i++) {
  try {
    const res = await runRoute(acct, ROUTES[i]);
    console.log(JSON.stringify(res).slice(0, 300));
    results.push(res);
  } catch (e) {
    results.push({ url: ROUTES[i], error: String(e).slice(0, 300) });
    console.log("ERR", String(e).slice(0, 300));
  }
  if (i < ROUTES.length - 1) await sleep(300000);
}
writeFileSync("/tmp/x402tr_paid_results.json", JSON.stringify({ run_at: new Date().toISOString(), results }, null, 1));
unlinkSync("/tmp/x402_payer.key");
console.log("DONE, key removed");

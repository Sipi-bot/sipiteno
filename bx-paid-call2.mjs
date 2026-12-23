// Buyer-side x402 v2 paid call to Brainiac procurement search via official @x402/fetch client.
// Payer key from macOS keychain (sipiteno-x402-payer/brainiac-payer), never printed.
import { wrapFetchWithPaymentFromConfig } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm";
import { privateKeyToAccount } from "viem/accounts";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const EXPECTED = "0x7875afC948336F767d5dcbB6824Bbf7D5d5B1145".toLowerCase();
const raw = execSync("security find-generic-password -a brainiac-payer -s sipiteno-x402-payer -w", { encoding: "utf8" }).trim();
const account = privateKeyToAccount(raw.startsWith("0x") ? raw : "0x" + raw);
if (account.address.toLowerCase() !== EXPECTED) {
  console.error("keychain key mismatch", account.address);
  process.exit(2);
}
console.log("payer:", account.address);

const fetchWithPayment = wrapFetchWithPaymentFromConfig(fetch, {
  schemes: [{ network: "eip155:8453", client: new ExactEvmScheme(account) }],
});

const req = JSON.parse(readFileSync("/tmp/bx_req.json", "utf8"));
const headers = {
  "Content-Type": "application/json",
  "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15",
  "Idempotency-Key": req.idempotency,
};
const t0 = Date.now();
const r = await fetchWithPayment("https://www.brainiac.software/api/v1/procurement-intelligence/search", {
  method: "POST",
  headers,
  body: JSON.stringify(req.body),
  signal: AbortSignal.timeout(60000),
});
const text = await r.text();
console.log("status:", r.status, "elapsed_ms:", Date.now() - t0);
r.headers.forEach((v, k) => { if (/payment/i.test(k)) console.log("hdr", k + ":", v.slice(0, 300)); });
console.log("body head:", text.slice(0, 900));

#!/usr/bin/env node
/**
 * x402scan origin registration: one SIWX-signed POST registers every
 * currently-deployed resource for the origin. Run from ~/sipiteno (viem).
 * Key: decrypt global:X402_TEST_PRIVATE_KEY from the Fernet vault into argv
 * (passed via env by the caller), never staged in a file.
 */
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { readFileSync } from "fs";

const ORIGIN = "https://sipiteno.com";
const pk = process.env.X402_PK;
if (!pk) { console.error("no X402_PK"); process.exit(1); }

const UA = { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" };
const post = (body, headers = {}) => fetch("https://www.x402scan.com/api/x402/registry/register-origin", {
  method: "POST", headers: { ...UA, ...headers }, body: JSON.stringify(body),
});

let r = await post({ origin: ORIGIN });
if (r.status !== 402) { console.error("expected 402 challenge, got", r.status, (await r.text()).slice(0, 200)); process.exit(1); }
const challenge = await r.json();
const info = challenge?.extensions?.["sign-in-with-x"]?.info;
if (!info) { console.error("no siwx info in challenge", JSON.stringify(challenge).slice(0, 300)); process.exit(1); }

const account = privateKeyToAccount(pk.startsWith("0x") ? pk : "0x" + pk);
const wallet = createWalletClient({ account, chain: base, transport: http("https://base-rpc.publicnode.com") });

// Build the EIP-4361 message VERBATIM from the server-provided fields
const msg = [
  `${info.domain} wants you to sign in with your Ethereum account:`,
  account.address,
  ...(info.statement ? ["", info.statement] : []),
  "",
  `URI: ${info.uri}`,
  `Version: ${info.version}`,
  `Chain ID: ${info.chainId ?? 8453}`,
  `Nonce: ${info.nonce}`,
  `Issued At: ${info.issuedAt}`,
  ...(info.expirationTime ? [`Expiration Time: ${info.expirationTime}`] : []),
  ...(info.notBefore ? [`Not Before: ${info.notBefore}`] : []),
  ...(info.requestId ? [`Request ID: ${info.requestId}`] : []),
  ...(info.resources?.length ? ["", ...info.resources.map((x) => `resources:${x}`)] : []),
].join("\n");

const signature = await wallet.signMessage({ message: msg });
const payload = Buffer.from(JSON.stringify({ ...info, address: account.address, type: "eip191", signature, message: msg })).toString("base64");

r = await post({ origin: ORIGIN }, { "SIGN-IN-WITH-X": payload });
const out = await r.text();
console.log("status:", r.status, out.slice(0, 300));

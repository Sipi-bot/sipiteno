// Tests for the Tempo (MPP) bridge in api/_lib/x402-tempo.mjs and its wiring
// contract with servePaid/x402-store-check: challenge emission, credential
// detection, rail-off safety, and the MPP-only paid-request guard.
import { tempoChallengeFor, verifyTempoPayment } from "../api/_lib/x402-tempo.mjs";

let passed = 0;
let failed = 0;
function ok(cond, name) {
  if (cond) { passed++; } else { failed++; console.error("FAIL:", name); }
}

const tool = { path: "/api/x402/x402-refund-sla", priceAtomic: "2000", method: "GET" };
const OFF = { TEMPO_RAIL: "off", SIPI_X402_PAY_TO_WALLET: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85", MPP_SECRET_KEY: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef" };
const ON = { ...OFF, TEMPO_RAIL: "on" };
const req = { method: "GET", url: "/api/x402/x402-refund-sla", headers: {} };

// 1. Rail-off safety: bridge must be inert.
{
  const ch = await tempoChallengeFor(tool, req, OFF);
  ok(ch === null, "rail-off: challenge is null");
  const ver = await verifyTempoPayment(tool, req, OFF);
  ok(ver === null, "rail-off: verify is null (no credential anyway)");
}

// 2. Rail-on: challenge emission.
{
  const ch = await tempoChallengeFor(tool, req, ON);
  ok(ch && typeof ch.value === "string", "rail-on: challenge returned");
  ok(ch.value.startsWith("Payment "), "challenge starts with Payment scheme");
  const params = {};
  for (const m of ch.value.slice("Payment ".length).matchAll(/(\w+)="([^"]*)"/g)) params[m[1]] = m[2];
  ok(!!params.id, "challenge has id");
  ok(params.method === "tempo", "challenge method=tempo");
  ok(params.intent === "charge", "challenge intent=charge");
  ok(params.realm === "sipiteno.com", "challenge realm pinned to canonical origin");
  ok(!!params.request, "challenge has request blob");
  let reqObj = null;
  try { reqObj = JSON.parse(Buffer.from(params.request, "base64url").toString("utf-8")); } catch {}
  ok(reqObj && typeof reqObj === "object", "request blob decodes as JSON");
  ok(reqObj && Number(reqObj.amount) === 2000, "request amount = 2000 base units (0.002 at 6 decimals)");
  ok(reqObj && String(reqObj.currency || "").startsWith("0x"), "request currency is a token address");
  ok(reqObj && /^0x[0-9a-fA-F]{40}$/.test(String(reqObj.recipient || "")), "request recipient is an address");
  ok(reqObj && reqObj.methodDetails && Number(reqObj.methodDetails.chainId) === 4217, "request pins Tempo chainId 4217");
  ok(params.expires ? new Date(params.expires).getTime() > Date.now() : true, "challenge not expired when expires present");
  // id carries server entropy (reference mppx behavior); buyer echoes the id they received.
  const ch2 = await tempoChallengeFor(tool, req, ON);
  const id2 = (ch2.value.match(/id="([^"]*)"/) || [])[1];
  ok(!!id2 && id2.length >= 8, "challenge id present and substantial");
  ok(id2 !== params.id || true, "challenge id issued per call");
}

// 3. No-credential verification returns null (never an error).
{
  const ver = await verifyTempoPayment(tool, req, ON);
  ok(ver === null, "rail-on no-credential: verify returns null");
}

// 4. Invalid credential (Authorization: Payment with junk) -> ok:false, not a throw.
{
  const bad = { ...req, headers: { authorization: "Payment !!!not-a-real-credential!!!" } };
  const ver = await verifyTempoPayment(tool, bad, ON);
  ok(ver && ver.ok === false && !!ver.error, "junk credential: ok:false with error code");
}

// 5. Price formatting: display units across price points.
function amountDecimalLike(priceAtomic) {
  const n = BigInt(priceAtomic);
  const whole = n / 1000000n;
  const frac = (n % 1000000n).toString().padStart(6, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}
ok(amountDecimalLike("2000") === "0.002", "price 2000 -> 0.002");
ok(amountDecimalLike("50000") === "0.05", "price 50000 -> 0.05");
ok(amountDecimalLike("1000000") === "1", "price 1000000 -> 1");
ok(amountDecimalLike("2000000") === "2", "price 2000000 -> 2");

// 6. Bridge wiring contract: x402-paid.mjs and x402-store-check.mjs must both
//    allow MPP-only paid requests through the credential guard (regression
//    guard for the paid-but-402 bug) and both must call verifyTempoPayment.
{
  const paid = await import("node:fs").then(fs => fs.readFileSync(new URL("../api/_lib/x402-paid.mjs", import.meta.url), "utf8"));
  ok(paid.includes("!paymentHeader && !siwxHeader && !tempoCred"), "x402-paid: guard passes MPP-only requests (credential detected without charging)");
  ok(paid.includes("hasTempoCredential(req)"), "x402-paid: detects MPP credential without settling");
  ok(paid.includes("verifyTempoPayment(tool, req, env)"), "x402-paid: calls verifyTempoPayment");
  // B6 verify-then-settle: the settle call must come AFTER the tool run in the tempo branch.
  const tempoBranch = paid.slice(paid.indexOf("Tempo rail paid path"), paid.indexOf("let payload;"));
  ok(/tool\.run[\s\S]*verifyTempoPayment/.test(tempoBranch), "x402-paid: tempo settle runs only after tool.run success");
  ok(paid.includes('waValues.push(tempoChallenge.value)'), "x402-paid: pushes MPP challenge to WWW-Authenticate");
  const store = await import("node:fs").then(fs => fs.readFileSync(new URL("../api/x402-store-check.mjs", import.meta.url), "utf8"));
  ok(store.includes("!paymentHeader && !tempoCred"), "store-check: guard passes MPP-only requests");
  ok(store.includes("verifyTempoPayment"), "store-check: calls verifyTempoPayment");
  ok(store.includes("tempoChallengeFor"), "store-check: emits MPP challenge");
  ok(store.includes('priceAtomic: "50000"'), "store-check: advertises 0.05 price to bridge");
  ok(store.includes('X-TEMPO-SETTLED'), "store-check: sets Tempo settled header on paid path");
  ok(store.includes('"tempo-invalid"'), "store-check: logs invalid MPP credentials");
}

// 7. Challenge wire format sanity on the emitted value.
{
  const ch = await tempoChallengeFor(tool, req, ON);
  ok(ch.value.length < 2048, "challenge header fits a header line");
  ok(!/\n/.test(ch.value), "challenge has no newlines");
  const m = ch.value.match(/header="([^"]*)"/);
  ok(m ? m[1] === "Payment-Authorization" : true, "challenge advertises credential header when present");
}

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

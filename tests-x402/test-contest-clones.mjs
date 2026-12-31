// Contest-clones test suite: usdc-deliverability-check, bill-integrity-check,
// claim-verdict. All offline (mock fetch / mock viem via real signatures
// generated locally). Run: node tests-x402/test-contest-clones.mjs

import assert from "node:assert";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const { usdcDeliverabilityTool } = await import("../api/_lib/x402tools/usdc-deliverability-check.mjs");
const { billIntegrityTool } = await import("../api/_lib/x402tools/bill-integrity-check.mjs");
const { claimVerdictTool } = await import("../api/_lib/x402tools/claim-verdict.mjs");

let passed = 0, failed = 0;
function ok(cond, label) { if (cond) { passed++; console.log("PASS " + label); } else { failed++; console.log("FAIL " + label); } }

// ---------- shared mock rpc: POST eth_call returns per-chain canned result
function rpcMock(blacklistMap) {
  return async (url, opts = {}) => {
    const body = JSON.parse(opts.body);
    const chain = Object.entries(blacklistMap).find(([rpc]) => url.startsWith(rpc));
    if (!chain) throw new Error("unexpected rpc " + url);
    const addr = body.params[0].data.slice(-40).toLowerCase();
    const val = chain[1][addr] === true ? "0x" + "0".repeat(63) + "1" : "0x" + "0".repeat(64);
    return { ok: true, json: async () => ({ jsonrpc: "2.0", id: 1, result: val }) };
  };
}

// ---------- usdc-deliverability-check
const safe = "0x1111111111111111111111111111111111111111";
const bad = "0x0330070fd38ec3bb94f58fa55d40368271e9e54a"; // OFAC snapshot entry
const rpcs = ["https://ethereum-rpc.publicnode.com", "https://base-rpc.publicnode.com", "https://arbitrum-one-rpc.publicnode.com", "https://polygon-bor-rpc.publicnode.com"];

let v = usdcDeliverabilityTool.validate({ address: safe });
ok(v.ok && v.value.kind === "evm", "deliverability: valid EVM address accepted");
ok(!usdcDeliverabilityTool.validate({ address: "nope" }).ok, "deliverability: garbage rejected");

let r = await usdcDeliverabilityTool.run({ address: safe, kind: "evm" }, { fetch: rpcMock(Object.fromEntries(rpcs.map((x) => [x, {}]))) });
ok(r.ok && r.result.verdict === "land" && r.result.ofac_match === false && r.result.chains.length === 4 && r.result.chains.every((c) => c.usdc_blacklisted === false), "deliverability: clean address on all 4 chains -> land");

r = await usdcDeliverabilityTool.run({ address: bad, kind: "evm" }, { fetch: rpcMock(Object.fromEntries(rpcs.map((x) => [x, { [bad.slice(2).toLowerCase()]: true }]))) });
ok(r.ok && r.result.verdict === "stop" && r.result.ofac_match === true, "deliverability: OFAC-listed + blacklisted everywhere -> stop");

// only 2 of 4 chains respond -> hold; one chain blacklisted + others fail -> stop
const halfMock = async (url, opts = {}) => {
  if (url.startsWith(rpcs[0]) || url.startsWith(rpcs[1])) return rpcMock({ [url]: {} })(url, opts);
  throw new Error("rpc down");
};
r = await usdcDeliverabilityTool.run({ address: safe, kind: "evm" }, { fetch: halfMock });
ok(r.ok && r.result.verdict === "hold" && r.result.chains.filter((c) => c.error).length === 2, "deliverability: 2 chains down -> hold");

r = await usdcDeliverabilityTool.run({ address: "4Nd1mBQtrMJVYVfKf2PJy9NZBCZhmEeiSXLYNBwXcWF7", kind: "solana" }, { fetch: rpcMock({}) });
ok(r.ok && r.result.verdict === "hold" && /Solana/.test(r.result.note), "deliverability: solana address -> hold with honest note");

ok(usdcDeliverabilityTool.description.length <= 500, "deliverability: description <= 500");

// ---------- bill-integrity-check
const acct = privateKeyToAccount(generatePrivateKey());
const billText = `Bill BT-2027-0001: 40 SOTO calls at $0.03 = $1.20 total, valid until 2027-01-31. Pay via x402.`;
const sig = await acct.signMessage({ message: billText });

v = billIntegrityTool.validate({ message: billText, signature: sig, expected_signer: acct.address, expected_amount_usd: "1.20" });
ok(v.ok, "bill: valid input accepted");
ok(!billIntegrityTool.validate({ message: billText, signature: "0x00", expected_signer: acct.address }).ok, "bill: short signature rejected");
ok(!billIntegrityTool.validate({ message: billText, signature: sig, expected_signer: "0x123" }).ok, "bill: bad signer rejected");

r = await billIntegrityTool.run({ message: billText, signature: sig, expected_signer: acct.address, expected_amount_usd: 1.2, bill_id: "BT-2027-0001" }, {});
ok(r.ok && r.result.verdict === "valid" && r.result.signature_valid === true && r.result.signer_matches === true && r.result.amounts_in_bill.includes(1.2) && r.result.bill_id_present === true, "bill: matching signer + amount -> valid");

// tampered amount in text
const tampered = billText.replace("$1.20", "$9.99");
r = await billIntegrityTool.run({ message: tampered, signature: sig, expected_signer: acct.address, expected_amount_usd: 1.2 }, {});
ok(r.ok && r.result.verdict === "amount_mismatch" || r.ok && r.result.verdict === "signature_invalid", "bill: edited text refused (not valid)");

// wrong signer (right signature, wrong seller)
r = await billIntegrityTool.run({ message: billText, signature: sig, expected_signer: privateKeyToAccount(generatePrivateKey()).address }, {});
ok(r.ok && r.result.verdict === "signature_invalid", "bill: wrong signer -> signature_invalid");

// expired bill
const pastBill = `Bill BT-2: 10 calls at $0.10 = $1.00, valid until 2025-01-01.`;
const sig2 = await acct.signMessage({ message: pastBill });
r = await billIntegrityTool.run({ message: pastBill, signature: sig2, expected_signer: acct.address }, {});
ok(r.ok && r.result.verdict === "expired", "bill: past validity date -> expired");

ok(billIntegrityTool.description.length <= 500, "bill: description <= 500");

// ---------- claim-verdict
const marketsRow = (price, rank, chg) => ({ id: "bitcoin", current_price: price, market_cap_rank: rank, price_change_percentage_24h: chg, market_cap: 2e12 });
const marketsMock = async () => ({ ok: true, json: async () => [marketsRow(101234.56, 1, 1.2)] });

v = claimVerdictTool.validate({ claim: "BTC is above $100k" });
ok(v.ok, "claim: valid claim accepted");
ok(!claimVerdictTool.validate({ claim: "x" }).ok, "claim: too short rejected");

r = await claimVerdictTool.run({ claim: "BTC is above $100k" }, { fetch: marketsMock });
ok(r.ok && r.result.verdict === "supported" && /101234/.test(r.result.figure) && r.result.expires_at, "claim: BTC above $100k -> supported with figure + expiry");

r = await claimVerdictTool.run({ claim: "BTC is above $120k" }, { fetch: marketsMock });
ok(r.ok && r.result.verdict === "contradicted", "claim: BTC above $120k -> contradicted");

r = await claimVerdictTool.run({ claim: "BTC is a top 3 coin" }, { fetch: marketsMock });
ok(r.ok && r.result.verdict === "supported", "claim: top 3 -> supported (rank 1)");

r = await claimVerdictTool.run({ claim: "BTC is down 2% today" }, { fetch: marketsMock });
ok(r.ok && r.result.verdict === "contradicted", "claim: down 2% but +1.2% -> contradicted");

r = await claimVerdictTool.run({ claim: "The weather is nice" }, { fetch: marketsMock });
ok(r.ok && r.result.verdict === "unknown", "claim: no coin in text -> unknown");

r = await claimVerdictTool.run({ claim: "ETH is above $5k" }, { fetch: async () => ({ ok: true, json: async () => [] }) });
ok(r.ok && r.result.verdict === "unknown", "claim: coin outside top 100 -> unknown");

r = await claimVerdictTool.run({ claim: "BTC above $1k" }, { fetch: async () => { throw new Error("down"); } });
ok(!r.ok && r.status === 502 && /no payment was taken/.test(r.note), "claim: upstream down -> 502, no payment");

ok(claimVerdictTool.description.length <= 500, "claim: description <= 500");

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

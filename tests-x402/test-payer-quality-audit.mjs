import assert from "node:assert/strict";
import { payerQualityAuditTool as t } from "../api/_lib/x402tools/x402-payer-quality-audit.mjs";

const ok = (cond, name) => { assert.ok(cond, "FAIL " + name); console.log("PASS", name); };

// house shape
ok(t.slug === "x402-payer-quality-audit", "slug");
ok(t.path === "/api/x402/x402-payer-quality-audit", "path");
ok(t.method === "GET", "method");
ok(t.priceAtomic === 3000 && t.priceLabel === "0.003", "price");
ok(t.serviceName === "Sipiteno Payer Quality Audit", "service name");
ok(typeof t.description === "string" && t.description.length <= 500, "description <=500: " + t.description.length);
ok(t.description.startsWith("x402-payer-quality-audit"), "desc opens with slug");

// validate
ok(!t.validate({}).ok, "missing address rejected");
ok(!t.validate({ address: "0x123" }).ok, "short address rejected");
ok(!t.validate({ address: "0x" + "z".repeat(40) }).ok, "non-hex rejected");
let w = t.validate({ address: "0xE30F9CF88D8AA89B7265685318A7AB085D8E4B85" });
ok(w.ok && w.value.address === "0xe30f9cf88d8aa89b7265685318a7ab085d8e4b85", "address lowercased");
ok(t.validate({ address: "0x" + "a".repeat(40), days: "99" }).value.days === 7, "days capped at 7");
ok(t.validate({ address: "0x" + "a".repeat(40), days: "0" }).value.days === 1, "days floored at 1");
ok(t.validate({ address: "0x" + "a".repeat(40) }).value.days === 3, "default days 3");

// classify
ok(t.classify({ n: 2, blockSpread: 900 }).classification === "engaged_buyer", "spread 2 -> engaged");
ok(t.classify({ n: 5, blockSpread: 2 }).classification === "likely_probe", "burst 5 -> probe");
ok(t.classify({ n: 1, blockSpread: 0 }).classification === "one_shot", "single -> one_shot");
ok(t.classify({ n: 4, blockSpread: 1 }).classification === "likely_probe", "clustered 4 -> probe");

// run with mocked RPC: engaged buyer + probe burst + one-shot
const LATEST = 180000;
const mkLog = (from, amount, block, tx) => ({
  transactionHash: "0xtx" + tx,
  topics: [null, "0x" + "0".repeat(24) + from.slice(2), "0x" + "0".repeat(24) + "e30f9cf88d8aa89b7265685318a7ab085d8e4b85"],
  data: "0x" + (BigInt(Math.round(amount * 1e6))).toString(16).padStart(64, "0"),
  blockNumber: "0x" + block.toString(16),
});
const payers = {
  buyer: ["0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", [175000, 170000], [2000, 2000]],
  probe: ["0xcccccccccccccccccccccccccccccccccccccccc", [160000, 160000, 160000, 160001], [160000, 160000, 160000, 160000]],
  oneshot: ["0xdddddddddddddddddddddddddddddddddddddddd", [165000], [165000]],
};
let txN = 0;
const rpcMock = async (url, opts) => {
  const body = JSON.parse(opts.body);
  if (body.method === "eth_blockNumber") return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x" + LATEST.toString(16) }), { status: 200 });
  const from = parseInt(body.params[0].fromBlock, 16), to = parseInt(body.params[0].toBlock, 16);
  const logs = [];
  for (const [k, [addr, blocks]] of Object.entries(payers)) {
    blocks.forEach((b, i) => { if (b >= from && b <= to) logs.push(mkLog(addr, 2000 / (i + 1) * 0 + (k === "buyer" ? 0.002 : k === "probe" ? 0.001 : 0.004), b, txN++)); });
  }
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: logs }), { status: 200 });
};
const r = await t.run({ address: "0xe30f9cf88d8aa89b7265685318a7ab085d8e4b85", days: 3 }, { fetch: rpcMock });
ok(r.ok === true, "run ok");
ok(r.result.payments === 7, "all 7 payments seen, got " + r.result.payments);
ok(r.result.real_buyers === 1, "one engaged buyer");
const byCls = Object.fromEntries(r.result.payers.map((p) => [p.classification, p]));
ok(byCls.engaged_buyer && byCls.likely_probe && byCls.one_shot, "three classes present");
ok(typeof r.result.probe_share_pct === "number", "probe share numeric");
ok(Array.isArray(r.result.recommendations) && r.result.recommendations.length >= 1, "recommendations present");
ok(r.result.verdict.length > 10, "verdict present");
ok(r.result.address === "0xe30f9cf88d8aa89b7265685318a7ab085d8e4b85", "address echoed");

// run: no payments -> zero state, honest verdict
const emptyRpc = async (url, opts) => {
  const body = JSON.parse(opts.body);
  if (body.method === "eth_blockNumber") return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x" + LATEST.toString(16) }), { status: 200 });
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: [] }), { status: 200 });
};
const r2 = await t.run({ address: "0x" + "e".repeat(40), days: 1 }, { fetch: emptyRpc });
ok(r2.result.payments === 0 && r2.result.real_buyers === 0 && r2.result.payers.length === 0, "empty scan honest");

// rpc error resilience (all windows fail)
const errRpc = async () => { throw new Error("down"); };
const r3 = await t.run({ address: "0x" + "a".repeat(40), days: 1 }, { fetch: errRpc });
ok(r3.ok === true && r3.result.payments === 0, "rpc down -> honest empty, no throw");

// exampleQuery present
ok(t.exampleQuery.address.startsWith("0x"), "exampleQuery");

console.log("ALL-18-PASS");

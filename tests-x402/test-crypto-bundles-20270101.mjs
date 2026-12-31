// Crypto bundles draft tests. Run: node tests-x402/test-crypto-bundles-20270101.mjs
// Offline: decision logic, validation, 402 challenge + payTo.
import handler, { TOOLS } from "../api/x402/[tool].mjs";
import { decidePreSwap, decidePreSign, decideWallet, bundlePreswapSafetyTool, bundlePresignCheckTool, bundleWalletExposureTool } from "../api/_lib/x402tools/crypto-bundles.mjs";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;
let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };

function mkRes() {
  return { code: 0, h: {}, body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    send(b) { this.body = b; return this; },
    end() { return this; },
    setHeader(k, v) { this.h[k.toLowerCase()] = v; },
    getHeader(k) { return this.h[k.toLowerCase()]; } };
}
async function call(slug, { method = "GET", query = {}, body } = {}) {
  const res = mkRes();
  const req = { method, query: { tool: slug, ...query }, headers: { host: "sipiteno.com" }, body, url: "/api/x402/" + slug };
  await handler(req, res);
  return res;
}

for (const s of ["bundle-preswap-safety", "bundle-presign-check", "bundle-wallet-exposure"]) ok(Boolean(TOOLS[s]), "TOOLS has " + s);
ok(TOOLS["bundle-preswap-safety"].priceAtomic === 20000, "preswap price 0.02 (proposed)");
ok(TOOLS["bundle-presign-check"].priceAtomic === 15000, "presign price 0.015 (proposed)");
ok(TOOLS["bundle-wallet-exposure"].priceAtomic === 10000, "wallet exposure price 0.01 (proposed)");

ok(!bundlePreswapSafetyTool.validate({ address: "0x123" }).ok, "preswap rejects bad address");
ok(!bundlePreswapSafetyTool.validate({ address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", usd_amount: "-1" }).ok, "preswap rejects negative usd_amount");
ok(!bundlePreswapSafetyTool.validate({ address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", side: "hold" }).ok, "preswap rejects bad side");
ok(bundlePreswapSafetyTool.validate({ address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" }).value.side === "buy", "preswap default side buy");
ok(!bundleWalletExposureTool.validate({ wallet: "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2", spenders: Array(6).fill("0x2626664c2603336E57B271c5C0b26F421741e481").join(",") }).ok, "wallet exposure caps spenders at 5");
ok(!bundlePresignCheckTool.validate({ to: "nope" }).ok, "presign rejects bad to");

const clean = { verdict: "ok", flags: { avoid: [], review: [], info: [] }, liquidity: { quote_side_usd: 1000000 } };
let d = decidePreSwap({ token: clean, quote: { status: "ok" }, gas: { est_swap_cost_usd: 0.002 }, usd_amount: 100, side: "buy" });
ok(d.verdict === "ok" && d.max_size_usd === 10000, "preswap clean -> ok, max size 1% of depth");
d = decidePreSwap({ token: { ...clean, verdict: "avoid", flags: { avoid: ["honeypot_like"], review: [] } }, quote: { status: "ok" }, gas: null, side: "buy" });
ok(d.verdict === "avoid", "preswap token avoid -> avoid");
d = decidePreSwap({ token: { ...clean, liquidity: { quote_side_usd: null } }, quote: { status: "ok" }, gas: null, side: "buy" });
ok(d.verdict === "review" && d.reasons.review.includes("liquidity:no_known_pool_depth"), "preswap unknown depth -> review");
d = decidePreSwap({ token: clean, quote: { status: "unavailable" }, gas: null, side: "sell" });
ok(d.verdict === "review" && d.reasons.review.some((r) => r.startsWith("sell_quote:")), "preswap sell without route -> review");
d = decidePreSwap({ token: clean, quote: { status: "unavailable" }, gas: null, side: "buy" });
ok(d.verdict === "ok", "preswap buy without sell route stays ok");
d = decidePreSwap({ token: clean, quote: { status: "ok" }, gas: { est_swap_cost_usd: 6 }, usd_amount: 100, side: "buy" });
ok(d.reasons.review.includes("gas:swap_cost_over_5_pct_of_trade"), "preswap flags gas over 5% of trade");
d = decidePreSwap({ token: clean, quote: { status: "ok" }, gas: null, usd_amount: 50000, side: "buy" });
ok(d.reasons.review.includes("liquidity:trade_over_2_pct_of_depth"), "preswap flags size over 2% of depth");

d = decidePreSign({ guard: { verdict: "block", flags: [{ id: "approval_to_eoa", severity: "critical", detail: "x" }] }, gas: null });
ok(d.verdict === "block", "presign critical flag -> block");
d = decidePreSign({ guard: { verdict: "warn", flags: [{ id: "simulation_reverts", severity: "medium" }] }, gas: null });
ok(d.verdict === "review", "presign medium flag -> review");
d = decidePreSign({ guard: { verdict: "allow", flags: [] }, gas: { est_swap_cost_usd: 0.001 } });
ok(d.verdict === "allow", "presign clean -> allow");

d = decideWallet({ balances: [], allowances: [{ status: "ok", spender: "0xabc", allowance: 5, unlimited: true }], sanctioned: [] });
ok(d.verdict === "review", "wallet unlimited allowance -> review");
d = decideWallet({ balances: [], allowances: [], sanctioned: [{ role: "wallet", address: "0x1" }] });
ok(d.verdict === "block", "wallet sanctioned -> block");
d = decideWallet({ balances: [], allowances: [{ status: "ok", spender: "0xabc", allowance: 0, unlimited: false }], sanctioned: [] });
ok(d.verdict === "ok", "wallet clean -> ok");

for (const [slug, q, method] of [
  ["bundle-preswap-safety", { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" }, "GET"],
  ["bundle-wallet-exposure", { wallet: "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2" }, "GET"],
  ["bundle-presign-check", {}, "POST"],
]) {
  const r = await call(slug, { method, query: q, body: method === "POST" ? { to: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", data: "0x095ea7b3" } : undefined });
  const accepts = (r.body && r.body.accepts) || [];
  ok(r.code === 402, slug + " unpaid -> 402 (got " + r.code + ")");
  ok(accepts.length > 0 && accepts.every((a) => String(a.payTo).toLowerCase() === PAYTO.toLowerCase()), slug + " payTo is " + PAYTO);
}

{
  const r = await call("bundle-preswap-safety", { query: { address: "0x123" } });
  ok(r.code === 400 || r.code === 402, "preswap bad address -> 400 or 402 challenge (got " + r.code + ")");
}

console.log("\n" + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);

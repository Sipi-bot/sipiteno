// tests-x402/test-x402-card-vs-protocol-fit.mjs
import { cardVsProtocolFitTool as t } from "../api/_lib/x402tools/x402-card-vs-protocol-fit.mjs";
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL:", n); } };

ok("slug", t.slug === "x402-card-vs-protocol-fit");
ok("path", t.path === "/api/x402/x402-card-vs-protocol-fit");
ok("priceAtomic", t.priceAtomic === 2000);
ok("desc<=500", t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("example covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);

const r = t.run(t.validate(t.exampleQuery).value);
ok("agent_sales 5000", r.agent_sales_usd_month === 5000);
ok("card cost 1045", r.card_agent_cost_usd_month === 1045);
ok("x402 cost 25", r.x402_agent_cost_usd_month === 25);
ok("savings 1020", r.savings_usd_month === 1020);
ok("verdict protocol_first", r.verdict === "protocol_first");
ok("headline", r.headline.includes("$1045/mo") && r.headline.includes("protocol_first"));
ok("deterministic", JSON.stringify(r) === JSON.stringify(t.run(t.validate(t.exampleQuery).value)));
ok("outputExample matches run", JSON.stringify(r) === JSON.stringify(t.outputExample));

// low agent share -> keep_cards even if protocol cheaper
const low = t.run(t.validate({ ...t.exampleQuery, agent_share_pct: 2 }).value);
ok("low share keep_cards", low.verdict === "keep_cards");
ok("low savings positive", low.savings_usd_month > 0);

// mid share -> hybrid_split
const mid = t.run(t.validate({ ...t.exampleQuery, agent_share_pct: 7 }).value);
ok("mid hybrid_split", mid.verdict === "hybrid_split");

// chargeback-free cards equal protocol? zero cb rate + low card fee -> protocol still cheaper at 0.5 vs 1.0
const close = t.run(t.validate({ ...t.exampleQuery, card_fee_pct: 0.3, chargeback_rate_pct: 0, x402_fee_pct: 0.1 }).value);
ok("close verdict protocol_first", close.verdict === "protocol_first");

// card cheaper than protocol (huge x402 fee) at high share -> hybrid_split
const expensive = t.run(t.validate({ ...t.exampleQuery, x402_fee_pct: 50 }).value);
ok("expensive hybrid_split", expensive.verdict === "hybrid_split"); // 15% share >= 10 but x402 2500 > card 1045 -> not protocol_first, share>=5 -> hybrid

// validate errors
ok("missing", t.validate({}).ok === false);
ok("share >100", t.validate({ ...t.exampleQuery, agent_share_pct: 101 }).ok === false);
ok("negative fee", t.validate({ ...t.exampleQuery, card_fee_pct: -1 }).ok === false);

console.log(`PASS: ${pass} FAIL: ${fail}`);
process.exit(fail ? 1 : 0);

// tests-x402/test-x402-clearing-readiness.mjs
import { clearingReadinessTool } from "../api/_lib/x402tools/x402-clearing-readiness.mjs";
const t = clearingReadinessTool;
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL:", n); } };

ok("slug", t.slug === "x402-clearing-readiness");
ok("path", t.path === "/api/x402/x402-clearing-readiness");
ok("method", t.method === "GET");
ok("priceAtomic", t.priceAtomic === 2000);
ok("desc", t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("example covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);

const r = t.run(t.validate(t.exampleQuery).value);
ok("revenue 24", r.revenue_month_usd === 24);
ok("refund 0.72", r.refund_month_usd === 0.72);
ok("float 0.1", r.float_cost_month_usd === 0.1);
ok("score 84", r.score === 84);
ok("verdict clearing_ready", r.verdict === "clearing_ready");
ok("checks 5", Array.isArray(r.checks) && r.checks.length === 5);
ok("headline", typeof r.headline === "string" && r.headline.includes("$24/mo"));
ok("money_note", typeof r.money_note === "string" && r.money_note.length > 40);
ok("action", typeof r.action === "string" && r.action.length > 40);
ok("formula_note", typeof r.formula_note === "string" && r.formula_note.includes("float_cost_month_usd"));

// determinism
const r2 = t.run(t.validate(t.exampleQuery).value);
ok("deterministic", JSON.stringify(r) === JSON.stringify(r2));

// no delivery proof -> keep_direct regardless of score
const none = t.run(t.validate({ ...t.exampleQuery, delivery_proof: "none" }).value);
ok("none verdict keep_direct", none.verdict === "keep_direct");
ok("none delivery score 0", none.checks[0].got === 0);
ok("none score 54", none.score === 54);

// partial band: proof exists, score in [50,75)
const partial = t.run(t.validate({ ...t.exampleQuery, delivery_proof: "webhook", payout_delay_hours: 168, refund_share_pct: 20 }).value);
ok("partial verdict", partial.verdict === "clearing_partial");
ok("partial score 55", partial.score === 55); // 30 + 5 + 0 + 5 + 15

// high delay score band
const slow = t.run(t.validate({ ...t.exampleQuery, payout_delay_hours: 168 }).value);
ok("slow delay 5 pts", slow.checks[1].got === 5);

// refund bands
ok("refund 20% zero", partial.checks[2].got === 0);
const refund5 = t.run(t.validate({ ...t.exampleQuery, refund_share_pct: 5 }).value);
ok("refund 5% 14 pts", refund5.checks[2].got === 14);
const refund2 = t.run(t.validate({ ...t.exampleQuery, refund_share_pct: 2 }).value);
ok("refund 2% 20 pts", refund2.checks[2].got === 20);

// volume bands
const tiny = t.run(t.validate({ ...t.exampleQuery, calls_per_day: 10 }).value);
ok("tiny volume 5 pts", tiny.checks[3].got === 5);
const mid = t.run(t.validate({ ...t.exampleQuery, calls_per_day: 2000 }).value);
ok("mid volume 10 pts", mid.checks[3].got === 10);
const big = t.run(t.validate({ ...t.exampleQuery, calls_per_day: 20000 }).value);
ok("big volume 15 pts", big.checks[3].got === 15);

// validate errors
ok("missing param", t.validate({ calls_per_day: 400 }).ok === false);
ok("non-int calls", t.validate({ ...t.exampleQuery, calls_per_day: 1.5 }).ok === false && t.validate({ ...t.exampleQuery, calls_per_day: 1.5 }).error === "bad_calls_per_day");
ok("bad proof", t.validate({ ...t.exampleQuery, delivery_proof: "trust_me" }).ok === false && t.validate({ ...t.exampleQuery, delivery_proof: "trust_me" }).error === "bad_delivery_proof");
ok("negative refund", t.validate({ ...t.exampleQuery, refund_share_pct: -1 }).ok === false);
ok("zero delay ok", t.validate({ ...t.exampleQuery, payout_delay_hours: 0 }).ok === true);

console.log(`PASS: ${pass} FAIL: ${fail}`);
process.exit(fail ? 1 : 0);

import { authSplitFitTool as t } from "../api/_lib/x402tools/x402-auth-split-fit.mjs";

let pass = 0, fail = 0;
const eq = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) { pass++; } else { fail++; console.log(`FAIL ${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); } };
const ok = (name, c) => { if (c) pass++; else { fail++; console.log(`FAIL ${name}`); } };
const run = async (q) => (await t.run(q)).result;

// A split_wins: price 0.5 x 20000 = $10000 volume; 5% refund = 1000 calls; 3% fee -> loss $15; split 20000 x 0.0005 = $10
const A = { price_per_call: 0.5, calls_per_month: 20000, refund_rate_pct: 5, unrecoverable_fee_pct: 3, split_fee_per_call: 0.0005 };
eq("A verdict", (await run(A)).verdict, "split_wins");
eq("A volume", (await run(A)).monthly_volume_usd, 10000);
eq("A refunded calls", (await run(A)).refunded_calls_per_month, 1000);
eq("A direct loss", (await run(A)).direct_refund_loss_usd, 15);
eq("A split overhead", (await run(A)).split_overhead_usd, 10);
eq("A breakeven rate", (await run(A)).breakeven_refund_rate_pct, 3.3333);

// B direct_wins: volume $2, refund 10% fee 3% -> loss $0.006; split 1000 x 0.001 = $1
const B = { price_per_call: 0.002, calls_per_month: 1000, refund_rate_pct: 10, unrecoverable_fee_pct: 3, split_fee_per_call: 0.001 };
eq("B verdict", (await run(B)).verdict, "direct_wins");
eq("B delta", (await run(B)).delta_usd, -0.99);

// C wash: volume $1000, refund 5% fee 3% -> loss $1.5; split 20000 x 0.000075 = $1.5
const C = { price_per_call: 0.05, calls_per_month: 20000, refund_rate_pct: 5, unrecoverable_fee_pct: 3, split_fee_per_call: 0.000075 };
eq("C verdict", (await run(C)).verdict, "wash");
eq("C loss", (await run(C)).direct_refund_loss_usd, 1.5);
eq("C overhead", (await run(C)).split_overhead_usd, 1.5);

// zero fee -> direct_wins, breakeven null
const D = { price_per_call: 0.05, calls_per_month: 1000, refund_rate_pct: 50, unrecoverable_fee_pct: 0, split_fee_per_call: 0.001 };
eq("D verdict", (await run(D)).verdict, "direct_wins");
eq("D breakeven null", (await run(D)).breakeven_refund_rate_pct, null);

// zero refund -> direct_wins with 0 loss
const E = { price_per_call: 0.05, calls_per_month: 1000, refund_rate_pct: 0, unrecoverable_fee_pct: 3, split_fee_per_call: 0.001 };
eq("E zero refund", (await run(E)).direct_refund_loss_usd, 0);
eq("E verdict", (await run(E)).verdict, "direct_wins");

// validate rejections
ok("missing param", !t.validate({ price_per_call: 1, calls_per_month: 5, refund_rate_pct: 1, unrecoverable_fee_pct: 1 }).ok);
ok("float calls rejected", !t.validate({ price_per_call: 1, calls_per_month: 5.5, refund_rate_pct: 1, unrecoverable_fee_pct: 1, split_fee_per_call: 0 }).ok);
ok("refund > 100 rejected", !t.validate({ price_per_call: 1, calls_per_month: 5, refund_rate_pct: 101, unrecoverable_fee_pct: 1, split_fee_per_call: 0 }).ok);
ok("negative fee rejected", !t.validate({ price_per_call: 1, calls_per_month: 5, refund_rate_pct: 1, unrecoverable_fee_pct: -1, split_fee_per_call: 0 }).ok);
ok("zero price rejected", !t.validate({ price_per_call: 0, calls_per_month: 5, refund_rate_pct: 1, unrecoverable_fee_pct: 1, split_fee_per_call: 0 }).ok);

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);

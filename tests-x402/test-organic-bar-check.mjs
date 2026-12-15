import assert from "node:assert/strict";
import { organicBarCheckTool as t } from "../api/_lib/x402tools/x402-organic-bar-check.mjs";

const ok = (c, n) => { assert.ok(c, "FAIL " + n); console.log("PASS", n); };

ok(t.slug === "x402-organic-bar-check", "slug");
ok(t.priceAtomic === 2000 && t.priceLabel === "0.002", "price");
ok(typeof t.description === "string" && t.description.length <= 500, "desc <=500: " + t.description.length);
ok(t.description.startsWith("x402-organic-bar-check"), "desc opens with slug");

ok(!t.validate({ revenue_usd: "10" }).ok, "missing buyers rejected");
ok(!t.validate({ buyers: "2" }).ok, "missing revenue rejected");
ok(!t.validate({ revenue_usd: "-1", buyers: "3" }).ok, "negative revenue rejected");
ok(!t.validate({ revenue_usd: "10", buyers: "2.5" }).ok, "fractional buyers rejected");
ok(!t.validate({ revenue_usd: "10", buyers: "2", avg_payment_usd: "abc" }).ok, "bad avg rejected");
ok(t.validate({ revenue_usd: "10", buyers: "2", calls: "5000" }).value.avg === 0.002, "avg computed from calls");

// passes all three -> organic
let r = await t.run({ revenue: 150, buyers: 5, avg: 0.002 });
ok(r.result.organic_pass === true && r.result.gaps.length === 0, "passing wallet");
ok(/organic wallet/.test(r.result.cheapest_lever), "pass lever message");

// example case: revenue 42.5, 2 buyers, avg 0.002 -> fails revenue+buyers
let r2 = await t.run({ revenue: 42.5, buyers: 2, avg: 0.002 });
ok(r2.result.organic_pass === false, "dust wallet flagged");
ok(r2.result.gaps.length === 2, "2 gaps");
ok(/\$57\.50 under/.test(r2.result.gaps[0]), "revenue gap exact");
ok(/1 more distinct buyer\./.test(r2.result.gaps[1]), "buyer gap singular");
ok(/1 more distinct buyer/.test(r2.result.cheapest_lever) && /28750 more/.test(r2.result.cheapest_lever), "buyer lever with call math, got " + r2.result.cheapest_lever);

// avg below floor: revenue ok, buyers ok, avg 0.0001 -> lever = price floor
let r3 = await t.run({ revenue: 200, buyers: 5, avg: 0.0001 });
ok(r3.result.gaps.length === 1 && /Average payment/.test(r3.result.gaps[0]), "avg gap");
ok(/price floor/.test(r3.result.cheapest_lever), "floor lever");

// only revenue missing, big buyers -> revenue lever with call count
let r4 = await t.run({ revenue: 90, buyers: 10, avg: 0.001 });
ok(r4.result.gaps.length === 1 && /~5000 more/.test(r4.result.cheapest_lever), "revenue lever ~5000 calls at $0.002 floor, got " + r4.result.cheapest_lever);

// computed avg from calls: revenue 100, buyers 3, calls 40000 -> avg 0.0025 pass
let r5 = await t.run(t.validate({ revenue_usd: "100", buyers: "3", calls: "40000" }).value);
ok(r5.result.organic_pass === true && r5.result.avg_payment_usd === 0.0025, "computed avg path");

// zero everything -> 0 gaps 3, honest
let r6 = await t.run(t.validate({ revenue_usd: "0", buyers: "0", avg_payment_usd: "0" }).value);
ok(r6.result.gaps.length === 3 && r6.result.organic_pass === false, "zero wallet honest");
ok(/Get 3 more distinct buyers/.test(r6.result.cheapest_lever), "buyers-first lever on zero wallet, got " + r6.result.cheapest_lever);

ok(t.exampleQuery.revenue_usd === "42.50", "exampleQuery");
ok(t.outputExample.criteria.length === 3, "outputExample shape");

console.log("ALL-14-PASS");

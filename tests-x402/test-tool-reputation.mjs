// tests-x402/test-tool-reputation.mjs — offline checks for x402-tool-reputation
import { repScore, repVerdict, buildReputation, toolReputationTool } from "../api/_lib/x402tools/x402-tool-reputation.mjs";

const base = {
  calls_made: 320,
  calls_verified: 310,
  disputes_opened: 2,
  disputes_lost: 0,
  refunds_voluntary: 1,
  price_usd: 0.002,
  category_median_usd: 0.002,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", toolReputationTool.slug === "x402-tool-reputation");
ok("priceAtomic", toolReputationTool.priceAtomic === 2000);
ok("priceLabel", toolReputationTool.priceLabel === "0.002");
ok("description length", toolReputationTool.description.length <= 450);
ok("description has slug", toolReputationTool.description.includes("x402-tool-reputation"));
ok("required complete", toolReputationTool.required.length === 6 && !toolReputationTool.required.includes("category_median_usd"));
ok("exampleQuery all strings", Object.values(toolReputationTool.exampleQuery).every((x) => typeof x === "string"));

// validate: required errors
for (const k of ["calls_made", "calls_verified", "disputes_opened", "disputes_lost", "refunds_voluntary", "price_usd"]) {
  ok(`missing ${k}`, toolReputationTool.validate({ ...base, [k]: undefined }).error === `${k}_required`);
}
// validate: format errors
ok("non-integer", toolReputationTool.validate({ ...base, refunds_voluntary: 1.5 }).error === "refunds_voluntary_invalid (non-negative integer)");
ok("negative", toolReputationTool.validate({ ...base, calls_made: -3 }).error === "calls_made_invalid (non-negative integer)");
ok("zero made", toolReputationTool.validate({ ...base, calls_made: 0 }).error === "calls_made_invalid (must be at least 1)");
ok("price not a number", toolReputationTool.validate({ ...base, price_usd: "abc" }).error === "price_usd_invalid (must be a number greater than 0)");
ok("price zero", toolReputationTool.validate({ ...base, price_usd: 0 }).error === "price_usd_invalid (must be a number greater than 0)");
ok("bad median", toolReputationTool.validate({ ...base, category_median_usd: "-1" }).error === "category_median_usd_invalid (must be a number greater than 0)");
// validate: cross-field consistency
ok("verified > made", toolReputationTool.validate({ ...base, calls_verified: 321 }).error === "calls_verified_invalid (cannot exceed calls_made)");
ok("opened > made", toolReputationTool.validate({ ...base, disputes_opened: 400 }).error === "disputes_opened_invalid (cannot exceed calls_made)");
ok("lost > opened", toolReputationTool.validate({ ...base, disputes_lost: 3 }).error === "disputes_lost_invalid (cannot exceed disputes_opened)");
ok("valid passes", toolReputationTool.validate(base).ok === true);
ok("optional median omitted ok", toolReputationTool.validate({ ...base, category_median_usd: undefined }).ok === true && toolReputationTool.validate({ ...base, category_median_usd: undefined }).value.category_median_usd === undefined);
ok("strings coerced", toolReputationTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.calls_made === 320);

// scoring: clean fixture (the exampleQuery values)
const clean = repScore(base);
ok("clean score is 100", clean.score === 100);
ok("clean flags all 5", clean.passed === 5 && clean.total === 5);
ok("verdict reputable", repVerdict(clean.score, base) === "reputable");

// hand-computed arithmetic fixture: 100 -25(verified 0.4<0.5) -20(rate 0.10>0.05) -45(4 lost, capped from -48) -10(6 refunds at 6%, capped from -12) -8(price 0.01>0.002 median) = -8 -> 0
const brutal = { calls_made: 100, calls_verified: 40, disputes_opened: 10, disputes_lost: 4, refunds_voluntary: 6, price_usd: 0.01 };
ok("brutal arithmetic score 0", repScore(brutal).score === 0);
ok("brutal has no flags", repScore(brutal).passed === 0);
ok("brutal verdict avoid", repVerdict(repScore(brutal).score, brutal) === "avoid");

// hand-computed arithmetic fixture: 100 -10(verified 0.8) -12(1 lost) -6(3 refunds at 3%) -8(price 0.003>default 0.002) = 64
const mid = { calls_made: 100, calls_verified: 80, disputes_opened: 3, disputes_lost: 1, refunds_voluntary: 3, price_usd: 0.003 };
ok("mid arithmetic score 64", repScore(mid).score === 64);
ok("mid verdict unproven", repVerdict(repScore(mid).score, mid) === "unproven");

// branch edges
ok("verified 0.89 not verified_90", !repScore({ ...base, calls_verified: 284, disputes_opened: 0, refunds_voluntary: 0 }).flags.includes("verified_90"));
ok("verified 0.9 is verified_90", repScore({ ...base, calls_verified: 288, disputes_opened: 0, refunds_voluntary: 0 }).flags.includes("verified_90"));
ok("lost cap at 45", repScore({ ...base, disputes_opened: 10, disputes_lost: 10 }).score === repScore({ ...base, disputes_opened: 10, disputes_lost: 20 }).score);
ok("default median 0.002 gives price_fair", repScore({ calls_made: 100, calls_verified: 100, disputes_opened: 0, disputes_lost: 0, refunds_voluntary: 0, price_usd: 0.002 }).flags.includes("price_fair"));
ok("refund cap at 10", repScore({ ...base, disputes_opened: 0, refunds_voluntary: 100 }).score === 90);

// build output
const r = buildReputation(base);
ok("build verdict", r.verdict === "reputable");
ok("score present", typeof r.score === "number" && r.score >= 0 && r.score <= 100);
ok("flags array", Array.isArray(r.flags) && r.flags.length === 5);
ok("record lines", Array.isArray(r.record_lines) && r.record_lines.length === 6);
ok("headline format", r.headline.startsWith("reputable ("));
ok("action present", typeof r.action === "string" && r.action.length > 20);
ok("flags content", JSON.stringify(r.flags) === JSON.stringify(["verified_90", "no_lost_disputes", "dispute_rate_low", "refund_rate_low", "price_fair"]));

// outputExample satisfies outputSchema types
ok("outputExample verdict string", typeof toolReputationTool.outputExample.verdict === "string");
ok("outputExample score number", typeof toolReputationTool.outputExample.score === "number");
ok("outputExample flags array", Array.isArray(toolReputationTool.outputExample.flags));

// exampleQuery is the richest passing verdict end-to-end
const v = toolReputationTool.validate(toolReputationTool.exampleQuery);
ok("exampleQuery validates", v.ok === true);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);

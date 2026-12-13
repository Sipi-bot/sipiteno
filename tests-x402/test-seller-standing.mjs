// tests-x402/test-seller-standing.mjs — offline checks for x402-seller-standing
import { standingScore, standingVerdict, buildStanding, sellerStandingTool } from "../api/_lib/x402tools/x402-seller-standing.mjs";

const base = {
  delivered_jobs: 240,
  disputed_jobs: 3,
  disputes_lost: 0,
  voluntary_refunds: 1,
  evidence_complete_jobs: 230,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", sellerStandingTool.slug === "x402-seller-standing");
ok("priceAtomic", sellerStandingTool.priceAtomic === 5000);
ok("description length", sellerStandingTool.description.length <= 500);
ok("description has slug", sellerStandingTool.description.includes("x402-seller-standing"));
ok("required complete", sellerStandingTool.required.length === 5);
ok("exampleQuery all strings", Object.values(sellerStandingTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
for (const k of ["delivered_jobs", "disputed_jobs", "disputes_lost", "voluntary_refunds", "evidence_complete_jobs"]) {
  ok(`missing ${k}`, sellerStandingTool.validate({ ...base, [k]: undefined }).error === `${k}_required`);
}
ok("non-integer", sellerStandingTool.validate({ ...base, voluntary_refunds: 1.5 }).error === "voluntary_refunds_invalid (non-negative integer)");
ok("negative", sellerStandingTool.validate({ ...base, delivered_jobs: -3 }).error === "delivered_jobs_invalid (non-negative integer)");
ok("zero delivered", sellerStandingTool.validate({ ...base, delivered_jobs: 0 }).error === "delivered_jobs_invalid (must be at least 1)");
ok("disputed > delivered", sellerStandingTool.validate({ ...base, disputed_jobs: 300 }).error === "disputed_jobs_invalid (cannot exceed delivered_jobs)");
ok("lost > disputed", sellerStandingTool.validate({ ...base, disputes_lost: 5 }).error === "disputes_lost_invalid (cannot exceed disputed_jobs)");
ok("evidence > delivered", sellerStandingTool.validate({ ...base, evidence_complete_jobs: 300 }).error === "evidence_complete_jobs_invalid (cannot exceed delivered_jobs)");
ok("valid passes", sellerStandingTool.validate(base).ok === true);
ok("strings coerced", sellerStandingTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.delivered_jobs === 240);

// scoring branches
const good = standingScore(base);
ok("clean score is 100", good.score === 100);
ok("clean flags all 5", good.passed === 5 && good.total === 5);
ok("verdict trusted", standingVerdict(good.score, base) === "trusted");

const lostHeavy = { ...base, disputes_lost: 5, disputed_jobs: 8 };
ok("lost disputes penalized", standingScore(lostHeavy).score < 85);
ok("verdict watch not trusted", standingVerdict(standingScore(lostHeavy).score, lostHeavy) !== "trusted");

const manyLost = { ...base, disputes_lost: 30, disputed_jobs: 30 };
ok("verdict risky on heavy losses", standingVerdict(standingScore(manyLost).score, manyLost) === "risky");

const thin = { ...base, delivered_jobs: 20, disputed_jobs: 0, disputes_lost: 0, voluntary_refunds: 0, evidence_complete_jobs: 5 };
ok("thin evidence penalized", standingScore(thin).score < 100);
ok("verdict watch on thin record", standingVerdict(standingScore(thin).score, thin) === "watch");

const highRate = { ...base, disputed_jobs: 40 };
ok("high dispute rate penalized", standingScore(highRate).score < 100);

// build output
const r = buildStanding(base);
ok("build verdict", r.verdict === "trusted");
ok("score present", typeof r.score === "number" && r.score >= 0 && r.score <= 100);
ok("flags array", Array.isArray(r.flags) && r.flags.length === 5);
ok("record lines", Array.isArray(r.record_lines) && r.record_lines.length === 6);
ok("headline format", r.headline.startsWith("trusted ("));
ok("action present", typeof r.action === "string" && r.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);

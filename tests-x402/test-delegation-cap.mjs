// tests-x402/test-delegation-cap.mjs — offline checks for x402-delegation-cap
import { delegationCap, capCopy, buildDelegationCap, delegationCapTool } from "../api/_lib/x402tools/x402-delegation-cap.mjs";

const base = {
  parent_budget_usd: 200,
  subagents_count: 100,
  subagents_paid_access: 30,
  max_per_subagent_usd: 2,
  human_checkpoint_every_n: 10,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", delegationCapTool.slug === "x402-delegation-cap");
ok("priceAtomic", delegationCapTool.priceAtomic === 2000);
ok("priceLabel", delegationCapTool.priceLabel === "0.002");
ok("description length", delegationCapTool.description.length <= 450);
ok("description has slug", delegationCapTool.description.includes("x402-delegation-cap"));
ok("required complete", delegationCapTool.required.length === 3);
ok("exampleQuery all strings", Object.values(delegationCapTool.exampleQuery).every((x) => typeof x === "string"));
ok("outputExample matches schema required", delegationCapTool.outputSchema.required.every((k) => delegationCapTool.outputExample[k] !== undefined));

// validate errors
for (const k of ["parent_budget_usd", "subagents_count", "subagents_paid_access"]) {
  ok(`missing ${k}`, delegationCapTool.validate({ ...base, [k]: undefined }).error === `${k.toUpperCase()}_REQUIRED`);
}
ok("zero budget", delegationCapTool.validate({ ...base, parent_budget_usd: 0 }).error === "PARENT_BUDGET_USD_INVALID (must be a number > 0)");
ok("negative budget", delegationCapTool.validate({ ...base, parent_budget_usd: -5 }).error === "PARENT_BUDGET_USD_INVALID (must be a number > 0)");
ok("zero count", delegationCapTool.validate({ ...base, subagents_count: 0 }).error === "SUBAGENTS_COUNT_INVALID (integer >= 1)");
ok("non-integer count", delegationCapTool.validate({ ...base, subagents_count: 2.5 }).error === "SUBAGENTS_COUNT_INVALID (integer >= 1)");
ok("negative paid access", delegationCapTool.validate({ ...base, subagents_paid_access: -1 }).error === "SUBAGENTS_PAID_ACCESS_INVALID (non-negative integer)");
ok("paid access exceeds count", delegationCapTool.validate({ ...base, subagents_paid_access: 101 }).error === "SUBAGENTS_PAID_ACCESS_EXCEEDS_SUBAGENTS_COUNT (paid access cannot exceed subagents_count)");
ok("negative cap", delegationCapTool.validate({ ...base, max_per_subagent_usd: -1 }).error === "MAX_PER_SUBAGENT_USD_INVALID (non-negative number, 0 = uncapped)");
ok("non-integer checkpoint", delegationCapTool.validate({ ...base, human_checkpoint_every_n: 1.5 }).error === "HUMAN_CHECKPOINT_EVERY_N_INVALID (non-negative integer)");
ok("valid passes", delegationCapTool.validate(base).ok === true);
ok("strings coerced", delegationCapTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.parent_budget_usd === 200);
ok("optionals default", delegationCapTool.validate({ parent_budget_usd: "200", subagents_count: "100", subagents_paid_access: "30" }).value.max_per_subagent_usd === 0);

// math branches
const runaway = delegationCap({ ...base, max_per_subagent_usd: 0, human_checkpoint_every_n: 0 });
ok("runaway: uncapped exposure 6000", runaway.exposure_uncapped_usd === 6000);
ok("runaway: no cap means no gap", runaway.cap_gap_pct === 0);
ok("runaway verdict", runaway.verdict === "runaway");

const cappedNoCheckpoint = delegationCap({ ...base, human_checkpoint_every_n: 0 });
ok("watch: capped exposure 60", cappedNoCheckpoint.exposure_capped_usd === 60);
ok("watch: checkpoint_bonus 0", cappedNoCheckpoint.checkpoint_bonus === 0);
ok("watch verdict", cappedNoCheckpoint.verdict === "watch");

const contained = delegationCap({ ...base });
ok("contained: checkpoint_bonus 1", contained.checkpoint_bonus === 1);
ok("contained verdict", contained.verdict === "contained");

// cap_gap fixture: uncapped 6000 -> capped 60 => 99%
ok("cap_gap_pct 99", delegationCap({ ...base, human_checkpoint_every_n: 0 }).cap_gap_pct === 99);
ok("cap_gap_pct 0 when no paid access", delegationCap({ ...base, subagents_paid_access: 0, max_per_subagent_usd: 0 }).cap_gap_pct === 0);
ok("cap_gap_pct rounds 1dp", delegationCap({ parent_budget_usd: 300, subagents_count: 10, subagents_paid_access: 3, max_per_subagent_usd: 211 }).cap_gap_pct === 29.7);

// build output
const r = buildDelegationCap(delegationCapTool.exampleQuery);
ok("build verdict contained", r.verdict === "contained");
ok("build exposure uncapped", r.exposure_uncapped_usd === 6000);
ok("build exposure capped", r.exposure_capped_usd === 60);
ok("build cap_gap", r.cap_gap_pct === 99);
ok("build matches outputExample", delegationCapTool.outputSchema.required.every((k) => r[k] === delegationCapTool.outputExample[k]));
ok("record lines", Array.isArray(r.record_lines) && r.record_lines.length === 6);
ok("headline format", r.headline.startsWith("contained:"));
ok("money_note present", typeof r.money_note === "string" && r.money_note.length > 20);
ok("action present", typeof r.action === "string" && r.action.length > 20);
ok("capCopy keys", ["money_note", "headline", "action"].every((k) => typeof capCopy("runaway", r)[k] === "string"));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);

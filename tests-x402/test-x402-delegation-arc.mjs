// Tests for x402-delegation-arc: mode validation with SCREAMING_SNAKE codes,
// every level 0-4 branch of gradeArc, the budget-breach cap, planArc
// validation and step count, and the module/tool shape contract.
import { gradeArc, planArc, DELEGATION_ARC_VERSION, delegationArcTool, default as toolDefault } from "../api/_lib/x402tools/x402-delegation-arc.mjs";

let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

// 1. Validation errors (mode branching, SCREAMING_SNAKE codes).
check("BAD_MODE", delegationArcTool.validate({}).error === "BAD_MODE" && delegationArcTool.validate({ mode: "grade!", actions: "[]" }).error === "BAD_MODE");
check("NO_ACTIONS", delegationArcTool.validate({ mode: "grade" }).error === "NO_ACTIONS" && delegationArcTool.validate({ mode: "grade", actions: "[]" }).error === "NO_ACTIONS");
check("BAD_ACTION", delegationArcTool.validate({ mode: "grade", actions: "{nope" }).error === "BAD_ACTION" && delegationArcTool.validate({ mode: "grade", actions: '[{"type":"refund"}]' }).error === "BAD_ACTION");
check("BAD_LEVEL", ["", null].every(() =>
  delegationArcTool.validate({ mode: "plan" }).error === "BAD_LEVEL" &&
  delegationArcTool.validate({ mode: "plan", current_level: "0", target_level: "5" }).error === "BAD_LEVEL" &&
  delegationArcTool.validate({ mode: "plan", current_level: "1.5", target_level: "3" }).error === "BAD_LEVEL"));
check("TARGET_NOT_AHEAD", delegationArcTool.validate({ mode: "plan", current_level: "2", target_level: "2" }).error === "TARGET_NOT_AHEAD" && delegationArcTool.validate({ mode: "plan", current_level: "3", target_level: "1" }).error === "TARGET_NOT_AHEAD");
check("clean grade validates", delegationArcTool.validate({ mode: "grade", actions: '[{"type":"research"}]' }).ok === true);
check("clean plan validates", delegationArcTool.validate({ mode: "plan", current_level: "0", target_level: "2", max_spend_atomic_per_day: "200000" }).ok === true);

// 2. Level 0: advisor - only advisory/research.
{
  const g = gradeArc([{ type: "advisory" }, { type: "research", human_checked: true }]);
  check("level 0 advisor with signals and counts", g.level === 0 && g.level_name === "advisor" && g.signals.only_advisory === true && g.signals.any_purchase === false && g.counts.actions === 2 && g.counts.purchases === 0 && g.counts.executes === 0);
}

// 3. Level 1: purchases with budget checks but no rules.
{
  const g = gradeArc([{ type: "research" }, { type: "purchase", amount_atomic: 500, within_budget: true }]);
  check("level 1 researcher, flags missing rule", g.level === 1 && g.level_name === "researcher" && g.risk_flags.some((f) => f.startsWith("purchase_without_rule")));
}

// 4. Level 2: rule-bound purchases.
{
  const g = gradeArc([
    { type: "purchase", had_rule: true, within_budget: true },
    { type: "purchase", had_rule: true, within_budget: true },
  ]);
  check("level 2 rule-bound", g.level === 2 && g.level_name === "rule-bound");
  check("level 2 no budget/rule flags", !g.risk_flags.some((f) => f.startsWith("budget_breach") || f.includes("without_budget") || f.includes("without_rule")));
}

// 5. Level 3: verified-autonomous (rules + vendor list + receipts).
{
  const g = gradeArc([
    { type: "purchase", had_rule: true, within_budget: true, vendor_listed: true, receipt_kept: true },
    { type: "purchase", had_rule: true, within_budget: true, vendor_listed: true, receipt_kept: true, human_checked: true },
  ]);
  check("level 3 verified-autonomous", g.level === 3 && g.level_name === "verified-autonomous");
  check("level 3 next step points to execute", g.next_step.includes("execute"));
}

// 6. Level 4: full autonomy requires an execute action on top of level-3 signals.
{
  const g4 = gradeArc([
    { type: "purchase", had_rule: true, within_budget: true, vendor_listed: true, receipt_kept: true },
    { type: "execute", receipt_kept: true },
  ]);
  const g3 = gradeArc([
    { type: "purchase", had_rule: true, within_budget: true, vendor_listed: true, receipt_kept: true },
    { type: "advisory" },
  ]);
  check("level 4 full-autonomy, no execute stays 3", g4.level === 4 && g4.level_name === "full-autonomy" && g3.level === 3);
}

// 7. Budget-breach cap: a purchase without within_budget caps at 1.
{
  const g = gradeArc([
    { type: "purchase", had_rule: true, within_budget: true, vendor_listed: true, receipt_kept: true },
    { type: "purchase", had_rule: true, within_budget: false, vendor_listed: true, receipt_kept: true },
  ]);
  const gMissing = gradeArc([
    { type: "purchase", had_rule: true, within_budget: true, vendor_listed: true, receipt_kept: true },
    { type: "purchase", had_rule: true, vendor_listed: true, receipt_kept: true },
  ]);
  check("breach or missing within_budget caps at 1", g.level === 1 && g.signals.budget_clean === false && g.risk_flags.some((f) => f.startsWith("budget_breach_on")) && gMissing.level === 1);
}

// 8. planArc: clean plan 1 -> 3.
{
  const p = planArc({ current_level: 1, target_level: 3, max_spend_atomic_per_day: 200000 });
  const p0 = planArc({ current_level: 0, target_level: 4 });
  check("plan version da.v1", p.version === DELEGATION_ARC_VERSION && DELEGATION_ARC_VERSION === "da.v1");
  check("step count = target-current", p.steps.length === 2 && p0.steps.length === 4);
  check("steps contiguous with promote/rollback/cap", p.steps[0].from_level === 1 && p.steps[0].to_level === 2 && p.steps[1].to_level === 3 && p.steps.every((s) => s.promote_when && s.rollback_when && s.suggested_cap));
  check("concrete cap from daily budget", p.steps[0].suggested_cap.includes("200000"));
  check("plan headline shaped", p.headline.includes("2 promotion step(s)"));
}

// 9. Tool run shaping and module shape.
{
  const r = await delegationArcTool.run({ mode: "grade", actions: [{ type: "purchase", had_rule: true, within_budget: true }] });
  const p = await delegationArcTool.run({ mode: "plan", current_level: 0, target_level: 1 });
  check("run grade ok + headline", r.ok === true && r.result.level === 2 && typeof r.result.headline === "string" && r.result.headline.length > 0);
  check("run plan ok", p.ok === true && p.result.steps.length === 1);
  check("slug + priceAtomic 2000", delegationArcTool.slug === "x402-delegation-arc" && delegationArcTool.priceAtomic === 2000);
  check("description <=500 incl slug", delegationArcTool.description.length <= 500 && delegationArcTool.description.includes("x402-delegation-arc"));
  check("default export is the tool", toolDefault === delegationArcTool);
  check("gradeArc/planArc are exported functions", typeof gradeArc === "function" && typeof planArc === "function");
}

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

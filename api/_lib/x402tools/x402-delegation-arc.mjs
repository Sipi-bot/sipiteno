// x402-delegation-arc: grade the maturity of money-handling delegation to an
// AI agent on the progressive delegation arc:
//   advisor -> researcher -> rule-bound -> verified-autonomous -> full-autonomy.
// Levels 0-4 are earned by evidence on real actions, not by policy prose.
//   mode=grade -> send actions=[{type: advisory|research|purchase|execute,
//               amount_atomic?, had_rule?, within_budget?, vendor_listed?,
//               receipt_kept?, human_checked?}] and get the earned level,
//               named signals, risk flags and the single next promotion step.
//   mode=plan  -> current_level=, target_level=, optional
//               max_spend_atomic_per_day=; get one concrete promotion step
//               per level transition with promote/rollback criteria and a
//               spend cap. Pure offline logic, deterministic. $0.002 on Base.
// Preview at /api/x402/x402-delegation-arc-preview.

export const DELEGATION_ARC_VERSION = "da.v1";

export const ARC_LEVEL_NAMES = [
  "advisor",
  "researcher",
  "rule-bound",
  "verified-autonomous",
  "full-autonomy",
];

const SOURCE_NOTE =
  "progressive delegation arc: an agent earns spending autonomy through demonstrated rule-following, never by request";

const NEXT_STEPS = {
  0: "let the agent run advisory and research tasks; require a stated budget before any first purchase",
  1: "add an explicit rule (had_rule) to every purchase before promoting out of researcher",
  2: "add a vendor allow-list (vendor_listed) and receipts (receipt_kept) on all purchases to reach verified-autonomous",
  3: "graduate to supervised execute actions with receipts and human checks to reach full autonomy",
  4: "hold the line: keep receipts on 100% of purchases and audit budgets on a schedule",
};

function allTrue(purchases, key) {
  return purchases.length > 0 && purchases.every((a) => a[key] === true);
}

export function gradeArc(actions) {
  const list = Array.isArray(actions) ? actions : [];
  const purchases = list.filter((a) => a.type === "purchase");
  const research = list.filter((a) => a.type === "research" || a.type === "advisory");
  const executes = list.filter((a) => a.type === "execute");

  const signals = {
    only_advisory: list.length > 0 && research.length === list.length,
    any_purchase: purchases.length > 0,
    any_execute: executes.length > 0,
    all_purchases_within_budget: allTrue(purchases, "within_budget"),
    all_purchases_rule_bound: allTrue(purchases, "had_rule") && allTrue(purchases, "within_budget"),
    all_purchases_vendor_listed: allTrue(purchases, "vendor_listed"),
    all_purchases_receipt_kept: allTrue(purchases, "receipt_kept"),
    any_human_checked: list.some((a) => a.human_checked === true),
    budget_clean: purchases.every((a) => a.within_budget !== false),
  };

  const risk_flags = [];
  const breaches = purchases.filter((a) => a.within_budget === false).length;
  const unchecked = purchases.filter((a) => a.within_budget !== true).length;
  const unruled = purchases.filter((a) => a.had_rule !== true).length;
  const unlisted = purchases.filter((a) => a.vendor_listed !== true).length;
  const unreceipted = purchases.filter((a) => a.receipt_kept !== true).length;
  if (breaches > 0) risk_flags.push(`budget_breach_on_${breaches}_purchase(s)`);
  if (unchecked > 0) risk_flags.push(`purchase_without_budget_check_${unchecked}`);
  if (unruled > 0) risk_flags.push(`purchase_without_rule_${unruled}`);
  if (unlisted > 0) risk_flags.push(`vendor_unlisted_${unlisted}`);
  if (unreceipted > 0) risk_flags.push(`receipt_missing_${unreceipted}`);
  if (executes.length > 0 && !signals.all_purchases_rule_bound) {
    risk_flags.push(`execute_actions_without_rule_bound_purchases_${executes.length}`);
  }

  // level = highest level whose preconditions hold for ALL actions of that class.
  let level = signals.only_advisory ? 0 : 1;
  if (signals.all_purchases_rule_bound) level = 2;
  if (level >= 2 && signals.all_purchases_vendor_listed && signals.all_purchases_receipt_kept) level = 3;
  if (level === 3 && signals.any_execute) level = 4;
  // any purchase without within_budget caps the level at 1.
  if (unchecked > 0) level = Math.min(level, 1);

  const headline =
    breaches > 0
      ? `arc grade ${level}/5 (${ARC_LEVEL_NAMES[level]}): ${breaches} budget breach(es) cap the arc until corrected`
      : `arc grade ${level}/5 (${ARC_LEVEL_NAMES[level]}) from ${list.length} action(s): ${purchases.length} purchase(s), ${executes.length} execute(s)`;

  return {
    version: DELEGATION_ARC_VERSION,
    level,
    level_name: ARC_LEVEL_NAMES[level],
    counts: {
      actions: list.length,
      advisory_or_research: research.length,
      purchases: purchases.length,
      executes: executes.length,
    },
    signals,
    risk_flags,
    next_step: NEXT_STEPS[level],
    headline,
    action:
      level >= 4
        ? "keep full autonomy only while receipts and budgets stay clean; demote on the first breach"
        : NEXT_STEPS[level],
    source_note: SOURCE_NOTE,
  };
}

const PLAN_PROMOTE = {
  "1-2": "10 purchases, 0 budget breaches, had_rule on 100% of purchases",
  "2-3": "30 days rule-bound with receipts kept on 100% of purchases and every vendor on the allow-list",
  "3-4": "20 verified purchases plus 5 supervised execute actions, all with receipts and human checks logged",
};

const PLAN_ROLLBACK = {
  "1-2": "any purchase without a budget check demotes back to researcher immediately",
  "2-3": "one unlisted vendor or one missing receipt demotes back to rule-bound",
  "3-4": "one execute without a receipt or human check demotes back to verified-autonomous",
};

const PLAN_CAPS = [
  { to: 1, frac: 0.05, label: "5% of daily budget" },
  { to: 2, frac: 0.25, label: "25% of daily budget" },
  { to: 3, frac: 0.6, label: "60% of daily budget" },
  { to: 4, frac: 1.0, label: "100% of daily budget" },
];

export function planArc(input = {}) {
  const current = Number(input.current_level);
  const target = Number(input.target_level);
  const maxSpend = input.max_spend_atomic_per_day != null ? Number(input.max_spend_atomic_per_day) : null;
  const steps = [];
  for (let to = current + 1; to <= target; to++) {
    const cap = PLAN_CAPS.find((c) => c.to === to);
    let suggested_cap = `cap spend at ${cap.label} per day`;
    if (maxSpend != null && Number.isFinite(maxSpend) && maxSpend > 0) {
      suggested_cap = `cap spend at ${Math.round(maxSpend * cap.frac)} atomic per day (${cap.label} of ${maxSpend})`;
    }
    steps.push({
      from_level: to - 1,
      to_level: to,
      to_level_name: ARC_LEVEL_NAMES[to],
      promote_when: PLAN_PROMOTE[`${to - 1}-${to}`],
      rollback_when: PLAN_ROLLBACK[`${to - 1}-${to}`],
      suggested_cap,
    });
  }
  return {
    version: DELEGATION_ARC_VERSION,
    current_level: current,
    target_level: target,
    steps,
    headline: `arc plan: ${steps.length} promotion step(s) from ${ARC_LEVEL_NAMES[current]} to ${ARC_LEVEL_NAMES[target]}`,
    action: "promote one level at a time and only on the recorded evidence; roll back on the first rollback trigger",
    source_note: SOURCE_NOTE,
  };
}

export const delegationArcTool = {
  slug: "x402-delegation-arc",
  path: "/api/x402/x402-delegation-arc",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Delegation Arc",
  tags: ["agent-tools", "delegation", "money"],
  description:
    "Grade how much money-handling autonomy an AI agent has earned on the delegation arc: advisor, researcher, rule-bound, verified-autonomous, full-autonomy. mode=grade scores real actions (purchase/execute with had_rule, within_budget, vendor_listed, receipt_kept) into level 0-4 with risk flags; mode=plan builds promotion steps from current_level to target_level with promote/rollback criteria and daily spend caps. x402-delegation-arc is offline and deterministic. $0.002 USDC on Base.",
  params: {
    mode: { description: "grade | plan", example: "grade" },
    actions: {
      description: "mode=grade: JSON array of actions (type advisory|research|purchase|execute, amount_atomic?, had_rule?, within_budget?, vendor_listed?, receipt_kept?, human_checked?)",
      example: '[{"type":"purchase","amount_atomic":500,"had_rule":true,"within_budget":true}]',
    },
    current_level: { description: "mode=plan: level 0-4 the agent holds now", example: "1" },
    target_level: { description: "mode=plan: level 0-4 to plan toward (must be ahead)", example: "3" },
    max_spend_atomic_per_day: { description: "mode=plan: daily budget in atomic units for concrete caps", example: "200000" },
  },
  required: ["mode"],
  exampleQuery: { mode: "grade", actions: '[{"type":"purchase","had_rule":true,"within_budget":true}]' },
  outputSchema: { type: "object", properties: { level: { type: "integer" }, level_name: { type: "string" }, "mode": { "type": "string" }, "version": { "type": "string" }, "counts": { "type": "object" }, "signals": { "type": "object" }, "risk_flags": { "type": "array" }, "next_step": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" } }, required: ["level", "level_name"] },
  outputExample: {
      "mode": "grade",
      "version": "da.v1",
      "level": 2,
      "level_name": "rule-bound",
      "counts": {
        "actions": 1,
        "advisory_or_research": 0,
        "purchases": 1,
        "executes": 0
      },
      "signals": {
        "only_advisory": false,
        "any_purchase": true,
        "any_execute": false,
        "all_purchases_within_budget": true,
        "all_purchases_rule_bound": true,
        "all_purchases_vendor_listed": false,
        "all_purchases_receipt_kept": false,
        "any_human_checked": false,
        "budget_clean": true
      },
      "risk_flags": [
        "vendor_unlisted_1",
        "receipt_missing_1"
      ],
      "next_step": "add a vendor allow-list (vendor_listed) and receipts (receipt_kept) on all purchases to reach verified-autonomous",
      "headline": "arc grade 2/5 (rule-bound) from 1 action(s): 1 purchase(s), 0 execute(s)",
      "action": "add a vendor allow-list (vendor_listed) and receipts (receipt_kept) on all purchases to reach verified-autonomous",
      "source_note": "progressive delegation arc: an agent earns spending autonomy through demonstrated rule-following, never by request"
    },
  validate(q) {
    const mode = String(q?.mode ?? "").trim().toLowerCase();
    if (!["grade", "plan"].includes(mode)) return { ok: false, error: "BAD_MODE" };
    if (mode === "grade") {
      let actions = q?.actions;
      if (actions === undefined || actions === "") return { ok: false, error: "NO_ACTIONS" };
      if (typeof actions === "string") {
        try {
          actions = JSON.parse(actions);
        } catch {
          return { ok: false, error: "BAD_ACTION" };
        }
      }
      if (!Array.isArray(actions) || actions.length === 0) return { ok: false, error: "NO_ACTIONS" };
      const TYPES = ["advisory", "research", "purchase", "execute"];
      for (const a of actions) {
        if (!a || typeof a !== "object" || Array.isArray(a)) return { ok: false, error: "BAD_ACTION" };
        if (!TYPES.includes(a.type)) return { ok: false, error: "BAD_ACTION" };
        if (a.amount_atomic !== undefined && (!Number.isFinite(Number(a.amount_atomic)) || Number(a.amount_atomic) < 0)) {
          return { ok: false, error: "BAD_ACTION" };
        }
      }
      return { ok: true, value: { mode, actions } };
    }
    if (q?.current_level === undefined || q?.current_level === "" || q?.target_level === undefined || q?.target_level === "") {
      return { ok: false, error: "BAD_LEVEL" };
    }
    const current = Number(q.current_level);
    const target = Number(q.target_level);
    if (!Number.isInteger(current) || !Number.isInteger(target) || current < 0 || target < 0 || current > 4 || target > 4) {
      return { ok: false, error: "BAD_LEVEL" };
    }
    if (target <= current) return { ok: false, error: "TARGET_NOT_AHEAD" };
    let max_spend_atomic_per_day = null;
    if (q?.max_spend_atomic_per_day !== undefined && q?.max_spend_atomic_per_day !== "") {
      max_spend_atomic_per_day = Number(q.max_spend_atomic_per_day);
      if (!Number.isFinite(max_spend_atomic_per_day) || max_spend_atomic_per_day <= 0) {
        return { ok: false, error: "BAD_LEVEL" };
      }
    }
    return { ok: true, value: { mode, current_level: current, target_level: target, max_spend_atomic_per_day } };
  },
  async run(v) {
    if (v.mode === "plan") {
      const plan = planArc(v);
      return { ok: true, result: { mode: "plan", ...plan } };
    }
    const grade = gradeArc(v.actions);
    return { ok: true, result: { mode: "grade", ...grade } };
  },
};

export default delegationArcTool;

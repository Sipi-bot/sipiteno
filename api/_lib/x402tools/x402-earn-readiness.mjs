// x402-earn-readiness: grades whether an API seller's setup can EARN from
// agents without a human in the loop - the x402 co-author's third problem:
// easy to let an agent spend, hard to let it earn. Looks at weekly human
// approvals, weekly key provisioning minutes, and three machine flags
// (manifest, auto receipt, webhook-or-poll). Verdicts: earn_ready /
// earn_partial / manual_loop. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

export function earnFriction({ human_approvals_per_week, key_provisioning_minutes_per_week } = {}) {
  const approvals = Number(human_approvals_per_week) || 0;
  const provisioning = Number(key_provisioning_minutes_per_week) || 0;
  const hours = (approvals * 4 * 5) / 60 + (provisioning * 4.33) / 60;
  return Math.round(hours * 10) / 10;
}

export function earnMachineShare({ supports_machine_manifest = 0, supports_auto_receipt = 0, supports_webhook_or_poll = 0 } = {}) {
  const ones = [supports_machine_manifest, supports_auto_receipt, supports_webhook_or_poll].filter((f) => Number(f) === 1).length;
  return Math.round((ones / 3) * 100);
}

export function earnVerdict({ human_approvals_per_week, supports_machine_manifest, supports_auto_receipt, supports_webhook_or_poll } = {}) {
  const flags = [supports_machine_manifest, supports_auto_receipt, supports_webhook_or_poll].filter((f) => Number(f) === 1).length;
  const approvals = Number(human_approvals_per_week);
  if (flags === 3 && approvals <= 2) return "earn_ready";
  if (flags === 2) return "earn_partial";
  return "manual_loop";
}

export function earnCopy(verdict, friction) {
  const copy = {
    earn_ready: {
      money_note: `earn readiness: an agent can discover, pay and reconcile without you - the ${friction}h/month of residual friction is the ceiling, not the floor`,
      headline: `earn_ready: your setup earns from agents with no human in the loop - ${friction} friction hours/month left to shave`,
      action: "publish a machine manifest listing this endpoint, wire auto receipts, and keep approvals at zero so the loop stays closed",
    },
    earn_partial: {
      money_note: `earn readiness: two of three machine flags are on - agents can partially self-serve, but the missing flag routes every edge case back to a human at ${friction}h/month`,
      headline: `earn_partial: agents can transact part-way then hit a human wall - ${friction} friction hours/month and one machine flag short`,
      action: "turn on the missing machine flag first; it is the cheapest hour you will ever buy back from your own approval queue",
    },
    manual_loop: {
      money_note: `earn readiness: too much of the loop routes through you - at ${friction} friction hours/month no agent economy scales through this setup`,
      headline: `manual_loop: agents cannot earn you money here - ${friction} friction hours/month of human touch per cycle`,
      action: "automate machine manifest, auto receipt and webhook-or-poll before spending anything on distribution - the loop, not the traffic, is the bottleneck",
    },
  };
  return copy[verdict];
}

export function earnGaps(v, verdict) {
  const gaps = [];
  if (Number(v.supports_machine_manifest) !== 1) gaps.push("supports_machine_manifest");
  if (Number(v.supports_auto_receipt) !== 1) gaps.push("supports_auto_receipt");
  if (Number(v.supports_webhook_or_poll) !== 1) gaps.push("supports_webhook_or_poll");
  if (verdict === "earn_ready" && (v.refund_sla_hours === undefined || v.refund_sla_hours === null || v.refund_sla_hours === "")) gaps.push("refund_sla_hours");
  return gaps;
}

export function earnGrade(v = {}) {
  const friction = earnFriction(v);
  const machine_share_pct = earnMachineShare(v);
  const verdict = earnVerdict(v);
  const copy = earnCopy(verdict, friction);
  return {
    verdict,
    friction_hours_per_month: friction,
    machine_share_pct,
    money_note: copy.money_note,
    headline: copy.headline,
    action: copy.action,
    gaps: earnGaps(v, verdict),
  };
}

// --- tool object ---

export const earnReadinessTool = {
  slug: "x402-earn-readiness",
  path: "/api/x402/x402-earn-readiness",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Earn Readiness Desk",
  tags: ["agent-tools", "x402", "automation", "earn"],
  description:
    "x402 earn readiness score: Can your API earn from agents unattended? x402-earn-readiness grades weekly human approvals, key provisioning minutes and three machine flags (manifest, auto receipt, webhook/poll). Verdicts: earn_ready, earn_partial, manual_loop, plus friction hours and gaps. $0.002 on Base. Params: human_approvals_per_week=, key_provisioning_minutes_per_week=, supports_machine_manifest=, supports_auto_receipt=, supports_webhook_or_poll=, refund_sla_hours=.",
  params: {
    human_approvals_per_week: { description: "human approvals you perform per week, required int >= 0" },
    key_provisioning_minutes_per_week: { description: "minutes per week spent provisioning/rotating API keys, required number >= 0" },
    supports_machine_manifest: { description: "1 if you publish a machine-readable manifest, else 0" },
    supports_auto_receipt: { description: "1 if buyers get receipts without a human, else 0" },
    supports_webhook_or_poll: { description: "1 if delivery status is webhook or pollable, else 0" },
    refund_sla_hours: { description: "optional refund SLA in hours; advisory when verdict is earn_ready" },
  },
  required: ["human_approvals_per_week", "key_provisioning_minutes_per_week", "supports_machine_manifest", "supports_auto_receipt", "supports_webhook_or_poll"],
  exampleQuery: {
    human_approvals_per_week: "2",
    key_provisioning_minutes_per_week: "20",
    supports_machine_manifest: "1",
    supports_auto_receipt: "1",
    supports_webhook_or_poll: "1",
    refund_sla_hours: "24",
  },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, friction_hours_per_month: { type: "number" }, machine_share_pct: { type: "number" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" }, gaps: { type: "array", items: { type: "string" } } }, required: ["verdict", "friction_hours_per_month", "machine_share_pct", "money_note", "headline", "action", "gaps"] },
  outputExample: {
      "verdict": "earn_ready",
      "friction_hours_per_month": 2.1,
      "machine_share_pct": 100,
      "money_note": "earn readiness: an agent can discover, pay and reconcile without you - the 2.1h/month of residual friction is the ceiling, not the floor",
      "headline": "earn_ready: your setup earns from agents with no human in the loop - 2.1 friction hours/month left to shave",
      "action": "publish a machine manifest listing this endpoint, wire auto receipts, and keep approvals at zero so the loop stays closed",
      "gaps": []
    },
  validate(q) {
    const approvals = Number(q?.human_approvals_per_week);
    if (q?.human_approvals_per_week === undefined || q.human_approvals_per_week === "" || !Number.isFinite(approvals) || !Number.isInteger(approvals) || approvals < 0) return { ok: false, error: "HUMAN_APPROVALS_PER_WEEK_INVALID (non-negative integer)" };
    const provisioning = Number(q.key_provisioning_minutes_per_week);
    if (q.key_provisioning_minutes_per_week === undefined || q.key_provisioning_minutes_per_week === "" || !Number.isFinite(provisioning) || provisioning < 0) return { ok: false, error: "KEY_PROVISIONING_MINUTES_PER_WEEK_INVALID (non-negative number)" };
    for (const flag of ["supports_machine_manifest", "supports_auto_receipt", "supports_webhook_or_poll"]) {
      const val = Number(q[flag]);
      if (q[flag] === undefined || q[flag] === "" || (val !== 0 && val !== 1)) return { ok: false, error: flag.toUpperCase() + "_INVALID (0 or 1)" };
    }
    if (q.refund_sla_hours !== undefined && q.refund_sla_hours !== "") {
      const sla = Number(q.refund_sla_hours);
      if (!Number.isFinite(sla) || sla < 0) return { ok: false, error: "REFUND_SLA_HOURS_INVALID (non-negative number)" };
    }
    return { ok: true, value: {
      human_approvals_per_week: approvals,
      key_provisioning_minutes_per_week: provisioning,
      supports_machine_manifest: Number(q.supports_machine_manifest),
      supports_auto_receipt: Number(q.supports_auto_receipt),
      supports_webhook_or_poll: Number(q.supports_webhook_or_poll),
      ...(q.refund_sla_hours !== undefined && q.refund_sla_hours !== "" ? { refund_sla_hours: Number(q.refund_sla_hours) } : {}),
    } };
  },
  async run(v) {
    return earnGrade(v);
  },
};

export default earnReadinessTool;

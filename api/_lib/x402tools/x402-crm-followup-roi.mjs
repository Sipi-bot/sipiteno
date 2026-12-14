// x402-crm-followup-roi: the HubSpot follow-up question answered with pure
// math — how many more touches does this deal deserve before you stop? Pair
// to your CRM pipeline reports; this one is the arithmetic spine: marginal
// gain per touch vs 3x the touch cost. Verdicts: keep_going /
// one_more_then_stop / stop_touching. $0.002 USDC on Base. Preview at the
// -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (n) => Math.round(n * 100) / 100;

export function followupRoi({ deal_value_usd, touches_done, uplift_pct_per_touch, touch_cost_usd, touches_max } = {}) {
  const value = Number(deal_value_usd);
  const done = Number(touches_done);
  const uplift = uplift_pct_per_touch === undefined || uplift_pct_per_touch === "" ? 0.8 : Number(uplift_pct_per_touch);
  const cost = touch_cost_usd === undefined || touch_cost_usd === "" ? 4 : Number(touch_cost_usd);
  const max = touches_max === undefined || touches_max === "" ? 8 : Number(touches_max);

  // marginal gain per touch is constant: deal value * uplift share
  const marginal_gain = value * (uplift / 100);
  const keep_threshold = cost * 3; // a touch must earn 3x its cost to deserve existence

  let optimal_touches = done;
  for (let t = done + 1; t <= max; t++) {
    if (marginal_gain > keep_threshold) optimal_touches = t;
    else break;
  }

  const additional_touches = optimal_touches - done;
  const expected_extra_value_usd = additional_touches > 0 ? r2(additional_touches * (marginal_gain - cost)) : 0;

  let verdict;
  if (additional_touches >= 3) verdict = "keep_going";
  else if (additional_touches >= 1) verdict = "one_more_then_stop";
  else verdict = "stop_touching";

  return { optimal_touches, additional_touches, expected_extra_value_usd, verdict, marginal_gain, keep_threshold };
}

export function followupCopy(v, verdict, r) {
  const copy = {
    keep_going: {
      money_note: `crm follow-up roi: each remaining touch earns ${r.marginal_gain.toFixed(2)} against a ${r.keep_threshold.toFixed(2)} bar (3x the touch cost), so ${r.additional_touches} more touches convert ~${r.expected_extra_value_usd.toFixed(2)} of expected extra value on this deal`,
      headline: `keep_going: run ${r.additional_touches} more touches - the math says the deal is still paying for attention`,
      action: `queue ${r.additional_touches} follow-ups at your normal cadence; re-run this check after each reply and stop the moment the marginal gain drops under ${r.keep_threshold.toFixed(2)}`,
    },
    one_more_then_stop: {
      money_note: `crm follow-up roi: only ${r.additional_touches} touch still clears the ${r.keep_threshold.toFixed(2)} bar (3x the touch cost) at ~${r.expected_extra_value_usd.toFixed(2)} expected extra value - past that you are paying for silence`,
      headline: `one_more_then_stop: send ${r.additional_touches} final touch and close the loop - the payoff window is shutting`,
      action: `send the ${r.additional_touches} remaining touch with your best material, then move the deal to nurture; further touches on this cadence lose money`,
    },
    stop_touching: {
      money_note: `crm follow-up roi: a touch earns ${r.marginal_gain.toFixed(2)} against a ${r.keep_threshold.toFixed(2)} bar (3x the touch cost) - every further touch costs more than it can return`,
      headline: `stop_touching: 0 more touches deserved - this deal has taken all the attention it will pay for`,
      action: `stop the sequence, park the deal in long-cycle nurture, and spend the touch budget on a deal where marginal gain still beats ${r.keep_threshold.toFixed(2)}`,
    },
  };
  return copy[verdict];
}

export function buildFollowupRoi(v) {
  const r = followupRoi(v);
  const copy = followupCopy(v, r.verdict, r);
  return {
    verdict: r.verdict,
    optimal_touches: r.optimal_touches,
    additional_touches: r.additional_touches,
    expected_extra_value_usd: r.expected_extra_value_usd,
    money_note: copy.money_note,
    headline: copy.headline,
    action: copy.action,
  };
}

// --- tool object ---

export const crmFollowupRoiTool = {
  slug: "x402-crm-followup-roi",
  path: "/api/x402/x402-crm-followup-roi",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno CRM Follow-up ROI Desk",
  tags: ["agent-tools", "crm", "sales", "pipeline"],
  description:
    "x402 crm followup roi calculator: x402-crm-followup-roi answers the HubSpot follow-up question with math: how many more touches does this deal deserve? Given deal_value_usd, touches_done and uplift per touch vs touch cost, it returns optimal_touches, additional_touches, expected_extra_value_usd and a verdict: keep_going, one_more_then_stop or stop_touching. Deterministic, no CRM login. $0.002 on Base.",
  params: {
    deal_value_usd: { description: "deal value in USD, required, > 0" },
    touches_done: { description: "follow-up touches already done, required, integer >= 0" },
    uplift_pct_per_touch: { description: "expected close-probability uplift per touch in %, 0.1-5, default 0.8" },
    touch_cost_usd: { description: "fully-loaded cost of one touch in USD, > 0, default 4" },
    touches_max: { description: "maximum touches you will ever run, integer 1-12, default 8" },
  },
  required: ["deal_value_usd", "touches_done"],
  exampleQuery: {
    deal_value_usd: "12000",
    touches_done: "1",
    uplift_pct_per_touch: "0.8",
    touch_cost_usd: "4",
    touches_max: "8",
  },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string" },
      optimal_touches: { type: "number" },
      additional_touches: { type: "number" },
      expected_extra_value_usd: { type: "number" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["verdict", "optimal_touches", "additional_touches", "expected_extra_value_usd", "money_note", "headline", "action"],
  },
  outputExample: {
      "verdict": "keep_going",
      "optimal_touches": 8,
      "additional_touches": 7,
      "expected_extra_value_usd": 644,
      "money_note": "crm follow-up roi: each remaining touch earns 96.00 against a 12.00 bar (3x the touch cost), so 7 more touches convert ~644.00 of expected extra value on this deal",
      "headline": "keep_going: run 7 more touches - the math says the deal is still paying for attention",
      "action": "queue 7 follow-ups at your normal cadence; re-run this check after each reply and stop the moment the marginal gain drops under 12.00"
    },
  validate(q) {
    const deal_value_usd = Number(q?.deal_value_usd);
    if (q?.deal_value_usd === undefined || String(q.deal_value_usd).trim() === "") return { ok: false, error: "DEAL_VALUE_USD_REQUIRED" };
    if (!Number.isFinite(deal_value_usd) || deal_value_usd <= 0) return { ok: false, error: "DEAL_VALUE_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.touches_done === undefined || String(q.touches_done).trim() === "") return { ok: false, error: "TOUCHES_DONE_REQUIRED" };
    const touches_done = Number(q.touches_done);
    if (!Number.isInteger(touches_done) || touches_done < 0) return { ok: false, error: "TOUCHES_DONE_INVALID (NON-NEGATIVE INTEGER)" };
    const uplift_raw = q.uplift_pct_per_touch;
    if (uplift_raw !== undefined && String(uplift_raw).trim() !== "") {
      const uplift = Number(uplift_raw);
      if (!Number.isFinite(uplift) || uplift < 0.1 || uplift > 5) return { ok: false, error: "UPLIFT_PCT_PER_TOUCH_INVALID (WANT 0.1-5)" };
    }
    const cost_raw = q.touch_cost_usd;
    if (cost_raw !== undefined && String(cost_raw).trim() !== "") {
      const cost = Number(cost_raw);
      if (!Number.isFinite(cost) || cost <= 0) return { ok: false, error: "TOUCH_COST_USD_INVALID (POSITIVE NUMBER)" };
    }
    const max_raw = q.touches_max;
    if (max_raw !== undefined && String(max_raw).trim() !== "") {
      const max = Number(max_raw);
      if (!Number.isInteger(max) || max < 1 || max > 12) return { ok: false, error: "TOUCHES_MAX_INVALID (INTEGER 1-12)" };
    }
    return { ok: true, value: {
      deal_value_usd,
      touches_done,
      uplift_pct_per_touch: uplift_raw === undefined || String(uplift_raw).trim() === "" ? 0.8 : Number(uplift_raw),
      touch_cost_usd: cost_raw === undefined || String(cost_raw).trim() === "" ? 4 : Number(cost_raw),
      touches_max: max_raw === undefined || String(max_raw).trim() === "" ? 8 : Number(max_raw),
    } };
  },
  async run(v) {
    return buildFollowupRoi(v);
  },
};

export default crmFollowupRoiTool;

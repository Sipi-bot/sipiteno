// x402-wait-strategy-cost: the economics of waiting. An agent that
// polls a long job bills a full context read on every poll turn:
// 24 polls on a 2 hour job at 5 minute cadence, 8000 tokens each,
// is $9.60 a month over 200 waits while a single sleep or webhook
// resume at the end bills $0.40. This tool prices the polling month,
// the single-resume month, the savings, and verdicts: over 10 minutes
// so switch to a webhook or sleep resume, 2 to 10 minutes so double
// the poll interval, under 2 minutes so short polling is fine.
// Offline arithmetic. Send duration_min=, poll_interval_min=,
// poll_tokens_per_poll=, resume_tokens=, price_in_per_M=,
// waits_per_month=. $0.002 USDC on Base. Preview at
// /api/x402/x402-wait-strategy-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const waitStrategyTool = {
  slug: "x402-wait-strategy-cost",
  path: "/api/x402/x402-wait-strategy-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Wait Strategy Cost",
  tags: ["apis", "economics", "ai-agents"],
  description:
    "Wait strategy cost: polling a 2 hour job every 5 minutes burns 24 full-context polls; 8000 tokens per poll means $9.60/mo over 200 waits, one sleep or webhook resume bills $0.40. Prices both months, savings, verdicts: over 10 min so switch to webhook or sleep, 2 to 10 so double the interval, under 2 keep polling. Send duration_min=, poll_interval_min=, poll_tokens_per_poll=, resume_tokens=, price_in_per_M=, waits_per_month=. $0.002 on Base. Preview at /api/x402/x402-wait-strategy-cost-preview.",
  params: {
    duration_min: { description: "job duration in minutes" },
    poll_interval_min: { description: "minutes between poll turns" },
    poll_tokens_per_poll: { description: "context tokens billed on each poll turn" },
    resume_tokens: { description: "context tokens billed on one sleep or webhook resume" },
    price_in_per_M: { description: "input token price per 1M tokens, USD" },
    waits_per_month: { description: "such waits per month, whole number" },
  },
  required: ["duration_min", "poll_interval_min", "poll_tokens_per_poll", "resume_tokens", "price_in_per_M", "waits_per_month"],
  exampleQuery: { duration_min: "120", poll_interval_min: "5", poll_tokens_per_poll: "8000", resume_tokens: "8000", price_in_per_M: "0.25", waits_per_month: "200" },
  outputSchema: { type: "object", properties: { poll_month_usd: { type: "number" }, "polls": { "type": "number" }, "poll_per_turn_usd": { "type": "number" }, "resume_month_usd": { "type": "number" }, "savings_sleep_usd": { "type": "number" }, "savings_share_pct": { "type": "number" }, "backoff_month_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "polls": 24,
      "poll_per_turn_usd": 0.002,
      "poll_month_usd": 9.6,
      "resume_month_usd": 0.4,
      "savings_sleep_usd": 9.2,
      "savings_share_pct": 95.8,
      "backoff_month_usd": 4.8,
      "money_note": "ceil(120/5)=24 polls x $0.002 = $0.048/wait; x200 waits = $9.6/mo vs $0.4 sleep",
      "headline": "switch to webhook or sleep: 24 polls at 5 min cadence bill $9.6/mo across 200 waits, one resume bills $0.4",
      "action": "end the loop and resume once on completion: saves $9.2/mo (95.8% of the wait bill); if a webhook is not available, a sleep resume reads the same context once for $0.4"
    },
  validate(q) {
    const out = {};
    for (const k of ["duration_min", "poll_interval_min", "poll_tokens_per_poll", "resume_tokens", "price_in_per_M", "waits_per_month"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.waits_per_month) || out.waits_per_month < 1) return { ok: false, error: "waits_per_month_invalid" };
    if (out.duration_min < 1) return { ok: false, error: "duration_min_invalid" };
    if (out.poll_interval_min < 0.1) return { ok: false, error: "poll_interval_min_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const polls = Math.ceil(v.duration_min / v.poll_interval_min);
    const perPollUsd = v.poll_tokens_per_poll * (v.price_in_per_M / 1e6);
    const pollTotalUsd = polls * perPollUsd;
    const resumeUsd = v.resume_tokens * (v.price_in_per_M / 1e6);
    const pollMonth = r4(pollTotalUsd * v.waits_per_month);
    const resumeMonth = r4(resumeUsd * v.waits_per_month);
    const savingsMonth = Math.max(0, r4(pollMonth - resumeMonth));
    const share = pollMonth > 0 ? Math.round((savingsMonth / pollMonth) * 1000) / 10 : 0;
    const backoffPolls = Math.ceil(v.duration_min / (v.poll_interval_min * 2));
    const backoffMonth = r4(backoffPolls * perPollUsd * v.waits_per_month);
    const backoffSaved = Math.max(0, r4(pollMonth - backoffMonth));
    let headline, action;
    if (v.duration_min > 10) {
      headline = `switch to webhook or sleep: ${polls} polls at ${v.poll_interval_min} min cadence bill $${pollMonth}/mo across ${v.waits_per_month} waits, one resume bills $${resumeMonth}`;
      action = `end the loop and resume once on completion: saves $${savingsMonth}/mo (${share}% of the wait bill); if a webhook is not available, a sleep resume reads the same context once for $${resumeMonth}`;
    } else if (v.duration_min >= 2) {
      headline = `double the interval: ${polls} polls bill $${pollMonth}/mo, backing off to ${v.poll_interval_min * 2} min cuts it to $${backoffMonth}`;
      action = `short jobs are too brief for a sleep round-trip, but backing off to every ${v.poll_interval_min * 2} minutes saves $${backoffSaved}/mo with little latency cost`;
    } else {
      headline = `keep polling: under 2 minutes the whole wait bills $${pollMonth}/mo, a sleep round-trip costs more in latency than it saves in tokens`;
      action = `no change needed; the wait overhead is $${r4(perPollUsd)} per poll turn, revisit if jobs stretch past 10 minutes`;
    }
    return { ok: true, result: {
      polls: polls,
      poll_per_turn_usd: r4(perPollUsd),
      poll_month_usd: pollMonth,
      resume_month_usd: resumeMonth,
      savings_sleep_usd: savingsMonth,
      savings_share_pct: share,
      backoff_month_usd: backoffMonth,
      money_note: `ceil(${v.duration_min}/${v.poll_interval_min})=${polls} polls x $${r4(perPollUsd)} = $${r4(pollTotalUsd)}/wait; x${v.waits_per_month} waits = $${pollMonth}/mo vs $${resumeMonth} sleep`,
      headline,
      action,
    } };
  },
};

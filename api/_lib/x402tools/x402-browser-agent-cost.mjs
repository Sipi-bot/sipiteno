// x402-browser-agent-cost: what does a browser-using agent fleet really cost
// per month? Headless browser minutes including the retry tax on failed
// sessions, the human-takeover cost of finishing failures manually and a
// verdict, returning cut_fail / reduce_takeover / scale_sessions.

const round2 = (n) => Math.round(n * 100) / 100;

function browserAgentCost(v) {
  const sessions_month = v.sessions_day * 30;
  const raw_minutes_month = sessions_month * v.minutes_per_session;
  const failed_sessions_month = Math.round(sessions_month * v.fail_rate_pct / 100);
  const retry_minutes_month = failed_sessions_month * v.minutes_per_session;
  const total_minutes_month = raw_minutes_month + retry_minutes_month;
  const infra_month_usd = round2(total_minutes_month * v.infra_usd_minute);
  const retry_infra_month_usd = round2(retry_minutes_month * v.infra_usd_minute);
  const human_month_usd = round2(failed_sessions_month * v.takeover_minutes_per_fail / 60 * v.ops_usd_hour);
  const total_month_usd = round2(infra_month_usd + human_month_usd);
  let verdict;
  if (infra_month_usd > 0 && retry_infra_month_usd > 0.3 * infra_month_usd) verdict = "cut_fail";
  else if (human_month_usd > infra_month_usd) verdict = "reduce_takeover";
  else verdict = "scale_sessions";
  const copy = {
    cut_fail: {
      money_note:
        "browser-agent cost: retries of failed sessions eat over 30% of the browser bill - every fixed selector, wait or prompt that raises success rate pays for itself immediately",
      action:
        "harden the flaky steps first: pin selectors and waits, cap page timeouts, and add a pre-flight sanity check per session, then re-run this tool to watch the retry share fall below 30%",
    },
    reduce_takeover: {
      money_note:
        "browser-agent cost: human takeovers on failures cost more than the entire browser bill - the automation is cheap, the failure handling is not",
      action:
        "attack the failure tail: cache logins and sessions between runs, restrict the agent to pages it handles reliably, and route only the stuck cases to humans, then re-run this tool",
    },
    scale_sessions: {
      money_note:
        "browser-agent cost: the browser bill plus takeover cost is far below the alternative of not automating - the fleet is a bargain, raise session volume before optimizing pennies",
      action:
        "raise sessions_day toward your real workflow demand, keep fail_rate_pct under 10% as you scale, and re-run monthly to confirm the takeover share stays small",
    },
  };
  const headline = `browser-agent cost: ${v.sessions_day} sessions/day of ${v.minutes_per_session} min with ${v.fail_rate_pct}% failures runs ${total_minutes_month} browser minutes = ${infra_month_usd} USD/month infra plus ${human_month_usd} USD/month human takeovers on ${failed_sessions_month} failed sessions`;
  return {
    sessions_month,
    failed_sessions_month,
    retry_minutes_month,
    total_minutes_month,
    infra_month_usd,
    retry_infra_month_usd,
    human_month_usd,
    total_month_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "sessions_month = sessions_day * 30; raw_minutes_month = sessions_month * minutes_per_session; failed_sessions_month = sessions_month * fail_rate_pct/100; retry_minutes_month = failed_sessions_month * minutes_per_session; total_minutes_month = raw_minutes_month + retry_minutes_month; infra_month_usd = total_minutes_month * infra_usd_minute; retry_infra_month_usd = retry_minutes_month * infra_usd_minute; human_month_usd = failed_sessions_month * takeover_minutes_per_fail/60 * ops_usd_hour; total_month_usd = infra_month_usd + human_month_usd; verdict = cut_fail if retry_infra_month_usd > 0.3 * infra_month_usd, reduce_takeover if human_month_usd > infra_month_usd, else scale_sessions.",
  };
}

export const browserAgentCostTool = {
  slug: "x402-browser-agent-cost",
  path: "/api/x402/x402-browser-agent-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Browser Agent Cost",
  tags: ["agent-tools", "cost"],
  description:
    "x402-browser-agent-cost: what does a browser-using agent fleet cost per month? Headless browser minutes including the retry tax on failed sessions, the human-takeover cost of finishing failures manually and a verdict, returning cut_fail / reduce_takeover / scale_sessions. Params: sessions_day=, minutes_per_session=, infra_usd_minute=, fail_rate_pct=, takeover_minutes_per_fail=, ops_usd_hour= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    sessions_day: { description: "browser agent sessions your fleet runs per day, required" },
    minutes_per_session: { description: "average browser minutes per session, required" },
    infra_usd_minute: { description: "USD cost per browser minute (headless infra plus proxy), required" },
    fail_rate_pct: { description: "percent of sessions that fail and need a full retry, 0-100, required" },
    takeover_minutes_per_fail: { description: "human minutes to finish one failed session manually, required" },
    ops_usd_hour: { description: "USD hourly cost of the person doing takeovers, required" },
  },
  required: [
    "sessions_day",
    "minutes_per_session",
    "infra_usd_minute",
    "fail_rate_pct",
    "takeover_minutes_per_fail",
    "ops_usd_hour",
  ],
  exampleQuery: {
    sessions_day: "200",
    minutes_per_session: "4",
    infra_usd_minute: "0.004",
    fail_rate_pct: "12",
    takeover_minutes_per_fail: "6",
    ops_usd_hour: "25",
  },
  outputSchema: {
    type: "object",
    properties: {
      sessions_month: { type: "number" },
      failed_sessions_month: { type: "number" },
      retry_minutes_month: { type: "number" },
      total_minutes_month: { type: "number" },
      infra_month_usd: { type: "number" },
      retry_infra_month_usd: { type: "number" },
      human_month_usd: { type: "number" },
      total_month_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "total_month_usd"],
  },
  outputExample: {
    sessions_month: 6000,
    failed_sessions_month: 720,
    retry_minutes_month: 2880,
    total_minutes_month: 26880,
    infra_month_usd: 107.52,
    retry_infra_month_usd: 11.52,
    human_month_usd: 1800,
    total_month_usd: 1907.52,
    verdict: "reduce_takeover",
    money_note:
      "browser-agent cost: human takeovers on failures cost more than the entire browser bill - the automation is cheap, the failure handling is not",
    headline:
      "browser-agent cost: 200 sessions/day of 4 min with 12% failures runs 26880 browser minutes = 107.52 USD/month infra plus 1800 USD/month human takeovers on 720 failed sessions",
    action:
      "attack the failure tail: cache logins and sessions between runs, restrict the agent to pages it handles reliably, and route only the stuck cases to humans, then re-run this tool",
    formula_note:
      "sessions_month = sessions_day * 30; raw_minutes_month = sessions_month * minutes_per_session; failed_sessions_month = sessions_month * fail_rate_pct/100; retry_minutes_month = failed_sessions_month * minutes_per_session; total_minutes_month = raw_minutes_month + retry_minutes_month; infra_month_usd = total_minutes_month * infra_usd_minute; retry_infra_month_usd = retry_minutes_month * infra_usd_minute; human_month_usd = failed_sessions_month * takeover_minutes_per_fail/60 * ops_usd_hour; total_month_usd = infra_month_usd + human_month_usd; verdict = cut_fail if retry_infra_month_usd > 0.3 * infra_month_usd, reduce_takeover if human_month_usd > infra_month_usd, else scale_sessions.",
  },
  validate(q) {
    const sessions_day = Number(q?.sessions_day);
    if (!Number.isInteger(sessions_day) || sessions_day < 0) return { ok: false, error: "SESSIONS_DAY_INVALID (integer >= 0)" };
    const minutes_per_session = Number(q?.minutes_per_session);
    if (!Number.isFinite(minutes_per_session) || minutes_per_session < 0) return { ok: false, error: "MINUTES_PER_SESSION_INVALID (number >= 0)" };
    const infra_usd_minute = Number(q?.infra_usd_minute);
    if (!Number.isFinite(infra_usd_minute) || infra_usd_minute < 0) return { ok: false, error: "INFRA_USD_MINUTE_INVALID (number >= 0)" };
    const fail_rate_pct = Number(q?.fail_rate_pct);
    if (!Number.isFinite(fail_rate_pct) || fail_rate_pct < 0 || fail_rate_pct > 100) return { ok: false, error: "FAIL_RATE_PCT_INVALID (number 0-100)" };
    const takeover_minutes_per_fail = Number(q?.takeover_minutes_per_fail);
    if (!Number.isFinite(takeover_minutes_per_fail) || takeover_minutes_per_fail < 0) return { ok: false, error: "TAKEOVER_MINUTES_PER_FAIL_INVALID (number >= 0)" };
    const ops_usd_hour = Number(q?.ops_usd_hour);
    if (!Number.isFinite(ops_usd_hour) || ops_usd_hour < 0) return { ok: false, error: "OPS_USD_HOUR_INVALID (number >= 0)" };
    return {
      ok: true,
      value: {
        sessions_day,
        minutes_per_session,
        infra_usd_minute,
        fail_rate_pct,
        takeover_minutes_per_fail,
        ops_usd_hour,
      },
    };
  },
  run(v) {
    const check = browserAgentCostTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return browserAgentCost(check.value);
  },
};

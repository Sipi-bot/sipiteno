// x402-session-replay-cost: session-replay analog (Hotjar/LogRocket) - recording
// every session is the expensive default: price the capture fee per 1k sessions
// plus steady-state storage carry at your retention window, compare against
// recording 100% of sessions, and return sample_replays / shorten_retention / record_ok.

const round2 = (n) => Math.round(n * 100) / 100;

function costAt(sessions_per_month, recorded_pct, cost_per_1k_sessions_usd, retention_months, storage_per_session_mb, storage_price_per_gb_usd) {
  const recorded_sessions = Math.round(sessions_per_month * (recorded_pct / 100));
  const capture_cost_usd = round2((recorded_sessions / 1000) * cost_per_1k_sessions_usd);
  const storage_gb = round2(((recorded_sessions * storage_per_session_mb) / 1024) * retention_months);
  const storage_carry_usd = round2(storage_gb * storage_price_per_gb_usd);
  const total_monthly_usd = round2(capture_cost_usd + storage_carry_usd);
  return { recorded_sessions, capture_cost_usd, storage_gb, storage_carry_usd, total_monthly_usd };
}

export function sessionReplayCost(v = {}) {
  const numOr = (x, d) => { const n = x === undefined || x === "" ? NaN : Number(x); return Number.isFinite(n) ? n : d; };
  const sessions_per_month = numOr(v.sessions_per_month, 0);
  const recorded_pct = numOr(v.recorded_pct, 0);
  const cost_per_1k_sessions_usd = numOr(v.cost_per_1k_sessions_usd, 0);
  const retention_months = numOr(v.retention_months, 0);
  const storage_per_session_mb = numOr(v.storage_per_session_mb, 2);
  const storage_price_per_gb_usd = numOr(v.storage_price_per_gb_usd, 0.023);
  const cur = costAt(sessions_per_month, recorded_pct, cost_per_1k_sessions_usd, retention_months, storage_per_session_mb, storage_price_per_gb_usd);
  const full = costAt(sessions_per_month, 100, cost_per_1k_sessions_usd, retention_months, storage_per_session_mb, storage_price_per_gb_usd);
  const sampled_saving_pct = full.total_monthly_usd > 0 ? round2(100 - (cur.total_monthly_usd / full.total_monthly_usd) * 100) : 0;
  let verdict;
  if (recorded_pct >= 90 && cur.total_monthly_usd > 100) verdict = "sample_replays";
  else if (retention_months > 6 && cur.storage_carry_usd > 50) verdict = "shorten_retention";
  else verdict = "record_ok";
  const copy = {
    sample_replays: {
      money_note: `session replay: recording ${recorded_pct}% of traffic is the expensive default - sample the replays that matter and the capture bill drops overnight`,
      headline: `sample_replays: ${recorded_pct}% recorded costs ${cur.total_monthly_usd.toFixed(2)} USD/mo - full capture would be ${full.total_monthly_usd.toFixed(2)}`,
      action: "cap recording at 25-50% of sessions or trigger on rage-clicks and funnel steps; most sessions teach you nothing",
    },
    shorten_retention: {
      money_note: `session replay: capture is fine but ${retention_months} months of storage carry is dead weight - ${cur.storage_carry_usd.toFixed(2)} USD/mo to keep footage nobody watches`,
      headline: `shorten_retention: ${cur.storage_carry_usd.toFixed(2)} USD/mo just to keep replays ${retention_months} months - old footage is the bill`,
      action: "drop retention to 90 days or less; nobody closes a deal rewatching a 6-month-old replay",
    },
    record_ok: {
      money_note: `session replay: capture and storage cost ${cur.total_monthly_usd.toFixed(2)} USD/mo at this volume - insight per dollar is still positive`,
      headline: `record_ok: ${cur.total_monthly_usd.toFixed(2)} USD/mo to record ${v.recorded_pct}% of sessions - priced sanely`,
      action: "keep recording; revisit the bill only when sessions grow past the next pricing tier",
    },
  };
  return {
    verdict,
    recorded_sessions: cur.recorded_sessions,
    capture_cost_usd: cur.capture_cost_usd,
    storage_gb: cur.storage_gb,
    storage_carry_usd: cur.storage_carry_usd,
    total_monthly_usd: cur.total_monthly_usd,
    full_capture_alternative_usd: full.total_monthly_usd,
    sampled_saving_pct,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

export const sessionReplayCostTool = {
  slug: "x402-session-replay-cost",
  path: "/api/x402/x402-session-replay-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Session Replay Cost",
  tags: ["agent-tools", "product-analytics", "cost"],
  description:
    "x402-session-replay-cost: What does recording every user session cost? Prices the capture fee per 1k sessions plus storage carry at your retention window, compares against recording 100%, returns sample_replays / shorten_retention / record_ok. Deterministic math, $0.002 on Base. Params: sessions_per_month= (required), recorded_pct= (required, 0-100), cost_per_1k_sessions_usd= (required), retention_months= (required, 1-36), storage_per_session_mb=, storage_price_per_gb_usd=.",
  params: {
    sessions_per_month: { description: "sessions recorded per month, required" },
    recorded_pct: { description: "percent of sessions recorded, 0-100, required" },
    cost_per_1k_sessions_usd: { description: "capture cost per 1k recorded sessions, required" },
    retention_months: { description: "replay retention window in months, 1-36, required" },
    storage_per_session_mb: { description: "storage per recorded session in MB, default 2" },
    storage_price_per_gb_usd: { description: "object storage price per GB-month, default 0.023" },
  },
  required: ["sessions_per_month", "recorded_pct", "cost_per_1k_sessions_usd", "retention_months"],
  exampleQuery: {
    sessions_per_month: "400000",
    recorded_pct: "95",
    cost_per_1k_sessions_usd: "0.5",
    retention_months: "12",
  },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, recorded_sessions: { type: "number" }, capture_cost_usd: { type: "number" }, storage_gb: { type: "number" }, storage_carry_usd: { type: "number" }, total_monthly_usd: { type: "number" }, full_capture_alternative_usd: { type: "number" }, sampled_saving_pct: { type: "number" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "recorded_sessions", "capture_cost_usd", "storage_gb", "storage_carry_usd", "total_monthly_usd", "full_capture_alternative_usd", "sampled_saving_pct"] },
  outputExample: {
    "verdict": "sample_replays",
    "recorded_sessions": 380000,
    "capture_cost_usd": 190,
    "storage_gb": 8906.25,
    "storage_carry_usd": 204.84,
    "total_monthly_usd": 394.84,
    "full_capture_alternative_usd": 415.63,
    "sampled_saving_pct": 5,
    "money_note": "session replay: recording 95% of traffic is the expensive default - sample the replays that matter and the capture bill drops overnight",
    "headline": "sample_replays: 95% recorded costs 394.84 USD/mo - full capture would be 415.63",
    "action": "cap recording at 25-50% of sessions or trigger on rage-clicks and funnel steps; most sessions teach you nothing"
  },
  validate(q) {
    const sessions_per_month = Number(q?.sessions_per_month);
    if (!Number.isInteger(sessions_per_month) || sessions_per_month < 100) return { ok: false, error: "SESSIONS_PER_MONTH_INVALID (integer >= 100)" };
    const recorded_pct = Number(q.recorded_pct);
    if (!Number.isFinite(recorded_pct) || recorded_pct < 0 || recorded_pct > 100) return { ok: false, error: "RECORDED_PCT_INVALID (number 0..100)" };
    const cost_per_1k_sessions_usd = Number(q.cost_per_1k_sessions_usd);
    if (!Number.isFinite(cost_per_1k_sessions_usd) || cost_per_1k_sessions_usd <= 0) return { ok: false, error: "COST_PER_1K_SESSIONS_USD_INVALID (positive number)" };
    const retention_months = Number(q.retention_months);
    if (!Number.isInteger(retention_months) || retention_months < 1 || retention_months > 36) return { ok: false, error: "RETENTION_MONTHS_INVALID (integer 1..36)" };
    const storage_per_session_mb = q.storage_per_session_mb !== undefined && q.storage_per_session_mb !== "" ? Number(q.storage_per_session_mb) : 2;
    if (!Number.isFinite(storage_per_session_mb) || storage_per_session_mb < 0) return { ok: false, error: "STORAGE_PER_SESSION_MB_INVALID (number >= 0)" };
    const storage_price_per_gb_usd = q.storage_price_per_gb_usd !== undefined && q.storage_price_per_gb_usd !== "" ? Number(q.storage_price_per_gb_usd) : 0.023;
    if (!Number.isFinite(storage_price_per_gb_usd) || storage_price_per_gb_usd < 0) return { ok: false, error: "STORAGE_PRICE_PER_GB_USD_INVALID (number >= 0)" };
    return { ok: true, value: { sessions_per_month, recorded_pct, cost_per_1k_sessions_usd, retention_months, storage_per_session_mb, storage_price_per_gb_usd } };
  },
  async run(v) {
    return sessionReplayCost(v);
  },
};

export default sessionReplayCostTool;

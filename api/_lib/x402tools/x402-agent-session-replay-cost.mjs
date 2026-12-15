// x402-agent-session-replay-cost: Hotjar analog for agentic economy - what
// does recording sessions nobody watches cost? Sessions x capture rate x
// per-session price plus storage, returning sample_replays / trim_retention /
// replay_healthy.

const round2 = (n) => Math.round(n * 100) / 100;

function sessionReplayCost(v) {
  const captured_sessions = Math.round(v.sessions_monthly * (v.capture_pct / 100));
  const replay_cost_usd = round2(captured_sessions * v.per_session_usd);
  const storage_cost_usd = round2(v.storage_gb * 0.021 * v.retention_months);
  const total_monthly_usd = round2(replay_cost_usd + storage_cost_usd);
  const unwatched_waste_usd = round2(replay_cost_usd * (1 - v.watched_pct / 100));
  let verdict;
  if (v.capture_pct > 40) verdict = "sample_replays";
  else if (v.watched_pct < 20) verdict = "sample_replays";
  else if (v.retention_months > 6) verdict = "trim_retention";
  else verdict = "replay_healthy";
  const copy = {
    sample_replays: {
      money_note: "session replay: recordings nobody opens are storage with a story attached - capture a sample instead of everything",
      action: "drop capture to 10-20 percent with error and rage-click triggers, keep full capture only on funnels that convert",
    },
    trim_retention: {
      money_note: "session replay: retention past 6 months rarely gets rewatched and bills storage every month",
      action: "cut retention to 90 days and export only the clips a report actually cites",
    },
    replay_healthy: {
      money_note: "session replay: capture, watch rate and retention are all in a sane band",
      action: "no action needed; re-check when traffic doubles",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month on ${captured_sessions.toLocaleString("en-US")} recorded sessions (${unwatched_waste_usd.toFixed(2)} unwatched waste)`;
  return {
    captured_sessions,
    replay_cost_usd,
    storage_cost_usd,
    total_monthly_usd,
    unwatched_waste_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const sessionReplayCostTool = {
  slug: "x402-agent-session-replay-cost",
  path: "/api/x402/x402-agent-session-replay-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Session Replay Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-agent-session-replay-cost: what does recording sessions nobody watches cost? Sessions x capture rate x per-session price plus storage, returning sample_replays / trim_retention / replay_healthy. Params: sessions_monthly= (required), capture_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    sessions_monthly: { description: "website sessions per month, required" },
    capture_pct: { description: "percent of sessions recorded, default 25" },
    per_session_usd: { description: "vendor price per recorded session USD, default 0.01" },
    storage_gb: { description: "replay storage in GB, default 50" },
    retention_months: { description: "retention in months, default 3" },
    watched_pct: { description: "percent of recordings actually watched, default 15" },
  },
  required: ["sessions_monthly"],
  exampleQuery: {
    sessions_monthly: "200000",
    capture_pct: "25",
  },
  outputSchema: { type: "object", properties: { captured_sessions: { type: "integer" }, replay_cost_usd: { type: "number" }, storage_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, unwatched_waste_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd"] },
  outputExample: {
    captured_sessions: 50000,
    replay_cost_usd: 500,
    storage_cost_usd: 3.15,
    total_monthly_usd: 503.15,
    unwatched_waste_usd: 425,
    verdict: "sample_replays",
    money_note: "session replay: recordings nobody opens are storage with a story attached - capture a sample instead of everything",
    headline: "sample_replays: 503.15 USD/month on 50,000 recorded sessions (425.00 unwatched waste)",
    action: "drop capture to 10-20 percent with error and rage-click triggers, keep full capture only on funnels that convert",
  },
  validate(q) {
    const sessions_monthly = Number(q?.sessions_monthly);
    if (!Number.isFinite(sessions_monthly) || sessions_monthly < 1) return { ok: false, error: "SESSIONS_MONTHLY_INVALID (number >= 1)" };
    const capture_pct = q.capture_pct !== undefined && q.capture_pct !== "" ? Number(q.capture_pct) : 25;
    if (!Number.isFinite(capture_pct) || capture_pct < 0 || capture_pct > 100) return { ok: false, error: "CAPTURE_PCT_INVALID (number 0-100)" };
    const per_session_usd = q.per_session_usd !== undefined && q.per_session_usd !== "" ? Number(q.per_session_usd) : 0.01;
    if (!Number.isFinite(per_session_usd) || per_session_usd <= 0) return { ok: false, error: "PER_SESSION_USD_INVALID (positive number)" };
    const storage_gb = q.storage_gb !== undefined && q.storage_gb !== "" ? Number(q.storage_gb) : 50;
    if (!Number.isFinite(storage_gb) || storage_gb < 0) return { ok: false, error: "STORAGE_GB_INVALID (number >= 0)" };
    const retention_months = q.retention_months !== undefined && q.retention_months !== "" ? Number(q.retention_months) : 3;
    if (!Number.isFinite(retention_months) || retention_months < 1) return { ok: false, error: "RETENTION_MONTHS_INVALID (integer >= 1)" };
    const watched_pct = q.watched_pct !== undefined && q.watched_pct !== "" ? Number(q.watched_pct) : 15;
    if (!Number.isFinite(watched_pct) || watched_pct < 0 || watched_pct > 100) return { ok: false, error: "WATCHED_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { sessions_monthly, capture_pct, per_session_usd, storage_gb, retention_months, watched_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return sessionReplayCost(w.value);
  },
};

export default sessionReplayCostTool;

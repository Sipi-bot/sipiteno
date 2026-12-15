// x402-agent-web-bot-auth-cost: what does missing verified bot identity cost
// an API seller? Readiness score out of 5 flags plus missed agent traffic,
// returning add_web_bot_auth / add_machine_signs / identity_ready.

const round4 = (n) => Math.round(n * 10000) / 10000;

function webBotAuth(v) {
  const flags = [v.has_manifest, v.has_openapi, v.has_llms_txt, v.has_preview, v.has_web_bot_auth];
  const score = flags.filter(Boolean).length;
  const missed_calls = Math.floor(v.agent_calls_monthly * (1 - score / 5) * (v.conv_pct / 100));
  const missed_revenue_usd = round4(missed_calls * v.price_usd);
  let verdict;
  if (score === 5) verdict = "identity_ready";
  else if (!v.has_web_bot_auth && score >= 4) verdict = "add_web_bot_auth";
  else if (!v.has_preview || !v.has_manifest) verdict = "add_machine_signs";
  else verdict = "add_web_bot_auth";
  const copy = {
    identity_ready: {
      money_note: "identity: all five machine signs are live - verified crawlers and trust-scored agents can find and pay you without a human",
      action: "no action needed; re-verify after any domain or infra change",
    },
    add_web_bot_auth: {
      money_note: "identity: your endpoint answers machines but cannot prove who it is - trust-filtering agents skip unverifiable sellers first",
      action: "publish Web Bot Auth keys for the domain and re-run this check - it is the last missing sign",
    },
    add_machine_signs: {
      money_note: "identity: agents discover sellers by machine signs - a missing manifest or preview makes you invisible before identity even matters",
      action: "publish the x402 manifest and a free preview endpoint first, then layer Web Bot Auth on top",
    },
  };
  const headline = `${verdict}: readiness ${score}/5 - missing ${missed_calls} agent calls per month (${missed_revenue_usd} USD)`;
  return {
    readiness_score: score,
    missed_calls_monthly: missed_calls,
    missed_revenue_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const webBotAuthTool = {
  slug: "x402-agent-web-bot-auth-cost",
  path: "/api/x402/x402-agent-web-bot-auth-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Web Bot Auth Cost",
  tags: ["agent-tools", "identity", "trust"],
  description:
    "x402-agent-web-bot-auth-cost: what does missing verified bot identity cost an API seller? Readiness score out of 5 flags (manifest, openapi, llms.txt, preview, web bot auth) plus missed agent traffic value, returning add_web_bot_auth / add_machine_signs / identity_ready. Params: agent_calls_monthly= (required), flags as 1/0. Deterministic math, no account, $0.002 on Base.",
  params: {
    agent_calls_monthly: { description: "estimated agent traffic per month, required" },
    price_usd: { description: "your price per call USD, default 0.002" },
    conv_pct: { description: "percent of agent traffic that would convert, default 2" },
    has_manifest: { description: "1 if x402 manifest is published, default 1" },
    has_openapi: { description: "1 if openapi.json is published, default 1" },
    has_llms_txt: { description: "1 if llms.txt is published, default 1" },
    has_preview: { description: "1 if free preview endpoints exist, default 1" },
    has_web_bot_auth: { description: "1 if Web Bot Auth is configured, default 0" },
  },
  required: ["agent_calls_monthly"],
  exampleQuery: {
    agent_calls_monthly: "5000",
    has_web_bot_auth: "0",
  },
  outputSchema: { type: "object", properties: { readiness_score: { type: "number" }, missed_calls_monthly: { type: "number" }, missed_revenue_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "readiness_score"] },
  outputExample: {
    readiness_score: 4,
    missed_calls_monthly: 19,
    missed_revenue_usd: 0.038,
    verdict: "add_web_bot_auth",
    money_note: "identity: your endpoint answers machines but cannot prove who it is - trust-filtering agents skip unverifiable sellers first",
    headline: "add_web_bot_auth: readiness 4/5 - missing 19 agent calls per month (0.038 USD)",
    action: "publish Web Bot Auth keys for the domain and re-run this check - it is the last missing sign",
  },
  validate(q) {
    const agent_calls_monthly = Number(q?.agent_calls_monthly);
    if (!Number.isFinite(agent_calls_monthly) || agent_calls_monthly < 1) return { ok: false, error: "AGENT_CALLS_MONTHLY_INVALID (number >= 1)" };
    const price_usd = q.price_usd !== undefined && q.price_usd !== "" ? Number(q.price_usd) : 0.002;
    if (!Number.isFinite(price_usd) || price_usd <= 0) return { ok: false, error: "PRICE_USD_INVALID (positive number)" };
    const conv_pct = q.conv_pct !== undefined && q.conv_pct !== "" ? Number(q.conv_pct) : 2;
    if (!Number.isFinite(conv_pct) || conv_pct < 0 || conv_pct > 100) return { ok: false, error: "CONV_PCT_INVALID (number 0-100)" };
    const flag = (name, dflt) => {
      const raw = q[name] !== undefined && q[name] !== "" ? Number(q[name]) : dflt;
      return raw === 1;
    };
    const value = {
      agent_calls_monthly,
      price_usd,
      conv_pct,
      has_manifest: flag("has_manifest", 1),
      has_openapi: flag("has_openapi", 1),
      has_llms_txt: flag("has_llms_txt", 1),
      has_preview: flag("has_preview", 1),
      has_web_bot_auth: flag("has_web_bot_auth", 0),
    };
    return { ok: true, value };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return webBotAuth(w.value);
  },
};

export default webBotAuthTool;

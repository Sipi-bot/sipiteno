// x402-agent-lambda-cost: serverless compute analog for agentic economy - what
// does one lambda actually cost with over-provisioned memory? Invocations x
// GB-seconds with right-sizing savings, returning right_size_memory /
// trim_duration / lambda_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function lambdaCost(v) {
  const compute_cost_usd = round2(v.invocations_monthly * (v.avg_duration_ms / 1000) * (v.memory_mb / 1024) * 0.0000166667);
  const requests_cost_usd = round2((v.invocations_monthly / 1_000_000) * 0.2);
  const total_monthly_usd = round2(compute_cost_usd + requests_cost_usd);
  const potential_savings_usd = round2(compute_cost_usd * (1 - v.memory_used_pct / 100));
  let verdict;
  if (v.memory_used_pct < 50) verdict = "right_size_memory";
  else if (v.avg_duration_ms > 1000) verdict = "trim_duration";
  else verdict = "lambda_healthy";
  const copy = {
    right_size_memory: {
      money_note: "serverless: the function burns GB-seconds on memory it never touches - half the compute bill is headroom",
      action: "step memory down to the used size and re-run the p95 latency check before shipping",
    },
    trim_duration: {
      money_note: "serverless: average duration past a second - cold deps and chatty loops bill by the millisecond",
      action: "bundle dependencies tighter and move any retry loop out of the request path",
    },
    lambda_healthy: {
      money_note: "serverless: memory fit and duration are in a sane band",
      action: "no action needed; re-check when traffic doubles",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month on ${v.invocations_monthly.toLocaleString("en-US")} invocations (${v.memory_mb} MB at ${v.memory_used_pct} percent used, up to ${potential_savings_usd.toFixed(2)} right-sizing savings)`;
  return {
    compute_cost_usd,
    requests_cost_usd,
    total_monthly_usd,
    potential_savings_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const lambdaCostTool = {
  slug: "x402-agent-lambda-cost",
  path: "/api/x402/x402-agent-lambda-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Lambda Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-agent-lambda-cost: what does one serverless function really cost with over-provisioned memory? Invocations x GB-seconds plus requests, returning right_size_memory / trim_duration / lambda_healthy. Params: invocations_monthly= (required), memory_mb=, avg_duration_ms=, memory_used_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    invocations_monthly: { description: "function invocations per month, required" },
    memory_mb: { description: "configured memory in MB, default 1024" },
    avg_duration_ms: { description: "average duration in ms, default 300" },
    memory_used_pct: { description: "percent of memory actually used 0-100, default 40" },
  },
  required: ["invocations_monthly"],
  exampleQuery: {
    invocations_monthly: "5000000",
    memory_mb: "1024",
    avg_duration_ms: "300",
    memory_used_pct: "40",
  },
  outputSchema: { type: "object", properties: { compute_cost_usd: { type: "number" }, requests_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, potential_savings_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "potential_savings_usd"] },
  outputExample: {
    compute_cost_usd: 25,
    requests_cost_usd: 1,
    total_monthly_usd: 26,
    potential_savings_usd: 15,
    verdict: "right_size_memory",
    money_note: "serverless: the function burns GB-seconds on memory it never touches - half the compute bill is headroom",
    headline: "right_size_memory: 26.00 USD/month on 5,000,000 invocations (1024 MB at 40 percent used, up to 15.00 right-sizing savings)",
    action: "step memory down to the used size and re-run the p95 latency check before shipping",
  },
  validate(q) {
    const invocations_monthly = Number(q?.invocations_monthly);
    if (!Number.isInteger(invocations_monthly) || invocations_monthly < 1) return { ok: false, error: "INVOCATIONS_MONTHLY_INVALID (integer >= 1)" };
    const memory_mb = q.memory_mb !== undefined && q.memory_mb !== "" ? Number(q.memory_mb) : 1024;
    if (!Number.isFinite(memory_mb) || memory_mb < 128 || memory_mb > 10240) return { ok: false, error: "MEMORY_MB_INVALID (number 128..10240)" };
    const avg_duration_ms = q.avg_duration_ms !== undefined && q.avg_duration_ms !== "" ? Number(q.avg_duration_ms) : 300;
    if (!Number.isFinite(avg_duration_ms) || avg_duration_ms <= 0) return { ok: false, error: "AVG_DURATION_MS_INVALID (positive number)" };
    const memory_used_pct = q.memory_used_pct !== undefined && q.memory_used_pct !== "" ? Number(q.memory_used_pct) : 40;
    if (!Number.isFinite(memory_used_pct) || memory_used_pct < 0 || memory_used_pct > 100) return { ok: false, error: "MEMORY_USED_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { invocations_monthly, memory_mb, avg_duration_ms, memory_used_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return lambdaCost(w.value);
  },
};

export default lambdaCostTool;

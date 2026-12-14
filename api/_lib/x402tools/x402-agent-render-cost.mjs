// x402-agent-render-cost: GPU-render-farm bill analog for agentic economy -
// what does the render pipeline cost per finished frame-minute? GPU hours x
// price with idle-node burn and spot savings, returning kill_idle_nodes /
// switch_spot / render_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function renderCost(v) {
  const compute_cost_usd = round2(v.render_hours_per_month * v.gpu_price_per_hour_usd);
  const idle_waste_usd = round2(compute_cost_usd * (v.idle_gpu_pct / 100));
  const spot_savings_usd = round2((compute_cost_usd - idle_waste_usd) * (v.spot_discount_pct / 100));
  const optimized_usd = round2(compute_cost_usd - spot_savings_usd);
  const per_hour_effective_usd = round2(optimized_usd / v.render_hours_per_month);
  let verdict;
  if (v.idle_gpu_pct >= 30) verdict = "kill_idle_nodes";
  else if (v.spot_discount_pct >= 50) verdict = "switch_spot";
  else verdict = "render_healthy";
  const copy = {
    kill_idle_nodes: {
      money_note: "render: a third or more of paid GPU hours idle - nodes sit warm between jobs",
      action: "auto-terminate idle nodes after 15 minutes and queue jobs densely before scaling out",
    },
    switch_spot: {
      money_note: "render: spot capacity would cut the farm bill materially - interruptible renders fit batch jobs",
      action: "move batch renders to spot instances with checkpoint-resume and keep on-demand only for deadline work",
    },
    render_healthy: {
      money_note: "render: utilization and instance mix are healthy",
      action: "no action needed; re-check when the pipeline changes",
    },
  };
  const headline = `${verdict}: ${compute_cost_usd.toFixed(2)} USD/month on ${v.render_hours_per_month} GPU hours (${idle_waste_usd.toFixed(2)} idle burn, ${spot_savings_usd.toFixed(2)} recoverable via spot)`;
  return {
    compute_cost_usd,
    idle_waste_usd,
    spot_savings_usd,
    optimized_usd,
    per_hour_effective_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const renderCostTool = {
  slug: "x402-agent-render-cost",
  path: "/api/x402/x402-agent-render-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Render Cost",
  tags: ["agent-tools", "media", "cost"],
  description:
    "x402-agent-render-cost: what does the GPU render pipeline cost per hour? Render hours x GPU price with idle-node burn and spot savings, returning kill_idle_nodes / switch_spot / render_healthy. Params: render_hours_per_month= (required), gpu_price_per_hour_usd=, idle_gpu_pct=, spot_discount_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    render_hours_per_month: { description: "paid GPU render hours per month, required" },
    gpu_price_per_hour_usd: { description: "on-demand GPU price per hour, default 0.8" },
    idle_gpu_pct: { description: "percent of GPU hours idle 0-100, default 25" },
    spot_discount_pct: { description: "percent discount on spot pricing 0-100, default 60" },
  },
  required: ["render_hours_per_month"],
  exampleQuery: { render_hours_per_month: "500", gpu_price_per_hour_usd: "0.8", idle_gpu_pct: "25", spot_discount_pct: "60" },
  outputSchema: { type: "object", properties: { compute_cost_usd: { type: "number" }, idle_waste_usd: { type: "number" }, spot_savings_usd: { type: "number" }, optimized_usd: { type: "number" }, per_hour_effective_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "compute_cost_usd", "spot_savings_usd"] },
  outputExample: {
    compute_cost_usd: 400,
    idle_waste_usd: 100,
    spot_savings_usd: 180,
    optimized_usd: 220,
    per_hour_effective_usd: 0.44,
    verdict: "switch_spot",
    money_note: "render: spot capacity would cut the farm bill materially - interruptible renders fit batch jobs",
    headline: "switch_spot: 400.00 USD/month on 500 GPU hours (100.00 idle burn, 180.00 recoverable via spot)",
    action: "move batch renders to spot instances with checkpoint-resume and keep on-demand only for deadline work",
  },
  validate(q) {
    const render_hours_per_month = Number(q?.render_hours_per_month);
    if (!Number.isInteger(render_hours_per_month) || render_hours_per_month < 1) return { ok: false, error: "RENDER_HOURS_PER_MONTH_INVALID (integer >= 1)" };
    const gpu_price_per_hour_usd = q.gpu_price_per_hour_usd !== undefined && q.gpu_price_per_hour_usd !== "" ? Number(q.gpu_price_per_hour_usd) : 0.8;
    if (!Number.isFinite(gpu_price_per_hour_usd) || gpu_price_per_hour_usd <= 0) return { ok: false, error: "GPU_PRICE_PER_HOUR_USD_INVALID (positive number)" };
    const idle_gpu_pct = q.idle_gpu_pct !== undefined && q.idle_gpu_pct !== "" ? Number(q.idle_gpu_pct) : 25;
    if (!Number.isFinite(idle_gpu_pct) || idle_gpu_pct < 0 || idle_gpu_pct > 100) return { ok: false, error: "IDLE_GPU_PCT_INVALID (number 0-100)" };
    const spot_discount_pct = q.spot_discount_pct !== undefined && q.spot_discount_pct !== "" ? Number(q.spot_discount_pct) : 60;
    if (!Number.isFinite(spot_discount_pct) || spot_discount_pct < 0 || spot_discount_pct > 100) return { ok: false, error: "SPOT_DISCOUNT_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { render_hours_per_month, gpu_price_per_hour_usd, idle_gpu_pct, spot_discount_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return renderCost(w.value);
  },
};

export default renderCostTool;

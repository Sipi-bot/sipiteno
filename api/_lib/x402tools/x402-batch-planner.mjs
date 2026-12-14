// x402-batch-planner: split agent work into batches that fit the
// limit. Given item count, per-batch cap and optional per-batch
// delay, it returns the batch count, the exact batch boundaries,
// the run duration and the first batch to send. Offline
// arithmetic. Send total=, batch_size=, delay_s= (optional).
// $0.002 USDC on Base.
// Preview at /api/x402/x402-batch-planner-preview.

export const batchPlannerTool = {
  slug: "x402-batch-planner",
  path: "/api/x402/x402-batch-planner",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Batch Planner",
  tags: ["agents", "scheduling", "throughput"],
  description:
    "Batch planner for agent workloads: split a total item count into batches under a size cap with optional inter-batch delay, and get batch count, boundaries, run duration and the first batch range. Offline arithmetic. Send total=, batch_size=, delay_s=. $0.002 USDC on Base. Preview at /api/x402/x402-batch-planner-preview.",
  params: {
    total: { description: "total items to process" },
    batch_size: { description: "max items per batch" },
    delay_s: { description: "delay between batches in seconds, default 0" },
  },
  required: ["total", "batch_size"],
  exampleQuery: { total: "1000", batch_size: "50", delay_s: "2" },
  outputSchema: { type: "object", properties: { batches: { type: "number" }, "total": { "type": "number" }, "batch_size": { "type": "number" }, "delay_s": { "type": "number" }, "first_batch": { "type": "object" }, "last_batch": { "type": "object" }, "run_seconds": { "type": "number" }, "run_human": { "type": "string" }, "action": { "type": "string" }, "money_note": { "type": "string" } } },
  outputExample: {
      "total": 1000,
      "batch_size": 50,
      "batches": 20,
      "delay_s": 2,
      "first_batch": {
        "from": 1,
        "to": 50,
        "count": 50
      },
      "last_batch": {
        "from": 951,
        "to": 1000,
        "count": 50
      },
      "run_seconds": 38,
      "run_human": "38s",
      "action": "send batch 1 (items 1-50) now, then one batch every 2s until batch 20",
      "money_note": "the 2s delay alone costs 38s of wall time across 20 batches; raise batch_size if the endpoint allows it"
    },
  validate(q) {
    const num = (v, d, lo, hi) => {
      const n = Number(v);
      if (!Number.isFinite(n) || n < lo || n > hi) return d;
      return n;
    };
    if (q?.total === undefined && q?.batch_size === undefined) return { ok: false, error: "total_and_batch_size_required" };
    return { ok: true, value: {
      total: Math.max(0, Math.floor(num(q?.total, 0, 0, 100000000))),
      batch_size: Math.max(1, Math.floor(num(q?.batch_size, 1, 1, 10000000))),
      delay_s: Math.max(0, num(q?.delay_s, 0, 0, 86400)),
    } };
  },
  async run(v) {
    const batches = Math.ceil(v.total / v.batch_size);
    const run_s = Math.round((batches > 1 ? (batches - 1) * v.delay_s : 0) * 100) / 100;
    const hur = (s) => s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
    const last = v.total ? (batches - 1) * v.batch_size + 1 : 0;
    return { ok: true, result: {
      total: v.total,
      batch_size: v.batch_size,
      batches,
      delay_s: v.delay_s,
      first_batch: v.total ? { from: 1, to: Math.min(v.batch_size, v.total), count: Math.min(v.batch_size, v.total) } : null,
      last_batch: v.total ? { from: last, to: v.total, count: v.total - last + 1 } : null,
      run_seconds: run_s,
      run_human: hur(run_s),
      action: batches === 0
        ? "nothing to process"
        : batches === 1
          ? `fits in one batch of ${v.total}`
          : `send batch 1 (items 1-${Math.min(v.batch_size, v.total)}) now, then one batch every ${v.delay_s ? `${v.delay_s}s` : "call cycle"} until batch ${batches}`,
      money_note: v.delay_s > 0 && batches > 1
        ? `the ${v.delay_s}s delay alone costs ${hur(run_s)} of wall time across ${batches} batches; raise batch_size if the endpoint allows it`
        : `larger batches cut round trips: doubling batch_size would make ${Math.ceil(v.total / (v.batch_size * 2))} batches instead of ${batches}`,
    } };
  },
};

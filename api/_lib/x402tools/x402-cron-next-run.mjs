// x402-cron-next-run: given a cron expression and a start time,
// compute the next run times, offline. Scheduling agents, queue
// builders and ops scripts pass cron strings like "*/15 9-17 * *
// 1-5". Send cron= plus optional from= (ISO datetime, default
// now) and count= (default 5, max 50) to get each occurrence as
// ISO UTC with the matched fields echoed back. Standard 5-field
// syntax: minute, hour, day-of-month, month, day-of-week
// (0 or 7 is Sunday), supporting *, */n, ranges and lists.
// No network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-cron-next-run-preview.

export const cronNextRunTool = {
  slug: "x402-cron-next-run",
  path: "/api/x402/x402-cron-next-run",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Cron Next Run",
  tags: ["automation", "data"],
  description:
    "x402-cron-next-run Given a cron expression and a start time, compute the next run times, offline. Scheduling agents, queue builders and ops scripts pass cron strings like */15 9-17 * * 1-5. Send cron= plus optional from= (ISO datetime, default now) and count= (default 5, max 50) to get each occurrence as ISO UTC with matched fields echoed. Standard 5-field syntax: minute, hour, day-of-month, month, day-of-week (0 or 7 is Sunday), with *, ranges, lists and steps. No network, determ $0.002/call.",
  params: {
    cron: { description: "5-field cron expression", example: "*/15 9-17 * * 1-5" },
    from: { description: "ISO datetime to search from (optional)", example: "2026-12-11T09:00:00Z" },
    count: { description: "How many occurrences (default 5, max 50)", example: "5" },
  },
  required: ["cron"],
  exampleQuery: { cron: "*/15 9-17 * * 1-5" },
  outputSchema: { type: "object", properties: { cron: { type: "string" }, next: { type: "array" }, count: { type: "number" } }, required: ["cron", "next", "count"] },
  outputExample: {
      "cron": "*/15 9-17 * * 1-5",
      "next": [
        "2026-12-14T12:30:00Z",
        "2026-12-14T12:45:00Z",
        "2026-12-14T13:00:00Z",
        "2026-12-14T13:15:00Z",
        "2026-12-14T13:30:00Z"
      ],
      "count": 5
    },
  validate(q) {
    const cron = String(q?.cron ?? "").trim();
    if (!cron) return { ok: false, error: "missing_cron" };
    const fields = cron.split(/\s+/);
    if (fields.length !== 5) return { ok: false, error: "need_5_fields" };
    if (q?.from && isNaN(Date.parse(String(q.from)))) return { ok: false, error: "bad_from" };
    const count = Math.min(50, Math.max(1, parseInt(q?.count ?? 5, 10) || 5));
    if (isNaN(Date.parse(String(q?.from)))) { if (q?.from) return { ok: false, error: "bad_from" }; }
    return { ok: true, value: { cron, from: q?.from ? String(q.from) : null, count } };
  },
  async run(v) {
    const parseField = (f, min, max) => {
      const out = new Set();
      for (const part of f.split(",")) {
        const [range, stepStr] = part.split("/");
        const step = stepStr ? parseInt(stepStr, 10) : 1;
        if (!step || step < 1) throw new Error("bad_step");
        let lo, hi;
        if (range === "*") { lo = min; hi = max; }
        else if (range.includes("-")) { const [a, b] = range.split("-").map((x) => parseInt(x, 10)); if (isNaN(a) || isNaN(b)) throw new Error("bad_range"); lo = a; hi = b; }
        else { lo = hi = parseInt(range, 10); if (isNaN(lo)) throw new Error("bad_value"); }
        if (min === 0 && max === 6) { if (lo === 7) lo = 0; if (hi === 7) hi = 0; } // Sunday as 7
        if (lo < min || hi > max || lo > hi) throw new Error("range_out_of_bounds");
        for (let x = lo; x <= hi; x += step) out.add(x % (max === 6 ? 7 : 1000));
      }
      return out;
    };
    const [mi, hh, dom, mon, dow] = v.cron.split(/\s+/);
    let mins, hours, doms, months, dows;
    try {
      mins = parseField(mi, 0, 59);
      hours = parseField(hh, 0, 23);
      doms = parseField(dom, 1, 31);
      months = parseField(mon, 1, 12);
      dows = parseField(dow, 0, 6);
    } catch { return { ok: false, result: { error: "bad_expression" } }; }
    const domAll = dom === "*", dowAll = dow === "*";
    const t = v.from ? new Date(v.from) : new Date();
    t.setUTCSeconds(0, 0);
    t.setUTCMinutes(t.getUTCMinutes() + 1);
    const next = [];
    for (let guard = 0; guard < 400000 && next.length < v.count; guard++) {
      if (!months.has(t.getUTCMonth() + 1)) { t.setUTCMonth(t.getUTCMonth()); t.setUTCDate(1); t.setUTCHours(0, 0, 0, 0); t.setTime(t.getTime() + 86400000 * 28); continue; }
      const dayOk = (domAll && dowAll) || (domAll && dows.has(t.getUTCDay())) || (dowAll && doms.has(t.getUTCDate())) || (doms.has(t.getUTCDate()) && dows.has(t.getUTCDay()));
      if (!dayOk) { t.setUTCHours(0, 0, 0, 0); t.setTime(t.getTime() + 86400000); continue; }
      if (!hours.has(t.getUTCHours())) { t.setUTCHours(t.getUTCHours(), 0, 0, 0); t.setTime(t.getTime() + 3600000); continue; }
      if (!mins.has(t.getUTCMinutes())) { t.setUTCMinutes(t.getUTCMinutes() + 1); continue; }
      next.push(t.toISOString().replace(".000Z", "Z"));
      t.setUTCMinutes(t.getUTCMinutes() + 1);
    }
    return { ok: true, result: { cron: v.cron, next, count: next.length } };
  },
};

// x402-cron: cron expression parser for agents and devops workflows.
// Turns a 5-field cron expression into a human description and the
// next N run times in any timezone. Fully offline: no upstream,
// never rate-limited. Send cron=*/5 * * * *&count=3&tz=Europe/Kyiv.
// Charged $0.002 USDC on Base. Preview at /api/x402/x402-cron-preview.

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MON_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parseField(f, min, max, names) {
  const out = new Set();
  for (const part of f.split(",")) {
    const stepM = part.match(/^(.+)\/(\d+)$/);
    const step = stepM ? parseInt(stepM[2]) : 1;
    let range = stepM ? stepM[1] : part;
    let lo = min, hi = max;
    if (range !== "*") {
      const rm = range.match(/^(\w+)-(\w+)$/);
      if (rm) {
        const v = (x) => (/^\d+$/.test(x) ? parseInt(x) : names ? names.indexOf(x) : parseInt(x));
        lo = v(rm[1]); hi = v(rm[2]);
        if (lo < min || hi > max) return null;
      } else {
        lo = /^\d+$/.test(range) || !names ? parseInt(range) : names.indexOf(range);
        if (isNaN(lo) || lo < min || lo > max) return null;
        hi = stepM ? max : lo;
      }
    }
    for (let i = lo; i <= hi; i += step) out.add(i);
  }
  return [...out].sort((a, b) => a - b);
}

function describe(c) {
  const parts = [];
  if (c.dow.length === 7 && c.mon.length === 12 && c.dom.length === 31 && c.hrs.length === 24 && c.min.length === 1) parts.push(`every ${c.min[0]} minutes past the hour`);
  else if (c.min.length === 1 && c.hrs.length === 1 && c.dom.length === 31 && c.mon.length === 12 && c.dow.length === 7) parts.push(`daily at ${String(c.hrs[0]).padStart(2, "0")}:${String(c.min[0]).padStart(2, "0")}`);
  else if (c.min.length === 1 && c.hrs.length === 1 && c.dom.length === 31 && c.mon.length === 12) parts.push(`on ${DAY_NAMES[c.dow[0]]} at ${String(c.hrs[0]).padStart(2, "0")}:${String(c.min[0]).padStart(2, "0")}`);
  else if (c.min.length === 1 && c.hrs.length === 1 && c.dow.length === 7 && c.mon.length === 12) parts.push(`on day ${c.dom[0]} of the month at ${String(c.hrs[0]).padStart(2, "0")}:${String(c.min[0]).padStart(2, "0")}`);
  else if (c.min.length === 1 && c.hrs.length === 1) parts.push(`at ${String(c.hrs[0]).padStart(2, "0")}:${String(c.min[0]).padStart(2, "0")} in ${MON_NAMES.length && c.mon.length < 12 ? "months " + c.mon.map(m => MON_NAMES[m - 1]).join(",") : "every month"}`);
  else if (c.hrs.length === 24) parts.push(`every hour at minute ${c.min.join(",")}`);
  else parts.push(`${c.min.length === 1 ? "minute " + c.min[0] : "minutes " + c.min.join(",")} of hours ${c.hrs.join(",")}`);
  if (c.dow.length < 7) parts.push(`(days: ${c.dow.map(d => DAY_NAMES[d]).join(", ")})`);
  return parts.join(" ");
}

function nextRuns(c, count, tz) {
  const runs = [];
  const now = new Date();
  const cur = new Date(now.getTime() + 60000);
  cur.setSeconds(0, 0);
  let guard = 0;
  const fmt = (d) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hour12: false }).format(d);
  while (runs.length < count && guard < 500000) {
    guard++;
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hour12: false }).formatToParts(cur).reduce((a, p) => (a[p.type] = p.value, a), {});
    const mins = parseInt(parts.minute), hrs = parseInt(parts.hour) % 24, dom = parseInt(parts.day), mon = parseInt(parts.month);
    const dowMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const dow = dowMap[parts.weekday];
    const domR = c.dom.length < 31, dowR = c.dow.length < 7;
    const dayOk = domR && dowR ? (c.dom.includes(dom) || c.dow.includes(dow)) : domR ? c.dom.includes(dom) : dowR ? c.dow.includes(dow) : true;
    if (c.min.includes(mins) && c.hrs.includes(hrs) && c.mon.includes(mon) && dayOk) {
      runs.push(fmt(cur));
    }
    cur.setMinutes(cur.getMinutes() + 1);
  }
  return runs;
}

export const cronTool = {
  slug: "x402-cron",
  path: "/api/x402/x402-cron",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Cron",
  tags: ["cron", "scheduler", "devops"],
  description:
    "Parse any 5-field cron expression: human-readable description plus the next N run times in any IANA timezone, fully offline. Send cron=*/5 * * * *&count=3&tz=Europe/Kyiv (URL-encoded). No upstream, never rate-limited. $0.002 USDC on Base. Preview at /api/x402/x402-cron-preview.",
  params: {
    cron: { description: "5-field cron expression" },
    count: { description: "how many next runs (default 3, max 20)" },
    tz: { description: "IANA timezone (default UTC)" },
  },
  required: ["cron"],
  exampleQuery: { cron: "*/15 9-17 * * 1-5", count: "3", tz: "Europe/Kyiv" },
  outputSchema: { type: "object", properties: { description: { type: "string" }, next_runs: { type: "array" }, "cron": { "type": "string" }, "timezone": { "type": "string" } }, required: ["description", "next_runs"] },
  outputExample: {
      "cron": "*/15 9-17 * * 1-5",
      "timezone": "Europe/Kyiv",
      "description": "minutes 0,15,30,45 of hours 9,10,11,12,13,14,15,16,17 (days: Monday, Tuesday, Wednesday, Thursday, Friday)",
      "next_runs": [
        "Mon, 14/12/2026, 14:30",
        "Mon, 14/12/2026, 14:45",
        "Mon, 14/12/2026, 15:00"
      ]
    },
  validate(q) {
    const expr = String(q?.cron ?? "").trim();
    if (!expr) return { ok: false, error: "cron_required" };
    const f = expr.split(/\s+/);
    if (f.length !== 5) return { ok: false, error: "cron_must_have_5_fields" };
    const min = parseField(f[0], 0, 59);
    const hrs = parseField(f[1], 0, 23);
    const dom = parseField(f[2], 1, 31);
    const mon = parseField(f[3], 1, 12, MON_NAMES.map(m => m.toLowerCase()));
    const dow = parseField(f[4], 0, 6, DAY_NAMES.map(d => d.toLowerCase().slice(0, 3)));
    if (!min || !hrs || !dom || !mon || !dow) return { ok: false, error: "invalid_field" };
    let tz = String(q?.tz ?? "UTC").trim() || "UTC";
    try { new Intl.DateTimeFormat("en", { timeZone: tz }); } catch { return { ok: false, error: "bad_timezone" }; }
    const count = Math.min(Math.max(parseInt(q?.count) || 3, 1), 20);
    return { ok: true, value: { cron: { min, hrs, dom, mon, dow, expr }, count, tz } };
  },
  async run(v) {
    const runs = nextRuns(v.cron, v.count, v.tz);
    return { ok: true, result: {
      cron: v.cron.expr, timezone: v.tz,
      description: describe(v.cron),
      next_runs: runs,
    } };
  },
};

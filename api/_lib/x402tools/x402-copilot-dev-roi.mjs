// x402-copilot-dev-roi: before a team buys GitHub Copilot / Cursor seats,
// price the license stack against the hours it actually gives back. Per-seat
// pricing is easy to add and easy to regret: seat_cost times headcount vs
// hours_saved per developer times the engineer's hourly rate, haircut by the
// rework share of AI code a human still fixes. One call answers "do the seats
// pay for themselves": buy_seats / pilot_one_team / skip_licenses.
// Pure math, no network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;

export function roiVerdict(roi_pct) {
  if (roi_pct >= 100) return "buy_seats";
  if (roi_pct >= 25) return "pilot_one_team";
  return "skip_licenses";
}

export function copilotDevRoi({ developers, seat_cost_per_month_usd, hours_saved_per_dev_month, engineer_hourly_usd, rework_pct } = {}) {
  const devs = Number(developers);
  const seat = Number(seat_cost_per_month_usd) || 0;
  const hours = Number(hours_saved_per_dev_month) || 0;
  const hourly = Number(engineer_hourly_usd);
  const rework = rework_pct === undefined || rework_pct === null || String(rework_pct).trim() === "" ? 10 : Number(rework_pct);

  const license_cost = r2(devs * seat);
  const saved_usd = r2(devs * hours * hourly * (1 - rework / 100));
  const net = r2(saved_usd - license_cost);
  const roi_pct = license_cost > 0 ? r1((net / license_cost) * 100) : -1;
  const verdict = roiVerdict(roi_pct);

  const roiLabel = roi_pct === -1 ? "no license spend given yet" : `${roi_pct}% monthly return on license spend`;
  const copy = {
    buy_seats: {
      money_note: "copilot dev roi: the saved hours dwarf the seat bill even after the rework haircut - every seat pays for itself many times over",
      headline: `buy_seats: ${saved_usd.toFixed(2)} USD of saved engineer hours vs ${license_cost.toFixed(2)} USD in licenses is ${roiLabel} - buy the seats`,
      action: "buy seats for the whole team; re-run with a higher rework_pct once real usage data lands to confirm the margin holds",
    },
    pilot_one_team: {
      money_note: "copilot dev roi: the math is positive but thin - saved hours clear the seat bill with room to spare only if adoption goes right",
      headline: `pilot_one_team: ${saved_usd.toFixed(2)} USD of saved engineer hours vs ${license_cost.toFixed(2)} USD in licenses is ${roiLabel} - workable, not proven`,
      action: "license one team first and measure actual hours saved and rework for a month before rolling seats out to everyone",
    },
    skip_licenses: {
      money_note: "copilot dev roi: the seat bill outruns what the saved hours are worth after rework - dead weight on the engineering budget",
      action: "skip the licenses for now - renegotiate seat pricing or wait for a workflow where hours saved per developer genuinely clears the bill",
      headline: `skip_licenses: ${saved_usd.toFixed(2)} USD of saved engineer hours vs ${license_cost.toFixed(2)} USD in licenses is ${roiLabel} - the seats do not pay`,
    },
  };

  return {
    license_cost,
    saved_usd,
    net,
    roi_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const copilotDevRoiTool = {
  slug: "x402-copilot-dev-roi",
  path: "/api/x402/x402-copilot-dev-roi",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Copilot Dev ROI",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402 copilot dev roi calculator: Before a team buys GitHub Copilot or Cursor seats, x402-copilot-dev-roi prices the seat license stack against the hours it gives back: seat cost times headcount vs hours saved per dev times hourly rate, haircut by the AI rework share. Returns license_cost, saved_usd, net, roi_pct, buy_seats / pilot_one_team / skip_licenses. Pure math, no network. $0.002 on Base. Params: developers=, seat_cost_per_month_usd=, hours_saved_per_dev_month=, engineer_hourly_usd= required; rework_pct default 10.",
  params: {
    developers: { description: "developers who would hold seats, required, integer >= 1" },
    seat_cost_per_month_usd: { description: "per-seat monthly license cost in USD, required, >= 0" },
    hours_saved_per_dev_month: { description: "hours saved per developer per month, required, number >= 0" },
    engineer_hourly_usd: { description: "loaded hourly cost of an engineer in USD, required, > 0" },
    rework_pct: { description: "share of AI code needing human rework, percent, default 10" },
  },
  required: ["developers", "seat_cost_per_month_usd", "hours_saved_per_dev_month", "engineer_hourly_usd"],
  exampleQuery: {
    developers: "6",
    seat_cost_per_month_usd: "19",
    hours_saved_per_dev_month: "12",
    engineer_hourly_usd: "75",
    rework_pct: "10",
  },
  outputSchema: {
    type: "object",
    properties: {
      license_cost: { type: "number" },
      saved_usd: { type: "number" },
      net: { type: "number" },
      roi_pct: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["license_cost", "saved_usd", "net", "roi_pct", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "license_cost": 114,
      "saved_usd": 4860,
      "net": 4746,
      "roi_pct": 4163.2,
      "verdict": "buy_seats",
      "money_note": "copilot dev roi: the saved hours dwarf the seat bill even after the rework haircut - every seat pays for itself many times over",
      "headline": "buy_seats: 4860.00 USD of saved engineer hours vs 114.00 USD in licenses is 4163.2% monthly return on license spend - buy the seats",
      "action": "buy seats for the whole team; re-run with a higher rework_pct once real usage data lands to confirm the margin holds"
    },
  validate(q) {
    const devsRaw = q?.developers;
    if (devsRaw === undefined || String(devsRaw).trim() === "") return { ok: false, error: "DEVELOPERS_REQUIRED" };
    const devs = Number(devsRaw);
    if (!Number.isInteger(devs) || devs < 1) return { ok: false, error: "DEVELOPERS_INVALID (INTEGER >= 1)" };
    const seatRaw = q.seat_cost_per_month_usd;
    if (seatRaw === undefined || String(seatRaw).trim() === "") return { ok: false, error: "SEAT_COST_PER_MONTH_USD_REQUIRED" };
    const seat = Number(seatRaw);
    if (!Number.isFinite(seat) || seat < 0) return { ok: false, error: "SEAT_COST_PER_MONTH_USD_INVALID (NON-NEGATIVE NUMBER)" };
    const hoursRaw = q.hours_saved_per_dev_month;
    if (hoursRaw === undefined || String(hoursRaw).trim() === "") return { ok: false, error: "HOURS_SAVED_PER_DEV_MONTH_REQUIRED" };
    const hours = Number(hoursRaw);
    if (!Number.isFinite(hours) || hours < 0) return { ok: false, error: "HOURS_SAVED_PER_DEV_MONTH_INVALID (NON-NEGATIVE NUMBER)" };
    const hourlyRaw = q.engineer_hourly_usd;
    if (hourlyRaw === undefined || String(hourlyRaw).trim() === "") return { ok: false, error: "ENGINEER_HOURLY_USD_REQUIRED" };
    const hourly = Number(hourlyRaw);
    if (!Number.isFinite(hourly) || hourly <= 0) return { ok: false, error: "ENGINEER_HOURLY_USD_INVALID (POSITIVE NUMBER)" };
    const reworkRaw = q.rework_pct;
    if (reworkRaw !== undefined && String(reworkRaw).trim() !== "") {
      const rework = Number(reworkRaw);
      if (!Number.isFinite(rework) || rework < 0 || rework > 100) return { ok: false, error: "REWORK_PCT_INVALID (NUMBER 0-100)" };
    }
    return { ok: true, value: {
      developers: devs,
      seat_cost_per_month_usd: seat,
      hours_saved_per_dev_month: hours,
      engineer_hourly_usd: hourly,
      rework_pct: reworkRaw === undefined || String(reworkRaw).trim() === "" ? 10 : Number(reworkRaw),
    } };
  },
  async run(v) {
    return copilotDevRoi(v);
  },
};

export default copilotDevRoiTool;

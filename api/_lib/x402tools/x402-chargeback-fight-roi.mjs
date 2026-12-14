// x402-chargeback-fight-roi: before an ops team burning days on representment
// packets picks "fight every chargeback" or "refund everything automatically",
// price the whole batch both ways. Fighting costs a per-case representment fee
// plus labor hours; refunding returns the full disputed value. One call answers
// fight_chargebacks / auto_refund / prevent_instead. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function chargebackVerdict(net_fight, net_refund, win_rate_pct) {
  if (net_fight <= net_refund) return "auto_refund";
  if (win_rate_pct < 30) return "prevent_instead";
  return "fight_chargebacks";
}

export function chargebackFightRoi({
  chargebacks_per_month,
  avg_disputed_usd,
  historical_win_rate_pct,
  representment_fee_usd,
  hours_per_case,
  ops_hourly_usd,
} = {}) {
  const count = Number(chargebacks_per_month);
  const avgUsd = Number(avg_disputed_usd);
  const winRate = Number(historical_win_rate_pct) / 100;
  const fee = Number(representment_fee_usd);
  const hours = Number(hours_per_case);
  const hourly = Number(ops_hourly_usd);

  const disputed_value = r2(count * avgUsd);
  const expected_recovered = r2(disputed_value * winRate);
  const fight_cost_fees = r2(count * fee);
  const fight_cost_labor = r2(count * hours * hourly);
  const net_from_fighting = r2(expected_recovered - fight_cost_fees - fight_cost_labor);
  const auto_refund_net = r2(-disputed_value);
  const win_rate_pct = r2(Number(historical_win_rate_pct));
  const verdict = chargebackVerdict(net_from_fighting, auto_refund_net, win_rate_pct);

  const copy = {
    fight_chargebacks: {
      money_note: `chargeback fight roi: representment wins ${win_rate_pct.toFixed(2)}% of ${count} cases for ${expected_recovered.toFixed(2)} USD, beating the ${auto_refund_net.toFixed(2)} USD of writing off every dispute - after ${fight_cost_fees.toFixed(2)} USD in fees and ${fight_cost_labor.toFixed(2)} USD of labor you still net ${net_from_fighting.toFixed(2)} USD, so fight the batch`,
      action: `fight all ${count} chargebacks this batch; re-run when the monthly count doubles or the average disputed amount shifts by 50% so the labor line can flip the verdict`,
    },
    auto_refund: {
      money_note: `chargeback fight roi: at ${win_rate_pct.toFixed(2)}% win rate the representment fees plus labor eat more than you could recover - netting ${net_from_fighting.toFixed(2)} USD from fighting is worse than the ${auto_refund_net.toFixed(2)} USD write-off, so auto-refund this batch and save the hours`,
      action: `auto-refund incoming disputes this month and redeploy the ${r2(count * hours).toFixed(2)} case-hours elsewhere; re-run if a new evidence workflow lifts the historical win rate above 40%`,
    },
    prevent_instead: {
      money_note: `chargeback fight roi: fighting technically nets ${net_from_fighting.toFixed(2)} USD but at ${win_rate_pct.toFixed(2)}% win rate most cases lose anyway - prevention of upstream fraud or descriptor confusion beats representment labor at these odds`,
      action: `invest in prevention (3DS, clearer descriptors, delivery proof) instead of representment labor; re-run once prevention ships and the win rate on the remaining disputes clears 30%`,
    },
  };

  return {
    disputed_value,
    expected_recovered,
    fight_cost_fees,
    fight_cost_labor,
    net_from_fighting,
    auto_refund_net,
    win_rate_pct,
    verdict,
    money_note: copy[verdict].money_note,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const chargebackFightRoiTool = {
  slug: "x402-chargeback-fight-roi",
  path: "/api/x402/x402-chargeback-fight-roi",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Chargeback Fight ROI",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-chargeback-fight-roi prices a chargeback batch both ways: representment (win rate x disputed value minus per-case fees and ops labor) vs auto-refund (full write-off). Returns disputed_value, expected_recovered, net_from_fighting, fight_chargebacks / auto_refund / prevent_instead. Pure math, no network. $0.002 on Base. Params: chargebacks_per_month= (required), avg_disputed_usd= (required), historical_win_rate_pct=, representment_fee_usd=, hours_per_case=, ops_hourly_usd=.",
  params: {
    chargebacks_per_month: { description: "chargebacks received per month, required, integer >= 1" },
    avg_disputed_usd: { description: "average disputed amount per chargeback in USD, required, > 0" },
    historical_win_rate_pct: { description: "historical representment win rate in percent, default 40" },
    representment_fee_usd: { description: "processor or vendor fee per represented case in USD, default 25" },
    hours_per_case: { description: "ops hours per representment case, default 1.5" },
    ops_hourly_usd: { description: "ops team hourly rate in USD, default 35" },
  },
  required: ["chargebacks_per_month", "avg_disputed_usd"],
  exampleQuery: {
    chargebacks_per_month: "8",
    avg_disputed_usd: "220",
    historical_win_rate_pct: "45",
    representment_fee_usd: "25",
    hours_per_case: "1.5",
    ops_hourly_usd: "35",
  },
  outputSchema: {
    type: "object",
    properties: {
      disputed_value: { type: "number" },
      expected_recovered: { type: "number" },
      fight_cost_fees: { type: "number" },
      fight_cost_labor: { type: "number" },
      net_from_fighting: { type: "number" },
      auto_refund_net: { type: "number" },
      win_rate_pct: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
    },
    required: ["disputed_value", "expected_recovered", "fight_cost_fees", "fight_cost_labor", "net_from_fighting", "auto_refund_net", "win_rate_pct", "verdict", "money_note", "action"],
  },
  outputExample: {
      "disputed_value": 1760,
      "expected_recovered": 792,
      "fight_cost_fees": 200,
      "fight_cost_labor": 420,
      "net_from_fighting": 172,
      "auto_refund_net": -1760,
      "win_rate_pct": 45,
      "verdict": "fight_chargebacks",
      "money_note": "chargeback fight roi: representment wins 45.00% of 8 cases for 792.00 USD, beating the -1760.00 USD of writing off every dispute - after 200.00 USD in fees and 420.00 USD of labor you still net 172.00 USD, so fight the batch",
      "action": "fight all 8 chargebacks this batch; re-run when the monthly count doubles or the average disputed amount shifts by 50% so the labor line can flip the verdict"
    },
  validate(q) {
    if (q?.chargebacks_per_month === undefined || String(q.chargebacks_per_month).trim() === "") return { ok: false, error: "CHARGEBACKS_PER_MONTH_REQUIRED" };
    const count = Number(q.chargebacks_per_month);
    if (!Number.isInteger(count) || count < 1) return { ok: false, error: "CHARGEBACKS_PER_MONTH_INVALID (INTEGER >= 1)" };
    if (q?.avg_disputed_usd === undefined || String(q.avg_disputed_usd).trim() === "") return { ok: false, error: "AVG_DISPUTED_USD_REQUIRED" };
    const avgUsd = Number(q.avg_disputed_usd);
    if (!Number.isFinite(avgUsd) || avgUsd <= 0) return { ok: false, error: "AVG_DISPUTED_USD_INVALID (POSITIVE NUMBER)" };
    const winRaw = q.historical_win_rate_pct;
    if (winRaw !== undefined && String(winRaw).trim() !== "") {
      const win = Number(winRaw);
      if (!Number.isFinite(win) || win < 0 || win > 100) return { ok: false, error: "HISTORICAL_WIN_RATE_PCT_INVALID (NUMBER 0-100)" };
    }
    const feeRaw = q.representment_fee_usd;
    if (feeRaw !== undefined && String(feeRaw).trim() !== "") {
      const fee = Number(feeRaw);
      if (!Number.isFinite(fee) || fee < 0) return { ok: false, error: "REPRESENTMENT_FEE_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const hoursRaw = q.hours_per_case;
    if (hoursRaw !== undefined && String(hoursRaw).trim() !== "") {
      const hours = Number(hoursRaw);
      if (!Number.isFinite(hours) || hours < 0) return { ok: false, error: "HOURS_PER_CASE_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const hourlyRaw = q.ops_hourly_usd;
    if (hourlyRaw !== undefined && String(hourlyRaw).trim() !== "") {
      const hourly = Number(hourlyRaw);
      if (!Number.isFinite(hourly) || hourly <= 0) return { ok: false, error: "OPS_HOURLY_USD_INVALID (POSITIVE NUMBER)" };
    }
    return { ok: true, value: {
      chargebacks_per_month: count,
      avg_disputed_usd: avgUsd,
      historical_win_rate_pct: winRaw === undefined || String(winRaw).trim() === "" ? 40 : Number(winRaw),
      representment_fee_usd: feeRaw === undefined || String(feeRaw).trim() === "" ? 25 : Number(feeRaw),
      hours_per_case: hoursRaw === undefined || String(hoursRaw).trim() === "" ? 1.5 : Number(hoursRaw),
      ops_hourly_usd: hourlyRaw === undefined || String(hourlyRaw).trim() === "" ? 35 : Number(hourlyRaw),
    } };
  },
  async run(v) {
    return chargebackFightRoi(v);
  },
};

export default chargebackFightRoiTool;

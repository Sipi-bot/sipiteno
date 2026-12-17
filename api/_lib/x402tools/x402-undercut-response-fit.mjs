// x402-undercut-response-fit: a paid competitor just undercut your price - now what?
// News (2026-12-17, Protoface): launched a Muse Video 2 API at $0.079 per
// output second, about 10% below the $0.08 standard rate from Meta, Fal,
// WaveSpeed and OpenRouter, for the same model on the same leaderboard. The
// gen-media API market is now a series of 10% undercuts on identical models.
// This tool grades the seller's response to a paid price undercut
// (distinct from a free clone: the competitor charges less, not nothing).
// Deterministic, offline, no network.
// News -> product lane from the 17 Dec 2026 agentic-economy sweep (sweep g).

const NEWS_ANCHORS = "news anchor (Protoface, 2026-12-17): Muse Video 2 API at $0.079 per output second, about 10% under the $0.08 standard from Meta, Fal, WaveSpeed and OpenRouter for the same model - paid price wars on identical capability are the norm in gen-media APIs, and agents route to the cheapest qualifying endpoint";

function undercutResponseFit(v) {
  const undercut = v.undercut_pct;
  const demand_ok = v.paid_settlements_30d >= 100;
  const switching = v.switching_cost_low === 1;
  const same_job = v.same_capability === 1;

  const checks = [
    {
      check: "undercut_magnitude",
      pass: undercut <= 15,
      note: undercut <= 15
        ? `${undercut}% undercut - inside the tolerance band where buyers stay for reliability and integration`
        : `${undercut}% undercut - buyers with any cost pressure will test the cheaper endpoint at this depth`,
    },
    {
      check: "paid_demand_base",
      pass: demand_ok,
      note: demand_ok
        ? `${v.paid_settlements_30d} paid settlements in 30 days - a demand base worth defending with product moves, not price moves`
        : `only ${v.paid_settlements_30d} settlements in 30 days - thin demand cannot fund a price defense and reacting with matching cuts erases what little margin exists`,
    },
    {
      check: "switching_friction",
      pass: switching,
      note: switching
        ? "buyers can switch with one line change - agents route to the cheapest qualifying endpoint, so price is your defense only"
        : "switching carries integration cost (schema, behavior, contracts) - friction is a moat price cuts alone cannot cross",
    },
    {
      check: "capability_identity",
      pass: same_job,
      note: same_job
        ? "the undercut is on identical capability - price is the only visible difference, exactly the Protoface-vs-$0.08 pattern"
        : "the competitor's capability differs from yours - you are not in a pure price war and should not react like you are",
    },
  ];

  let verdict, money_note, action;
  if (!demand_ok && switching) {
    verdict = "differentiate_or_exit";
    money_note = `thin demand (${v.paid_settlements_30d} settlements) plus one-line switching against a ${undercut}% cheaper identical endpoint - matching the cut cannot win a race Protoface-style competitors run on scale, and holding price loses the agents that route on price`;
    action = "add a capability the cheaper endpoint cannot copy (verification, guarantees, chaining) within 30 days, or sunset the endpoint and redeploy the effort";
  } else if (same_job && switching && demand_ok) {
    verdict = "defend_with_guarantees";
    money_note = `${v.paid_settlements_30d} settlements worth defending, identical capability, one-line switching - the answer is not matching the ${undercut}% cut but making your endpoint qualify as more than cheapest: verified output, uptime promise, receipts`;
    action = "hold the price, publish verifiable output samples and an uptime guarantee next to the price, and re-check in 30 days - drop only if settlements fall more than 20%";
  } else if (!same_job || !switching) {
    verdict = "hold_price";
    money_note = `a ${undercut}% cut on ${same_job ? "similar but not identical" : "different"} capability with real switching friction - price-matching a non-identical offer is margin given away for nothing`;
    action = "hold price, document the differences that justify yours in the listing, and monitor whether agents still route to you";
  } else {
    verdict = "watch_30_days";
    money_note = `shallow ${undercut}% cut against your demand base - too small to panic, real enough to watch: agents routing on price will test the cheaper endpoint`;
    action = "instrument settlement share weekly; react only if your share falls over 20% in 30 days";
  }

  const headline = `undercut response: ${undercut}% cut, ${v.paid_settlements_30d} settlements, switching ${switching ? "easy" : "costly"} - verdict ${verdict}`;

  return {
    undercut_pct: v.undercut_pct,
    paid_settlements_30d: v.paid_settlements_30d,
    switching_cost_low: switching,
    same_capability: same_job,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note: `${NEWS_ANCHORS}. verdict priority: differentiate_or_exit (settlements < 100 and easy switching), defend_with_guarantees (identical capability, easy switching, settlements >= 100), hold_price (different capability or costly switching), watch_30_days (shallow cut, healthy demand).`,
  };
}

export const x402UndercutResponseFitTool = {
  slug: "x402-undercut-response-fit",
  path: "/api/x402/x402-undercut-response-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Undercut Response Fit",
  tags: ["x402", "pricing", "apis"],
  description: "Use when a paid competitor undercuts your API price - Protoface launched Muse Video 2 at $0.079/s on 2026-12-17, 10% under the $0.08 standard for the same model, and agents route to the cheapest qualifying endpoint, so the right response depends on undercut depth, demand base and switching friction. Send undercut_pct=, paid_settlements_30d=, switching_cost_low=, same_capability= to x402-undercut-response-fit. $0.002 on Base.",
  params: {
    undercut_pct: { description: "how much cheaper the competitor is in percent, number, required" },
    paid_settlements_30d: { description: "your settled paid calls in 30 days, integer, required" },
    switching_cost_low: { description: "1 if buyers can switch with a one-line change, else 0, required" },
    same_capability: { description: "1 if the competitor offers the same capability, else 0, required" },
  },
  required: ["undercut_pct", "paid_settlements_30d", "switching_cost_low", "same_capability"],
  exampleQuery: {
    undercut_pct: "10",
    paid_settlements_30d: "150",
    switching_cost_low: "1",
    same_capability: "1",
  },
  outputSchema: {
    type: "object",
    properties: {
      undercut_pct: { type: "number" },
      paid_settlements_30d: { type: "number" },
      switching_cost_low: { type: "boolean" },
      same_capability: { type: "boolean" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["undercut_pct", "paid_settlements_30d", "switching_cost_low", "same_capability", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    undercut_pct: 10,
    paid_settlements_30d: 150,
    switching_cost_low: true,
    same_capability: true,
    checks: [
      { check: "undercut_magnitude", pass: true, note: "10% undercut - inside the tolerance band where buyers stay for reliability and integration" },
      { check: "paid_demand_base", pass: true, note: "150 paid settlements in 30 days - a demand base worth defending with product moves, not price moves" },
      { check: "switching_friction", pass: true, note: "buyers can switch with one line change - agents route to the cheapest qualifying endpoint, so price is your defense only" },
      { check: "capability_identity", pass: true, note: "the undercut is on identical capability - price is the only visible difference, exactly the Protoface-vs-$0.08 pattern" },
    ],
    verdict: "defend_with_guarantees",
    money_note: "150 settlements worth defending, identical capability, one-line switching - the answer is not matching the 10% cut but making your endpoint qualify as more than cheapest: verified output, uptime promise, receipts",
    action: "hold the price, publish verifiable output samples and an uptime guarantee next to the price, and re-check in 30 days - drop only if settlements fall more than 20%",
    headline: "undercut response: 10% cut, 150 settlements, switching easy - verdict defend_with_guarantees",
    formula_note: "news anchor (Protoface, 2026-12-17): Muse Video 2 API at $0.079 per output second, about 10% under the $0.08 standard from Meta, Fal, WaveSpeed and OpenRouter for the same model - paid price wars on identical capability are the norm in gen-media APIs, and agents route to the cheapest qualifying endpoint. verdict priority: differentiate_or_exit (settlements < 100 and easy switching), defend_with_guarantees (identical capability, easy switching, settlements >= 100), hold_price (different capability or costly switching), watch_30_days (shallow cut, healthy demand).",
  },
  validate(q) {
    const num = (k, opts = {}) => {
      const raw = q?.[k];
      const n = Number(raw);
      if (raw === undefined || raw === "" || !Number.isFinite(n)) return { ok: false, error: `missing_${k}`, hint: `send ${k}= as a number` };
      if (opts.int && !Number.isInteger(n)) return { ok: false, error: `bad_${k}`, hint: `${k} must be an integer` };
      if (opts.min !== undefined && n < opts.min) return { ok: false, error: `bad_${k}`, hint: `${k} must be >= ${opts.min}` };
      if (opts.max !== undefined && n > opts.max) return { ok: false, error: `bad_${k}`, hint: `${k} must be <= ${opts.max}` };
      return { ok: true, n };
    };
    const cut = num("undercut_pct", { min: 0, max: 100 });
    if (!cut.ok) return cut;
    const setts = num("paid_settlements_30d", { int: true, min: 0, max: 100000000 });
    if (!setts.ok) return setts;
    const sw = num("switching_cost_low", { int: true, min: 0, max: 1 });
    if (!sw.ok) return sw;
    const same = num("same_capability", { int: true, min: 0, max: 1 });
    if (!same.ok) return same;
    return { ok: true, value: { undercut_pct: cut.n, paid_settlements_30d: setts.n, switching_cost_low: sw.n, same_capability: same.n } };
  },
  run(v) {
    return undercutResponseFit(v);
  },
};

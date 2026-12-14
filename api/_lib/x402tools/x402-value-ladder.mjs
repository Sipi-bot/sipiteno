// x402-value-ladder: Russell Brunson's value ladder, priced. Run your
// leads through four rungs: free lead magnet, low-ticket tripwire,
// core product, monthly continuity. Every rung's buyers and revenue,
// revenue per lead, the leakiest rung, and what a one-point conversion
// lift on that rung is worth. Offline arithmetic. Send leads=,
// tripwire_conv_pct=, tripwire_price_usd=, core_conv_pct=,
// core_price_usd=, continuity_conv_pct=, continuity_price_usd=.
// $0.002 USDC on Base.
// Preview at /api/x402/x402-value-ladder-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const valueLadderTool = {
  slug: "x402-value-ladder",
  path: "/api/x402/x402-value-ladder",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Value Ladder",
  tags: ["funnels", "growth", "revenue"],
  description:
    "Run your leads through the Brunson value ladder: free magnet, tripwire, core, monthly continuity. Buyers and revenue per rung, revenue per lead, the leakiest rung, and what a one-point conversion lift there is worth. Offline arithmetic. Send leads=, tripwire_conv_pct=, tripwire_price_usd=, core_conv_pct=, core_price_usd=, continuity_conv_pct=, continuity_price_usd=. $0.002 USDC on Base. Preview at /api/x402/x402-value-ladder-preview.",
  params: {
    leads: { description: "leads entering the ladder" },
    tripwire_conv_pct: { description: "lead to tripwire conversion, percent" },
    tripwire_price_usd: { description: "tripwire price, USD" },
    core_conv_pct: { description: "tripwire to core conversion, percent" },
    core_price_usd: { description: "core product price, USD" },
    continuity_conv_pct: { description: "core to monthly continuity conversion, percent" },
    continuity_price_usd: { description: "continuity price per month, USD" },
  },
  required: ["leads", "tripwire_conv_pct", "tripwire_price_usd", "core_conv_pct", "core_price_usd", "continuity_conv_pct", "continuity_price_usd"],
  exampleQuery: { leads: "1000", tripwire_conv_pct: "20", tripwire_price_usd: "7", core_conv_pct: "10", core_price_usd: "97", continuity_conv_pct: "25", continuity_price_usd: "29" },
  outputSchema: { type: "object", properties: { revenue_per_lead_usd: { type: "number" }, "rungs": { "type": "array" }, "total_revenue_usd": { "type": "number" }, "leakiest_rung": { "type": "string" }, "leakiest_conv_pct": { "type": "number" }, "one_point_lift_usd": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "rungs": [
        {
          "rung": "tripwire",
          "buyers": 200,
          "revenue": 1400,
          "conv_pct": 20
        },
        {
          "rung": "core",
          "buyers": 20,
          "revenue": 1940,
          "conv_pct": 10
        },
        {
          "rung": "continuity",
          "buyers": 5,
          "revenue": 145,
          "conv_pct": 25
        }
      ],
      "total_revenue_usd": 3485,
      "revenue_per_lead_usd": 3.49,
      "leakiest_rung": "core",
      "leakiest_conv_pct": 10,
      "one_point_lift_usd": 194,
      "money_note": "1000 leads -> 200 tripwire, 20 core, 5 continuity = $3485 ($3.49 per lead); weakest rung is core at 10%",
      "action": "fix core first: at 10% it leaks the most, a one-point lift there is worth $194 on the same traffic"
    },
  validate(q) {
    for (const k of ["leads", "tripwire_conv_pct", "tripwire_price_usd", "core_conv_pct", "core_price_usd", "continuity_conv_pct", "continuity_price_usd"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
    }
    const leads = Number(q.leads);
    const t1 = Number(q.tripwire_conv_pct), p1 = Number(q.tripwire_price_usd);
    const t2 = Number(q.core_conv_pct), p2 = Number(q.core_price_usd);
    const t3 = Number(q.continuity_conv_pct), p3 = Number(q.continuity_price_usd);
    if (!Number.isFinite(leads) || leads <= 0) return { ok: false, error: "leads_invalid" };
    for (const [n, v] of [["tripwire_conv_pct", t1], ["core_conv_pct", t2], ["continuity_conv_pct", t3]]) {
      if (!Number.isFinite(v) || v < 0 || v > 100) return { ok: false, error: `${n}_must_be_0_to_100` };
    }
    for (const [n, v] of [["tripwire_price_usd", p1], ["core_price_usd", p2], ["continuity_price_usd", p3]]) {
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${n}_invalid` };
    }
    return { ok: true, value: { leads, t1, p1, t2, p2, t3, p3 } };
  },
  async run(v) {
    const leads = Number(v.leads);
    const t1 = Number(v.t1 ?? v.tripwire_conv_pct), p1 = Number(v.p1 ?? v.tripwire_price_usd);
    const t2 = Number(v.t2 ?? v.core_conv_pct), p2 = Number(v.p2 ?? v.core_price_usd);
    const t3 = Number(v.t3 ?? v.continuity_conv_pct), p3 = Number(v.p3 ?? v.continuity_price_usd);
    const tripwire = Math.floor(leads * t1 / 100);
    const core = Math.floor(tripwire * t2 / 100);
    const continuity = Math.floor(core * t3 / 100);
    const rungs = [
      { rung: "tripwire", buyers: tripwire, revenue: r2(tripwire * p1), conv_pct: t1 },
      { rung: "core", buyers: core, revenue: r2(core * p2), conv_pct: t2 },
      { rung: "continuity", buyers: continuity, revenue: r2(continuity * p3), conv_pct: t3 },
    ];
    const total = r2(rungs.reduce((s, r) => s + r.revenue, 0));
    const perLead = r2(total / leads);
    const leak = rungs.reduce((w, r) => (r.conv_pct < w.conv_pct ? r : w), rungs[0]);
    const leakFix = leak.rung === "tripwire"
      ? Math.floor(leads * (leak.conv_pct + 1) / 100) * p1 - tripwire * p1
      : leak.rung === "core"
        ? Math.floor(tripwire * (leak.conv_pct + 1) / 100) * p2 - core * p2
        : Math.floor(core * (leak.conv_pct + 1) / 100) * p3 - continuity * p3;
    return { ok: true, result: {
      rungs,
      total_revenue_usd: total,
      revenue_per_lead_usd: perLead,
      leakiest_rung: leak.rung,
      leakiest_conv_pct: leak.conv_pct,
      one_point_lift_usd: r2(Math.max(0, leakFix)),
      money_note: `${leads} leads -> ${tripwire} tripwire, ${core} core, ${continuity} continuity = $${total} ($${perLead} per lead); weakest rung is ${leak.rung} at ${leak.conv_pct}%`,
      action: `fix ${leak.rung} first: at ${leak.conv_pct}% it leaks the most, a one-point lift there is worth $${r2(Math.max(0, leakFix))} on the same traffic`,
    } };
  },
};

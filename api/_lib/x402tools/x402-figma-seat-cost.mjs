// x402-figma-seat-cost: how much are idle Figma editor seats costing you every
// month? Idle-seat math, monthly waste in USD, viewer-migration upside and a
// verdict with the next move, returning rightsizing / migrate_viewers / ok.

const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;

const TIERS = ["starter", "professional", "organization", "enterprise"];

function figmaSeat(v) {
  const idle_editor_seats = v.editor_seats_total - v.editor_seats_active_30d;
  const monthly_waste_usd = round2(idle_editor_seats * v.editor_seat_price_usd);
  const utilization_pct = round1((v.editor_seats_active_30d / v.editor_seats_total) * 100);
  const viewer_cover_pct = round1((v.viewer_requester_seats / Math.max(idle_editor_seats, 1)) * 100);
  let verdict;
  if (utilization_pct >= 85) verdict = "ok";
  else if (v.viewer_requester_seats >= idle_editor_seats) verdict = "migrate_viewers";
  else verdict = "rightsizing";
  const copy = {
    rightsizing: {
      money_note: `figma: ${idle_editor_seats} of ${v.editor_seats_total} editor seats had no activity in 30 days - at $${v.editor_seat_price_usd} per seat that is $${monthly_waste_usd} of monthly waste on the ${v.org_tier} tier`,
      action: "cut idle editor seats at the next billing cycle and re-run this tool with the new seat total and fresh 30-day active counts",
    },
    migrate_viewers: {
      money_note: `figma: ${idle_editor_seats} idle editor seats could be covered by your ${v.viewer_requester_seats} viewer/requester seats - at $${v.editor_seat_price_usd} per editor seat that is $${monthly_waste_usd} of monthly waste paid for read-mostly access`,
      action: "migrate read-mostly users to viewer/requester seats this cycle, keep editors who touched a file in 30 days, then re-run this tool with the updated seat counts",
    },
    ok: {
      money_note: `figma: utilization is ${utilization_pct}% on the ${v.org_tier} tier - the editor seat spend is doing its job`,
      action: "no action needed; re-run after each billing cycle with fresh 30-day active counts",
    },
  };
  const headline = `${verdict}: ${idle_editor_seats} idle of ${v.editor_seats_total} editor seats (${utilization_pct}% utilization), $${monthly_waste_usd}/month waste, ${v.viewer_requester_seats} viewer/requester seats on ${v.org_tier}`;
  return {
    idle_editor_seats,
    monthly_waste_usd,
    utilization_pct,
    viewer_cover_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const figmaSeatCostTool = {
  slug: "x402-figma-seat-cost",
  path: "/api/x402/x402-figma-seat-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Figma Seat Cost",
  tags: ["saas", "figma", "cost"],
  description:
    "x402-figma-seat-cost: how much are idle Figma editor seats costing you every month? Idle-seat math, monthly waste in USD, viewer-migration upside and a verdict, returning rightsizing / migrate_viewers / ok. Params: editor_seats_total=120, editor_seats_active_30d=54, editor_seat_price_usd=15, viewer_requester_seats=80, org_tier=professional (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    editor_seats_total: { description: "paid editor seats on the Figma plan, required" },
    editor_seats_active_30d: { description: "editor seats with activity in the last 30 days, required" },
    editor_seat_price_usd: { description: "price per editor seat per month USD, required" },
    viewer_requester_seats: { description: "viewer/requester seats in the org, default 0" },
    org_tier: { description: "starter | professional | organization | enterprise, default professional" },
  },
  required: ["editor_seats_total", "editor_seats_active_30d", "editor_seat_price_usd"],
  exampleQuery: {
    editor_seats_total: "120",
    editor_seats_active_30d: "54",
    editor_seat_price_usd: "15",
    viewer_requester_seats: "80",
    org_tier: "professional",
  },
  outputSchema: { type: "object", properties: { idle_editor_seats: { type: "integer" }, monthly_waste_usd: { type: "number" }, utilization_pct: { type: "number" }, viewer_cover_pct: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "monthly_waste_usd"] },
  outputExample: {
    idle_editor_seats: 66,
    monthly_waste_usd: 990,
    utilization_pct: 45,
    viewer_cover_pct: 121.2,
    verdict: "migrate_viewers",
    money_note: "figma: 66 idle editor seats could be covered by your 80 viewer/requester seats - at $15 per editor seat that is $990 of monthly waste paid for read-mostly access",
    headline: "migrate_viewers: 66 idle of 120 editor seats (45% utilization), $990/month waste, 80 viewer/requester seats on professional",
    action: "migrate read-mostly users to viewer/requester seats this cycle, keep editors who touched a file in 30 days, then re-run this tool with the updated seat counts",
  },
  validate(q) {
    const editor_seats_total = Number(q?.editor_seats_total);
    if (!Number.isInteger(editor_seats_total) || editor_seats_total < 1) return { ok: false, error: "EDITOR_SEATS_TOTAL_INVALID (integer >= 1)" };
    const editor_seats_active_30d = Number(q?.editor_seats_active_30d);
    if (!Number.isInteger(editor_seats_active_30d) || editor_seats_active_30d < 0) return { ok: false, error: "EDITOR_SEATS_ACTIVE_30D_INVALID (integer >= 0)" };
    const editor_seat_price_usd = Number(q?.editor_seat_price_usd);
    if (!Number.isFinite(editor_seat_price_usd) || editor_seat_price_usd <= 0) return { ok: false, error: "EDITOR_SEAT_PRICE_USD_INVALID (positive number)" };
    const viewer_requester_seats = q.viewer_requester_seats !== undefined && q.viewer_requester_seats !== "" ? Number(q.viewer_requester_seats) : 0;
    if (!Number.isInteger(viewer_requester_seats) || viewer_requester_seats < 0) return { ok: false, error: "VIEWER_REQUESTER_SEATS_INVALID (integer >= 0)" };
    const org_tier = q.org_tier !== undefined && q.org_tier !== "" ? String(q.org_tier) : "professional";
    if (!TIERS.includes(org_tier)) return { ok: false, error: "ORG_TIER_INVALID (starter | professional | organization | enterprise)" };
    if (editor_seats_active_30d > editor_seats_total) return { ok: false, error: "ACTIVE_EXCEEDS_TOTAL" };
    return { ok: true, value: { editor_seats_total, editor_seats_active_30d, editor_seat_price_usd, viewer_requester_seats, org_tier } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return figmaSeat(w.value);
  },
};

export default figmaSeatCostTool;

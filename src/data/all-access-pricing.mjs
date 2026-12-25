// All-Access annual bundle list prices. Monthly items are annualized ×12.
// One-time items are counted once. Figures match published product prices:
// Compliance API Pro $99/mo (api/_lib/billing-config.mjs), SanctionsAI Starter
// $29/mo (https://sanctionsai.dev/pricing), 402Watch $29/mo (src/pages/Pricing.tsx),
// PaidByBots Fast-Track $49 one-time and Launch Boost $99 / 30 days
// (https://paidbybots.com/pricing).
export const ALL_ACCESS_BUNDLE_USD = 490;
export const ALL_ACCESS_CHECKOUT_PATH = "/api/billing/checkout?plan=all_access_annual";
export const ALL_ACCESS_PAYMENT_LINK = "https://buy.stripe.com/3cI8wOeNlg3SfQW07u0x222";

export const ALL_ACCESS_ITEMS = [
  {
    id: "compliance_api_pro",
    name: "Compliance API Pro",
    unit_usd: 99,
    interval: "month",
    months: 12,
    detail: "15,000 compliance API requests per month and audit-log export",
  },
  {
    id: "sanctionsai_starter",
    name: "SanctionsAI Starter",
    unit_usd: 29,
    interval: "month",
    months: 12,
    detail: "2,500 OFAC SDN checks per month",
  },
  {
    id: "watch_402",
    name: "402Watch",
    unit_usd: 29,
    interval: "month",
    months: 12,
    detail: "All-Access covers up to 5 domains; standalone 402Watch covers up to 10 endpoint pairs",
  },
  {
    id: "paidbybots_fast_track",
    name: "PaidByBots Fast-Track",
    unit_usd: 49,
    interval: "one_time",
    months: 1,
    detail: "Immediate listing probe instead of the free queue",
  },
  {
    id: "paidbybots_launch_boost",
    name: "PaidByBots Launch Boost",
    unit_usd: 99,
    interval: "one_time",
    months: 1,
    detail: "30-day sponsored ranking on PaidByBots",
  },
];

function money(n) {
  return Number(n.toFixed(2));
}

export function allAccessSaving() {
  const listAnnualUsd = ALL_ACCESS_ITEMS.reduce((sum, item) => sum + item.unit_usd * item.months, 0);
  const saveAnnualUsd = listAnnualUsd - ALL_ACCESS_BUNDLE_USD;
  return {
    listAnnualUsd,
    bundleAnnualUsd: ALL_ACCESS_BUNDLE_USD,
    saveAnnualUsd,
    listMonthlyUsd: money(listAnnualUsd / 12),
    bundleMonthlyUsd: money(ALL_ACCESS_BUNDLE_USD / 12),
    saveMonthlyUsd: money(saveAnnualUsd / 12),
  };
}

export function formatUsd(n) {
  const v = Number(n);
  return Number.isInteger(v) ? `$${v.toLocaleString("en-US")}` : `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

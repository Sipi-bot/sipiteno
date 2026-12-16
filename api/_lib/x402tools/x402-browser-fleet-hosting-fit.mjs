// x402-browser-fleet-hosting-fit: should an agent fleet self-host its browser
// farm (Chromium, open-source Kitesurf) or rent managed cloud browsers
// (KERNEL-style)? The managed bill versus the self-host bill and a verdict,
// returning self_host / hybrid / managed.

const round2 = (n) => Math.round(n * 100) / 100;

function browserFleetHostingFit(v) {
  const managed_month_usd = round2(v.browser_hours_month * v.managed_usd_per_hour);
  const self_host_ops_usd = round2(v.self_host_ops_hours_month * v.ops_usd_hour);
  const self_host_month_usd = round2(v.self_host_infra_usd_month + self_host_ops_usd);
  let verdict;
  if (managed_month_usd > 2 * self_host_month_usd) verdict = "self_host";
  else if (self_host_month_usd > 2 * managed_month_usd) verdict = "managed";
  else verdict = "hybrid";
  const copy = {
    self_host: {
      money_note:
        "browser fleet hosting fit: managed cloud browsers cost at least twice a self-hosted farm at your volume - the rent on other people's Chromium no longer buys anything you need",
      action:
        "self-host the steady baseline (open-source engines like Kitesurf or plain Chromium on Workers or containers), rent managed browsers only for burst days, and re-run this tool quarterly as both price sheets move",
    },
    managed: {
      money_note:
        "browser fleet hosting fit: self-hosting costs at least twice the managed bill once you price your own ops time - the managed provider is subsidizing your engineering hours",
      action:
        "stay on managed browsers, put your engineering hours into the agent instead of the farm, and re-run this tool when volume doubles - self-hosting economics improve with scale",
    },
    hybrid: {
      money_note:
        "browser fleet hosting fit: managed and self-hosted are within 2x of each other - the answer is a mix sized to your traffic shape, not a switch",
      action:
        "profile your browser hours: steady predictable flows belong on whichever side is cheaper per hour, spiky or stealth-sensitive flows belong on managed, and re-run this tool after a month of real logs",
    },
  };
  const headline = `browser fleet hosting fit: ${v.browser_hours_month} browser-hours/month on managed rails costs ${managed_month_usd} USD versus ${self_host_month_usd} USD self-hosted (${v.self_host_infra_usd_month} infra + ${self_host_ops_usd} ops labor)`;
  return {
    managed_month_usd,
    self_host_month_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "managed_month_usd = browser_hours_month * managed_usd_per_hour; self_host_month_usd = self_host_infra_usd_month + self_host_ops_hours_month * ops_usd_hour; verdict = self_host if managed_month_usd > 2*self_host_month_usd, managed if self_host_month_usd > 2*managed_month_usd, else hybrid.",
  };
}

export const browserFleetHostingFitTool = {
  slug: "x402-browser-fleet-hosting-fit",
  path: "/api/x402/x402-browser-fleet-hosting-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Browser Fleet Hosting Fit",
  tags: ["agent-tools", "browser-agents", "cost"],
  description:
    "x402-browser-fleet-hosting-fit: should an agent fleet self-host its browser farm (Chromium, open-source Kitesurf) or rent managed cloud browsers? The managed bill versus the self-host bill and a verdict, returning self_host / hybrid / managed. Params: browser_hours_month=, managed_usd_per_hour=, self_host_infra_usd_month=, self_host_ops_hours_month=, ops_usd_hour= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    browser_hours_month: { description: "browser-hours your agents consume per month, required" },
    managed_usd_per_hour: { description: "USD per browser-hour on a managed cloud browser, required" },
    self_host_infra_usd_month: { description: "USD monthly infra cost of running your own browser farm, required" },
    self_host_ops_hours_month: { description: "hours per month your team spends keeping the farm alive, required" },
    ops_usd_hour: { description: "USD hourly cost of that team, required" },
  },
  required: [
    "browser_hours_month",
    "managed_usd_per_hour",
    "self_host_infra_usd_month",
    "self_host_ops_hours_month",
    "ops_usd_hour",
  ],
  exampleQuery: {
    browser_hours_month: "3000",
    managed_usd_per_hour: "0.50",
    self_host_infra_usd_month: "120",
    self_host_ops_hours_month: "6",
    ops_usd_hour: "40",
  },
  outputSchema: {
    type: "object",
    properties: {
      managed_month_usd: { type: "number" },
      self_host_month_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "managed_month_usd"],
  },
  outputExample: {
    managed_month_usd: 1500,
    self_host_month_usd: 360,
    verdict: "self_host",
    money_note:
      "browser fleet hosting fit: managed cloud browsers cost at least twice a self-hosted farm at your volume - the rent on other people's Chromium no longer buys anything you need",
    headline:
      "browser fleet hosting fit: 3000 browser-hours/month on managed rails costs 1500 USD versus 360 USD self-hosted (120 infra + 240 ops labor)",
    action:
      "self-host the steady baseline (open-source engines like Kitesurf or plain Chromium on Workers or containers), rent managed browsers only for burst days, and re-run this tool quarterly as both price sheets move",
    formula_note:
      "managed_month_usd = browser_hours_month * managed_usd_per_hour; self_host_month_usd = self_host_infra_usd_month + self_host_ops_hours_month * ops_usd_hour; verdict = self_host if managed_month_usd > 2*self_host_month_usd, managed if self_host_month_usd > 2*managed_month_usd, else hybrid.",
  },
  validate(q) {
    const browser_hours_month = Number(q?.browser_hours_month);
    if (!Number.isFinite(browser_hours_month) || browser_hours_month < 0) return { ok: false, error: "BROWSER_HOURS_MONTH_INVALID (number >= 0)" };
    const managed_usd_per_hour = Number(q?.managed_usd_per_hour);
    if (!Number.isFinite(managed_usd_per_hour) || managed_usd_per_hour < 0) return { ok: false, error: "MANAGED_USD_PER_HOUR_INVALID (number >= 0)" };
    const self_host_infra_usd_month = Number(q?.self_host_infra_usd_month);
    if (!Number.isFinite(self_host_infra_usd_month) || self_host_infra_usd_month < 0) return { ok: false, error: "SELF_HOST_INFRA_USD_MONTH_INVALID (number >= 0)" };
    const self_host_ops_hours_month = Number(q?.self_host_ops_hours_month);
    if (!Number.isFinite(self_host_ops_hours_month) || self_host_ops_hours_month < 0) return { ok: false, error: "SELF_HOST_OPS_HOURS_MONTH_INVALID (number >= 0)" };
    const ops_usd_hour = Number(q?.ops_usd_hour);
    if (!Number.isFinite(ops_usd_hour) || ops_usd_hour < 0) return { ok: false, error: "OPS_USD_HOUR_INVALID (number >= 0)" };
    return {
      ok: true,
      value: {
        browser_hours_month,
        managed_usd_per_hour,
        self_host_infra_usd_month,
        self_host_ops_hours_month,
        ops_usd_hour,
      },
    };
  },
  run(v) {
    const check = browserFleetHostingFitTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return browserFleetHostingFit(check.value);
  },
};

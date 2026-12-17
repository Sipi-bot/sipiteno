// x402-workspace-mcp-quota-fit: Google Workspace agent-access quota and
// billing exposure. From 2027-02-01 external AI agents that call Gmail,
// Drive or Calendar REST APIs directly are held to Standard Tier quotas
// regardless of the tier a project paid for (Google quotas page, updated
// 2026-12-09; Workspace Updates post 2026-11-24; coverage PPC Land
// 2026-12-16). Standard Tier gives 5,000 MCP requests/day per project per
// product; the Scaled Tier bills Gmail/Calendar/Drive MCP usage from the
// FIRST successful request from 2027-04-01 and removes the free MCP
// allowance for every server in the project. Sellers, agencies and SaaS
// teams that pipe Claude/ChatGPT agents into Workspace need to know which
// tier they land on and where the silent REST downgrade trap sits.
// Deterministic, offline, no network. News -> product lane from the
// 17 Dec 2026 agentic-economy sweep.

const round2 = (n) => Math.round(n * 100) / 100;
const STANDARD_QUOTA_PER_PRODUCT = 5000;
const SCALED_MCP_BILLING_STARTS = "2027-04-01";
const REST_ENFORCEMENT_STARTS = "2027-02-01";

function workspaceQuotaFit(v) {
  const per_product = Math.ceil(v.mcp_requests_per_day / Math.max(v.products_count, 1));
  const capacity_total = STANDARD_QUOTA_PER_PRODUCT * v.products_count;
  const headroom = capacity_total - v.mcp_requests_per_day;
  const capacity_pct = round2((v.mcp_requests_per_day / capacity_total) * 100);
  const rest_risk = v.direct_rest_requests_per_day > 0;
  const over = per_product > STANDARD_QUOTA_PER_PRODUCT;

  let verdict, money_note, action;
  if (over && v.internal_only === 1) {
    verdict = "apply_internal_exception";
    money_note =
      "Your per-product load is over the 5,000/day Standard quota, but the project only serves users inside one Workspace org - the internal-use exception raises limits for free via a super-admin quota request, no Scaled Tier billing needed";
    action = "have the Workspace super administrator request an internal-use exception quota increase before 2027-02-01 - it stays free and avoids Scaled Tier MCP billing that starts from the first successful request on 2027-04-01";
  } else if (over && v.internal_only === 0) {
    verdict = "move_to_scaled_tier";
    money_note =
      `Per-product load is ${per_product}/day against the 5,000 Standard cap - you need the Scaled Tier, which bills Gmail/Calendar/Drive MCP usage from the FIRST successful request from ${SCALED_MCP_BILLING_STARTS} and strips the free MCP allowance from every server in the whole project (the tier is project-wide, not per-API)`;
    action = `enroll the project in Scaled Tier and file the separate quota increase request now: enforcement is soft until ${SCALED_MCP_BILLING_STARTS}, so moving early buys free headroom - and budget from the first MCP request after that date, including multi-request tools that count as several API calls`;
  } else if (capacity_pct >= 80) {
    verdict = "watch_free_tier_cap";
    money_note =
      `You are at ${capacity_pct}% of the free Standard capacity (${capacity_total}/day across ${v.products_count} products) - one viral agent workflow or one new product on the project pushes you into the Scaled decision before the ${SCALED_MCP_BILLING_STARTS} billing switch`;
    action = "track per-product MCP usage weekly and decide the tier before the free cap bites - remember the Scaled Tier is selected for the whole Cloud project and removes the free MCP allowance for every server in it";
  } else {
    verdict = "within_free_tier";
    money_note =
      `Per-product load ${per_product}/day sits inside the 5,000 Standard quota (${capacity_pct}% of ${capacity_total}/day total) - Standard Tier stays free with no billing account, and REST calls by internal tools keep their own daily no-charge allowances`;
    action = "stay on Standard Tier, keep per-product load under 5,000/day, and re-run this check when you add a product or a new agent workflow";
  }

  if (rest_risk && v.scaled_tier_now === 1) {
    money_note += ` TRAP: from ${REST_ENFORCEMENT_STARTS} external agents calling Workspace REST APIs directly are held to Standard quotas REGARDLESS of your paid tier - your Scaled billing buys MCP headroom but does not lift the REST cap, so those ${v.direct_rest_requests_per_day}/day direct REST calls will throttle even while you pay`;
    action += ` Immediately migrate the ${v.direct_rest_requests_per_day}/day direct-REST agent traffic onto Google's Workspace MCP servers or CLI before ${REST_ENFORCEMENT_STARTS} - on the REST path your paid tier does not count`;
  } else if (rest_risk) {
    money_note += ` Watch: from ${REST_ENFORCEMENT_STARTS} external agents calling REST directly are held to Standard quotas regardless of tier - ${v.direct_rest_requests_per_day}/day of direct REST agent traffic is a downgrade trap waiting for whoever pays for headroom`;
    action += " Plan the migration of direct-REST agent calls onto the Workspace MCP servers before 2027-02-01";
  }

  const quota_exceeded_in_days =
    headroom >= 0 ? -1 : Math.max(1, Math.ceil(Math.abs(headroom) / 10));

  const headline = `Workspace MCP fit: ${v.mcp_requests_per_day}/day across ${v.products_count} products = ${per_product}/day per product (${capacity_pct}% of free capacity) - verdict ${verdict}${rest_risk ? `, ${v.direct_rest_requests_per_day}/day direct-REST agent calls are a downgrade trap from ${REST_ENFORCEMENT_STARTS}` : ""}`;

  return {
    per_product_requests_per_day: per_product,
    standard_capacity_per_product: STANDARD_QUOTA_PER_PRODUCT,
    standard_capacity_total_daily: capacity_total,
    headroom_requests_per_day: headroom,
    capacity_pct_used: capacity_pct,
    quota_exceeded_in_days: quota_exceeded_in_days,
    rest_downgrade_risk: rest_risk,
    scaled_mcp_billing_starts: SCALED_MCP_BILLING_STARTS,
    rest_enforcement_starts: REST_ENFORCEMENT_STARTS,
    verdict,
    money_note,
    action,
    headline,
    formula_note:
      "per_product = ceil(mcp_requests_per_day / products_count) against the 5,000/day Standard quota per project per product; capacity_total = 5000 * products_count; quota_exceeded_in_days is -1 while headroom is non-negative; verdicts in priority order: apply_internal_exception (over quota + internal_only, free higher limits via super admin), move_to_scaled_tier (over quota + external users, billed from first successful MCP request from 2027-04-01, project-wide tier switch removes free MCP allowance), watch_free_tier_cap (>=80% of capacity), within_free_tier otherwise; rest_downgrade_risk flags external agents on direct REST, which Standard-quota rules cap from 2027-02-01 regardless of paid tier. Source: Google Workspace quotas page updated 2026-12-09 + Workspace Updates post 2026-11-24.",
  };
}

export const x402WorkspaceMcpQuotaFitTool = {
  slug: "x402-workspace-mcp-quota-fit",
  path: "/api/x402/x402-workspace-mcp-quota-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Workspace MCP Quota Fit",
  tags: ["x402", "google-workspace", "mcp", "apis"],
  description:
    "x402-workspace-mcp-quota-fit: from 2027-02-01 Google holds external agents calling Workspace REST directly to Standard quotas no matter what tier you pay, and from 2027-04-01 the Scaled Tier bills Gmail/Calendar/Drive MCP from the first request. Send your MCP volume and get the tier verdict: free tier, internal exception, Scaled move, REST downgrade trap. Send mcp_requests_per_day=, products_count=, direct_rest_requests_per_day=, scaled_tier_now=, internal_only=. $0.002 on Base.",
  params: {
    mcp_requests_per_day: { description: "external-agent MCP requests per day across your Workspace products, integer, required" },
    products_count: { description: "how many of the tiered Workspace products the project hits (Gmail, Drive, Calendar, ...), 1-8, integer, required" },
    direct_rest_requests_per_day: { description: "external-agent calls hitting Workspace REST APIs directly (not MCP), integer, required" },
    scaled_tier_now: { description: "1 if the Cloud project is already on Scaled Tier, 0 if Standard, required" },
    internal_only: { description: "1 if only users inside one Workspace organisation use the project, 0 if external users too, required" },
  },
  required: ["mcp_requests_per_day", "products_count", "direct_rest_requests_per_day", "scaled_tier_now", "internal_only"],
  exampleQuery: {
    mcp_requests_per_day: "24000",
    products_count: "3",
    direct_rest_requests_per_day: "8000",
    scaled_tier_now: "1",
    internal_only: "0",
  },
  outputSchema: {
    type: "object",
    properties: {
      per_product_requests_per_day: { type: "integer" },
      standard_capacity_per_product: { type: "integer" },
      standard_capacity_total_daily: { type: "integer" },
      headroom_requests_per_day: { type: "integer" },
      capacity_pct_used: { type: "number" },
      quota_exceeded_in_days: { type: "integer" },
      rest_downgrade_risk: { type: "boolean" },
      scaled_mcp_billing_starts: { type: "string" },
      rest_enforcement_starts: { type: "string" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: [
      "per_product_requests_per_day",
      "standard_capacity_per_product",
      "standard_capacity_total_daily",
      "headroom_requests_per_day",
      "capacity_pct_used",
      "quota_exceeded_in_days",
      "rest_downgrade_risk",
      "scaled_mcp_billing_starts",
      "rest_enforcement_starts",
      "verdict",
      "money_note",
      "action",
      "headline",
      "formula_note",
    ],
  },
  outputExample: {
    per_product_requests_per_day: 8000,
    standard_capacity_per_product: 5000,
    standard_capacity_total_daily: 15000,
    headroom_requests_per_day: -9000,
    capacity_pct_used: 160,
    quota_exceeded_in_days: 900,
    rest_downgrade_risk: true,
    scaled_mcp_billing_starts: "2027-04-01",
    rest_enforcement_starts: "2027-02-01",
    verdict: "move_to_scaled_tier",
    money_note:
      "Per-product load is 8000/day against the 5,000 Standard cap - you need the Scaled Tier, which bills Gmail/Calendar/Drive MCP usage from the FIRST successful request from 2027-04-01 and strips the free MCP allowance from every server in the whole project (the tier is project-wide, not per-API) TRAP: from 2027-02-01 external agents calling Workspace REST APIs directly are held to Standard quotas REGARDLESS of your paid tier - your Scaled billing buys MCP headroom but does not lift the REST cap, so those 8000/day direct REST calls will throttle even while you pay",
    action:
      "enroll the project in Scaled Tier and file the separate quota increase request now: enforcement is soft until 2027-04-01, so moving early buys free headroom - and budget from the first MCP request after that date, including multi-request tools that count as several API calls Immediately migrate the 8000/day direct-REST agent traffic onto Google's Workspace MCP servers or CLI before 2027-02-01 - on the REST path your paid tier does not count",
    headline:
      "Workspace MCP fit: 24000/day across 3 products = 8000/day per product (160% of free capacity) - verdict move_to_scaled_tier, 8000/day direct-REST agent calls are a downgrade trap from 2027-02-01",
    formula_note:
      "per_product = ceil(mcp_requests_per_day / products_count) against the 5,000/day Standard quota per project per product; capacity_total = 5000 * products_count; quota_exceeded_in_days is -1 while headroom is non-negative; verdicts in priority order: apply_internal_exception (over quota + internal_only, free higher limits via super admin), move_to_scaled_tier (over quota + external users, billed from first successful MCP request from 2027-04-01, project-wide tier switch removes free MCP allowance), watch_free_tier_cap (>=80% of capacity), within_free_tier otherwise; rest_downgrade_risk flags external agents on direct REST, which Standard-quota rules cap from 2027-02-01 regardless of paid tier. Source: Google Workspace quotas page updated 2026-12-09 + Workspace Updates post 2026-11-24.",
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
    const mcp = num("mcp_requests_per_day", { int: true, min: 0, max: 100000000 });
    if (!mcp.ok) return mcp;
    const products = num("products_count", { int: true, min: 1, max: 8 });
    if (!products.ok) return products;
    const rest = num("direct_rest_requests_per_day", { int: true, min: 0, max: 100000000 });
    if (!rest.ok) return rest;
    const scaled = num("scaled_tier_now", { int: true, min: 0, max: 1 });
    if (!scaled.ok) return scaled;
    const internal = num("internal_only", { int: true, min: 0, max: 1 });
    if (!internal.ok) return internal;
    return {
      ok: true,
      value: {
        mcp_requests_per_day: mcp.n,
        products_count: products.n,
        direct_rest_requests_per_day: rest.n,
        scaled_tier_now: scaled.n,
        internal_only: internal.n,
      },
    };
  },
  run(v) {
    return workspaceQuotaFit(v);
  },
};

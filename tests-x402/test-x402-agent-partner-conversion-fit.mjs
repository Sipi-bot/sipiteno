// tests-x402/test-x402-agent-partner-conversion-fit.mjs
import { agentPartnerConversionFitTool as t } from "../api/_lib/x402tools/x402-agent-partner-conversion-fit.mjs";
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL:", n); } };

ok("slug", t.slug === "x402-agent-partner-conversion-fit");
ok("path", t.path === "/api/x402/x402-agent-partner-conversion-fit");
ok("priceAtomic", t.priceAtomic === 2000);
ok("desc<=500", t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("example covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);

const r = t.run(t.validate(t.exampleQuery).value);
ok("baseline 100", r.baseline_orders === 100);
ok("partner 300", r.partner_orders === 300);
ok("incremental 200", r.incremental_orders === 200);
ok("revenue 17000", r.incremental_revenue_usd_month === 17000);
ok("fee 850", r.partner_fee_usd_month === 850);
ok("cost 1250", r.total_cost_usd_month === 1250);
ok("net 15750", r.net_usd_month === 15750);
ok("verdict join", r.verdict === "join_partnership");
ok("headline", r.headline.includes("net $15750/mo") && r.headline.includes("join_partnership"));

// uplift below market benchmark -> insufficient_uplift regardless of net
const low = t.run(t.validate({ ...t.exampleQuery, uplift_multiple: 1.2 }).value);
ok("low uplift verdict", low.verdict === "insufficient_uplift");
ok("low uplift still positive net", low.net_usd_month > 0);

// heavy fee makes net negative -> skip
const skip = t.run(t.validate({ ...t.exampleQuery, uplift_multiple: 1.5, partner_fee_pct: 30, integration_cost_usd_month: 5000 }).value);
ok("skip verdict", skip.verdict === "skip_partnership");
ok("skip net negative", skip.net_usd_month < 0);

ok("deterministic", JSON.stringify(r) === JSON.stringify(t.run(t.validate(t.exampleQuery).value)));
ok("outputExample matches run", JSON.stringify(r) === JSON.stringify(t.outputExample));

// validate errors
ok("missing sessions", t.validate({}).error === "missing_monthly_agent_sessions");
ok("bad int", t.validate({ ...t.exampleQuery, monthly_agent_sessions: 1.5 }).error === "bad_monthly_agent_sessions");
ok("bad uplift min", t.validate({ ...t.exampleQuery, uplift_multiple: 0 }).error === "bad_uplift_multiple");

console.log(`PASS: ${pass} FAIL: ${fail}`);
process.exit(fail ? 1 : 0);

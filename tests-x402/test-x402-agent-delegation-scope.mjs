
import { makeDelegation, checkDelegation, DELEGATION_VERSION, delegationScopeTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-agent-delegation-scope.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const ds = makeDelegation({
  principal: "orchestrator-A",
  daily_budget_usdc: 2,
  sub_agents: [
    { id: "scraper", role: "research", max_per_call_usdc: 0.002, allowed_domains: ["sipiteno.com"] },
    { id: "buyer", role: "procure", max_per_call_usdc: 0.05, revoked: true },
    { id: "floater" },
  ],
});
check("version", ds.version === "ds.v1");
check("reserve 20pct", ds.reserved_for_principal === 0.4);
check("sub count", ds.sub_agents.length === 3);
check("default caps", ds.sub_agents[2].max_per_call_usdc === 0.005);

const a = checkDelegation(ds, "scraper", { endpoint_url: "https://sipiteno.com/api/x", amount_usdc: 0.002 });
check("allow", a.decision === "allow");

const d1 = checkDelegation(ds, "ghost", { endpoint_url: "https://a.com/x", amount_usdc: 0.001 });
check("unknown denied", d1.decision === "deny" && d1.reasons[0].includes("not in the delegation"));

const d2 = checkDelegation(ds, "buyer", { endpoint_url: "https://a.com/x", amount_usdc: 0.001 });
check("revoked denied", d2.reasons.some(r => r.includes("revoked")));

const d3 = checkDelegation(ds, "scraper", { endpoint_url: "https://other.com/x", amount_usdc: 0.001 });
check("domain denied", d3.reasons.some(r => r.includes("allowlist")));

const d4 = checkDelegation(ds, "scraper", { endpoint_url: "https://sipiteno.com/x", amount_usdc: 0.01 });
check("over sub cap", d4.reasons.some(r => r.includes("per-call cap")));

const big = makeDelegation({ daily_budget_usdc: 2, sub_agents: [{ id: "big", max_per_call_usdc: 2 }] });
const d5 = checkDelegation(big, "big", { endpoint_url: "https://x.com/a", amount_usdc: 1.9 });
check("parent reserve blocks", d5.reasons.some(r => r.includes("parent budget")));

const d6 = checkDelegation(big, "big", { endpoint_url: "https://x.com/a", amount_usdc: 1.6 });
check("under reserve ok", d6.decision === "allow");

const d7 = checkDelegation(ds, "floater", { endpoint_url: "bogus", amount_usdc: 0.001 });
check("bad url denied", d7.decision === "deny" && d7.reasons[0].includes("absolute https"));

check("DELEGATION_VERSION", DELEGATION_VERSION === "ds.v1");
check("slug", delegationScopeTool.slug === "x402-agent-delegation-scope");
check("desc slug", delegationScopeTool.description.includes("x402-agent-delegation-scope"));
check("desc <= 500", delegationScopeTool.description.length <= 500);
check("bad mode", delegationScopeTool.validate({ mode: "x" })?.error === "mode_must_be_make_or_check");
check("no subs", delegationScopeTool.validate({ mode: "make" })?.error === "sub_agents_required_for_make");
check("bad json subs", delegationScopeTool.validate({ sub_agents: "{oops" })?.error === "sub_agents_not_valid_json");
check("not array", delegationScopeTool.validate({ sub_agents: "\"x\"" })?.error === "sub_agents_must_be_array");
check("bad budget", delegationScopeTool.validate({ sub_agents: "[]", daily_budget_usdc: 5000 })?.error === "budget_out_of_sane_range");
check("make ok", delegationScopeTool.validate({ sub_agents: "[]" })?.ok === true);
check("check needs spec", delegationScopeTool.validate({ mode: "check" })?.error === "spec_required_for_check");
check("check ok", delegationScopeTool.validate({ mode: "check", spec: "{}", sub_id: "s", endpoint_url: "https://a.com", amount_usdc: 0.001 })?.ok === true);

const run1 = await delegationScopeTool.run({ mode: "make", daily_budget_usdc: 2, sub_agents: [{ id: "s1", max_per_call_usdc: 0.003 }] });
check("make run ok", run1.ok && run1.result.spec.version === "ds.v1");
check("make self-check", run1.result.self_check.unknown_sub_denied === true);

const specJson = JSON.stringify(run1.result.spec);
const run2 = await delegationScopeTool.run({ mode: "check", spec: specJson, sub_id: "s1", endpoint_url: "https://a.com/x", amount_usdc: 0.002 });
check("check allow (no allowlist)", run2.result.decision === "allow");
const run3 = await delegationScopeTool.run({ mode: "check", spec: specJson, sub_id: "nope", endpoint_url: "https://a.com/x", amount_usdc: 0.002 });
check("check deny unknown", run3.result.decision === "deny");
const run4 = await delegationScopeTool.run({ mode: "check", spec: "junk", sub_id: "s1", endpoint_url: "https://a.com", amount_usdc: 0.001 });
check("broken spec deny", run4.result.decision === "deny");

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

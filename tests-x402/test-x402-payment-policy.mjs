
import { makePolicy, evaluatePayment, POLICY_VERSION, paymentPolicyTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-payment-policy.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const p = makePolicy({ max_per_call_usdc: 0.01, allowed_domains: ["sipiteno.com", "https://www.ontarioprotocol.com"], blocked_domains: ["scam.example"] });
check("version pp.v1", p.version === "pp.v1");
check("cap", p.limits.max_per_call_usdc === 0.01);
check("default hourly", p.limits.max_hourly_usdc === 0.25);
check("allowlist normalized", p.domains.allowed.includes("ontarioprotocol.com") && p.domains.allowed.includes("sipiteno.com"));
check("strict when allowlist", p.domains.strict_allowlist === true);
check("defaults strict false without list", makePolicy({}).domains.strict_allowlist === false);

const a1 = evaluatePayment(p, { endpoint_url: "https://sipiteno.com/api/x", amount_usdc: 0.002 });
check("allow in-range", a1.decision === "allow");
check("no failure reasons", a1.reasons.length === 1 && a1.reasons[0].includes("passed"));

const d1 = evaluatePayment(p, { endpoint_url: "https://sipiteno.com/api/x", amount_usdc: 0.5 });
check("deny over cap", d1.decision === "deny");
check("cap reason", d1.reasons.some(r => r.includes("per-call cap")));

const d2 = evaluatePayment(p, { endpoint_url: "http://sipiteno.com/api/x", amount_usdc: 0.002 });
check("deny non-https", d2.reasons.some(r => r.includes("https")));

const d3 = evaluatePayment(p, { endpoint_url: "https://scam.example/pay", amount_usdc: 0.002 });
check("deny blocked", d3.reasons.some(r => r.includes("blocked list")));

const d4 = evaluatePayment(p, { endpoint_url: "https://random.example/api", amount_usdc: 0.002 });
check("deny strict allowlist", d4.reasons.some(r => r.includes("strict allowlist")));

const d5 = evaluatePayment(p, { endpoint_url: "not a url", amount_usdc: 0.002 });
check("deny unparseable", d5.decision === "deny" && d5.checks.request_parsed === false);

const d6 = evaluatePayment(p, { endpoint_url: "https://sipiteno.com/api/x", amount_usdc: NaN });
check("deny invalid amount", d6.reasons.some(r => r.includes("amount_usdc")));

const p2 = makePolicy({});
const a2 = evaluatePayment(p2, { endpoint_url: "https://anything.example/api", amount_usdc: 0.005 });
check("open policy allows unknown domain", a2.decision === "allow");
check("cap default 0.01", p2.limits.max_per_call_usdc === 0.01);

check("POLICY_VERSION", POLICY_VERSION === "pp.v1");

// tool shape
check("slug", paymentPolicyTool.slug === "x402-payment-policy");
check("desc slug", paymentPolicyTool.description.includes("x402-payment-policy"));
check("desc <= 500", paymentPolicyTool.description.length <= 500);
check("price 2000", paymentPolicyTool.priceAtomic === 2000);

// validate
check("bad mode", paymentPolicyTool.validate({ mode: "nope" })?.error === "mode_must_be_policy_or_evaluate");
check("bad budget", paymentPolicyTool.validate({ budget_usdc: 999 })?.error === "budget_out_of_sane_range");
check("policy mode ok", paymentPolicyTool.validate({})?.ok === true);
check("evaluate needs policy", paymentPolicyTool.validate({ mode: "evaluate" })?.error === "policy_required_for_evaluate");
check("evaluate needs url", paymentPolicyTool.validate({ mode: "evaluate", policy: "{}" })?.error === "endpoint_url_required_for_evaluate");
check("evaluate needs amount", paymentPolicyTool.validate({ mode: "evaluate", policy: "{}", endpoint_url: "https://a.com" })?.error === "amount_usdc_required_for_evaluate");
check("evaluate ok", paymentPolicyTool.validate({ mode: "evaluate", policy: "{}", endpoint_url: "https://a.com", amount_usdc: 0.001 })?.ok === true);

// runs (offline)
const run1 = await paymentPolicyTool.run({ mode: "policy", budget_usdc: 0.005, allowed_domains: "sipiteno.com" });
check("policy run ok", run1.ok === true);
check("policy run version", run1.result.policy.version === "pp.v1");
check("self-check denied", run1.result.self_check.test_request_denied === true);

const pol = JSON.stringify(run1.result.policy);
const run2 = await paymentPolicyTool.run({ mode: "evaluate", policy: pol, endpoint_url: "https://sipiteno.com/api/x402/x402-seller-safety", amount_usdc: 0.002 });
check("evaluate allow", run2.result.decision === "allow");
const run3 = await paymentPolicyTool.run({ mode: "evaluate", policy: pol, endpoint_url: "https://evil.example/pay", amount_usdc: 0.002 });
check("evaluate deny", run3.result.decision === "deny");
const run4 = await paymentPolicyTool.run({ mode: "evaluate", policy: "not json", endpoint_url: "https://a.com", amount_usdc: 0.001 });
check("broken policy deny", run4.result.decision === "deny");

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

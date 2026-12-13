
import { makeAllowlist, evaluateVendor, VA_VERSION, vendorAllowlistTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-vendor-allowlist.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const input = {
  owner: "agent-owner.example",
  vendors: [
    { name: "Example Data", domain: "https://Shop.Billing.Example.com/checkout", category: "data", max_atomic_per_call: 500 },
    { name: "AgentPay UK", domain: "http://WWW.AgentPay.co.uk/api", category: "saas", max_atomic_per_call: 300 },
    { name: "Example Data copy", domain: "shop.billing.example.com", category: "data", max_atomic_per_call: 100 },
  ],
  max_total_spend_atomic_per_day: 10000,
  human_approval_above_atomic: 500,
  expires_at: "2027-01-01T00:00:00Z",
};
const spec = makeAllowlist(input);
check("version const", VA_VERSION === "va.v1");
check("spec version", spec.version === "va.v1");
check("owner kept", spec.owner === "agent-owner.example");
check("domains normalized", spec.allow_domains.includes("example.com") && spec.allow_domains.includes("agentpay.co.uk"));
check("domains lowercase", spec.allow_domains.every((d) => d === d.toLowerCase() && !d.includes("/")));
check("domains deduped", spec.allow_domains.length === 2 && spec.vendor_count === 2);
check("caps kept", spec.max_total_spend_atomic_per_day === 10000 && spec.human_approval_above_atomic === 500);
check("expires kept", spec.expires_at === "2027-01-01T00:00:00Z");
check("checksum hex64", /^[0-9a-f]{64}$/.test(spec.checksum));
check("self_check passed", spec.self_check && spec.self_check.passed === true && spec.self_check.probe === "off-list denied");

const now = "2026-12-13T00:00:00Z";
const eOk = evaluateVendor(spec, { domain: "https://shop.billing.example.com/pay", amount_atomic: 400, category: "data" }, now);
check("allowed", eOk.verdict === "allowed" && eOk.spec_version === "va.v1");
check("allowed flags", eOk.flags.domain_listed === true && eOk.flags.amount_over_threshold === false && eOk.flags.expired === false);
check("allowed headline/action", !!eOk.headline && !!eOk.action && !!eOk.source_note);

const eHuman = evaluateVendor(spec, { domain: "agentpay.co.uk", amount_atomic: 900 }, now);
check("human approval", eHuman.verdict === "human_approval_required" && eHuman.flags.amount_over_threshold === true && eHuman.flags.domain_listed === true);

const eOff = evaluateVendor(spec, { domain: "rogue-seller.example", amount_atomic: 10 }, now);
check("denied not listed", eOff.verdict === "denied_not_listed" && eOff.flags.domain_listed === false);

const eExp = evaluateVendor(spec, { domain: "shop.billing.example.com", amount_atomic: 100 }, "2027-06-01T00:00:00Z");
check("denied expired", eExp.verdict === "denied_expired" && eExp.flags.expired === true);

check("validate bad mode", vendorAllowlistTool.validate({ mode: "x" })?.error === "BAD_MODE");
check("validate no vendors", vendorAllowlistTool.validate({ owner: "o", vendors: "[]", max_total_spend_atomic_per_day: 1, human_approval_above_atomic: 1, expires_at: "2027-01-01T00:00:00Z" })?.error === "MISSING_VENDORS");
check("validate vendor no domain", vendorAllowlistTool.validate({ owner: "o", vendors: '[{"name":"x"},{"name":"y","domain":"a.com"}]', max_total_spend_atomic_per_day: 1, human_approval_above_atomic: 1, expires_at: "x" })?.error === "VENDOR_MISSING_DOMAIN");
check("validate missing fields", vendorAllowlistTool.validate({ owner: "", vendors: '[{"domain":"a.com"}]', expires_at: "x" })?.error === "SPEC_MISSING_FIELDS");
const specJson = JSON.stringify(spec);
check("validate make ok", vendorAllowlistTool.validate({ mode: "make", ...input, vendors: JSON.stringify(input.vendors) })?.ok === true);
check("validate check ok", vendorAllowlistTool.validate({ mode: "check", spec: specJson, domain: "example.com", amount_atomic: 100 })?.ok === true);
check("validate check missing spec", vendorAllowlistTool.validate({ mode: "check" })?.error === "SPEC_MISSING_FIELDS");
const tampered = JSON.stringify({ ...spec, owner: "someone-else.example" });
check("validate checksum mismatch", vendorAllowlistTool.validate({ mode: "check", spec: tampered, domain: "example.com", amount_atomic: 1 })?.error === "CHECKSUM_MISMATCH");
check("validate check missing domain", vendorAllowlistTool.validate({ mode: "check", spec: specJson })?.error === "VENDOR_MISSING_DOMAIN");

check("slug", vendorAllowlistTool.slug === "x402-vendor-allowlist");
check("priceAtomic", vendorAllowlistTool.priceAtomic === 2000);
check("desc slug + <=500", vendorAllowlistTool.description.includes("x402-vendor-allowlist") && vendorAllowlistTool.description.length <= 500);
check("required empty", Array.isArray(vendorAllowlistTool.required) && vendorAllowlistTool.required.length === 0);

const run1 = await vendorAllowlistTool.run({ mode: "make", owner: input.owner, vendors: JSON.stringify(input.vendors), max_total_spend_atomic_per_day: 10000, human_approval_above_atomic: 500, expires_at: "2027-01-01T00:00:00Z" });
check("make run", run1.ok && run1.result.spec.version === "va.v1" && run1.result.spec.vendor_count === 2);
check("make run self_check", run1.result.self_check.passed === true && !!run1.result.headline && !!run1.result.action && !!run1.result.source_note);

const run2 = await vendorAllowlistTool.run({ mode: "check", spec: specJson, domain: "example.com", amount_atomic: 100 });
check("check run allowed", run2.ok && run2.result.verdict === "allowed" && run2.result.headline.includes("allowed"));
const run3 = await vendorAllowlistTool.run({ mode: "check", spec: specJson, domain: "rogue.example", amount_atomic: 1 });
check("check run denied", run3.result.verdict === "denied_not_listed");

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

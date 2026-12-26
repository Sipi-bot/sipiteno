// Third-party Kristo seller-verification next_steps on x402 pre-pay checks.
// Run: node tests-x402/test-kristo-seller-next-step.mjs
import handler from "../api/x402/[tool].mjs";
import mcpHandler from "../api/mcp-x402.mjs";
import vendorRiskHandler from "../api/mcp-vendor-risk.mjs";
import osintHandler from "../api/mcp-osint.mjs";
import { servePaid } from "../api/_lib/x402-paid.mjs";
import { sellerQualificationTool } from "../api/_lib/x402tools/x402-seller-qualification.mjs";
import { runCounterpartyPreclearance } from "../api/_lib/counterparty-preclearance.mjs";
import {
  attachSellerNextSteps,
  buildKristoSellerNextStep,
  DEFAULT_KRISTO_VERIFY_SELLER_REFERRAL_URL,
  KRISTO_NEXT_STEP_DISCLOSURE,
  KRISTO_NEXT_STEP_LABEL,
  KRISTO_NEXT_STEP_NAME,
  KRISTO_NEXT_STEP_NOTE,
  KRISTO_NEXT_STEP_WHEN,
  KRISTO_VERIFY_SELLER_ANSWERS,
  KRISTO_VERIFY_SELLER_LISTING_ID,
  KRISTO_VERIFY_SELLER_TARGET_URL,
  kristoVerifySellerReferralUrl,
  X402_SELLER_PREPAY_SLUGS,
} from "../api/_lib/kristo-seller-next-step.mjs";

const PAYTO = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;
delete process.env.PAIDBYBOTS_KRISTO_VERIFY_SELLER_URL;
delete process.env.PAIDBYBOTS_KRISTO_VERIFY_SELLER_LISTING_ID;

let passes = 0, fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };

function mkRes() {
  return {
    code: 0, h: {}, body: undefined,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end(b) { if (b !== undefined && this.body === undefined) this.body = b; return this; },
    setHeader(k, v) { this.h[String(k).toLowerCase()] = v; },
  };
}

const fetched = [];
function trackingFetch(impl) {
  return async (url, init) => {
    fetched.push(String(url));
    return impl(url, init);
  };
}

function jsonRes(status, body, headers = {}) {
  const hdrs = { "content-type": "application/json", ...headers };
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (k) => hdrs[String(k).toLowerCase()] || null,
      forEach: (fn) => { for (const [k, v] of Object.entries(hdrs)) fn(v, k); },
    },
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

const htmlPage = `<!doctype html><html><head><title>Example</title></head><body>
<a href="/terms">Terms</a><a href="/privacy">Privacy</a>
<p>We may use your data to train AI models. These terms renew automatically.</p>
</body></html>`;

async function defaultFetch(url) {
  const u = String(url);
  if (u.includes("kristo-intelligence") || u.includes("paidbybots.com/r/")) {
    throw new Error("must not auto-call third-party referral or Kristo: " + u);
  }
  if (u.includes("rdap.org") || u.includes("dns.google") || u.includes("cloudflare-dns") || u.includes("1.1.1.1")) {
    return jsonRes(200, { Status: 0, Answer: [{ data: "example.com." }], events: [{ eventAction: "registration", eventDate: "1995-08-14T04:00:00Z" }], status: ["active"], nameservers: [{ ldhName: "a.iana-servers.net" }] });
  }
  return {
    ok: true, status: 200,
    headers: { get: (k) => (String(k).toLowerCase() === "content-type" ? "text/html" : null), forEach() {} },
    text: async () => htmlPage,
    json: async () => ({}),
  };
}

let ipSeq = 0;
async function preview(slug, query = {}, deps = {}) {
  const res = mkRes();
  ipSeq += 1;
  await handler(
    { method: "GET", headers: { "x-forwarded-for": "kristo-next-" + ipSeq }, query: { tool: slug, ...query } },
    res,
    { env: { SIPI_X402_PAY_TO_WALLET: PAYTO }, fetch: trackingFetch(deps.fetch || defaultFetch), lookup: deps.lookup, ...deps },
  );
  return res;
}

async function rpc(mod, body, deps) {
  const res = mkRes();
  await mod({ method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body }, res, deps);
  return res;
}

function assertStep(step, label) {
  ok(step && step.label === KRISTO_NEXT_STEP_LABEL, label + " labels the step third-party, not Sipiteno");
  ok(step && step.third_party === true && step.not_sipiteno === true, label + " marks third_party and not_sipiteno");
  ok(step && step.auto_called === false, label + " never auto-calls");
  ok(step && step.when === KRISTO_NEXT_STEP_WHEN, label + " is only for before deciding to pay this seller");
  ok(step && step.name === KRISTO_NEXT_STEP_NAME, label + " names what verify-seller answers");
  ok(step && step.answers === KRISTO_VERIFY_SELLER_ANSWERS, label + " states the exact verify-seller question");
  ok(step && step.not_a_honesty_or_safety_verdict === true, label + " is not a honesty or safety verdict");
  ok(step && step.note === KRISTO_NEXT_STEP_NOTE, label + " note matches the Kristo wording");
  ok(step && /whether this payTo address has been paid by anyone other than its own operator/.test(String(step.note || "")), label + " note uses the exact verify-seller answer");
  ok(step && /on-chain payment history/.test(String(step.note || "")), label + " note says on-chain payment history");
  ok(step && /NOT a verdict on whether the seller is honest or safe/.test(String(step.note || "")), label + " note says it is not a honesty or safety verdict");
  ok(step && step.disclosure === KRISTO_NEXT_STEP_DISCLOSURE, label + " discloses the Sipiteno referral share");
  ok(step && /referral share/i.test(String(step.disclosure || "")), label + " disclosure mentions referral share");
  ok(step && /whether this payTo address has been paid by anyone other than its own operator/.test(String(step.disclosure || "")), label + " disclosure uses the exact verify-seller answer");
  ok(step && /NOT a verdict on whether the seller is honest or safe/.test(String(step.disclosure || "")), label + " disclosure says it is not a honesty or safety verdict");
  ok(step && step.price_usd === "0.05" && step.network === "eip155:8453" && step.protocol === "x402", label + " quotes $0.05 x402 on Base");
  ok(step && step.url === DEFAULT_KRISTO_VERIFY_SELLER_REFERRAL_URL, label + " uses the default PaidByBots /r/ URL");
  ok(step && step.listing_id === KRISTO_VERIFY_SELLER_LISTING_ID, label + " carries the Kristo verify-seller listing id");
  ok(step && step.target_url === KRISTO_VERIFY_SELLER_TARGET_URL, label + " names the Kristo verify-seller target");
  ok(step && /^0x[a-fA-F0-9]{40}$/.test(String(step.params && step.params.receiver || "")), label + " fills a real Base payTo, never a placeholder");
}

ok(kristoVerifySellerReferralUrl({}) === "https://paidbybots.com/r/hv0e67a0a2bc8bb39f46927a3", "default referral URL uses listing hv0e67a0a2bc8bb39f46927a3");
ok(
  kristoVerifySellerReferralUrl({ PAIDBYBOTS_KRISTO_VERIFY_SELLER_URL: "https://paidbybots.com/r/custom-listing" }) === "https://paidbybots.com/r/custom-listing",
  "PAIDBYBOTS_KRISTO_VERIFY_SELLER_URL overrides the default",
);
ok(
  kristoVerifySellerReferralUrl({ PAIDBYBOTS_KRISTO_VERIFY_SELLER_LISTING_ID: "hvdeadbeef" }) === "https://paidbybots.com/r/hvdeadbeef",
  "listing id env rebuilds the /r/ URL",
);

const untouched = attachSellerNextSteps({ verdict: "allow", charged: false }, { slug: "email-check" });
ok(!untouched.next_steps, "email-check is not an x402 seller pre-pay check");
const legal = attachSellerNextSteps({ verdict: "allow" }, { slug: "vendor-legal-audit" });
ok(!legal.next_steps, "vendor-legal-audit does not carry the Kristo suggestion");
const iban = attachSellerNextSteps({ valid: true }, { slug: "iban-check" });
ok(!iban.next_steps, "iban-check does not carry the Kristo suggestion");
const health = attachSellerNextSteps({ verdict: "ok" }, { slug: "x402-seller-health" });
ok(!health.next_steps, "seller-health is seller-ops, not a buyer pre-pay check");
const domainTrust = attachSellerNextSteps(
  { domain: "example.com", payTo: "0xB4FcF8ef52b5DC275924AeD2baE94FE6cb7fC844" },
  { slug: "domain-trust" },
);
ok(!domainTrust.next_steps, "domain-trust does not carry the Kristo suggestion");
const trustCheck = attachSellerNextSteps(
  { verdict: "allow", payTo: "0xB4FcF8ef52b5DC275924AeD2baE94FE6cb7fC844" },
  { slug: "trust-check" },
);
ok(!trustCheck.next_steps, "trust-check does not carry the Kristo suggestion");
const preclear = attachSellerNextSteps(
  { verdict: "allow", paid_upgrade: { payTo: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85" } },
  { slug: "counterparty-preclearance" },
);
ok(!preclear.next_steps, "counterparty-preclearance does not carry the Kristo suggestion");

const noPayTo = attachSellerNextSteps({ verdict: "allow" }, { slug: "preflight" });
ok(!noPayTo.next_steps, "preflight omits next_steps when no Base payTo was observed");
const sipitenoUpgradeOnly = attachSellerNextSteps(
  { verdict: "allow", paid_upgrade: { payTo: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85" } },
  { slug: "preflight" },
);
ok(!sipitenoUpgradeOnly.next_steps, "Sipiteno paid_upgrade payTo is not treated as the seller receiver");

const attached = attachSellerNextSteps(
  { verdict: "allow", cheapest_usdc_option: { payTo: "0xB4FcF8ef52b5DC275924AeD2baE94FE6cb7fC844" } },
  { slug: "preflight" },
);
ok(Array.isArray(attached.next_steps) && attached.next_steps.length === 1, "preflight result gains next_steps[]");
ok(attached.verdict === "allow", "existing preflight fields stay intact");
assertStep(attached.next_steps[0], "preflight");
ok(attached.next_steps[0].params.receiver === "0xB4FcF8ef52b5DC275924AeD2baE94FE6cb7fC844", "preflight next step fills the seller payTo when present");

const again = attachSellerNextSteps(attached, { slug: "preflight" });
ok(again.next_steps.length === 1, "attach is idempotent");

ok(
  [...X402_SELLER_PREPAY_SLUGS].sort().join(",") === [
    "bundle-x402-seller-audit",
    "preflight",
    "x402-check-endpoint",
    "x402-payee-binding-check",
    "x402-payto-stability",
    "x402-seller-qualification",
    "x402-seller-safety",
    "x402-seller-score",
    "x402-seller-standing",
  ].sort().join(","),
  "allowlist is the pre-decision seller checks only",
);

for (const slug of X402_SELLER_PREPAY_SLUGS) {
  const withPayTo = attachSellerNextSteps(
    { ok: true, result: { pay_to: "0xB4FcF8ef52b5DC275924AeD2baE94FE6cb7fC844" } },
    { slug },
  );
  ok(Array.isArray(withPayTo.next_steps) && withPayTo.next_steps[0].label === KRISTO_NEXT_STEP_LABEL, slug + " is on the pre-pay allowlist when a Base payTo was observed");
  const withoutPayTo = attachSellerNextSteps({ ok: true }, { slug });
  ok(!withoutPayTo.next_steps, slug + " omits next_steps without an observed Base payTo");
}

let r = await preview("x402-seller-qualification-preview", { unique_buyers: "7", total_received_tx: "40", self_paid_tx: "5", test_tx: "3" });
ok(r.code === 200 && r.body && r.body.preview === true && r.body.charged === false, "seller-qualification preview stays free");
ok(r.body && r.body.result && r.body.result.verdict === "qualified_seller", "seller-qualification preview keeps the original verdict");
ok(!r.body.next_steps, "seller-qualification preview omits next_steps when it did not observe a Base payTo");

r = await preview("email-check-preview", { email: "a@example.com" });
ok(r.code === 200 && r.body && r.body.preview === true, "email-check preview still works");
ok(!r.body.next_steps, "email-check preview has no Kristo next_steps");

r = await preview("domain-trust-preview", { domain: "example.com" }, { lookup: async () => [{ address: "1.1.1.1", family: 4 }] });
ok(r.code === 200 && r.body && r.body.result && r.body.result.domain === "example.com", "domain-trust preview still returns the domain verdict");
ok(!r.body.next_steps, "domain-trust preview has no Kristo next_steps");

const sellerPayTo = "0xB4FcF8ef52b5DC275924AeD2baE94FE6cb7fC844";
async function preflightFetch(url) {
  const u = String(url);
  if (u.includes("kristo-intelligence") || u.includes("paidbybots.com/r/")) {
    throw new Error("must not auto-call third-party referral or Kristo: " + u);
  }
  if (u.includes("api.cdp.coinbase.com")) {
    return jsonRes(200, { items: [] });
  }
  return jsonRes(402, {
    x402Version: 2,
    accepts: [{
      scheme: "exact",
      network: "eip155:8453",
      amount: "2000",
      payTo: sellerPayTo,
      asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    }],
  });
}
r = await preview(
  "preflight-preview",
  { url: "https://seller.example/api/paid" },
  { fetch: preflightFetch, lookup: async () => [{ address: "1.1.1.1", family: 4 }] },
);
ok(r.code === 200 && r.body && r.body.preview === true, "preflight preview stays free");
ok(r.body && r.body.result && (r.body.result.pay_to === sellerPayTo || (r.body.result.cheapest_usdc_option && r.body.result.cheapest_usdc_option.pay_to === sellerPayTo) || JSON.stringify(r.body.result).includes(sellerPayTo)), "preflight preview observed the seller Base payTo");
ok(Array.isArray(r.body.next_steps) && r.body.next_steps.length === 1, "preflight preview adds next_steps when a Base payTo was observed");
assertStep(r.body.next_steps[0], "preflight preview");
ok(r.body.next_steps[0].params.receiver.toLowerCase() === sellerPayTo.toLowerCase(), "preflight preview next step uses the observed seller payTo");

r = await preview("iban-check-preview", { iban: "GB29NWBK60161331926819" });
ok(r.code === 200 && !r.body.next_steps, "iban-check preview has no Kristo next_steps");

const paidRes = mkRes();
await servePaid(
  sellerQualificationTool,
  { method: "GET", headers: {}, query: { unique_buyers: "7", total_received_tx: "40" } },
  paidRes,
  { env: { SIPI_X402_PAY_TO_WALLET: PAYTO }, fetch: trackingFetch(defaultFetch) },
);
ok(paidRes.code === 402, "unpaid seller-qualification HTTP still returns 402");
ok(paidRes.body && !paidRes.body.next_steps, "402 challenge does not add next_steps");

const deps = {
  fetch: trackingFetch(defaultFetch),
  lookup: async () => [{ address: "1.1.1.1", family: 4 }],
  env: { SIPI_X402_PAY_TO_WALLET: PAYTO },
};

r = await rpc(vendorRiskHandler, {
  jsonrpc: "2.0", id: 1, method: "tools/call",
  params: { name: "counterparty_preclearance", arguments: { domain: "example.com", name: "Example Corp", iban: "GB29NWBK60161331926819" } },
}, deps);
const bundle = r.body.result && r.body.result.structuredContent;
ok(bundle && bundle.verdict && bundle.checks && bundle.domain === "example.com", "vendor-risk counterparty_preclearance keeps verdict, checks, domain");
ok(bundle && !bundle.next_steps, "vendor-risk counterparty_preclearance has no Kristo next_steps");

r = await rpc(vendorRiskHandler, {
  jsonrpc: "2.0", id: 2, method: "tools/call",
  params: { name: "vendor_legal_audit", arguments: { domain: "example.com" } },
}, deps);
const legalPreview = r.body.result && r.body.result.structuredContent;
ok(legalPreview && legalPreview.preview === true && legalPreview.charged === false, "vendor_legal_audit preview still free");
ok(legalPreview && !legalPreview.next_steps, "vendor_legal_audit preview has no Kristo next_steps");

r = await rpc(mcpHandler, {
  jsonrpc: "2.0", id: 3, method: "tools/call",
  params: { name: "preflight", arguments: { url: "https://sipiteno.com/api/x402/fx-rate" } },
}, deps);
const unpaid = r.body.result && r.body.result.structuredContent;
ok(r.body.result && r.body.result.isError === true, "unpaid /mcp preflight still returns PaymentRequired");
ok(unpaid && unpaid.x402Version === 2 && Array.isArray(unpaid.accepts), "unpaid /mcp preflight keeps the 402 challenge shape");
ok(unpaid && !unpaid.next_steps, "unpaid /mcp 402 does not add next_steps");

r = await rpc(osintHandler, {
  jsonrpc: "2.0", id: 4, method: "tools/call",
  params: { name: "domain_trust", arguments: { domain: "example.com" } },
}, deps);
const osintUnpaid = r.body.result && r.body.result.structuredContent;
ok(r.body.result && r.body.result.isError === true && osintUnpaid && !osintUnpaid.next_steps, "unpaid /mcp/osint domain_trust stays a 402 without next_steps");

const dossier = await runCounterpartyPreclearance(
  { domain: "example.com", company_number: null, name: "Example Corp", iban: "GB29NWBK60161331926819", bic: null },
  deps,
  { preview: true },
);
ok(dossier.verdict && dossier.paid_upgrade && !dossier.next_steps, "runCounterpartyPreclearance keeps paid_upgrade and does not add next_steps");

ok(!fetched.some((u) => /kristo-intelligence|paidbybots\.com\/r\//i.test(u)), "Sipiteno never fetches Kristo or the PaidByBots referral route");

ok(buildKristoSellerNextStep({ env: {} }) === null, "buildKristoSellerNextStep returns null without a Base payTo");
const overrideStep = buildKristoSellerNextStep({
  env: { PAIDBYBOTS_KRISTO_VERIFY_SELLER_URL: "https://paidbybots.com/r/override-id" },
  receiver: "0xB4FcF8ef52b5DC275924AeD2baE94FE6cb7fC844",
});
ok(overrideStep.url === "https://paidbybots.com/r/override-id", "next step URL follows config override");

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);

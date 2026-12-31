// Discovery names the Base facilitator selected by X402_BASE_FACILITATOR.
// Builds without production env vars default discovery to CDP, as production does.
// Run: node tests-x402/test-discovery-facilitator.mjs
import { readFileSync } from "node:fs";
import {
  applyDiscoveryFacilitator,
  baseFacilitatorDiscovery,
  discoveryHowto,
  resolveBaseFacilitator,
  CDP_FACILITATOR,
  PAYAI_FACILITATOR,
} from "../api/_lib/x402-paid.mjs";
import { SELF_CUSTODY_PAY_TO } from "../api/_lib/pay-to.mjs";

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };

const CDP_ENV = {
  X402_BASE_FACILITATOR: "cdp",
  CDP_API_KEY_ID: "test-cdp-key",
  CDP_API_KEY_SECRET: "test-cdp-secret",
};

for (const env of [{}, { X402_BASE_FACILITATOR: "" }, { X402_BASE_FACILITATOR: "  " }]) {
  const info = baseFacilitatorDiscovery(env);
  ok(info.id === "cdp" && info.url === CDP_FACILITATOR, "discovery without env flag names CDP facilitator");
  ok(discoveryHowto(env).includes("via CDP facilitator"), "discovery howto without env flag names CDP facilitator");
}

{
  const info = baseFacilitatorDiscovery({ X402_BASE_FACILITATOR: "cdp" });
  ok(info.id === "cdp", "cdp flag names CDP even when build has no runtime credentials");
  ok(baseFacilitatorDiscovery({ X402_BASE_FACILITATOR: " CDP " }).id === "cdp", "discovery normalizes the cdp flag");
  const payai = { ...CDP_ENV, X402_BASE_FACILITATOR: "payai" };
  ok(baseFacilitatorDiscovery(payai).id === "payai", "explicit payai flag names PayAI");
  ok(discoveryHowto(payai).includes("via PayAI facilitator"), "explicit payai howto names PayAI");
  for (const env of [CDP_ENV, payai]) {
    ok(baseFacilitatorDiscovery(env).id === resolveBaseFacilitator(env), "discovery matches runtime for " + env.X402_BASE_FACILITATOR);
  }
  ok(resolveBaseFacilitator({ X402_BASE_FACILITATOR: "cdp" }) === "payai", "runtime still requires CDP credentials");
  ok(resolveBaseFacilitator(CDP_ENV, { facilitator: "payai" }) === "payai", "tool pinned to PayAI stays on PayAI");
}

{
  const info = baseFacilitatorDiscovery(CDP_ENV);
  ok(info.id === "cdp" && info.url === CDP_FACILITATOR, "cdp flag with keys names CDP");
  ok(discoveryHowto(CDP_ENV).includes("via CDP facilitator"), "cdp howto names CDP facilitator");
}

{
  const doc = applyDiscoveryFacilitator({
    facilitator: { default: CDP_FACILITATOR },
    howto: "Pay via CDP facilitator",
  }, { X402_BASE_FACILITATOR: "payai" });
  ok(doc.facilitator.default === PAYAI_FACILITATOR, "applyDiscoveryFacilitator rewrites default URL to PayAI");
  ok(doc.howto.includes("via PayAI facilitator"), "applyDiscoveryFacilitator rewrites howto to PayAI");
}

{
  const doc = applyDiscoveryFacilitator({ facilitator: { default: PAYAI_FACILITATOR } }, CDP_ENV);
  ok(doc.facilitator.default === CDP_FACILITATOR, "applyDiscoveryFacilitator follows cdp flag");
}

for (const env of [{}, { X402_BASE_FACILITATOR: "cdp" }]) {
  const doc = applyDiscoveryFacilitator({
    facilitator: { default: PAYAI_FACILITATOR, "eip155:56": PAYAI_FACILITATOR },
  }, env);
  ok(doc.facilitator.default === CDP_FACILITATOR, "applyDiscoveryFacilitator writes CDP");
  ok(doc.facilitator["eip155:56"] === PAYAI_FACILITATOR, "BSC facilitator metadata is preserved");
}

const expected = baseFacilitatorDiscovery(process.env);
const other = expected.id === "cdp" ? "PayAI" : "CDP";

for (const f of ["public/.well-known/x402", "public/.well-known/x402.json"]) {
  const raw = readFileSync(f, "utf8");
  const d = JSON.parse(raw);
  ok(d.facilitator && d.facilitator.default === expected.url, f + " default facilitator is " + expected.label);
  ok(String(d.howto || "").includes("via " + expected.name), f + " howto names " + expected.name);
  ok(!String(d.howto || "").includes("via " + other + " facilitator"), f + " howto does not name " + other + " facilitator");
  ok(!raw.includes("[SENSITIVE]") && d.payTo === SELF_CUSTODY_PAY_TO, f + " publishes the self-custody wallet");
}

for (const f of ["llms.txt", "public/llms.txt"]) {
  const text = readFileSync(f, "utf8");
  ok(text.includes("Base settlement uses the " + expected.name + " (" + expected.url + ")."), f + " names " + expected.label + " for Base settlement");
  ok(text.includes("(Base facilitator: " + expected.url + ")"), f + " manifest link names " + expected.label);
  ok(!text.includes("via " + other + " facilitator") && !text.includes("Base settlement uses the " + other + " facilitator"), f + " does not name " + other + " as Base facilitator");
  ok(!text.includes("[SENSITIVE]"), f + " contains no sensitive placeholder");
}

console.log("\n" + passes + " passed, " + fails + " failed");
if (fails) process.exit(1);

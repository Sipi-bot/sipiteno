// Discovery names the Base facilitator selected by X402_BASE_FACILITATOR (default payai).
// Run: node tests-x402/test-discovery-facilitator.mjs
import { readFileSync } from "node:fs";
import {
  applyDiscoveryFacilitator,
  baseFacilitatorDiscovery,
  discoveryHowto,
  CDP_FACILITATOR,
  PAYAI_FACILITATOR,
} from "../api/_lib/x402-paid.mjs";

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) console.error(`::error::test-discovery-facilitator.mjs FAIL: ${m}`); c ? passes++ : fails++; };

const CDP_ENV = {
  X402_BASE_FACILITATOR: "cdp",
  CDP_API_KEY_ID: "test-cdp-key",
  CDP_API_KEY_SECRET: "test-cdp-secret",
};

{
  const info = baseFacilitatorDiscovery({});
  ok(info.id === "payai" && info.url === PAYAI_FACILITATOR, "default discovery facilitator is PayAI");
  ok(discoveryHowto({}).includes("via PayAI facilitator"), "default howto names PayAI facilitator");
}

{
  const info = baseFacilitatorDiscovery({ X402_BASE_FACILITATOR: "cdp" });
  ok(info.id === "payai", "cdp flag without keys still names PayAI");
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
  }, {});
  ok(doc.facilitator.default === PAYAI_FACILITATOR, "applyDiscoveryFacilitator rewrites default URL to PayAI");
  ok(doc.howto.includes("via PayAI facilitator"), "applyDiscoveryFacilitator rewrites howto to PayAI");
}

{
  const doc = applyDiscoveryFacilitator({ facilitator: { default: PAYAI_FACILITATOR } }, CDP_ENV);
  ok(doc.facilitator.default === CDP_FACILITATOR, "applyDiscoveryFacilitator follows cdp flag");
}

for (const f of ["public/.well-known/x402", "public/.well-known/x402.json"]) {
  const d = JSON.parse(readFileSync(f, "utf8"));
  ok(d.facilitator && d.facilitator.default === PAYAI_FACILITATOR, `${f} default facilitator is PayAI`);
  ok(String(d.howto || "").includes("via PayAI facilitator"), `${f} howto names PayAI facilitator`);
  ok(!String(d.howto || "").includes("via CDP facilitator"), `${f} howto does not name CDP facilitator`);
}

for (const f of ["llms.txt", "public/llms.txt"]) {
  const text = readFileSync(f, "utf8");
  ok(text.includes(PAYAI_FACILITATOR), `${f} names the PayAI facilitator URL`);
  ok(!text.includes("via CDP facilitator"), `${f} does not say via CDP facilitator`);
}

console.log(`\n${passes} passed, ${fails} failed`);
if (fails) process.exit(1);

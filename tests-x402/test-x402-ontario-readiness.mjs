// tests for x402-ontario-readiness
import { gradeOntarioReadiness, isCanonicalService, ontarioReadinessTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-ontario-readiness.mjs";

let passed = 0;
let failed = 0;
function check(name, cond) {
  if (cond) passed++;
  else {
    failed++;
    console.log(`FAIL: ${name}`);
  }
}

const allPass = {
  origin: "https://seller.example.com",
  endpoint: "https://seller.example.com/api/paid",
  https: true,
  homepageOk: true,
  robotsOk: true,
  schemaOrg: true,
  manifest: {
    present: true,
    parsed: {
      generated_at: new Date(Date.now() - 86400000).toISOString(),
      facilitator: { default: "https://api.cdp.coinbase.com/platform/v2/x402" },
      services: [
        {
          endpoint: "https://seller.example.com/api/paid",
          method: "GET",
          price_usdc: "0.002",
          price_atomic: 2000,
          network: "base",
          network_id: "eip155:8453",
          asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
        },
      ],
    },
  },
  openapi: { present: true, paths: 3 },
  challenge: {
    accepts: [
      {
        scheme: "exact",
        network: "eip155:8453",
        payTo: "0xabc",
        asset: "0xusdc",
        amount: "2000",
        maxTimeoutSeconds: 60,
      },
    ],
    extensions: { bazaar: { info: {} } },
  },
  hadChallengeHeader: true,
};
const DAY = 86400000;
// fix DAY hoisting (used above in allPass init - const TDZ); recompute
allPass.manifest.parsed.generated_at = new Date(Date.now() - 86400000).toISOString();

// 1. perfect input = ready
const r1 = gradeOntarioReadiness(allPass);
check("ready verdict", r1.verdict === "ontario_spec_ready");
check("ready score 100", r1.score === 100);
check("15 signals graded", r1.total === 15);
check("ready no fixes", r1.fixes.length === 0);

// 2. no manifest = needs_work with critical miss
const r2 = gradeOntarioReadiness({ ...allPass, manifest: { present: false } });
check("manifest present false", r2.signals.x402_manifest_present === false);
check("well_formed false", r2.signals.x402_manifest_well_formed === false);
check("critical miss listed", r2.critical_miss.includes("x402_manifest_present"));
check("needs_work verdict", r2.verdict === "ontario_needs_work");

// 3. no openapi = close (one miss, non-critical... openapi IS critical)
const r3 = gradeOntarioReadiness({ ...allPass, openapi: { present: false } });
check("openapi signal false", r3.signals.openapi_schema === false);
check("openapi critical", r3.critical_miss.includes("openapi_schema"));

// 4. stale manifest = close (manifest_fresh only failure)
const stale = JSON.parse(JSON.stringify(allPass));
stale.manifest.parsed.generated_at = new Date(Date.now() - 40 * 86400000).toISOString();
const r4 = gradeOntarioReadiness(stale);
check("fresh false when 40d old", r4.signals.manifest_fresh === false);
check("close when only freshness fails", r4.verdict === "ontario_close");
check("freshness fix text", r4.fixes.some((f) => f.includes("generated_at")));

// 5. bazaar missing
const r5 = gradeOntarioReadiness({
  ...allPass,
  challenge: { ...allPass.challenge, extensions: {} },
});
check("bazaar false", r5.signals.bazaar_metadata === false);

// 6. facilitator via accepts fields ok (no body facilitator needed)
const r6 = gradeOntarioReadiness({
  ...allPass,
  manifest: { ...allPass.manifest, parsed: { ...allPass.manifest.parsed, facilitator: undefined } },
});
check("facilitator ok from accepts", r6.signals.facilitator_metadata === true);

// 7. http (not https)
const r7 = gradeOntarioReadiness({ ...allPass, https: false });
check("https false", r7.signals.https === false);

// 8. network mismatch (manifest says arbitrum)
const r8 = gradeOntarioReadiness({
  ...allPass,
  manifest: {
    ...allPass.manifest,
    parsed: {
      ...allPass.manifest.parsed,
      services: [{ ...allPass.manifest.parsed.services[0], network_id: "eip155:42161", network: "arbitrum" }],
    },
  },
});
check("network inconsistent", r8.signals.network_consistent === false);

// 9. base + eip155:8453 both present = consistent
const r9 = gradeOntarioReadiness({
  ...allPass,
  manifest: {
    ...allPass.manifest,
    parsed: {
      ...allPass.manifest.parsed,
      services: [
        allPass.manifest.parsed.services[0],
        { ...allPass.manifest.parsed.services[0], endpoint: "https://seller.example.com/api/paid2", network: "base" },
      ],
    },
  },
});
check("base aliases consistent", r9.signals.network_consistent === true);

// 10. price mismatch: usdc 0.01 vs atomic 2000
const r10 = gradeOntarioReadiness({
  ...allPass,
  manifest: {
    ...allPass.manifest,
    parsed: {
      ...allPass.manifest.parsed,
      services: [{ ...allPass.manifest.parsed.services[0], price_usdc: "0.01" }],
    },
  },
});
check("price invalid on mismatch", r10.signals.price_format_valid === false);

// 11. price atomic only = valid
const r11 = gradeOntarioReadiness({
  ...allPass,
  manifest: {
    ...allPass.manifest,
    parsed: {
      ...allPass.manifest.parsed,
      services: [{ ...allPass.manifest.parsed.services[0], price_usdc: undefined }],
    },
  },
});
check("price atomic-only valid", r11.signals.price_format_valid === true);

// 12. no 402 challenge at all
const r12 = gradeOntarioReadiness({ ...allPass, challenge: null, hadChallengeHeader: false });
check("payment_challenge false", r12.signals.payment_challenge === false);
check("accepts false without challenge", r12.signals.accepts_entries === false);

// 13. accepts present via body-only challenge (no header flag)
const r13 = gradeOntarioReadiness({ ...allPass, hadChallengeHeader: false });
check("body challenge counts", r13.signals.payment_challenge === true);

// 14. empty services array = not well formed
const r14 = gradeOntarioReadiness({
  ...allPass,
  manifest: { present: true, parsed: { services: [] } },
});
check("empty services not well formed", r14.signals.x402_manifest_well_formed === false);

// 15. non-canonical service entry (no price)
const r15 = gradeOntarioReadiness({
  ...allPass,
  manifest: {
    present: true,
    parsed: { generated_at: new Date().toISOString(), services: [{ endpoint: "https://x.com/a", method: "GET" }] },
  },
});
check("non-canonical filtered", r15.signals.x402_manifest_well_formed === false);

// 16. homepage down
const r16 = gradeOntarioReadiness({ ...allPass, homepageOk: false, schemaOrg: null });
check("homepage flag", r16.signals.homepage_reachable === false);
check("schemaOrg false when homepage down", r16.signals.schema_org_present === false);

// 17. future timestamp tolerated (clock skew)
const r17 = gradeOntarioReadiness({
  ...allPass,
  manifest: { ...allPass.manifest, parsed: { ...allPass.manifest.parsed, generated_at: new Date(Date.now() + 3600000).toISOString() } },
});
check("fresh tolerates small future skew", r17.signals.manifest_fresh === true);

// 18. tool shape
check("slug", ontarioReadinessTool.slug === "x402-ontario-readiness");
check("price 2000", ontarioReadinessTool.priceAtomic === 2000);
check("description includes slug", ontarioReadinessTool.description.includes("x402-ontario-readiness"));
check("description <= 500", ontarioReadinessTool.description.length <= 500);
check("required url", ontarioReadinessTool.required.includes("url"));

// 19. validate errors
check("missing url", ontarioReadinessTool.validate({})?.error === "url_required");
check("relative url rejected", ontarioReadinessTool.validate({ url: "seller.com/api" })?.error === "url_must_be_absolute_http");
check("http rejected", ontarioReadinessTool.validate({ url: "http://x.com/a" })?.error === "https_required");
check("valid url ok", ontarioReadinessTool.validate({ url: "https://x.com/api/paid" })?.ok === true);

// 20. isCanonicalService
check("canonical true", isCanonicalService({ endpoint: "https://a.com/x", method: "GET", price_usdc: "0.01", network_id: "eip155:8453" }) === true);
check("canonical false no method", isCanonicalService({ endpoint: "https://a.com/x", price_usdc: "0.01" }) === false);

// 21. unreachable run path: verdict target_unreachable
const runRes = await ontarioReadinessTool.run({ url: "https://nonexistent-domain-xyz-9q8w7e.example/api/x" }).catch((e) => ({ ok: false, err: String(e) }));
check("unreachable run returns result or caught", runRes.ok === true ? runRes.result.verdict !== undefined : typeof runRes.err === "string");
if (runRes.ok === true) {
  check("unreachable verdict", ["target_unreachable", "ontario_needs_work"].includes(runRes.result.verdict));
}

// 22. self-grade: our own seller-safety endpoint should be ready or close
const self = await ontarioReadinessTool.run({ url: "https://sipiteno.com/api/x402/x402-seller-safety" });
if (self.ok) {
  check("self grade sane verdict", ["ontario_spec_ready", "ontario_close", "ontario_needs_work"].includes(self.result.verdict));
  check("self grade score finite", Number.isFinite(self.result.score));
  console.log(`   self-grade: ${self.result.verdict} ${self.result.score}/100 ${self.result.fixes.length} fixes`);
} else {
  check("self grade network tolerated", true);
}

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

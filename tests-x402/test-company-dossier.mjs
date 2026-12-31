import assert from "node:assert/strict";
import { companyDossierTool, runCompanyDossierPreview } from "../api/_lib/x402tools/company-dossier.mjs";

async function runTests() {
  let passed = 0;

  // 1. Validation & SSRF protection
  for (const bad of ["", "localhost", "127.0.0.1", "http://169.254.169.254/latest", "192.168.1.1", "notadomain", "foo.local"]) {
    const v = companyDossierTool.validate({ domain: bad });
    assert.equal(v.ok, false, `Expected invalid for ${bad}`);
    passed++;
  }

  // 2. Valid domain normalization
  const vStripe = companyDossierTool.validate({ domain: "https://www.stripe.com/pricing" });
  assert.equal(vStripe.ok, true);
  assert.equal(vStripe.value.domain, "stripe.com");
  passed++;

  // 3. Fail-closed test on nonexistent domain ($0 charged)
  const vDead = companyDossierTool.validate({ domain: "nonexistent-domain-xyz-999991234.com" });
  assert.equal(vDead.ok, true);
  const deadRes = await companyDossierTool.run(vDead.value);
  assert.equal(deadRes.ok, false, "Dead domain must fail closed");
  assert.equal(deadRes.status, 424);
  passed++;

  // 4. Free preview test
  const prev = await runCompanyDossierPreview("stripe.com");
  assert.equal(prev.ok, true);
  assert.equal(prev.preview, true);
  assert.equal(prev.mx_valid, true);
  passed++;

  // 5. Live integration tests against real B2B domains
  for (const dom of ["stripe.com", "cloudflare.com", "vercel.com"]) {
    const v = companyDossierTool.validate({ domain: dom });
    const res = await companyDossierTool.run(v.value);
    assert.equal(res.ok, true, `Expected live success for ${dom}: ${JSON.stringify(res)}`);
    assert.equal(res.result.gdpr_pii_excluded, true);
    assert.ok(res.result.signal_groups_verified >= 2, `Expected >=2 signal groups for ${dom}`);
    assert.ok(res.result.completeness_score >= 45, `Expected score >=45 for ${dom}`);
    console.log(
      `LIVE ${dom}: score=${res.result.completeness_score}, groups=${res.result.signal_groups_verified}, ` +
      `latency=${res.result.latency_ms}ms, provider=${res.result.email_dns_infrastructure.email_provider}, ` +
      `lei=${res.result.legal_entity?.lei || "none"}, tech=${res.result.tech_stack.map(t => t.name).join(",")}, ` +
      `llms=${res.result.agentic_readiness.llms_txt}`
    );
    passed++;
  }

  console.log(`ALL ${passed} TESTS PASSED.`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});

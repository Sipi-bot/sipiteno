// Full counterparty dossier: payee clearance + vendor onboarding + sanctions + site/RDAP signals.
import { sanctionsScreenTool } from "./sanctions-screen.mjs";
import { companyEnrichTool } from "./company-enrich.mjs";
import { domainTrustTool } from "./domain-trust.mjs";
import { runPayeeClearance } from "./bundle-payee-clearance.mjs";
import { runVendorOnboarding } from "./bundle-vendor-onboarding.mjs";
import { runSub, signReceipt } from "./bundle-run.mjs";

function markdownSummary(d) {
  const lines = [
    "# Counterparty dossier",
    "",
    `- Name: ${d.name}`,
    `- Domain: ${d.domain}`,
    `- Decision: ${d.decision}`,
    `- Payee clearance: ${d.payee && d.payee.decision}`,
    `- Vendor verdict: ${d.vendor && d.vendor.verdict} (score ${d.vendor && d.vendor.risk_score})`,
    `- Sanctions: ${d.sanctions && (d.sanctions.verdict || d.sanctions.status)}`,
    `- Checked at: ${d.checked_at}`,
    "",
    "This summary is assembled from public checks. It is not a legal opinion or a bank KYC determination.",
  ];
  return lines.join("\n");
}

export const counterpartyDossierTool = {
  slug: "counterparty-dossier",
  path: "/api/x402/counterparty-dossier",
  priceAtomic: 1500000,
  priceLabel: "1.50",
  serviceName: "Sipiteno Counterparty Dossier",
  tags: ["bundle", "dossier", "kyb", "payee", "vendor", "sanctions", "rdap"],
  description:
    "Full B2B counterparty dossier in one call: payee clearance, vendor onboarding score, OFAC sanctions screen, company site enrichment, and domain RDAP/DNS trust. Returns structured JSON plus a Markdown summary. $1.50 USDC. Fail-closed: a timed-out sanctions check returns REVIEW or FAIL, never APPROVED. Company data comes from the firm's own site and RDAP, not a paid OpenCorporates feed.",
  params: {
    name: { description: "Legal name of the counterparty" },
    domain: { description: "Counterparty domain, e.g. stripe.com" },
    iban: { description: "Counterparty IBAN" },
    vat: { description: "Optional EU VAT number" },
    bic: { description: "Optional BIC" },
    eori: { description: "Optional EORI" },
  },
  required: ["name", "domain", "iban"],
  exampleQuery: { name: "Stripe, Inc.", domain: "stripe.com", iban: "GB29NWBK60161331926819" },
  outputSchema: {
    type: "object",
    properties: {
      decision: { type: "string", enum: ["APPROVED", "REVIEW", "FAIL"] },
      name: { type: "string" },
      domain: { type: "string" },
      payee: { type: "object" },
      vendor: { type: "object" },
      sanctions: { type: "object" },
      company: { type: "object" },
      domain_trust: { type: "object" },
      markdown: { type: "string" },
      receipt: { type: "object" },
      checked_at: { type: "string" },
    },
    required: ["decision", "name", "domain", "payee", "vendor", "markdown", "receipt", "checked_at"],
  },
  outputExample: {
    decision: "REVIEW",
    name: "Stripe, Inc.",
    domain: "stripe.com",
    payee: { decision: "REVIEW" },
    vendor: { verdict: "review", risk_score: 70 },
    markdown: "# Counterparty dossier\n",
    receipt: { alg: "sha256", hash: "0".repeat(64) },
    checked_at: "2026-12-24T12:00:00.000Z",
  },
  validate(q) {
    const name = String((q && q.name) || "").replace(/\s+/g, " ").trim();
    const domain = String((q && q.domain) || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    const iban = String((q && q.iban) || "").trim();
    if (name.length < 2) return { ok: false, error: "invalid_name", hint: "name=legal name" };
    if (!domain || !domain.includes(".")) return { ok: false, error: "invalid_domain", hint: "domain=stripe.com" };
    if (!iban) return { ok: false, error: "missing_iban", hint: "iban=..." };
    return {
      ok: true,
      value: {
        name,
        domain,
        iban,
        vat: q && q.vat ? String(q.vat).trim() : null,
        bic: q && q.bic ? String(q.bic).trim() : null,
        eori: q && q.eori ? String(q.eori).trim() : null,
      },
    };
  },
  async run(value, deps = {}) {
    const [payee, vendor, sanctions, company, domain_trust] = await Promise.all([
      runPayeeClearance(value, deps),
      runVendorOnboarding({ domain: value.domain }, deps),
      runSub(sanctionsScreenTool, { name: value.name, type: "any" }, deps, { timeoutMs: 12000, critical: true }),
      runSub(companyEnrichTool, { domain: value.domain }, deps, { timeoutMs: 12000, critical: false }),
      runSub(domainTrustTool, { domain: value.domain }, deps, { timeoutMs: 12000, critical: true }),
    ]);

    let decision = "APPROVED";
    if (sanctions.status !== "ok") decision = "REVIEW";
    else if (sanctions.result.verdict === "potential_match") decision = "FAIL";
    else if (sanctions.result.verdict === "inconclusive") decision = "REVIEW";
    if (payee.decision === "BLOCK") decision = "FAIL";
    else if (payee.decision === "REVIEW" && decision === "APPROVED") decision = "REVIEW";
    if (vendor.verdict === "hold" && decision === "APPROVED") decision = "REVIEW";
    if (domain_trust.status !== "ok" && decision === "APPROVED") decision = "REVIEW";
    if (sanctions.status !== "ok" && decision === "APPROVED") decision = "REVIEW";

    const checked_at = new Date().toISOString();
    const body = {
      decision,
      name: value.name,
      domain: value.domain,
      payee,
      vendor,
      sanctions: sanctions.status === "ok" ? sanctions.result : { status: sanctions.status, error: sanctions.error },
      company: company.status === "ok" ? company.result : { status: company.status, error: company.error },
      domain_trust: domain_trust.status === "ok" ? domain_trust.result : { status: domain_trust.status, error: domain_trust.error },
      checked_at,
    };
    const markdown = markdownSummary(body);
    return {
      ok: true,
      result: {
        ...body,
        markdown,
        receipt: signReceipt({ decision, name: value.name, domain: value.domain, checked_at }, deps.env),
        note: "OpenCorporates is not queried. Company signals come from the counterparty site scrape and RDAP/DNS via domain-trust.",
      },
    };
  },
};

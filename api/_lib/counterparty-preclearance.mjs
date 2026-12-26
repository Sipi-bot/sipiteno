// Counterparty pre-clearance: one structured verdict from existing vendor-risk
// implementations. Preview mode calls each tool's free preview path; paid mode
// is not a single x402 resource (component paid tools already settle separately).
import { vendorLegalAuditTool, serveVendorLegalPreview } from "./x402tools/vendor-legal-audit.mjs";
import { domainTrustTool } from "./x402tools/domain-trust.mjs";
import { ukOfficersPscTool } from "./x402tools/uk-officers-psc.mjs";
import { sanctionsScreenTool } from "./x402tools/sanctions-screen.mjs";
import { ibanCheckTool } from "./x402tools/iban-check.mjs";
import { serveGenericPreview } from "./x402tools/preview.mjs";
import { runSub } from "./x402tools/bundle-run.mjs";
import { attachSellerNextSteps } from "./kristo-seller-next-step.mjs";

export const DISCLAIMER =
  "Counterparty pre-clearance signals from public pages and registries; not legal, KYC, or sanctions advice. Confirm hits with a human reviewer before acting.";

function fakeRes() {
  return {
    code: 200,
    headers: {},
    body: undefined,
    status(c) { this.code = c; return this; },
    setHeader(k, v) { this.headers[String(k).toLowerCase()] = v; },
    json(b) { this.body = b; return this; },
    end(b) { if (b !== undefined && this.body === undefined) this.body = b; return this; },
  };
}

function cleanDomain(raw) {
  let s = String(raw || "").trim().toLowerCase();
  s = s.replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0].replace(/\.$/, "");
  if (!s || !s.includes(".") || /[^a-z0-9.-]/.test(s)) return null;
  return s;
}

export function validatePreclearanceQuery(q = {}) {
  const domain = cleanDomain(q.domain);
  if (!domain) {
    return { ok: false, error: "missing_or_invalid_domain", hint: "Provide domain=stripe.com (public vendor hostname)" };
  }
  const company_number = String(q.company_number || "").trim();
  const name = String(q.name || q.company_name || "").trim();
  const iban = String(q.iban || "").trim();
  const bic = String(q.bic || "").trim();
  if (name && (name.length < 2 || name.length > 120)) {
    return { ok: false, error: "invalid_name", hint: "name must be 2-120 characters when provided" };
  }
  if (company_number) {
    const check = ukOfficersPscTool.validate({ company_number });
    if (!check.ok) return { ok: false, error: check.error, hint: check.hint };
  }
  if (iban) {
    const check = ibanCheckTool.validate({ iban, bic: bic || undefined });
    if (!check.ok) return { ok: false, error: check.error, hint: check.hint };
  }
  return {
    ok: true,
    value: {
      domain,
      company_number: company_number || null,
      name: name || null,
      iban: iban || null,
      bic: bic || null,
    },
  };
}

async function previewVia(tool, query, deps, customServe) {
  const res = fakeRes();
  const req = { method: "GET", headers: { "x-forwarded-for": "vendor-risk-bundle" }, query };
  if (customServe) await customServe(req, res, deps);
  else await serveGenericPreview(tool, req, res, deps);
  if (res.code === 200 && res.body && res.body.ok !== false) {
    return { status: "ok", result: res.body.result || res.body.summary || res.body, preview: res.body };
  }
  return {
    status: res.code === 400 ? "invalid" : "unavailable",
    error: (res.body && (res.body.error || res.body.hint)) || "preview_failed",
    http_status: res.code,
    result: null,
    preview: res.body || null,
  };
}

function scoreFrom(checks) {
  let score = 100;
  const red_flags = [];
  const legal = checks.vendor_legal;
  if (legal.status !== "ok") {
    score -= 25;
    red_flags.push("vendor_legal_unavailable");
  } else {
    const summary = legal.result || {};
    const flags = Number(summary.red_flag_count);
    if (Number.isFinite(flags) && flags > 0) {
      score -= Math.min(30, flags * 8);
      red_flags.push("vendor_legal_red_flags");
    }
    const verdict = String(summary.verdict || "").trim();
    // Preview summaries mention ALLOW/REVIEW/HOLD in an upgrade sentence.
    // Only exact paid-tool verdict tokens count.
    if (/^(hold|HIGH_RISK_HOLD)$/i.test(verdict)) red_flags.push("vendor_legal_hold");
    if (/^(review|REVIEW_RECOMMENDED)$/i.test(verdict)) red_flags.push("vendor_legal_review");
  }

  const dt = checks.domain_trust;
  if (dt.status !== "ok") {
    score -= 20;
    red_flags.push("domain_trust_unavailable");
  } else {
    const v = dt.result && dt.result.verdict;
    if (v === "block") { score -= 40; red_flags.push("domain_trust_block"); }
    else if (v === "review") { score -= 15; red_flags.push("domain_trust_review"); }
  }

  const uk = checks.uk_officers_psc;
  if (uk.status === "skipped") {
    /* optional */
  } else if (uk.status !== "ok") {
    score -= 10;
    red_flags.push("uk_officers_unavailable");
  } else if (uk.result && uk.result.company && /dissolved|liquidation/i.test(String(uk.result.company.company_status || ""))) {
    score -= 25;
    red_flags.push("uk_company_not_active");
  }

  const sanc = checks.sanctions;
  if (sanc.status === "skipped") {
    /* optional */
  } else if (sanc.status !== "ok") {
    score -= 15;
    red_flags.push("sanctions_unavailable");
  } else if (sanc.result && sanc.result.verdict === "potential_match") {
    score -= 50;
    red_flags.push("sanctions_potential_match");
  }

  const iban = checks.iban;
  if (iban.status === "skipped") {
    /* optional */
  } else if (iban.status !== "ok") {
    score -= 10;
    red_flags.push("iban_unavailable");
  } else if (iban.result && iban.result.valid === false) {
    score -= 30;
    red_flags.push("iban_invalid");
  }

  score = Math.max(0, Math.min(100, score));
  let verdict = "allow";
  if (red_flags.includes("vendor_legal_unavailable") || red_flags.includes("domain_trust_unavailable") || red_flags.includes("sanctions_unavailable")) {
    verdict = "review";
  }
  if (score < 70) verdict = "review";
  if (score < 40 || red_flags.includes("domain_trust_block") || red_flags.includes("sanctions_potential_match") || red_flags.includes("vendor_legal_hold")) {
    verdict = "hold";
  }
  return { score, red_flags, verdict };
}

function cite(check, source) {
  return {
    status: check.status,
    source,
    ...(check.status === "ok" ? { result: check.result } : { error: check.error || null }),
  };
}

export async function runCounterpartyPreclearance(value, deps = {}, { preview = true } = {}) {
  const domain = value.domain;
  const legalP = preview
    ? previewVia(vendorLegalAuditTool, { domain }, deps, serveVendorLegalPreview)
    : runSub(vendorLegalAuditTool, { domain }, deps, { timeoutMs: 8000, critical: true });
  const trustP = preview
    ? previewVia(domainTrustTool, { domain }, deps)
    : runSub(domainTrustTool, { domain }, deps, { timeoutMs: 8000, critical: true });
  const ukP = value.company_number
    ? (preview
      ? previewVia(ukOfficersPscTool, { company_number: value.company_number }, deps)
      : runSub(ukOfficersPscTool, { company_number: value.company_number }, deps, { timeoutMs: 8000, critical: false }))
    : Promise.resolve({ status: "skipped", error: "company_number_not_provided", result: null });
  const nameForSanctions = value.name;
  const sancP = nameForSanctions
    ? (preview
      ? previewVia(sanctionsScreenTool, { name: nameForSanctions, type: "any" }, deps)
      : runSub(sanctionsScreenTool, { name: nameForSanctions, type: "any" }, deps, { timeoutMs: 8000, critical: true }))
    : Promise.resolve({ status: "skipped", error: "name_not_provided", result: null });
  const ibanP = value.iban
    ? (preview
      ? previewVia(ibanCheckTool, { iban: value.iban, ...(value.bic ? { bic: value.bic } : {}) }, deps)
      : runSub(ibanCheckTool, { iban: value.iban, ...(value.bic ? { bic: value.bic } : {}) }, deps, { timeoutMs: 5000, critical: false }))
    : Promise.resolve({ status: "skipped", error: "iban_not_provided", result: null });

  const [vendor_legal, domain_trust, uk_officers_psc, sanctions, iban] = await Promise.all([
    legalP, trustP, ukP, sancP, ibanP,
  ]);

  // If UK officers returned a company name and the caller omitted name, screen that name.
  let sanctionsCheck = sanctions;
  if (sanctions.status === "skipped" && uk_officers_psc.status === "ok") {
    const derived = uk_officers_psc.result && uk_officers_psc.result.company && uk_officers_psc.result.company.company_name;
    if (derived) {
      sanctionsCheck = preview
        ? await previewVia(sanctionsScreenTool, { name: derived, type: "entity" }, deps)
        : await runSub(sanctionsScreenTool, { name: derived, type: "entity" }, deps, { timeoutMs: 8000, critical: true });
    }
  }

  const checks = { vendor_legal, domain_trust, uk_officers_psc, sanctions: sanctionsCheck, iban };
  const scored = scoreFrom(checks);
  const result = {
    preview: Boolean(preview),
    charged: false,
    domain,
    verdict: scored.verdict,
    risk_score: scored.score,
    red_flags: scored.red_flags,
    checks: {
      vendor_legal: cite(vendor_legal, "Vendor public Terms, Privacy Policy and DPA pages"),
      domain_trust: cite(domain_trust, "RDAP via rdap.org and DNS-over-HTTPS"),
      uk_officers_psc: cite(uk_officers_psc, "UK Companies House public register (Open Government Licence v3.0)"),
      sanctions: cite(sanctionsCheck, "U.S. Treasury OFAC SDN and Consolidated lists"),
      iban: cite(iban, "ISO 13616 IBAN structure and mod-97 check digits (offline)"),
    },
    sources: [
      "https://www.company-information.service.gov.uk/",
      "https://sanctionssearch.ofac.treas.gov/",
      "https://rdap.org/",
      "Vendor public Terms / Privacy / DPA URLs discovered from the supplied domain",
    ],
    paid_upgrade: {
      note: "This bundle preview is free. Full component results use the existing paid tools on https://sipiteno.com/mcp (vendor_legal_audit, domain_trust, uk_officers_psc, sanctions_screen, iban_check) over x402 USDC on Base or BSC.",
      payTo: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85",
      components: [
        { tool: "vendor_legal_audit", http: "https://sipiteno.com/api/x402/vendor-legal-audit" },
        { tool: "domain_trust", http: "https://sipiteno.com/api/x402/domain-trust" },
        { tool: "uk_officers_psc", http: "https://sipiteno.com/api/x402/uk-officers-psc" },
        { tool: "sanctions_screen", http: "https://sipiteno.com/api/x402/sanctions-screen" },
        { tool: "iban_check", http: "https://sipiteno.com/api/x402/iban-check" },
      ],
    },
    checked_at: new Date().toISOString(),
    disclaimer: DISCLAIMER,
  };
  return attachSellerNextSteps(result, {
    slug: "counterparty-preclearance",
    env: (deps && deps.env) || process.env,
  });
}

// Outcome bundle: VAT + IBAN/BIC + OFAC + optional EORI -> APPROVED / REVIEW / BLOCK.
import { vatCheckTool } from "./vat-check.mjs";
import { ibanCheckTool } from "./iban-check.mjs";
import { sanctionsScreenTool } from "./sanctions-screen.mjs";
import { eoriCheckTool } from "./eori-check.mjs";
import { runSub, signReceipt } from "./bundle-run.mjs";

export async function runPayeeClearance(value, deps = {}) {
  const checks = {};
  const reasons = [];
  let decision = "APPROVED";

  const sanctions = await runSub(sanctionsScreenTool, { name: value.name, type: value.type || "any" }, deps, { timeoutMs: 5000, critical: true });
  checks.sanctions = sanctions;
  if (sanctions.status !== "ok") {
    decision = "REVIEW";
    reasons.push("sanctions_unavailable");
  } else if (sanctions.result.verdict === "potential_match") {
    decision = "BLOCK";
    reasons.push("sanctions_potential_match");
  } else if (sanctions.result.verdict === "inconclusive") {
    if (decision === "APPROVED") decision = "REVIEW";
    reasons.push("sanctions_inconclusive");
  }

  const iban = await runSub(ibanCheckTool, { iban: value.iban, bic: value.bic || undefined }, deps, { timeoutMs: 4000, critical: true });
  checks.iban = iban;
  if (iban.status !== "ok") {
    if (decision !== "BLOCK") decision = "REVIEW";
    reasons.push("iban_unavailable");
  } else if (!iban.result.valid) {
    decision = "BLOCK";
    reasons.push("iban_invalid");
  }

  if (value.vat) {
    const vat = await runSub(vatCheckTool, { vat: value.vat }, deps, { timeoutMs: 5000, critical: true });
    checks.vat = vat;
    if (vat.status !== "ok") {
      if (decision !== "BLOCK") decision = "REVIEW";
      reasons.push("vat_unavailable");
    } else if (!vat.result.valid) {
      decision = "BLOCK";
      reasons.push("vat_invalid");
    }
  } else {
    checks.vat = { status: "skipped", result: null };
    if (decision === "APPROVED") decision = "REVIEW";
    reasons.push("vat_not_provided");
  }

  if (value.eori) {
    const eori = await runSub(eoriCheckTool, { eori: value.eori }, deps, { timeoutMs: 5000, critical: false });
    checks.eori = eori;
    if (eori.status !== "ok") {
      if (decision !== "BLOCK") decision = "REVIEW";
      reasons.push("eori_unavailable");
    } else {
      const rows = (eori.result && eori.result.results) || [];
      if (rows.some((r) => r && r.valid === false)) {
        decision = "BLOCK";
        reasons.push("eori_invalid");
      }
    }
  } else {
    checks.eori = { status: "skipped", result: null };
  }

  if (sanctions.status !== "ok" && decision === "APPROVED") decision = "REVIEW";

  const checked_at = new Date().toISOString();
  const summary = {
    decision,
    reasons,
    name: value.name,
    iban: value.iban,
    vat: value.vat || null,
    eori: value.eori || null,
    checked_at,
  };
  return {
    ...summary,
    checks: {
      sanctions: checks.sanctions.status === "ok" ? checks.sanctions.result : { status: checks.sanctions.status, error: checks.sanctions.error },
      iban: checks.iban.status === "ok" ? checks.iban.result : { status: checks.iban.status, error: checks.iban.error },
      vat: checks.vat.status === "ok" ? checks.vat.result : { status: checks.vat.status, error: checks.vat.error || null },
      eori: checks.eori.status === "ok" ? checks.eori.result : { status: checks.eori.status, error: checks.eori.error || null },
    },
    receipt: signReceipt(summary, deps.env),
    note: "APPROVED requires a completed sanctions screen with no potential match, a valid IBAN, and a valid VAT number. A timed-out or unavailable critical check returns REVIEW or BLOCK, never APPROVED.",
  };
}

export const bundlePayeeClearanceTool = {
  slug: "bundle-payee-clearance",
  path: "/api/x402/bundle-payee-clearance",
  priceAtomic: 150000,
  priceLabel: "0.15",
  serviceName: "Sipiteno Payee Clearance Bundle",
  tags: ["bundle", "payee", "vat", "iban", "sanctions", "eori", "compliance"],
  description:
    "One call that screens a payee: EU VAT (VIES), IBAN/BIC format, OFAC sanctions name screen, and optional EORI. Returns APPROVED, REVIEW, or BLOCK plus a receipt hash. $0.15 USDC. Fail-closed: if sanctions or another critical check times out, the decision is REVIEW or BLOCK, never APPROVED.",
  params: {
    name: { description: "Payee legal name to screen against OFAC, e.g. Example GmbH" },
    iban: { description: "Payee IBAN, e.g. DE89370400440532013000" },
    vat: { description: "Optional EU VAT number with country prefix, e.g. DE811128135" },
    bic: { description: "Optional BIC/SWIFT, e.g. COBADEFFXXX" },
    eori: { description: "Optional EU EORI number" },
    type: { description: "Sanctions entity type: individual|entity|vessel|aircraft|any", enum: sanctionsScreenTool.params.type.enum },
  },
  required: ["name", "iban"],
  exampleQuery: { name: "Google Ireland Limited", iban: "IE29AIBK93115212345678", vat: "IE6388047V" },
  outputSchema: {
    type: "object",
    properties: {
      decision: { type: "string", enum: ["APPROVED", "REVIEW", "BLOCK"] },
      reasons: { type: "array" },
      checks: { type: "object" },
      receipt: { type: "object" },
      checked_at: { type: "string" },
    },
    required: ["decision", "reasons", "checks", "receipt", "checked_at"],
  },
  outputExample: {
    decision: "REVIEW",
    reasons: ["vat_not_provided"],
    name: "Google Ireland Limited",
    iban: "IE29AIBK93115212345678",
    vat: null,
    eori: null,
    checked_at: "2026-12-24T12:00:00.000Z",
    checks: { sanctions: { verdict: "no_match" }, iban: { valid: true }, vat: { status: "skipped" }, eori: { status: "skipped" } },
    receipt: { alg: "sha256", hash: "0".repeat(64) },
  },
  validate(q) {
    const name = String((q && q.name) || "").replace(/\s+/g, " ").trim();
    if (name.length < 2 || name.length > 120) return { ok: false, error: "invalid_name", hint: "name=2-120 characters" };
    const iban = String((q && q.iban) || "").trim();
    if (!iban) return { ok: false, error: "missing_iban", hint: "iban=DE89370400440532013000" };
    const vat = q && q.vat ? String(q.vat).trim() : null;
    const bic = q && q.bic ? String(q.bic).trim() : null;
    const eori = q && q.eori ? String(q.eori).trim() : null;
    const type = q && q.type ? String(q.type).toLowerCase() : "any";
    return { ok: true, value: { name, iban, vat, bic, eori, type } };
  },
  async run(value, deps) {
    const result = await runPayeeClearance(value, deps);
    return { ok: true, result };
  },
};

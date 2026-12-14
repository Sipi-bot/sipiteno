// x402-swift-bic: validate SWIFT/BIC bank codes and decode
// their parts, offline. Payment forms, bank integrations and
// invoice checks need BIC validation before money moves.
// Send bic= to validate: DEUTDEFF, CHASUS33, BNPAFRPPXXX.
// Returns valid plus the decoded structure: bank code,
// ISO country, city/location code, optional branch code
// and test flag (a location code ending in 0 marks a test
// BIC, 1 marks a passive participant). Format check only, no network lookup.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-swift-bic-preview.

export const swiftBicTool = {
  slug: "x402-swift-bic",
  path: "/api/x402/x402-swift-bic",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Swift BIC",
  tags: ["finance", "data"],
  description:
    "Validate SWIFT/BIC bank codes and decode their parts, offline. Payment forms, bank integrations and invoice checks need BIC validation before money moves. Send bic= to validate: DEUTDEFF, CHASUS33, BNPAFRPPXXX. Returns valid plus the decoded structure: bank code, ISO country, city code, optional branch code and test flag (location code ending in 0 = test BIC). Format check only, no network lookup. $0.002 USDC on Base. Preview at /api/x402/x402-swift-bic-preview.",
  params: { bic: { description: "SWIFT/BIC code", example: "DEUTDEFF" } },
  required: ["bic"],
  exampleQuery: { bic: "DEUTDEFF" },
  outputSchema: { type: "object", properties: { valid: { type: "boolean" }, bic: { type: "string" }, "bank_code": { "type": "string" }, "country": { "type": "string" }, "location_code": { "type": "string" }, "branch_code": { "type": ["string", "null"] }, "test_flag": { "type": "boolean" }, "passive_participant": { "type": "boolean" } }, required: ["valid"] },
  outputExample: {
      "valid": true,
      "bic": "DEUTDEFF",
      "bank_code": "DEUT",
      "country": "DE",
      "location_code": "FF",
      "branch_code": null,
      "test_flag": false,
      "passive_participant": false
    },
  validate(q) {
    const bic = String(q?.bic ?? "").trim().toUpperCase().replace(/\s+/g, "");
    if (!bic) return { ok: false, error: "missing_bic" };
    if (!/^[A-Z0-9]{8,11}$/.test(bic)) return { ok: false, error: "bad_format" };
    return { ok: true, value: { bic } };
  },
  async run(v) {
    const bic = v.bic;
    const re = /^([A-Z]{4})([A-Z]{2})([A-Z0-9]{2})([A-Z0-9]{3})?$/;
    const m = re.exec(bic);
    if (!m) return { ok: true, result: { valid: false, bic, error: "invalid_structure" } };
    const [_, bank, country, loc, branch] = m;
    const res = {
      valid: true,
      bic,
      bank_code: bank,
      country: country,
      location_code: loc,
      branch_code: branch || null,
      test_flag: loc.endsWith("0"),
      passive_participant: loc === "1",
    };
    return { ok: true, result: res };
  },
};

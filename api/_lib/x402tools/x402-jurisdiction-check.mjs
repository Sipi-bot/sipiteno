// x402-jurisdiction-check: STATIC heuristic mapping for x402 sellers serving
// buyers across borders. Given a seller country and buyer country it returns
// compliance NOTES from a small hardcoded public-knowledge table (sanctions
// screening, VAT/GST, AML) plus a review verdict.
//
//   THIS TABLE IS A STATIC HEURISTIC BUILT FROM GENERAL PUBLIC KNOWLEDGE.
//   IT IS NOT LEGAL ADVICE. Sanctions lists, VAT/GST rules and AML duties
//   change and depend on facts this tool never sees. Always confirm with a
//   qualified adviser before transacting.
//
// Verdicts: standard_review / enhanced_review / restricted_pair.
//   restricted_pair : either side is on the table's hardcoded restricted list
//   enhanced_review : either side is outside the known-country table
//   standard_review : both sides are known, non-restricted countries
// Pure offline logic, deterministic. $0.002 on Base.

export const JURISDICTION_TABLE_VERSION = "jc.v1";

// Known countries/regions with public-knowledge notes. Keys are ISO-style
// codes; "EU" covers the EU customs/VAT area as a bloc.
const TABLE = {
  US: {
    sanctions_note: "screen both parties against OFAC SDN and related US sanctions lists before the first paid call",
    vat_note: "no federal VAT; US buyers generally expect seller-side US sales-tax handling where nexus exists",
    aml_note: "money-transmission rules can apply to payment flows; keep the payment rail licensed, not yourself",
  },
  EU: {
    sanctions_note: "screen against the EU consolidated sanctions list before serving restricted regions",
    vat_note: "EU buyers expect VAT handling - reverse charge or OSS registration for cross-border B2B/B2C digital services",
    aml_note: "AML/CTF duties under EU directives apply to payment intermediaries; document the flow",
  },
  UK: {
    sanctions_note: "screen against the UK OFSI consolidated list before serving restricted regions",
    vat_note: "UK VAT registration expected for UK VAT-able digital sales; reverse charge may apply B2B",
    aml_note: "MLR 2017 covers crypto-asset and payment businesses; confirm which side of the rail you sit on",
  },
  CA: {
    sanctions_note: "screen against Canada's SEMA and UN autodemo list before serving restricted regions",
    vat_note: "GST/HST applies to digital services sold to Canadian consumers; non-resident registration rules exist",
    aml_note: "FINTRAC registration can apply to money-services businesses; check your rail, not just yourself",
  },
  UA: {
    sanctions_note: "screen against NSDC sanctions and partner-country lists; wartime banking restrictions move fast",
    vat_note: "Ukraine VAT applies to e-services supplied to Ukrainian consumers by non-residents",
    aml_note: "NBU currency controls still shape inbound payment rails; confirm the rail is permitted",
  },
  SG: {
    sanctions_note: "screen against MAS-implemented UN sanctions before serving restricted regions",
    vat_note: "GST applies via the Overseas Vendor Registration regime for B2C digital services to Singapore consumers",
    aml_note: "Payment Services Act licensing covers digital payment token services; confirm the rail holds a licence",
  },
};

const RESTRICTED = ["IR", "KP", "SY", "CU"];

const normalize = (c) => String(c || "").trim().toUpperCase();
const note = (code) =>
  TABLE[code] || {
    sanctions_note: "country not in the static table - screen against UN, US OFAC, EU and UK OFSI lists as a baseline",
    vat_note: "country not in the static table - research local VAT/GST/indirect-tax registration duties yourself",
    aml_note: "country not in the static table - check local AML/MSB licensing duties and the payment rail's licence",
    unknown: true,
  };

// Pure: checkJurisdiction(seller_country, buyer_country) -> { verdict, notes }.
export function checkJurisdiction(seller_country, buyer_country) {
  const seller = normalize(seller_country);
  const buyer = normalize(buyer_country);
  if (!seller || !buyer) return { ok: false, error: "seller_country_and_buyer_country_required" };

  const restricted_hit = RESTRICTED.includes(seller) || RESTRICTED.includes(buyer);
  const sN = note(seller);
  const bN = note(buyer);
  const unknown_hit = !!(sN.unknown || bN.unknown);

  const verdict = restricted_hit ? "restricted_pair" : unknown_hit ? "enhanced_review" : "standard_review";

  return {
    ok: true,
    seller_country: seller,
    buyer_country: buyer,
    verdict,
    seller_notes: { sanctions: sN.sanctions_note, vat_gst: sN.vat_note, aml: sN.aml_note },
    buyer_notes: { sanctions: bN.sanctions_note, vat_gst: bN.vat_note, aml: bN.aml_note },
    restricted_list: [...RESTRICTED],
    disclaimer: "static heuristic from general public knowledge, not legal advice; verify with a qualified adviser",
    version: JURISDICTION_TABLE_VERSION,
  };
}

export const jurisdictionCheckTool = {
  slug: "x402-jurisdiction-check",
  path: "/api/x402/x402-jurisdiction-check",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Jurisdiction Check",
  tags: ["compliance", "ai-agents"],
  description:
    "x402-jurisdiction-check: static compliance notes for cross-border x402 sales. Give seller_country and buyer_country; get sanctions-screening, VAT/GST and AML notes for each side plus a verdict (standard_review / enhanced_review / restricted_pair) from a small hardcoded public-knowledge table. Explicitly a static heuristic, NOT legal advice. Offline, deterministic. $0.002 on Base.",
  params: {
    seller_country: { description: "seller country/region code, e.g. US, EU, UK, CA, UA, SG" },
    buyer_country: { description: "buyer country/region code" },
  },
  required: ["seller_country", "buyer_country"],
  exampleQuery: { seller_country: "UA", buyer_country: "US" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, seller_notes: { type: "object" }, buyer_notes: { type: "object" }, "mode": { "type": "string" }, "ok": { "type": "boolean" }, "seller_country": { "type": "string" }, "buyer_country": { "type": "string" }, "restricted_list": { "type": "array" }, "disclaimer": { "type": "string" }, "version": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "check",
      "ok": true,
      "seller_country": "UA",
      "buyer_country": "US",
      "verdict": "standard_review",
      "seller_notes": {
        "sanctions": "screen against NSDC sanctions and partner-country lists; wartime banking restrictions move fast",
        "vat_gst": "Ukraine VAT applies to e-services supplied to Ukrainian consumers by non-residents",
        "aml": "NBU currency controls still shape inbound payment rails; confirm the rail is permitted"
      },
      "buyer_notes": {
        "sanctions": "screen both parties against OFAC SDN and related US sanctions lists before the first paid call",
        "vat_gst": "no federal VAT; US buyers generally expect seller-side US sales-tax handling where nexus exists",
        "aml": "money-transmission rules can apply to payment flows; keep the payment rail licensed, not yourself"
      },
      "restricted_list": [
        "IR",
        "KP",
        "SY",
        "CU"
      ],
      "disclaimer": "static heuristic from general public knowledge, not legal advice; verify with a qualified adviser",
      "version": "jc.v1",
      "headline": "standard_review: UA->US is a known non-restricted pair - run the standard sanctions/VAT/AML checklist below",
      "action": "apply the sanctions, VAT/GST and AML notes on both sides before serving this pair",
      "source_note": "public-knowledge compliance baselines (UN/OFAC/EU/OFSI sanctions lists, OSS/OVR VAT regimes, MSB/PSA licensing) hardcoded as a static table",
      "context_note": "risk family: x402-refund-sla (refund path), x402-insurance-fit (exposure sizing), x402-jurisdiction-check (compliance notes)",
      "money_note": "a restricted pair costs the whole business; a missed VAT registration costs a fine - never skip the screening note"
    },
  validate(q) {
    const seller = normalize(q?.seller_country);
    const buyer = normalize(q?.buyer_country);
    if (!/^[A-Z]{2}$/.test(seller)) return { ok: false, error: "seller_country_must_be_two_letter_code" };
    if (!/^[A-Z]{2}$/.test(buyer)) return { ok: false, error: "buyer_country_must_be_two_letter_code" };
    return { ok: true, value: { seller_country: seller, buyer_country: buyer } };
  },
  async run(v) {
    const sourceNote = "public-knowledge compliance baselines (UN/OFAC/EU/OFSI sanctions lists, OSS/OVR VAT regimes, MSB/PSA licensing) hardcoded as a static table";
    const r = checkJurisdiction(v.seller_country, v.buyer_country);
    const headline =
      r.verdict === "restricted_pair"
        ? `restricted_pair: ${r.seller_country}->${r.buyer_country} is on the static restricted list - do not transact until cleared by counsel`
        : r.verdict === "enhanced_review"
          ? `enhanced_review: ${r.seller_country}->${r.buyer_country} includes a country outside the static table - baseline screening plus local research required`
          : `standard_review: ${r.seller_country}->${r.buyer_country} is a known non-restricted pair - run the standard sanctions/VAT/AML checklist below`;
    return {
      ok: true,
      result: {
        mode: "check",
        ...r,
        headline,
        action:
          r.verdict === "restricted_pair"
            ? "stop and refer to a qualified sanctions adviser before any paid call"
            : r.verdict === "enhanced_review"
              ? "screen both parties against UN/OFAC/EU/OFSI lists, then research VAT/GST and AML duties for the unknown side"
              : "apply the sanctions, VAT/GST and AML notes on both sides before serving this pair",
        source_note: sourceNote,
        context_note: "risk family: x402-refund-sla (refund path), x402-insurance-fit (exposure sizing), x402-jurisdiction-check (compliance notes)",
        money_note: "a restricted pair costs the whole business; a missed VAT registration costs a fine - never skip the screening note",
      },
    };
  },
};

// eudr-scope-check: is this product in scope of the EU Deforestation
// Regulation (EUDR, Reg (EU) 2023/1115 as amended), and which deadline
// applies: 30 Dec 2026 (medium/large, plus wood under the EUTR annex)
// or 30 Jun 2027 (micro/small). Offline rule engine over the published
// application dates: production cutoff 29 Jun 2023, deforestation
// cutoff 31 Dec 2020, EUTR->EUDR wood transition until 30 Dec 2029.
// Send commodity= (name) and/or hs= (2-4 digit HS prefix),
// company_size= (micro|small|medium|large), placed_on=, produced_on=
// (ISO dates, optional), now= (ISO, optional). $0.005 USDC on Base.
// Preview at /api/x402/eudr-scope-check-preview.

const DATES = {
  application_medium_large: "2026-12-30",
  application_micro_small: "2027-06-30",
  production_cutoff: "2023-06-29",
  deforestation_cutoff: "2020-12-31",
  eutr_eudr_wood_transition_end: "2029-12-30",
};

const COMMODITIES = {
  cattle: {
    label: "cattle",
    synonyms: ["cattle", "beef", "veal", "cow", "cows", "bovine", "hide", "hides", "leather", "skin", "skins"],
    hsChapters: [
      { chapter: "01", note: "live bovine animals (0102); 0101 horses and other live animals are NOT EUDR", match: "full", prefixes: ["0102"] },
      { chapter: "02", note: "meat and edible offal of bovine animals (0201, 0202, 0206)", match: "full", prefixes: ["0201", "0202", "0206"] },
      { chapter: "41", note: "raw hides, skins and leather of bovine animals", match: "partial" },
      { chapter: "42", note: "articles of leather (partially)", match: "partial" },
      { chapter: "64", note: "footwear with leather uppers (partially)", match: "partial" },
    ],
  },
  cocoa: {
    label: "cocoa",
    synonyms: ["cocoa", "cacao", "chocolate", "cocoa butter", "cocoa powder"],
    hsChapters: [
      { chapter: "18", note: "cocoa and cocoa preparations (1801-1806)", match: "full", prefixes: ["1801", "1802", "1803", "1804", "1805", "1806"] },
    ],
  },
  coffee: {
    label: "coffee",
    synonyms: ["coffee", "roasted coffee", "green coffee", "espresso"],
    hsChapters: [
      { chapter: "09", note: "coffee (0901); 0902 tea is NOT EUDR", match: "partial", prefixes: ["0901"] },
    ],
  },
  oil_palm: {
    label: "oil palm",
    synonyms: ["oil palm", "palm", "palm oil", "palm fat", "palm kernel"],
    hsChapters: [
      { chapter: "15", note: "palm oil (1511); soybean oil (1507) shares the chapter but is a separate commodity", match: "partial", prefixes: ["1511"] },
    ],
  },
  rubber: {
    label: "rubber",
    synonyms: ["rubber", "latex", "tyre", "tyres", "tire", "tires", "natural rubber"],
    hsChapters: [
      { chapter: "40", note: "rubber, rubber articles and tyres (4001-4012)", match: "full" },
    ],
  },
  soy: {
    label: "soy",
    synonyms: ["soy", "soya", "soybean", "soybeans", "soy meal", "soy oil"],
    hsChapters: [
      { chapter: "12", note: "soybeans (1201); other oil seeds (1202 peanuts, ...) share this chapter but are NOT EUDR", match: "partial", prefixes: ["1201"] },
      { chapter: "15", note: "soybean oil (1507); palm oil (1511) shares the chapter", match: "partial", prefixes: ["1507"] },
    ],
  },
  wood: {
    label: "wood",
    synonyms: ["wood", "timber", "lumber", "wooden", "furniture", "paper", "pulp", "board", "plywood", "veneer"],
    hsChapters: [
      { chapter: "44", note: "wood and articles of wood (4401-4421)", match: "full" },
      { chapter: "47", note: "pulp of wood (4701-4705)", match: "partial" },
      { chapter: "48", note: "paper and paperboard (4801-4814)", match: "partial" },
      { chapter: "94", note: "wooden furniture (9401, 9403)", match: "partial" },
    ],
  },
};

function normCommodity(raw) {
  const s = String(raw || "").toLowerCase().trim();
  if (!s) return null;
  for (const key of Object.keys(COMMODITIES)) {
    if (s === key || s === COMMODITIES[key].label) return key;
    if (COMMODITIES[key].synonyms.includes(s)) return key;
  }
  // substring pass for things like "palm oil futures"
  for (const key of Object.keys(COMMODITIES)) {
    if (COMMODITIES[key].synonyms.some((syn) => s.includes(syn))) return key;
  }
  return null;
}

function hsChapter(raw) {
  const s = String(raw || "").replace(/[^0-9]/g, "");
  if (!s) return null;
  return s.slice(0, 2);
}

// 4-digit HS prefix when the caller sent at least 4 digits; otherwise null
// (2-digit hs= stays chapter-level: no way to disambiguate within a chapter).
function hsPrefix(raw) {
  const s = String(raw || "").replace(/[^0-9]/g, "");
  if (s.length < 4) return null;
  return s.slice(0, 4);
}

function isoDay(d) {
  return new Date(d).toISOString().slice(0, 10);
}

function dayDiff(fromIso, toIso) {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 86400000);
}

export const eudrScopeCheckTool = {
  slug: "eudr-scope-check",
  path: "/api/x402/eudr-scope-check",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno EUDR Scope Check",
  tags: ["eudr", "compliance", "eu", "customs", "deforestation", "ecommerce"],
  description:
    "eudr-scope-check: is a product in scope of the EU Deforestation Regulation, and which deadline applies: 30 Dec 2026 (medium/large, wood under EUTR) or 30 Jun 2027 (micro/small)? Offline rule engine: 7 commodities, HS chapter heuristic with exact 4-digit prefixes where Annex I names codes (0902 tea and 0101 horses return out of scope), production and transition cutoffs. Send commodity= and/or hs=, company_size=, placed_on=. $0.005 USDC on Base. Preview at /api/x402/eudr-scope-check-preview.",
  params: {
    commodity: { description: "one of: cattle, cocoa, coffee, oil palm, rubber, soy, wood, or a common synonym (beef, chocolate, furniture, paper, palm oil...)" },
    hs: { description: "HS code prefix (2-4 digits), e.g. 1806 for chocolate, 4419 for wooden articles; 4-digit codes are checked exactly where Annex I names them (0902 tea, 0101 horses, 1202 peanuts return out of scope)" },
    company_size: { description: "micro, small, medium or large (EU recommendation 2003/361/EC classes); optional" },
    placed_on: { description: "ISO date the product is placed on the EU market, default today" },
    produced_on: { description: "ISO date (or year) the commodity was produced/harvested; optional" },
    now: { description: "ISO now for day-count math; optional, defaults to server time" },
  },
  required: [],
  exampleQuery: { commodity: "coffee", company_size: "medium", placed_on: "2027-01-15" },
  outputSchema: { type: "object", properties: { in_scope: { type: "boolean" }, scope_status: { type: "string" }, commodity: { type: "string" }, hs_chapter: { type: ["string", "null"] }, hs_note: { type: ["string", "null"] }, deadline: { type: "string" }, days_to_deadline: { type: "number" }, placed_on: { type: "string" }, produced_on: { type: ["string", "null"] }, production_cutoff: { type: "string" }, deforestation_cutoff: { type: "string" }, eutr_transition: { type: "boolean" }, requirements: { type: "array" }, action: { type: "string" }, verify_note: { type: "string" }, disclaimer: { type: "string" } }, required: ["in_scope", "scope_status"] },
  outputExample: {
    in_scope: true,
    scope_status: "in_scope",
    commodity: "coffee",
    hs_chapter: "09",
    hs_note: "coffee (0901)",
    deadline: "2026-12-30",
    days_to_deadline: 0,
    placed_on: "2027-01-15",
    produced_on: null,
    production_cutoff: "2023-06-29",
    deforestation_cutoff: "2020-12-31",
    eutr_transition: false,
    requirements: [
      "deforestation-free: land not subject to deforestation after 2020-12-31",
      "produced in accordance with the legislation of the country of production",
      "geolocation coordinates of the plots of land (not just country of origin)",
      "due diligence statement filed via the EU Information System before placing the product on the market",
    ],
    action: "medium/large operator: EUDR applies from 2026-12-30; collect plot geolocation + legality proof from suppliers and file the due diligence statement before the first placement",
    verify_note: "chapter-level heuristic; the exact 4-digit HS determination requires Annex I of Reg (EU) 2023/1115 (as amended by Delegated Reg (EU) 2026/2102)",
    disclaimer: "informational tool, not legal advice",
  },
  validate(q) {
    const commodity = normCommodity(q?.commodity);
    const chapter = hsChapter(q?.hs);
    const prefix = hsPrefix(q?.hs);
    if (!commodity && !chapter) {
      return { ok: false, error: "commodity_or_hs_required", hint: "send commodity=coffee or hs=1806 (or both)" };
    }
    const size = String(q?.company_size || "").toLowerCase().trim();
    if (size && !["micro", "small", "medium", "large"].includes(size)) {
      return { ok: false, error: "invalid_company_size", hint: "micro | small | medium | large" };
    }
    const date = (v) => {
      if (!v) return null;
      const t = Date.parse(String(v).length === 4 ? `${v}-01-01` : v);
      return Number.isNaN(t) ? "bad" : t;
    };
    const placed = date(q?.placed_on);
    if (placed === "bad") return { ok: false, error: "placed_on_not_iso" };
    const produced = date(q?.produced_on);
    if (produced === "bad") return { ok: false, error: "produced_on_not_iso" };
    const now = date(q?.now);
    if (now === "bad") return { ok: false, error: "now_not_iso" };
    return { ok: true, value: { commodity, chapter, prefix, size: size || null, placed: placed || null, produced: produced || null, now: now || null } };
  },
  async run(v) {
    const nowIso = isoDay(v.now ?? Date.now());
    const placedIso = isoDay(v.placed ?? Date.now());
    const key = v.commodity || COMMODITIES.cocoa && Object.keys(COMMODITIES).find((k) => COMMODITIES[k].hsChapters.some((c) => c.chapter === v.chapter));
    const commodityKey = v.commodity || key;
    const commodity = commodityKey ? COMMODITIES[commodityKey] : null;
    const chapterMatches = v.chapter
      ? (commodity ? commodity.hsChapters : Object.keys(COMMODITIES).flatMap((k) => COMMODITIES[k].hsChapters)).filter((c) => c.chapter === v.chapter)
      : (commodity ? commodity.hsChapters : []);
    const hsChapterList = v.chapter ? chapterMatches : [];
    const hsHit = hsChapterList[0] || null;

    if (v.chapter && !hsHit) {
      return { ok: true, result: {
        in_scope: false,
        scope_status: "chapter_not_matched",
        commodity: commodity ? commodity.label : null,
        hs_chapter: v.chapter,
        hs_note: null,
        placed_on: placedIso,
        production_cutoff: DATES.production_cutoff,
        deforestation_cutoff: DATES.deforestation_cutoff,
        requirements: [],
        action: `HS chapter ${v.chapter} is not one of the EUDR commodity chapters in this heuristic; verify against Annex I of Reg (EU) 2023/1115 before treating it as out of scope`,
        verify_note: "chapter-level heuristic; Annex I lists 4-digit codes, and Delegated Reg (EU) 2026/2102 added products with application from 2027-12-30",
        disclaimer: "informational tool, not legal advice",
      } };
    }

    const isWood = commodityKey === "wood";
    const eutrTransition = isWood;

    // 4-digit HS prefix strictness: when the matched chapter entry lists the
    // exact in-scope codes, a same-chapter non-EUDR code (0902 tea, 0101
    // horses, 1202 peanuts, 1514 other veg oils) is out of scope regardless
    // of the chapter-level commodity guess. Reported by @Agorean_ai 2027-01-01.
    const strictPrefixMiss = v.prefix && hsHit && Array.isArray(hsHit.prefixes) && !hsHit.prefixes.includes(v.prefix);
    if (strictPrefixMiss) {
      const conflict = v.commodity ? ` (sent commodity=${commodity ? commodity.label : v.commodity} conflicts with the code)` : "";
      return { ok: true, result: {
        in_scope: false,
        scope_status: "hs_out_of_scope",
        commodity: commodity ? commodity.label : null,
        hs_chapter: v.chapter,
        hs_note: hsHit.note,
        hs_match: "prefix_exact",
        hs_prefix: v.prefix,
        company_size: v.size,
        deadline: null,
        days_to_deadline: null,
        placed_on: placedIso,
        produced_on: v.produced ? isoDay(v.produced) : null,
        production_cutoff: DATES.production_cutoff,
        deforestation_cutoff: DATES.deforestation_cutoff,
        eutr_transition: false,
        requirements: [],
        action: `HS ${v.prefix} is not an EUDR commodity code${conflict}; chapter ${v.chapter} covers ${hsHit.prefixes.join(", ")}. EUDR scope is cattle, cocoa, coffee, oil palm, rubber, soy and wood. Verify against Annex I of Reg (EU) 2023/1115 before treating it as out of scope`,
        verify_note: "chapter-level heuristic with exact 4-digit prefixes where Annex I names the codes; Delegated Reg (EU) 2026/2102 adds products applying from 2027-12-30",
        disclaimer: "informational tool, not legal advice",
      } };
    }
    const producedIso = v.produced ? isoDay(v.produced) : null;
    const producedBeforeCutoff = producedIso ? producedIso < DATES.production_cutoff : null;

    let deadline = null;
    if (v.size === "medium" || v.size === "large") deadline = DATES.application_medium_large;
    else if (v.size === "micro" || v.size === "small") deadline = eutrTransition ? DATES.application_medium_large : DATES.application_micro_small;

    let scope_status;
    if (producedBeforeCutoff === true && !eutrTransition) {
      scope_status = "pre_cutoff_out";
    } else if (producedBeforeCutoff === true && eutrTransition) {
      scope_status = placedIso > DATES.eutr_eudr_wood_transition_end ? "in_scope" : "eutr_regime";
    } else if (deadline && placedIso < deadline) {
      scope_status = "transitional_out";
    } else {
      scope_status = "in_scope";
    }

    const in_scope = scope_status === "in_scope";
    const effDeadline = scope_status === "eutr_regime" ? DATES.eutr_eudr_wood_transition_end : deadline;
    const days = effDeadline ? dayDiff(nowIso, effDeadline) : null;

    const requirements = in_scope ? [
      "deforestation-free: land not subject to deforestation after 2020-12-31",
      "produced in accordance with the legislation of the country of production",
      "geolocation coordinates of the plots of land (postal address only for micro/small primary operators in low-risk countries)",
      "due diligence statement (or simplified declaration) filed via the EU Information System before the first placement",
    ] : [];

    const sizeNote = v.size
      ? `${v.size} operator: EUDR applies from ${deadline}`
      : "company_size= not sent: medium/large apply from 2026-12-30, most micro/small from 2027-06-30 (wood under the EUTR annex: already 2026-12-30)";

    const action = scope_status === "pre_cutoff_out"
      ? `commodity produced before 2023-06-29: EUDR does not apply; keep conclusive evidence of the production date`
      : scope_status === "eutr_regime"
        ? `wood produced before 2023-06-29 stays under EUTR (Reg 995/2010) until 2029-12-30; EUDR applies to placements from 2029-12-31`
        : scope_status === "transitional_out"
          ? `placed before ${deadline}: transitional period, main EUDR duties do not apply; keep conclusive and verifiable evidence that the product was placed before the application date`
          : `${sizeNote}; collect plot geolocation + legality proof from suppliers and file the due diligence statement before the first placement`;

    return { ok: true, result: {
      in_scope,
      scope_status,
      commodity: commodity ? commodity.label : null,
      hs_chapter: v.chapter || null,
      hs_note: hsHit ? hsHit.note : null,
      hs_match: hsHit ? hsHit.match : null,
      company_size: v.size,
      deadline: effDeadline,
      days_to_deadline: days,
      placed_on: placedIso,
      produced_on: producedIso,
      production_cutoff: DATES.production_cutoff,
      deforestation_cutoff: DATES.deforestation_cutoff,
      eutr_transition: eutrTransition,
      requirements,
      action,
      verify_note: "chapter-level heuristic; the exact 4-digit HS determination requires Annex I of Reg (EU) 2023/1115 (as amended by Delegated Reg (EU) 2026/2102, which adds products applying from 2027-12-30)",
      disclaimer: "informational tool, not legal advice",
    } };
  },
};

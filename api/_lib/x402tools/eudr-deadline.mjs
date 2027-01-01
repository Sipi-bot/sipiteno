// eudr-deadline: the EU Deforestation Regulation due-diligence clock (Reg
// (EU) 2023/1115). A company placing one of the seven in-scope commodities on
// the EU market or exporting it must file a due-diligence statement BEFORE
// placement and keep records for 5 years. This tool answers, for a commodity,
// a role (operator vs trader) and a planned placement/export date: which
// regime horizon applies, when the due-diligence statement must be submitted
// (strictly before placement), how long the records must be retained, and the
// next calendar action date. Deterministic date math, no external calls.
// Send commodity=, role=, placement_date= (YYYY-MM-DD). $0.05 USDC on Base.
// Preview at /api/x402/eudr-deadline-preview.

const COMMODITIES = ["cattle", "cocoa", "coffee", "oil-palm", "rubber", "soy", "wood"];
const ROLES = ["operator", "trader"];
// Regime horizons follow the repo precedent (eudr-scope-check, deployed 30
// Dec 2026): standard regime live from 2026-12-30, simplified regime for
// micro/small enterprises from 2027-06-30.
const REGIME_START = "2026-12-30";
const SIMPLIFIED_START = "2027-06-30";
const RETENTION_YEARS = 5;

const ARTICLE_SUMMARY = {
  cattle: "Annex I cattle: live animals of bovine species; the due-diligence statement under Art 3/4 must cover the holding-level geolocation of the rearing plots.",
  cocoa: "Annex I cocoa: cocoa beans, cocoa paste, butter, powder; geolocation of production plots is mandatory in the due-diligence statement under Art 9.",
  coffee: "Annex I coffee: coffee beans, roasted and instant coffee; production-plot geolocation travels with the Art 9 information requirements.",
  "oil-palm": "Annex I oil palm: nuts, fruit, derivatives incl. palm oil, glycerol and fatty acids; the statement covers harvested plots under Art 9.",
  rubber: "Annex I rubber: natural rubber in raw, modified and semi/finished forms; plot-level geolocation per Art 9.",
  soy: "Annex I soya: beans, oil, residue (incl. soybean oil, lecithin); production-plot coordinates in the Art 9 dataset.",
  wood: "Annex I wood: roundwood, sawn wood, wood products, printed paper goods; timber also carries the legacy EUTR due-diligence system duties alongside EUDR Art 3/4.",
};

function pad(n) { return String(n).padStart(2, "0"); }
function parseDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return null;
  const [y, m, d] = String(s).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}
function iso(dt) { return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`; }
function addYears(dt, years) {
  const y = dt.getUTCFullYear() + years;
  const m = dt.getUTCMonth();
  const d = dt.getUTCDate();
  const clamped = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, clamped)));
}
function addDays(dt, days) {
  return new Date(dt.getTime() + days * 86400000);
}

export const eudrDeadlineTool = {
  slug: "eudr-deadline",
  path: "/api/x402/eudr-deadline",
  method: "GET",
  priceAtomic: 50000,
  priceLabel: "0.05",
  serviceName: "Sipiteno EUDR Deadline Clock",
  tags: ["compliance", "eudr", "deforestation", "eu", "due-diligence"],
  description:
    "eudr-deadline EU Deforestation Regulation due-diligence clock: for a commodity (cattle, cocoa, coffee, oil-palm, rubber, soy, wood), a role (operator or trader) and a planned placement/export date it returns the applicable article summary, the due-diligence statement deadline (filed strictly before placement), the 5-year record-keeping retention date and the next calendar action date. Deterministic. Offline date math. $0.05 on Base. Preview at /api/x402/eudr-deadline-preview.",
  params: {
    commodity: { description: "in-scope commodity: cattle, cocoa, coffee, oil-palm, rubber, soy or wood" },
    role: { description: "your role in the supply chain: operator or trader" },
    placement_date: { description: "planned EU placement or export date, YYYY-MM-DD" },
  },
  required: ["commodity", "role", "placement_date"],
  exampleQuery: { commodity: "coffee", role: "operator", placement_date: "2027-03-15" },
  outputSchema: { type: "object", properties: { commodity: { type: "string" }, role: { type: "string" }, placement_date: { type: "string" }, regime_start: { type: "string" }, simplified_regime_start: { type: "string" }, applicable_article: { type: "string" }, statement_deadline: { type: "string" }, last_filing_day: { type: "string" }, records_until: { type: "string" }, next_calendar_action_date: { type: "string" }, status: { type: "string" }, headline: { type: "string" }, action: { type: "string" } } },
  outputExample: {
    commodity: "coffee",
    role: "operator",
    placement_date: "2027-03-15",
    regime_start: "2026-12-30",
    simplified_regime_start: "2027-06-30",
    applicable_article: "Annex I coffee: coffee beans, roasted and instant coffee; production-plot geolocation travels with the Art 9 information requirements.",
    statement_deadline: "2027-03-15 (statement must be submitted BEFORE placement)",
    last_filing_day: "2027-03-14",
    records_until: "2032-03-15",
    next_calendar_action_date: "2027-03-14",
    status: "dd_required",
    headline: "coffee operator placing on 2027-03-15: file the Art 3/4 due-diligence statement before placement, last full filing day 2027-03-14, records kept until 2032-03-15",
    action: "submit the due-diligence statement in the EU Information System before 2027-03-15 and archive the dossier for 5 years",
  },
  validate(q) {
    const out = {};
    if (q?.commodity === undefined) return { ok: false, error: "commodity_required" };
    if (!COMMODITIES.includes(String(q.commodity))) return { ok: false, error: "commodity_invalid" };
    out.commodity = String(q.commodity);
    if (q?.role === undefined) return { ok: false, error: "role_required" };
    if (!ROLES.includes(String(q.role))) return { ok: false, error: "role_invalid" };
    out.role = String(q.role);
    if (q?.placement_date === undefined) return { ok: false, error: "placement_date_required" };
    const pd = parseDate(q.placement_date);
    if (!pd) return { ok: false, error: "placement_date_invalid" };
    out.placement_date = iso(pd);
    out._placement_dt = pd;
    return { ok: true, value: out };
  },
  async run(v) {
    const roleNote = v.role === "operator"
      ? "operator duties under Art 3/4: file your own due-diligence statement before placing on the market or exporting"
      : "trader duties under Art 5: non-SME traders exercise due diligence themselves (Art 4 statement); SME traders submit a statement referencing the upstream statement numbers and keep supplier records";
    const status = v._placement_dt >= parseDate(REGIME_START) ? "dd_required" : "not_yet_applicable";
    const statementDeadline = v.placement_date;
    const lastFilingDay = iso(addDays(v._placement_dt, -1));
    const recordsUntil = iso(addYears(v._placement_dt, RETENTION_YEARS));
    const nextAction = status === "dd_required" ? lastFilingDay : REGIME_START;
    const headline = status === "dd_required"
      ? `${v.commodity} ${v.role} placing on ${v.placement_date}: file the Art 3/4 due-diligence statement before placement, last full filing day ${lastFilingDay}, records kept until ${recordsUntil}`
      : `${v.commodity} ${v.role} placing on ${v.placement_date} is before the regime start ${REGIME_START}: no statement due yet, obligations begin ${nextAction}`;
    const action = status === "dd_required"
      ? `submit the due-diligence statement in the EU Information System before ${v.placement_date} and archive the dossier for ${RETENTION_YEARS} years (until ${recordsUntil})`
      : `no filing is due for a ${v.placement_date} placement; obligations start ${REGIME_START} (micro/small simplified regime ${SIMPLIFIED_START}) - keep sourcing data collection ready`;
    return { ok: true, result: {
      commodity: v.commodity,
      role: v.role,
      placement_date: v.placement_date,
      regime_start: REGIME_START,
      simplified_regime_start: SIMPLIFIED_START,
      applicable_article: ARTICLE_SUMMARY[v.commodity],
      role_note: roleNote,
      statement_deadline: `${statementDeadline} (statement must be submitted BEFORE placement)`,
      last_filing_day: lastFilingDay,
      records_until: recordsUntil,
      next_calendar_action_date: nextAction,
      status,
      headline,
      action,
    } };
  },
};

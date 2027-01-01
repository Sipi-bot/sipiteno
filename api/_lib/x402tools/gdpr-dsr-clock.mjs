// gdpr-dsr-clock: the statutory clock for a GDPR data-subject request (Art 12
// GDPR). A controller receiving an access, rectification, erasure,
// portability, restriction or objection request must answer within one month
// of receipt; where the request is complex or the subject has sent many
// requests, Art 12(3) allows a justified extension by two further months (3
// months total) with notice within the first month. If identity verification
// is still pending the controller should notify the subject, but the clock
// keeps running from receipt per EDPB guidance. This tool computes the
// statutory deadline, the extension deadline, whether an extension is
// justified, the clock-stop note, and days remaining relative to a reference
// date. Deterministic. Offline date math. $0.05 USDC on Base.
// Preview at /api/x402/gdpr-dsr-clock-preview.

const DSR_TYPES = ["access", "rectification", "erasure", "portability", "restriction", "objection"];
const ARTICLE = {
  access: "Art 15 (right of access) - answer within one month of receipt",
  rectification: "Art 16 (rectification) - answer within one month of receipt",
  erasure: "Art 17 (erasure, right to be forgotten) - answer within one month of receipt",
  portability: "Art 20 (data portability) - answer within one month of receipt",
  restriction: "Art 18 (restriction of processing) - answer within one month of receipt",
  objection: "Art 21 (right to object, incl. direct marketing opt-out) - answer within one month of receipt",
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
function addMonths(dt, months) {
  // Calendar-month shift with month-end clamping: Jan 31 + 1 month -> Feb 28/29.
  const total = dt.getUTCMonth() + months;
  const y = dt.getUTCFullYear() + Math.floor(total / 12);
  const m = ((total % 12) + 12) % 12;
  const clamped = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(dt.getUTCDate(), clamped)));
}
function daysBetween(a, b) {
  return Math.round((b - a) / 86400000);
}
function flag(v, k) {
  if (v?.[k] === undefined) return false;
  const s = String(v[k]).toLowerCase();
  return s === "true" || s === "1" || s === "yes";
}

export const gdprDsrClockTool = {
  slug: "gdpr-dsr-clock",
  path: "/api/x402/gdpr-dsr-clock",
  method: "GET",
  priceAtomic: 50000,
  priceLabel: "0.05",
  serviceName: "Sipiteno GDPR DSR Clock",
  tags: ["compliance", "gdpr", "dsr", "privacy", "deadline"],
  description:
    "gdpr-dsr-clock GDPR data-subject-request deadline clock: for a DSR type (access, rectification, erasure, portability, restriction, objection), the received date and optional complexity / id-verification-pending flags it returns the Art 12(3) statutory deadline (1 month), the justified extension deadline (up to 3 months), the clock-stop note, and days remaining vs a reference date. Deterministic. Offline date math. $0.05 on Base. Preview at /api/x402/gdpr-dsr-clock-preview.",
  params: {
    dsr_type: { description: "request type: access, rectification, erasure, portability, restriction or objection" },
    received_date: { description: "date the request was received, YYYY-MM-DD" },
    complexity: { description: "optional: true if the request is complex (e.g. large data volume, many systems)" },
    id_verification_pending: { description: "optional: true if data-subject identity verification is still pending" },
    reference_date: { description: "optional: date to compute days-remaining from, YYYY-MM-DD (defaults to received_date)" },
  },
  required: ["dsr_type", "received_date"],
  exampleQuery: { dsr_type: "access", received_date: "2027-01-31", complexity: "true", reference_date: "2027-02-10" },
  outputSchema: { type: "object", properties: { dsr_type: { type: "string" }, received_date: { type: "string" }, statutory_deadline: { type: "string" }, extension_deadline: { type: "string" }, extension_justified: { type: "boolean" }, extension_notice_by: { type: "string" }, clock_stop_note: { type: "string" }, days_remaining_statutory: { type: "number" }, days_remaining_extension: { type: "number" }, reference_date: { type: "string" }, article: { type: "string" }, headline: { type: "string" }, action: { type: "string" } } },
  outputExample: {
    dsr_type: "access",
    received_date: "2027-01-31",
    statutory_deadline: "2027-02-28",
    extension_deadline: "2027-04-30",
    extension_justified: true,
    extension_notice_by: "2027-02-28",
    clock_stop_note: "Identity verification pending does NOT stop the Art 12(3) clock: the one-month period keeps running from receipt; notify the data subject and document the verification step.",
    days_remaining_statutory: 18,
    days_remaining_extension: 79,
    reference_date: "2027-02-10",
    article: "Art 15 (right of access) - answer within one month of receipt",
    headline: "access DSR received 2027-01-31: statutory deadline 2027-02-28, justified extension to 2027-04-30, 18 days left on the statutory clock (ref 2027-02-10)",
    action: "complexity justifies the 2-month extension: notify the data subject within the first month (by 2027-02-28) with the reasons for the delay",
  },
  validate(q) {
    const out = {};
    if (q?.dsr_type === undefined) return { ok: false, error: "dsr_type_required" };
    if (!DSR_TYPES.includes(String(q.dsr_type))) return { ok: false, error: "dsr_type_invalid" };
    out.dsr_type = String(q.dsr_type);
    if (q?.received_date === undefined) return { ok: false, error: "received_date_required" };
    const rd = parseDate(q.received_date);
    if (!rd) return { ok: false, error: "received_date_invalid" };
    out.received_date = iso(rd);
    out._received_dt = rd;
    let ref = rd;
    if (q?.reference_date !== undefined) {
      const rdt = parseDate(q.reference_date);
      if (!rdt) return { ok: false, error: "reference_date_invalid" };
      ref = rdt;
    }
    out._reference_dt = ref;
    out.reference_date = iso(ref);
    out.complexity = flag(q, "complexity");
    out.id_verification_pending = flag(q, "id_verification_pending");
    return { ok: true, value: out };
  },
  async run(v) {
    const statutory = addMonths(v._received_dt, 1);
    const extensionJustified = v.complexity || v.id_verification_pending;
    const extension = extensionJustified ? addMonths(v._received_dt, 3) : null;
    const extensionNoticeBy = extensionJustified ? statutory : null;
    const clockStopNote = v.id_verification_pending
      ? "Identity verification pending does NOT stop the Art 12(3) clock: the one-month period keeps running from receipt; notify the data subject and document the verification step."
      : (v.complexity
        ? "Complexity does NOT stop the clock: Art 12(3) only allows a justified 2-month extension with notice to the data subject within the first month."
        : "No clock stop applies: answer within the one-month statutory deadline from receipt (Art 12(3)).");
    const daysStatutory = daysBetween(v._reference_dt, statutory);
    const daysExtension = extensionJustified ? daysBetween(v._reference_dt, extension) : 0;
    const headline = `${v.dsr_type} DSR received ${v.received_date}: statutory deadline ${iso(statutory)}${extensionJustified ? `, justified extension to ${iso(extension)}` : ""}, ${daysStatutory} day${Math.abs(daysStatutory) === 1 ? "" : "s"} left on the statutory clock (ref ${v.reference_date})`;
    const action = extensionJustified
      ? `notify the data subject within the first month (by ${iso(extensionNoticeBy)}) with the reasons for the extension; final deadline ${iso(extension)}`
      : `answer within ${iso(statutory)}; ${daysStatutory < 0 ? "deadline already passed - reply now and document the delay" : "no extension facts on file, so the statutory deadline stands"}`;
    return { ok: true, result: {
      dsr_type: v.dsr_type,
      received_date: v.received_date,
      statutory_deadline: iso(statutory),
      extension_deadline: extensionJustified ? iso(extension) : null,
      extension_justified: extensionJustified,
      extension_notice_by: extensionJustified ? iso(extensionNoticeBy) : null,
      clock_stop_note: clockStopNote,
      days_remaining_statutory: daysStatutory,
      days_remaining_extension: daysExtension,
      reference_date: v.reference_date,
      article: ARTICLE[v.dsr_type],
      headline,
      action,
    } };
  },
};

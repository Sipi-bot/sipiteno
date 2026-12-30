// shopify-tax-filing-check: after Shopify Tax automated filing ends for
// sales after 31 Dec 2026, who files the next US state sales tax return?
// Offline rule engine over a per-state dataset (50 states + DC coverage via
// state rules): economic nexus thresholds, supported filing frequencies,
// the first uncovered return after Shopify's final automated return, and the
// 2027 due date (weekend/holiday adjusted). New York exception: automated
// filing also covers the full Dec 2026 - Feb 2027 quarterly return.
// Send states= (comma-separated USPS codes or "all"), optionally
// sales_by_state= (JSON object) and filing_frequency= (monthly|quarterly|
// semiannual|annual|auto). $0.005 USDC on Base.
// Preview at /api/x402/shopify-tax-filing-check-preview.

const DATA_VERSION = "2026-12-30.1";
const CUTOFF_SALES = "2026-12-31"; // last date of sales covered by Shopify automated filing
const NY_COVERED_THROUGH = "2027-02-28"; // NY exception: full Dec 2026 - Feb 2027 quarterly return
const NY_CODE = "NY";
const NO_SALES_TAX_NOTE =
  "no general statewide sales tax; local taxes only where applicable";

const STATES = {"AL":{"name":"Alabama","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[250000,"none",null],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"AK":{"name":"Alaska","rule":"20th","freqs":[],"nx":[100000,"none",null],"nxNote":"","monthly":null,"monthlyPeriod":null,"quarterly":null,"quarterlyPeriod":null,"qStyle":null,"semiannual":null,"annual":null},"AZ":{"name":"Arizona","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"AR":{"name":"Arkansas","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[100000,"or",200],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"CA":{"name":"California","rule":"last day of the month","freqs":["monthly","quarterly","annual"],"nx":[500000,"none",null],"nxNote":"","monthly":"2027-02-01","monthlyPeriod":"December 2026","quarterly":"2027-02-01","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"end_of_next_month","semiannual":null,"annual":"2027-02-01"},"CO":{"name":"Colorado","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"CT":{"name":"Connecticut","rule":"last day of the month","freqs":["monthly","quarterly","annual"],"nx":[100000,"and",200],"nxNote":"","monthly":"2027-02-01","monthlyPeriod":"December 2026","quarterly":"2027-02-01","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"end_of_next_month","semiannual":null,"annual":"2027-02-01"},"DE":{"name":"Delaware","rule":"20th","freqs":[],"nx":[null,"none",null],"nxNote":"no statewide sales tax","monthly":null,"monthlyPeriod":null,"quarterly":null,"quarterlyPeriod":null,"qStyle":null,"semiannual":null,"annual":null},"FL":{"name":"Florida","rule":"20th","freqs":["monthly","quarterly","semiannual","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":"2027-01-20","annual":"2027-01-20"},"GA":{"name":"Georgia","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[100000,"or",200],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"HI":{"name":"Hawaii","rule":"20th","freqs":["monthly","quarterly","semiannual"],"nx":[100000,"or",200],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":"2027-01-20","annual":null},"ID":{"name":"Idaho","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"IL":{"name":"Illinois","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"IN":{"name":"Indiana","rule":"20th","freqs":["monthly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":null,"quarterlyPeriod":null,"qStyle":null,"semiannual":null,"annual":"2027-01-20"},"IA":{"name":"Iowa","rule":"last day of the month","freqs":["monthly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-02-01","monthlyPeriod":"December 2026","quarterly":null,"quarterlyPeriod":null,"qStyle":null,"semiannual":null,"annual":"2027-02-01"},"KS":{"name":"Kansas","rule":"25th","freqs":["monthly","quarterly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-01-26","monthlyPeriod":"December 2026","quarterly":"2027-01-26","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-26"},"KY":{"name":"Kentucky","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"LA":{"name":"Louisiana","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"ME":{"name":"Maine","rule":"15th","freqs":["monthly","quarterly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-01-15","monthlyPeriod":"December 2026","quarterly":"2027-01-15","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-15"},"MD":{"name":"Maryland","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[100000,"or",200],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"MA":{"name":"Massachusetts","rule":"30th","freqs":["monthly","quarterly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-02-01","monthlyPeriod":"December 2026","quarterly":"2027-02-01","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-02-01"},"MI":{"name":"Michigan","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[100000,"or",200],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-03-02"},"MN":{"name":"Minnesota","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[100000,"or",200],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-02-05"},"MS":{"name":"Mississippi","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[250000,"none",null],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"MO":{"name":"Missouri","rule":"last day of the month","freqs":["monthly","quarterly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-02-01","monthlyPeriod":"December 2026","quarterly":"2027-02-01","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"end_of_next_month","semiannual":null,"annual":"2027-02-01"},"MT":{"name":"Montana","rule":"20th","freqs":[],"nx":[null,"none",null],"nxNote":"no statewide sales tax","monthly":null,"monthlyPeriod":null,"quarterly":null,"quarterlyPeriod":null,"qStyle":null,"semiannual":null,"annual":null},"NE":{"name":"Nebraska","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[100000,"or",200],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"NV":{"name":"Nevada","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[100000,"or",200],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"NH":{"name":"New Hampshire","rule":"20th","freqs":[],"nx":[null,"none",null],"nxNote":"no statewide sales tax","monthly":null,"monthlyPeriod":null,"quarterly":null,"quarterlyPeriod":null,"qStyle":null,"semiannual":null,"annual":null},"NJ":{"name":"New Jersey","rule":"20th","freqs":["monthly","quarterly"],"nx":[100000,"or",200],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":null},"NM":{"name":"New Mexico","rule":"25th","freqs":["monthly","quarterly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-01-26","monthlyPeriod":"December 2026","quarterly":"2027-01-26","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-26"},"NY":{"name":"New York","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[500000,"and",100],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-03-22","quarterlyPeriod":"quarter ending May 2027","qStyle":"quarter_dec_feb","semiannual":null,"annual":"2027-03-22"},"NC":{"name":"North Carolina","rule":"20th","freqs":["monthly","quarterly"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-02-01","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"end_of_next_month","semiannual":null,"annual":null},"ND":{"name":"North Dakota","rule":"last day of the month","freqs":["monthly","quarterly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-02-01","monthlyPeriod":"December 2026","quarterly":"2027-02-01","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"end_of_next_month","semiannual":null,"annual":"2027-02-01"},"OH":{"name":"Ohio","rule":"23rd","freqs":["monthly","semiannual"],"nx":[100000,"or",200],"nxNote":"","monthly":"2027-01-25","monthlyPeriod":"December 2026","quarterly":null,"quarterlyPeriod":null,"qStyle":null,"semiannual":"2027-01-25","annual":null},"OK":{"name":"Oklahoma","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"OR":{"name":"Oregon","rule":"20th","freqs":[],"nx":[null,"none",null],"nxNote":"no statewide sales tax","monthly":null,"monthlyPeriod":null,"quarterly":null,"quarterlyPeriod":null,"qStyle":null,"semiannual":null,"annual":null},"PA":{"name":"Pennsylvania","rule":"20th","freqs":["monthly","quarterly","semiannual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":"2027-01-20","annual":null},"RI":{"name":"Rhode Island","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[100000,"or",200],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"SC":{"name":"South Carolina","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"SD":{"name":"South Dakota","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"TN":{"name":"Tennessee","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"TX":{"name":"Texas","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[500000,"none",null],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"UT":{"name":"Utah","rule":"last day of the month","freqs":["monthly","quarterly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-02-01","monthlyPeriod":"December 2026","quarterly":"2027-02-01","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"end_of_next_month","semiannual":null,"annual":"2027-02-01"},"VT":{"name":"Vermont","rule":"25th","freqs":["monthly","quarterly","annual"],"nx":[100000,"or",200],"nxNote":"","monthly":"2027-01-26","monthlyPeriod":"December 2026","quarterly":"2027-01-26","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-26"},"VA":{"name":"Virginia","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[100000,"or",200],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"WA":{"name":"Washington","rule":"25th","freqs":["monthly","quarterly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-01-26","monthlyPeriod":"December 2026","quarterly":"2027-01-26","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-04-15"},"WV":{"name":"West Virginia","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[100000,"or",200],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"WI":{"name":"Wisconsin","rule":"20th","freqs":["monthly","quarterly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-01-20","monthlyPeriod":"December 2026","quarterly":"2027-01-20","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"calendar_quarter","semiannual":null,"annual":"2027-01-20"},"WY":{"name":"Wyoming","rule":"last day of the month","freqs":["monthly","quarterly","annual"],"nx":[100000,"none",null],"nxNote":"","monthly":"2027-02-01","monthlyPeriod":"December 2026","quarterly":"2027-02-01","quarterlyPeriod":"Q4 2026 (Oct-Dec)","qStyle":"end_of_next_month","semiannual":null,"annual":"2027-02-01"}};

function normCode(raw) {
  const s = String(raw || "").trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(s) && STATES[s]) return s;
  const byName = Object.keys(STATES).find((c) =>
    STATES[c].name.toLowerCase() === s.toLowerCase()
  );
  return byName || null;
}

function parseStates(raw, salesObj) {
  const codes = [];
  const unknown = [];
  const wantAll = raw && String(raw).toLowerCase() === "all";
  if (raw && !wantAll) {
    for (const part of String(raw).split(",")) {
      const c = normCode(part);
      if (c) codes.push(c);
      else if (part.trim()) unknown.push(part.trim());
    }
  }
  if (salesObj && typeof salesObj === "object") {
    for (const k of Object.keys(salesObj)) {
      const c = normCode(k);
      if (c && !codes.includes(c)) codes.push(c);
    }
  }
  if (wantAll) return { codes: Object.keys(STATES), unknown };
  return { codes: [...new Set(codes)], unknown };
}

function parseSales(raw) {
  if (!raw) return null;
  let obj;
  try {
    obj = typeof raw === "object" ? raw : JSON.parse(String(raw));
  } catch {
    return "bad";
  }
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined) continue;
    if (typeof v === "number") {
      out[k.toUpperCase()] = { sales: v, transactions: null };
    } else if (typeof v === "object") {
      out[k.toUpperCase()] = {
        sales: typeof v.sales === "number" ? v.sales : null,
        transactions: typeof v.transactions === "number" ? v.transactions : null,
      };
    }
  }
  return out;
}

function isoDay(d) {
  return new Date(d).toISOString().slice(0, 10);
}

function dayDiff(fromIso, toIso) {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 86400000);
}

const HOLIDAYS_2027 = new Set([
  "2027-01-01", "2027-01-18", "2027-02-15", "2027-05-31", "2027-07-05",
  "2027-09-06", "2027-10-11", "2027-11-11", "2027-11-25", "2027-12-24",
]);

function rollDate(iso) {
  const d = new Date(iso + "T00:00:00Z");
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6 || HOLIDAYS_2027.has(isoDay(d))) {
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return isoDay(d);
}

function nexusVerdict(entry, salesEntry) {
  const [threshold, mode, txnCount] = entry.nx;
  if (threshold === null) {
    return { met: false, verdict: "no_state_sales_tax", note: entry.nxNote || NO_SALES_TAX_NOTE };
  }
  if (!salesEntry) return { met: null, verdict: "nexus_unknown", note: "sales_by_state= not sent for this state; threshold shown for self-check" };
  const sales = salesEntry.sales;
  const txns = salesEntry.transactions;
  let met;
  if (mode === "and") met = sales > threshold && txns !== null && txns > txnCount;
  else if (mode === "or") met = sales > threshold || (txns !== null && txns > txnCount);
  else met = sales > threshold;
  return {
    met,
    verdict: met ? "nexus_met" : "below_threshold",
    note: mode === "and"
      ? `economic nexus: more than $${threshold.toLocaleString("en-US")} AND more than ${txnCount} transactions`
      : mode === "or"
        ? `economic nexus: more than $${threshold.toLocaleString("en-US")} OR more than ${txnCount} transactions`
        : `economic nexus: more than $${threshold.toLocaleString("en-US")} (no transaction test)`,
  };
}

function pickFrequency(entry, requested) {
  const freqs = entry.freqs;
  if (requested && requested !== "auto") {
    if (freqs.includes(requested)) return requested;
    return null; // explicitly requested but unsupported
  }
  for (const f of ["quarterly", "semiannual", "monthly", "annual"]) {
    if (freqs.includes(f)) return f;
  }
  return null;
}

function nextReturn(entry, freq) {
  if (freq === "monthly") return { due: entry.monthly, period: entry.monthlyPeriod };
  if (freq === "quarterly") return { due: entry.quarterly, period: entry.quarterlyPeriod };
  if (freq === "semiannual") {
    // the first uncovered half-year is Jan-Jun 2027; its due date uses the
    // same day-of-month rule in July 2027 (entry.semiannual holds the Jan due date)
    if (!entry.semiannual) return { due: null, period: null };
    const day = Number(entry.semiannual.slice(8, 10));
    const raw = String(entry.rule).startsWith("last day")
      ? "2027-07-31"
      : `2027-07-${String(day).padStart(2, "0")}`;
    return { due: rollDate(raw), period: "first 2027 half-year (Jan-Jun)" };
  }
  if (freq === "annual") return { due: entry.annual, period: "tax year 2026" };
  return { due: null, period: null };
}

function nyCovered(freq) {
  // NY automated filing covers the full Dec 2026 - Feb 2027 quarterly return,
  // including Jan and Feb 2027 sales, for monthly and quarterly filers alike.
  return freq === "monthly" || freq === "quarterly" || freq === "annual";
}

export const shopifyTaxFilingCheckTool = {
  slug: "shopify-tax-filing-check",
  path: "/api/x402/shopify-tax-filing-check",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Shopify Tax Filing Check",
  tags: ["shopify", "sales-tax", "compliance", "us", "ecommerce", "audit"],
  description:
    "shopify-tax-filing-check: Shopify Tax automated filing ends for sales after 31 Dec 2026 - who files the next US state sales tax return? Per-state rule engine over 50 states: economic nexus thresholds, supported filing frequencies, first uncovered return and its 2027 due date (weekend adjusted). Send states=CA,TX or states=all, optional sales_by_state= JSON. $0.005 USDC on Base. Preview at /api/x402/shopify-tax-filing-check-preview.",
  params: {
    states: "comma-separated USPS state codes (CA,TX,NY) or \"all\" for all 50; defaults to keys of sales_by_state",
    sales_by_state: "JSON object with per-state sales to test nexus, e.g. {\"CA\":120000,\"NY\":{\"sales\":600000,\"transactions\":150}}; optional",
    filing_frequency: "monthly, quarterly, semiannual, annual or auto (default auto: quarterly if supported, else semiannual, monthly, annual)",
    now: "ISO date for day-count math; defaults to server time",
  },
  required: [],
  exampleQuery: { states: "CA,TX,NY", sales_by_state: '{"CA":120000,"NY":{"sales":600000,"transactions":150}}' },
  outputSchema: { type: "object", properties: { shopify_automated_filing: { type: "object" }, states_checked: { type: "number" }, results: { type: "array" }, gaps: { type: "number" }, data_version: { type: "string" }, sources: { type: "array" }, action: { type: "string" }, disclaimer: { type: "string" } }, required: ["results"] },
  outputExample: {
    shopify_automated_filing: {
      status: "retiring",
      last_covered_sales_date: CUTOFF_SALES,
      closed_to_new_enrollment: true,
      last_automated_returns: "returns covering sales through 2026-12-31, filed in January 2027 for enrolled stores",
      ny_exception: "NY also files the full Dec 2026 - Feb 2027 quarterly return (includes Jan-Feb 2027 sales)",
      checkout_still_collects: true,
    },
    states_checked: 2,
    gaps: 2,
    results: [
      {
        state: "CA", name: "California", has_sales_tax: true,
        nexus: { sales_threshold: 500000, transaction_mode: "none", transaction_count: null },
        nexus_met: false, nexus_verdict: "nexus_unknown",
        filing_frequency: "quarterly", frequencies: ["monthly", "quarterly", "annual"],
        next_return: { period: "Q4 2026 (Oct-Dec)", due_date: "2027-02-01", days_to_deadline: 2, covered_by_shopify: false },
        verdict: "filing_gap",
        note: "Shopify files sales through 2026-12-31 only; the return shown is the first one nobody files automatically",
      },
    ],
    data_version: DATA_VERSION,
    sources: ["Shopify Help Center: automated filing with Shopify Tax", "state DOR due-date calendars (jupid.com, cross-checked Oct-Dec 2026)"],
    action: "for every state with verdict filing_gap: assign a filer (yourself, your bookkeeper, or a filing service) before the due date; checkout still collects the tax but nothing is filed or remitted automatically from 2027",
    disclaimer: "informational tool, not legal or tax advice; confirm deadlines with the state DOR",
  },
  validate(q) {
    const statesRaw = q?.states;
    let salesObj = parseSales(q?.sales_by_state);
    if (salesObj === "bad") {
      return { ok: false, error: "sales_by_state_not_json", hint: "send a JSON object like {\"CA\":120000}" };
    }
    const parsed = parseStates(statesRaw, salesObj);
    const codes = parsed.codes;
    if (parsed.unknown.length) {
      return { ok: false, error: "unknown_state_code", hint: `not a state code or name in the dataset: ${parsed.unknown.join(",")}` };
    }
    if (!codes.length) {
      return { ok: false, error: "states_required", hint: "send states=CA,TX or states=all (or keys in sales_by_state=)" };
    }
    const freq = String(q?.filing_frequency || "auto").toLowerCase().trim();
    if (!["auto", "monthly", "quarterly", "semiannual", "annual"].includes(freq)) {
      return { ok: false, error: "invalid_filing_frequency", hint: "monthly | quarterly | semiannual | annual | auto" };
    }
    const now = q?.now ? Date.parse(String(q.now)) : Date.now();
    if (Number.isNaN(now)) return { ok: false, error: "now_not_iso" };
    return { ok: true, value: { codes, salesObj: salesObj || null, freq, now } };
  },
  async run(v) {
    const nowIso = isoDay(v.now);
    const results = [];
    let gaps = 0;
    for (const code of v.codes) {
      const entry = STATES[code];
      const salesEntry = v.salesObj ? v.salesObj[code] : null;
      const nx = nexusVerdict(entry, salesEntry);
      const base = {
        state: code,
        name: entry.name,
        has_sales_tax: entry.nx[0] !== null,
      };
      if (nx.verdict === "no_state_sales_tax") {
        results.push({
          ...base,
          nexus: { sales_threshold: null, transaction_mode: "none", transaction_count: null },
          nexus_met: false,
          nexus_verdict: nx.verdict,
          filing_frequency: null,
          frequencies: [],
          next_return: null,
          verdict: "no_state_sales_tax",
          note: nx.note,
        });
        continue;
      }
      const freq = pickFrequency(entry, v.freq);
      if (!freq) {
        results.push({
          ...base,
          nexus: { sales_threshold: entry.nx[0], transaction_mode: entry.nx[1], transaction_count: entry.nx[2] },
          nexus_met: nx.met,
          nexus_verdict: nx.verdict,
          filing_frequency: v.freq,
          frequencies: entry.freqs,
          next_return: null,
          verdict: "frequency_not_supported",
          note: `state ${code} does not offer ${v.freq} filing; supported: ${entry.freqs.join(", ")}`,
        });
        continue;
      }
      const nr = nextReturn(entry, freq);
      const isNy = code === NY_CODE;
      const coveredThrough = isNy && nyCovered(freq) ? NY_COVERED_THROUGH : CUTOFF_SALES;
      // annual returns cover the tax year ending 2026-12-31: within Shopify's
      // final automated filing for enrolled stores
      const covered = freq === "annual" ? true : nr.due ? nr.due <= coveredThrough : false;
      const verdict = nx.verdict === "below_threshold"
        ? "below_nexus_threshold"
        : covered
          ? "covered_by_shopify_final_return"
          : "filing_gap";
      if (verdict === "filing_gap") gaps += 1;
      const note = isNy
        ? `NY exception: automated filing also covers the full Dec 2026 - Feb 2027 quarterly return (includes Jan-Feb 2027 sales); the first uncovered ${freq} return is the one shown`
        : nr.due && nr.due > coveredThrough
          ? "Shopify files sales through 2026-12-31 only; this return is the first one nobody files automatically"
          : "covered by Shopify's final automated return (if the store was enrolled)";
      results.push({
        ...base,
        nexus: { sales_threshold: entry.nx[0], transaction_mode: entry.nx[1], transaction_count: entry.nx[2] },
        nexus_met: nx.met,
        nexus_verdict: nx.verdict,
        nexus_note: nx.note,
        filing_frequency: freq,
        frequencies: entry.freqs,
        next_return: nr.due
          ? { period: nr.period, due_date: nr.due, days_to_deadline: dayDiff(nowIso, nr.due), covered_by_shopify: covered }
          : null,
        verdict,
        note,
      });
    }
    const gapStates = results.filter((r) => r.verdict === "filing_gap").map((r) => r.state);
    return { ok: true, result: {
      shopify_automated_filing: {
        status: "retiring",
        last_covered_sales_date: CUTOFF_SALES,
        closed_to_new_enrollment: true,
        last_automated_returns: "returns covering sales through 2026-12-31, filed in January 2027 for enrolled stores",
        ny_exception: "NY also files the full Dec 2026 - Feb 2027 quarterly return (includes Jan-Feb 2027 sales)",
        checkout_still_collects: true,
      },
      states_checked: results.length,
      gaps,
      results,
      filing_gap_states: gapStates,
      data_version: DATA_VERSION,
      sources: ["Shopify Help Center: automated filing with Shopify Tax", "state DOR due-date calendars (jupid.com, cross-checked Oct-Dec 2026)", "economic nexus thresholds (state DOR summaries, 2026)"],
      action: gaps
        ? `filing gap in: ${gapStates.join(", ")} - assign a filer (yourself, your bookkeeper, or a filing service) before each due date; checkout still collects the tax but nothing is filed or remitted automatically from 2027`
        : "no uncovered returns in the checked states for this frequency; re-check after each growth step or quarterly",
      disclaimer: "informational tool, not legal or tax advice; confirm deadlines and nexus with the state DOR",
    } };
  },
};

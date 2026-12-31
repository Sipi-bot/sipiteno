// Live U.S. SEC EDGAR Filings & Entity Intelligence (sec-api.io agentic analog).
// Uses official public SEC EDGAR JSON APIs (sec.gov/files/company_tickers.json and
// data.sec.gov/submissions/CIK{cik10}.json) with compliant User-Agent. Fail-closed on errors.

const SEC_HEADERS = {
  "User-Agent": "Sipiteno/1.0 (sales@sipiteno.com)",
  Accept: "application/json",
};

const TICKER_RE = /^[A-Z0-9.-]{1,10}$/;
const CIK_RE = /^\d{1,10}$/;
const FORM_RE = /^[A-Z0-9\/-\s]{1,16}$/i;

let tickerCache = { at: 0, byTicker: null };
const TICKER_TTL_MS = 60 * 60 * 1000;

async function resolveTickerToCik(ticker, fetchImpl) {
  const now = Date.now();
  if (!tickerCache.byTicker || now - tickerCache.at > TICKER_TTL_MS || fetchImpl !== fetch) {
    const r = await fetchImpl("https://www.sec.gov/files/company_tickers.json", {
      headers: SEC_HEADERS,
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error("sec_tickers_http_" + r.status);
    const data = await r.json();
    const map = new Map();
    for (const entry of Object.values(data || {})) {
      if (entry && entry.ticker && entry.cik_str != null) {
        map.set(String(entry.ticker).toUpperCase(), {
          cik: String(entry.cik_str).padStart(10, "0"),
          title: String(entry.title || ""),
        });
      }
    }
    if (fetchImpl === fetch) tickerCache = { at: now, byTicker: map };
    return map.get(ticker) || null;
  }
  return tickerCache.byTicker.get(ticker) || null;
}

export const secEdgarFilingsTool = {
  slug: "sec-edgar-filings",
  path: "/api/x402/sec-edgar-filings",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno Live SEC EDGAR Filings API",
  tags: ["sec", "edgar", "filings", "10-k", "8-k", "finance", "stocks", "compliance", "agents"],
  description:
    "Use when a financial-research, equity-analyst, trading, or vendor-risk agent needs official live U.S. SEC EDGAR filings (10-K, 10-Q, 8-K, Form 4 insider trades, S-1, DEF 14A) and entity metadata for any public company by ticker or CIK, with direct sec.gov archive URLs. Replaces $55/mo SEC API subscriptions. $0.01 USDC on Base. Free preview at /api/x402/sec-edgar-filings-preview.",
  params: {
    ticker: { description: "US stock ticker symbol, e.g. AAPL, NVDA, COIN (provide ticker or cik)" },
    cik: { description: "SEC Central Index Key (1-10 digits, e.g. 0000320193; optional if ticker given)" },
    form: { description: "Optional SEC form filter, e.g. 10-K, 10-Q, 8-K, 4, DEF 14A" },
    limit: { description: "Max filings to return (1-25, default 10)" },
  },
  required: [],
  exampleQuery: { ticker: "AAPL", form: "10-K", limit: "5" },
  outputSchema: {
    type: "object",
    properties: {
      cik: { type: "string" },
      name: { type: "string" },
      tickers: { type: "array" },
      exchanges: { type: "array" },
      sic: { type: "string" },
      sic_description: { type: "string" },
      fiscal_year_end: { type: "string" },
      form_filter: { type: ["string", "null"] },
      filing_count: { type: "number" },
      filings: { type: "array" },
      source: { type: "string" },
      fetched_at: { type: "string" },
    },
    required: ["cik", "name", "filings"],
  },
  outputExample: {
    cik: "0000320193",
    name: "Apple Inc.",
    tickers: ["AAPL"],
    exchanges: ["Nasdaq"],
    sic: "3571",
    sic_description: "Electronic Computers",
    fiscal_year_end: "0926",
    form_filter: "10-K",
    filing_count: 1,
    filings: [
      {
        form: "10-K",
        filing_date: "2026-10-30",
        report_date: "2026-09-26",
        accession_number: "0000320193-26-000106",
        primary_document: "aapl-20260926.htm",
        document_url: "https://www.sec.gov/Archives/edgar/data/320193/000032019326000106/aapl-20260926.htm",
      },
    ],
    source: "U.S. SEC EDGAR data.sec.gov",
    fetched_at: "2026-12-31T20:00:00.000Z",
  },
  validate(q) {
    const rawTicker = String(q?.ticker ?? "").trim().toUpperCase();
    const rawCik = String(q?.cik ?? "").trim().replace(/^CIK/i, "");
    const rawForm = String(q?.form ?? "").trim().toUpperCase();
    const rawLimit = q?.limit != null && q.limit !== "" ? Number(q.limit) : 10;

    if (!rawTicker && !rawCik) {
      return { ok: false, error: "missing_identifier", hint: "Provide ticker (e.g. AAPL) or cik (e.g. 0000320193)" };
    }
    if (rawTicker && !TICKER_RE.test(rawTicker)) {
      return { ok: false, error: "invalid_ticker", hint: "Ticker must be 1-10 alphanumeric characters (e.g. AAPL, BRK-B)" };
    }
    if (rawCik && !CIK_RE.test(rawCik)) {
      return { ok: false, error: "invalid_cik", hint: "CIK must be 1-10 digits (e.g. 320193 or 0000320193)" };
    }
    if (rawForm && !FORM_RE.test(rawForm)) {
      return { ok: false, error: "invalid_form", hint: "Form filter examples: 10-K, 10-Q, 8-K, 4, S-1, DEF 14A" };
    }
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.floor(rawLimit), 1), 25) : 10;
    return {
      ok: true,
      value: {
        ticker: rawTicker || null,
        cik: rawCik ? rawCik.padStart(10, "0") : null,
        form: rawForm || null,
        limit,
      },
    };
  },
  async run(v, { fetch: fetchImpl = fetch }) {
    let cik10 = v.cik;
    if (!cik10 && v.ticker) {
      let resolved;
      try {
        resolved = await resolveTickerToCik(v.ticker, fetchImpl);
      } catch (err) {
        return { ok: false, status: 424, error: "sec_edgar_unavailable", detail: String(err?.message || err) };
      }
      if (!resolved) {
        return { ok: false, status: 404, error: "ticker_not_found", detail: `Ticker ${v.ticker} not found in SEC EDGAR company_tickers.json` };
      }
      cik10 = resolved.cik;
    }

    let subRes;
    try {
      subRes = await fetchImpl(`https://data.sec.gov/submissions/CIK${cik10}.json`, {
        headers: SEC_HEADERS,
        signal: AbortSignal.timeout(8000),
      });
    } catch (err) {
      return { ok: false, status: 424, error: "sec_edgar_unavailable", detail: String(err?.message || err) };
    }

    if (subRes.status === 404) {
      return { ok: false, status: 404, error: "cik_not_found", detail: `CIK ${cik10} not found in SEC EDGAR` };
    }
    if (!subRes.ok) {
      return { ok: false, status: 424, error: "sec_edgar_http_error", detail: "HTTP " + subRes.status };
    }

    const sub = await subRes.json();
    const recent = sub?.filings?.recent || {};
    const forms = Array.isArray(recent.form) ? recent.form : [];
    const filingDates = recent.filingDate || [];
    const reportDates = recent.reportDate || [];
    const accessions = recent.accessionNumber || [];
    const primaryDocs = recent.primaryDocument || [];
    const primaryDescs = recent.primaryDocDescription || [];
    const itemsArr = recent.items || [];

    const cikNum = String(Number(cik10));
    const filings = [];
    for (let i = 0; i < forms.length && filings.length < v.limit; i++) {
      const f = String(forms[i] || "");
      if (v.form && f.toUpperCase() !== v.form) continue;
      const acc = String(accessions[i] || "");
      const accClean = acc.replace(/-/g, "");
      const doc = String(primaryDocs[i] || "");
      filings.push({
        form: f,
        filing_date: filingDates[i] || null,
        report_date: reportDates[i] || null,
        accession_number: acc || null,
        primary_document: doc || null,
        description: primaryDescs[i] || null,
        items: Array.isArray(itemsArr[i]) && itemsArr[i].length ? itemsArr[i] : null,
        document_url: accClean && doc ? `https://www.sec.gov/Archives/edgar/data/${cikNum}/${accClean}/${doc}` : null,
        filing_index_url: accClean ? `https://www.sec.gov/Archives/edgar/data/${cikNum}/${accClean}/${acc}-index.htm` : null,
      });
    }

    return {
      ok: true,
      result: {
        cik: cik10,
        name: sub.name || null,
        entity_type: sub.entityType || null,
        tickers: Array.isArray(sub.tickers) ? sub.tickers : [],
        exchanges: Array.isArray(sub.exchanges) ? sub.exchanges : [],
        sic: sub.sic || null,
        sic_description: sub.sicDescription || null,
        state_of_incorporation: sub.stateOfIncorporation || null,
        fiscal_year_end: sub.fiscalYearEnd || null,
        form_filter: v.form,
        filing_count: filings.length,
        filings,
        source: "U.S. SEC EDGAR data.sec.gov",
        fetched_at: new Date().toISOString(),
      },
    };
  },
};

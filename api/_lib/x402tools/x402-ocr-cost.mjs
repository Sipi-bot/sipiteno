// x402-ocr-cost: what does a document OCR pipeline really cost per month?
// The OCR API bill, the human-correction cost on misread pages, the manual
// typing equivalent for the same volume and a verdict, returning drop_ocr /
// fix_accuracy / keep_ocr.

const round2 = (n) => Math.round(n * 100) / 100;

function ocrCost(v) {
  const ocr_month_usd = round2(v.pages_month * v.price_per_page_usd);
  const corrected_pages_month = Math.round(v.pages_month * v.correction_rate_pct / 100);
  const correction_month_usd = round2(corrected_pages_month * v.correction_minutes_per_page / 60 * v.ops_usd_hour);
  const total_month_usd = round2(ocr_month_usd + correction_month_usd);
  const manual_month_usd = round2(v.pages_month * v.typing_minutes_per_page / 60 * v.ops_usd_hour);
  let verdict;
  if (manual_month_usd < total_month_usd) verdict = "drop_ocr";
  else if (ocr_month_usd > 0 && correction_month_usd > 0.3 * ocr_month_usd) verdict = "fix_accuracy";
  else verdict = "keep_ocr";
  const copy = {
    drop_ocr: {
      money_note:
        "OCR cost: the OCR bill plus corrections costs more than typing the documents by hand at this volume - OCR is a luxury here, keyboards are cheaper",
      action:
        "pause the OCR pipeline for this flow, run manual entry until pages_month grows past the break-even, and re-run this tool when volume doubles",
    },
    fix_accuracy: {
      money_note:
        "OCR cost: human corrections eat over 30% on top of the OCR bill - every accuracy point the model gains deletes real labor cost, not pennies",
      action:
        "switch to a stronger OCR model or add per-document templates and field hints, measure the new correction rate on 100 sample pages, then re-run this tool",
    },
    keep_ocr: {
      money_note:
        "OCR cost: the bill plus corrections is far below manual typing for this volume - the pipeline is a bargain, push document volume before optimizing pennies",
      action:
        "raise pages_month toward your real document inflow, keep the correction rate on a weekly sample, and re-run monthly to confirm the savings gap stays wide",
    },
  };
  const headline = `OCR cost: ${v.pages_month} pages/month at ${v.price_per_page_usd} USD = ${ocr_month_usd} USD plus ${correction_month_usd} USD correcting ${corrected_pages_month} misread pages, ${total_month_usd} USD total; typing the same volume by hand costs ${manual_month_usd} USD`;
  return {
    ocr_month_usd,
    corrected_pages_month,
    correction_month_usd,
    total_month_usd,
    manual_month_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "ocr_month_usd = pages_month * price_per_page_usd; corrected_pages_month = pages_month * correction_rate_pct/100; correction_month_usd = corrected_pages_month * correction_minutes_per_page/60 * ops_usd_hour; total_month_usd = ocr_month_usd + correction_month_usd; manual_month_usd = pages_month * typing_minutes_per_page/60 * ops_usd_hour; verdict = drop_ocr if manual_month_usd < total_month_usd, fix_accuracy if correction_month_usd > 0.3 * ocr_month_usd, else keep_ocr.",
  };
}

export const ocrCostTool = {
  slug: "x402-ocr-cost",
  path: "/api/x402/x402-ocr-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno OCR Cost",
  tags: ["agent-tools", "document-automation", "cost"],
  description:
    "x402-ocr-cost: what does a document OCR pipeline cost per month? The OCR API bill, the human-correction cost on misread pages, the manual typing equivalent for the same volume and a verdict, returning drop_ocr / fix_accuracy / keep_ocr. Params: pages_month=, price_per_page_usd=, correction_rate_pct=, correction_minutes_per_page=, typing_minutes_per_page=, ops_usd_hour= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    pages_month: { description: "document pages your pipeline OCRs per month, required" },
    price_per_page_usd: { description: "USD price per page on your OCR provider, required" },
    correction_rate_pct: { description: "percent of pages a human must correct after OCR, 0-100, required" },
    correction_minutes_per_page: { description: "minutes to correct one misread page, required" },
    typing_minutes_per_page: { description: "minutes to type one page fully by hand, required" },
    ops_usd_hour: { description: "USD hourly cost of the person doing corrections or typing, required" },
  },
  required: [
    "pages_month",
    "price_per_page_usd",
    "correction_rate_pct",
    "correction_minutes_per_page",
    "typing_minutes_per_page",
    "ops_usd_hour",
  ],
  exampleQuery: {
    pages_month: "20000",
    price_per_page_usd: "0.10",
    correction_rate_pct: "12",
    correction_minutes_per_page: "2",
    typing_minutes_per_page: "8",
    ops_usd_hour: "6",
  },
  outputSchema: {
    type: "object",
    properties: {
      ocr_month_usd: { type: "number" },
      corrected_pages_month: { type: "number" },
      correction_month_usd: { type: "number" },
      total_month_usd: { type: "number" },
      manual_month_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "total_month_usd"],
  },
  outputExample: {
    ocr_month_usd: 2000,
    corrected_pages_month: 2400,
    correction_month_usd: 480,
    total_month_usd: 2480,
    manual_month_usd: 16000,
    verdict: "keep_ocr",
    money_note:
      "OCR cost: the bill plus corrections is far below manual typing for this volume - the pipeline is a bargain, push document volume before optimizing pennies",
    headline:
      "OCR cost: 20000 pages/month at 0.1 USD = 2000 USD plus 480 USD correcting 2400 misread pages, 2480 USD total; typing the same volume by hand costs 16000 USD",
    action:
      "raise pages_month toward your real document inflow, keep the correction rate on a weekly sample, and re-run monthly to confirm the savings gap stays wide",
    formula_note:
      "ocr_month_usd = pages_month * price_per_page_usd; corrected_pages_month = pages_month * correction_rate_pct/100; correction_month_usd = corrected_pages_month * correction_minutes_per_page/60 * ops_usd_hour; total_month_usd = ocr_month_usd + correction_month_usd; manual_month_usd = pages_month * typing_minutes_per_page/60 * ops_usd_hour; verdict = drop_ocr if manual_month_usd < total_month_usd, fix_accuracy if correction_month_usd > 0.3 * ocr_month_usd, else keep_ocr.",
  },
  validate(q) {
    const pages_month = Number(q?.pages_month);
    if (!Number.isInteger(pages_month) || pages_month < 0) return { ok: false, error: "PAGES_MONTH_INVALID (integer >= 0)" };
    const price_per_page_usd = Number(q?.price_per_page_usd);
    if (!Number.isFinite(price_per_page_usd) || price_per_page_usd < 0) return { ok: false, error: "PRICE_PER_PAGE_USD_INVALID (number >= 0)" };
    const correction_rate_pct = Number(q?.correction_rate_pct);
    if (!Number.isFinite(correction_rate_pct) || correction_rate_pct < 0 || correction_rate_pct > 100) return { ok: false, error: "CORRECTION_RATE_PCT_INVALID (number 0-100)" };
    const correction_minutes_per_page = Number(q?.correction_minutes_per_page);
    if (!Number.isFinite(correction_minutes_per_page) || correction_minutes_per_page < 0) return { ok: false, error: "CORRECTION_MINUTES_PER_PAGE_INVALID (number >= 0)" };
    const typing_minutes_per_page = Number(q?.typing_minutes_per_page);
    if (!Number.isFinite(typing_minutes_per_page) || typing_minutes_per_page < 0) return { ok: false, error: "TYPING_MINUTES_PER_PAGE_INVALID (number >= 0)" };
    const ops_usd_hour = Number(q?.ops_usd_hour);
    if (!Number.isFinite(ops_usd_hour) || ops_usd_hour < 0) return { ok: false, error: "OPS_USD_HOUR_INVALID (number >= 0)" };
    return {
      ok: true,
      value: {
        pages_month,
        price_per_page_usd,
        correction_rate_pct,
        correction_minutes_per_page,
        typing_minutes_per_page,
        ops_usd_hour,
      },
    };
  },
  run(v) {
    const check = ocrCostTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return ocrCost(check.value);
  },
};

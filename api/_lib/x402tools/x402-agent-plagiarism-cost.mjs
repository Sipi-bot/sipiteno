// x402-agent-plagiarism-cost: Turnitin-per-document analog for agentic economy
// - what does one unique plagiarism check cost? Docs x price with repeat
// submission waste, returning dedupe_corpus / batch_licensing /
// plagiarism_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function plagiarismCost(v) {
  const total_monthly_usd = round2(v.docs_checked_per_month * v.price_per_doc_usd);
  const repeat_docs = Math.round(v.docs_checked_per_month * (v.repeat_pct / 100));
  const repeat_waste_usd = round2(total_monthly_usd * (v.repeat_pct / 100));
  const unique_docs = Math.max(1, v.docs_checked_per_month - repeat_docs);
  const per_unique_doc_usd = round2(total_monthly_usd / unique_docs);
  let verdict;
  if (v.repeat_pct >= 30) verdict = "dedupe_corpus";
  else if (total_monthly_usd > 1000) verdict = "batch_licensing";
  else verdict = "plagiarism_healthy";
  const copy = {
    dedupe_corpus: {
      money_note: "plagiarism: a third or more of paid checks re-scan documents already checked - the corpus bills itself twice",
      action: "hash submissions and skip re-checks for unchanged documents before they hit the paid scan",
    },
    batch_licensing: {
      money_note: "plagiarism: the per-document bill passed a thousand a month - volume pricing beats pay-per-scan",
      action: "move to an institutional license tier and keep pay-per-doc only for overflow months",
    },
    plagiarism_healthy: {
      money_note: "plagiarism: repeat share and cost per unique document are in a sane band",
      action: "no action needed; re-check when submission volume doubles",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month across ${unique_docs} unique documents (${per_unique_doc_usd.toFixed(2)} each, ${repeat_waste_usd.toFixed(2)} spent re-scanning repeats)`;
  return {
    total_monthly_usd,
    repeat_docs,
    repeat_waste_usd,
    unique_docs,
    per_unique_doc_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const plagiarismCostTool = {
  slug: "x402-agent-plagiarism-cost",
  path: "/api/x402/x402-agent-plagiarism-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Plagiarism Cost",
  tags: ["agent-tools", "education", "cost"],
  description:
    "x402-agent-plagiarism-cost: what does one unique plagiarism check cost? Docs x price with repeat-submission waste, returning cost per unique document and dedupe_corpus / batch_licensing / plagiarism_healthy. Params: docs_checked_per_month= (required), price_per_doc_usd=, repeat_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    docs_checked_per_month: { description: "paid plagiarism scans per month, required" },
    price_per_doc_usd: { description: "price per scan, default 2" },
    repeat_pct: { description: "percent of scans on already-checked docs 0-100, default 40" },
  },
  required: ["docs_checked_per_month"],
  exampleQuery: { docs_checked_per_month: "200", price_per_doc_usd: "2", repeat_pct: "40" },
  outputSchema: { type: "object", properties: { total_monthly_usd: { type: "number" }, repeat_docs: { type: "number" }, repeat_waste_usd: { type: "number" }, unique_docs: { type: "number" }, per_unique_doc_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "per_unique_doc_usd"] },
  outputExample: {
    total_monthly_usd: 400,
    repeat_docs: 80,
    repeat_waste_usd: 160,
    unique_docs: 120,
    per_unique_doc_usd: 3.33,
    verdict: "dedupe_corpus",
    money_note: "plagiarism: a third or more of paid checks re-scan documents already checked - the corpus bills itself twice",
    headline: "dedupe_corpus: 400.00 USD/month across 120 unique documents (3.33 each, 160.00 spent re-scanning repeats)",
    action: "hash submissions and skip re-checks for unchanged documents before they hit the paid scan",
  },
  validate(q) {
    const docs_checked_per_month = Number(q?.docs_checked_per_month);
    if (!Number.isInteger(docs_checked_per_month) || docs_checked_per_month < 1) return { ok: false, error: "DOCS_CHECKED_PER_MONTH_INVALID (integer >= 1)" };
    const price_per_doc_usd = q.price_per_doc_usd !== undefined && q.price_per_doc_usd !== "" ? Number(q.price_per_doc_usd) : 2;
    if (!Number.isFinite(price_per_doc_usd) || price_per_doc_usd <= 0) return { ok: false, error: "PRICE_PER_DOC_USD_INVALID (positive number)" };
    const repeat_pct = q.repeat_pct !== undefined && q.repeat_pct !== "" ? Number(q.repeat_pct) : 40;
    if (!Number.isFinite(repeat_pct) || repeat_pct < 0 || repeat_pct > 100) return { ok: false, error: "REPEAT_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { docs_checked_per_month, price_per_doc_usd, repeat_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return plagiarismCost(w.value);
  },
};

export default plagiarismCostTool;

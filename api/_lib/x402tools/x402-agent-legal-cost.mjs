// x402-agent-legal-cost: LegalZoom/Clerky per-document analog for agentic
// economy - what does one actually-executed legal document cost? Docs x price
// plus unused retainer hours, returning kill_retainer / template_pack /
// legal_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function legalCost(v) {
  const doc_cost_usd = round2(v.docs_per_month * v.price_per_doc_usd);
  const retainer_cost_usd = round2(v.retainer_monthly_usd);
  const unused_retainer_pct = Math.min(100, Math.round(v.retainer_monthly_usd > 0 ? ((v.retainer_monthly_usd - v.retainer_hours_used * v.retainer_hourly_usd) / v.retainer_monthly_usd) * 100 : 0));
  const unused_retainer_usd = round2(Math.max(0, v.retainer_monthly_usd - v.retainer_hours_used * v.retainer_hourly_usd));
  const total_monthly_usd = round2(doc_cost_usd + retainer_cost_usd);
  const per_doc_allin_usd = round2(total_monthly_usd / v.docs_per_month);
  let verdict;
  if (unused_retainer_pct >= 50 && v.retainer_monthly_usd > 0) verdict = "kill_retainer";
  else if (total_monthly_usd / v.docs_per_month > 400 && v.retainer_monthly_usd === 0) verdict = "template_pack";
  else verdict = "legal_healthy";
  const copy = {
    kill_retainer: {
      money_note: "legal: half or more of the retainer goes unbilled every month - you rent a lawyer who does nothing",
      action: "drop to on-demand documents and keep a counsel phone-line for questions only",
    },
    template_pack: {
      money_note: "legal: per-document costs run past four hundred each without a retainer floor",
      action: "buy a vetted template pack for routine docs and reserve the lawyer for signatures",
    },
    legal_healthy: {
      money_note: "legal: retainer utilization and per-document cost are in a sane band",
      action: "no action needed; re-check when the company changes structure",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month across ${v.docs_per_month} docs (${per_doc_allin_usd.toFixed(2)} all-in each, ${unused_retainer_usd.toFixed(2)} retainer unused)`;
  return {
    doc_cost_usd,
    retainer_cost_usd,
    unused_retainer_pct,
    unused_retainer_usd,
    per_doc_allin_usd,
    total_monthly_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const legalCostTool = {
  slug: "x402-agent-legal-cost",
  path: "/api/x402/x402-agent-legal-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Legal Cost",
  tags: ["agent-tools", "legal", "cost"],
  description:
    "x402-agent-legal-cost: what does one executed legal document cost? Docs x price plus retainer utilization, returning all-in cost per doc and kill_retainer / template_pack / legal_healthy. Params: docs_per_month= (required), price_per_doc_usd=, retainer_monthly_usd=, retainer_hours_used=, retainer_hourly_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    docs_per_month: { description: "paid legal documents per month, required" },
    price_per_doc_usd: { description: "price per document, default 150" },
    retainer_monthly_usd: { description: "monthly retainer fee, default 1000" },
    retainer_hours_used: { description: "retainer hours actually used, default 2" },
    retainer_hourly_usd: { description: "effective hourly rate inside retainer, default 200" },
  },
  required: ["docs_per_month"],
  exampleQuery: {
    docs_per_month: "3",
    price_per_doc_usd: "150",
    retainer_monthly_usd: "1000",
    retainer_hours_used: "2",
    retainer_hourly_usd: "200",
  },
  outputSchema: { type: "object", properties: { doc_cost_usd: { type: "number" }, retainer_cost_usd: { type: "number" }, unused_retainer_pct: { type: "number" }, unused_retainer_usd: { type: "number" }, per_doc_allin_usd: { type: "number" }, total_monthly_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "per_doc_allin_usd"] },
  outputExample: {
    doc_cost_usd: 450,
    retainer_cost_usd: 1000,
    unused_retainer_pct: 60,
    unused_retainer_usd: 600,
    per_doc_allin_usd: 483.33,
    total_monthly_usd: 1450,
    verdict: "kill_retainer",
    money_note: "legal: half or more of the retainer goes unbilled every month - you rent a lawyer who does nothing",
    headline: "kill_retainer: 1450.00 USD/month across 3 docs (483.33 all-in each, 600.00 retainer unused)",
    action: "drop to on-demand documents and keep a counsel phone-line for questions only",
  },
  validate(q) {
    const docs_per_month = Number(q?.docs_per_month);
    if (!Number.isInteger(docs_per_month) || docs_per_month < 1) return { ok: false, error: "DOCS_PER_MONTH_INVALID (integer >= 1)" };
    const price_per_doc_usd = q.price_per_doc_usd !== undefined && q.price_per_doc_usd !== "" ? Number(q.price_per_doc_usd) : 150;
    if (!Number.isFinite(price_per_doc_usd) || price_per_doc_usd <= 0) return { ok: false, error: "PRICE_PER_DOC_USD_INVALID (positive number)" };
    const retainer_monthly_usd = q.retainer_monthly_usd !== undefined && q.retainer_monthly_usd !== "" ? Number(q.retainer_monthly_usd) : 1000;
    if (!Number.isFinite(retainer_monthly_usd) || retainer_monthly_usd < 0) return { ok: false, error: "RETAINER_MONTHLY_USD_INVALID (number >= 0)" };
    const retainer_hours_used = q.retainer_hours_used !== undefined && q.retainer_hours_used !== "" ? Number(q.retainer_hours_used) : 2;
    if (!Number.isFinite(retainer_hours_used) || retainer_hours_used < 0) return { ok: false, error: "RETAINER_HOURS_USED_INVALID (number >= 0)" };
    const retainer_hourly_usd = q.retainer_hourly_usd !== undefined && q.retainer_hourly_usd !== "" ? Number(q.retainer_hourly_usd) : 200;
    if (!Number.isFinite(retainer_hourly_usd) || retainer_hourly_usd <= 0) return { ok: false, error: "RETAINER_HOURLY_USD_INVALID (positive number)" };
    return { ok: true, value: { docs_per_month, price_per_doc_usd, retainer_monthly_usd, retainer_hours_used, retainer_hourly_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return legalCost(w.value);
  },
};

export default legalCostTool;

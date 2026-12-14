// x402-structured-output-tax: the schema tax of guaranteed-JSON outputs. A
// response_format json_schema is appended to the prompt and re-billed at the
// input rate on every call, while free-form JSON skips the tax but needs a
// local validator and retries on parse failures, each retry a full output
// bill. This tool prices the monthly bill both ways, shows the schema's
// share, the breakeven parse-fail rate, and verdicts: schema worth it /
// trim the schema / drop the schema / fragile win / noise. Offline
// arithmetic. Send calls_per_day=, schema_tokens=, output_tokens=,
// input_usd_per_mtok=, output_usd_per_mtok=, freeform_fail_rate=,
// days_per_month=. $0.002 USDC on Base. Preview at
// /api/x402/x402-structured-output-tax-preview.

const r4 = (x) => Math.round(x * 10000) / 10000;

export const structuredOutputTaxTool = {
  slug: "x402-structured-output-tax",
  path: "/api/x402/x402-structured-output-tax",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Structured Output Tax",
  tags: ["apis", "economics", "ai-agents"],
  description:
    "x402-structured-output-tax Structured-output schema tax: what a response_format json_schema really costs. The schema rides in the prompt, re-billed at input rate every call; free-form skips the tax but retries on parse failures. Prices both monthly bills, breakeven fail rate, verdicts: schema worth it / trim / drop / fragile win / noise. Send calls_per_day=, schema_tokens=, output_tokens=, input_usd_per_mtok=, output_usd_per_mtok=, freeform_fail_rate=, days_per_month=. $0.002 on Base.",
  params: {
    calls_per_day: { description: "structured-output calls per day, whole number" },
    schema_tokens: { description: "token count of the JSON schema sent per call" },
    output_tokens: { description: "expected output tokens per call" },
    input_usd_per_mtok: { description: "model input price per 1M tokens, USD" },
    output_usd_per_mtok: { description: "model output price per 1M tokens, USD" },
    freeform_fail_rate: { description: "expected free-form parse-failure rate, 0-0.9" },
    days_per_month: { description: "sending days per month, whole number" },
  },
  required: ["calls_per_day", "schema_tokens", "output_tokens", "input_usd_per_mtok", "output_usd_per_mtok", "freeform_fail_rate", "days_per_month"],
  exampleQuery: { calls_per_day: "2000", schema_tokens: "1200", output_tokens: "400", input_usd_per_mtok: "2.5", output_usd_per_mtok: "10", freeform_fail_rate: "0.05", days_per_month: "30" },
  outputSchema: { type: "object", properties: { structured_month_usd: { type: "number" }, "calls_month": { "type": "number" }, "schema_tokens_month": { "type": "number" }, "schema_tax_usd": { "type": "number" }, "freeform_base_month_usd": { "type": "number" }, "freeform_expected_calls": { "type": "number" }, "freeform_month_usd": { "type": "number" }, "freeform_savings_usd": { "type": "number" }, "retries_saved_usd": { "type": "number" }, "breakeven_fail_rate": { "type": "number" }, "per_call_usd_structured": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "calls_month": 60000,
      "schema_tokens_month": 72000000,
      "schema_tax_usd": 180,
      "structured_month_usd": 420,
      "freeform_base_month_usd": 240,
      "freeform_expected_calls": 63158,
      "freeform_month_usd": 252.6316,
      "freeform_savings_usd": 167.3684,
      "retries_saved_usd": 0,
      "breakeven_fail_rate": 0.4286,
      "per_call_usd_structured": 0.007,
      "money_note": "2000 calls x 30 days = 60000 calls/mo; schema 1200 tok x 60000 = 72.00M tokens = $180/mo tax; structured $420/mo vs free-form $252.6316/mo (expected 63158 calls at 5% parse-fail retry loop)",
      "headline": "trim the schema: 1200 tokens re-billed per call cost $180/mo of the $420 bill; free-form with validation would run $252.6316/mo",
      "action": "minify the schema and cut optional properties first: every 100 tokens trimmed saves $15/mo; then drop the schema for calls whose consumer can tolerate a local validator"
    },
  validate(q) {
    const out = {};
    for (const k of ["calls_per_day", "schema_tokens", "output_tokens", "input_usd_per_mtok", "output_usd_per_mtok", "freeform_fail_rate", "days_per_month"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.calls_per_day) || out.calls_per_day < 1) return { ok: false, error: "calls_per_day_invalid" };
    if (!Number.isInteger(out.schema_tokens) || out.schema_tokens < 0 || out.schema_tokens > 100000) return { ok: false, error: "schema_tokens_invalid" };
    if (!Number.isInteger(out.output_tokens) || out.output_tokens < 1) return { ok: false, error: "output_tokens_invalid" };
    if (out.input_usd_per_mtok <= 0) return { ok: false, error: "input_usd_per_mtok_invalid" };
    if (out.output_usd_per_mtok <= 0) return { ok: false, error: "output_usd_per_mtok_invalid" };
    if (out.freeform_fail_rate >= 0.9) return { ok: false, error: "freeform_fail_rate_invalid" };
    if (!Number.isInteger(out.days_per_month) || out.days_per_month < 1 || out.days_per_month > 31) return { ok: false, error: "days_per_month_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const callsMonth = v.calls_per_day * v.days_per_month;
    const schemaTokensMonth = callsMonth * v.schema_tokens;
    const schemaTaxUsd = r4((schemaTokensMonth / 1e6) * v.input_usd_per_mtok);
    const freeformBaseUsd = r4(((callsMonth * v.output_tokens) / 1e6) * v.output_usd_per_mtok);
    const structuredUsd = r4(((callsMonth * (v.output_tokens * v.output_usd_per_mtok + v.schema_tokens * v.input_usd_per_mtok)) / 1e6));
    const freeformCalls = callsMonth / (1 - v.freeform_fail_rate);
    const freeformUsd = r4(((freeformCalls * v.output_tokens) / 1e6) * v.output_usd_per_mtok);
    const freeformSavings = r4(Math.max(0, structuredUsd - freeformUsd));
    const retriesSaved = r4(Math.max(0, freeformUsd - structuredUsd));
    const breakeven = structuredUsd > freeformBaseUsd ? r4(1 - freeformBaseUsd / structuredUsd) : 1;
    let headline, action;
    if (structuredUsd <= freeformUsd) {
      headline = `schema worth it: the tax bills $${schemaTaxUsd}/mo but retrying free-form parses would bill $${freeformUsd}/mo, $${retriesSaved} more than the $${structuredUsd} guaranteed path`;
      action = `keep the schema: at a ${(v.freeform_fail_rate * 100).toFixed(0)}% parse-fail rate the retry loop costs more than the tax; push the fail rate below ${(breakeven * 100).toFixed(1)}% before free-form wins`;
    } else if (freeformSavings < 10) {
      headline = `noise: dropping the schema saves $${freeformSavings}/mo ($${structuredUsd} vs $${freeformUsd})`;
      action = `under $10/mo this decision is not worth touching; keep the schema for the guaranteed shape and revisit if call volume or the schema grows`;
    } else if (v.freeform_fail_rate >= 0.25) {
      const headroom = breakeven > 0 ? Math.min(100, r4((v.freeform_fail_rate / breakeven) * 100)) : 100;
      headline = `fragile win: free-form saves $${freeformSavings}/mo on paper, but the ${(v.freeform_fail_rate * 100).toFixed(0)}% parse-fail rate already eats ${headroom}% of the ${(breakeven * 100).toFixed(1)}% breakeven headroom`;
      action = `the win evaporates if output quality slips one notch (breakeven fail rate ${(breakeven * 100).toFixed(1)}%); only drop the schema with a hardened local validator, alerting and a rollback switch`;
    } else if (v.schema_tokens > 800) {
      headline = `trim the schema: ${v.schema_tokens} tokens re-billed per call cost $${schemaTaxUsd}/mo of the $${structuredUsd} bill; free-form with validation would run $${freeformUsd}/mo`;
      action = `minify the schema and cut optional properties first: every 100 tokens trimmed saves $${r4((callsMonth * 100 / 1e6) * v.input_usd_per_mtok)}/mo; then drop the schema for calls whose consumer can tolerate a local validator`;
    } else {
      headline = `drop the schema: the tax is $${schemaTaxUsd}/mo of a $${structuredUsd} bill while free-form plus a local validator runs $${freeformUsd}/mo, saving $${freeformSavings}`;
      action = `the schema is small but the volume is not: parse JSON in your own code, retry on failure, and save $${r4(freeformSavings * 12)}/yr; keep strict mode only where a downstream parser cannot cope`;
    }
    return { ok: true, result: {
      calls_month: callsMonth,
      schema_tokens_month: schemaTokensMonth,
      schema_tax_usd: schemaTaxUsd,
      structured_month_usd: structuredUsd,
      freeform_base_month_usd: freeformBaseUsd,
      freeform_expected_calls: Math.round(freeformCalls),
      freeform_month_usd: freeformUsd,
      freeform_savings_usd: freeformSavings,
      retries_saved_usd: retriesSaved,
      breakeven_fail_rate: breakeven,
      per_call_usd_structured: r4(structuredUsd / callsMonth),
      money_note: `${v.calls_per_day} calls x ${v.days_per_month} days = ${callsMonth} calls/mo; schema ${v.schema_tokens} tok x ${callsMonth} = ${(schemaTokensMonth / 1e6).toFixed(2)}M tokens = $${schemaTaxUsd}/mo tax; structured $${structuredUsd}/mo vs free-form $${freeformUsd}/mo (expected ${Math.round(freeformCalls)} calls at ${(v.freeform_fail_rate * 100).toFixed(0)}% parse-fail retry loop)`,
      headline,
      action,
    } };
  },
};

// x402-agent-credential-exposure: are you storing what the new rails make
// obsolete? Dec 2026 signal: the industry is moving to TOKENIZED, single-use
// agent payment credentials - Self Labs' Agent Vault keeps payment data out
// of the agent entirely (mock tokens swapped in at purchase time), and
// Lithic Strata issues single-use tokenized credentials via Visa
// Intelligent Commerce. A seller who still asks agents to pass or store
// real card data is now the weakest link in the chain - and a liability to
// every buyer. This is the PCI self-assessment moment for agent commerce:
// answer five yes/no questions about how you handle buyer payment data and
// get an exposure score, a tokenization-readiness verdict, and the exact
// migration steps. Deterministic. SaaS analog: PCI SAQ tools.
// $0.002 USDC on Base.

export const agentCredentialExposureTool = {
  slug: "x402-agent-credential-exposure",
  path: "/api/x402/x402-agent-credential-exposure",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Credential Exposure",
  tags: ["x402", "security", "apis"],
  description:
    "x402-agent-credential-exposure: The industry moved to tokenized single-use agent credentials (Self Labs Agent Vault, Lithic Strata x Visa). Are you still the weak link? Answer 5 yes/no questions - store_credentials=, accept_single_use_tokens=, log_payment_fields=, email_payment_data=, third_party_shared= - and get an exposure score, a tokenization-readiness verdict, and the exact migration steps. Deterministic. $0.002 USDC on Base.",
  params: {
    store_credentials: { description: "Do you store buyer payment credentials? y/n" },
    accept_single_use_tokens: { description: "Do you accept tokenized single-use credentials? y/n" },
    log_payment_fields: { description: "Do your logs contain payment fields? y/n" },
    email_payment_data: { description: "Do payment details appear in emails or tickets? y/n" },
    third_party_shared: { description: "Do you share payment data with third parties beyond the processor? y/n" },
  },
  required: ["store_credentials", "accept_single_use_tokens", "log_payment_fields", "email_payment_data", "third_party_shared"],
  exampleQuery: {
    store_credentials: "y",
    accept_single_use_tokens: "n",
    log_payment_fields: "y",
    email_payment_data: "n",
    third_party_shared: "n",
  },
  outputSchema: {
    type: "object",
    properties: {
      exposure_score: { type: "number" },
      verdict: { type: "string" },
      red_flags: { type: "array", items: { type: "string" } },
      green_flags: { type: "array", items: { type: "string" } },
      migration_steps: { type: "array", items: { type: "string" } },
      industry_shift: { type: "object" },
      checked_at: { type: "string" },
    },
    required: ["exposure_score", "verdict", "red_flags", "green_flags", "migration_steps", "industry_shift", "checked_at"],
  },
  outputExample: {
    exposure_score: 80,
    verdict: "high_exposure",
    red_flags: ["store_credentials=y: you hold data the new rails make obsolete - Self Labs Agent Vault and Lithic Strata keep payment data out of agents entirely", "log_payment_fields=y: payment fields in logs are the first thing an attacker reads"],
    green_flags: ["accept_single_use_tokens=n flagged for migration", "email_payment_data=n: no payment data in emails or tickets", "third_party_shared=n: no exposure beyond your processor"],
    migration_steps: ["Drop stored credentials: accept processor tokens instead.", "Stop logging payment fields; log token references only."],
    industry_shift: { trend: "tokenized single-use agent credentials", evidence: ["Self Labs Agent Vault (Oct 2026)", "Lithic Strata x Visa Intelligent Commerce (Dec 2026)"] },
    checked_at: "2026-12-17T00:00:00.000Z",
  },
  gradeOf(score) {
    if (score >= 90) return "A";
    if (score >= 75) return "B";
    if (score >= 60) return "C";
    if (score >= 40) return "D";
    if (score >= 20) return "E";
    return "F";
  },
  validate(q) {
    const keys = ["store_credentials", "accept_single_use_tokens", "log_payment_fields", "email_payment_data", "third_party_shared"];
    const v = {};
    for (const k of keys) {
      const raw = String(q?.[k] ?? "").trim().toLowerCase();
      if (!["y", "n", "yes", "no", "true", "false", "1", "0"].includes(raw)) {
        return { ok: false, error: "invalid_" + k, hint: `send ${k}= as y or n` };
      }
      v[k] = ["y", "yes", "true", "1"].includes(raw);
    }
    return { ok: true, value: v };
  },
  async run(v) {
    const red = [], green = [];
    if (v.store_credentials) red.push("store_credentials=y: you hold data the new rails make obsolete - Self Labs Agent Vault and Lithic Strata keep payment data out of agents entirely");
    else green.push("store_credentials=n: no payment data at rest");
    if (v.log_payment_fields) red.push("log_payment_fields=y: payment fields in logs are the first thing an attacker reads");
    else green.push("log_payment_fields=n: logs carry no payment fields");
    if (v.email_payment_data) red.push("email_payment_data=y: payment details in emails or tickets leak via forwarding and archives");
    else green.push("email_payment_data=n: no payment data in emails or tickets");
    if (v.third_party_shared) red.push("third_party_shared=y: payment data beyond your processor multiplies your breach surface");
    else green.push("third_party_shared=n: no exposure beyond your processor");
    if (!v.accept_single_use_tokens) {
      red.push("accept_single_use_tokens=n flagged for migration: single-use token acceptance is where the rails are heading");
    } else {
      green.push("accept_single_use_tokens=y: ready for tokenized agent payments");
    }
    // exposure: storing 40, logging 20, email 15, third-party 15, no-token-accept 10
    let score = 0;
    if (v.store_credentials) score += 40;
    if (v.log_payment_fields) score += 20;
    if (v.email_payment_data) score += 15;
    if (v.third_party_shared) score += 15;
    if (!v.accept_single_use_tokens) score += 10;
    const verdict = score === 0 ? "tokenized_ready" : score <= 10 ? "low_exposure" : score <= 40 ? "medium_exposure" : "high_exposure";
    const migration = [];
    if (v.store_credentials) migration.push("Drop stored credentials: accept processor tokens instead.");
    if (v.log_payment_fields) migration.push("Stop logging payment fields; log token references only.");
    if (v.email_payment_data) migration.push("Strip payment details from emails and tickets.");
    if (v.third_party_shared) migration.push("Cut third-party data sharing to the processor only.");
    if (!v.accept_single_use_tokens) migration.push("Add single-use token acceptance - Agent Vault / Lithic Strata style rails issue them now.");
    if (verdict === "tokenized_ready") migration.push("You are already where the rails are going: say so in your listing.");
    return {
      ok: true,
      result: {
        exposure_score: score,
        verdict,
        red_flags: red,
        green_flags: green,
        migration_steps: migration,
        industry_shift: { trend: "tokenized single-use agent credentials", evidence: ["Self Labs Agent Vault (Oct 2026)", "Lithic Strata x Visa Intelligent Commerce (Dec 2026)"] },
        checked_at: new Date().toISOString(),
      },
    };
  },
};

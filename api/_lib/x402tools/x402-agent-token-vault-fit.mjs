// x402-agent-token-vault-fit: should agent payment credentials live in a
// token vault (Stripe Vault, Lithic Strata style) instead of raw card data?
// The raw-card compliance and labor bill versus the vaulted setup and a
// verdict, returning adopt_vault / trial_vault / keep_raw.

const round2 = (n) => Math.round(n * 100) / 100;

function agentTokenVaultFit(v) {
  const raw_labor_month_usd = round2(v.card_ops_minutes_month / 60 * v.ops_usd_hour);
  const raw_total_month_usd = round2(raw_labor_month_usd + v.pci_audit_usd_month);
  const vault_labor_month_usd = round2(raw_labor_month_usd * (1 - v.labor_savings_pct / 100));
  const vault_pci_month_usd = round2(v.pci_audit_usd_month * (1 - v.pci_savings_pct / 100));
  const vault_total_month_usd = round2(v.vault_fee_usd_month + vault_labor_month_usd + vault_pci_month_usd);
  const savings_month_usd = round2(raw_total_month_usd - vault_total_month_usd);
  let verdict;
  if (vault_total_month_usd < raw_total_month_usd) verdict = "adopt_vault";
  else if (vault_total_month_usd > 2 * raw_total_month_usd) verdict = "keep_raw";
  else verdict = "trial_vault";
  const copy = {
    adopt_vault: {
      money_note:
        "agent token vault fit: vaulting agent payment credentials costs less than handling raw cards - compliance scope and card labor shrink faster than the vault bill grows",
      action:
        "move agent payment credentials into the vault, keep raw-card handling only for the flows the vault cannot cover, and re-run this tool after the first PCI cycle with real savings",
    },
    trial_vault: {
      money_note:
        "agent token vault fit: the vault bill lands between the raw-card bill and twice it - too close to call on paper, so buy the answer with a one-quarter pilot",
      action:
        "pilot the vault on one agent workflow for a quarter, track the real labor and audit reduction against the fee, then re-run this tool with measured numbers",
    },
    keep_raw: {
      money_note:
        "agent token vault fit: the vault costs at least twice the raw-card handling it would replace - at this scale the compliance burden is cheaper than the token plumbing",
      action:
        "stay on raw cards for now, tighten the card-data handling runbook instead, and re-run this tool when the agent count or the audit bill doubles",
    },
  };
  const headline = `agent token vault fit: raw-card handling runs ${raw_total_month_usd} USD/month (${raw_labor_month_usd} labor + ${v.pci_audit_usd_month} compliance) versus ${vault_total_month_usd} USD/month vaulted (fee ${v.vault_fee_usd_month}, labor ${vault_labor_month_usd}, compliance ${vault_pci_month_usd}), saving ${savings_month_usd} USD/month`;
  return {
    raw_total_month_usd,
    vault_total_month_usd,
    savings_month_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "raw_labor_month_usd = card_ops_minutes_month/60 * ops_usd_hour; raw_total_month_usd = raw_labor_month_usd + pci_audit_usd_month; vault_labor_month_usd = raw_labor_month_usd * (1 - labor_savings_pct/100); vault_pci_month_usd = pci_audit_usd_month * (1 - pci_savings_pct/100); vault_total_month_usd = vault_fee_usd_month + vault_labor_month_usd + vault_pci_month_usd; savings_month_usd = raw_total_month_usd - vault_total_month_usd; verdict = adopt_vault if vault_total_month_usd < raw_total_month_usd, keep_raw if vault_total_month_usd > 2*raw_total_month_usd, else trial_vault.",
  };
}

export const agentTokenVaultFitTool = {
  slug: "x402-agent-token-vault-fit",
  path: "/api/x402/x402-agent-token-vault-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Token Vault Fit",
  tags: ["agent-tools", "payments", "cost"],
  description:
    "x402-agent-token-vault-fit: should agent payment credentials live in a token vault (Stripe Vault, Lithic Strata style) instead of raw card data? The raw-card compliance and labor bill versus the vaulted setup and a verdict, returning adopt_vault / trial_vault / keep_raw. Params: card_ops_minutes_month=, ops_usd_hour=, pci_audit_usd_month=, vault_fee_usd_month=, labor_savings_pct=, pci_savings_pct= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    card_ops_minutes_month: { description: "minutes per month your team spends handling raw card credentials for agents, required" },
    ops_usd_hour: { description: "USD hourly cost of that team, required" },
    pci_audit_usd_month: { description: "USD monthly cost of PCI scope from handling raw cards, required" },
    vault_fee_usd_month: { description: "USD monthly fee of the token vault, required" },
    labor_savings_pct: { description: "percent of card-handling labor the vault removes, 0-100, required" },
    pci_savings_pct: { description: "percent of PCI scope cost the vault removes, 0-100, required" },
  },
  required: [
    "card_ops_minutes_month",
    "ops_usd_hour",
    "pci_audit_usd_month",
    "vault_fee_usd_month",
    "labor_savings_pct",
    "pci_savings_pct",
  ],
  exampleQuery: {
    card_ops_minutes_month: "600",
    ops_usd_hour: "35",
    pci_audit_usd_month: "1500",
    vault_fee_usd_month: "300",
    labor_savings_pct: "70",
    pci_savings_pct: "60",
  },
  outputSchema: {
    type: "object",
    properties: {
      raw_total_month_usd: { type: "number" },
      vault_total_month_usd: { type: "number" },
      savings_month_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "savings_month_usd"],
  },
  outputExample: {
    raw_total_month_usd: 1850,
    vault_total_month_usd: 1005,
    savings_month_usd: 845,
    verdict: "adopt_vault",
    money_note:
      "agent token vault fit: vaulting agent payment credentials costs less than handling raw cards - compliance scope and card labor shrink faster than the vault bill grows",
    headline:
      "agent token vault fit: raw-card handling runs 1850 USD/month (350 labor + 1500 compliance) versus 1005 USD/month vaulted (fee 300, labor 105, compliance 600), saving 845 USD/month",
    action:
      "move agent payment credentials into the vault, keep raw-card handling only for the flows the vault cannot cover, and re-run this tool after the first PCI cycle with real savings",
    formula_note:
      "raw_labor_month_usd = card_ops_minutes_month/60 * ops_usd_hour; raw_total_month_usd = raw_labor_month_usd + pci_audit_usd_month; vault_labor_month_usd = raw_labor_month_usd * (1 - labor_savings_pct/100); vault_pci_month_usd = pci_audit_usd_month * (1 - pci_savings_pct/100); vault_total_month_usd = vault_fee_usd_month + vault_labor_month_usd + vault_pci_month_usd; savings_month_usd = raw_total_month_usd - vault_total_month_usd; verdict = adopt_vault if vault_total_month_usd < raw_total_month_usd, keep_raw if vault_total_month_usd > 2*raw_total_month_usd, else trial_vault.",
  },
  validate(q) {
    const card_ops_minutes_month = Number(q?.card_ops_minutes_month);
    if (!Number.isFinite(card_ops_minutes_month) || card_ops_minutes_month < 0) return { ok: false, error: "CARD_OPS_MINUTES_MONTH_INVALID (number >= 0)" };
    const ops_usd_hour = Number(q?.ops_usd_hour);
    if (!Number.isFinite(ops_usd_hour) || ops_usd_hour < 0) return { ok: false, error: "OPS_USD_HOUR_INVALID (number >= 0)" };
    const pci_audit_usd_month = Number(q?.pci_audit_usd_month);
    if (!Number.isFinite(pci_audit_usd_month) || pci_audit_usd_month < 0) return { ok: false, error: "PCI_AUDIT_USD_MONTH_INVALID (number >= 0)" };
    const vault_fee_usd_month = Number(q?.vault_fee_usd_month);
    if (!Number.isFinite(vault_fee_usd_month) || vault_fee_usd_month < 0) return { ok: false, error: "VAULT_FEE_USD_MONTH_INVALID (number >= 0)" };
    const labor_savings_pct = Number(q?.labor_savings_pct);
    if (!Number.isFinite(labor_savings_pct) || labor_savings_pct < 0 || labor_savings_pct > 100) return { ok: false, error: "LABOR_SAVINGS_PCT_INVALID (number 0-100)" };
    const pci_savings_pct = Number(q?.pci_savings_pct);
    if (!Number.isFinite(pci_savings_pct) || pci_savings_pct < 0 || pci_savings_pct > 100) return { ok: false, error: "PCI_SAVINGS_PCT_INVALID (number 0-100)" };
    return {
      ok: true,
      value: {
        card_ops_minutes_month,
        ops_usd_hour,
        pci_audit_usd_month,
        vault_fee_usd_month,
        labor_savings_pct,
        pci_savings_pct,
      },
    };
  },
  run(v) {
    const check = agentTokenVaultFitTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return agentTokenVaultFit(check.value);
  },
};

// x402-wallet-fund-fit: December 2026 made agent wallets mainstream on both
// sides - Visa dropped the invite requirement for its US AI agent wallet
// (15 Dec, card-linked identity, spending limits, OUSD settlement on Tempo)
// and Cloudflare shipped stablecoin wallets with API-controlled agent
// wallets. An agent operator now picks a funding vehicle: a card-linked
// custodial wallet that tolls every purchase but carries bank recourse and
// spending caps, or a self-custody x402 wallet that pays face value plus
// dust gas but carries key-loss risk. This tool prices both vehicles for a
// monthly agent spend and returns a verdict. News -> product lane from the
// December 2026 agentic-economy sweep. Deterministic math, no account,
// $0.002 on Base.

const round2 = (n) => Math.round(n * 100) / 100;

function walletFundFit(v) {
  const card_wallet_cost_usd_month = round2(v.monthly_agent_spend_usd * (v.card_wallet_fee_pct / 100));
  const expected_key_loss_usd_month = round2(v.monthly_agent_spend_usd * (v.annual_key_loss_risk_pct / 100) / 12);
  const gas_usd_month = round2(v.calls_per_month * v.self_custody_gas_usd_per_call);
  const self_custody_cost_usd_month = round2(v.self_custody_fee_pct / 100 * v.monthly_agent_spend_usd + gas_usd_month + expected_key_loss_usd_month);
  const savings_usd_month = round2(Math.abs(card_wallet_cost_usd_month - self_custody_cost_usd_month));

  let verdict;
  if (self_custody_cost_usd_month < card_wallet_cost_usd_month && v.annual_key_loss_risk_pct <= 5) verdict = "self_custody";
  else verdict = "card_wallet";

  const copy = {
    self_custody: {
      money_note:
        "wallet funding: your agent spend is large enough or the card toll high enough that a self-custody x402 wallet nets more per month, and your key-loss risk is contained - on-chain finality with no card toll",
      action:
        "fund a dedicated self-custody USDC wallet per agent with a hard balance cap, rotate keys quarterly, and re-run this tool if your key-loss risk estimate rises above 5% a year",
    },
    card_wallet: {
      money_note:
        "wallet funding: the card-linked custodial wallet wins at your numbers - the fee toll is cheaper than your expected key-loss and gas drag, and you get bank recourse plus issuer spending caps as a bonus",
      action:
        "link agent purchases through the card wallet, set its issuer spending caps to your per-agent budget, and re-run this tool as stablecoin wallet fees drop",
    },
  };
  const headline = `wallet funding: $${v.monthly_agent_spend_usd}/mo agent spend costs $${card_wallet_cost_usd_month}/mo on a card-linked wallet (fee ${v.card_wallet_fee_pct}%) vs $${self_custody_cost_usd_month}/mo self-custody (fees $${round2(v.self_custody_fee_pct / 100 * v.monthly_agent_spend_usd)} + gas $${gas_usd_month} + key risk $${expected_key_loss_usd_month}) - verdict ${verdict}, saving $${savings_usd_month}/mo`;
  return {
    card_wallet_cost_usd_month,
    self_custody_cost_usd_month,
    expected_key_loss_usd_month,
    gas_usd_month,
    savings_usd_month,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "card_wallet_cost_usd_month = monthly_agent_spend_usd * card_wallet_fee_pct/100; self_custody_cost_usd_month = monthly_agent_spend_usd * self_custody_fee_pct/100 + calls_per_month * self_custody_gas_usd_per_call + monthly_agent_spend_usd * annual_key_loss_risk_pct/100/12; verdict self_custody if self-custody cheaper and annual_key_loss_risk_pct <= 5, card_wallet otherwise; savings = absolute difference.",
  };
}

export const walletFundFitTool = {
  slug: "x402-wallet-fund-fit",
  path: "/api/x402/x402-wallet-fund-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Wallet Fund Fit",
  tags: ["x402", "payments", "apis"],
  description:
    "x402-wallet-fund-fit: Visa opened its US AI agent wallet to all (15 Dec) and Cloudflare shipped agent wallets - pick a funding vehicle: card-linked wallets toll purchases but add bank recourse and spending caps, self-custody pays face value plus gas but carries key-loss risk. Send monthly_agent_spend_usd=, calls_per_month=, card_wallet_fee_pct=, self_custody_fee_pct=, self_custody_gas_usd_per_call=, annual_key_loss_risk_pct= for a verdict. Deterministic math, no account, $0.002 on Base.",
  params: {
    monthly_agent_spend_usd: { description: "monthly spend your agents make, USD, required" },
    calls_per_month: { description: "paid calls per month, integer, required" },
    card_wallet_fee_pct: { description: "card-linked wallet fee per purchase, percent, required" },
    self_custody_fee_pct: { description: "self-custody protocol fee per purchase, percent, required" },
    self_custody_gas_usd_per_call: { description: "gas cost per on-chain call, USD, required" },
    annual_key_loss_risk_pct: { description: "annual probability of key loss/freeze, percent, required" },
  },
  required: ["monthly_agent_spend_usd", "calls_per_month", "card_wallet_fee_pct", "self_custody_fee_pct", "self_custody_gas_usd_per_call", "annual_key_loss_risk_pct"],
  exampleQuery: {
    monthly_agent_spend_usd: "500",
    calls_per_month: "3000",
    card_wallet_fee_pct: "1.5",
    self_custody_fee_pct: "0",
    self_custody_gas_usd_per_call: "0.0001",
    annual_key_loss_risk_pct: "2",
  },
  outputSchema: {
    type: "object",
    properties: {
      card_wallet_cost_usd_month: { type: "number" },
      self_custody_cost_usd_month: { type: "number" },
      expected_key_loss_usd_month: { type: "number" },
      gas_usd_month: { type: "number" },
      savings_usd_month: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["card_wallet_cost_usd_month", "self_custody_cost_usd_month", "expected_key_loss_usd_month", "gas_usd_month", "savings_usd_month", "verdict", "money_note", "headline", "action", "formula_note"],
  },
  outputExample: {
    card_wallet_cost_usd_month: 7.5,
    self_custody_cost_usd_month: 1.13,
    expected_key_loss_usd_month: 0.83,
    gas_usd_month: 0.3,
    savings_usd_month: 6.37,
    verdict: "self_custody",
    money_note:
      "wallet funding: your agent spend is large enough or the card toll high enough that a self-custody x402 wallet nets more per month, and your key-loss risk is contained - on-chain finality with no card toll",
    headline:
      "wallet funding: $500/mo agent spend costs $7.5/mo on a card-linked wallet (fee 1.5%) vs $1.13/mo self-custody (fees $0 + gas $0.3 + key risk $0.83) - verdict self_custody, saving $6.37/mo",
    action:
      "fund a dedicated self-custody USDC wallet per agent with a hard balance cap, rotate keys quarterly, and re-run this tool if your key-loss risk estimate rises above 5% a year",
    formula_note:
      "card_wallet_cost_usd_month = monthly_agent_spend_usd * card_wallet_fee_pct/100; self_custody_cost_usd_month = monthly_agent_spend_usd * self_custody_fee_pct/100 + calls_per_month * self_custody_gas_usd_per_call + monthly_agent_spend_usd * annual_key_loss_risk_pct/100/12; verdict self_custody if self-custody cheaper and annual_key_loss_risk_pct <= 5, card_wallet otherwise; savings = absolute difference.",
  },
  validate(q) {
    const num = (k, opts = {}) => {
      const raw = q?.[k];
      const n = Number(raw);
      if (raw === undefined || raw === "" || !Number.isFinite(n)) return { ok: false, error: `missing_${k}`, hint: `send ${k}= as a number` };
      if (opts.int && !Number.isInteger(n)) return { ok: false, error: `bad_${k}`, hint: `${k} must be an integer` };
      if (opts.min !== undefined && n < opts.min) return { ok: false, error: `bad_${k}`, hint: `${k} must be >= ${opts.min}` };
      if (opts.max !== undefined && n > opts.max) return { ok: false, error: `bad_${k}`, hint: `${k} must be <= ${opts.max}` };
      return { ok: true, n };
    };
    const spend = num("monthly_agent_spend_usd", { min: 1, max: 10000000 });
    if (!spend.ok) return spend;
    const calls = num("calls_per_month", { int: true, min: 1, max: 100000000 });
    if (!calls.ok) return calls;
    const cfee = num("card_wallet_fee_pct", { min: 0, max: 100 });
    if (!cfee.ok) return cfee;
    const sfee = num("self_custody_fee_pct", { min: 0, max: 100 });
    if (!sfee.ok) return sfee;
    const gas = num("self_custody_gas_usd_per_call", { min: 0, max: 100 });
    if (!gas.ok) return gas;
    const risk = num("annual_key_loss_risk_pct", { min: 0, max: 100 });
    if (!risk.ok) return risk;
    return {
      ok: true,
      value: {
        monthly_agent_spend_usd: spend.n,
        calls_per_month: calls.n,
        card_wallet_fee_pct: cfee.n,
        self_custody_fee_pct: sfee.n,
        self_custody_gas_usd_per_call: gas.n,
        annual_key_loss_risk_pct: risk.n,
      },
    };
  },
  run(v) {
    return walletFundFit(v);
  },
};

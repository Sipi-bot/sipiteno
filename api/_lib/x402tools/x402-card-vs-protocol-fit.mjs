// x402-card-vs-protocol-fit: December 2026 made card rails a real agent-pay
// option - AWS AgentCore Payments shipped agentic commerce with Stripe,
// PayPal and Amazon Pay (9 Dec), Visa expanded Agentic Ready (17 Nov), and
// Mastercard shipped agent trust services - so sellers now choose between
// letting agent buyers through card rails or pushing them to the x402
// protocol. The economics differ sharply: cards carry percentage fees plus
// chargeback exposure that agents amplify (anonymous automated buyers
// dispute more), while x402 carries a flat protocol/facilitator fee and no
// chargebacks - finality is on-chain. This tool prices both lanes for the
// agent share of a seller's volume and returns a verdict. News -> product
// lane from the December 2026 agentic-economy sweep. Deterministic math,
// no account, $0.002 on Base.

const round2 = (n) => Math.round(n * 100) / 100;

function cardVsProtocolFit(v) {
  const agent_sales_usd_month = round2(v.sales_usd_month * (v.agent_share_pct / 100));
  const card_fee_usd_month = round2(agent_sales_usd_month * (v.card_fee_pct / 100));
  const chargeback_usd_month = round2(
    agent_sales_usd_month * (v.chargeback_rate_pct / 100) * v.chargeback_fee_usd
  );
  const card_agent_cost_usd_month = round2(card_fee_usd_month + chargeback_usd_month);
  const x402_agent_cost_usd_month = round2(agent_sales_usd_month * (v.x402_fee_pct / 100));
  const savings_usd_month = round2(card_agent_cost_usd_month - x402_agent_cost_usd_month);

  let verdict;
  if (v.agent_share_pct >= 10 && x402_agent_cost_usd_month < card_agent_cost_usd_month) verdict = "protocol_first";
  else if (v.agent_share_pct < 5) verdict = "keep_cards";
  else verdict = "hybrid_split";

  const copy = {
    protocol_first: {
      money_note:
        "card vs protocol: your agent share is big enough that chargeback exposure on card rails costs more than the entire x402 fee - route agent buyers to x402 settlement and keep cards for human traffic",
      action:
        "advertise an x402 accept entry for agent buyers, keep card checkout for humans, and re-run this tool monthly as agent share grows",
    },
    keep_cards: {
      money_note:
        "card vs protocol: agents are under 5% of your volume, so a second payment rail would cost more in maintenance than it saves in fees - stay on cards and watch the agent share",
      action:
        "re-run this tool as agent traffic grows; at 5-10% agent share start testing an x402 endpoint on your cheapest tool",
    },
    hybrid_split: {
      money_note:
        "card vs protocol: the agent slice is real but not dominant - run both lanes and let buyers pick, x402 for the agent slice saves the chargeback tail while cards keep mainstream reach",
      action:
        "ship an x402 endpoint alongside card checkout, mark the x402 option as agent-preferred in your manifest, and compare dispute rates after 30 days",
    },
  };
  const headline = `card vs protocol: $${agent_sales_usd_month}/mo of agent sales costs $${card_agent_cost_usd_month}/mo on card rails (fees $${card_fee_usd_month} + chargebacks $${chargeback_usd_month}) vs $${x402_agent_cost_usd_month}/mo on x402 - verdict ${verdict}, saving $${savings_usd_month}/mo`;
  return {
    agent_sales_usd_month,
    card_agent_cost_usd_month,
    x402_agent_cost_usd_month,
    savings_usd_month,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "agent_sales_usd_month = sales_usd_month * agent_share_pct/100; card_agent_cost_usd_month = agent_sales*card_fee_pct/100 + agent_sales*chargeback_rate_pct/100*chargeback_fee_usd; x402_agent_cost_usd_month = agent_sales*x402_fee_pct/100; savings = card_agent_cost - x402_cost; protocol_first if agent_share >= 10 and x402 cheaper, keep_cards if agent_share < 5, hybrid_split otherwise.",
  };
}

export const cardVsProtocolFitTool = {
  slug: "x402-card-vs-protocol-fit",
  path: "/api/x402/x402-card-vs-protocol-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Card vs Protocol Fit",
  tags: ["x402", "payments", "apis"],
  description:
    "x402-card-vs-protocol-fit: AgentCore, Visa Agentic Ready and Mastercard made card rails a real agent-pay lane (Nov-Dec 2026), but cards carry chargebacks that anonymous agent buyers amplify while x402 is flat-fee with on-chain finality. Send sales_usd_month=, agent_share_pct=, card_fee_pct=, chargeback_rate_pct=, chargeback_fee_usd=, x402_fee_pct= to price both lanes and get a protocol_first / hybrid_split / keep_cards verdict. Deterministic math, no account, $0.002 on Base.",
  params: {
    sales_usd_month: { description: "monthly sales in USD, required" },
    agent_share_pct: { description: "share of sales from AI agent buyers, percent, required" },
    card_fee_pct: { description: "card processor fee, percent, required" },
    chargeback_rate_pct: { description: "chargeback rate on agent purchases, percent, required" },
    chargeback_fee_usd: { description: "cost per chargeback in USD, required" },
    x402_fee_pct: { description: "x402 facilitator/protocol fee, percent, required" },
  },
  required: ["sales_usd_month", "agent_share_pct", "card_fee_pct", "chargeback_rate_pct", "chargeback_fee_usd", "x402_fee_pct"],
  exampleQuery: {
    sales_usd_month: "20000",
    agent_share_pct: "25",
    card_fee_pct: "2.9",
    chargeback_rate_pct: "1.2",
    chargeback_fee_usd: "15",
    x402_fee_pct: "0.5",
  },
  outputSchema: {
    type: "object",
    properties: {
      agent_sales_usd_month: { type: "number" },
      card_agent_cost_usd_month: { type: "number" },
      x402_agent_cost_usd_month: { type: "number" },
      savings_usd_month: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["agent_sales_usd_month", "card_agent_cost_usd_month", "x402_agent_cost_usd_month", "savings_usd_month", "verdict", "money_note", "headline", "action", "formula_note"],
  },
  outputExample: {
    agent_sales_usd_month: 5000,
    card_agent_cost_usd_month: 1045,
    x402_agent_cost_usd_month: 25,
    savings_usd_month: 1020,
    verdict: "protocol_first",
    money_note:
      "card vs protocol: your agent share is big enough that chargeback exposure on card rails costs more than the entire x402 fee - route agent buyers to x402 settlement and keep cards for human traffic",
    headline:
      "card vs protocol: $5000/mo of agent sales costs $1045/mo on card rails (fees $145 + chargebacks $900) vs $25/mo on x402 - verdict protocol_first, saving $1020/mo",
    action:
      "advertise an x402 accept entry for agent buyers, keep card checkout for humans, and re-run this tool monthly as agent share grows",
    formula_note:
      "agent_sales_usd_month = sales_usd_month * agent_share_pct/100; card_agent_cost_usd_month = agent_sales*card_fee_pct/100 + agent_sales*chargeback_rate_pct/100*chargeback_fee_usd; x402_agent_cost_usd_month = agent_sales*x402_fee_pct/100; savings = card_agent_cost - x402_cost; protocol_first if agent_share >= 10 and x402 cheaper, keep_cards if agent_share < 5, hybrid_split otherwise.",
  },
  validate(q) {
    const num = (k, opts = {}) => {
      const raw = q?.[k];
      const n = Number(raw);
      if (raw === undefined || raw === "" || !Number.isFinite(n)) return { ok: false, error: `missing_${k}`, hint: `send ${k}= as a number` };
      if (opts.min !== undefined && n < opts.min) return { ok: false, error: `bad_${k}`, hint: `${k} must be >= ${opts.min}` };
      if (opts.max !== undefined && n > opts.max) return { ok: false, error: `bad_${k}`, hint: `${k} must be <= ${opts.max}` };
      return { ok: true, n };
    };
    const sales = num("sales_usd_month", { min: 1, max: 100000000 });
    if (!sales.ok) return sales;
    const share = num("agent_share_pct", { min: 0, max: 100 });
    if (!share.ok) return share;
    const fee = num("card_fee_pct", { min: 0, max: 100 });
    if (!fee.ok) return fee;
    const cb = num("chargeback_rate_pct", { min: 0, max: 100 });
    if (!cb.ok) return cb;
    const cbfee = num("chargeback_fee_usd", { min: 0, max: 10000 });
    if (!cbfee.ok) return cbfee;
    const xfee = num("x402_fee_pct", { min: 0, max: 100 });
    if (!xfee.ok) return xfee;
    return {
      ok: true,
      value: {
        sales_usd_month: sales.n,
        agent_share_pct: share.n,
        card_fee_pct: fee.n,
        chargeback_rate_pct: cb.n,
        chargeback_fee_usd: cbfee.n,
        x402_fee_pct: xfee.n,
      },
    };
  },
  run(v) {
    return cardVsProtocolFit(v);
  },
};

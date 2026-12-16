// x402-sandbox-fit: should your agent team test paid-API calls on mainnet or
// in a sandbox? Mainnet test burn (calls/day x price x 30), one-time sandbox
// setup amortized over 6 months, sandbox run cost, expected caught-incident
// savings and a verdict, returning use_sandbox / smoke_only / mainnet_ok.

const round2 = (n) => Math.round(n * 100) / 100;

function sandboxFit(v) {
  const mainnet_burn_month_usd = round2(v.test_calls_day * v.price_usdc * 30);
  const setup_usd = round2(v.sandbox_setup_hours * v.hourly_rate_usd);
  const sandbox_month_cost_usd = round2(v.sandbox_cost_month_usd + setup_usd / 6);
  const incident_savings_month_usd = round2(v.expected_bugs_month * v.mainnet_bug_cost_usd);
  const savings_month_usd = round2(mainnet_burn_month_usd + incident_savings_month_usd);
  let verdict;
  if (savings_month_usd >= 2 * sandbox_month_cost_usd) verdict = "use_sandbox";
  else if (savings_month_usd >= sandbox_month_cost_usd) verdict = "smoke_only";
  else verdict = "mainnet_ok";
  const copy = {
    use_sandbox: {
      money_note:
        "sandbox fit: moving test traffic off mainnet plus the incidents a sandbox would catch pays for the sandbox at least twice over - the break-even is already behind you",
      action:
        "stand up the sandbox for your highest-volume paid endpoints first, move all test traffic there, then re-run this tool with the new test_calls_day to confirm the burn went to zero",
    },
    smoke_only: {
      money_note:
        "sandbox fit: full sandboxing only roughly breaks even, so pay for it with a narrow slice - a critical-path smoke set still captures most of the incident savings at a fraction of the setup",
      action:
        "sandbox just the 3-5 paid calls your agent cannot afford to get wrong, keep the rest of testing on mainnet, then re-run with a lower test_calls_day to see if full sandboxing now clears the bar",
    },
    mainnet_ok: {
      money_note:
        "sandbox fit: your mainnet test burn and expected incident cost are small next to the sandbox price - buying infrastructure to protect pennies loses money on paper",
      action:
        "cap test volume instead of building a sandbox (a daily call budget on the agent side), and re-run this tool if call volume or the per-call price grows about 10x",
    },
  };
  const headline = `sandbox fit: ${v.test_calls_day} test calls/day at ${v.price_usdc} USDC burn ${mainnet_burn_month_usd} USD/month on mainnet; a sandbox costs ${sandbox_month_cost_usd} USD/month all-in and would save about ${savings_month_usd} USD/month with incidents`;
  return {
    mainnet_burn_month_usd,
    setup_usd,
    sandbox_month_cost_usd,
    incident_savings_month_usd,
    savings_month_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "mainnet_burn_month_usd = test_calls_day * price_usdc * 30; setup_usd = sandbox_setup_hours * hourly_rate_usd; sandbox_month_cost_usd = sandbox_cost_month_usd + setup_usd/6 (setup amortized over 6 months); incident_savings_month_usd = expected_bugs_month * mainnet_bug_cost_usd; savings_month_usd = mainnet_burn_month_usd + incident_savings_month_usd; verdict = use_sandbox if savings_month_usd >= 2*sandbox_month_cost_usd, smoke_only if savings_month_usd >= sandbox_month_cost_usd, else mainnet_ok. use_sandbox assumes all test traffic moves to the sandbox; smoke_only assumes only a critical-path slice moves, so treat savings_month_usd there as the full-move ceiling.",
  };
}

export const sandboxFitTool = {
  slug: "x402-sandbox-fit",
  path: "/api/x402/x402-sandbox-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Sandbox Fit",
  tags: ["agent-tools", "developer-tools", "cost"],
  description:
    "x402-sandbox-fit: should your agent team test paid-API calls on mainnet or in a sandbox? Mainnet test burn, sandbox setup amortized over 6 months plus run cost, expected caught-incident savings and a verdict, returning use_sandbox / smoke_only / mainnet_ok. Params: test_calls_day=, price_usdc=, sandbox_setup_hours=, hourly_rate_usd=, sandbox_cost_month_usd=, mainnet_bug_cost_usd=, expected_bugs_month= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    test_calls_day: { description: "paid-API calls per day your agent burns while testing, required" },
    price_usdc: { description: "USDC price per call on mainnet, required" },
    sandbox_setup_hours: { description: "one-time developer hours to stand up the sandbox, required" },
    hourly_rate_usd: { description: "developer hourly rate in USD, required" },
    sandbox_cost_month_usd: { description: "monthly run cost of the sandbox in USD, required" },
    mainnet_bug_cost_usd: { description: "average USD cost of one prod incident caused by an untested change, required" },
    expected_bugs_month: { description: "incidents per month the sandbox is expected to catch, required" },
  },
  required: [
    "test_calls_day",
    "price_usdc",
    "sandbox_setup_hours",
    "hourly_rate_usd",
    "sandbox_cost_month_usd",
    "mainnet_bug_cost_usd",
    "expected_bugs_month",
  ],
  exampleQuery: {
    test_calls_day: "200",
    price_usdc: "0.002",
    sandbox_setup_hours: "4",
    hourly_rate_usd: "60",
    sandbox_cost_month_usd: "10",
    mainnet_bug_cost_usd: "50",
    expected_bugs_month: "1",
  },
  outputSchema: {
    type: "object",
    properties: {
      mainnet_burn_month_usd: { type: "number" },
      setup_usd: { type: "number" },
      sandbox_month_cost_usd: { type: "number" },
      incident_savings_month_usd: { type: "number" },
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
    mainnet_burn_month_usd: 12,
    setup_usd: 240,
    sandbox_month_cost_usd: 50,
    incident_savings_month_usd: 50,
    savings_month_usd: 62,
    verdict: "smoke_only",
    money_note:
      "sandbox fit: full sandboxing only roughly breaks even, so pay for it with a narrow slice - a critical-path smoke set still captures most of the incident savings at a fraction of the setup",
    headline:
      "sandbox fit: 200 test calls/day at 0.002 USDC burn 12 USD/month on mainnet; a sandbox costs 50 USD/month all-in and would save about 62 USD/month with incidents",
    action:
      "sandbox just the 3-5 paid calls your agent cannot afford to get wrong, keep the rest of testing on mainnet, then re-run with a lower test_calls_day to see if full sandboxing now clears the bar",
    formula_note:
      "mainnet_burn_month_usd = test_calls_day * price_usdc * 30; setup_usd = sandbox_setup_hours * hourly_rate_usd; sandbox_month_cost_usd = sandbox_cost_month_usd + setup_usd/6 (setup amortized over 6 months); incident_savings_month_usd = expected_bugs_month * mainnet_bug_cost_usd; savings_month_usd = mainnet_burn_month_usd + incident_savings_month_usd; verdict = use_sandbox if savings_month_usd >= 2*sandbox_month_cost_usd, smoke_only if savings_month_usd >= sandbox_month_cost_usd, else mainnet_ok. use_sandbox assumes all test traffic moves to the sandbox; smoke_only assumes only a critical-path slice moves, so treat savings_month_usd there as the full-move ceiling.",
  },
  validate(q) {
    const test_calls_day = Number(q?.test_calls_day);
    if (!Number.isInteger(test_calls_day) || test_calls_day < 0) return { ok: false, error: "TEST_CALLS_DAY_INVALID (integer >= 0)" };
    const price_usdc = Number(q?.price_usdc);
    if (!Number.isFinite(price_usdc) || price_usdc < 0) return { ok: false, error: "PRICE_USDC_INVALID (number >= 0)" };
    const sandbox_setup_hours = Number(q?.sandbox_setup_hours);
    if (!Number.isFinite(sandbox_setup_hours) || sandbox_setup_hours < 0) return { ok: false, error: "SANDBOX_SETUP_HOURS_INVALID (number >= 0)" };
    const hourly_rate_usd = Number(q?.hourly_rate_usd);
    if (!Number.isFinite(hourly_rate_usd) || hourly_rate_usd < 0) return { ok: false, error: "HOURLY_RATE_USD_INVALID (number >= 0)" };
    const sandbox_cost_month_usd = Number(q?.sandbox_cost_month_usd);
    if (!Number.isFinite(sandbox_cost_month_usd) || sandbox_cost_month_usd < 0) return { ok: false, error: "SANDBOX_COST_MONTH_USD_INVALID (number >= 0)" };
    const mainnet_bug_cost_usd = Number(q?.mainnet_bug_cost_usd);
    if (!Number.isFinite(mainnet_bug_cost_usd) || mainnet_bug_cost_usd < 0) return { ok: false, error: "MAINNET_BUG_COST_USD_INVALID (number >= 0)" };
    const expected_bugs_month = Number(q?.expected_bugs_month);
    if (!Number.isInteger(expected_bugs_month) || expected_bugs_month < 0) return { ok: false, error: "EXPECTED_BUGS_MONTH_INVALID (integer >= 0)" };
    return {
      ok: true,
      value: {
        test_calls_day,
        price_usdc,
        sandbox_setup_hours,
        hourly_rate_usd,
        sandbox_cost_month_usd,
        mainnet_bug_cost_usd,
        expected_bugs_month,
      },
    };
  },
  run(v) {
    const check = sandboxFitTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return sandboxFit(check.value);
  },
};

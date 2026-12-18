// x402-agent-checkout-survival: would an AI agent's checkout SURVIVE your storefront?
// News (Cross River Bank + Skyfire pilot, reported Dec 2026): on Cross River-issued
// cards, shopping agents carrying Skyfire Know-Your-Agent (KYA) tokens reached a 100%
// checkout success rate, against 45% WITHOUT verifiable agent identity - and checkout
// ran five times faster with the tokens. Cross River's chief AI officer: "Until now,
// checkout has been a point of failure for agentic commerce." Separately, SEON's KYA
// expansion (Dec 11) warns that fraud and bot-management systems built to block
// automated traffic block legitimate customer-authorised agents: cloud browsers,
// datacentre IPs, machine speed - a legitimate request looks exactly like a malicious
// bot. Merchants that treat every agent as an attacker lose the order; verified-agent
// rails (KYA tokens, Web Bot Auth signatures) are how the order survives.
// This tool grades checkout survival for agent-initiated orders: does the checkout
// depend on anything that breaks a machine buyer (CAPTCHA, per-session state, device
// fingerprints, aggressive bot rules), and does it accept signed agent requests?
// Deterministic, offline, no network.
// News -> product lane from the 18 Dec 2026 agentic-economy sweep (sweep i).

const NEWS_ANCHORS = "news anchor (Cross River + Skyfire pilot, Dec 2026): agents with KYA tokens checked out at 100% vs 45% without verifiable identity, 5x faster checkout; SEON KYA update (Dec 11): fraud stacks built for bots block legitimate customer-authorised agents - cloud browsers, datacentre IPs, machine speed; Web Bot Auth signatures identify the operating provider";

function checkoutSurvival(v) {
  // Direct-call path (audit / agent passes raw exampleQuery strings) must agree
  // with the router path: coerce the 0/1 flags instead of strict === 1.
  const flag = (x) => Number(x) === 1;
  const captcha = flag(v.captcha_on_checkout);
  const sessionCart = flag(v.stateful_cart_required);
  const botRules = flag(v.strict_bot_rules);
  const signedOk = flag(v.accepts_signed_agents);

  const checks = [
    {
      check: "no_captcha_gate",
      pass: !captcha,
      note: captcha
        ? "CAPTCHA gates checkout - an agent cannot solve it, so every agent-initiated order dies at the last step even after the agent found and priced the item"
        : "no CAPTCHA on checkout - an agent that got this far can finish the order",
    },
    {
      check: "cart_survives_machine_buyer",
      pass: !sessionCart,
      note: sessionCart
        ? "checkout requires a browser session cart - agents assemble carts from catalog data and post them directly; a session-bound cart breaks the direct path"
        : "checkout works from posted order data without a browser cart session - agents can submit a complete order in one call",
    },
    {
      check: "bot_rules_not_hostile",
      pass: !botRules,
      note: botRules
        ? "strict bot rules on checkout paths - datacentre IPs and machine speed look like an attack to the fraud stack, and the SEON data says this is where legitimate agent orders get denied"
        : "checkout paths are not behind blanket bot-blocking - verified agents are not auto-denied",
    },
    {
      check: "verifies_signed_agents",
      pass: signedOk,
      note: signedOk
        ? "signed agent requests accepted (KYA token / Web Bot Auth check) - the Cross River pilot showed verified-agent checkouts hit 100% vs 45% for unverified flows"
        : "no signed-agent acceptance path - checkout falls into the unverified 45% bucket, and agent orders either fail or need manual review",
    },
  ];

  const passed = [!captcha, !sessionCart, !botRules, signedOk].filter(Boolean).length;

  let verdict, money_note, action;
  if (passed === 4) {
    verdict = "checkout_survives";
    money_note = "all four properties hold - an agent-initiated order can complete end to end, which is the 100% bucket in the Cross River pilot, and every new verified-agent rail (KYA, Web Bot Auth) becomes free conversion";
    action = "keep it machine-friendly as agent volume grows: publish an agent-specific order endpoint so agent traffic never mixes with browser flows";
  } else if (passed >= 2) {
    verdict = "orders_leaking";
    money_note = `${passed} of 4 survival properties met - checkout is the point of failure the Cross River data describes, and the failing checks are exactly where legitimate agent orders die or get denied by fraud rules`;
    action = "fix the failing checks in order: drop the CAPTCHA gate, accept posted order data, exempt verified-agent signatures from blanket bot rules, then advertise the signed path";
  } else {
    verdict = "agent_hostile";
    money_note = `${passed} of 4 survival properties met - this checkout is effectively closed to agents: CAPTCHA, session cart and hostile bot rules each independently kill the order, so agent demand converts at the 45%-minus floor`;
    action = "open a dedicated machine checkout path: posted order data, no CAPTCHA, KYA/Web Bot Auth verification instead of blanket blocking - run it beside the human flow, not instead of it";
  }

  const headline = `agent checkout survival: ${passed}/4 - verdict ${verdict}`;

  return {
    captcha_on_checkout: captcha,
    stateful_cart_required: sessionCart,
    strict_bot_rules: botRules,
    accepts_signed_agents: signedOk,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note: `${NEWS_ANCHORS}. verdict priority: checkout_survives (4/4), orders_leaking (2-3/4), agent_hostile (0-1/4).`,
  };
}

export const x402CheckoutSurvivalTool = {
  slug: "x402-agent-checkout-survival",
  path: "/api/x402/x402-agent-checkout-survival",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Agent Checkout Survival",
  tags: ["x402", "commerce", "checkout"],
  description: "Use when you need to grade whether an AI agent's checkout order survives a storefront's own defenses - Cross River and Skyfire (Dec) measured 100% checkout success with KYA agent tokens vs 45% without, and fraud stacks built for bots deny legitimate customer-authorised agents. Send captcha_on_checkout=, stateful_cart_required=, strict_bot_rules=, accepts_signed_agents= to x402-agent-checkout-survival. $0.002 on Base.",
  params: {
    captcha_on_checkout: { description: "1 if checkout is behind a CAPTCHA, else 0, required" },
    stateful_cart_required: { description: "1 if checkout requires a browser session cart, else 0, required" },
    strict_bot_rules: { description: "1 if blanket bot rules block datacentre traffic on checkout paths, else 0, required" },
    accepts_signed_agents: { description: "1 if KYA tokens or Web Bot Auth signatures are accepted, else 0, required" },
  },
  required: ["captcha_on_checkout", "stateful_cart_required", "strict_bot_rules", "accepts_signed_agents"],
  exampleQuery: {
    captcha_on_checkout: "1",
    stateful_cart_required: "0",
    strict_bot_rules: "1",
    accepts_signed_agents: "0",
  },
  outputSchema: {
    type: "object",
    properties: {
      captcha_on_checkout: { type: "boolean" },
      stateful_cart_required: { type: "boolean" },
      strict_bot_rules: { type: "boolean" },
      accepts_signed_agents: { type: "boolean" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["captcha_on_checkout", "stateful_cart_required", "strict_bot_rules", "accepts_signed_agents", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    captcha_on_checkout: true,
    stateful_cart_required: false,
    strict_bot_rules: true,
    accepts_signed_agents: false,
    checks: [
      { check: "no_captcha_gate", pass: false, note: "CAPTCHA gates checkout - an agent cannot solve it, so every agent-initiated order dies at the last step even after the agent found and priced the item" },
      { check: "cart_survives_machine_buyer", pass: true, note: "checkout works from posted order data without a browser cart session - agents can submit a complete order in one call" },
      { check: "bot_rules_not_hostile", pass: false, note: "strict bot rules on checkout paths - datacentre IPs and machine speed look like an attack to the fraud stack, and the SEON data says this is where legitimate agent orders get denied" },
      { check: "verifies_signed_agents", pass: false, note: "no signed-agent acceptance path - checkout falls into the unverified 45% bucket, and agent orders either fail or need manual review" },
    ],
    verdict: "agent_hostile",
    money_note: "1 of 4 survival properties met - this checkout is effectively closed to agents: CAPTCHA, session cart and hostile bot rules each independently kill the order, so agent demand converts at the 45%-minus floor",
    action: "open a dedicated machine checkout path: posted order data, no CAPTCHA, KYA/Web Bot Auth verification instead of blanket blocking - run it beside the human flow, not instead of it",
    headline: "agent checkout survival: 1/4 - verdict agent_hostile",
    formula_note: "news anchor (Cross River + Skyfire pilot, Dec 2026): agents with KYA tokens checked out at 100% vs 45% without verifiable identity, 5x faster checkout; SEON KYA update (Dec 11): fraud stacks built for bots block legitimate customer-authorised agents - cloud browsers, datacentre IPs, machine speed; Web Bot Auth signatures identify the operating provider. verdict priority: checkout_survives (4/4), orders_leaking (2-3/4), agent_hostile (0-1/4).",
  },
  validate(q) {
    const flag = (k) => {
      const raw = q?.[k];
      const n = Number(raw);
      if (raw === undefined || raw === "" || !Number.isFinite(n)) return { ok: false, error: `missing_${k}`, hint: `send ${k}= as 1 or 0` };
      if (!Number.isInteger(n) || n < 0 || n > 1) return { ok: false, error: `bad_${k}`, hint: `${k} must be 1 or 0` };
      return { ok: true, n };
    };
    const a = flag("captcha_on_checkout");
    if (!a.ok) return a;
    const b = flag("stateful_cart_required");
    if (!b.ok) return b;
    const c = flag("strict_bot_rules");
    if (!c.ok) return c;
    const d = flag("accepts_signed_agents");
    if (!d.ok) return d;
    return { ok: true, value: { captcha_on_checkout: a.n, stateful_cart_required: b.n, strict_bot_rules: c.n, accepts_signed_agents: d.n } };
  },
  run(v) {
    return checkoutSurvival(v);
  },
};

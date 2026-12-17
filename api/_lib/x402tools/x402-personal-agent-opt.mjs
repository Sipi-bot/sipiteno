// x402-personal-agent-opt: is your site ready for Personal Agent Optimization?
// News (2026-12-16, Adobe): Adobe unveiled Commerce Business Agent and
// Personal Agent Optimization in Adobe CX Enterprise - recognize personal AI
// agents, read intent signals, let brands authorize which products, offers
// and actions agents may complete (display-only is allowed). Adobe's Cyber
// Week data (1T+ visits): LLM-tool traffic +91% YoY converting 72% higher
// than non-AI channels; personal-agent traffic +30% above evening baseline
// before peak spend; 1 in 10 retail pages visited by an agent hit an error
// and 1 in 8 agent searches hit an error. No availability date, pricing or
// payment protocol named. This tool grades a site's PAO readiness from the
// operator's own numbers. Deterministic, offline, no network.
// News -> product lane from the 17 Dec 2026 agentic-economy sweep (sweep c).

const NEWS_ANCHORS = "news anchors (Adobe, 2026-12-16, CX Enterprise): Commerce Business Agent recognizes personal AI agents and reads intent signals; Personal Agent Optimization shows agent traffic and discovery; brands authorize products, offers and actions, display-only allowed; Cyber Week 1T+ visits - LLM-tool traffic +91% YoY converting 72% higher than non-AI channels, personal-agent traffic +30% above evening baseline pre-peak; 1 in 10 retail pages visited by an agent hit an error, 1 in 8 agent searches hit an error; no availability date or payment protocol named";

function personalAgentOpt(v) {
  const err = v.agent_error_rate_pct;
  const traffic = v.llm_traffic_share_pct;
  const declared = v.authorized_actions_declared === 1;
  const display_only = v.display_only_policy === 1;
  const tracking = v.conversion_tracked === 1;

  const checks = [
    {
      check: "agent_error_band",
      pass: err < 10,
      note: err >= 10
        ? `${err}% of agent-visited pages error - at or above Adobe's ecosystem baseline of 1 in 10 retail pages erroring for agents, so agents hit broken doors on your site more often than the market average`
        : `${err}% agent-page error rate is below Adobe's 1-in-10 baseline - your pages survive agent crawls better than the average retail site`,
    },
    {
      check: "llm_traffic_material",
      pass: traffic >= 5,
      note: traffic >= 5
        ? `${traffic}% of your traffic is LLM or agent tools - material enough to optimize for, in a channel Adobe measured converting 72% higher than non-AI channels`
        : `${traffic}% LLM/agent traffic is still small - Adobe saw +91% YoY growth in this channel, so measure it now and optimize when it compounds`,
    },
    {
      check: "authorized_actions_declared",
      pass: declared,
      note: declared
        ? "you declare which products, offers and actions agents may complete - the control layer Adobe's Commerce Business Agent expects from brands"
        : "you have not declared agent-authorized actions - Adobe's model puts brands in control of which products, offers and actions agents may complete, and undeclared means agents guess or skip you",
    },
    {
      check: "display_only_policy_set",
      pass: display_only,
      note: display_only
        ? "display-only policy is set - agents may see and recommend your products but not transact, the Adobe-supported 'look but do not buy' posture"
        : "no display-only policy set - decide explicitly whether agents may transact or only display; Adobe allows both and undeclared defaults lose the channel silently",
    },
    {
      check: "conversion_tracking",
      pass: tracking,
      note: tracking
        ? "you track conversion from AI channels separately - the only way to see your own 72%-lift-style number instead of the industry average"
        : "no separate AI-channel conversion tracking - without it you cannot know if your agent traffic converts like Adobe's measured +72%",
    },
  ];

  let verdict, money_note, action;
  if (err >= 10) {
    verdict = "fix_agent_errors_first";
    money_note = `${err}% of agent-visited pages error and 1 in 8 agent searches already fails ecosystem-wide - every error is a lost sale in a channel Adobe measured converting 72% higher than non-AI channels`;
    action = "crawl your top 100 pages the way an agent does (no JS tricks, plain fetch), fix the failing paths first, then re-run this check before any PAO spend";
  } else if (traffic < 5) {
    verdict = "monitor_only";
    money_note = `${traffic}% LLM traffic does not justify PAO work yet, but the channel grew +91% YoY in Adobe's data - the cheap move is measurement now, optimization when it crosses 5%`;
    action = "add AI-channel tagging and agent-page error monitoring today; revisit PAO when agent traffic crosses 5% of sessions or you see an agent-browser user agent in your logs";
  } else if (!declared) {
    verdict = "declare_actions_next";
    money_note = `error rate ${err}% is under control and ${traffic}% of traffic is agent-channel, but undeclared actions mean agents can recognize you and still not transact - Adobe's whole model is brand-authorized actions`;
    action = "publish an explicit agent-commerce policy: which products and offers are agent-completable, which are display-only, and the action list agents should respect; then surface it where agents read it";
  } else if (tracking) {
    verdict = "pao_ready";
    money_note = `errors ${err}%, ${traffic}% agent traffic, actions declared, display policy set, conversion tracked - this is the full PAO posture Adobe's announcement describes, in the channel that converts 72% higher`;
    action = "list yourself in agent commerce surfaces with the authorized-actions statement, measure agent conversion separately, and revisit the action list every quarter as agents gain capabilities";
  } else {
    verdict = "instrument_before_scaling";
    money_note = `your posture is right (${err}% errors, ${traffic}% traffic, actions declared) but without separate conversion tracking you cannot prove the channel pays - Adobe's +72% lift is an industry number, not yours`;
    action = "tag AI-channel sessions and orders distinctly for one quarter; when you have your own conversion number, decide PAO spend from evidence";
  }

  const headline = `personal agent opt: ${err}% agent errors, ${traffic}% LLM traffic, actions ${declared ? "declared" : "undeclared"} - verdict ${verdict}`;

  return {
    agent_error_rate_pct: err,
    llm_traffic_share_pct: traffic,
    authorized_actions_declared: declared,
    display_only_policy: display_only,
    conversion_tracked: tracking,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note: `${NEWS_ANCHORS}. verdict priority: fix_agent_errors_first (agent_error_rate_pct >= 10), monitor_only (llm_traffic_share_pct < 5), declare_actions_next (traffic >= 5, actions undeclared), pao_ready (traffic >= 5, declared, conversion_tracked), instrument_before_scaling (traffic >= 5, declared, not tracked).`,
  };
}

export const x402PersonalAgentOptTool = {
  slug: "x402-personal-agent-opt",
  path: "/api/x402/x402-personal-agent-opt",
  method: "GET",
  priceAtomic: 3000,
  priceLabel: "0.003",
  serviceName: "Sipiteno x402 Personal Agent Opt",
  tags: ["x402", "agent-commerce", "apis"],
  description: "Use when you need to know if your site is ready for Personal Agent Optimization - Adobe data shows LLM-channel traffic up 91% YoY converting 72% higher while 1 in 10 pages agents visit errors out. Send agent_error_rate_pct=, llm_traffic_share_pct=, authorized_actions_declared=, display_only_policy=, conversion_tracked= to x402-personal-agent-opt for your PAO verdict. $0.003 on Base.",
  params: {
    agent_error_rate_pct: { description: "share of pages that error when an AI agent visits, percent 0-100, required" },
    llm_traffic_share_pct: { description: "share of your traffic from LLM tools and AI agents, percent 0-100, required" },
    authorized_actions_declared: { description: "1 if you publish which products, offers and actions agents may complete, else 0, required" },
    display_only_policy: { description: "1 if agents may see but not buy (display-only set), else 0, required" },
    conversion_tracked: { description: "1 if you track conversion from AI channels separately, else 0, required" },
  },
  required: ["agent_error_rate_pct", "llm_traffic_share_pct", "authorized_actions_declared", "display_only_policy", "conversion_tracked"],
  exampleQuery: {
    agent_error_rate_pct: "4",
    llm_traffic_share_pct: "8",
    authorized_actions_declared: "1",
    display_only_policy: "1",
    conversion_tracked: "0",
  },
  outputSchema: {
    type: "object",
    properties: {
      agent_error_rate_pct: { type: "number" },
      llm_traffic_share_pct: { type: "number" },
      authorized_actions_declared: { type: "boolean" },
      display_only_policy: { type: "boolean" },
      conversion_tracked: { type: "boolean" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["agent_error_rate_pct", "llm_traffic_share_pct", "authorized_actions_declared", "display_only_policy", "conversion_tracked", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    agent_error_rate_pct: 4,
    llm_traffic_share_pct: 8,
    authorized_actions_declared: true,
    display_only_policy: true,
    conversion_tracked: false,
    checks: [
      { check: "agent_error_band", pass: true, note: "4% agent-page error rate is below Adobe's 1-in-10 baseline - your pages survive agent crawls better than the average retail site" },
      { check: "llm_traffic_material", pass: true, note: "8% of your traffic is LLM or agent tools - material enough to optimize for, in a channel Adobe measured converting 72% higher than non-AI channels" },
      { check: "authorized_actions_declared", pass: true, note: "you declare which products, offers and actions agents may complete - the control layer Adobe's Commerce Business Agent expects from brands" },
      { check: "display_only_policy_set", pass: true, note: "display-only policy is set - agents may see and recommend your products but not transact, the Adobe-supported 'look but do not buy' posture" },
      { check: "conversion_tracking", pass: false, note: "no separate AI-channel conversion tracking - without it you cannot know if your agent traffic converts like Adobe's measured +72%" },
    ],
    verdict: "instrument_before_scaling",
    money_note: "your posture is right (4% errors, 8% traffic, actions declared) but without separate conversion tracking you cannot prove the channel pays - Adobe's +72% lift is an industry number, not yours",
    action: "tag AI-channel sessions and orders distinctly for one quarter; when you have your own conversion number, decide PAO spend from evidence",
    headline: "personal agent opt: 4% agent errors, 8% LLM traffic, actions declared - verdict instrument_before_scaling",
    formula_note: "news anchors (Adobe, 2026-12-16, CX Enterprise): Commerce Business Agent recognizes personal AI agents and reads intent signals; Personal Agent Optimization shows agent traffic and discovery; brands authorize products, offers and actions, display-only allowed; Cyber Week 1T+ visits - LLM-tool traffic +91% YoY converting 72% higher than non-AI channels, personal-agent traffic +30% above evening baseline pre-peak; 1 in 10 retail pages visited by an agent hit an error, 1 in 8 agent searches hit an error; no availability date or payment protocol named. verdict priority: fix_agent_errors_first (agent_error_rate_pct >= 10), monitor_only (llm_traffic_share_pct < 5), declare_actions_next (traffic >= 5, actions undeclared), pao_ready (traffic >= 5, declared, conversion_tracked), instrument_before_scaling (traffic >= 5, declared, not tracked).",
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
    const err = num("agent_error_rate_pct", { min: 0, max: 100 });
    if (!err.ok) return err;
    const traffic = num("llm_traffic_share_pct", { min: 0, max: 100 });
    if (!traffic.ok) return traffic;
    const declared = num("authorized_actions_declared", { int: true, min: 0, max: 1 });
    if (!declared.ok) return declared;
    const display = num("display_only_policy", { int: true, min: 0, max: 1 });
    if (!display.ok) return display;
    const tracked = num("conversion_tracked", { int: true, min: 0, max: 1 });
    if (!tracked.ok) return tracked;
    return { ok: true, value: { agent_error_rate_pct: err.n, llm_traffic_share_pct: traffic.n, authorized_actions_declared: declared.n, display_only_policy: display.n, conversion_tracked: tracked.n } };
  },
  run(v) {
    return personalAgentOpt(v);
  },
};

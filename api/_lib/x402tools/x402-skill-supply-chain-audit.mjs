// x402-skill-supply-chain-audit: is your paid skill/endpoint listing safe to publish?
// News (2026-12-11, Google): VirusTotal Skills Scan, a threat-analysis
// engine for agentic AI workflows and supply chains. The launch confirms
// agent skills are now treated as an attack surface: listings that carry
// executable instructions, undeclared provenance or injection bait can get
// flagged, deindexed or blocked by security tooling downstream.
// This tool audits a seller's own listing before security engines do.
// Deterministic, offline, no network.
// News -> product lane from the 17 Dec 2026 agentic-economy sweep (sweep e).

const NEWS_ANCHORS = "news anchor (Google VirusTotal Skills Scan, launched 2026-12-11): a threat-analysis engine targeting agentic AI skills and the agent supply chain - skills listings are scanned downstream, so undeclared provenance, executable payload text and injection bait in a paid listing are now an indexation and trust risk";

function supplyChainAudit(v) {
  const provenance = v.provenance_declared === 1;
  const code = v.executable_code_in_listing === 1;
  const contact = v.contact_or_policy_links === 1;
  const injection = v.prompt_injection_surface === 1;
  const mcp = v.mcp_tool_registered === 1;

  const checks = [
    {
      check: "provenance_declared",
      pass: provenance,
      note: provenance
        ? "provenance declared (who built the skill, what it touches) - the first thing supply-chain scanners and buyers look for"
        : "no provenance declared - scanners like VirusTotal Skills Scan treat undeclared skills as untrusted by default, and buyers cannot verify you",
    },
    {
      check: "no_executable_payload_text",
      pass: !code,
      note: code
        ? "listing text contains executable code or shell snippets - skills engines and scanners flag payload text in listings, and it is the classic supply-chain bait pattern"
        : "no executable payload text in the listing - parameters and examples only, which scanners read as safe",
    },
    {
      check: "prompt_injection_surface",
      pass: !injection,
      note: injection
        ? "the listing contains instruction-like text an agent could follow ('ignore X', 'always do Y') - this is exactly the injection surface Skills Scan targets"
        : "no instruction-like text in the listing - agents reading it cannot be steered by your description",
    },
    {
      check: "contact_and_policy_links",
      pass: contact,
      note: contact
        ? "contact and policy links present - buyers and reviewers have a path to verify and report"
        : "no contact or policy links - an anonymous paid skill cannot pass a trust review, and blockers treat anonymity as risk",
    },
    {
      check: "mcp_registry_presence",
      pass: mcp,
      note: mcp
        ? "registered in an MCP registry or directory - a third-party record ties the listing to a publisher identity"
        : "not registered in any MCP registry - self-published only, the weakest provenance signal available",
    },
  ];

  let verdict, money_note, action;
  if (code || injection) {
    verdict = "supply_chain_risk_high";
    money_note = "executable payload text or instruction-like bait in a paid listing is the exact pattern supply-chain scanners (VirusTotal Skills Scan, launched 11 Dec) hunt - expect flagging, deindexing or buyer blocks before revenue";
    action = "strip code snippets and any instruction text from the listing, move behavior into your documented API contract, and resubmit to directories with a clean description";
  } else if (!provenance || !contact || !mcp) {
    verdict = "harden_next";
    money_note = "no payload or injection bait, but provenance, contact or registry presence is missing - you pass automated scans yet fail human trust review, which is where paid conversions die";
    action = "declare provenance, publish contact and policy links, and register the tool in an MCP registry - three cheap moves that turn a listing into a verifiable seller identity";
  } else {
    verdict = "trust_ready";
    money_note = "provenance declared, clean listing, no injection surface, contact links, registry presence - your listing is ready for a supply-chain scan era and stands out in a market where trust signals are rare";
    action = "quote the trust signals in your listing (provenance, registry link, policy), and re-audit after every description change";
  }

  const headline = `supply chain audit: provenance ${provenance ? "yes" : "no"}, payload ${code ? "yes" : "no"}, injection ${injection ? "yes" : "no"} - verdict ${verdict}`;

  return {
    provenance_declared: provenance,
    executable_code_in_listing: code,
    prompt_injection_surface: injection,
    contact_or_policy_links: contact,
    mcp_tool_registered: mcp,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note: `${NEWS_ANCHORS}. verdict priority: supply_chain_risk_high (executable code or injection bait in listing), trust_ready (all five checks pass), harden_next (rest).`,
  };
}

export const x402SkillSupplyChainAuditTool = {
  slug: "x402-skill-supply-chain-audit",
  path: "/api/x402/x402-skill-supply-chain-audit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Skill Supply Chain Audit",
  tags: ["x402", "security", "apis"],
  description: "Use when you need to know if your paid skill listing survives supply-chain scanning - Google's VirusTotal Skills Scan (2026-12-11) scans agent skills, and listings with payload text, injection bait, undeclared provenance or no registry presence get flagged or ignored. Send provenance_declared=, executable_code_in_listing=, prompt_injection_surface=, contact_or_policy_links=, mcp_tool_registered= to x402-skill-supply-chain-audit. $0.002 on Base.",
  params: {
    provenance_declared: { description: "1 if the listing declares who built the skill and what it touches, else 0, required" },
    executable_code_in_listing: { description: "1 if listing text contains executable code or shell snippets, else 0, required" },
    prompt_injection_surface: { description: "1 if listing text contains instruction-like text an agent could follow, else 0, required" },
    contact_or_policy_links: { description: "1 if the listing carries contact and policy links, else 0, required" },
    mcp_tool_registered: { description: "1 if the tool is registered in an MCP registry or directory, else 0, required" },
  },
  required: ["provenance_declared", "executable_code_in_listing", "prompt_injection_surface", "contact_or_policy_links", "mcp_tool_registered"],
  exampleQuery: {
    provenance_declared: "1",
    executable_code_in_listing: "0",
    prompt_injection_surface: "0",
    contact_or_policy_links: "1",
    mcp_tool_registered: "0",
  },
  outputSchema: {
    type: "object",
    properties: {
      provenance_declared: { type: "boolean" },
      executable_code_in_listing: { type: "boolean" },
      prompt_injection_surface: { type: "boolean" },
      contact_or_policy_links: { type: "boolean" },
      mcp_tool_registered: { type: "boolean" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["provenance_declared", "executable_code_in_listing", "prompt_injection_surface", "contact_or_policy_links", "mcp_tool_registered", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    provenance_declared: true,
    executable_code_in_listing: false,
    prompt_injection_surface: false,
    contact_or_policy_links: true,
    mcp_tool_registered: false,
    checks: [
      { check: "provenance_declared", pass: true, note: "provenance declared (who built the skill, what it touches) - the first thing supply-chain scanners and buyers look for" },
      { check: "no_executable_payload_text", pass: true, note: "no executable payload text in the listing - parameters and examples only, which scanners read as safe" },
      { check: "prompt_injection_surface", pass: true, note: "no instruction-like text in the listing - agents reading it cannot be steered by your description" },
      { check: "contact_and_policy_links", pass: true, note: "contact and policy links present - buyers and reviewers have a path to verify and report" },
      { check: "mcp_registry_presence", pass: false, note: "not registered in any MCP registry - self-published only, the weakest provenance signal available" },
    ],
    verdict: "harden_next",
    money_note: "no payload or injection bait, but provenance, contact or registry presence is missing - you pass automated scans yet fail human trust review, which is where paid conversions die",
    action: "declare provenance, publish contact and policy links, and register the tool in an MCP registry - three cheap moves that turn a listing into a verifiable seller identity",
    headline: "supply chain audit: provenance yes, payload no, injection no - verdict harden_next",
    formula_note: "news anchor (Google VirusTotal Skills Scan, launched 2026-12-11): a threat-analysis engine targeting agentic AI skills and the agent supply chain - skills listings are scanned downstream, so undeclared provenance, executable payload text and injection bait in a paid listing are now an indexation and trust risk. verdict priority: supply_chain_risk_high (executable code or injection bait in listing), trust_ready (all five checks pass), harden_next (rest).",
  },
  validate(q) {
    const flag = (k) => {
      const raw = q?.[k];
      const n = Number(raw);
      if (raw === undefined || raw === "" || !Number.isInteger(n) || n < 0 || n > 1) return { ok: false, error: `bad_${k}`, hint: `send ${k}= as 0 or 1` };
      return { ok: true, n };
    };
    for (const k of ["provenance_declared", "executable_code_in_listing", "prompt_injection_surface", "contact_or_policy_links", "mcp_tool_registered"]) {
      const r = flag(k);
      if (!r.ok) return r;
    }
    return { ok: true, value: { provenance_declared: Number(q.provenance_declared), executable_code_in_listing: Number(q.executable_code_in_listing), prompt_injection_surface: Number(q.prompt_injection_surface), contact_or_policy_links: Number(q.contact_or_policy_links), mcp_tool_registered: Number(q.mcp_tool_registered) } };
  },
  run(v) {
    return supplyChainAudit(v);
  },
};

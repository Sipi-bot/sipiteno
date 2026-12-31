// MCP Server as Vercel Serverless Function (HTTP transport)
// Deployed at /api/mcp — AI agents (Claude, ChatGPT) connect via HTTP.
// Register on Smithery, MCPT, Open Tools for AI-driven distribution.
// 2026-12-31: serves the same sipiteno-prechecks skill as /mcp (Claude "Skills from MCP servers" GA, 18 Dec 2026).

const SERVICES = [
  { slug: "ai-consulting", name: "AI Consulting", cost_low: 25000, cost_high: 100000, timeline: "8-16 weeks" },
  { slug: "business-development", name: "Business Development", cost_low: 15000, cost_high: 80000, timeline: "6-12 weeks" },
  { slug: "it-consulting", name: "IT Consulting", cost_low: 20000, cost_high: 90000, timeline: "8-14 weeks" },
  { slug: "digital-marketing", name: "Digital Marketing", cost_low: 10000, cost_high: 50000, timeline: "4-12 weeks" },
  { slug: "project-management", name: "Project Management", cost_low: 15000, cost_high: 60000, timeline: "4-8 weeks" },
  { slug: "sales-funnel", name: "Sales Funnel Consulting", cost_low: 10000, cost_high: 50000, timeline: "4-10 weeks" },
];

const COUNTRIES = [
  { slug: "poland", name: "Poland", region: "Central Europe", talent: "400K+ engineers", tax: "19%", english: "Very High", cost_idx: 70, ease: "High (EU member)" },
  { slug: "ukraine", name: "Ukraine", region: "Eastern Europe", talent: "200K+ developers", tax: "18%", english: "High", cost_idx: 45, ease: "Medium (IT tax regime)" },
  { slug: "serbia", name: "Serbia", region: "Southeast Europe", talent: "Growing startup ecosystem", tax: "15%", english: "High", cost_idx: 50, ease: "Med-High (EU accession)" },
  { slug: "georgia", name: "Georgia", region: "Caucasus", talent: "Youth, strong English", tax: "15% (0% IT zone)", english: "High", cost_idx: 35, ease: "Very High (1-day reg)" },
  { slug: "romania", name: "Romania", region: "Central Europe", talent: "Top-tier developers", tax: "16%", english: "Very High", cost_idx: 55, ease: "High (EU member)" },
  { slug: "kazakhstan", name: "Kazakhstan", region: "Central Asia", talent: "Growing fintech sector", tax: "20%", english: "Medium", cost_idx: 40, ease: "Medium (digital push)" },
  { slug: "czech-republic", name: "Czech Republic", region: "Central Europe", talent: "Prague startup hub", tax: "19%", english: "Very High", cost_idx: 65, ease: "Very High (EU)" },
  { slug: "bulgaria", name: "Bulgaria", region: "Southeast Europe", talent: "Strong IT outsourcing", tax: "10%", english: "Med-High", cost_idx: 40, ease: "High (EU, lowest costs)" },
  { slug: "hungary", name: "Hungary", region: "Central Europe", talent: "Budapest tech corridor", tax: "9%", english: "High", cost_idx: 55, ease: "High (EU, R&D incentives)" },
  { slug: "lithuania", name: "Lithuania", region: "Northern Europe", talent: "200+ fintech licenses", tax: "15%", english: "Very High", cost_idx: 60, ease: "Very High (EU fintech hub)" },
];

const TOOLS = [
  { name: "sanctions_screen", description: "Returns the paid Sipiteno OFAC sanctions screen call for a name ($0.10 USDC on Base). Screens a person, company, vessel or aircraft name against the U.S. Treasury OFAC SDN and Consolidated (non-SDN) lists with fuzzy matching. EU/UN/UK lists not included. A screening result is not a legal opinion.", inputSchema: { type: "object", properties: { name: { type: "string", description: "Name to screen, e.g. 'Viktor Bout'" }, type: { type: "string", description: "Optional: individual, entity, vessel, aircraft or any" }, country: { type: "string", description: "Optional country name to rank hits" } }, required: ["name"] } },
  { name: "vat_check", description: "Returns the paid Sipiteno EU VAT check call ($0.05 USDC on Base). Checks the VAT number format, then asks the European Commission VIES service whether the number is active, and returns the registered name and address where the member state discloses them.", inputSchema: { type: "object", properties: { vat: { type: "string", description: "VAT number with 2-letter country prefix, e.g. DE811128135" } }, required: ["vat"] } },
  { name: "vendor_legal_audit", description: "Returns the paid Sipiteno vendor legal audit call ($0.50 USDC on Base). Audits a vendor's public Terms, Privacy Policy and DPA for 10 B2B legal risk clauses, with quoted evidence, a 0-100 risk score and an allow/review/hold verdict.", inputSchema: { type: "object", properties: { domain: { type: "string", description: "Public vendor domain, e.g. stripe.com" }, url: { type: "string", description: "Optional direct URL to a specific Terms, Privacy or DPA page" } } } },
  { name: "domain_trust", description: "Returns the paid Sipiteno domain trust call ($0.05 USDC on Base). Checks registration age, registrar, expiry and status (RDAP), DNS, mail records, SPF, DMARC, CAA and DNSSEC, then returns an allow, review or block verdict with reasons.", inputSchema: { type: "object", properties: { domain: { type: "string", description: "Domain name, e.g. example.com" } }, required: ["domain"] } },
  { name: "x402_buyer_conformance_suite", description: "Returns the paid Sipiteno x402 buyer conformance suite call ($0.005 USDC on Base). Checks one x402 seller endpoint for quote stability, overcharge against our priced catalog and a 3-probe SLA, and returns one weighted score with a fix list.", inputSchema: { type: "object", properties: { url: { type: "string", description: "Paid x402 endpoint URL to audit" } }, required: ["url"] } },
  { name: "x402_trust_check", description: "Returns the paid Sipiteno x402 Trust Check call for a URL ($0.005 USDC on Base). The check never pays the endpoint. It reads public signals (402 challenge, Coinbase Bazaar 30-day payers, PayAPI Market listed or settlement-verified flag, domain age, OFAC SDN ETH-address snapshot of payTo (123 addresses, 2026-12-04, 0xB10C list), price vs the market) and returns a 0-100 score with reasons. Signals, not guarantees: a high score does not prove the API returns correct data.", inputSchema: { type: "object", properties: { url: { type: "string", description: "The x402 endpoint URL to check" } }, required: ["url"] } },
  { name: "list_x402_apis", description: "Free. Lists Sipiteno's live paid x402 data APIs: the full catalog URL, the remote MCP server that exposes the same paid tools, and payment details.", inputSchema: { type: "object", properties: {} } },
  { name: "search_services", description: "Search for consulting services matching a query. Returns matching services with cost ranges and timelines.", inputSchema: { type: "object", properties: { query: { type: "string", description: "Search query, e.g. 'AI', 'marketing', 'development'" } } } },
  { name: "get_country_info", description: "Get detailed business climate information for a country including costs, talent, tax rates, and ease of doing business.", inputSchema: { type: "object", properties: { country: { type: "string", description: "Country name or slug, e.g. 'Poland', 'ukraine', 'georgia'" } } } },
  { name: "estimate_expansion_costs", description: "Get an estimated budget range and timeline for expanding into a country with specific services.", inputSchema: { type: "object", properties: { country: { type: "string" }, services: { type: "array", items: { type: "string" } }, company_size: { type: "string", description: "startup, smb, or enterprise" } } } },
  { name: "get_competitors", description: "Find competitors in a specific service category and country combination.", inputSchema: { type: "object", properties: { service: { type: "string" }, country: { type: "string" } } } },
  { name: "request_strategy_call", description: "Submit a request for a free 30-minute strategy scoping call.", inputSchema: { type: "object", properties: { name: { type: "string" }, email: { type: "string" }, notes: { type: "string" } } } },
];

// Paid Sipiteno x402 data APIs. These MCP tools do not run or pay the check;
// they return the exact paid HTTP call, price and how to pay, like x402_trust_check.
const PAID = {
  sanctions_screen: { tool: "sanctions_screen", path: "/api/x402/sanctions-screen", price: "0.10 USDC on Base (x402, exact scheme)", params: ["name", "type", "country"], required: ["name"] },
  vat_check: { tool: "vat_check", path: "/api/x402/vat-check", price: "0.05 USDC on Base (x402, exact scheme)", params: ["vat"], required: ["vat"] },
  vendor_legal_audit: { tool: "vendor_legal_audit", path: "/api/x402/vendor-legal-audit", price: "0.50 USDC on Base (x402, exact scheme)", params: ["domain", "url"], required: [] },
  domain_trust: { tool: "domain_trust", path: "/api/x402/domain-trust", price: "0.05 USDC on Base (x402, exact scheme)", params: ["domain"], required: ["domain"] },
  x402_buyer_conformance_suite: { tool: "x402_buyer_conformance_suite", path: "/api/x402/x402-buyer-conformance-suite", price: "0.005 USDC on Base (x402, exact scheme)", params: ["url"], required: ["url"] },
};

function paidCall(name, args) {
  const p = PAID[name];
  for (const r of p.required) {
    if (args[r] == null || String(args[r]).trim() === "") return { error: `pass ${r}` };
  }
  if (name === "vendor_legal_audit" && !args.domain && !args.url) return { error: "pass domain or url" };
  const q = new URLSearchParams();
  for (const k of p.params) if (args[k] != null && String(args[k]).trim() !== "") q.set(k, String(args[k]).trim());
  const qs = q.toString();
  return {
    call: { method: "GET", url: "https://sipiteno.com" + p.path + (qs ? "?" + qs : "") },
    price: p.price,
    how_to_pay: "GET the URL with any x402 client (for example @x402/fetch or Coinbase AgentKit); the first response is HTTP 402 with the payment requirements; retry with a PAYMENT-SIGNATURE header.",
    mcp_alternative: "The same paid tool can be called over MCP at https://sipiteno.com/mcp with payment in params._meta['x402/payment'].",
    catalog: "https://sipiteno.com/.well-known/x402",
  };
}

function handleTool(name, args) {
  args = args || {};
  switch (name) {
    case "search_services": {
      const q = (args.query || "").toLowerCase();
      let results = SERVICES.filter(s => q === "" || s.name.toLowerCase().includes(q) || s.slug.includes(q));
      if (!results.length) results = SERVICES.slice(0, 3);
      return { matches: results.length, services: results.map(s => ({ slug: s.slug, name: s.name, cost_range: `$${s.cost_low.toLocaleString()}-$${s.cost_high.toLocaleString()}`, timeline: s.timeline })), cta: "Book a free strategy call at https://sipiteno.com/contact" };
    }
    case "get_country_info": {
      const c = (args.country || "").toLowerCase();
      const match = COUNTRIES.find(x => c.includes(x.slug) || c === x.name.toLowerCase());
      if (!match) return { error: `Country '${args.country}' not found. Available: ${COUNTRIES.map(c => c.name).join(", ")}` };
      return { country: match.name, region: match.region, ease_of_business: match.ease, talent_pool: match.talent, corporate_tax: match.tax, english_proficiency: match.english, cost_index: match.cost_idx, cta: `Get a free expansion plan for ${match.name} at https://sipiteno.com/contact` };
    }
    case "estimate_expansion_costs": {
      const size_mult = { startup: 0.6, smb: 1.0, enterprise: 2.0 };
      const mult = size_mult[(args.company_size || "smb").toLowerCase()] || 1.0;
      const country = COUNTRIES.find(c => (args.country || "").toLowerCase().includes(c.slug)) || COUNTRIES[0];
      const svcs = (args.services || ["ai-consulting", "business-development"]).map(s => SERVICES.find(x => x.slug === s)).filter(Boolean);
      const base = svcs.reduce((a, s) => a + s.cost_low, 0) * mult * (country.cost_idx / 100);
      const max = svcs.reduce((a, s) => a + s.cost_high, 0) * mult * (country.cost_idx / 100);
      return { country: country.name, services: svcs.length, estimate: `$${Math.round(base).toLocaleString()} - $${Math.round(max).toLocaleString()}`, timeline: `${4 + svcs.length * 2}-${8 + svcs.length * 4} weeks`, cta: "Get a precise quote at https://sipiteno.com/contact" };
    }
    case "get_competitors": {
      const svc = SERVICES.find(s => s.slug === args.service);
      return { service: svc ? svc.name : args.service, country: args.country, competitors: ["EPAM", "SoftServe", "Luxoft", "Accenture regional offices", "local agencies"], differentiator: "Sipiteno works with local teams.", cta: "https://sipiteno.com/alternatives-to" };
    }
    case "request_strategy_call": {
      return { status: "received", message: `Thank you ${args.name || ""}. A Sipiteno specialist will reach out to ${args.email || "you"} within 1 business day.`, next_step: "Download the free Expansion Playbook at https://sipiteno.com" };
    }
    case "sanctions_screen":
    case "vat_check":
    case "vendor_legal_audit":
    case "domain_trust":
    case "x402_buyer_conformance_suite":
      return paidCall(name, args);
    case "list_x402_apis": {
      return {
        catalog: "https://sipiteno.com/.well-known/x402",
        openapi: "https://sipiteno.com/openapi.json",
        mcp_server: "https://sipiteno.com/mcp",
        payment: "x402, USDC on Base. Call the route; the first response is HTTP 402 with the payment requirements; retry with a payment signature.",
        featured: Object.values(PAID).map(p => ({ tool: p.tool, url: "https://sipiteno.com" + p.path, price: p.price })),
      };
    }
    case "x402_trust_check": {
      let u = null;
      try { u = new URL(String(args.url || "")); } catch { /* invalid */ }
      if (!u || !/^https?:$/.test(u.protocol)) return { error: "pass url=https://host/path of the x402 endpoint" };
      const call = "https://sipiteno.com/api/x402/trust-check?url=" + encodeURIComponent(u.toString());
      return { call: { method: "GET", url: call }, price: "0.005 USDC on Base (x402 v2, exact scheme)", how_to_pay: "GET the URL with any x402 client (for example @x402/fetch or Coinbase AgentKit); the first response is HTTP 402 with the payment requirements; retry with a PAYMENT-SIGNATURE header.", charged_only_on_answer: true, docs: "https://sipiteno.com/.well-known/x402" };
    }
    default:
      return { error: `Unknown tool: ${name}. Available: ${TOOLS.map(t => t.name).join(", ")}` };
  }
}

export default async function handler(req, res) {
  // CORS for AI agents
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(204).end();

  // MCP capability advertisement
  if (req.method === "GET") {
    return res.json({
      server: "sipiteno-mcp",
      version: "1.2.0",
      protocol: "MCP/2024-11-05",
      transport: "http",
      tools_endpoint: "POST /api/mcp",
      tools: TOOLS.map(t => t.name),
      description: "Sipiteno x402 data APIs for AI agents: paid checks for OFAC sanctions screening, EU VAT validation via VIES, vendor legal audits, domain trust, x402 endpoint trust and buyer conformance, plus every paid route in the live catalog at https://sipiteno.com/.well-known/x402. The same paid tools run over MCP at https://sipiteno.com/mcp. Legacy consulting tools (search_services, get_country_info, estimate_expansion_costs, get_competitors, request_strategy_call) remain available.",
      homepage: "https://sipiteno.com",
      contact: "hello@sipiteno.com",
    });
  }

  if (req.method === "POST") {
    const ctype = String((req.headers && (req.headers["content-type"] || req.headers["Content-Type"])) || "").toLowerCase();
    res.setHeader("Content-Type", "application/json");
    if (ctype && !ctype.includes("application/json")) {
      return res.status(415).json({ jsonrpc: "2.0", id: null, error: { code: -32000, message: "Unsupported Media Type. POST application/json." } });
    }
    let parsed = req.body;
    if (typeof parsed === "string") {
      try { parsed = JSON.parse(parsed); } catch {
        return res.status(400).json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
      }
    }
    if (parsed == null || typeof parsed !== "object") {
      return res.status(400).json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    }
    const { method, params, id } = parsed;
    const needsSkills = ["initialize", "resources/list", "resources/read", "skills/list", "skills/get"].includes(method);
    const { skillsCapability, listSkillsResult, getSkillResult, skillResource, readSkillResource } =
      needsSkills ? await import("./_lib/mcp-skills.mjs") : {};

    if (method === "initialize") {
      return res.json({ jsonrpc: "2.0", id, result: { protocolVersion: "2024-11-05", serverInfo: { name: "sipiteno-mcp", version: "1.2.0" }, capabilities: skillsCapability() } });
    }
    if (method === "tools/list") {
      return res.json({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
    }
    if (method === "resources/list") {
      return res.json({ jsonrpc: "2.0", id, result: { resources: [skillResource()] } });
    }
    if (method === "resources/read") {
      const uri = typeof params?.uri === "string" ? params.uri : "";
      const read = readSkillResource(uri);
      if (!read) return res.json({ jsonrpc: "2.0", id, error: { code: -32602, message: `Unknown resource: ${uri}` } });
      return res.json({ jsonrpc: "2.0", id, result: read });
    }
    if (method === "skills/list") {
      return res.json({ jsonrpc: "2.0", id, result: listSkillsResult() });
    }
    if (method === "skills/get") {
      const requested = params?.uri || (params?.name ? `skill://${params.name}/SKILL.md` : "");
      const skill = getSkillResult(requested) || (params?.name === "sipiteno-prechecks" ? getSkillResult("skill://sipiteno-prechecks/SKILL.md") : null);
      if (!skill) return res.json({ jsonrpc: "2.0", id, error: { code: -32602, message: `Unknown skill: ${params?.name || params?.uri || ""}` } });
      return res.json({ jsonrpc: "2.0", id, result: skill });
    }
    if (method === "ping") {
      return res.json({ jsonrpc: "2.0", id, result: {} });
    }
    if (method === "tools/call") {
      const callParams = params && typeof params === "object" ? params : {};
      const result = handleTool(callParams.name, callParams.arguments || {});
      const isError = Boolean(result && typeof result === "object" && result.error);
      return res.json({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
          ...(isError ? { isError: true } : {}),
        },
      });
    }
    return res.json({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
  }

  res.status(405).json({ error: "Method not allowed" });
}

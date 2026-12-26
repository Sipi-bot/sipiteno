// Curated vertical MCP slices. /mcp stays the full catalog; each slice is a
// high-signal subset for directories and agents that reject mixed 600+ tool lists.
import {
  PAID,
  SERVER_INFO,
  callPaidTool,
  handleRpc,
  toolList,
} from "../mcp-x402.mjs";
import { skillsCapability } from "./mcp-skills.mjs";
import { vendorRiskDiscovery } from "./mcp-vendor-risk.mjs";

const BY_NAME = Object.fromEntries(PAID.map((p) => [p.name, p]));
const FULL_TOOL_BY_NAME = Object.fromEntries(toolList(false).map((t) => [t.name, t]));

const BANNED_NAME = /(?:^|_)(?:cost|calculator|estimator|forecast|roi|percent|converter|convert|formatter|format|extract_|text_|yaml_json|xml_json|toml_json|csv2json|json2csv|csv_transpose|units|translate|slugify|base64|rot_|uuid_gen|jokes|quotes)(?:_|$)/i;
const BANNED_DESC = /\b(calculator|cost estimator|pricing estimator|text converter|format converter)\b/i;

function sliceTools(names) {
  return names.map((name) => {
    if (!BY_NAME[name]) throw new Error("mcp slice references missing tool " + name);
    if (!FULL_TOOL_BY_NAME[name]) throw new Error("mcp slice tool missing from tools/list " + name);
    if (BANNED_NAME.test(name) || BANNED_DESC.test(FULL_TOOL_BY_NAME[name].description || "")) {
      throw new Error("mcp slice leaked a calculator/converter/utility: " + name);
    }
    return name;
  });
}

export const SLICES = {
  osint: {
    id: "osint",
    path: "/mcp/osint",
    apiPath: "/api/mcp/osint",
    serverInfo: {
      name: "sipiteno-osint-mcp",
      title: "Sipiteno OSINT MCP",
      description: "Public-records and OSINT lookups: domain, DNS, WHOIS, SSL, IP, company, sanctions, VAT, EORI, and IBAN.",
      version: "1.0.0",
      websiteUrl: "https://sipiteno.com",
    },
    instructions: "Focused OSINT MCP. tools/list returns only public-records lookups (domain, DNS, WHOIS, SSL, IP, company, sanctions, VAT, EORI, IBAN). Paid tools use x402 USDC on Base: an unpaid call returns PaymentRequired; retry with _meta[\"x402/payment\"]. Full mixed catalog stays at https://sipiteno.com/mcp. Signals, not guarantees.",
    tools: sliceTools([
      "domain_trust",
      "x402_whois",
      "x402_dns_lookup",
      "x402_ssl_expiry_verdict",
      "lookalike_domain_scan",
      "x402_ip_geo",
      "email_check",
      "x402_email_dns_verdict",
      "company_enrich",
      "uk_officers_psc",
      "sanctions_screen",
      "vat_check",
      "eori_check",
      "iban_check",
      "x402_swift_bic",
      "ens_lookup",
      "x402_github_repo_stats",
      "x402_startup_signal_lookup",
      "grants_search",
      "page_read",
      "web_search",
      "source_search",
      "x402_og_meta",
      "x402_geocode",
      "token_safety",
      "saas_pricing_page_extract",
      "adstxt_audit",
      "mic_lookup",
    ]),
  },
  compliance: {
    id: "compliance",
    path: "/mcp/compliance",
    apiPath: "/api/mcp/compliance",
    serverInfo: {
      name: "sipiteno-compliance-mcp",
      title: "Sipiteno compliance MCP",
      description: "Legal, regulatory, accessibility, privacy, cookie, license, and vendor compliance pre-checks.",
      version: "1.0.0",
      websiteUrl: "https://sipiteno.com",
    },
    instructions: "Focused compliance MCP. tools/list returns only legal, regulatory, accessibility, privacy, cookie, license, and vendor pre-checks. Paid tools use x402 USDC on Base: an unpaid call returns PaymentRequired; retry with _meta[\"x402/payment\"]. Full mixed catalog stays at https://sipiteno.com/mcp. Not legal advice.",
    tools: sliceTools([
      "wcag_page_audit",
      "cookie_consent_audit",
      "npm_license_audit",
      "eori_check",
      "vendor_legal_audit",
      "sanctions_screen",
      "vat_check",
      "iban_check",
      "mydata_precheck",
      "x402_jurisdiction_check",
      "x402_ai_act_disclosure_fit",
      "x402_pii_redact",
      "uk_officers_psc",
      "x402_liability_terms",
      "email_check",
      "domain_trust",
      "company_enrich",
      "lookalike_domain_scan",
      "package_guard",
      "dependency_trust_verdict",
      "x402_tax_rate_check",
      "x402_email_dns_verdict",
      "privacy_policy_gdpr_gap",
      "pypi_license_audit",
      "security_txt_audit",
      "adstxt_audit",
      "fatca_giin_check",
      "mic_lookup",
      "nonprofit_eligibility_check",
    ]),
  },
  legal: {
    id: "legal",
    path: "/mcp/legal",
    apiPath: "/api/mcp/legal",
    serverInfo: {
      name: "sipiteno-legal-mcp",
      title: "Sipiteno legal MCP",
      description: "Contract, ToS, Privacy Policy, DPA, regulatory, and vendor legal pre-checks.",
      version: "1.0.0",
      websiteUrl: "https://sipiteno.com",
    },
    instructions: "Focused legal MCP. tools/list returns only contract, ToS, Privacy Policy, DPA, regulatory, and vendor legal pre-checks, including the 10-clause vendor legal audit. Paid tools use x402 USDC on Base: an unpaid call returns PaymentRequired; retry with _meta[\"x402/payment\"]. Full mixed catalog stays at https://sipiteno.com/mcp. Not legal advice.",
    tools: sliceTools([
      "vendor_legal_audit",
      "cookie_consent_audit",
      "wcag_page_audit",
      "npm_license_audit",
      "x402_liability_terms",
      "x402_jurisdiction_check",
      "x402_ai_act_disclosure_fit",
      "x402_pii_redact",
      "sanctions_screen",
      "vat_check",
      "eori_check",
      "mydata_precheck",
      "iban_check",
      "uk_officers_psc",
      "company_enrich",
      "x402_tax_rate_check",
      "privacy_policy_gdpr_gap",
      "fatca_giin_check",
      "nonprofit_eligibility_check",
    ]),
  },
  security: {
    id: "security",
    path: "/mcp/security",
    apiPath: "/api/mcp/security",
    serverInfo: {
      name: "sipiteno-security-mcp",
      title: "Sipiteno security MCP",
      description: "TLS/SSL, DNS/SPF/DMARC, lookalike domains, HTTP security headers, supply-chain, and exposure checks.",
      version: "1.0.0",
      websiteUrl: "https://sipiteno.com",
    },
    instructions: "Focused security MCP. tools/list returns only TLS/SSL, DNS/SPF/DMARC, lookalike-domain, HTTP security header, supply-chain, and exposure checks. Paid tools use x402 USDC on Base: an unpaid call returns PaymentRequired; retry with _meta[\"x402/payment\"]. Full mixed catalog stays at https://sipiteno.com/mcp. Signals, not guarantees.",
    tools: sliceTools([
      "domain_trust",
      "x402_whois",
      "x402_dns_lookup",
      "x402_ssl_expiry_verdict",
      "lookalike_domain_scan",
      "x402_header_check",
      "x402_email_dns_verdict",
      "email_check",
      "package_guard",
      "dependency_trust_verdict",
      "npm_license_audit",
      "injection_screen",
      "token_safety",
      "tx_guard",
      "sign_or_stop",
      "x402_check_endpoint",
      "x402_payee_binding_check",
      "x402_webhook_verify",
      "x402_pii_redact",
      "x402_ip_geo",
      "sanctions_screen",
      "x402_skill_supply_chain_audit",
      "x402_agent_credential_exposure",
      "x402_github_repo_stats",
      "security_txt_audit",
      "pypi_license_audit",
      "openapi_agent_readiness_audit",
      "adstxt_audit",
    ]),
  },
};

export const SLICE_IDS = Object.keys(SLICES);

const BOUNDS = {
  osint: [15, 35],
  compliance: [15, 30],
  legal: [10, 25],
  security: [15, 30],
};

for (const id of SLICE_IDS) {
  const n = SLICES[id].tools.length;
  const [lo, hi] = BOUNDS[id];
  if (n < lo || n > hi) throw new Error(`mcp slice ${id} has ${n} tools, expected ${lo}-${hi}`);
  SLICES[id].toolSet = new Set(SLICES[id].tools);
}

export function getSlice(id) {
  return SLICES[String(id || "").toLowerCase()] || null;
}

export function sliceToolList(id) {
  const slice = getSlice(id);
  if (!slice) return [];
  return slice.tools.map((name) => FULL_TOOL_BY_NAME[name]);
}

export function sliceDiscovery() {
  return {
    catalog: "https://sipiteno.com/mcp",
    catalog_tools: toolList(false).length,
    catalog_server: SERVER_INFO.name,
    slices: SLICE_IDS.map((id) => {
      const slice = SLICES[id];
      return {
        id,
        name: slice.serverInfo.name,
        title: slice.serverInfo.title,
        description: slice.serverInfo.description,
        url: "https://sipiteno.com" + slice.path,
        api_url: "https://sipiteno.com" + slice.apiPath,
        transport: "streamable-http",
        tool_count: slice.tools.length,
        tools: slice.tools.slice(),
      };
    }).concat([vendorRiskDiscovery()]),
  };
}

const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

export async function handleSliceRpc(msg, deps = {}, sliceId) {
  const slice = getSlice(sliceId);
  if (!slice) return rpcError(msg && msg.id, -32602, `Unknown MCP slice: ${sliceId}`);
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return rpcError(msg && msg.id, -32600, "Invalid Request");
  }
  const isNotification = !("id" in msg);
  if (isNotification) return null;
  const { id, method } = msg;
  const params = msg.params || {};
  switch (method) {
    case "initialize": {
      const base = await handleRpc(msg, deps);
      return {
        jsonrpc: "2.0",
        id,
        result: {
          ...base.result,
          capabilities: skillsCapability(),
          serverInfo: slice.serverInfo,
          instructions: slice.instructions,
        },
      };
    }
    case "tools/list":
      return { jsonrpc: "2.0", id, result: { tools: sliceToolList(slice.id) } };
    case "tools/call": {
      const name = params.name;
      if (!slice.toolSet.has(name)) {
        return rpcError(
          id,
          -32602,
          `Tool ${name} is not on the ${slice.id} MCP surface (${slice.tools.length} tools). Call tools/list on https://sipiteno.com${slice.path}, or use https://sipiteno.com/mcp for the full catalog.`,
        );
      }
      if (!BY_NAME[name]) return rpcError(id, -32602, `Unknown tool: ${name}`);
      try {
        return { jsonrpc: "2.0", id, result: await callPaidTool(name, params.arguments, params._meta, deps) };
      } catch (e) {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify({ error: "tool_failed", charged: false, details: String((e && e.message) || e).slice(0, 200) }) }],
            structuredContent: { error: "tool_failed", charged: false, details: String((e && e.message) || e).slice(0, 200) },
            isError: true,
          },
        };
      }
    }
    default:
      return handleRpc(msg, deps);
  }
}

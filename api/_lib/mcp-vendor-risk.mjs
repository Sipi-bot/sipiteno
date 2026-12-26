// Narrow vendor/counterparty MCP surface at /mcp/vendor-risk.
// Unpaid tools/call returns a free preview. Paid tools settle through the
// existing x402 MCP path when _meta["x402/payment"] is present.
import toolHandler from "../x402/[tool].mjs";
import {
  PAID,
  SERVER_INFO as CATALOG_SERVER,
  SUPPORTED_VERSIONS,
  callPaidTool,
  handleRpc,
  toolList,
} from "../mcp-x402.mjs";
import { skillsCapability } from "./mcp-skills.mjs";
import {
  validatePreclearanceQuery,
  runCounterpartyPreclearance,
} from "./counterparty-preclearance.mjs";

const BY_NAME = Object.fromEntries(PAID.map((p) => [p.name, p]));
const FULL_TOOL_BY_NAME = Object.fromEntries(toolList(false).map((t) => [t.name, t]));

export const VENDOR_RISK_SERVER = {
  name: "sipiteno-vendor-risk-mcp",
  title: "Sipiteno Vendor Risk MCP",
  description: "Vendor and counterparty intelligence: ToS/Privacy/DPA clause risk, counterparty pre-clearance, GDPR privacy gaps, FATCA GIIN, IRS nonprofit EIN, security.txt, and ISO MIC.",
  version: "1.0.0",
  websiteUrl: "https://sipiteno.com/mcp/vendor-risk",
};

export const VENDOR_RISK_INSTRUCTIONS =
  "Vendor-risk MCP. Unpaid tools/call returns a free preview with charged=false. Full results for paid tools: retry with _meta[\"x402/payment\"] (x402 v2 USDC on Base or BSC, payTo 0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85). counterparty_preclearance is preview-only on this endpoint; pay the component tools for full records. Full mixed catalog stays at https://sipiteno.com/mcp. Signals, not legal advice.";

const PAID_UPGRADE =
  " Unpaid tools/call returns a free preview (charged=false). Full result: retry with _meta[\"x402/payment\"] (x402 v2 USDC on Base or BSC).";

const TOOL_SPECS = [
  {
    name: "vendor_legal_audit",
    requiredAny: [["domain"], ["url"]],
    description:
      "Audit a vendor's public Terms, Privacy Policy and DPA before signup or data sharing. Returns discovered policy URLs, 10 B2B clause risks (AI training, auto-renewal, unilateral changes, arbitration, liability cap, deletion, subprocessors, governing law, GDPR/SOC2/DPA, indemnity), quoted evidence, 0-100 risk_score, allow/review/hold verdict, and a SHA-256 policy fingerprint. Sources: the vendor's own public policy pages. Use when an investigator or procurement agent needs contract-risk signals the public-records lists do not cover." + PAID_UPGRADE,
  },
  {
    name: "counterparty_preclearance",
    requiredAny: [["domain"]],
    custom: true,
    description:
      "One structured counterparty verdict for a vendor domain: public ToS/Privacy/DPA risk, domain trust (RDAP + DNS), optional UK Companies House officers/PSC, optional OFAC name screen, and optional IBAN well-formedness. Each check cites its source. Use before onboarding, paying, or contracting a counterparty. Free preview on this endpoint; full component records are the existing paid tools.",
    inputSchema: {
      type: "object",
      properties: {
        domain: { type: "string", description: "Vendor domain, e.g. stripe.com", examples: ["stripe.com"] },
        company_number: { type: "string", description: "Optional UK Companies House number, e.g. 00006400" },
        name: { type: "string", description: "Optional legal name to screen against OFAC SDN/Consolidated lists" },
        iban: { type: "string", description: "Optional IBAN to validate before paying the counterparty" },
        bic: { type: "string", description: "Optional BIC/SWIFT to check against the IBAN" },
      },
      required: ["domain"],
      additionalProperties: false,
    },
  },
  {
    name: "bundle_vendor_onboarding",
    requiredAny: [["domain"]],
    description:
      "Score a vendor domain in one call: domain trust, security.txt, public Terms/Privacy/DPA audit, lookalike domains, cookie consent, and privacy-policy GDPR gaps. Returns a 0-100 risk score, allow/review/hold verdict, and red flags. Unavailable critical checks never produce allow. Sources: vendor site, RDAP/DNS, RFC 9116 security.txt." + PAID_UPGRADE,
  },
  {
    name: "privacy_policy_gdpr_gap",
    requiredAny: [["url"]],
    description:
      "Disclosure-gap check of a published privacy policy. Give a policy URL or a site URL; the policy link is discovered. Returns which GDPR Art. 13/14 and CCPA disclosures are present or missing, quoted evidence, and a 0-100 score. Source: the published policy page. Use when reviewing whether a vendor tells data subjects what the law requires." + PAID_UPGRADE,
  },
  {
    name: "cookie_consent_audit",
    requiredAny: [["url"]],
    description:
      "Pre-consent scan of one public HTML page: first-response cookies, CMP vendor, trackers, Consent Mode, IAB TCF, privacy link, issues, score, and verdict. Source: the live page HTML and response cookies. Use when checking whether a vendor site drops trackers before consent." + PAID_UPGRADE,
  },
  {
    name: "fatca_giin_check",
    requiredAny: [["giin"]],
    description:
      "Validate a counterparty FATCA GIIN and look it up on the IRS monthly FFI list. Returns FFI legal name, country, category, and list snapshot date. Source: IRS FATCA FFI list. Use in bank, fund-admin, and cross-border payment onboarding." + PAID_UPGRADE,
  },
  {
    name: "nonprofit_eligibility_check",
    requiredAny: [["ein"]],
    description:
      "Confirm whether a US EIN is a 501(c)(3) with deductible contributions, and whether it is on the IRS auto-revocation list. Returns org name, location, deductibility, and revocation status. Sources: IRS Exempt Organizations data republished by ProPublica Nonprofit Explorer, plus the IRS auto-revocation snapshot. Use for grant and corporate-giving counterparties." + PAID_UPGRADE,
  },
  {
    name: "security_txt_audit",
    requiredAny: [["domain"]],
    description:
      "Check whether a domain publishes a valid security.txt (RFC 9116). Probes /.well-known/security.txt then /security.txt and returns contacts, expiry, policy, encryption, issues, and a 0-100 score. Source: the domain's published security.txt. Use when scoring vendor security-contact hygiene." + PAID_UPGRADE,
  },
  {
    name: "mic_lookup",
    requiredAny: [["mic"]],
    description:
      "Resolve an ISO 10383 Market Identifier Code to market name, operating MIC, LEI, country, city, and status. Source: published ISO 10383 MIC snapshot. Use when identifying a trading venue or market counterparty." + PAID_UPGRADE,
  },
];

export const VENDOR_RISK_TOOL_NAMES = TOOL_SPECS.map((t) => t.name);
const TOOL_SET = new Set(VENDOR_RISK_TOOL_NAMES);
const SPEC_BY_NAME = Object.fromEntries(TOOL_SPECS.map((t) => [t.name, t]));

if (VENDOR_RISK_TOOL_NAMES.length < 8 || VENDOR_RISK_TOOL_NAMES.length > 12) {
  throw new Error("vendor-risk tool count must be 8-12, got " + VENDOR_RISK_TOOL_NAMES.length);
}
for (const spec of TOOL_SPECS) {
  if (spec.custom) continue;
  if (!BY_NAME[spec.name]) throw new Error("vendor-risk references missing paid tool " + spec.name);
  if (!FULL_TOOL_BY_NAME[spec.name]) throw new Error("vendor-risk tool missing from catalog " + spec.name);
}

export function vendorRiskToolList() {
  return TOOL_SPECS.map((spec) => {
    if (spec.custom) {
      return {
        name: spec.name,
        title: "Sipiteno Counterparty Pre-clearance",
        description: spec.description,
        inputSchema: spec.inputSchema,
        annotations: { title: "Sipiteno Counterparty Pre-clearance", readOnlyHint: true, openWorldHint: true, idempotentHint: true },
      };
    }
    const base = FULL_TOOL_BY_NAME[spec.name];
    return {
      ...base,
      description: spec.description,
      annotations: { ...(base.annotations || {}), title: base.title, readOnlyHint: true, openWorldHint: true, idempotentHint: true },
    };
  });
}

export function vendorRiskDiscovery() {
  return {
    id: "vendor-risk",
    name: VENDOR_RISK_SERVER.name,
    title: VENDOR_RISK_SERVER.title,
    description: VENDOR_RISK_SERVER.description,
    url: "https://sipiteno.com/mcp/vendor-risk",
    api_url: "https://sipiteno.com/api/mcp/vendor-risk",
    docs: "https://sipiteno.com/mcp/vendor-risk",
    transport: "streamable-http",
    tool_count: VENDOR_RISK_TOOL_NAMES.length,
    tools: VENDOR_RISK_TOOL_NAMES.slice(),
    preview: "unpaid tools/call returns a free preview",
  };
}

const rpcError = (id, code, message, data) => ({
  jsonrpc: "2.0",
  id: id ?? null,
  error: data === undefined ? { code, message } : { code, message, data },
});

function textResult(obj, isError) {
  const r = { content: [{ type: "text", text: JSON.stringify(obj) }] };
  if (obj && typeof obj === "object" && !Array.isArray(obj)) r.structuredContent = obj;
  if (isError) r.isError = true;
  return r;
}

function fakeRes() {
  return {
    code: 200, headers: {}, body: undefined,
    status(c) { this.code = c; return this; },
    setHeader(k, v) { this.headers[String(k).toLowerCase()] = v; },
    json(b) { this.body = b; return this; },
    end(b) { if (b !== undefined && this.body === undefined) this.body = b; return this; },
  };
}

function stringify(o) {
  const out = {};
  for (const [k, v] of Object.entries(o || {})) {
    if (k === "tool") continue;
    if (v == null) continue;
    out[k] = typeof v === "object" ? JSON.stringify(v) : String(v);
  }
  return out;
}

function missingRequired(spec, args) {
  if (!spec.requiredAny) return null;
  const ok = spec.requiredAny.some((group) => group.every((k) => String(args[k] ?? "").trim() !== ""));
  if (ok) return null;
  const need = spec.requiredAny.map((g) => g.join("+")).join(" or ");
  return `Missing required argument: ${need}`;
}

async function callPreview(slug, args, deps) {
  const req = {
    method: "GET",
    headers: {},
    query: { ...stringify(args), tool: slug + "-preview" },
  };
  const res = fakeRes();
  await toolHandler(req, res, deps);
  return { code: res.code, body: res.body };
}

function paidMetaPresent(meta) {
  return Boolean(meta && typeof meta === "object" && meta["x402/payment"]);
}

export async function handleVendorRiskRpc(msg, deps = {}) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return rpcError(msg && msg.id, -32600, "Invalid Request");
  }
  if (!("id" in msg)) return null;
  const { id, method } = msg;
  const params = msg.params || {};
  switch (method) {
    case "initialize": {
      const asked = params.protocolVersion;
      const protocolVersion = SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0];
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion,
          capabilities: skillsCapability(),
          serverInfo: VENDOR_RISK_SERVER,
          instructions: VENDOR_RISK_INSTRUCTIONS,
        },
      };
    }
    case "ping":
      return { jsonrpc: "2.0", id, result: {} };
    case "tools/list":
      return { jsonrpc: "2.0", id, result: { tools: vendorRiskToolList() } };
    case "tools/call": {
      const name = params.name;
      if (!name || typeof name !== "string") return rpcError(id, -32602, "Invalid params: name is required");
      if (!TOOL_SET.has(name)) {
        return rpcError(id, -32602, `Tool ${name} is not on the vendor-risk MCP surface (${VENDOR_RISK_TOOL_NAMES.length} tools). Call tools/list on https://sipiteno.com/mcp/vendor-risk.`);
      }
      const args = params.arguments;
      if (args != null && (typeof args !== "object" || Array.isArray(args))) {
        return rpcError(id, -32602, "Invalid params: arguments must be an object");
      }
      const input = args && typeof args === "object" ? args : {};
      const spec = SPEC_BY_NAME[name];
      const missing = missingRequired(spec, input);
      if (missing) return rpcError(id, -32602, missing);

      if (name === "counterparty_preclearance") {
        if (paidMetaPresent(params._meta)) {
          return rpcError(id, -32602, "counterparty_preclearance is preview-only on this endpoint. Pay the component tools (vendor_legal_audit, domain_trust, uk_officers_psc, sanctions_screen, iban_check) for full records.");
        }
        const check = validatePreclearanceQuery(input);
        if (!check.ok) return rpcError(id, -32602, check.error + (check.hint ? ": " + check.hint : ""));
        try {
          const result = await runCounterpartyPreclearance(check.value, deps, { preview: true });
          return { jsonrpc: "2.0", id, result: textResult(result, false) };
        } catch (e) {
          return rpcError(id, -32603, "Internal error", String((e && e.message) || e).slice(0, 200));
        }
      }

      const paid = BY_NAME[name];
      if (!paid) return rpcError(id, -32602, `Unknown tool: ${name}`);

      if (paidMetaPresent(params._meta)) {
        try {
          const result = await callPaidTool(name, input, params._meta, deps);
          if (result && result.isError && result.structuredContent && result.structuredContent.http_status === 400) {
            const err = result.structuredContent.error || "invalid_input";
            const hint = result.structuredContent.hint ? ": " + result.structuredContent.hint : "";
            return rpcError(id, -32602, String(err) + hint);
          }
          return { jsonrpc: "2.0", id, result };
        } catch (e) {
          return rpcError(id, -32603, "Internal error", String((e && e.message) || e).slice(0, 200));
        }
      }

      if (typeof paid.tool.validate === "function") {
        const v = paid.tool.validate(input);
        if (!v.ok) return rpcError(id, -32602, String(v.error || "invalid_input") + (v.hint ? ": " + v.hint : ""));
      }

      try {
        const preview = await callPreview(paid.slug, input, deps);
        if (preview.code === 400) {
          const err = (preview.body && (preview.body.error || preview.body.hint)) || "invalid_input";
          const hint = preview.body && preview.body.hint && preview.body.error ? ": " + preview.body.hint : "";
          return rpcError(id, -32602, String(err) + hint);
        }
        const body = preview.body && typeof preview.body === "object" ? preview.body : { error: "preview_failed", charged: false };
        const failed = preview.code !== 200 || body.ok === false;
        return {
          jsonrpc: "2.0",
          id,
          result: textResult({
            ...body,
            preview: true,
            charged: false,
            tool: name,
            paid_upgrade: {
              note: "Retry this tools/call with _meta[\"x402/payment\"] for the full paid result.",
              http: `https://sipiteno.com${paid.tool.path}`,
              preview_http: `https://sipiteno.com/api/x402/${paid.slug}-preview`,
              payTo: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85",
            },
          }, failed),
        };
      } catch (e) {
        return rpcError(id, -32603, "Internal error", String((e && e.message) || e).slice(0, 200));
      }
    }
    default:
      return handleRpc(msg, deps);
  }
}

export { CATALOG_SERVER };

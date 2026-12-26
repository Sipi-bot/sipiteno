// Vendor-risk MCP surface. Run: node tests-x402/test-mcp-vendor-risk.mjs
import handler from "../api/mcp-vendor-risk.mjs";
import osintHandler from "../api/mcp-osint.mjs";
import { SLICES } from "../api/_lib/mcp-slices.mjs";
import {
  VENDOR_RISK_TOOL_NAMES,
  vendorRiskToolList,
  vendorRiskDiscovery,
} from "../api/_lib/mcp-vendor-risk.mjs";
import { sliceDiscovery } from "../api/_lib/mcp-slices.mjs";

const PAYTO = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;
delete process.env.CDP_API_KEY_ID;
delete process.env.CDP_API_KEY_SECRET;

let passes = 0, fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };

function mkRes() {
  return {
    code: 0, h: {}, body: undefined,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end(b) { if (b !== undefined && this.body === undefined) this.body = b; return this; },
    setHeader(k, v) { this.h[k.toLowerCase()] = v; },
  };
}

const rpc = async (body, deps) => {
  const res = mkRes();
  await handler({ method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body }, res, deps);
  return res;
};

const SAMPLE = {
  vendor_legal_audit: { domain: "example.com" },
  counterparty_preclearance: { domain: "example.com", name: "Example Corp", iban: "GB29NWBK60161331926819" },
  bundle_vendor_onboarding: { domain: "example.com" },
  privacy_policy_gdpr_gap: { url: "https://www.mozilla.org/en-US/privacy/" },
  cookie_consent_audit: { url: "https://www.mozilla.org/" },
  fatca_giin_check: { giin: "09XCEX.00000.LE.826" },
  nonprofit_eligibility_check: { ein: "53-0196605" },
  security_txt_audit: { domain: "example.com" },
  mic_lookup: { mic: "XNYS" },
};

const htmlPage = `<!doctype html><html><head><title>Example</title></head><body>
<a href="/terms">Terms</a><a href="/privacy">Privacy</a>
<p>We may use your data to train AI models. These terms renew automatically. We may change these terms at any time.
Arbitration is required. Liability is limited to fees paid. We delete data on request. We use subprocessors.
Governing law is Delaware. GDPR and a DPA are available. You will indemnify us.</p>
<p>Privacy policy. Data controller Example Inc. Contact privacy@example.com. Purposes of processing.
Lawful basis legitimate interests. Personal data we collect. Third parties. International transfers.
Retention period. Right of access. Right to erasure.</p>
</body></html>`;

function mockFetch(url) {
  const u = String(url);
  if (u.includes("propublica.org")) {
    return Promise.resolve({
      ok: true, status: 200,
      headers: { get: () => "application/json" },
      json: async () => ({ organization: { name: "American National Red Cross", city: "Washington", state: "DC", subsection_code: 3, deductibility_code: 1 } }),
      text: async () => JSON.stringify({ organization: { name: "American National Red Cross", city: "Washington", state: "DC", subsection_code: 3, deductibility_code: 1 } }),
    });
  }
  if (u.includes("rdap.org") || u.includes("dns.google") || u.includes("cloudflare-dns") || u.includes("1.1.1.1")) {
    return Promise.resolve({
      ok: true, status: 200,
      headers: { get: () => "application/json" },
      json: async () => ({ events: [{ eventAction: "registration", eventDate: "1995-08-14T04:00:00Z" }], status: ["active"], nameservers: [{ ldhName: "a.iana-servers.net" }] }),
      text: async () => JSON.stringify({ Status: 0, Answer: [{ data: "example.com." }] }),
    });
  }
  return Promise.resolve({
    ok: true, status: 200,
    headers: { get: (k) => (String(k).toLowerCase() === "content-type" ? "text/html" : null) },
    text: async () => htmlPage,
    json: async () => ({}),
    arrayBuffer: async () => new TextEncoder().encode(htmlPage).buffer,
  });
}

ok(VENDOR_RISK_TOOL_NAMES.length <= 12 && VENDOR_RISK_TOOL_NAMES.length >= 8, "vendor-risk tool count is 8-12, got " + VENDOR_RISK_TOOL_NAMES.length);
ok(VENDOR_RISK_TOOL_NAMES[0] === "vendor_legal_audit", "vendor_legal_audit leads the list");
ok(VENDOR_RISK_TOOL_NAMES[1] === "counterparty_preclearance", "counterparty_preclearance is second");
ok(new Set(VENDOR_RISK_TOOL_NAMES).size === VENDOR_RISK_TOOL_NAMES.length, "tool names are unique");
ok(!VENDOR_RISK_TOOL_NAMES.some((n) => /calculator|percent|converter|whois|ssl|vat_check|x402_dns/.test(n)), "no calculators, converters, or duplicate WHOIS/SSL/VAT tools");
ok(SLICES.osint.tools.length === 28, "/mcp/osint still exposes 28 tools");

const listed = vendorRiskToolList();
ok(listed.length === VENDOR_RISK_TOOL_NAMES.length, "vendorRiskToolList matches names");
for (const t of listed) {
  ok(typeof t.description === "string" && t.description.length >= 80, `${t.name} has a substantive description`);
  ok(t.inputSchema && t.inputSchema.type === "object", `${t.name} has object JSON Schema`);
}

const discovery = sliceDiscovery();
ok(discovery.slices.some((s) => s.id === "vendor-risk" && s.tool_count === VENDOR_RISK_TOOL_NAMES.length), "slice discovery includes vendor-risk");
ok(vendorRiskDiscovery().url === "https://sipiteno.com/mcp/vendor-risk", "vendor-risk discovery URL");

let r = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } });
ok(r.code === 200 && r.body.result.serverInfo.name === "sipiteno-vendor-risk-mcp", "initialize returns vendor-risk serverInfo");
ok(r.body.result.serverInfo.name !== "sipiteno-osint-mcp", "initialize is not the osint slice");

r = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" });
const names = r.body.result.tools.map((t) => t.name);
ok(names.length <= 12, "tools/list count <= 12, got " + names.length);
ok(names.join(",") === VENDOR_RISK_TOOL_NAMES.join(","), "tools/list returns exactly the curated names");
ok(!names.includes("list_tools_pricing") && !names.includes("x402_whois") && !names.includes("vat_check"), "tools/list excludes catalog pricing, WHOIS, and VAT");

r = await rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "vendor_legal_audit", arguments: {} } });
ok(r.body.error && r.body.error.code === -32602, "missing vendor_legal_audit input fails closed with JSON-RPC -32602");

r = await rpc({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "fatca_giin_check", arguments: { giin: "nope" } } });
ok(r.body.error && r.body.error.code === -32602, "invalid GIIN fails closed with JSON-RPC -32602");

r = await rpc({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "counterparty_preclearance", arguments: {} } });
ok(r.body.error && r.body.error.code === -32602, "missing bundle domain fails closed");

r = await rpc({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "x402_percent", arguments: { value: 1, percent: 2 } } });
ok(r.body.error && r.body.error.code === -32602, "calculator tool is rejected fail-closed");

r = await rpc({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "nope", arguments: {} } });
ok(r.body.error && r.body.error.code === -32602, "unknown tool is rejected fail-closed");

r = await rpc({ jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "iban_check", arguments: { iban: "GB29NWBK60161331926819" } } });
ok(r.body.error && r.body.error.code === -32602, "out-of-slice iban_check is rejected (IBAN lives inside the bundle)");

const deps = {
  fetch: mockFetch,
  lookup: async () => [{ address: "1.1.1.1", family: 4 }],
};
for (const name of VENDOR_RISK_TOOL_NAMES) {
  r = await rpc({ jsonrpc: "2.0", id: 10, method: "tools/call", params: { name, arguments: SAMPLE[name] } }, deps);
  const out = r.body.result;
  const sc = out && out.structuredContent;
  const previewOk = r.body.error == null && out && sc && sc.charged === false && (sc.preview === true || name === "counterparty_preclearance");
  const not402 = !(sc && sc.x402Version === 2 && sc.accepts);
  ok(previewOk && not402, `${name} unpaid tools/call returns a free preview, not PaymentRequired`);
}

r = await rpc({ jsonrpc: "2.0", id: 11, method: "tools/call", params: { name: "mic_lookup", arguments: { mic: "XNYS" } } }, deps);
ok(r.body.result && r.body.result.structuredContent && r.body.result.structuredContent.preview === true, "mic_lookup preview flag is set");
ok(r.body.result.structuredContent.paid_upgrade && r.body.result.structuredContent.paid_upgrade.payTo === PAYTO, "mic_lookup preview names the existing payTo");

r = await rpc({ jsonrpc: "2.0", id: 12, method: "tools/call", params: { name: "counterparty_preclearance", arguments: SAMPLE.counterparty_preclearance } }, deps);
const bundle = r.body.result && r.body.result.structuredContent;
ok(bundle && bundle.verdict && bundle.checks && bundle.checks.vendor_legal && bundle.sources && bundle.sources.length >= 3, "bundle returns verdict, cited checks, and sources");
ok(bundle && bundle.checks.iban && bundle.checks.iban.status !== undefined, "bundle includes IBAN check when IBAN is given");
ok(bundle && bundle.paid_upgrade && bundle.paid_upgrade.payTo === PAYTO, "bundle names existing x402 payTo for component upgrades");
ok(bundle && Array.isArray(bundle.next_steps) && bundle.next_steps[0] && bundle.next_steps[0].label === "third-party, not Sipiteno", "bundle suggests the labelled third-party Kristo seller check");
ok(bundle && /referral share/i.test(String(bundle.next_steps[0].disclosure || "")), "bundle next step discloses the Sipiteno referral share");
ok(bundle && !((bundle.red_flags || []).includes("vendor_legal_hold") && /preview_only/i.test(String(bundle.checks.vendor_legal.result && bundle.checks.vendor_legal.result.verdict || ""))), "preview-only legal summary does not force a hold verdict");

r = await rpc({
  jsonrpc: "2.0", id: 13, method: "tools/call",
  params: { name: "counterparty_preclearance", arguments: SAMPLE.counterparty_preclearance, _meta: { "x402/payment": { fake: true } } },
}, deps);
ok(r.body.error && r.body.error.code === -32602 && /preview-only/.test(r.body.error.message), "paid meta on preview-only bundle fails closed");

r = await rpc({ jsonrpc: "2.0", id: 14, method: "tools/call", params: { name: "iban_check", arguments: {} } });
ok(r.body.error && r.body.error.code === -32602, "bad tools/call still JSON-RPC");

let get = mkRes();
await handler({ method: "GET", headers: { accept: "text/html" } }, get);
ok(get.code === 200 && String(get.body).includes("Vendor Risk MCP") && String(get.body).includes("vendor_legal_audit"), "GET /mcp/vendor-risk serves human docs");

get = mkRes();
await handler({ method: "GET", headers: { accept: "application/json" } }, get);
ok(get.code === 200 && get.body && get.body.endpoint === "https://sipiteno.com/mcp/vendor-risk", "GET with JSON accept returns endpoint metadata");

let opt = mkRes();
await handler({ method: "OPTIONS", headers: {} }, opt);
ok(opt.code === 204, "OPTIONS CORS");

let osint = mkRes();
await osintHandler({ method: "POST", headers: { "content-type": "application/json" }, body: { jsonrpc: "2.0", id: 20, method: "tools/list" } }, osint);
ok(osint.body.result.tools.length === 28, "/mcp/osint tools/list remains 28");

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);

import { configuredPayTo } from "./pay-to.mjs";
export const VENDOR_RISK_DOCS_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sipiteno Vendor Risk MCP — /mcp/vendor-risk</title>
<meta name="description" content="Narrow remote MCP for vendor and counterparty intelligence: ToS/Privacy/DPA clause risk, counterparty pre-clearance, GDPR privacy gaps, FATCA GIIN, IRS nonprofit EIN, security.txt, ISO MIC.">
<link rel="canonical" href="https://sipiteno.com/mcp/vendor-risk">
<style>
:root{--ink:#111827;--mut:#4b5563;--line:#e5e7eb;--bg:#fff;--card:#f9fafb;--acc:#1d4ed8}
*{box-sizing:border-box}body{margin:0;font:16px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:var(--ink);background:var(--bg)}
main{max-width:880px;margin:0 auto;padding:2rem 1.25rem 4rem}
nav{font-size:.9rem;margin-bottom:1.5rem;color:var(--mut)}nav a{color:var(--acc);text-decoration:none}
h1{font-size:1.85rem;line-height:1.25;margin:.2rem 0 1rem}h2{font-size:1.25rem;margin:2rem 0 .7rem}
p.lead{color:var(--mut)}
.table-wrap{overflow-x:auto;margin:1rem 0}
table{border-collapse:collapse;width:100%;font-size:.92rem}
th,td{border:1px solid var(--line);padding:.55rem .65rem;text-align:left;vertical-align:top;overflow-wrap:anywhere}
th{background:var(--card)}
th:first-child,td:first-child{width:34%}
pre{background:#111827;color:#f9fafb;padding:1rem;border-radius:.5rem;overflow-x:auto;font-size:.84rem;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}
code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.9em;overflow-wrap:anywhere}
footer{margin-top:3rem;padding-top:1.25rem;border-top:1px solid var(--line);font-size:.88rem;color:var(--mut)}
</style>
</head>
<body>
<main>
<nav><a href="/">Sipiteno</a> › Vendor Risk MCP</nav>
<h1>Vendor Risk MCP</h1>
<p class="lead">Remote MCP at <code>https://sipiteno.com/mcp/vendor-risk</code>. Nine tools for vendor and counterparty intelligence. Unpaid <code>tools/call</code> returns a free preview. Full results use the existing x402 rails (USDC on Base or BSC). Not legal advice.</p>
<p>The mixed catalog stays at <a href="/mcp">/mcp</a>. The OSINT slice stays at <a href="/mcp/osint">/mcp/osint</a>.</p>

<h2>Connect</h2>
<pre>{
  "mcpServers": {
    "sipiteno-vendor-risk": {
      "url": "https://sipiteno.com/mcp/vendor-risk"
    }
  }
}</pre>

<h2>Tools</h2>
<div class="table-wrap"><table>
<thead><tr><th>Tool</th><th>What it returns</th></tr></thead>
<tbody>
<tr><td><code>vendor_legal_audit</code></td><td>10-clause ToS / Privacy / DPA risk from the vendor's public pages, with quoted evidence on the paid call.</td></tr>
<tr><td><code>counterparty_preclearance</code></td><td>One verdict combining legal-terms risk, domain trust, optional UK officers/PSC, OFAC name screen, and IBAN when given. Each check cites its source.</td></tr>
<tr><td><code>bundle_vendor_onboarding</code></td><td>Vendor-domain score: domain trust, security.txt, legal audit, lookalikes, cookies, GDPR privacy gaps.</td></tr>
<tr><td><code>privacy_policy_gdpr_gap</code></td><td>GDPR Art. 13/14 and CCPA disclosure gaps in a published privacy policy, with quoted evidence.</td></tr>
<tr><td><code>cookie_consent_audit</code></td><td>Pre-consent cookies, CMP, and trackers on one public HTML page.</td></tr>
<tr><td><code>fatca_giin_check</code></td><td>FATCA GIIN format plus IRS monthly FFI list lookup (name, country, snapshot date).</td></tr>
<tr><td><code>nonprofit_eligibility_check</code></td><td>US EIN against IRS EO data republished by ProPublica, plus auto-revocation status.</td></tr>
<tr><td><code>security_txt_audit</code></td><td>RFC 9116 security.txt presence, contacts, expiry, and score.</td></tr>
<tr><td><code>mic_lookup</code></td><td>ISO 10383 MIC to market name, LEI, country, and status from the published ISO snapshot.</td></tr>
</tbody>
</table></div>

<h2>Example: initialize</h2>
<pre>curl -sS https://sipiteno.com/mcp/vendor-risk \\
  -H 'content-type: application/json' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"docs","version":"1"}}}'</pre>

<h2>Example: tools/list</h2>
<pre>curl -sS https://sipiteno.com/mcp/vendor-risk \\
  -H 'content-type: application/json' \\
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'</pre>

<h2>Example: free preview tools/call</h2>
<pre>curl -sS https://sipiteno.com/mcp/vendor-risk \\
  -H 'content-type: application/json' \\
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"vendor_legal_audit","arguments":{"domain":"stripe.com"}}}'</pre>
<pre>curl -sS https://sipiteno.com/mcp/vendor-risk \\
  -H 'content-type: application/json' \\
  -d '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"counterparty_preclearance","arguments":{"domain":"stripe.com","name":"Stripe","iban":"GB29NWBK60161331926819"}}}'</pre>
<pre>curl -sS https://sipiteno.com/mcp/vendor-risk \\
  -H 'content-type: application/json' \\
  -d '{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"fatca_giin_check","arguments":{"giin":"09XCEX.00000.LE.826"}}}'</pre>

<h2>Paid upgrade</h2>
<p>Unpaid calls never charge. To buy the full result for an existing paid tool, retry the same <code>tools/call</code> with <code>params._meta["x402/payment"]</code>. Payee: <code>${configuredPayTo()}</code> (USDC on Base or BSC). <code>counterparty_preclearance</code> is preview-only on this endpoint; pay the component tools for full records.</p>

<h2>Errors</h2>
<p>Bad input fails closed with a JSON-RPC error (<code>-32602</code>). Unknown tools are rejected. Discovery: <a href="/.well-known/mcp.json">/.well-known/mcp.json</a>.</p>
<footer>Operated by Sipiteno Ltd. Contact: <a href="mailto:sales@sipiteno.com">sales@sipiteno.com</a>.<div style="margin-top:12px;text-align:center"><a href="https://findesse.com/p/sipiteno"><img src="https://findesse.com/badge/sipiteno.svg" alt="Sipiteno on findesse" height="40"></a></div></footer>
</main>
</body>
</html>
`;

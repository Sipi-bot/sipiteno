// sync-well-known-paid.mjs (SWE, 16 Dec 2026, QA item a): both well-known discovery files list
// exactly the PAID tool set (scripts/seo-facts.mjs): /.well-known/x402 lacked the paid catalog
// tool /api/x402 and listed the free x402-feedback; /.well-known/x402.json was a stale 352 subset.
// Idempotent. Writes pretty JSON in the file's existing 2-space format.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { PAID } from "../api/mcp-x402.mjs";
import { applyDiscoveryFacilitator } from "../api/_lib/x402-paid.mjs";

const paidPaths = PAID.map((p) => p.tool.path || `/api/x402/${p.slug}`);
const paidSet = new Set(paidPaths);
const bySlug = new Map(PAID.map((p) => [p.tool.path || `/api/x402/${p.slug}`, p]));
const PAY_TO = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";

function catalogEntry(p) {
  const t = p.tool;
  const path = t.path || "/api/x402";
  // 19 Dec: two rails - Base USDC (6 decimals) + Binance-Peg USDC on BSC
  // (18 decimals, Permit2, PayAI facilitator) for the TermiX buyer network.
  // Base verify/settle defaults to PayAI; X402_BASE_FACILITATOR=cdp switches Base to CDP.
  const accepts = [
    { scheme: "exact", network: "eip155:8453", amount: String(t.priceAtomic), asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: PAY_TO, maxTimeoutSeconds: 60, extra: { name: "USD Coin", version: "2" } },
    { scheme: "exact", network: "eip155:56", amount: String(BigInt(t.priceAtomic) * 1000000000000n), asset: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", payTo: PAY_TO, maxTimeoutSeconds: 300, extra: { assetTransferMethod: "permit2" } },
  ];
  return {
    url: `https://sipiteno.com${path}`,
    description: String(t.description || ""),
    methods: [p.method || t.method || "GET"],
    category: "Catalog",
    path,
    method: p.method || t.method || "GET",
    priceUsdc: Number(t.priceAtomic) / 1e6,
    accepts,
    output: "application/json",
    network: "eip155:8453",
    x402Version: 2,
  };
}

const known = new Map();
for (const f of ["public/.well-known/x402", "public/.well-known/x402.json"]) {
  if (!existsSync(f)) continue;
  for (const r of JSON.parse(readFileSync(f, "utf8")).resources || []) if (!known.has(r.path || r.url.replace("https://sipiteno.com", ""))) known.set(r.path || r.url.replace("https://sipiteno.com", ""), r);
}

for (const f of ["public/.well-known/x402", "public/.well-known/x402.json"]) {
  if (!existsSync(f)) { console.log(`skip missing ${f}`); continue; }
  const raw = readFileSync(f, "utf8");
  const d = JSON.parse(raw);
  const out = [];
  const pathOf = (r) => r.path || r.url.replace("https://sipiteno.com", "");
  // Keep the file's existing order for paid entries, then append the missing paid tools.
  const order = [];
  for (const r of d.resources || []) { const pth = pathOf(r); if (paidSet.has(pth) && !order.includes(pth)) order.push(pth); }
  for (const pth of paidPaths) if (!order.includes(pth)) order.push(pth);
  for (const path of order) {
    let have = (d.resources || []).find((r) => (r.path || r.url.replace("https://sipiteno.com", "")) === path) || known.get(path);
    if (have) {
      // Refresh protocol fields from the live tool source: descriptions (B5 Use-when),
      // price, accepts and methods change in the modules; the merge previously kept
      // stale copies forever, so the manifest drifted from the code.
      const p = bySlug.get(path);
      if (p) {
        const fresh = catalogEntry(p);
        have = { ...have, description: fresh.description, accepts: fresh.accepts, priceUsdc: fresh.priceUsdc, methods: fresh.methods, method: fresh.method, x402Version: fresh.x402Version, category: (known.get(path) || {}).category || have.category || fresh.category };
      }
      out.push(have);
    } else if (bySlug.has(path)) out.push(catalogEntry(bySlug.get(path)));
  }
  const before = (d.resources || []).length;
  d.resources = out;

  // services[] is a second list in the same files (was a stale 352 / 351 subset). Make it the paid set too.
  if (Array.isArray(d.services)) {
    const svcBefore = d.services.length;
    const pool = new Map();
    for (const ff of ["public/.well-known/x402", "public/.well-known/x402.json"]) {
      if (!existsSync(ff)) continue;
      for (const sv of JSON.parse(readFileSync(ff, "utf8")).services || []) if (!pool.has(sv.endpoint)) pool.set(sv.endpoint, sv);
    }
    const svcPath = (sv) => String(sv.endpoint || "").replace("https://sipiteno.com", "");
    const svcOut = [];
    const seen = new Set();
    for (const sv of d.services) { const pth = svcPath(sv); if (paidSet.has(pth) && !seen.has(pth)) { const p = bySlug.get(pth); if (p) { sv.description = String(p.tool.description || ""); sv.price_atomic = Number(p.tool.priceAtomic); sv.price_usdc = (Number(p.tool.priceAtomic) / 1e6).toFixed(3).replace(/0+$/, "").replace(/\.$/, ""); sv.method = p.method || p.tool.method || "GET"; } svcOut.push(sv); seen.add(pth); } }
    for (const pth of paidPaths) {
      if (seen.has(pth)) continue;
      const url = `https://sipiteno.com${pth}`;
      const have = pool.get(url);
      if (have) { svcOut.push(have); seen.add(pth); continue; }
      const p = bySlug.get(pth);
      if (!p) continue;
      const t = p.tool;
      const entry = {
        id: `sipiteno.${p.slug}`,
        name: p.slug,
        description: String(t.description || ""),
        endpoint: url,
        method: p.method || t.method || "GET",
        price_atomic: Number(t.priceAtomic),
        price_usdc: (Number(t.priceAtomic) / 1e6).toFixed(3).replace(/0+$/, "").replace(/\.$/, ""),
        network: "base",
        network_id: "eip155:8453",
        asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
        category: (t.tags || []).find((x) => x !== "x402") || "x402",
        tags: t.tags || ["x402"],
        owner_url: "https://sipiteno.com",
      };
      if (pth !== "/api/x402") entry.preview = `${url}-preview`;
      svcOut.push(entry);
      seen.add(pth);
    }
    d.services = svcOut;
    console.log(`well-known ${f}: services ${svcBefore} -> ${svcOut.length}`);
  }
  // API quality audit 27 Dec 2026: both discovery files must carry the same
  // top-level pointers; x402.json was missing mcp/openapi/x402/accepts/repository.
  d.mcp = d.mcp || "https://sipiteno.com/api/mcp-x402";
  d.openapi = d.openapi || "https://sipiteno.com/openapi.json";
  d.x402 = d.x402 || "2";
  d.accepts = d.accepts || [{ scheme: "exact", network: "eip155:8453", version: "2", asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: PAY_TO }];
  d.repository = d.repository || "github.com/Sipi-bot/sipiteno-x402";
  d.generated_at = new Date().toISOString();
  d.payment_protocols = ["x402_v2", "mpp"];
  d.mpp = { scheme: "Payment", method: "tempo", network: "tempo:4217" };
  d.attribution = {
    supported: true,
    headers: ["X-PaidByBots-Ref", "X-Sipi-Referral"],
    spec: "https://paidbybots.com/attribution-spec",
    signed_receipt_spec: "https://paidbybots.com/attribution-spec",
    echo: "Unpaid 402 echoes sanitized values in response headers and body.attribution; paid success logs the referrer and may return a signed receipt.",
  };
  applyDiscoveryFacilitator(d, process.env);
  const next = JSON.stringify(d, null, 2) + (raw.endsWith("\n") ? "\n" : "");
  if (next !== raw) writeFileSync(f, next);
  const extra = out.filter((r) => !paidSet.has(r.path || r.url.replace("https://sipiteno.com", ""))).length;
  console.log(`well-known ${f}: resources ${before} -> ${out.length} (paid set ${paidSet.size}, non-paid left ${extra})`);
}

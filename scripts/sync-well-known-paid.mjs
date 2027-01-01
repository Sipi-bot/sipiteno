import { configuredPayTo } from "../api/_lib/pay-to.mjs";
// Both well-known discovery files list exactly the PAID registry.
// Canonical rewrite: resources and services are generated from the same tool
// objects, so category, tags, preview, method and price cannot drift apart.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { PAID } from "../api/mcp-x402.mjs";
import { applyDiscoveryFacilitator, CELO_CHAIN, USDC_CELO, celoRailEnabled } from "../api/_lib/x402-paid.mjs";
import { discoveryFor } from "../api/_lib/x402-discovery-meta.mjs";

const PAY_TO = configuredPayTo();
const ASSET_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const ASSET_BSC = "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d";

function priceUsdc(tool) {
  // Exact decimal string from atomic units. Number division plus toFixed(3)
  // truncated sub-mill prices and disagreed with accepts amount.
  const atomic = String(tool.priceAtomic).padStart(7, "0");
  const whole = atomic.slice(0, -6);
  const frac = atomic.slice(-6).replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole;
}

function acceptsFor(tool) {
  return [
    {
      scheme: "exact",
      network: "eip155:8453",
      amount: String(tool.priceAtomic),
      asset: ASSET_BASE,
      payTo: PAY_TO,
      maxTimeoutSeconds: 60,
      extra: { name: "USD Coin", version: "2" },
    },
    {
      scheme: "exact",
      network: "eip155:56",
      amount: String(BigInt(tool.priceAtomic) * 1000000000000n),
      asset: ASSET_BSC,
      payTo: PAY_TO,
      maxTimeoutSeconds: 300,
      extra: { assetTransferMethod: "permit2" },
    },
    // Celo rail mirrors the middleware gating exactly: advertised only when
    // X402_CELO_API_KEY is set at BUILD time, so manifest accepts == live 402
    // accepts. Native USDC on eip155:42220, 6 decimals, EIP-3009.
    ...(celoRailEnabled(process.env)
      ? [
          {
            scheme: "exact",
            network: CELO_CHAIN,
            amount: String(tool.priceAtomic),
            asset: USDC_CELO,
            payTo: PAY_TO,
            maxTimeoutSeconds: 300,
            extra: { name: "USDC", version: "2" },
          },
        ]
      : []),
  ];
}

function previewFor(path) {
  if (path === "/api/x402/subject-line-length-preview") return "https://sipiteno.com/api/x402/subject-line-length-free-preview";
  return path === "/api/x402" ? "https://sipiteno.com/api/x402-preview" : `https://sipiteno.com${path}-preview`;
}

function resourceEntry(p) {
  const t = p.tool;
  const path = t.path || `/api/x402/${p.slug}`;
  const disc = discoveryFor(t);
  const method = p.method || t.method || "GET";
  return {
    url: `https://sipiteno.com${path}`,
    description: String(t.description || ""),
    methods: [method],
    category: disc.category,
    tags: disc.tags,
    serviceName: disc.serviceName,
    path,
    method,
    priceUsdc: Number(priceUsdc(t)),
    price_usdc: priceUsdc(t),
    preview: previewFor(path),
    // Store Check's own handler advertises 60 seconds on Celo; other tools use 300.
    accepts: acceptsFor(t).map((a) =>
      path === "/api/x402-store-check" && a.network === CELO_CHAIN ? { ...a, maxTimeoutSeconds: 60 } : a),
    output: "application/json",
    network: "eip155:8453",
    asset: ASSET_BASE,
    owner_url: "https://sipiteno.com",
    x402Version: 2,
  };
}

function serviceEntry(p) {
  const t = p.tool;
  const path = t.path || `/api/x402/${p.slug}`;
  const disc = discoveryFor(t);
  return {
    id: `sipiteno.${p.slug}`,
    name: p.slug,
    serviceName: disc.serviceName,
    description: String(t.description || ""),
    endpoint: `https://sipiteno.com${path}`,
    method: p.method || t.method || "GET",
    price_atomic: Number(t.priceAtomic),
    price_usdc: priceUsdc(t),
    network: "base",
    network_id: "eip155:8453",
    asset: ASSET_BASE,
    category: disc.category,
    tags: disc.tags,
    preview: previewFor(path),
    owner_url: "https://sipiteno.com",
  };
}

const resources = PAID.map(resourceEntry);
const services = PAID.map(serviceEntry);

for (const f of ["public/.well-known/x402", "public/.well-known/x402.json"]) {
  if (!existsSync(f)) {
    console.log(`skip missing ${f}`);
    continue;
  }
  const raw = readFileSync(f, "utf8");
  const d = JSON.parse(raw);
  const beforeResources = (d.resources || []).length;
  const beforeServices = (d.services || []).length;
  d.resources = resources;
  d.services = services;
  d.mcp = "https://sipiteno.com/api/mcp-x402";
  d.openapi = "https://sipiteno.com/openapi.json";
  d.x402 = "2";
  d.accepts = [
    {
      scheme: "exact",
      network: "eip155:8453",
      version: "2",
      asset: ASSET_BASE,
      payTo: PAY_TO,
    },
  ];
  if ("payTo" in d) d.payTo = PAY_TO;
  if ("pay_to" in d) d.pay_to = PAY_TO;
  d.repository = d.repository || "github.com/Sipi-bot/sipiteno-x402";
  d.generated_at = new Date().toISOString();
  d.payment_protocols = ["x402_v2", "mpp"];
  d.mpp = { scheme: "Payment", method: "tempo", network: "tempo:4217" };
  d.attribution = {
    supported: true,
    headers: ["X-PaidByBots-Ref", "X-Sipi-Referral"],
    spec: "https://paidbybots.com/attribution-spec",
    signed_receipt_spec: "https://paidbybots.com/attribution-spec",
    echo: "Unpaid 402 echoes sanitized values in response headers and body.attribution; paid success logs the referrer. Signed receipts are spec only today and are not returned live.",
  };
  applyDiscoveryFacilitator(d, process.env);
  const next = JSON.stringify(d, null, 2) + "\n";
  if (next !== raw) writeFileSync(f, next);
  console.log(
    `well-known ${f}: resources ${beforeResources} -> ${resources.length}, services ${beforeServices} -> ${services.length}`,
  );
}

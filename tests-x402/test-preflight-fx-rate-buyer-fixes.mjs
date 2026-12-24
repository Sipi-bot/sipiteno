// Repeat-buyer fixes for /api/x402/preflight and /api/x402/fx-rate.
// Run: node tests-x402/test-preflight-fx-rate-buyer-fixes.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  analyse402,
  bazaarLookup,
  decide,
  hasMppChallenge,
  normaliseAccept,
  preflightTool,
  BAZAAR_TIMEOUT_MS,
} from "../api/_lib/x402tools/preflight.mjs";
import { fxRateTool } from "../api/_lib/x402tools/fx-rate.mjs";
import { PAID, toolList } from "../api/mcp-x402.mjs";

let passes = 0, fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };

const BSC_USDC = "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d";
const PAY_TO = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";

// --- BSC USDC parsing (eip155:56, 18 decimals) ---
{
  const v2 = normaliseAccept({
    scheme: "exact",
    network: "eip155:56",
    amount: "5000000000000000",
    asset: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d",
    payTo: PAY_TO,
  });
  ok(v2.asset_is_usdc === true && v2.price_usd === 0.005 && v2.network === "eip155:56", "BSC USDC v2 amount uses 18 decimals -> $0.005");
  const v1 = normaliseAccept({
    scheme: "exact",
    network: "bsc",
    maxAmountRequired: "2000000000000000",
    asset: BSC_USDC,
    payTo: PAY_TO,
  });
  ok(v1.network === "eip155:56" && v1.asset_is_usdc && v1.price_usd === 0.002, "v1 network alias bsc maps to eip155:56 with 18-decimal price");
  const fake = normaliseAccept({
    network: "eip155:56",
    amount: "5000000000000000",
    asset: "0x0000000000000000000000000000000000000001",
    payTo: PAY_TO,
  });
  ok(!fake.asset_is_usdc && fake.price_usd === null, "unknown BSC token is not treated as USDC");
  const base = normaliseAccept({
    network: "eip155:8453",
    amount: "5000",
    asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    payTo: PAY_TO,
  });
  ok(base.asset_is_usdc && base.price_usd === 0.005, "Base USDC still uses 6 decimals");
}

// --- MPP Tempo WWW-Authenticate: Payment ---
{
  const tempo = 'Payment id="abc", realm="sipiteno.com", method="tempo", intent="charge", request="e30"';
  ok(hasMppChallenge(tempo) === true, "MPP Tempo Payment challenge is recognised");
  ok(hasMppChallenge('Payment method="mpp"') === true, "MPP method=mpp is recognised");
  const x402Blob = "Payment " + Buffer.from(JSON.stringify({ x402Version: 2, accepts: [] })).toString("base64");
  ok(hasMppChallenge(x402Blob) === false, "x402 WWW-Authenticate Payment base64 blob is not treated as MPP");
  const hybrid = analyse402({
    status: 402,
    headers: {
      "payment-required": Buffer.from(JSON.stringify({
        x402Version: 2,
        accepts: [{ network: "eip155:8453", amount: "5000", asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", payTo: PAY_TO }],
        resource: { url: "https://sipiteno.com/api/x402/fx-rate" },
      })).toString("base64"),
      "www-authenticate": tempo,
    },
    bodyText: JSON.stringify({
      x402Version: 2,
      accepts: [{ network: "eip155:8453", amount: "5000", asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", payTo: PAY_TO }],
      resource: { serviceName: "Sipiteno FX Rate (ECB)" },
    }),
  });
  ok(hybrid.has_mpp_challenge === true, "hybrid x402+MPP 402 sets has_mpp_challenge");
  ok(hybrid.service_name === "Sipiteno FX Rate (ECB)", "service_name falls back to body resource.serviceName when header omits it");
  ok(!hybrid.flags.includes("402_without_x402_challenge"), "hybrid challenge is not flagged as missing");
  const mppOnly = analyse402({
    status: 402,
    headers: { "www-authenticate": tempo },
    bodyText: "{}",
  });
  ok(mppOnly.has_mpp_challenge === true && !mppOnly.flags.includes("402_without_x402_challenge"), "MPP-only 402 is not flagged 402_without_x402_challenge");
  const bare = analyse402({ status: 402, headers: {}, bodyText: "pay me" });
  ok(bare.flags.includes("402_without_x402_challenge") && bare.has_mpp_challenge === false, "402 with neither x402 nor MPP still flags 402_without_x402_challenge");
}

// --- Coinbase Bazaar pagination: merchants with >100 routes ---
{
  const payTo = PAY_TO;
  const firstPage = Array.from({ length: 100 }, (_, i) => ({ resource: `https://sipiteno.com/api/x402/tool-${i}` }));
  const truncatedFetch = async (u) => {
    assert.match(String(u), /limit=100/);
    return new Response(JSON.stringify({ pagination: { total: 670 }, resources: firstPage }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const miss = await bazaarLookup("https://sipiteno.com/api/x402/fx-rate", payTo, truncatedFetch);
  ok(miss.checked === true && miss.listed === false && miss.truncated === true && miss.merchant_resources === 670, "Bazaar page of 100 with total 670 is truncated when the route is absent");
  const a = analyse402({
    status: 402,
    headers: {},
    bodyText: JSON.stringify({
      x402Version: 2,
      accepts: [{ network: "eip155:8453", amount: "2000", asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", payTo }],
    }),
  });
  const d = decide(a, miss, 1);
  ok(!d.flags.includes("not_listed_in_coinbase_bazaar"), "truncated Bazaar lookup does not false-flag not_listed_in_coinbase_bazaar");

  const completeFetch = async () => new Response(JSON.stringify({
    pagination: { total: 2 },
    resources: [{ resource: "https://other.example/api/paid" }, { resource: "https://other.example/api/other" }],
  }), { status: 200 });
  const absent = await bazaarLookup("https://sipiteno.com/api/x402/fx-rate", payTo, completeFetch);
  ok(absent.listed === false && absent.truncated === false, "complete Bazaar page can still report listed=false");
  ok(decide(a, absent, 1).flags.includes("not_listed_in_coinbase_bazaar"), "untruncated miss still flags not_listed_in_coinbase_bazaar");

  const hitFetch = async () => new Response(JSON.stringify({
    pagination: { total: 670 },
    resources: [...firstPage.slice(0, 99), { resource: "https://sipiteno.com/api/x402/fx-rate", quality: { l30DaysUniquePayers: 1, l30DaysTotalCalls: 1 } }],
  }), { status: 200 });
  const hit = await bazaarLookup("https://sipiteno.com/api/x402/fx-rate", payTo, hitFetch);
  ok(hit.listed === true && hit.truncated === false && hit.payers_30d === 1, "route found on the first Bazaar page is listed even when merchant has >100 routes");
  ok(BAZAAR_TIMEOUT_MS === 3000, "Bazaar discovery timeout is 3s");
}

// --- preflight run() keeps SSRF / fail-closed behaviour and surfaces new fields ---
{
  const lookup = async () => [{ address: "93.184.215.14", family: 4 }];
  const challenge = {
    x402Version: 2,
    accepts: [{ scheme: "exact", network: "eip155:56", amount: "5000000000000000", asset: BSC_USDC, payTo: PAY_TO, maxTimeoutSeconds: 60 }],
    resource: { url: "https://api.example.org/paid" },
  };
  const fetchImpl = async (u) => {
    if (String(u).includes("discovery/merchant")) {
      return new Response(JSON.stringify({
        pagination: { total: 670 },
        resources: Array.from({ length: 100 }, (_, i) => ({ resource: `https://api.example.org/other-${i}` })),
      }), { status: 200 });
    }
    return new Response(JSON.stringify({ ...challenge, resource: { ...challenge.resource, serviceName: "Example Paid" } }), {
      status: 402,
      headers: {
        "payment-required": Buffer.from(JSON.stringify(challenge)).toString("base64"),
        "www-authenticate": 'Payment id="n", method="tempo", intent="charge"',
      },
    });
  };
  const r = await preflightTool.run({ url: "https://api.example.org/paid", maxUsd: 1, method: "GET" }, { fetch: fetchImpl, lookup });
  ok(r.ok && r.result.has_mpp_challenge === true, "preflight run reports has_mpp_challenge");
  ok(r.result.service_name === "Example Paid", "preflight run fills service_name from body when header omits it");
  ok(r.result.cheapest_usdc_option && r.result.cheapest_usdc_option.asset_is_usdc && r.result.cheapest_usdc_option.price_usd === 0.005, "preflight run prices BSC USDC at 18 decimals");
  ok(r.result.bazaar.truncated === true && !r.result.flags.includes("not_listed_in_coinbase_bazaar"), "preflight run does not warn not_listed when Bazaar listing is truncated");
  const blocked = await preflightTool.run({ url: "http://127.0.0.1/secret", maxUsd: 1, method: "GET" }, { fetch: fetchImpl, lookup });
  ok(blocked.ok === false && blocked.error === "host_not_allowed", "preflight still fail-closes private hosts");
  ok(preflightTool.exampleQuery.url === "https://sipiteno.com/api/x402/fx-rate", "preflight exampleQuery points at live fx-rate");
  ok(preflightTool.description.includes("MPP Tempo") && preflightTool.description.includes("BSC") && preflightTool.description.length <= 500, "preflight description names all 3 rails and stays <= 500 chars");
}

// --- fx-rate aliases ---
{
  const a = fxRateTool.validate({ base: "usd", target: "eur", amount: "100" });
  ok(a.ok && a.value.from === "USD" && a.value.to === "EUR" && a.value.amount === 100, "fx-rate accepts base/target aliases");
  const b = fxRateTool.validate({ source: "GBP", quote: "JPY" });
  ok(b.ok && b.value.from === "GBP" && b.value.to === "JPY", "fx-rate accepts source/quote aliases");
  const c = fxRateTool.validate({ from: "USD", base: "EUR", to: "GBP", target: "JPY" });
  ok(c.ok && c.value.from === "USD" && c.value.to === "GBP", "canonical from/to win over aliases");
  ok(fxRateTool.validate({ base: "US", target: "EUR" }).ok === false, "fx-rate aliases still fail closed on invalid currency codes");
  ok(fxRateTool.validate({ from: "USD", to: "EUR", amount: "-5" }).ok === false, "fx-rate still rejects negative amount");
  ok(fxRateTool.description.includes("MPP Tempo") && fxRateTool.description.includes("BSC") && fxRateTool.description.length <= 500, "fx-rate description names all 3 rails and stays <= 500 chars");
}

// --- discovery surfaces ---
{
  const llms = readFileSync("llms.txt", "utf8");
  const llmsPub = readFileSync("public/llms.txt", "utf8");
  const llmsFull = readFileSync("llms-full.txt", "utf8");
  ok(llms === llmsPub, "root llms.txt matches public/llms.txt");
  ok(llms.includes("/x402-tools/fx-rate"), "llms.txt lists fx-rate");
  ok(llmsFull.includes("/x402-tools/fx-rate"), "llms-full.txt lists fx-rate");
  ok(Buffer.byteLength(llms) <= 10240, "llms.txt stays within 10 KB (" + Buffer.byteLength(llms) + ")");
  ok(PAID.length === 669, `PAID registry stays 669 (got ${PAID.length})`);
  ok(toolList().length === 670, `MCP tools stay 670 (got ${toolList().length})`);
}

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);

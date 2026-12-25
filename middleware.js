// Edge Routing Middleware. Default runtime is edge so unpaid POST challenges
// can be answered from headers before the Node function buffers the body.
// checks.sipiteno.com still serves its own OpenAPI through this matcher.
export const config = {
  matcher: ["/openapi.json", "/openapi-index.json", "/.well-known/x402", "/api/x402/:slug"],
};

const POST_SLUGS = new Set([
  "sign-or-stop",
  "injection-screen",
  "tx-guard",
  "csv-preflight",
  "list402",
  "x402-md-links",
  "mydata-precheck",
]);

// Fallback prices only. Live challenges come from the GET 402 on the same URL,
// so payTo, amounts, and facilitator stay on the Node handler.
const FALLBACK_PRICE = {
  "sign-or-stop": 10000,
  "injection-screen": 5000,
  "tx-guard": 10000,
  "csv-preflight": 5000,
  list402: 500000,
  "x402-md-links": 2000,
  "mydata-precheck": 10000,
};

const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const USDC_BSC = "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d";
const PAYAI_FACILITATOR = "https://facilitator.payai.network";
const PUBLIC_URL = "https://sipiteno.com";
const GET_CHALLENGE_MS = 4000;

const CHALLENGE_HEADERS = [
  "content-type",
  "cache-control",
  "cdn-cache-control",
  "vercel-cdn-cache-control",
  "access-control-allow-origin",
  "access-control-allow-headers",
  "access-control-expose-headers",
  "access-control-allow-methods",
  "payment-required",
  "www-authenticate",
  "vary",
];

function next() {
  return new Response(null, { headers: { "x-middleware-next": "1" } });
}

function hasPayment(request) {
  const h = request.headers;
  return Boolean(
    h.get("payment-signature") ||
    h.get("x-payment") ||
    h.get("x-rppl-tx") ||
    h.get("sign-in-with-x") ||
    h.get("authorization") ||
    h.get("x-rapidapi-proxy-secret") ||
    h.get("x-sipi-key"),
  );
}

function slugFromPath(pathname) {
  if (!pathname.startsWith("/api/x402/")) return "";
  return pathname.slice("/api/x402/".length).toLowerCase();
}

function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function fallback402(slug, env) {
  const payTo = String((env && env.SIPI_X402_PAY_TO_WALLET) || "").trim();
  const price = FALLBACK_PRICE[slug];
  if (!payTo || !price) {
    return new Response(JSON.stringify({ error: "not_configured" }), {
      status: 503,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store, max-age=0",
      },
    });
  }
  const challenge = {
    x402Version: 2,
    error: "Payment required",
    resource: {
      url: `${PUBLIC_URL}/api/x402/${slug}`,
      mimeType: "application/json",
    },
    accepts: [
      {
        scheme: "exact",
        network: "eip155:8453",
        amount: String(price),
        asset: USDC_BASE,
        payTo,
        maxTimeoutSeconds: 60,
        extra: { name: "USD Coin", version: "2" },
      },
      {
        scheme: "exact",
        network: "eip155:56",
        amount: String(BigInt(price) * 1000000000000n),
        asset: USDC_BSC,
        payTo,
        maxTimeoutSeconds: 300,
        extra: { assetTransferMethod: "permit2" },
      },
    ],
    facilitator: PAYAI_FACILITATOR,
    paymentHeader: "X-PAYMENT",
  };
  const slim = {
    x402Version: 2,
    resource: challenge.resource,
    accepts: challenge.accepts,
  };
  const slimB64 = toBase64(JSON.stringify(slim));
  return new Response(JSON.stringify(challenge), {
    status: 402,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store, max-age=0",
      "cdn-cache-control": "no-store",
      "vercel-cdn-cache-control": "no-store",
      "access-control-allow-origin": "*",
      "access-control-expose-headers": "PAYMENT-REQUIRED,WWW-Authenticate",
      "payment-required": slimB64,
      "www-authenticate": `Payment ${slimB64}`,
    },
  });
}

async function challengeFromGet(request) {
  const url = new URL(request.url);
  const timer = new AbortController();
  const timeout = setTimeout(() => timer.abort(), GET_CHALLENGE_MS);
  try {
    const upstream = await fetch(url, {
      method: "GET",
      headers: { accept: "application/json" },
      redirect: "manual",
      signal: timer.signal,
    });
    if (upstream.status !== 402) return null;
    const body = await upstream.arrayBuffer();
    const headers = new Headers();
    for (const name of CHALLENGE_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    headers.set("cache-control", "no-store, max-age=0");
    headers.set("cdn-cache-control", "no-store");
    headers.set("vercel-cdn-cache-control", "no-store");
    return new Response(body, { status: 402, headers });
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export default async function middleware(request) {
  const url = new URL(request.url);
  const host = (request.headers.get("host") || url.host).toLowerCase();
  if (host === "checks.sipiteno.com" && (url.pathname === "/openapi.json" || url.pathname === "/openapi-index.json" || url.pathname === "/.well-known/x402")) {
    const file = url.pathname === "/openapi.json"
      ? "/checks/openapi.json"
      : url.pathname === "/openapi-index.json"
        ? "/checks/openapi-index.json"
        : "/checks/well-known-x402.json";
    const upstream = await fetch(new URL(file, url.origin));
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "public, max-age=300",
        "access-control-allow-origin": "*",
      },
    });
  }

  if (request.method === "POST") {
    const slug = slugFromPath(url.pathname);
    if (POST_SLUGS.has(slug) && !hasPayment(request)) {
      const live = await challengeFromGet(request);
      if (live) return live;
      return fallback402(slug, typeof process !== "undefined" ? process.env : {});
    }
  }

  return next();
}

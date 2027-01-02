import { logX402Request } from "./api/_lib/x402-request-log.mjs";
// Matcher covers checks discovery files and paid x402 POSTs.
// checks.sipiteno.com serves its own OpenAPI; unpaid POSTs that declare a body
// must still get a 402 even when the client never finishes sending that body.
// Vercel Node functions buffer Content-Type bodies before the handler runs, so
// this middleware answers the unpaid challenge when the body stalls.
import { unpaidChallengePayload } from "./api/_lib/x402-paid.mjs";
import { injectionScreenTool } from "./api/_lib/x402tools/injection-screen.mjs";
import { txGuardTool } from "./api/_lib/x402tools/tx-guard.mjs";
import { signOrStopTool } from "./api/_lib/x402tools/sign-or-stop.mjs";
import { csvPreflightTool } from "./api/_lib/x402tools/csv-preflight.mjs";
import { mydataPrecheckTool, DISCLAIMER as MYDATA_DISCLAIMER } from "./api/_lib/x402tools/mydata-precheck.mjs";
import { list402Tool } from "./api/_lib/x402tools/list402.mjs";
import { mdLinksTool } from "./api/_lib/x402tools/x402-md-links.mjs";

export const config = {
  runtime: "nodejs",
  matcher: ["/openapi.json", "/openapi-index.json", "/.well-known/x402", "/api/x402/:slug", "/deadline/coinbase-agentic-wallet-jan-15-2027", "/deadline/coinbase-agentic-wallet-jan-15-2027/", "/deadline/coinbase-agentic-wallet-jan-15-2027/index", "/deadline/coinbase-agentic-wallet-jan-15-2027/index.html"],
};

const COINBASE_PAGE = "/deadline/coinbase-agentic-wallet-jan-15-2027";
const COINBASE_PAGES = new Set([COINBASE_PAGE, COINBASE_PAGE + "/", COINBASE_PAGE + "/index", COINBASE_PAGE + "/index.html"]);
const COINBASE_DEADLINE = Date.parse("2027-01-15T17:00:00Z");

const POST_TOOLS = {
  "injection-screen": injectionScreenTool,
  "tx-guard": txGuardTool,
  "sign-or-stop": signOrStopTool,
  "csv-preflight": csvPreflightTool,
  "mydata-precheck": mydataPrecheckTool,
  list402: list402Tool,
  "x402-md-links": mdLinksTool,
};

const BODY_WAIT_MS = 400;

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

function declaresBody(request) {
  const te = String(request.headers.get("transfer-encoding") || "").toLowerCase();
  if (te.includes("chunked")) return true;
  const raw = request.headers.get("content-length");
  if (raw == null || raw === "") return false;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0;
}

async function bodyArrived(request, waitMs) {
  if (!request.body) return true;
  let timer;
  try {
    const winner = await Promise.race([
      request.clone().arrayBuffer().then(() => "ok"),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve("timeout"), waitMs);
      }),
    ]);
    return winner === "ok";
  } catch {
    return true;
  } finally {
    clearTimeout(timer);
  }
}

function unpaid402(tool, request) {
  const payload = unpaidChallengePayload(tool, process.env, request);
  if (!payload) return next();
  const body = tool.slug === "mydata-precheck"
    ? { ...payload.body, disclaimer: MYDATA_DISCLAIMER }
    : payload.body;
  return new Response(JSON.stringify(body), {
    status: 402,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store, max-age=0",
      "cdn-cache-control": "no-store",
      "vercel-cdn-cache-control": "no-store",
      "access-control-allow-origin": "*",
      "access-control-expose-headers": "PAYMENT-REQUIRED,WWW-Authenticate,X-PaidByBots-Ref,X-Sipi-Referral,X-Attribution-Spec",
      ...Object.fromEntries(Object.entries(payload.attributionHeaders || {}).map(([k, v]) => [k.toLowerCase(), v])),
      "payment-required": payload.slimB64,
      "www-authenticate": `Payment ${payload.slimB64}`,
    },
  });
}

export default async function middleware(request) {
  const url = new URL(request.url);

  if (COINBASE_PAGES.has(url.pathname) && (request.method === "GET" || request.method === "HEAD")) {
    const headers = {
      "cache-control": "no-store, max-age=0",
      "cdn-cache-control": "no-store",
      "vercel-cdn-cache-control": "no-store",
    };
    if (Date.now() >= COINBASE_DEADLINE) {
      headers["x-middleware-rewrite"] = new URL(COINBASE_PAGE + "/after.html", request.url).href;
    } else {
      headers["x-middleware-next"] = "1";
    }
    return new Response(null, { headers });
  }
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

  if (url.pathname === "/.well-known/x402" && host !== "checks.sipiteno.com" && (request.method === "GET" || request.method === "HEAD")) {
    const ua = request.headers.get("user-agent") || "";
    // Preserve the existing 64 KiB-compatible paths-only response for ?compact=1 and
    // x402-verified validators. The default /.well-known/x402 is now under 512 KB but is
    // still much larger than 64 KiB, so it cannot replace this variant for those clients.
    if (url.searchParams.get("compact") === "1" || ua.startsWith("x402-verified/")) {
      let upstream = null;
      let compactText = null;
      try {
        upstream = await fetch(new URL("/x402-compact.json", url.origin));
        if (upstream.ok) compactText = await upstream.text();
      } catch { upstream = null; }
      if (upstream?.ok && compactText !== null) {
        return new Response(request.method === "HEAD" ? null : compactText, {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "private, no-store",
            "cdn-cache-control": "no-store",
            "vercel-cdn-cache-control": "no-store",
            "vary": "User-Agent",
            "access-control-allow-origin": "*",
          },
        });
      }
    }
  }

  if (request.method === "POST" && url.pathname.startsWith("/api/x402/")) {
    const slug = url.pathname.slice("/api/x402/".length).toLowerCase();
    const tool = POST_TOOLS[slug];
    if (tool && !hasPayment(request) && declaresBody(request)) {
      const arrived = await bodyArrived(request, BODY_WAIT_MS);
      if (!arrived) {
        const response = unpaid402(tool, request);
        try { if (response && !(response.headers && response.headers.get('x-middleware-next'))) logX402Request(request, response.status); } catch {}
        return response;
      }
    }
  }

  return next();
}

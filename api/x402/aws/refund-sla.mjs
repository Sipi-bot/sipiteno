import { withX402RequestLog } from "../../_lib/x402-request-log.mjs";
// AWS Marketplace Agentic Commerce flavor of x402-refund-sla.
// 402 carries a seller-signed quote (ES384, @aws/fiat-extension-for-x402);
// paid retries present a PAYMENT_TOKEN minted by AWS Marketplace, verified
// locally against the Marketplace JWKS. Product ID comes from Partner Central
// (AWS_MC_PRODUCT_ID); until it exists the route issues quotes with a
// placeholder and says so in the error field.
import { LocalQuoteSigner, AgenticCommerceVerifier } from "@aws/fiat-extension-for-x402";
import { servePaid } from "../../_lib/x402-paid.mjs";
import { refundSlaTool } from "../../_lib/x402tools/x402-refund-sla.mjs";

const SERVICE_URL = "https://sipiteno.com";
const PRICE = "0.01";
const NETWORK = "aws:base";
const SCHEME = "exact";
const KID = "quote-signing-key-1";
const JWKS_URL = `${SERVICE_URL}/.well-known/jwks.json`;

let signerCache = null;
function getSigner() {
  if (signerCache) return signerCache;
  const b64 = process.env.AWS_QUOTE_SIGNING_PEM_B64;
  if (!b64) return null;
  const pem = Buffer.from(b64, "base64").toString("utf8");
  signerCache = LocalQuoteSigner.fromPem(pem, { kid: KID, serviceUrl: SERVICE_URL });
  return signerCache;
}

let verifierCache = null;
function getVerifier() {
  if (verifierCache) return verifierCache;
  verifierCache = new AgenticCommerceVerifier({
    sellerKeyResolver: { type: "jwks", jwksUrl: SERVICE_URL },
  });
  return verifierCache;
}

function productId() {
  return String(process.env.AWS_MC_PRODUCT_ID || "prod-pending-partner-central");
}

// Replay store: accept each payment token once. In-memory per isolate for v1;
// shared store (upstash) is the production hardening step.
const seenPayments = new Set();

async function handler(req, res) {
  const cors = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Authorization,Content-Type,PAYMENT-TOKEN",
    "Access-Control-Expose-Headers": "PAYMENT-REQUIRED,PAYMENT-RESPONSE,WWW-Authenticate",
  };
  if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
  if (req.method === "HEAD") { res.writeHead(405, { ...cors, Allow: "GET" }); return res.end(); }

  const signer = getSigner();
  if (!signer) {
    res.writeHead(503, { ...cors, "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: "quote_signing_unconfigured", detail: "AWS_QUOTE_SIGNING_PEM_B64 missing" }));
  }
  const pid = productId();

  // Paid retry: verify the Marketplace payment token.
  const paymentToken = req.headers["payment-token"];
  if (paymentToken) {
    const requirements = {
      amount: PRICE,
      asset: "iso4217:USD",
      scheme: SCHEME,
      network: NETWORK,
      productId: pid,
    };
    let result;
    try {
      result = await getVerifier().verify(paymentToken, requirements);
    } catch (e) {
      res.writeHead(402, { ...cors, "Content-Type": "application/json" });
      return res.end(JSON.stringify({ x402Version: 2, error: "payment_verification_error", detail: String(e && e.message).slice(0, 200) }));
    }
    const replayKey = result.paymentId || paymentToken.slice(0, 64);
    if (!result.isValid) {
      res.writeHead(402, { ...cors, "Content-Type": "application/json" });
      return res.end(JSON.stringify({ x402Version: 2, error: result.invalidReason || "invalid_payment", detail: result.invalidMessage || "" }));
    }
    if (seenPayments.has(replayKey)) {
      res.writeHead(402, { ...cors, "Content-Type": "application/json" });
      return res.end(JSON.stringify({ x402Version: 2, error: "payment_replay", detail: "this payment token was already used" }));
    }
    seenPayments.add(replayKey);

    // Serve the actual tool through the standard money path (verify->run).
    return servePaid(refundSlaTool, req, res);
  }

  // Unpaid: sign a quote and answer 402.
  const now = Math.floor(Date.now() / 1000);
  const quote = await signer.signQuote({
    iss: SERVICE_URL,
    aud: "aws:marketplace",
    iat: now,
    exp: now + 300,
    jti: crypto.randomUUID(),
    price: { amount: PRICE, currency: "USD" },
    scheme: SCHEME,
    network: NETWORK,
    payTo: pid,
    reference: "refund-sla",
    settlement: { product_id: pid },
    description: "Machine-readable refund SLA for x402 sellers (rs.v1)",
    dimensions: { calls: 1 },
  });
  const accepts = {
    scheme: SCHEME,
    payTo: "urn:x402:agentic-commerce:see-quote",
    price: `$${PRICE}`,
    asset: "iso4217:USD",
    network: NETWORK,
    maxTimeoutSeconds: 300,
    extra: { quoteToken: quote, reference: "refund-sla" },
  };
  res.writeHead(402, { ...cors, "Content-Type": "application/json" });
  return res.end(JSON.stringify({
    x402Version: 2,
    error: pid.startsWith("prod-pending")
      ? "aws listing pending: product ID not yet issued by Partner Central"
      : "payment required",
    resource: { url: `${SERVICE_URL}/api/x402/aws/refund-sla`, description: "refund SLA (AWS Marketplace Agentic Commerce)", price_usd: PRICE },
    accepts: [accepts],
    quote_signer: { kid: KID, jwks: JWKS_URL, alg: "ES384" },
  }));
}

export default withX402RequestLog(handler);

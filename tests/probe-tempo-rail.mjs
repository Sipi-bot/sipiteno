// Manual probe: servePaid with TEMPO_RAIL=on must emit a real MPP challenge
// (WWW-Authenticate: Payment ... method="tempo") alongside the x402 challenge,
// and the challenge must reference our wallet on Tempo mainnet USDC.
import { servePaid } from "../api/_lib/x402-paid.mjs";

const tool = {
  slug: "x402-tempo-test",
  path: "/api/x402/x402-tempo-test",
  priceAtomic: "2000",
  priceLabel: "$0.002",
  serviceName: "Sipi x402 test",
  description: "tempo rail test",
  tags: ["test"],
  method: "GET",
  params: {},
  validate: () => ({ ok: true, value: {} }),
  run: () => ({ ok: true, result: { verdict: "ok" } }),
  freeTier: null,
};

function makeRes() {
  const res = {
    headers: {}, statusCode: null, body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    getHeader(k) { return this.headers[k.toLowerCase()]; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
  return res;
}

const env = {
  TEMPO_RAIL: "on",
  SIPI_X402_PAY_TO_WALLET: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85",
};

// Express-style req
const req = {
  method: "GET",
  url: "/api/x402/x402-tempo-test",
  headers: { host: "sipiteno.com" },
};

const res = makeRes();
await servePaid(tool, req, res, { env });
console.log("status:", res.statusCode);
const wa = res.headers["www-authenticate"];
console.log("WWW-Authenticate entries:", Array.isArray(wa) ? wa.length : typeof wa);
const arr = Array.isArray(wa) ? wa : [wa];
for (const v of arr) {
  const decoded = v.replace(/^Payment /, "");
  try {
    const j = JSON.parse(Buffer.from(decoded, "base64").toString("utf-8"));
    console.log("- x402 blob (scheme Payment, x402 challenge):", j.accepts ? "accepts=" + j.accepts.map(a => a.scheme).join(",") : "raw");
  } catch {
    console.log("- raw:", v.slice(0, 160));
    const m = v.match(/method="([^"]+)"/);
    const cur = decodeURIComponent(v.match(/request="([^"]+)"/)?.[1] || "");
    console.log("  challenge method:", m ? m[1] : "?");
    if (cur.includes("eyJ")) {
      const dec = JSON.parse(Buffer.from(cur, "base64").toString("utf-8"));
      console.log("  request json:", JSON.stringify(dec).slice(0, 220));
    }
  }
}

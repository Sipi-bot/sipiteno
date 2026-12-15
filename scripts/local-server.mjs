// Minimal local adapter (Vercel-style req/res) to run api/x402/[tool].mjs on http://127.0.0.1:8402
import http from "node:http";
import handler from "../api/x402/[tool].mjs";
import { dohLookup } from "./doh-lookup.mjs";
process.env.SIPI_X402_PAY_TO_WALLET ||= "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
http.createServer(async (rq, rs) => {
  const u = new URL(rq.url, "http://x");
  const m = u.pathname.match(/^\/api\/x402\/([a-z-]+)$/);
  const query = Object.fromEntries(u.searchParams); if (m) query.tool = m[1];
  const res = { status(c) { rs.statusCode = c; return this; }, setHeader(k, v) { rs.setHeader(k, v); }, json(b) { rs.setHeader("Content-Type", "application/json"); rs.end(JSON.stringify(b)); return this; }, end(b) { rs.end(b); return this; } };
  let body;
  if (rq.method === "POST") { let raw = ""; for await (const ch of rq) { raw += ch; if (raw.length > 300000) break; } try { body = JSON.parse(raw); } catch { body = raw; } }
  await handler({ method: rq.method, headers: rq.headers, query, body }, res, { lookup: dohLookup });
}).listen(8402, "127.0.0.1", () => console.log("listening 8402"));

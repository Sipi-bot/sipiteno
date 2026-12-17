// sanctions-sweep.mjs: list https://sanctionsai.dev/x402/sanctions in the402.dev,
// payapi.market and 402index.io (402directory already has it - dedupe pass 18 Dec).
import fs from "node:fs";

const URL_ = "https://sanctionsai.dev/x402/sanctions";
const SLUG = "x402-sanctions";
const BK = "/Users/sipi/sipiteno/DISTRIBUTION-BACKLOG.json";
const UA = "sipiteno-distribution/1.0 (contact: sales@sipiteno.com)";
const CONTACT = "sales@sipiteno.com";
const DESC = "Screen a person, company or crypto wallet against real OFAC sanctions data before an agent pays or partners. Returns match verdict with reasons. $0.05 USDC on Base via x402.";

async function post(url, body, form) {
  let r;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      r = await fetch(url, {
        method: "POST",
        headers: { "User-Agent": UA, "Content-Type": form ? "application/x-www-form-urlencoded" : "application/json" },
        body: form ? new URLSearchParams(body).toString() : JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });
      break;
    } catch (e) {
      if (attempt === 3) return { s: 0, d: `network: ${String(e && e.cause ? e.cause.code || e.name : e.name)}` };
      await new Promise((r2) => setTimeout(r2, 4000 * attempt));
    }
  }
  let j = null;
  try { j = await r.json(); } catch {}
  return { s: r.status, d: j ? (j.message || j.id || JSON.stringify(j).slice(0, 120)) : "" };
}

const report = [];
const bk = JSON.parse(fs.readFileSync(BK, "utf8"));
if (!bk.sanctionsai_submitted) bk.sanctionsai_submitted = [];
const done = new Set(bk.sanctionsai_submitted.map((x) => x.split(" ")[0]));

// the402.dev
if (!done.has("the402")) {
  const out = await post("https://the402.dev/submit", {
    resource: URL_,
    note: `Paid x402 API by Sipiteno Ltd: ${DESC.slice(0, 180)} Free preview available.`,
  }, true);
  report.push(`the402: ${out.s} ${out.d}`);
  if (out.s === 200) { bk.sanctionsai_submitted.push("the402"); done.add("the402"); }
  await new Promise((r) => setTimeout(r, 2000));
} else report.push("the402: already submitted");

// payapi.market (probe 402 first)
if (!done.has("payapi")) {
  const probe = await fetch(URL_, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (probe && probe.status === 402) {
    const out = await post("https://payapi.market/api/agent/submit-listing", { url: URL_, email: CONTACT });
    report.push(`payapi: ${out.s} ${out.d}`);
    if (out.s === 200) bk.sanctionsai_submitted.push("payapi");
    else if (out.s === 409) { bk.sanctionsai_submitted.push("payapi already-live"); done.add("payapi"); }
  } else report.push(`payapi: skip, probe ${probe ? probe.status : "network error"}, not 402`);
} else report.push("payapi: already submitted");

// 402index.io
if (!done.has("idx402")) {
  const out = await post("https://402index.io/api/v1/register", {
    url: URL_, name: "x402 sanctions-screen (sanctionsai.dev)", protocol: "x402", http_method: "GET",
    description: DESC.slice(0, 290), price_usd: 0.05, payment_asset: "USDC", payment_network: "Base",
    category: "Compliance", provider: "Sipiteno", contact_email: CONTACT,
  });
  report.push(`idx402: ${out.s} ${out.d}`);
  if (out.s === 200 || out.s === 201 || out.s === 409) bk.sanctionsai_submitted.push("idx402 " + out.s);
} else report.push("idx402: already submitted");

const fresh = JSON.parse(fs.readFileSync(BK, "utf8"));
fresh.sanctionsai_submitted = bk.sanctionsai_submitted;
fs.writeFileSync(BK, JSON.stringify(fresh, null, 2) + "\n");
console.log("== SANCTIONS SWEEP " + new Date().toISOString() + " ==");
for (const l of report) console.log("  " + l);

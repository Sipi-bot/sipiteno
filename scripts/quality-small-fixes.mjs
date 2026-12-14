#!/usr/bin/env node
// Quality pass small fixes: EXQ-TYPE (string exampleQuery), EXQ (empty
// exampleQuery), OPENAPI-PARAM (missing required params), SCHEMA-MISS
// (schema properties for live keys), DESC-SLUG/DESC-PRICE (description
// contract). Idempotent; prints per-file actions.
import fs from "fs";
import { pathToFileURL } from "url";
import path from "path";

const H = "/Users/sipi/sipiteno";
const DIR = H + "/api/_lib/x402tools";
const mod = async (f) => await import(pathToFileURL(path.join(DIR, f)).href);
const toolOf = (m) => Object.values(m).find(v => v && typeof v === "object" && v.slug && (v.run || v.outputSchema));

const editSource = (f, fn) => {
  const p = path.join(DIR, f);
  let src = fs.readFileSync(p, "utf8");
  const out = fn(src);
  if (out !== src) { fs.writeFileSync(p, out); console.log("EDIT", f); return true; }
  console.log("SKIP", f);
  return false;
};

// --- EXQ-TYPE: quote numeric exampleQuery values ---
for (const f of ["x402-chargeback-risk.mjs","x402-conditional-settlement.mjs","x402-dispute-log-spec.mjs","x402-insurance-fit.mjs","x402-liability-terms.mjs","x402-metered-session.mjs","x402-payer-attestation.mjs","x402-payment-hold.mjs","x402-payment-policy.mjs","x402-refund-sla.mjs","x402-review-feed.mjs"]) {
  editSource(f, (src) =>
    src.replace(/exampleQuery: \{([^}]*)\}/g, (blk, body) =>
      "exampleQuery: {" + body.replace(/(\w+): ((?:\d+(?:\.\d+)?)|true|false)(?=\s*[,}])/g, '$1: "$2"') + "}")
  );
}

// --- EXQ: parameterless tools get exampleQuery: {} ---
for (const f of ["gas-fees.mjs","trending-coins.mjs","x402-agent-market-share.mjs"]) {
  editSource(f, (src) => src.includes("exampleQuery") ? src : src.replace(/(\n  validate\()/, "\n  exampleQuery: {},$1"));
}

// --- DESC-SLUG / DESC-PRICE ---
for (const [f, slug] of [["x402-auth-split-fit.mjs","x402-auth-split-fit"],["x402-fee-erosion.mjs","x402-fee-erosion"]]) {
  editSource(f, (src) => {
    const m = src.match(/description: "([^"]{0,40})/);
    if (m && !m[1].includes(slug)) return src.replace(/description: "/, `description: "${slug}: `);
    return src;
  });
}
for (const f of ["x402-cron-next-run.mjs","x402-extract-money.mjs","x402-url-normalize.mjs"]) {
  editSource(f, (src) => {
    const m = src.match(/description: "([^"]*)"(\s*\n)/);
    if (m && !m[1].includes("$0.002")) {
      let d = m[1];
      if (d.length > 485) d = d.slice(0, 485).replace(/\s+\S*$/, "");
      return src.replace(m[0], `description: "${d} $0.002/call."${m[2]}`);
    }
    return src;
  });
}

// --- OPENAPI-PARAM + SCHEMA-MISS (data-driven from live tools) ---
const oaPath = H + "/public/openapi.json";
const oa = JSON.parse(fs.readFileSync(oaPath, "utf8"));
const schemaFix = [
  ["x402-agent-age-check.mjs", "x402-agent-age-check", ["agent_id"]],
  ["x402-batch-settle-fit.mjs", "x402-batch-settle-fit", ["price_per_call_usd"]],
  ["x402-delegation-arc.mjs", "x402-delegation-arc", ["mode"]],
  ["x402-escrow-session-fit.mjs", "x402-escrow-session-fit", ["price_per_call_usd"]],
  ["x402-first-tx-flag.mjs", "x402-first-tx-flag", ["input"]],
  ["x402-insurance-fit.mjs", "x402-insurance-fit", ["price_usdc", "calls_per_day", "refund_rate_pct"]],
  ["x402-jurisdiction-check.mjs", "x402-jurisdiction-check", ["seller_country", "buyer_country"]],
  ["x402-refund-buffer-fit.mjs", "x402-refund-buffer-fit", ["escrow_commit_usd"]],
  ["x402-search-rank.mjs", "x402-search-rank", ["q"]],
  ["x402-upto-fit.mjs", "x402-upto-fit", ["price_max_usd"]],
];
for (const [f, slug, need] of schemaFix) {
  const apiPath = `/api/x402/${slug}`;
  const t = toolOf(await mod(f));
  const entry = oa.paths[apiPath] && oa.paths[apiPath].get;
  if (!entry) { console.log("NO OPENAPI PATH", slug); continue; }
  entry.parameters = entry.parameters || [];
  for (const name of need) {
    if (entry.parameters.some(pp => pp.name === name)) continue;
    const p = (t.params || {})[name] || {};
    entry.parameters.push({ name, in: "query", required: true, schema: { type: "string" },
      description: p.description || name, example: String((t.exampleQuery || {})[name] ?? "") });
  }
  console.log("OPENAPI-PARAM-FIX", slug);
}
fs.writeFileSync(oaPath, JSON.stringify(oa, null, 2) + "\n");

// SCHEMA-MISS: add live output keys to outputSchema.properties (type-inferred)
for (const f of ["vat-check.mjs","x402-geocode.mjs","x402-soundex.mjs","x402-webhook-verify.mjs"]) {
  const t = toolOf(await mod(f));
  const out = await t.run(t.exampleQuery, { fetch: globalThis.fetch }).catch(e => ({ result: null, err: e.message }));
  const res = out.result || {};
  const props = t.outputSchema && t.outputSchema.properties;
  if (!props) continue;
  const infer = (v) => typeof v === "number" ? { type: "number" } : typeof v === "boolean" ? { type: "boolean" } : { type: "string", nullable: true };
  const missing = Object.keys(res).filter(k => !(k in props));
  if (!missing.length) { console.log("SCHEMA OK", f); continue; }
  editSource(f, (src) => {
    // append into properties object right before its closing of outputSchema
    const add = missing.map(k => `    ${JSON.stringify(k)}: ${JSON.stringify(infer(res[k]))}`).join(",\n");
    const re = /(outputSchema: \{[\s\S]*?properties: \{)/;
    if (!re.test(src)) { console.log("NO PROPS BLOCK", f); return src; }
    return src.replace(re, `$1\n${add},`);
  });
  console.log("SCHEMA-FIX", f, missing.join(","));
}

// --- llms.txt lines for x402-agent-task-cost ---
const m13 = await mod("x402-agent-task-cost.mjs");
const t13 = toolOf(m13);
const line = `- [Agent Task Cost](https://sipiteno.com/api/x402/x402-agent-task-cost): x402-agent-task-cost ${t13.description.split(" Params:")[0].replace(/^x402-agent-task-cost[: ]*/, "").slice(0, 170)} $0.002/call.`.replace(/\s+/g, " ");
for (const file of [H + "/llms.txt", H + "/public/llms.txt"]) {
  let txt = fs.readFileSync(file, "utf8");
  if (!txt.includes("/api/x402/x402-agent-task-cost")) {
    if (!txt.endsWith("\n")) txt += "\n";
    txt += line + "\n";
    fs.writeFileSync(file, txt);
    console.log("LLMS+", path.basename(file));
  }
}
console.log("SMALL FIXES DONE");

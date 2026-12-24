#!/usr/bin/env node
// Generate RapidAPI OpenAPI 3.0 specs and Apify Actor folders from the live
// compliance tool handlers. Run from repo root:
//   node scripts/gen-marketplace-listings.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CARD_COMPLIANCE_SLUGS } from "../api/_lib/billing-config.mjs";
import { sanctionsScreenTool } from "../api/_lib/x402tools/sanctions-screen.mjs";
import { vatCheckTool } from "../api/_lib/x402tools/vat-check.mjs";
import { vendorLegalAuditTool } from "../api/_lib/x402tools/vendor-legal-audit.mjs";
import { ibanCheckTool } from "../api/_lib/x402tools/iban-check.mjs";
import { injectionScreenTool } from "../api/_lib/x402tools/injection-screen.mjs";
import { packageGuardTool } from "../api/_lib/x402tools/package-guard.mjs";
import { eoriCheckTool } from "../api/_lib/x402tools/eori-check.mjs";
import { fatcaGiinCheckTool } from "../api/_lib/x402tools/fatca-giin-check.mjs";
import { securityTxtAuditTool } from "../api/_lib/x402tools/security-txt-audit.mjs";
import { domainTrustTool } from "../api/_lib/x402tools/domain-trust.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TOOLS = {
  "sanctions-screen": sanctionsScreenTool,
  "vat-check": vatCheckTool,
  "vendor-legal-audit": vendorLegalAuditTool,
  "iban-check": ibanCheckTool,
  "injection-screen": injectionScreenTool,
  "package-guard": packageGuardTool,
  "eori-check": eoriCheckTool,
  "fatca-giin-check": fatcaGiinCheckTool,
  "security-txt-audit": securityTxtAuditTool,
  "domain-trust": domainTrustTool,
};

const PRICE = {
  "sanctions-screen": 0.02,
  "vat-check": 0.03,
  "vendor-legal-audit": 0.05,
  "iban-check": 0.02,
  "injection-screen": 0.02,
  "package-guard": 0.02,
  "eori-check": 0.03,
  "fatca-giin-check": 0.05,
  "security-txt-audit": 0.04,
  "domain-trust": 0.03,
};

const CATEGORY = {
  "sanctions-screen": ["BUSINESS"],
  "vat-check": ["BUSINESS"],
  "vendor-legal-audit": ["BUSINESS"],
  "iban-check": ["BUSINESS"],
  "injection-screen": ["DEVELOPER_TOOLS"],
  "package-guard": ["DEVELOPER_TOOLS"],
  "eori-check": ["BUSINESS"],
  "fatca-giin-check": ["BUSINESS"],
  "security-txt-audit": ["DEVELOPER_TOOLS"],
  "domain-trust": ["DEVELOPER_TOOLS"],
};

const SHORT_DESC = {
  "sanctions-screen": "Screen a name against live U.S. Treasury OFAC SDN and Consolidated lists. Fuzzy match with optional type, country, and birth year. EU, UN, and UK lists are not included.",
  "vat-check": "Validate an EU VAT number against VIES and return the registered name and address when the member state discloses them.",
  "vendor-legal-audit": "Fetch a vendor's public Terms, Privacy, and DPA pages and score 10 B2B clauses with quoted evidence. Not legal advice.",
  "iban-check": "Validate IBAN format, length, and mod-97 check digits, plus optional BIC consistency. Does not prove the account exists.",
  "injection-screen": "Flag prompt-injection patterns in untrusted text with deterministic rules. No model is called. Returns clean, suspicious, or malicious.",
  "package-guard": "Check whether an npm or PyPI package exists, looks typosquatted, or has OSV malware advisories before an agent installs it.",
  "eori-check": "Validate up to 10 EU EORI numbers against the European Commission EOS service and return trader details when disclosed.",
  "fatca-giin-check": "Validate a FATCA GIIN and look it up on the IRS monthly FFI list snapshot. Returns legal name, country, and category.",
  "security-txt-audit": "Check whether a domain publishes a valid RFC 9116 security.txt, including Contact, Expires, and Policy fields.",
  "domain-trust": "Read RDAP and DNS for a domain (age, expiry, SPF, DMARC) and return allow, review, or block with reasons.",
};

function shortDesc(slug, fallback) {
  const s = SHORT_DESC[slug] || String(fallback || "");
  if (s.length <= 300) return s;
  const cut = s.slice(0, 297);
  const i = cut.lastIndexOf(" ");
  return (i > 200 ? cut.slice(0, i) : cut).trim() + "...";
}

function write(rel, contents) {
  const p = join(ROOT, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, contents);
}

function paramSchema(name, p, example) {
  const ex = example !== undefined ? example : p.example;
  const t = p.type || (typeof ex === "number" ? "number" : typeof ex === "boolean" ? "boolean" : "string");
  const s = { type: t, description: p.description || name };
  if (p.enum) s.enum = p.enum;
  if (p.pattern) s.pattern = p.pattern;
  if (ex !== undefined) s.example = ex;
  return s;
}

function openapiFor(tool) {
  const method = (tool.method || "GET").toLowerCase();
  const example = tool.exampleQuery || tool.exampleInput || {};
  const properties = {};
  const required = tool.required || [];
  for (const [name, p] of Object.entries(tool.params || {})) {
    properties[name] = paramSchema(name, p, example[name]);
  }
  const errorSchema = {
    type: "object",
    properties: {
      error: { type: "string", example: "missing_input" },
      hint: { type: "string" },
      charged: { type: "boolean", example: false },
      note: { type: "string" },
    },
  };
  const okSchema = tool.outputSchema || { type: "object" };
  const op = {
    operationId: tool.slug.replace(/-/g, "_"),
    summary: tool.serviceName,
    description: tool.description,
    responses: {
      200: {
        description: "Successful check. Marketplace calls are authenticated by the partner rail; the JSON body matches the live handler.",
        content: { "application/json": { schema: okSchema, example: tool.outputExample } },
      },
      400: { description: "Invalid input. No marketplace charge for a rejected payload.", content: { "application/json": { schema: errorSchema } } },
      401: { description: "Partner authentication failed.", content: { "application/json": { schema: errorSchema } } },
      424: { description: "Upstream registry unavailable. Retry later.", content: { "application/json": { schema: errorSchema } } },
      502: { description: "Handler could not complete the check.", content: { "application/json": { schema: errorSchema } } },
    },
  };
  if (method === "post") {
    op.requestBody = {
      required: true,
      content: {
        "application/json": {
          schema: { type: "object", properties, required, additionalProperties: false },
          example,
        },
      },
    };
  } else {
    op.parameters = Object.entries(properties).map(([name, schema]) => ({
      name,
      in: "query",
      required: required.includes(name),
      description: schema.description,
      schema,
      example: schema.example,
    }));
  }
  return {
    openapi: "3.0.3",
    info: {
      title: tool.serviceName,
      version: "1.0.0",
      description: tool.description,
      contact: { name: "Sipiteno", url: "https://sipiteno.com", email: "sales@sipiteno.com" },
    },
    servers: [{ url: "https://sipiteno.com" }],
    paths: { [tool.path]: { [method]: op } },
  };
}

function actorJson(tool) {
  return {
    actorSpecification: 1,
    name: "sipiteno-" + tool.slug,
    title: tool.serviceName,
    description: shortDesc(tool.slug, tool.description),
    version: "0.1",
    buildTag: "latest",
    meta: { templateId: "js-empty" },
    input: "./input_schema.json",
    dockerfile: "../Dockerfile",
    categories: CATEGORY[tool.slug] || ["OTHER"],
  };
}

function inputSchema(tool) {
  const example = tool.exampleQuery || tool.exampleInput || {};
  const properties = {
    items: {
      title: "Batch items",
      type: "array",
      description: "Optional batch. Each element is one request object with the same fields as a single call. When set, the single-call fields are ignored.",
      editor: "json",
      prefill: [example],
    },
  };
  for (const [name, p] of Object.entries(tool.params || {})) {
    const ex = example[name];
    const type = Array.isArray(ex) ? "array" : typeof ex === "boolean" ? "boolean" : typeof ex === "number" ? "integer" : "string";
    properties[name] = {
      title: name,
      type,
      description: p.description || name,
      editor: type === "string" && String(ex || "").length > 80 ? "textarea" : "textfield",
    };
    if (ex !== undefined) properties[name].prefill = ex;
    if (p.enum) properties[name].enum = p.enum;
  }
  return {
    title: tool.serviceName + " input",
    type: "object",
    schemaVersion: 1,
    properties,
  };
}

function actorMain(tool) {
  const method = tool.method === "POST" ? "POST" : "GET";
  return `import { Actor } from "apify";

const ROUTE = ${JSON.stringify(tool.slug)};
const METHOD = ${JSON.stringify(method)};
const ENDPOINT = "https://sipiteno.com/api/x402/" + ROUTE;

function batchFrom(input) {
  if (Array.isArray(input.items) && input.items.length) return input.items;
  if (Array.isArray(input.batch) && input.batch.length) return input.batch;
  const single = { ...input };
  delete single.items;
  delete single.batch;
  return [single];
}

async function callOnce(payload, key) {
  const headers = {
    Accept: "application/json",
    Authorization: "Bearer " + key,
  };
  let url = ENDPOINT;
  const init = { method: METHOD, headers };
  if (METHOD === "POST") {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(payload);
  } else {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(payload || {})) {
      if (v === undefined || v === null || v === "") continue;
      q.set(k, String(v));
    }
    url += "?" + q.toString();
  }
  const res = await fetch(url, init);
  let body = null;
  try { body = await res.json(); } catch { body = { error: "invalid_json", status: res.status }; }
  return { status: res.status, body };
}

async function chargeResult() {
  if (typeof Actor.charge !== "function") return;
  try {
    await Actor.charge({ eventName: "result", count: 1 });
  } catch (e) {
    console.log("charge_skipped", String((e && e.message) || e).slice(0, 160));
  }
}

await Actor.init();
const input = (await Actor.getInput()) || {};
const key = String(process.env.SIPITENO_PARTNER_KEY || "").trim();
if (!key) {
  await Actor.pushData({
    ok: false,
    error: "missing_SIPITENO_PARTNER_KEY",
    note: "Set the Actor secret SIPITENO_PARTNER_KEY to a Sipiteno partner sipi_ key.",
  });
  await Actor.exit({ exitCode: 1 });
}

const items = batchFrom(input);
for (const item of items) {
  try {
    const { status, body } = await callOnce(item, key);
    if (status !== 200) {
      await Actor.pushData({
        ok: false,
        route: ROUTE,
        status,
        error: (body && (body.error || body.note)) || "request_failed",
        input: item,
        details: body,
      });
      continue;
    }
    await Actor.pushData({ ok: true, route: ROUTE, input: item, result: body });
    await chargeResult();
  } catch (e) {
    await Actor.pushData({
      ok: false,
      route: ROUTE,
      error: "actor_request_failed",
      input: item,
      details: String((e && e.message) || e).slice(0, 200),
    });
  }
}

await Actor.exit();
`;
}

function actorReadme(tool) {
  const price = PRICE[tool.slug];
  const example = JSON.stringify(tool.exampleQuery || tool.exampleInput || {}, null, 2);
  return `# ${tool.serviceName}

${tool.description}

This Actor calls \`https://sipiteno.com/api/x402/${tool.slug}\` with a Sipiteno partner key. Buyers pay through Apify pay-per-event. Suggested price: **$${price.toFixed(2)} per result**.

## What you get

A dataset row per input item with the live JSON from the Sipiteno handler. Failed items are stored as structured errors and are not charged.

## Input

Single call: fill the fields below. Batch: put an array of those objects in \`items\`.

Example:

\`\`\`json
${example}
\`\`\`

Batch example:

\`\`\`json
{ "items": [${example}] }
\`\`\`

## Pricing suggestion

Pay-per-event: \`result\` at $${price.toFixed(2)} per successful dataset item. Adjust in Apify Console after the first Store review. This is a marketplace suggestion, not a Sipiteno invoice.

## Honesty

The Actor returns the same pre-check signals as the public API. It is not a legal determination, not a guarantee, and not a substitute for the official registry operator. Upstream outages are returned as errors.

## Setup

1. Create the Actor from GitHub folder \`#main:apify/actors/${tool.slug}\`.
2. Set secret env \`SIPITENO_PARTNER_KEY\`.
3. Enable pay-per-event and set the \`result\` price.
`;
}

const DOCKERFILE = `FROM apify/actor-node:20

COPY package*.json ./
RUN npm --quiet set progress=false \\
 && npm install --omit=dev --omit=optional \\
 && echo "Installed NPM packages:" \\
 && (npm list --omit=dev --all || true)

COPY . ./
CMD ["npm", "start", "--silent"]
`;

const ACTOR_PKG = (slug) => JSON.stringify({
  name: "sipiteno-" + slug,
  version: "0.1.0",
  type: "module",
  description: "Sipiteno " + slug + " Actor",
  scripts: { start: "node src/main.js" },
  dependencies: { apify: "^3.2.6" },
}, null, 2) + "\n";

for (const slug of CARD_COMPLIANCE_SLUGS) {
  const tool = TOOLS[slug];
  if (!tool) throw new Error("missing tool " + slug);
  write(`rapidapi/openapi/${slug}.json`, JSON.stringify(openapiFor(tool), null, 2) + "\n");
  const base = `apify/actors/${slug}`;
  write(`${base}/.actor/actor.json`, JSON.stringify(actorJson(tool), null, 2) + "\n");
  write(`${base}/.actor/input_schema.json`, JSON.stringify(inputSchema(tool), null, 2) + "\n");
  write(`${base}/Dockerfile`, DOCKERFILE);
  write(`${base}/package.json`, ACTOR_PKG(slug));
  write(`${base}/src/main.js`, actorMain(tool));
  write(`${base}/README.md`, actorReadme(tool));
}

console.log("wrote RapidAPI specs and Apify actors for", CARD_COMPLIANCE_SLUGS.length, "endpoints");

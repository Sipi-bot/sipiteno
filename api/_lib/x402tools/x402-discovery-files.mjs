// x402-discovery-files: generates the three well-known discovery files
// (agent.json, ai-plugin.json, A2A agent-card.json) that agent catalogs and
// indexers probe before they ever find your paid API. Same files this site
// serves live. Verdicts: discovery_ready / discovery_partial / discovery_minimal.
// $0.005 USDC on Base. Preview at the -preview URL.

const URLRE = /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[^\s]*)?$/i;

// --- pure helpers (unit-tested) ---

export function discoveryVerdict({ catalog, openapi, email } = {}) {
  if (catalog && openapi && email) return "discovery_ready";
  if (catalog || openapi || email) return "discovery_partial";
  return "discovery_minimal";
}

export function discoveryVerdictCopy(v) {
  const copy = {
    discovery_ready: {
      money_note: "discovery files: catalog registry, openapi and contact all wired - agents can find, read and price your paid API without asking anyone",
      headline: "discovery_ready: serve all three files as-is - catalogs, indexers and agent browsers have everything to list you",
      action: "save agent.json to your web root, ai-plugin.json next to it, and the agent-card JSON to /.well-known/agent-card.json; re-generate when you add a catalog surface",
    },
    discovery_partial: {
      money_note: "discovery files: name and description are enough for a probe to see you, but machines cannot price or reach you yet",
      headline: "discovery_partial: files work but are weak - add the machine surfaces so agents can price you without crawling HTML",
      action: "expose your x402 registry and openapi.json at public URLs and re-run with catalog_url/openapi_url; without them expect indexing but few paid calls",
    },
    discovery_minimal: {
      money_note: "discovery files: bare identity only - a probe sees a name and a homepage and nothing else",
      headline: "discovery_minimal: bare files only - you will be found but not understood",
      action: "publish a machine-readable endpoint registry and openapi spec first, then re-run; a name alone does not convert probes into paid calls",
    },
  };
  return copy[v];
}

export function cleanUrl(u) {
  const s = String(u || "").trim().replace(/\/+$/, "");
  return URLRE.test(s) ? s : null;
}

export function buildFiles({ site_url, name, description, catalog_url, openapi_url, contact_email } = {}) {
  const root = cleanUrl(site_url);
  const catalog = cleanUrl(catalog_url);
  const openapi = cleanUrl(openapi_url);
  const email = contact_email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(contact_email).trim())
    ? String(contact_email).trim() : null;
  const vLevel = discoveryVerdict({ catalog, openapi, email });
  const copy = discoveryVerdictCopy(vLevel);
  const desc = String(description || "").trim().slice(0, 300) || `${name} paid API`;
  const agentJson = {
    name,
    url: root,
    description: desc,
    capabilities: ["x402-paid-api", "free-previews", "per-call-usdc"],
    catalog: {
      ...(catalog ? { machine: catalog } : {}),
      ...(openapi ? { openapi } : {}),
    },
    ...(email ? { contact_email: email } : {}),
  };
  const aiPlugin = {
    schema_version: "v1",
    name_for_model: String(name || "paid_api").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "paid_api",
    name_for_human: name,
    description_for_model: desc,
    description_for_human: desc,
    auth: { type: "none" },
    api: {
      type: "openapi",
      url: openapi || `${root}/openapi.json`,
      has_user_authentication: false,
    },
    ...(email ? { contact_email: email } : {}),
  };
  const agentCard = {
    protocolVersion: "0.3.0",
    name,
    description: desc,
    url: root,
    preferredTransport: "JSONRPC",
    version: "1.0.0",
    capabilities: { streaming: false, pushNotifications: false },
    defaultInputModes: ["application/json"],
    defaultOutputModes: ["application/json"],
    skills: [
      {
        id: "x402_paid_api",
        name: `${name} paid API`,
        description: desc + (catalog ? ` Machine registry: ${catalog}.` : "") + (openapi ? ` OpenAPI spec: ${openapi}.` : ""),
        tags: ["x402", "paid-api", "agent-tools"],
      },
    ],
  };
  const files = [
    { path: "agent.json", serve_at: "/agent.json", content: agentJson },
    { path: "ai-plugin.json", serve_at: "/ai-plugin.json", content: aiPlugin },
    { path: ".well-known/agent-card.json", serve_at: "/.well-known/agent-card.json", content: agentCard },
  ];
  return {
    ok: true,
    result: {
      verdict: vLevel,
      files,
      ...copy,
    },
  };
}

// --- tool descriptor ---

export const discoveryFilesTool = {
  slug: "x402-discovery-files",
  path: "/api/x402/x402-discovery-files",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Discovery Files",
  tags: ["agent-tools", "seo", "discovery"],
  description:
    "x402-discovery-files Agent catalogs probe /.well-known/agent-card.json, agent.json and ai-plugin.json before they ever find your paid API. This generates all three files from your site name, description and machine surfaces, and grades how discoverable you are. Verdicts discovery_ready / partial / minimal. $0.005 on Base. Params: site_url=, name=, description= (required); catalog_url=, openapi_url=, contact_email= (optional).",
  params: {
    site_url: { description: "your site root, https URL" },
    name: { description: "product or company name" },
    description: { description: "what your paid API does, max 300 chars" },
    catalog_url: { description: "public URL of your machine endpoint registry, if any" },
    openapi_url: { description: "public URL of your openapi.json, if any" },
    contact_email: { description: "contact for catalog reviewers" },
  },
  required: ["site_url", "name", "description"],
  exampleQuery: {
    site_url: "https://mantosupply.com",
    name: "Manto Supply",
    description: "Fulfilment API for AI storefront agents: order status, proof-of-shipment and dispute evidence. Paid per call via x402.",
    catalog_url: "https://mantosupply.com/.well-known/x402",
    openapi_url: "https://mantosupply.com/openapi.json",
    contact_email: "api@mantosupply.com",
  },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, files: { type: "array" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } }, required: ["verdict", "files"] },
  outputExample: {
      "verdict": "discovery_ready",
      "files": [
        {
          "path": "agent.json",
          "serve_at": "/agent.json",
          "content": {
            "name": "Manto Supply",
            "url": "https://mantosupply.com",
            "description": "Fulfilment API for AI storefront agents: order status, proof-of-shipment and dispute evidence. Paid per call via x402.",
            "capabilities": [
              "x402-paid-api",
              "free-previews",
              "per-call-usdc"
            ],
            "catalog": {
              "machine": "https://mantosupply.com/.well-known/x402",
              "openapi": "https://mantosupply.com/openapi.json"
            },
            "contact_email": "api@mantosupply.com"
          }
        },
        {
          "path": "ai-plugin.json",
          "serve_at": "/ai-plugin.json",
          "content": {
            "schema_version": "v1",
            "name_for_model": "manto_supply",
            "name_for_human": "Manto Supply",
            "description_for_model": "Fulfilment API for AI storefront agents: order status, proof-of-shipment and dispute evidence. Paid per call via x402.",
            "description_for_human": "Fulfilment API for AI storefront agents: order status, proof-of-shipment and dispute evidence. Paid per call via x402.",
            "auth": {
              "type": "none"
            },
            "api": {
              "type": "openapi",
              "url": "https://mantosupply.com/openapi.json",
              "has_user_authentication": false
            },
            "contact_email": "api@mantosupply.com"
          }
        },
        {
          "path": ".well-known/agent-card.json",
          "serve_at": "/.well-known/agent-card.json",
          "content": {
            "protocolVersion": "0.3.0",
            "name": "Manto Supply",
            "description": "Fulfilment API for AI storefront agents: order status, proof-of-shipment and dispute evidence. Paid per call via x402.",
            "url": "https://mantosupply.com",
            "preferredTransport": "JSONRPC",
            "version": "1.0.0",
            "capabilities": {
              "streaming": false,
              "pushNotifications": false
            },
            "defaultInputModes": [
              "application/json"
            ],
            "defaultOutputModes": [
              "application/json"
            ],
            "skills": [
              {
                "id": "x402_paid_api",
                "name": "Manto Supply paid API",
                "description": "Fulfilment API for AI storefront agents: order status, proof-of-shipment and dispute evidence. Paid per call via x402. Machine registry: https://mantosupply.com/.well-known/x402. OpenAPI spec: https://mantosupply.com/openapi.json.",
                "tags": [
                  "x402",
                  "paid-api",
                  "agent-tools"
                ]
              }
            ]
          }
        }
      ],
      "money_note": "discovery files: catalog registry, openapi and contact all wired - agents can find, read and price your paid API without asking anyone",
      "headline": "discovery_ready: serve all three files as-is - catalogs, indexers and agent browsers have everything to list you",
      "action": "save agent.json to your web root, ai-plugin.json next to it, and the agent-card JSON to /.well-known/agent-card.json; re-generate when you add a catalog surface"
    },
  validate(q) {
    if (!q?.site_url || !URLRE.test(String(q.site_url).trim().replace(/\/+$/, ""))) return { ok: false, error: "site_url_invalid (https URL)" };
    if (!q?.name || !String(q.name).trim()) return { ok: false, error: "name_required" };
    if (!q?.description || !String(q.description).trim()) return { ok: false, error: "description_required" };
    for (const k of ["catalog_url", "openapi_url"]) {
      if (q[k] && !URLRE.test(String(q[k]).trim().replace(/\/+$/, ""))) return { ok: false, error: `${k}_invalid (https URL)` };
    }
    return { ok: true, value: {
      site_url: String(q.site_url).trim(),
      name: String(q.name).trim().slice(0, 60),
      description: String(q.description).trim().slice(0, 300),
      catalog_url: q.catalog_url ? String(q.catalog_url).trim() : null,
      openapi_url: q.openapi_url ? String(q.openapi_url).trim() : null,
      contact_email: q.contact_email ? String(q.contact_email).trim() : null,
    } };
  },
  async run(v) {
    return buildFiles(v);
  },
};

export default discoveryFilesTool;

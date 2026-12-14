// x402-manifest-forge: seller-side generator for a compliant /.well-known/x402
// manifest resource entry. Given a tool name, endpoint URL, price in USDC and a
// description, returns ready-to-paste x402 v2 JSON (resource + accepts with
// exact scheme on Base USDC) plus sanity checks on the description length and
// price, and Bazaar metadata hints. Complements the seller audit suite.
// Charged $0.005 when the manifest resolves; bad input costs nothing.

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

export const manifestForgeTool = {
  slug: "x402-manifest-forge",
  path: "/api/x402/x402-manifest-forge",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Manifest Forge",
  tags: ["x402", "manifest", "seller", "generator", "base"],
  description:
    "Selling a paid API and stuck on the /.well-known/x402 manifest? Send your tool name, endpoint URL, price in USDC and description, and get back a ready-to-paste x402 v2 resource JSON: exact scheme on Base USDC, sanity-checked description length (500-char limit), price multiplied to atomic units, plus Bazaar metadata hints that directories parse. Charged when the manifest resolves. $0.005 USDC on Base. Preview at /api/x402/x402-manifest-forge-preview.",
  params: {
    name: { description: "Tool name, e.g. My Weather Tool" },
    endpoint: { description: "Paid endpoint URL, e.g. https://mysite.com/api/tool" },
    price: { description: "Price per call in USDC, e.g. 0.003" },
    description: { description: "Tool description shown to agents (max 500 chars)" },
    payto: { description: "Optional pay-to wallet; defaults to a placeholder you must replace" },
  },
  required: ["name", "endpoint", "price", "description"],
  exampleQuery: { name: "My Weather Tool", endpoint: "https://mysite.com/api/weather", price: "0.002", description: "Instant weather by city for AI agents. Charged per call." },
  outputSchema: {
    type: "object",
    properties: { manifest: { type: "object" }, warnings: { type: "array" }, "bazaar_hints": { "type": "object" } },
    required: ["manifest", "warnings"],
  },
  outputExample: {
      "manifest": {
        "resources": [
          {
            "url": "https://mysite.com/api/weather",
            "method": "GET",
            "description": "Instant weather by city for AI agents. Charged per call.",
            "accepts": [
              {
                "scheme": "exact",
                "network": "eip155:8453",
                "maxAmountRequired": "2000",
                "asset": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
                "payTo": "0xYOUR_WALLET"
              }
            ]
          }
        ]
      },
      "bazaar_hints": {
        "note": "paste into your /.well-known/x402 under resources; add extensions.bazaar with info.input/output JSON Schema so directories can advertise your tool",
        "info_input_example": {
          "queryParams": {
            "q": {
              "type": "string",
              "description": "your input"
            }
          },
          "required": [
            "q"
          ]
        },
        "name_used_for_bazaar": "My Weather Tool"
      },
      "warnings": [
        "description under 60 chars: add what the tool returns and when it charges"
      ]
    },
  validate(q) {
    const name = String(q?.name || "").trim();
    const endpoint = String(q?.endpoint || "").trim();
    const desc = String(q?.description || "").trim();
    const price = Number(String(q?.price ?? "").trim());
    if (!name || name.length > 100) return { ok: false, error: "invalid_name", hint: "1-100 chars" };
    if (!/^https?:\/\/[^\s]+$/.test(endpoint) || endpoint.length > 300) return { ok: false, error: "invalid_endpoint", hint: "https://yoursite.com/api/tool" };
    if (!Number.isFinite(price) || price <= 0 || price > 1000) return { ok: false, error: "invalid_price", hint: "like 0.003" };
    if (!desc || desc.length > 500) return { ok: false, error: "invalid_description", hint: "1-500 chars (directories enforce the 500 limit)" };
    return { ok: true, value: { name, endpoint, price, desc } };
  },
  async run(v) {
    const atomic = Math.round(v.price * 1e6);
    const warnings = [];
    if (atomic < 1000) warnings.push("price under $0.001: directories and buyers may round to zero");
    if (atomic > 500000) warnings.push("price over $0.50: rare in the catalog; consider a cheaper per-call tier");
    if (v.desc.length > 480) warnings.push("description is close to the 500-char limit; directories may trim it");
    if (!/^x402|api|tool|agent/i.test(v.name)) warnings.push("name does not mention the tool's domain; agents search by keywords");
    if (v.desc.length < 60) warnings.push("description under 60 chars: add what the tool returns and when it charges");
    const manifest = {
      resources: [
        {
          url: v.endpoint,
          method: "GET",
          description: v.desc,
          accepts: [
            {
              scheme: "exact",
              network: "eip155:8453",
              maxAmountRequired: String(atomic),
              asset: USDC,
              payTo: "0xYOUR_WALLET",
            },
          ],
        },
      ],
    };
    const bazaarHints = {
      note: "paste into your /.well-known/x402 under resources; add extensions.bazaar with info.input/output JSON Schema so directories can advertise your tool",
      info_input_example: { queryParams: { q: { type: "string", description: "your input" } }, required: ["q"] },
      name_used_for_bazaar: v.name,
    };
    return { ok: true, result: { manifest, bazaar_hints: bazaarHints, warnings } };
  },
};

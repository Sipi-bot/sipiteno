import { withX402RequestLog } from "../_lib/x402-request-log.mjs";
// Catalog gateway: GET /api/x402 with no tool slug. Agent scanners (and the
// x402 discovery probes on /api) look for a real 402 x402 challenge here, and
// a paid call gets the full tool catalog listing. Free previews stay at
// /api/x402/<tool>-preview and the machine registry at /.well-known/x402.
import { servePaid } from "../_lib/x402-paid.mjs";
import fs from "fs";
import path from "path";

const REGISTRY = path.join(process.cwd(), "public", ".well-known", "x402");

function loadResources() {
  try {
    const wk = JSON.parse(fs.readFileSync(REGISTRY, "utf8"));
    return {
      count: wk.resources.length,
      tools: wk.resources.map((r) => ({
        url: r.url,
        price_usdc: r.price_usdc ?? null,
        methods: r.methods,
        category: r.category,
        description: r.description,
      })),
    };
  } catch {
    return { count: null, tools: [], registry: "https://sipiteno.com/.well-known/x402" };
  }
}

export const catalogGatewayTool = {
  slug: "catalog",
  path: "/api/x402",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Tool Catalog",
  tags: ["x402", "catalog", "ai-agents"],
  description:
    "The full paid Sipiteno x402 tool catalog in one call: every endpoint URL, category, description and USDC price. Free previews exist for every tool at /api/x402/<tool>-preview. $0.005 on Base. Also the site-level x402 402 discovery probe target on /api.",
  params: {},
  required: [],
  exampleQuery: {},
  outputSchema: { type: "object", properties: { count: { type: "number" }, tools: { type: "array" } }, required: ["count", "tools"] },
  outputExample: { count: 311, tools: [{ url: "https://sipiteno.com/api/x402/x402-delivery-proof", price_usdc: 0.005 }] },
  validate(q) {
    return { ok: true, value: {} };
  },
  async run(v) {
    const r = loadResources();
    return {
      ok: true,
      result: {
        count: r.count,
        tools: r.tools,
        free_previews: "GET /api/x402/<tool>-preview for a sample of any tool, no payment",
        machine_registry: "https://sipiteno.com/.well-known/x402",
        llms_txt: "https://sipiteno.com/llms.txt",
        openapi: "https://sipiteno.com/openapi.json",
      },
    };
  },
};

async function handler(req, res, deps = {}) {
  return servePaid(catalogGatewayTool, req, res, deps);
}

export default withX402RequestLog(handler);

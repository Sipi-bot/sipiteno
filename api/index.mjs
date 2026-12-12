// GET /api — the x402 discovery gateway for the whole API surface. Agent
// scanners probe the site root /api path for a real 402 x402 challenge; this
// serves the same paid tool catalog as /api/x402 (same price, same payTo,
// same verify -> settle flow). A paid call returns the full catalog listing.
import { servePaid } from "./_lib/x402-paid.mjs";
import { catalogGatewayTool } from "./x402/index.mjs";

const apiGatewayTool = { ...catalogGatewayTool, slug: "api-catalog", path: "/api" };

export default async function handler(req, res, deps = {}) {
  return servePaid(apiGatewayTool, req, res, deps);
}

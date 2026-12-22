# Sipiteno

Homepage: https://sipiteno.com (tool catalog and prices: https://sipiteno.com/x402-catalog)

Sipiteno Agent Pre-checks: 624 pay-per-call x402 tools on Base (USDC) - agent pre-checks, compliance, economics and data APIs under one catalog. No API keys, no signup for callers - each call is paid per use via the x402 protocol.

## Endpoints

- MCP server: `https://sipiteno.com/mcp` (streamable HTTP, Registry name `com.sipiteno/agent-prechecks`)
- Tool catalog with prices: `https://sipiteno.com/llms-full.txt`
- Free tool list + pricing: MCP tool `list_tools_pricing` or `https://sipiteno.com/.well-known/x402`
- OpenAPI spec: `https://sipiteno.com/openapi.json`
- Postman collection (all 623 operations, importable by URL): `https://sipiteno.com/postman_collection.json`
- Agent discovery: `https://sipiteno.com/agent.json` and `https://sipiteno.com/llms.txt`

## Free previews

Most tools expose a free preview at `/api/x402/<tool>-preview` (rate-limited, no charge). Paid calls require an x402 payment; on `402 Payment Required` retry with the payment header as described in the challenge.

## Wallet

Payments settle in USDC on Base to the payTo published in `https://sipiteno.com/.well-known/x402`.

## Deployment

Static site + Vercel serverless functions (`api/`). Prod deploys serve the prebuilt output in `.vercel/output/` (see `builds.json`); copy changed `public/` files into `.vercel/output/static/` before `vercel deploy --prod --prebuilt`.

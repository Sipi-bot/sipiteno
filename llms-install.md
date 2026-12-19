# Install Sipiteno Agent Pre-checks (MCP)

Remote MCP server, no API key needed. Calls are paid per use with USDC on Base via the x402 protocol. Hosted endpoint: `https://sipiteno.com/mcp` (streamable HTTP).

## Claude / Cline / any MCP client

Add to your client's MCP config (remote, streamable HTTP):

```json
{
  "mcpServers": {
    "sipiteno": {
      "type": "url",
      "url": "https://sipiteno.com/mcp"
    }
  }
}
```

## What you get

- 620+ pay-per-call tools: agent pre-checks, sanctions/compliance screens, crypto and market data, cost estimates, validators.
- No signup, no API keys. A funded x402 wallet (Base, USDC) pays per call automatically.
- Full catalog with per-tool prices: `https://sipiteno.com/llms-full.txt`

## Verify it is live

```bash
curl -s -X POST https://sipiteno.com/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"probe","version":"1.0"}}}'
```

Repo: https://github.com/Sipi-bot/sipiteno
Homepage: https://sipiteno.com

Your AI agent can pay for API calls by itself. Here is how to wire it up with MCP + x402.

## The problem with agents and APIs

If you have built any agent workflow that calls external APIs, you know the ritual: create an account, generate an API key, store the key, watch the monthly minimum, hope the agent does not burn your quota. For a workflow that needs a handful of one-off calls, a subscription is a poor fit.

HTTP has had an answer to this since 1997. Status code 402 means "Payment Required". Almost nobody used it, until now.

## x402: pay per call, in stablecoins

x402 is a protocol built on that old status code. When a client hits an x402 endpoint without payment, the server answers 402 with a price and payment details. The client sends a signed USDC micropayment on Base, replays the request, and gets the data. No API keys, no accounts, no monthly minimum. Cost per call: fractions of a cent to a few cents, priced per endpoint.

For an autonomous agent this is the native model. The agent does not have a credit card. It can have a wallet.

## MCP: discovery for machines

Paying is half the problem. The other half is finding the right tool. MCP (Model Context Protocol) solves discovery: your agent connects to one server, lists the available tools with their descriptions and schemas, and picks what it needs.

I run a catalog that combines both: 624+ pay-per-call tools exposed over MCP, settled in USDC on Base. Categories include sanctions and compliance pre-checks (static OFAC data), economics and market data, and general data lookups. 33 of the tools are completely free, no signup.

## Wire it up in 30 seconds

Add the server to any MCP client (Claude Desktop, Cursor, or your own stack):

```json
{
  "mcpServers": {
    "sipiteno": {
      "url": "https://sipiteno.com/mcp"
    }
  }
}
```

The agent lists the tools, and every tool description tells it exactly what it costs and what it returns. When it calls a paid one, the x402 flow handles payment automatically, no human in the loop.

To browse the catalog like a human instead, everything is listed at [sipiteno.com](https://sipiteno.com). The OFAC check tools work against a rebuilt static dataset, so they are fast and deterministic.

## Why this matters

Agents that can pay for their own tools stop being demos. A pre-check that costs half a cent is worth running every time, and the cost model means an agent can decide for itself whether a call is worth it. That is the shift: from "here is a hardcoded API key" to "here is a market of tools, buy what you need, per call".

If you build agent workflows, try the free tools first. If a paid endpoint saves you an API integration, it already paid for itself.

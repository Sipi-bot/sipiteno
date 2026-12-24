# YouTube script: "How to call paid APIs from Claude (no API keys, ~$0.003 per call)"

Working title options (A/B thumbnail):
1. "Claude just paid an API with crypto. Here's the whole flow."
2. "No signup, no API keys: how AI agents pay per call"

Length target: 5-7 min. On-screen demo: terminal + Claude with connector.

## Hook (0:00-0:20)
"I'm going to ask Claude to screen a company against sanctions lists. Claude has never seen this API. There's no signup, no API key, no subscription. The agent pays three tenths of a cent, and you get the answer. Watch."

[Screen: terminal POST to https://sipiteno.com/api/x402/sanctions-screen -> raw 402 challenge]

## What just happened (0:20-1:00)
- That 402 is the old HTTP "Payment Required" code, revived as a standard: x402.
- The 402 body carries a price and a wallet address. The client settles in USDC on Base, retries, gets the answer.
- Why it matters: agents can't sign up for things. They can hold a wallet. Payment = login.

## Live demo (1:00-3:30)
1. Add connector in Claude: Settings > Connectors > Add custom connector > paste https://sipiteno.com/mcp (674 tools).
2. Ask: "Run a sanctions screen on Sipiteno Ltd and check this IBAN."
3. Show Claude picking the tool, paying, returning structured result.
4. Show the free preview variant: same tool, sample input, 200, $0.

## Why per-call beats your monthly bill (3:30-4:30)
- Agents idle most of the day. Subscriptions bill idle. Per-call doesn't.
- Prices are fractions of a cent, so "checking before you spend" costs nothing.
- The free preview exists on every endpoint: the agent grades the seller before paying.

## For API owners (4:30-6:00)
- This is not just for buyers. Your API can be machine-payable in an afternoon:
  1. price endpoints $0.002-$0.01
  2. return a self-sufficient 402 challenge
  3. plug in a facilitator (they verify USDC on Base for you)
  4. publish /.well-known/x402 manifest + llms.txt
  5. list in the official MCP registry and the x402 catalogs
- Free kit that walks through every check: kit.sipi.bot
- Seller safety grading exists - agents check YOU before paying. Run it on yourself: sipiteno.com/x402-seller-safe

## CTA (6:00-6:30)
- Setup guide for Claude/ChatGPT/Cursor: sipiteno.com/connect
- Full catalog with free previews: sipiteno.com/x402-tools
- Comment prompt: "What would your agent buy with its own wallet?"

## Description block (paste)
Learn how AI agents pay for APIs without accounts or API keys. Full x402 walkthrough:
connect Claude (or ChatGPT/Cursor) to 673 paid tools via MCP, see a real per-call USDC
settlement on Base, and learn how to make your own API machine-payable in an afternoon.
Links: setup guide https://sipiteno.com/connect | catalog https://sipiteno.com/x402-tools |
free listing kit https://kit.sipi.bot | x402 explainer https://sipiteno.com/what-is-x402
Chapters: 0:00 live demo 0:20 how x402 works 1:00 Claude setup 3:30 pricing 4:30 sell your own API 6:00 links

Tags: x402, MCP, Claude connectors, AI agent payments, USDC, Base, machine payable API

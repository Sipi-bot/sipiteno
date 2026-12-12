# API Moat Audit - 333 tools - 2026-12-13

Frame: agents in ChatGPT/Claude/Gemini call CONNECTED tools (MCP/connectors); 
quantity doesn't help. Value = what the model cannot get itself: exclusive data, 
real-world action, guaranteed freshness, regional niche. Two questions per tool: 
repeat purchases? and can the model self-serve within 12 months?

## Category counts

- other: 145
- math_selfserve: 140
- wrapper_risk: 18
- composite_verdict: 15
- verification_action: 8
- regional_niche: 7

Tier A (moat, keep+promote): 13 | C (rework or fold): 285 | D (wrapper risk, sunset candidates): 18

## Tier A - moat tools (promote to MCP lane + SEO)

- csv-preflight [verification_action] https://sipiteno.com/api/x402/csv-preflight
- list402 [verification_action] https://sipiteno.com/api/x402/list402
- preflight [verification_action] https://sipiteno.com/api/x402/preflight
- sign-or-stop [verification_action] https://sipiteno.com/api/x402/sign-or-stop
- check-endpoint [verification_action] https://sipiteno.com/api/x402/x402-check-endpoint
- agent-trust-ladder [composite_verdict] https://sipiteno.com/api/x402/x402-agent-trust-ladder
- agent-market-share [composite_verdict] https://sipiteno.com/api/x402/x402-agent-market-share
- agent-accountant-loop [composite_verdict] https://sipiteno.com/api/x402/x402-agent-accountant-loop
- registry-noise-index [composite_verdict] https://sipiteno.com/api/x402/x402-registry-noise-index
- delivery-proof [verification_action] https://sipiteno.com/api/x402/x402-delivery-proof
- dispute-pack [verification_action] https://sipiteno.com/api/x402/x402-dispute-pack
- settle-verify [verification_action] https://sipiteno.com/api/x402/x402-settle-verify
- seller-safety [composite_verdict] https://sipiteno.com/api/x402/x402-seller-safety

## Tier D - wrapper risk (next next assistants self-serve these; fold into bundles or sunset)

- company-enrich
- trending-coins
- web-search
- byte-size
- card-validate
- color-contrast
- duration-format
- filename-clean
- geo-distance
- grammar-count
- jwt-decode
- list-format
- mac-info
- sentences
- text-wrap
- toml-json
- url-parse
- word-frequency

## Verdict

The catalog's moat concentrates in composite buyer-trust verdicts (seller-safety family), 
verification actions (dispute-pack, delivery-proof, preflights) and the regional slice 
(UK/EU registers, VAT, IBAN). The long tail of calculators is model-self-serve within 12 months - 
its value is only as free funnels/SEO into the moat tools, not as standalone paid products. 
Recommended single-API 60-day repeat-buyer test: the composite trust verdict family 
(seller-safety + payto-stability + price-drift bundled as ONE 'can I pay this seller' endpoint), 
because it is repeat-purchase by design (every new seller an agent pays), draws on cross-source 
data a model cannot fetch in one shot, and already has third-party proof (the402.dev, jaypay, Ontario).

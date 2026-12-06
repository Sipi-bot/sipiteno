# Source Search — registry listing drafts (6 Dec 2026, Europe/Athens)

**Status: DRAFT ONLY. Do not submit, post, or publish.** Each listing needs a separate yes from Maryan. payTo must stay `0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85`. Provider name: Sipiteno. Contact: sales@sipiteno.com.

The production URL below is the *intended* URL after a future prod deploy (also needs a yes). The tool is currently only on a protected preview: https://sipiteno-mqf7rfuay-sipiteno.vercel.app (Vercel auth; `vercel curl`).

## 1. Coinbase x402 Bazaar / PayAPI-style listing
How (when permitted): Bazaar typically indexes after a CDP-facilitated settle on a public URL; PayAPI can also take `POST https://payapi.market/api/agent/submit-listing` with `url` + `contact_email`. Do neither until Maryan says yes. A first prod CDP settle would effectively list the endpoint — that is why prod deploy itself needs a yes.

- URL: https://sipiteno.com/api/x402/source-search?q=solid+state+battery+electrolyte
- Category: Data (alt: Tools / Search)
- Short: Citable search over Wikipedia, Crossref and OpenAlex. Pay only for useful results.
- Description: An agent sends a query and gets deduplicated, citable results (title, https URL or DOI, year, venue, citation count, licence line) from open sources: Wikipedia (CC BY-SA 4.0), Crossref bibliographic metadata (facts / CC0; abstracts are not returned), and OpenAlex (CC0). Price $0.003 USDC on Base, x402 v2 exact scheme. The caller sets `min_useful` (default 1). Payment is settled only if at least that many results actually contain the query terms (every term of 6+ characters must match). Empty or off-topic results return HTTP 404 `no_useful_results` and are not charged. Upstream failure is HTTP 502, not charged. Not a general web search and not a substitute for Exa ($0.004–$0.015, settlement starts in parallel with processing). No LLM, no personal-data enrichment, no publisher-copyright abstracts. Free: 20 useful searches per wallet per UTC day via Sign-In-With-X; 1,000/day global cap, shared with Sign-or-Stop. Free preview at `/api/x402/source-search-preview` never settles.
- Input: `q` (required), `sources` (optional: wikipedia,crossref,openalex), `limit` (1-10, default 5), `min_useful` (1..limit, default 1), `lang` (Wikipedia language, default en), `year_from` (optional).
- Network / asset / amount / payTo: Base (`eip155:8453`), USDC `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`, 3000 atomic ($0.003), payTo `0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85`.

## 2. x402-list
- Name: Sipiteno Source Search
- Endpoint: GET https://sipiteno.com/api/x402/source-search
- Price: $0.003 USDC / useful call (not charged on empty or off-topic results)
- Networks: Base
- One-line: Citable Wikipedia / Crossref / OpenAlex search; you pay only when results match your query terms.
- Docs: OpenAPI fragment (draft), /.well-known/x402, https://sipiteno.com/llms.txt (line is also a draft).

## 3. Agent Service Directory
- Name: Sipiteno Source Search (x402)
- Type: Payable API
- Description: Same text as section 1 (short + description).
- Pricing: POST/GET $0.003 USDC on Base; 404 and 502 are not billed. Preview is free.
- Constraints to state: not general web search; sources are scholarly and encyclopedic only; GDPR: no author names or other personal data in the payload.

## 4. BlockRun “x402 Services” directory
- Listing rules for this directory were not verified on 6 Dec 2026. Do not submit until the rules are checked and Maryan says yes.
- Proposed one-line: Sipiteno Source Search — $0.003 USDC on Base, charged only when Wikipedia/Crossref/OpenAlex return useful, citable hits.
- Endpoint and payTo as above. Not an LLM and not a voice product (no Omilia conflict).

## 5. MCP registry note (official MCP registry / Smithery / PulseMCP)
These registries are metadata, not a checkout. Official registry has no price field (verified earlier). Draft server name remains `com.sipiteno/agent-prechecks`. Add tool `source_search` to the existing server description only after a prod deploy yes. Do not file a new server or spam registries.

// Discovery metadata overrides (Grok Bot Sipi, 16 Dec 2026, Maryan t3605u "make agents find us").
// Why: CDP Bazaar search is hybrid (text + quality). Top-ranked rivals use keyword-first serviceName,
// 8 search-phrased tags and bazaar.category/tags in the extension; ours led with the brand word.
// Only the 402 discovery fields change. Prices, params, behaviour unchanged.
export const DISCOVERY_META = {
  "mydata-precheck": {
    "serviceName": "Greek myDATA Invoice Precheck (AADE e-invoice validation)",
    "descriptionLead": "myDATA invoice pre-check by Sipiteno (AADE v2.0.2 rules, E3 classifications). ",
    "tags": [
      "mydata",
      "aade",
      "greece",
      "e-invoicing",
      "invoice-validation",
      "e3-classification",
      "vat",
      "accounting-agents"
    ],
    "category": "data"
  },
  "sanctions-screen": {
    "serviceName": "Sanctions Screening API (OFAC SDN + Consolidated)",
    "descriptionLead": "Sanctions check by Sipiteno. ",
    "tags": [
      "sanctions-screening",
      "sanctions-check",
      "ofac-screening",
      "ofac",
      "sdn",
      "aml",
      "kyc",
      "compliance"
    ],
    "category": "data"
  },
  "package-guard": {
    "serviceName": "Package Safety Check for npm and PyPI (hallucinated package detection)",
    "descriptionLead": "npm/PyPI package safety check by Sipiteno (slopsquatting, hallucinated packages). ",
    "tags": [
      "package-check",
      "npm",
      "pypi",
      "slopsquatting",
      "hallucinated-package",
      "supply-chain-security",
      "dependency-check",
      "coding-agents"
    ],
    "category": "data"
  },
  "vat-check": {
    "serviceName": "EU VAT Number Validation (VIES)",
    "descriptionLead": "EU VAT number validation by Sipiteno (VIES). ",
    "tags": [
      "vat-validation",
      "vat-check",
      "vies",
      "eu-vat",
      "b2b",
      "invoicing",
      "kyb",
      "compliance"
    ],
    "category": "data"
  },
  "web-search": {
    "serviceName": "Web Search API (clean JSON results)",
    "descriptionLead": "Web search API by Sipiteno for agents. ",
    "tags": [
      "web-search",
      "search-api",
      "search",
      "serp",
      "web",
      "research",
      "links",
      "brave"
    ],
    "category": "data"
  },
  "page-read": {
    "serviceName": "Read Web Page as Markdown (URL to clean text)",
    "descriptionLead": "Web page reader by Sipiteno: URL to markdown for agents. ",
    "tags": [
      "web-scraping",
      "url-to-markdown",
      "page-read",
      "web-reader",
      "markdown",
      "scraping",
      "content-extraction",
      "research"
    ],
    "category": "data"
  },
  "uk-officers-psc": {
    "serviceName": "UK Company Officers and PSC (Companies House)",
    "descriptionLead": "UK company directors and PSC lookup by Sipiteno. ",
    "tags": [
      "companies-house",
      "uk-company",
      "company-officers",
      "directors",
      "psc",
      "beneficial-owners",
      "kyb",
      "due-diligence"
    ],
    "category": "data"
  },
  "token-safety": {
    "serviceName": "Token Safety Check for Base ERC-20 (rug and honeypot risk)",
    "descriptionLead": "Token safety by Sipiteno. ",
    "tags": [
      "token-safety",
      "token-check",
      "rug-check",
      "honeypot",
      "erc20",
      "base",
      "scam-detection",
      "trading-agents"
    ],
    "category": "data"
  },
  "domain-trust": {
    "serviceName": "Domain Trust Check (WHOIS/RDAP age, DNS, SPF, DMARC)",
    "descriptionLead": "Domain trust and phishing risk check by Sipiteno. ",
    "tags": [
      "domain-check",
      "domain-trust",
      "whois",
      "rdap",
      "dns",
      "dmarc",
      "phishing",
      "due-diligence"
    ],
    "category": "data"
  },
  "payment-proof": {
    "serviceName": "Verify Payment on Base (USDC transaction proof)",
    "descriptionLead": "Verify payment, by Sipiteno. ",
    "tags": [
      "payment-verification",
      "verify-payment",
      "transaction-check",
      "usdc",
      "base",
      "x402",
      "proof-of-payment",
      "onchain"
    ],
    "category": "data"
  },
  "injection-screen": {
    "serviceName": "Prompt Injection Detection (screen untrusted text)",
    "descriptionLead": "By Sipiteno. ",
    "tags": [
      "prompt-injection",
      "prompt-injection-detection",
      "llm-security",
      "guardrails",
      "agent-safety",
      "jailbreak-detection",
      "rag",
      "content-screening"
    ],
    "category": "data"
  },
  "iban-check": {
    "serviceName": "IBAN Validation and BIC Check",
    "descriptionLead": "IBAN validation by Sipiteno (check digits, country format, SEPA, BIC). ",
    "tags": [
      "iban-validation",
      "iban-check",
      "iban",
      "bic",
      "swift",
      "sepa",
      "payments",
      "bank-details"
    ],
    "category": "data"
  },
  "gas-fees": {
    "serviceName": "Gas Fees Ethereum and Base (gas price in gwei)",
    "descriptionLead": "Gas fees by Sipiteno. ",
    "tags": [
      "gas-fees",
      "gas-price",
      "gas-tracker",
      "ethereum",
      "base",
      "gwei",
      "crypto",
      "trading-agents"
    ],
    "category": "data"
  }
};
export function discoveryFor(tool) {
  const m = DISCOVERY_META[tool.slug];
  let description = tool.description;
  if (m && m.descriptionLead) {
    const full = m.descriptionLead + tool.description;
    const noPrice = m.descriptionLead + tool.description.replace(/\s*\$[0-9.]+ USDC on Base\./, "");
    description = full.length <= 500 ? full : noPrice.length <= 500 ? noPrice : tool.description;
  }
  return {
    serviceName: (m && m.serviceName) || tool.serviceName,
    description,
    tags: (m && m.tags) || tool.tags,
    category: (m && m.category) || undefined,
  };
}

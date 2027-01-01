// Discovery metadata overrides (Grok Bot Sipi, 16 Dec 2026, Maryan t3605u "make agents find us").
// Why: CDP Bazaar search is hybrid (text + quality). Top-ranked rivals use keyword-first serviceName,
// 8 search-phrased tags and bazaar.category/tags in the extension; ours led with the brand word.
// Only the 402 discovery fields change. Prices, params, behaviour unchanged.
export const DISCOVERY_META = {
  "mydata-precheck": {
    "serviceName": "Greek myDATA e-invoice precheck (AADE rules)",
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
    "category": "compliance"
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
      "compliance"
    ],
    "category": "compliance"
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
    "category": "compliance"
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
      "compliance"
    ],
    "category": "compliance"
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
    "descriptionLead": "by Sipiteno. ",
    "tags": [
      "prompt-injection",
      "prompt-injection-detection",
      "llm-security",
      "guardrails",
      "agent-safety",
      "jailbreak-detection",
      "rag",
      "compliance"
    ],
    "category": "compliance"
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
      "compliance"
    ],
    "category": "compliance"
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
  },
  "vendor-legal-audit": {
    "serviceName": "Vendor Legal and ToS Risk Audit",
    "descriptionLead": "Vendor legal audit by Sipiteno. ",
    "tags": [
      "vendor-legal-audit",
      "tos-audit",
      "privacy-policy",
      "dpa",
      "vendor-risk",
      "legal",
      "kyb",
      "compliance"
    ],
    "category": "compliance"
  },
  "eori-check": {
    "serviceName": "EU EORI Number Validation (EOS)",
    "descriptionLead": "EORI check by Sipiteno. ",
    "tags": [
      "eori",
      "eori-check",
      "eu-customs",
      "eos",
      "kyb",
      "import",
      "export",
      "compliance"
    ],
    "category": "compliance"
  },
  "fatca-giin-check": {
    "serviceName": "FATCA GIIN Validation (IRS FFI list)",
    "descriptionLead": "FATCA GIIN check by Sipiteno. ",
    "tags": [
      "fatca",
      "giin",
      "irs-ffi",
      "kyc",
      "kyb",
      "onboarding",
      "banking",
      "compliance"
    ],
    "category": "compliance"
  },
  "security-txt-audit": {
    "serviceName": "security.txt RFC 9116 Audit",
    "descriptionLead": "security.txt audit by Sipiteno. ",
    "tags": [
      "security-txt",
      "rfc9116",
      "vulnerability-disclosure",
      "vendor-risk",
      "security",
      "hygiene",
      "audit",
      "compliance"
    ],
    "category": "compliance"
  }
};
const COMPLIANCE_DISCOVERY_SLUGS = new Set([
  "sanctions-screen",
  "vat-check",
  "vendor-legal-audit",
  "iban-check",
  "injection-screen",
  "package-guard",
  "eori-check",
  "fatca-giin-check",
  "security-txt-audit",
  "domain-trust",
]);
export function shortServiceName(name) {
  const s = String(name || "").trim().replace(/\s+/g, " ");
  if (s.length <= 32) return s;
  // Descriptive tail after "(" or ":" is dropped whole, never cut mid-word.
  const head = s.split(/\s*[(::]/)[0].trim();
  if (head && head !== s && head.length >= 8 && head.length <= 32) return head;
  // x402 Bazaar discards service names longer than 32 characters. Drop only
  // the redundant brand prefix, keeping the descriptive whole words.
  const descriptive = s.startsWith("Sipiteno ") && s.length > "Sipiteno ".length
    ? s.slice("Sipiteno ".length).trim()
    : s;
  if (descriptive.length <= 32) return descriptive;
  const words = descriptive.split(" ");
  let kept = "";
  for (const word of words) {
    const candidate = kept ? kept + " " + word : word;
    if (candidate.length > 32) break;
    kept = candidate;
  }
  // A single word longer than the limit cannot preserve a word boundary.
  if (!kept) return words[0].slice(0, 32);
  kept = kept.replace(/(?:[\s,;:&\-]+|\s+(?:and|of|the|for|to|with|in|on|a|an))+$/i, "").trim();
  return kept || words[0];
}

export function discoveryFor(tool) {
  const m = DISCOVERY_META[tool.slug];
  let description = tool.description;
  if (m && m.descriptionLead) {
    const full = m.descriptionLead + tool.description;
    const noPrice = m.descriptionLead + tool.description.replace(/\s*\$[0-9.]+ USDC on Base\./, "");
    description = full.length <= 500 ? full : noPrice.length <= 500 ? noPrice : tool.description;
  }
  if (COMPLIANCE_DISCOVERY_SLUGS.has(tool.slug) && !/by Sipiteno/i.test(description)) {
    description = ("by Sipiteno. " + description).slice(0, 500);
  }
  const rawTags = (m && m.tags) || tool.tags || [];
  const tags = [...new Set(rawTags.map((t) => String(t).slice(0, 32)).filter(Boolean))].slice(0, 5);
  if (COMPLIANCE_DISCOVERY_SLUGS.has(tool.slug) && !tags.includes("compliance")) {
    tags.splice(Math.min(4, tags.length), tags.length >= 5 ? 1 : 0, "compliance");
  }
  const category = COMPLIANCE_DISCOVERY_SLUGS.has(tool.slug)
    ? "compliance"
    : ((m && m.category) || tool.category || tags.find((t) => t !== "x402") || "x402");
  return {
    serviceName: shortServiceName((m && m.serviceName) || tool.serviceName || tool.slug),
    description,
    tags,
    category: String(category).slice(0, 32),
  };
}

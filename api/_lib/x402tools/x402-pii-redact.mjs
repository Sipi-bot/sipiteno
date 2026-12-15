// x402-pii-redact: scrub personal data from text an agent is about to send to a
// third-party API or LLM. Dec 2026 market signal: PII redaction was the first
// tool buyers paid for on a competitor catalog. Pure deterministic regex masking:
// emails, phones, Luhn-valid cards, SSN-like, API keys, IPv4 - replaced with
// typed placeholders, never deleted. Charged $0.001 when the text is scrubbed.

function luhnOk(digits) {
  let sum = 0, dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (dbl) { d *= 2; if (d > 9) d -= 9; }
    sum += d; dbl = !dbl;
  }
  return sum % 10 === 0;
}

export const piiRedactTool = {
  slug: "x402-pii-redact",
  path: "/api/x402/x402-pii-redact",
  method: "GET",
  priceAtomic: 1000,
  priceLabel: "0.001",
  serviceName: "Sipiteno PII Redact",
  tags: ["x402", "pii", "privacy", "agents"],
  description:
    "x402-pii-redact: Scrub personal data from text an agent is about to send to a third-party API or LLM. Emails, phones, Luhn-valid cards, SSN-like IDs, API keys (sk-, pk_, ghp_, AKIA, xox) and IPv4 addresses are replaced with typed placeholders like [EMAIL] and [CARD] - never deleted, so structure survives. Pass keep_domain=true to keep email domains as ***@acme.com. Pure deterministic regex, nothing leaves the function. $0.001 USDC on Base. Free preview at /api/x402/x402-pii-redact-preview.",
  params: {
    text: { description: "Text to scrub, 1-20000 characters" },
    keep_domain: { description: "Optional true/false (default false): keep the domain part of emails as ***@domain" },
  },
  required: ["text"],
  exampleQuery: {
    text: "Contact jane.doe@acme.com or +1 (555) 123-4567. Card 4532015112830366, SSN 123-45-6789, key sk-live9f8e7d6c5b4a3f2e1d0c, from 192.168.1.42.",
  },
  outputSchema: {
    type: "object",
    properties: {
      redacted: { type: "string" },
      counts: {
        type: "object",
        properties: {
          emails: { type: "number" },
          phones: { type: "number" },
          cards: { type: "number" },
          ssn_like: { type: "number" },
          api_keys: { type: "number" },
          ips: { type: "number" },
          total: { type: "number" },
        },
      },
      original_length: { type: "number" },
      redacted_length: { type: "number" },
      checked_at: { type: "string" },
    },
    required: ["redacted", "counts", "original_length", "redacted_length", "checked_at"],
  },
  outputExample: {
    redacted: "Contact [EMAIL] or [PHONE]. Card [CARD], SSN [SSN], key [API_KEY], from [IP].",
    counts: { emails: 1, phones: 1, cards: 1, ssn_like: 1, api_keys: 1, ips: 1, total: 6 },
    original_length: 118,
    redacted_length: 71,
    checked_at: "2026-12-15T10:00:00.000Z",
  },
  validate(q) {
    const text = typeof q?.text === "string" ? q.text : "";
    if (!text.trim() || text.length < 1) return { ok: false, error: "missing_text", hint: "send text= with 1-20000 characters to scrub" };
    if (text.length > 20000) return { ok: false, error: "text_too_long", hint: "text must be 20000 characters or fewer, got " + text.length };
    const kdRaw = String(q?.keep_domain ?? "").trim().toLowerCase();
    if (kdRaw && kdRaw !== "true" && kdRaw !== "false") return { ok: false, error: "invalid_keep_domain", hint: "keep_domain must be true or false" };
    return { ok: true, value: { text, keep_domain: kdRaw === "true" } };
  },
  async run(v) {
    let s = String(v.text);
    const counts = { emails: 0, phones: 0, cards: 0, ssn_like: 0, api_keys: 0, ips: 0, total: 0 };

    // API keys first (prefixed tokens >= 20 chars incl. prefix)
    s = s.replace(/\b(?:sk-|pk_|ghp_|AKIA|xox[baprs]-)[A-Za-z0-9_-]{10,}\b/g, (m) => {
      if (m.length < 20) return m;
      counts.api_keys++;
      return "[API_KEY]";
    });

    // Emails
    s = s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, (m) => {
      counts.emails++;
      if (v.keep_domain) return "***" + m.slice(m.indexOf("@"));
      return "[EMAIL]";
    });

    // Cards: 13-19 digits with optional single spaces/dashes, masked only if
    // Luhn passes. Outer regex grabs a maximal digit-run span; the scanner then
    // finds the earliest Luhn-valid 13-19 digit card inside it, so a valid card
    // sitting next to other digits is not lost to a greedy over-match.
    s = s.replace(/\d[\d -]{10,80}\d/g, (m) => {
      for (let i = 0; i < m.length; i++) {
        if (!/\d/.test(m[i])) continue;
        let digits = 0, j = i;
        while (j < m.length) {
          if (/\d/.test(m[j])) {
            digits++; j++;
            if (digits >= 13 && digits <= 19 && !/\d/.test(m[j] || "")) {
              const cand = m.slice(i, j);
              if (luhnOk(cand.replace(/\D/g, ""))) {
                counts.cards++;
                return m.slice(0, i) + "[CARD]" + m.slice(j);
              }
            }
          } else if ((m[j] === " " || m[j] === "-") && j + 1 < m.length && /\d/.test(m[j + 1])) {
            j++;
          } else break;
        }
      }
      return m;
    });

    // SSN-like: US format
    s = s.replace(/\b\d{3}-\d{2}-\d{4}\b/g, () => {
      counts.ssn_like++;
      return "[SSN]";
    });

    // Phones: 10-15 digit sequences with optional +, spaces, dashes, parens
    s = s.replace(/\+?\(?[\d][\d\s\-().]{8,30}[\d]\b/g, (m) => {
      const digits = m.replace(/\D/g, "");
      if (digits.length < 10 || digits.length > 15) return m;
      counts.phones++;
      return "[PHONE]";
    });

    // IPv4
    s = s.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, (m) => {
      const octets = m.split(".").map(Number);
      if (octets.some((o) => o > 255)) return m;
      counts.ips++;
      return "[IP]";
    });

    counts.total = counts.emails + counts.phones + counts.cards + counts.ssn_like + counts.api_keys + counts.ips;
    return {
      ok: true,
      result: {
        redacted: s,
        counts,
        original_length: v.text.length,
        redacted_length: s.length,
        checked_at: new Date().toISOString(),
      },
    };
  },
};

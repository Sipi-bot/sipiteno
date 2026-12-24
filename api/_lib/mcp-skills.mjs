// Canonical Sipiteno MCP skill (Agent Skills + io.modelcontextprotocol/skills).
// HTTP /SKILL.md and MCP skill://sipiteno-prechecks/SKILL.md must serve these exact bytes.
import { createHash } from "node:crypto";

export const SKILL_NAME = "sipiteno-prechecks";
export const SKILL_URI = "skill://sipiteno-prechecks/SKILL.md";
export const SKILL_HTTP_URL = "https://sipiteno.com/SKILL.md";
export const SKILL_MIME = "text/markdown";
export const SKILLS_EXTENSION_ID = "io.modelcontextprotocol/skills";
export const SKILL_CACHE_TTL_MS = 300000;

export const SKILL_MD = `---
name: sipiteno-prechecks
description: Run a Sipiteno pre-check before an agent pays, signs, or trusts something. Covers picking the right paid tool, using the free preview first, reading the x402 and MPP 402 challenge, and never paying twice on a retry.
---

# Sipiteno pre-checks

Use this skill when a user or agent is about to sign a transaction, pay an invoice, trust a domain, install a package, or pay an unfamiliar x402 endpoint.

## Steps

1. Pick the tool. Call the free MCP tool \`list_tools_pricing\` on https://sipiteno.com/mcp to see tool names and prices.
2. Preview first. Every paid endpoint has a free preview at \`/api/x402/<slug>-preview\`. The catalog preview at \`/api/x402-preview\` lists those URLs. Use a preview to confirm the input is valid before paying.
3. Call the paid tool. An unpaid call returns HTTP 402 with a \`PAYMENT-REQUIRED\` header (x402 v2, USDC on Base and BSC) and a \`WWW-Authenticate: Payment\` header (MPP, method tempo). Pay with whichever rail your wallet supports, then retry the same request with the payment.
4. Read the verdict. Tools such as \`sign_or_stop\` return allow, warn or block with reasons. Do not act on a warn or block without telling the user.
5. Retry safely. If a paid call times out, retry with the same payment proof instead of paying again.

## Useful starting points

- \`sign_or_stop\`: before signing any Base transaction or EIP-712 payload. $0.01, never charged without a verdict, 20 free per wallet per day via sign-in-with-x.
- \`source_search\`: citable search over Wikipedia, Crossref and OpenAlex. $0.005, charged only when enough results contain the query terms.

## Limits

- These are checks, not legal, tax or financial advice.
- Prices come from the live 402 challenge. Trust the challenge, not this file.
`;

export const SKILL_FRONTMATTER = {
  name: "sipiteno-prechecks",
  description: "Run a Sipiteno pre-check before an agent pays, signs, or trusts something. Covers picking the right paid tool, using the free preview first, reading the x402 and MPP 402 challenge, and never paying twice on a retry.",
};

export function skillBytes() {
  return Buffer.from(SKILL_MD, "utf8");
}

export function skillManifestEntry() {
  const bytes = skillBytes();
  return {
    uri: SKILL_URI,
    digest: "sha256:" + createHash("sha256").update(bytes).digest("hex"),
    size: bytes.length,
  };
}

export function skillEntry() {
  return {
    uri: SKILL_URI,
    frontmatter: { ...SKILL_FRONTMATTER },
    resources: [skillManifestEntry()],
  };
}

export function skillResource() {
  return {
    uri: SKILL_URI,
    name: SKILL_NAME,
    title: "Sipiteno pre-checks",
    description: SKILL_FRONTMATTER.description,
    mimeType: SKILL_MIME,
  };
}

export function skillsCapability() {
  return {
    tools: { listChanged: false },
    resources: { listChanged: false },
    extensions: {
      [SKILLS_EXTENSION_ID]: {},
    },
  };
}

export function listSkillsResult() {
  return {
    resultType: "complete",
    skills: [skillEntry()],
    ttlMs: SKILL_CACHE_TTL_MS,
    cacheScope: "public",
  };
}

export function getSkillResult(uri) {
  if (uri !== SKILL_URI) return null;
  return {
    resultType: "complete",
    skill: skillEntry(),
    ttlMs: SKILL_CACHE_TTL_MS,
    cacheScope: "public",
  };
}

export function readSkillResource(uri) {
  if (uri !== SKILL_URI) return null;
  return {
    resultType: "complete",
    contents: [
      {
        uri: SKILL_URI,
        mimeType: SKILL_MIME,
        text: SKILL_MD,
      },
    ],
    ttlMs: SKILL_CACHE_TTL_MS,
    cacheScope: "public",
  };
}

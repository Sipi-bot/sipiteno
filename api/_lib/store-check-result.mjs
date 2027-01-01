// A check counts as a real result only if the backend answered and reached the store for at least one question.
export function isRealResult(result) {
  if (!result || typeof result !== "object" || !Array.isArray(result.questions) || result.questions.length === 0) return false;
  return result.questions.some((q) => q && typeof q === "object" && q.verdict && q.verdict !== "error");
}

// Shared Store Check charge rule for every paid rail (x402 Base, BSC, Celo, Tempo)
// and the free preview: PR #142's isRealResult on the backend answer, extended with
// PR #138's homepage fallback. agentic.reachable is true only when the store homepage
// was a 2xx response with real store content, not an empty, challenge, parked or
// maintenance page (classifyHomepage in store-agentic-health.mjs).
export function storeCheckWouldCharge(backend, agentic) {
  return Boolean(isRealResult(backend) || (agentic && typeof agentic === "object" && agentic.reachable === true));
}

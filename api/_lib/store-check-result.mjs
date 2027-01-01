// A check counts as a real result only if the backend answered and reached the store for at least one question.
export function isRealResult(result) {
  if (!result || typeof result !== "object" || !Array.isArray(result.questions) || result.questions.length === 0) return false;
  return result.questions.some((q) => q && typeof q === "object" && q.verdict && q.verdict !== "error");
}

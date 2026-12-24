// Fail-closed ReDoS guard for x402-regex. Nested quantifiers such as (a+)+$
// are rejected before any match is attempted.

export function isCatastrophicPattern(pattern) {
  const src = String(pattern || "");
  // Nested quantified groups: (a+)+, (a*)*, (.+)+, (.*)*, (a+){2,}, etc.
  if (/\((?:[^()\\]|\\.)*[+*](?:[^()\\]|\\.)*\)\s*[+*{]/.test(src)) return true;
  if (/\((?:[^()\\]|\\.)*\{\d+,?\d*\}(?:[^()\\]|\\.)*\)\s*[+*{]/.test(src)) return true;
  // Quantified group that itself contains a quantified group.
  if (/\((?:[^()]*\([^()]*[+*][^()]*\)[^()]*)\)\s*[+*{]/.test(src)) return true;
  // Adjacent unbounded repeats that explode on overlap: .*.*  .+.+
  if (/(\.\*|\.\+|[^\\][+*]){2,}/.test(src) && /\([^)]*[+*][^)]*\)[+*]/.test(src)) return true;
  return false;
}

export function rejectIfUnsafe(pattern) {
  if (isCatastrophicPattern(pattern)) {
    return {
      ok: false,
      status: 422,
      error: "pattern_too_complex",
      hint: "nested quantifiers and catastrophic backtracking patterns are rejected",
    };
  }
  return { ok: true };
}

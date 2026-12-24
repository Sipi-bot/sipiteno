// IDN / punycode helpers for domain-taking tools.
export function toAsciiDomain(raw) {
  let d = String(raw || "").trim().toLowerCase();
  if (!d) return null;
  d = d.replace(/^https?:\/\//, "").replace(/[/?#].*$/, "").replace(/:\d+$/, "").replace(/\.$/, "");
  if (!d) return null;
  if (/[^\x00-\x7f]/.test(d)) {
    try { d = new URL("http://" + d).hostname; } catch { return null; }
  }
  return d || null;
}

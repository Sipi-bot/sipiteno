// The box's resolver returns fake 198.18.x.x addresses (transparent proxy), which the SSRF guard
// correctly treats as private. For local tests only, resolve via Google DNS-over-HTTPS instead.
export async function dohLookup(host) {
  const out = [];
  for (const type of ["A", "AAAA"]) {
    const r = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(host)}&type=${type}`);
    const d = await r.json();
    for (const a of d.Answer || []) if ((type === "A" && a.type === 1) || (type === "AAAA" && a.type === 28)) out.push({ address: a.data, family: type === "A" ? 4 : 6 });
  }
  if (!out.length) { const e = new Error("ENOTFOUND " + host); e.code = "ENOTFOUND"; throw e; }
  return out;
}

// Live wire-format check on 5 routes: 402, base64 PAYMENT-REQUIRED decodes to a
// structurally valid x402 v2 challenge (x402Version, resource.url, accepts with
// scheme/amount/payTo/network/asset, bazaar extension), exactly ONE mppx tempo
// challenge in WWW-Authenticate.
const routes = [
  "/api/x402/preflight",
  "/api/x402/x402-settlement-survival",
  "/api/x402/x402-shibarium-rail-fit",
  "/api/x402/x402-catalog-shortlist",
  "/api/x402/x402-startup-signal-lookup",
];

let pass = 0, fail = 0;
for (const r of routes) {
  try {
    const res = await fetch("https://sipiteno.com" + r, { signal: AbortSignal.timeout(25000) });
    const pr = res.headers.get("payment-required");
    const wa = res.headers.get("www-authenticate") || "";
    const challenges = (wa.match(/method="/g) || []).length;
    const methods = [...wa.matchAll(/method="([^"]+)"/g)].map((m) => m[1]);
    const d = JSON.parse(Buffer.from(pr, "base64").toString());
    const body = await res.json();
    const a = d.accepts?.[0] || {};
    const ok =
      res.status === 402 &&
      d.x402Version === 2 &&
      typeof d.resource?.url === "string" &&
      a.scheme === "exact" &&
      /^\d+$/.test(a.amount || "") &&
      /^0x[a-fA-F0-9]{40}$/.test(a.payTo || "") &&
      a.network && a.asset &&
      // B1: slim header, full challenge with bazaar extension in the BODY
      !!body?.extensions?.bazaar?.info &&
      !!body?.payment_safety &&
      challenges === 1;
    if (ok) pass++; else fail++;
    console.log(ok ? "PASS" : "FAIL", r,
      "| status", res.status,
      "| challenges", challenges, methods.join("+"),
      "| accepts", d.accepts?.length,
      "| body bazaar", !!body?.extensions?.bazaar?.info,
      "| payment_safety", !!body?.payment_safety);
  } catch (e) {
    fail++;
    console.log("FAIL", r, String(e).slice(0, 90));
  }
}
console.log(`wire-parse ${pass}/${routes.length} pass, ${fail} failed`);

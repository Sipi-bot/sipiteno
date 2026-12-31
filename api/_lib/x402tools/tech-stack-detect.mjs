// Live Tech Stack & Agentic-Readiness Detector (BuiltWith / Wappalyzer agentic analog).
// Inspects real HTTP headers, HTML/script/meta signatures, DNS TXT/MX via Cloudflare DoH,
// and agentic discovery files (/llms.txt, /.well-known/x402.json). Fail-closed on unreachable targets.

const PRIVATE_HOST_RE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|::1|\[::1\]|169\.254\.)/i;

function normalizeTarget(raw) {
  let s = String(raw ?? "").trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  let u;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (!u.hostname || !u.hostname.includes(".") || PRIVATE_HOST_RE.test(u.hostname)) return null;
  return u;
}

const SIGNATURES = [
  // CDN & Hosting
  { name: "Cloudflare", category: "cdn_hosting", header: ["cf-ray", /./i], header2: ["server", /cloudflare/i] },
  { name: "Vercel", category: "cdn_hosting", header: ["x-vercel-id", /./i], header2: ["server", /vercel/i] },
  { name: "Netlify", category: "cdn_hosting", header: ["x-nf-request-id", /./i], header2: ["server", /netlify/i] },
  { name: "AWS CloudFront", category: "cdn_hosting", header: ["x-amz-cf-id", /./i], header2: ["via", /cloudfront/i] },
  { name: "Fastly", category: "cdn_hosting", header: ["x-served-by", /cache-/i], header2: ["x-fastly-request-id", /./i] },
  { name: "Fly.io", category: "cdn_hosting", header: ["fly-request-id", /./i], header2: ["server", /fly\//i] },
  { name: "Render", category: "cdn_hosting", header: ["x-render-origin-server", /./i] },
  { name: "GitHub Pages", category: "cdn_hosting", header: ["server", /github\.com/i] },
  { name: "Nginx", category: "web_server", header: ["server", /nginx/i] },
  // Frameworks & CMS
  { name: "Next.js", category: "framework_cms", header: ["x-nextjs-cache", /./i], html: /__NEXT_DATA__|_next\/static/i },
  { name: "Nuxt", category: "framework_cms", html: /__NUXT__|_nuxt\//i },
  { name: "Astro", category: "framework_cms", html: /astro-island|<meta[^>]+generator[^>]+Astro/i },
  { name: "Remix", category: "framework_cms", html: /__remixContext/i },
  { name: "Gatsby", category: "framework_cms", html: /___gatsby|<meta[^>]+generator[^>]+Gatsby/i },
  { name: "WordPress", category: "framework_cms", html: /wp-content\/|wp-includes\/|<meta[^>]+generator[^>]+WordPress/i },
  { name: "Shopify", category: "ecommerce", header: ["x-shopid", /./i], html: /cdn\.shopify\.com|Shopify\.theme/i },
  { name: "WooCommerce", category: "ecommerce", html: /woocommerce|wc-blocks/i },
  { name: "Webflow", category: "framework_cms", html: /assets\.website-files\.com|data-wf-site|Webflow/i },
  { name: "Framer", category: "framework_cms", html: /framerusercontent\.com|__framer/i },
  { name: "Squarespace", category: "framework_cms", html: /static1\.squarespace\.com|Squarespace/i },
  { name: "Ghost", category: "framework_cms", html: /<meta[^>]+generator[^>]+Ghost|ghost-portal/i },
  { name: "React", category: "frontend", html: /data-reactroot|react-dom|__REACT_DEVTOOLS/i },
  { name: "Vue.js", category: "frontend", html: /data-v-[a-f0-9]{6,}|vue\.runtime/i },
  { name: "Tailwind CSS", category: "frontend", html: /tailwindcss|--tw-ring-offset-shadow/i },
  // Payments & Agent Rails
  { name: "Stripe", category: "payments", html: /js\.stripe\.com|checkout\.stripe\.com|stripe-js/i },
  { name: "Paddle", category: "payments", html: /cdn\.paddle\.com|paddle\.js/i },
  { name: "Lemon Squeezy", category: "payments", html: /lemonsqueezy\.com/i },
  { name: "PayPal", category: "payments", html: /paypal\.com\/sdk\/js|paypalobjects\.com/i },
  { name: "Adyen", category: "payments", html: /checkoutshopper-live\.adyen\.com/i },
  { name: "x402 Protocol", category: "agentic_payments", html: /x402|PAYMENT-REQUIRED|\.well-known\/x402/i },
  // Analytics & Observability
  { name: "Google Analytics 4", category: "analytics", html: /googletagmanager\.com\/gtag\/js|G-[A-Z0-9]{8,}/i },
  { name: "Google Tag Manager", category: "analytics", html: /googletagmanager\.com\/gtm\.js|GTM-[A-Z0-9]+/i },
  { name: "PostHog", category: "analytics", html: /posthog\.com|us\.i\.posthog\.com|eu\.i\.posthog\.com/i },
  { name: "Plausible", category: "analytics", html: /plausible\.io\/js/i },
  { name: "Simple Analytics", category: "analytics", html: /scripts\.simpleanalyticscdn\.com/i },
  { name: "Segment", category: "analytics", html: /cdn\.segment\.com\/analytics\.js/i },
  { name: "Mixpanel", category: "analytics", html: /cdn\.mxpnl\.com|mixpanel/i },
  { name: "Microsoft Clarity", category: "analytics", html: /clarity\.ms\/tag/i },
  { name: "Hotjar", category: "analytics", html: /static\.hotjar\.com/i },
  { name: "Sentry", category: "observability", html: /browser\.sentry-cdn\.com|sentry\.io/i },
  // Marketing, Support & Auth
  { name: "HubSpot", category: "marketing_crm", html: /js\.hs-scripts\.com|hsforms\.net/i },
  { name: "Intercom", category: "support_chat", html: /widget\.intercom\.io|intercomSettings/i },
  { name: "Crisp", category: "support_chat", html: /client\.crisp\.chat/i },
  { name: "Zendesk", category: "support_chat", html: /static\.zdassets\.com/i },
  { name: "Clerk", category: "auth", html: /clerk\.accounts\.dev|clerk-js/i },
  { name: "Auth0", category: "auth", html: /cdn\.auth0\.com|auth0\.com/i },
  { name: "Supabase", category: "backend", html: /supabase\.co|supabase-js/i },
  { name: "Firebase", category: "backend", html: /firebaseapp\.com|gstatic\.com\/firebasejs/i },
];

const DNS_SIGNATURES = [
  { name: "Google Workspace", category: "email_dns", re: /aspmx\.l\.google\.com|google-site-verification|include:_spf\.google\.com/i },
  { name: "Microsoft 365", category: "email_dns", re: /mail\.protection\.outlook\.com|include:spf\.protection\.outlook\.com|MS=ms/i },
  { name: "Cloudflare Email / DNS", category: "email_dns", re: /route\d\.mx\.cloudflare\.net|include:_spf\.mx\.cloudflare\.net/i },
  { name: "Resend", category: "email_dns", re: /resend\.com|amazonses\.com/i },
  { name: "SendGrid", category: "email_dns", re: /include:sendgrid\.net/i },
  { name: "Postmark", category: "email_dns", re: /spf\.mtasv\.net|pm\.mtasv\.net/i },
  { name: "Mailgun", category: "email_dns", re: /mailgun\.org/i },
  { name: "Stripe Verification", category: "payments", re: /stripe-verification=/i },
  { name: "HubSpot DNS", category: "marketing_crm", re: /hubspot-developer-verification|include:.*hubspot/i },
  { name: "OpenAI Domain Verification", category: "ai_vendor", re: /openai-domain-verification=/i },
  { name: "Anthropic Domain Verification", category: "ai_vendor", re: /anthropic-domain-verification=/i },
];

async function queryDoH(host, type, fetchImpl) {
  try {
    const r = await fetchImpl(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`, {
      headers: { Accept: "application/dns-json", "User-Agent": "Sipiteno/1.0" },
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) return [];
    const j = await r.json();
    return Array.isArray(j?.Answer) ? j.Answer.map((a) => String(a.data ?? "")) : [];
  } catch {
    return [];
  }
}

async function probePath(origin, pathname, fetchImpl) {
  try {
    const r = await fetchImpl(origin + pathname, {
      method: "GET",
      redirect: "follow",
      headers: { "User-Agent": "SipitenoTechStack/1.0 (+https://sipiteno.com)" },
      signal: AbortSignal.timeout(4000),
    });
    const ct = (r.headers.get("content-type") || "").toLowerCase();
    const ok = r.ok && !ct.includes("text/html");
    return { present: ok, status: r.status, content_type: ct || null };
  } catch {
    return { present: false, status: null, content_type: null };
  }
}

export const techStackDetectTool = {
  slug: "tech-stack-detect",
  path: "/api/x402/tech-stack-detect",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno Live Tech Stack & Agentic Readiness Detector",
  tags: ["tech-stack", "wappalyzer", "builtwith", "b2b", "enrichment", "dns", "sales-agents"],
  description:
    "Use when a sales, prospecting, security, or competitive-intelligence agent needs to detect the live tech stack, CMS, CDN, payment rails, analytics, auth, email DNS providers, and agentic-economy readiness (llms.txt, x402, MCP) of a website without a headless browser or $295/mo BuiltWith subscription. $0.01 USDC on Base. Free preview at /api/x402/tech-stack-detect-preview.",
  params: {
    url: { description: "Target website URL or domain (e.g. stripe.com or https://sipiteno.com)" },
  },
  required: ["url"],
  exampleQuery: { url: "https://stripe.com" },
  outputSchema: {
    type: "object",
    properties: {
      domain: { type: "string" },
      final_url: { type: "string" },
      http_status: { type: "number" },
      technology_count: { type: "number" },
      technologies: { type: "array" },
      categories: { type: "object" },
      agentic_readiness: { type: "object" },
      dns_records_checked: { type: "boolean" },
      fetched_at: { type: "string" },
    },
    required: ["domain", "technologies", "agentic_readiness"],
  },
  outputExample: {
    domain: "stripe.com",
    final_url: "https://stripe.com/",
    http_status: 200,
    technology_count: 5,
    technologies: [
      { name: "Stripe", category: "payments", confidence: "high", evidence: "html" },
      { name: "Google Workspace", category: "email_dns", confidence: "high", evidence: "dns_txt_mx" },
    ],
    categories: { payments: ["Stripe"], email_dns: ["Google Workspace"] },
    agentic_readiness: { llms_txt: true, well_known_x402: false, mcp_hint: false },
    dns_records_checked: true,
    fetched_at: "2026-12-31T20:00:00.000Z",
  },
  validate(q) {
    const raw = q?.url ?? q?.domain ?? "";
    const u = normalizeTarget(raw);
    if (!u) return { ok: false, error: "invalid_url", hint: "Provide a public domain or http(s) URL, e.g. url=https://stripe.com" };
    return { ok: true, value: { url: u.toString(), origin: u.origin, host: u.hostname.toLowerCase() } };
  },
  async run(v, { fetch: fetchImpl = fetch }) {
    let htmlRes;
    try {
      htmlRes = await fetchImpl(v.url, {
        method: "GET",
        redirect: "follow",
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; SipitenoTechStack/1.0; +https://sipiteno.com)",
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        },
        signal: AbortSignal.timeout(8000),
      });
    } catch (err) {
      return { ok: false, status: 424, error: "target_unreachable", detail: String(err?.message || err) };
    }

    const htmlRaw = await htmlRes.text().catch(() => "");
    if (!htmlRaw && htmlRes.status >= 500) {
      return { ok: false, status: 424, error: "target_upstream_error", detail: "HTTP " + htmlRes.status };
    }
    const html = htmlRaw.slice(0, 220000);
    const headers = {};
    htmlRes.headers.forEach((val, key) => {
      headers[key.toLowerCase()] = val;
    });

    const apexHost = v.host.replace(/^www\./, "");
    const [txtRecs, mxRecs, llmsProbe, x402Probe] = await Promise.all([
      queryDoH(apexHost, "TXT", fetchImpl),
      queryDoH(apexHost, "MX", fetchImpl),
      probePath(v.origin, "/llms.txt", fetchImpl),
      probePath(v.origin, "/.well-known/x402.json", fetchImpl),
    ]);

    const found = new Map();
    const addTech = (name, category, confidence, evidence) => {
      if (!found.has(name)) found.set(name, { name, category, confidence, evidence });
    };

    for (const sig of SIGNATURES) {
      let matched = null;
      if (sig.header && headers[sig.header[0]] && sig.header[1].test(headers[sig.header[0]])) matched = "header:" + sig.header[0];
      else if (sig.header2 && headers[sig.header2[0]] && sig.header2[1].test(headers[sig.header2[0]])) matched = "header:" + sig.header2[0];
      else if (sig.html && sig.html.test(html)) matched = "html_signature";
      if (matched) addTech(sig.name, sig.category, matched.startsWith("header:") ? "high" : "medium", matched);
    }

    const dnsBlob = [...txtRecs, ...mxRecs].join("\n");
    for (const ds of DNS_SIGNATURES) {
      if (ds.re.test(dnsBlob)) addTech(ds.name, ds.category, "high", "dns_txt_mx");
    }

    if (llmsProbe.present) addTech("llms.txt", "agentic_discovery", "high", "path:/llms.txt");
    if (x402Probe.present) addTech("x402 Well-Known", "agentic_payments", "high", "path:/.well-known/x402.json");

    const technologies = Array.from(found.values());
    const categories = {};
    for (const t of technologies) {
      if (!categories[t.category]) categories[t.category] = [];
      categories[t.category].push(t.name);
    }

    const mcpHint = /\/mcp\b|modelcontextprotocol|mcp-server/i.test(html);
    const hasSpf = txtRecs.some((r) => /v=spf1/i.test(r));

    return {
      ok: true,
      result: {
        domain: apexHost,
        final_url: htmlRes.url || v.url,
        http_status: htmlRes.status,
        server_header: headers["server"] || null,
        powered_by: headers["x-powered-by"] || null,
        technology_count: technologies.length,
        technologies,
        categories,
        agentic_readiness: {
          llms_txt: llmsProbe.present,
          well_known_x402: x402Probe.present,
          mcp_hint: mcpHint,
        },
        dns_records_checked: txtRecs.length > 0 || mxRecs.length > 0,
        has_spf: hasSpf,
        mx_count: mxRecs.length,
        fetched_at: new Date().toISOString(),
      },
    };
  },
};

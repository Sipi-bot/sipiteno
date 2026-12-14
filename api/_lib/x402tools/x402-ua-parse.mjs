// x402-ua-parse: parse any User-Agent header, offline.
// Agents reading scraped pages, access logs, or bot traffic need
// browser, OS, device type, and a bot flag before routing or
// analytics. Pure regex, no upstream, never rate-limited. Send
// ua=Mozilla/5.0 ... (URL-encoded). Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-ua-parse-preview.

const BROWSERS = [
  ["SamsungBrowser", /SamsungBrowser\/([\d.]+)/],
  ["Opera", /(?:OPR|Opera)\/([\d.]+)/],
  ["Edge", /Edg(?:e|A|iOS)?\/([\d.]+)/],
  ["Firefox", /(?:Firefox|FxiOS)\/([\d.]+)/],
  ["Chrome", /(?:Chrome|CriOS)\/([\d.]+)/],
  ["Safari", /Version\/([\d.]+).*Safari/],
  ["MSIE", /MSIE ([\d.]+)/],
  ["Trident", /Trident\/.*rv:([\d.]+)/],
];
const OSES = [
  ["iOS", /(?:iPhone|iPad|iPod).*OS ([\d_]+)/],
  ["Android", /Android ([\d.]+)/],
  ["macOS", /Mac OS X ([\d_.]+)/],
  ["Windows", /Windows NT ([\d.]+)/],
  ["Linux", /Linux/],
];
const NT = { "10.0": "10/11", "6.3": "8.1", "6.2": "8", "6.1": "7" };

export const uaParseTool = {
  slug: "x402-ua-parse",
  path: "/api/x402/x402-ua-parse",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno UA Parse",
  tags: ["user-agent", "logs", "analytics"],
  description:
    "Parse any User-Agent header, fully offline: browser + version, OS + version, device type, bot detection (crawler/bot/spider/curl etc). Send ua=... URL-encoded. No upstream, never rate-limited. $0.002 USDC on Base. Preview at /api/x402/x402-ua-parse-preview.",
  params: { ua: { description: "User-Agent string (URL-encoded)" } },
  required: ["ua"],
  exampleQuery: { ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" },
  outputSchema: { type: "object", properties: { browser: { type: "string" }, os: { type: "string" }, device: { type: "string" }, bot: { type: "boolean" } }, required: ["browser", "os", "device", "bot"] },
  outputExample: {
      "browser": "Safari 17.0",
      "os": "iOS 17.0",
      "device": "mobile",
      "bot": false
    },
  validate(q) {
    const ua = String(q?.ua ?? "").trim();
    if (!ua) return { ok: false, error: "ua_required" };
    if (ua.length > 512) return { ok: false, error: "ua_too_long_max_512" };
    return { ok: true, value: { ua: ua.slice(0, 512) } };
  },
  async run(v) {
    const s = v.ua;
    let browser = "Unknown", bver = null;
    for (const [name, re] of BROWSERS) {
      const m = s.match(re);
      if (m) { browser = name; bver = m[1]; break; }
    }
    let os = "Unknown", osver = null;
    for (const [name, re] of OSES) {
      const m = s.match(re);
      if (m) { os = name; osver = m[1] ? m[1].replace(/_/g, ".") : null; break; }
    }
    if (os === "Windows" && osver && NT[osver]) osver = NT[osver];
    const device = /iPad|Tablet/.test(s) ? "tablet" : /Mobi|iPhone|iPod|Android.*Mobile/.test(s) ? "mobile" : /bot|crawl|spider|slurp/i.test(s) ? "bot" : "desktop";
    const bot = /bot|crawl|spider|slurp|curl|wget|python-requests|node-fetch|go-http|axios|postman|headless/i.test(s);
    const res = {
      browser: bver ? `${browser} ${bver.split(".").slice(0, 2).join(".")}` : browser,
      os: osver ? `${os} ${osver}` : os,
      device, bot,
    };
    let bn = (s.match(/([\w-]*(?:bot|crawl|spider|slurp)[\w-]*)/i) || [])[1];
    if (bot) res.bot_name = bn || (s.match(/^(curl|wget|python-requests|node-fetch|axios|postmanruntime|go-http-client)/i) || [])[1] || "unknown";
    return { ok: true, result: res };
  },
};

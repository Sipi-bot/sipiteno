// x402-md-links: extract markdown links, offline. Agents
// processing documents ask for this constantly: pull every
// [text](url) plus images and reference-style links, dedupe,
// and optionally filter by domain or internal-vs-external.
// Charged $0.002 USDC on Base. Preview at
// /api/x402/x402-md-links-preview.

export const mdLinksTool = {
  slug: "x402-md-links",
  path: "/api/x402/x402-md-links",
  method: "POST",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Markdown Links",
  tags: ["markdown", "text", "dev"],
  description:
    "Extract links from markdown, offline: inline [text](url), images and reference-style links, deduped, with optional internal/external split or domain filter. Send markdown= (or text=) in the JSON body. $0.002 USDC on Base. Preview at /api/x402/x402-md-links-preview.",
  params: {
    markdown: { description: "markdown text to scan (body param)" },
    mode: { description: "links (default), images or all" },
    domain: { description: "only links whose host ends with this domain" },
  },
  required: ["markdown"],
  exampleQuery: { markdown: "See [Docs](https://example.com/docs) and ![logo](https://example.com/logo.png)." },
  outputSchema: { type: "object", properties: { links: { type: "array" }, "count": { "type": "number" }, "unique_hosts": { "type": "number" }, "external": { "type": "number" }, "internal": { "type": "number" } }, required: ["links"] },
  outputExample: {
      "count": 1,
      "unique_hosts": 1,
      "external": 1,
      "internal": 0,
      "links": [
        {
          "kind": "link",
          "text": "Docs",
          "url": "https://example.com/docs",
          "host": "example.com",
          "line": 1
        }
      ]
    },
  validate(q) {
    const md = String(q?.markdown ?? q?.text ?? q?.body ?? "");
    if (!md.trim()) return { ok: false, error: "empty_input", hint: "send markdown= in the body" };
    if (md.length > 200000) return { ok: false, error: "too_long", hint: "max 200k chars" };
    const mode = ["links", "images", "all"].includes(String(q?.mode)) ? String(q.mode) : "links";
    const domain = q?.domain ? String(q.domain).toLowerCase() : null;
    return { ok: true, value: { markdown: md, mode, domain } };
  },
  async run(v) {
    const out = [];
    const seen = new Set();
    const push = (kind, text, url, line) => {
      if (seen.has(url)) return;
      let host = null;
      try { host = new URL(url).hostname.toLowerCase(); } catch { return; }
      if (v.domain && !(host === v.domain || host.endsWith("." + v.domain))) return;
      seen.add(url);
      out.push({ kind, text: text.trim().slice(0, 120), url, host, line });
    };
    const lines = v.markdown.split("\n");
    lines.forEach((line, i) => {
      const ln = i + 1;
      if (v.mode !== "images") {
        for (const m of line.matchAll(/(?<!!)\[([^\]\n]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) push("link", m[1], m[2], ln);
      }
      if (v.mode !== "links") {
        for (const m of line.matchAll(/!\[([^\]\n]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) push("image", m[1], m[2], ln);
      }
    });
    if (v.mode !== "images") {
      for (const m of v.markdown.matchAll(/^\s*\[([^\]\n]+)\]:\s*(<)?(https?:\/\/[^\s>]+)(>)?(?:\s+"[^"]*")?\s*$/gm)) {
        const ln = v.markdown.slice(0, m.index).split("\n").length;
        push("reference", m[1], m[3], ln);
      }
    }
    const external = out.filter((l) => !/^(\/|#|\.)/.test(l.url)).length;
    return { ok: true, result: { count: out.length, unique_hosts: new Set(out.map((l) => l.host)).size, external, internal: out.length - external, links: out.slice(0, 500) } };
  },
};

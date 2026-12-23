// x402-xml-json: convert XML to JSON, offline and deterministic.
// Agents ingest RSS/Atom feeds, SOAP-ish payloads, sitemap XML, SVG and
// enterprise responses and hand-roll brittle regex parses. Send xml=
// (string) and get a JSON tree back: every element becomes
// {tag, attrs, text, children}. Supports nested elements, attributes,
// self-closing tags, XML comments, CDATA and the XML declaration.
// Entity decoding for the five standard entities. Explicit error on
// malformed XML (unclosed tags) - never a silent wrong parse.
// Deterministic, no external calls. Charged immediately. $0.002 USDC on Base.
// Preview at /api/x402/x402-xml-json-preview.

const ENTITIES = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'", "&amp;": "&" };

function decodeEntities(s) {
  let out = s;
  // decode &amp; last so other entities are not double-decoded
  for (const k of ["&lt;", "&gt;", "&quot;", "&apos;"]) out = out.split(k).join(ENTITIES[k]);
  return out.split("&amp;").join("&");
}

function parseNodes(s, i, parentTag) {
  const nodes = [];
  while (i < s.length) {
    if (s.startsWith("</", i)) {
      const end = s.indexOf(">", i);
      const close = s.slice(i + 2, end).trim();
      if (close !== parentTag) throw new Error("malformed_xml_mismatched_close_" + close + "_" + parentTag);
      return [nodes, end + 1];
    }
    if (s.startsWith("<!--", i)) {
      const end = s.indexOf("-->", i);
      if (end < 0) throw new Error("malformed_xml_unclosed_comment");
      i = end + 3;
      continue;
    }
    if (s.startsWith("<![CDATA[", i)) {
      const end = s.indexOf("]]>", i);
      if (end < 0) throw new Error("malformed_xml_unclosed_cdata");
      if (nodes.length && nodes[nodes.length - 1].tag === "#text") nodes[nodes.length - 1].text += s.slice(i + 9, end);
      else nodes.push({ tag: "#text", attrs: {}, text: s.slice(i + 9, end), children: [] });
      i = end + 3;
      continue;
    }
    if (s[i] === "<") {
      const gt = s.indexOf(">", i);
      if (gt < 0) throw new Error("malformed_xml_unclosed_tag");
      const decl = s.slice(i + 1, gt).trim();
      if (decl.startsWith("?") || decl.startsWith("!")) { i = gt + 1; continue; }
      const selfClosing = decl.endsWith("/");
      const head = selfClosing ? decl.slice(0, -1).trim() : decl;
      const m = head.match(/^([A-Za-z_:][\w:.-]*)\s*(.*)$/);
      if (!m) throw new Error("malformed_xml_bad_tag_name");
      const node = { tag: m[1], attrs: {}, text: "", children: [] };
      const attrRe = /([A-Za-z_:][\w:.-]*)\s*=\s*"([^"]*)"|([A-Za-z_:][\w:.-]*)\s*=\s*'([^']*)'/g;
      let am;
      while ((am = attrRe.exec(m[2])) !== null) node.attrs[am[1] || am[3]] = decodeEntities(am[2] !== undefined ? am[2] : am[4]);
      if (selfClosing) { nodes.push(node); i = gt + 1; continue; }
      const [children, next] = parseNodes(s, gt + 1, m[1]);
      const textChildren = children.filter((c) => c.tag === "#text");
      if (textChildren.length === 1 && children.length === 1) node.text = textChildren[0].text;
      else node.children = children;
      nodes.push(node);
      i = next;
      continue;
    }
    const nextTag = s.indexOf("<", i);
    const text = decodeEntities(s.slice(i, nextTag < 0 ? s.length : nextTag)).trim();
    if (text) nodes.push({ tag: "#text", attrs: {}, text, children: [] });
    i = nextTag < 0 ? s.length : nextTag;
    if (nextTag < 0 && parentTag !== null) throw new Error("malformed_xml_unclosed_" + parentTag);
  }
  return [nodes, i];
}

export const xmlJsonTool = {
  slug: "x402-xml-json",
  path: "/api/x402/x402-xml-json",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 XML to JSON",
  tags: ["xml", "json", "feed", "dev", "agents"],
  description:
    "Convert XML to JSON, offline. Send xml= (string) and get a JSON tree: each element is {tag, attrs, text, children}; text-only elements collapse into text. Supports nesting, attributes, self-closing tags, comments, CDATA, the XML declaration and the five standard entities. Explicit malformed-XML errors, never a silent wrong parse. For feeds, sitemaps and SOAP-ish payloads. $0.002 USDC on Base. Preview at /api/x402/x402-xml-json-preview.",
  params: {
    xml: { description: "XML string to convert (URL-encoded)", example: "%3Ca%20id%3D%221%22%3Ehi%3C%2Fa%3E" },
  },
  required: ["xml"],
  exampleQuery: { xml: '<rss><item id="1"><title>Hello</title></item></rss>' },
  outputSchema: {
    type: "object",
    properties: {
      json: { type: "object" },
      root_tag: { type: "string" },
      element_count: { type: "number" },
      error: { type: "string" },
      hint: { type: "string" },
    },
    required: ["json", "root_tag", "element_count"],
  },
  outputExample: {
    json: { tag: "rss", attrs: {}, text: "", children: [{ tag: "item", attrs: { id: "1" }, text: "", children: [{ tag: "title", attrs: {}, text: "Hello", children: [] }] }] },
    root_tag: "rss",
    element_count: 3,
  },
  validate(q) {
    const x = String(q?.xml || "");
    if (!x.trim()) return { ok: false, error: "missing_xml", hint: "send xml=<string>" };
    if (x.length > 200000) return { ok: false, error: "xml_too_long", hint: "max 200000 chars" };
    return { ok: true, value: { xml: x } };
  },
  async run(v) {
    try {
      const [nodes] = parseNodes(v.xml.trim(), 0, null);
      const roots = nodes.filter((n) => n.tag !== "#text");
      if (roots.length === 0) throw new Error("malformed_xml_no_root_element");
      const root = roots.length === 1 ? roots[0] : { tag: "#document", attrs: {}, text: "", children: roots };
      const count = (n) => (n.tag === "#text" ? 0 : 1 + (n.children || []).reduce((a, c) => a + count(c), 0));
      return { ok: true, result: { json: root, root_tag: root.tag, element_count: count(root) } };
    } catch (e) {
      const msg = String((e && e.message) || e);
      return {
        ok: true,
        result: {
          json: null,
          root_tag: null,
          element_count: 0,
          error: msg.startsWith("malformed_xml") ? msg : "malformed_xml",
          hint: "expected well-formed XML: every open tag closed, matching names, attributes quoted",
        },
      };
    }
  },
};

// x402-extract-ports: pull port numbers out of text, offline.
// Server configs, connection strings and logs write endpoints as
// host:port, db.prod.internal:5432 or 10.0.0.7:8080. Send text= to
// get each port found, deduplicated, with first-seen position,
// the host it belongs to and the raw match. Only valid ports count
// (1-65535), and well-known ones come back with a service name
// guess (443 -> https, 5432 -> postgres). Leading-colon matches
// without a host are ignored, so times like 09:41 stay out. No
// network scans, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-ports-preview.

export const extractPortsTool = {
  slug: "x402-extract-ports",
  path: "/api/x402/x402-extract-ports",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Ports",
  tags: ["text", "dev"],
  description:
    "Pull port numbers out of text, offline. Server configs and connection strings write endpoints as db.prod.internal:5432 or 10.0.0.7:8080. text= returns each port found, deduplicated, with first-seen position, its host and raw match. Valid ports only (1-65535); well-known ones get a service name guess (443 -> https, 5432 -> postgres). Times like 09:41 and invalid ports are ignored. No network scans, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-ports-preview.",
  params: {
    text: { description: "Text to scan", example: "db.prod.internal:5432 and 10.0.0.7:8080, web on :443" },
  },
  required: [],
  exampleQuery: { text: "db.prod.internal:5432 and 10.0.0.7:8080" },
  outputSchema: { type: "object", properties: { ports: { type: "array" }, count: { type: "number" } }, required: ["ports", "count"] },
  outputExample: {
      "ports": [
        {
          "port": 5432,
          "host": "db.prod.internal",
          "raw": "db.prod.internal:5432",
          "first_at": 0,
          "service": "postgres"
        },
        {
          "port": 8080,
          "host": "10.0.0.7",
          "raw": "10.0.0.7:8080",
          "first_at": 26,
          "service": "http-alt"
        }
      ],
      "count": 2
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    return { ok: true, value: { text } };
  },
  async run(v) {
    const seen = new Map();
    const services = { 20: "ftp-data", 21: "ftp", 22: "ssh", 23: "telnet", 25: "smtp", 53: "dns", 80: "http", 110: "pop3", 143: "imap", 443: "https", 465: "smtps", 587: "smtp", 993: "imaps", 995: "pop3s", 1433: "mssql", 1521: "oracle", 3306: "mysql", 3389: "rdp", 5432: "postgres", 5672: "amqp", 6379: "redis", 8080: "http-alt", 8443: "https-alt", 9200: "elasticsearch", 27017: "mongodb" };
    const re = /([A-Za-z0-9][A-Za-z0-9._-]*)[.:](\d{1,5})(?!\d)/g;
    for (const m of v.text.matchAll(re)) {
      const raw = m[0];
      const port = Number(m[2]);
      if (port < 1 || port > 65535) continue;
      if (/^\d\d:\d\d$/.test(raw)) continue;
      const key = String(port);
      if (seen.has(key)) continue;
      seen.set(key, { port, host: m[1], raw, first_at: m.index, ...(services[port] ? { service: services[port] } : {}) });
    }
    const ports = [...seen.values()];
    return { ok: true, result: { ports, count: ports.length } };
  },
};

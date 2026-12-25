// EU EORI validation against the European Commission EOS SOAP service.
const EOS = "https://ec.europa.eu/taxation_customs/dds2/eos/validation/services/validation";
const EU = new Set("AT BE BG CY CZ DE DK EE EL ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK XI".split(" "));

export function parseEori(raw) {
  const s = String(raw || "").toUpperCase().replace(/[\s.\-_/]/g, "");
  const m = s.match(/^([A-Z]{2})([A-Z0-9]{1,15})$/);
  if (!m) return null;
  return { eori: m[1] + m[2], country: m[1] === "GR" ? "EL" : m[1], raw: s };
}

export function eoriScope(cc) {
  if (cc === "GB" || cc === "UK") return "GB";
  if (EU.has(cc)) return "EU";
  return "non-EU";
}

function xmlEscape(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function soapEnvelope(numbers) {
  const body = numbers.map((n) => `<eor:eori>${xmlEscape(n)}</eor:eori>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:eor="http://eori.ws.eos.dds.s/"><soapenv:Header/><soapenv:Body><eor:validateEORI>${body}</eor:validateEORI></soapenv:Body></soapenv:Envelope>`;
}

function tag(xml, name) {
  const m = String(xml).match(new RegExp("<(?:[A-Za-z0-9]+:)?" + name + "[^>]*>([\\s\\S]*?)</(?:[A-Za-z0-9]+:)?" + name + ">", "i"));
  return m ? m[1].trim() : null;
}

export function parseEosResponse(xml) {
  const text = String(xml || "");
  if (/<(?:[A-Za-z0-9]+:)?Fault[\s>]/i.test(text) || /<(?:[A-Za-z0-9]+:)?faultstring/i.test(text)) {
    return { ok: false, fault: tag(text, "faultstring") || tag(text, "errorDescription") || "soap_fault" };
  }
  const results = [];
  const re = /<(?:[A-Za-z0-9]+:)?result\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z0-9]+:)?result>/gi;
  let m;
  while ((m = re.exec(text))) {
    const block = m[1];
    const status = Number(tag(block, "status"));
    results.push({
      eori: tag(block, "eori"),
      valid: status === 0,
      status,
      status_descr: tag(block, "statusDescr"),
      name: tag(block, "name"),
      address: tag(block, "address"),
      street: tag(block, "street"),
      postal_code: tag(block, "postalCode"),
      city: tag(block, "city"),
      country: tag(block, "country"),
    });
  }
  if (!results.length) return { ok: false, fault: tag(text, "errorDescription") || "empty_eos_result" };
  return { ok: true, request_date: tag(text, "requestDate"), results };
}

export const eoriCheckTool = {
  slug: "eori-check",
  path: "/api/x402/eori-check",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno EU EORI Check (EOS)",
  tags: ["eori", "eu", "customs", "eos", "kyb", "compliance"],
  description:
    "EORI check by Sipiteno: validate up to 10 EU EORI numbers against the official European Commission EOS SOAP service. Returns valid/invalid per number, country prefix, scope (EU, GB with a note to use HMRC, or non-EU), and trader name/address when EOS discloses them. $0.01 USDC. Not charged if EOS is unavailable or returns a fault.",
  params: { eori: { description: "One EORI or up to 10 comma-separated EORI numbers, e.g. DE123456789012345" } },
  required: ["eori"],
  exampleQuery: { eori: "DE123456789012345" },
  outputSchema: {
    type: "object",
    properties: {
      results: { type: "array" },
      checked_at: { type: "string" },
      source: { type: "string" },
    },
    required: ["results", "checked_at"],
  },
  outputExample: {
    results: [{ eori: "DE123456789012345", country: "DE", scope: "EU", valid: false, name: null, address: null }],
    checked_at: "2026-12-23T12:00:00.000Z",
    source: "European Commission EOS",
  },
  validate(q) {
    const parts = String(q.eori || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return { ok: false, error: "missing_eori", hint: "eori=DE123456789012345" };
    if (parts.length > 10) return { ok: false, error: "too_many_eori", hint: "at most 10 EORI numbers per call" };
    const parsed = [];
    for (const p of parts) {
      const e = parseEori(p);
      if (!e) return { ok: false, error: "invalid_eori_format", hint: "country prefix + identifier, e.g. DE123456789012345" };
      parsed.push(e);
    }
    return { ok: true, value: { items: parsed } };
  },
  async run({ items }, { fetch: fetchImpl }) {
    const euItems = items.filter((i) => eoriScope(i.country) === "EU");
    let eos = { ok: true, results: [] };
    if (euItems.length) {
      let r;
      try {
        r = await fetchImpl(EOS, {
          method: "POST",
          headers: { "Content-Type": "text/xml; charset=utf-8", SOAPAction: '""', Accept: "text/xml" },
          body: soapEnvelope(euItems.map((i) => i.eori)),
          signal: AbortSignal.timeout(15000),
        });
      } catch (e) {
        return { ok: false, status: 424, error: "eos_unreachable", note: "EOS did not answer, so no payment was taken", details: String(e.message || e).slice(0, 100) };
      }
      const xml = await r.text();
      if (!r.ok) return { ok: false, status: 424, error: "eos_http_" + r.status, note: "EOS returned an error, so no payment was taken" };
      eos = parseEosResponse(xml);
      if (!eos.ok) return { ok: false, status: 424, error: "eos_fault", note: "EOS returned a fault, so no payment was taken", details: eos.fault };
    }
    const byEori = new Map((eos.results || []).map((r) => [String(r.eori || "").toUpperCase(), r]));
    const results = items.map((item) => {
      const scope = eoriScope(item.country);
      if (scope === "GB") {
        return { eori: item.eori, country: item.country, scope, valid: null, name: null, address: null, note: "GB EORI numbers are issued by HMRC, not the EU EOS service." };
      }
      if (scope === "non-EU") {
        return { eori: item.eori, country: item.country, scope, valid: null, name: null, address: null, note: "EOS validates EU EORI numbers only." };
      }
      const hit = byEori.get(item.eori) || {};
      return {
        eori: item.eori,
        country: item.country,
        scope,
        valid: hit.valid === true,
        status_descr: hit.status_descr || null,
        name: hit.name || null,
        address: hit.address || [hit.street, hit.postal_code, hit.city, hit.country].filter(Boolean).join(", ") || null,
      };
    });
    return {
      ok: true,
      result: {
        results,
        checked_at: new Date().toISOString(),
        source: "European Commission EOS",
        note: "EOS confirms registration status only; it does not prove the caller is dealing with that trader.",
      },
    };
  },
};

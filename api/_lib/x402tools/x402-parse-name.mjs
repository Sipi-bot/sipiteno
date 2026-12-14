// x402-parse-name: split a full person name into parts, offline.
// Agents cleaning lead lists and CRM imports meet names in every
// shape: "Maryan K.", "Kondratyuk, Maryan", "Dr. Jane A. Doe Jr.".
// Send name= to get first, middle, last, initials, salutation and
// suffix separated. Handles the "Last, First" comma form, common
// honorifics (Dr, Mr, Mrs, Ms, Prof, Sir, Madam) and suffixes (Jr,
// Sr, II, III, IV, PhD, MD). Single-token input goes to last_name.
// Heuristic, no external calls. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-parse-name-preview.

const SALUTE = new Set(["dr", "mr", "mrs", "ms", "miss", "prof", "sir", "madam", "rev", "hon"]);
const SUFFIX = new Set(["jr", "sr", "ii", "iii", "iv", "phd", "md", "esq", "cpa"]);
const PARTICLE = new Set(["van", "von", "de", "del", "della", "di", "da", "der", "den", "ten", "ter", "la", "le", "el", "al", "bin", "ibn", "mac", "mc"]);

export const parseNameTool = {
  slug: "x402-parse-name",
  path: "/api/x402/x402-parse-name",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Parse Name",
  tags: ["text", "dev"],
  description:
    "Split a full person name into parts, offline. name= handles Maryan K., Kondratyuk, Maryan and Dr. Jane A. Doe Jr.: first, middle, last, initials, salutation and suffix come back separated. The comma form is read as last, first; honorifics like Dr or Prof and suffixes like Jr or PhD are recognized; particles like van or de stay attached to the last name. Single-token input counts as a last name. Heuristic, no external calls. $0.002 USDC on Base. Preview at /api/x402/x402-parse-name-preview.",
  params: {
    name: { description: "Full name to split", example: "Dr. Jane A. Doe Jr." },
  },
  required: [],
  exampleQuery: { name: "Dr. Jane A. Doe Jr." },
  outputSchema: { type: "object", properties: { first_name: { type: "string" }, last_name: { type: "string" }, "salutation": { "type": "string" }, "middle_name": { "type": "string" }, "suffix": { "type": "string" }, "initials": { "type": "string" } }, required: ["first_name", "last_name", "initials"] },
  outputExample: {
      "salutation": "Dr",
      "first_name": "Jane",
      "middle_name": "A.",
      "last_name": "Doe",
      "suffix": "Jr",
      "initials": "J.A.D."
    },
  validate(q) {
    const name = String(q?.name ?? "").trim();
    if (!name) return { ok: false, error: "missing_name" };
    if (name.length > 200) return { ok: false, error: "too_long" };
    return { ok: true, value: { name } };
  },
  async run(v) {
    let tokens = v.name.split(/\s+/);
    let salutation = null, suffix = null;
    while (tokens.length && SALUTE.has(tokens[0].replace(/[.,]/g, "").toLowerCase())) {
      salutation = tokens.shift().replace(/[.,]/g, "");
    }
    while (tokens.length && SUFFIX.has(tokens[tokens.length - 1].replace(/[.,]/g, "").toLowerCase())) {
      suffix = tokens.pop().replace(/[.,]/g, "");
    }
    let first = "", middle = "", last = "";
    const stripDot = (x) => x.replace(/[.,]+$/, "");
    if (tokens.length === 1) {
      last = stripDot(tokens[0]);
    } else if (v.name.includes(",")) {
      const head = stripDot(v.name.slice(0, v.name.indexOf(",")).trim());
      const tailTokens = v.name.slice(v.name.indexOf(",") + 1).trim().split(/\s+/).filter(Boolean);
      const headTokens = head.split(/\s+/).filter(Boolean);
      if (headTokens.length && SALUTE.has(headTokens[0].replace(/[.,]/g, "").toLowerCase())) {
        salutation = headTokens.shift().replace(/[.,]/g, "");
      }
      while (headTokens.length && SUFFIX.has(headTokens[headTokens.length - 1].replace(/[.,]/g, "").toLowerCase())) {
        suffix = headTokens.pop().replace(/[.,]/g, "");
      }
      while (tailTokens.length && SALUTE.has(tailTokens[0].replace(/[.,]/g, "").toLowerCase())) {
        salutation = tailTokens.shift().replace(/[.,]/g, "");
      }
      while (tailTokens.length && SUFFIX.has(tailTokens[tailTokens.length - 1].replace(/[.,]/g, "").toLowerCase())) {
        suffix = tailTokens.pop().replace(/[.,]/g, "");
      }
      if (!tailTokens.length) {
        // nothing after the comma but decorations: treat head as a plain name
        tokens = headTokens;
        if (tokens.length === 1) { last = stripDot(tokens[0]); }
        else {
          first = tokens.shift() || "";
          last = stripDot(tokens.pop() || "");
          while (tokens.length && PARTICLE.has(tokens[tokens.length - 1].toLowerCase())) {
            last = tokens.pop() + " " + last;
          }
          middle = tokens.join(" ");
        }
        const initials2 = [first, middle, last].filter(Boolean).map((x) => x[0].toUpperCase() + ".").join("");
        return { ok: true, result: { salutation, first_name: first, middle_name: middle || null, last_name: last, suffix, initials: initials2 } };
      }
      last = headTokens.join(" ");
      first = tailTokens.shift() || "";
      while (tailTokens.length && PARTICLE.has(tailTokens[0].toLowerCase())) {
        last += " " + tailTokens.shift(); // rare: "Doe, van der" style
      }
      middle = tailTokens.join(" ");
    } else {
      first = tokens.shift() || "";
      last = stripDot(tokens.pop() || "");
      // keep particle chains attached: van, de, la all merge into the last name
      while (tokens.length && PARTICLE.has(tokens[tokens.length - 1].toLowerCase())) {
        last = tokens.pop() + " " + last;
      }
      middle = tokens.join(" ");
    }
    const initials = [first, middle, last].filter(Boolean).map((p) => p[0].toUpperCase() + ".").join("");
    return { ok: true, result: { salutation, first_name: first, middle_name: middle || null, last_name: last, suffix, initials } };
  },
};

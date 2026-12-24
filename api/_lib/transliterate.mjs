// Latin transliteration for sanctions / KYC name matching.
// Covers Russian and Ukrainian Cyrillic plus Greek. Other scripts are reported
// as unsupported so callers never treat a non-match as a clean no_match.

const RU = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y",
  к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f",
  х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};

const UK = {
  а: "a", б: "b", в: "v", г: "h", ґ: "g", д: "d", е: "e", є: "ye", ж: "zh", з: "z", и: "y",
  і: "i", ї: "yi", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s",
  т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ь: "", ю: "yu", я: "ya",
};

const EL = {
  α: "a", β: "v", γ: "g", δ: "d", ε: "e", ζ: "z", η: "i", θ: "th", ι: "i", κ: "k", λ: "l",
  μ: "m", ν: "n", ξ: "x", ο: "o", π: "p", ρ: "r", σ: "s", ς: "s", τ: "t", υ: "y", φ: "f",
  χ: "ch", ψ: "ps", ω: "o", ά: "a", έ: "e", ή: "i", ί: "i", ό: "o", ύ: "y", ώ: "o", ϊ: "i", ϋ: "y",
};

const CYRILLIC_RE = /[\u0400-\u04FF]/;
const GREEK_RE = /[\u0370-\u03FF\u1F00-\u1FFF]/;
const LETTER_RE = /\p{L}/u;
const LATIN_RE = /\p{Script=Latin}/u;
const SUPPORTED_LETTER_RE = /[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}]/u;

function mapChars(s, table) {
  let out = "";
  for (const ch of String(s || "")) {
    const lower = ch.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(table, lower)) {
      const mapped = table[lower];
      out += ch === lower ? mapped : mapped.charAt(0).toUpperCase() + mapped.slice(1);
    } else {
      out += ch;
    }
  }
  return out;
}

export function hasCyrillic(s) { return CYRILLIC_RE.test(String(s || "")); }
export function hasGreek(s) { return GREEK_RE.test(String(s || "")); }

export function unsupportedScripts(s) {
  const found = new Set();
  for (const ch of String(s || "")) {
    if (!LETTER_RE.test(ch)) continue;
    if (SUPPORTED_LETTER_RE.test(ch)) continue;
    found.add(ch);
  }
  return [...found];
}

export function isSupportedScriptText(s) {
  return unsupportedScripts(s).length === 0;
}

export function transliterateRu(s) { return mapChars(s, RU); }
export function transliterateUk(s) { return mapChars(s, UK); }
export function transliterateEl(s) { return mapChars(s, EL); }

export function transliterateToLatin(s) {
  const raw = String(s || "");
  if (hasGreek(raw) && !hasCyrillic(raw)) return transliterateEl(raw);
  if (hasCyrillic(raw)) {
    // Prefer Ukrainian mapping when Ukrainian-only letters are present.
    if (/[ґєіїҐЄІЇ]/.test(raw)) return transliterateUk(raw);
    return transliterateRu(raw);
  }
  return raw;
}

// Multiple Latin folds so Ukrainian/Russian variants of the same person still meet.
export function latinVariants(s) {
  const raw = String(s || "");
  const out = new Set([raw, transliterateToLatin(raw)]);
  if (hasCyrillic(raw)) {
    out.add(transliterateRu(raw));
    out.add(transliterateUk(raw));
  }
  if (hasGreek(raw)) out.add(transliterateEl(raw));
  return [...out].filter(Boolean);
}

export function scriptProfile(s) {
  const raw = String(s || "");
  return {
    cyrillic: hasCyrillic(raw),
    greek: hasGreek(raw),
    latin: LATIN_RE.test(raw),
    unsupported: unsupportedScripts(raw),
  };
}

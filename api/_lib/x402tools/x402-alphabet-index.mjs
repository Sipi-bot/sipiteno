// x402-alphabet-index: letter positions both ways, offline.
// Scripts and agents map letters to numbers and back all the time:
// A1Z26 ciphers, spreadsheet column names, puzzle solving. Send
// letter= for the 1-based position (g -> 7), index= for the letter
// (7 -> g), word= for every letter of a word at once (cab -> 3,1,2),
// or index= with excel=1 for spreadsheet column names (702 -> ZZ,
// AA -> 27 in the reverse direction). Case does not matter here.
// Deterministic, no external calls. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-alphabet-index-preview.

const AZ = "abcdefghijklmnopqrstuvwxyz";
const nameToNum = (name) => [...name.toLowerCase()].reduce((acc, c) => acc * 26 + AZ.indexOf(c) + 1, 0);

export const alphabetIndexTool = {
  slug: "x402-alphabet-index",
  path: "/api/x402/x402-alphabet-index",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Alphabet Index",
  tags: ["text", "dev"],
  description:
    "Letter positions both ways, offline. letter= gives the 1-based position (g becomes 7), index= gives the letter back (7 becomes g), word= maps every letter of a word at once (cab becomes 3,1,2), and index= with excel=1 converts spreadsheet column names in both directions (702 becomes ZZ, AA becomes 27). Case does not matter. Built for A1Z26 ciphers, puzzle solving and spreadsheet columns. Deterministic, no external calls. $0.002 USDC on Base. Preview at /api/x402/x402-alphabet-index-preview.",
  params: {
    letter: { description: "Single letter, a-z", example: "g" },
    index: { description: "1-based number (or column number with excel=1)", example: "7" },
    word: { description: "Word to map letter by letter", example: "cab" },
    excel: { description: "1 = spreadsheet column mode", example: "1" },
  },
  required: [],
  exampleQuery: { index: "702", excel: "1" },
  outputSchema: { type: "object", properties: { input: { type: "string" }, output: {}, "mode": { "type": "string" } }, required: ["input", "output"] },
  outputExample: {
      "mode": "excel_to_name",
      "input": "702",
      "output": "ZZ"
    },
  validate(q) {
    const excel = String(q?.excel ?? "").trim() === "1";
    const letter = q?.letter !== undefined ? String(q.letter).trim().toLowerCase() : null;
    const word = q?.word !== undefined ? String(q.word).trim().toLowerCase() : null;
    let index = null;
    if (q?.index !== undefined && String(q.index).trim() !== "") {
      index = String(q.index).trim();
      if (!/^\d+$/.test(index) || Number(index) < 1) return { ok: false, error: "invalid_index", hint: "positive integer" };
    }
    const provided = [letter, word, index].filter((x) => x !== null && x !== undefined && x !== "");
    if (provided.length === 0) return { ok: false, error: "missing_input", hint: "letter=, index= or word=" };
    if (letter && !/^[a-z]+$/.test(letter)) return { ok: false, error: "invalid_letter", hint: "a-z only" };
    if (letter && !excel && letter.length !== 1) return { ok: false, error: "invalid_letter", hint: "single a-z (or excel=1 for a column name)" };
    if (word && !/^[a-z]+$/.test(word)) return { ok: false, error: "invalid_word", hint: "letters a-z only" };
    if (excel && !index && !letter) return { ok: false, error: "excel_needs_index", hint: "index=702 or letter=AA" };
    return { ok: true, value: { letter, word, index, excel } };
  },
  async run(v) {
    if (v.excel && !v.index) {
      return { ok: true, result: { mode: "excel_to_number", input: v.letter.toUpperCase(), output: nameToNum(v.letter) } };
    }
    if (v.excel) {
      let n = Number(v.index);
      let name = "";
      while (n > 0) {
        n--;
        name = AZ[n % 26] + name;
        n = Math.floor(n / 26);
      }
      return { ok: true, result: { mode: "excel_to_name", input: v.index, output: name.toUpperCase() } };
    }
    if (v.word) {
      const nums = [...v.word].map((c) => String(AZ.indexOf(c) + 1));
      return { ok: true, result: { mode: "word_to_numbers", input: v.word, output: nums.join(",") } };
    }
    if (v.letter) {
      const pos = AZ.indexOf(v.letter) + 1;
      return { ok: true, result: { mode: "letter_to_number", input: v.letter, output: pos } };
    }
    const n = Number(v.index);
    if (n <= 26) return { ok: true, result: { mode: "number_to_letter", input: v.index, output: AZ[n - 1] } };
    return { ok: true, result: { mode: "number_out_of_range", input: v.index, output: null, hint: "use excel=1 for columns beyond z" } };
  },
};

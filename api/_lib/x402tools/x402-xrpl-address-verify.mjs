// x402-xrpl-address-verify: offline XRPL classic address verifier - the Seoul
// fireside fear #1: an agent sends money to the wrong location, and an agent
// cannot see a typo. This checks the destination BEFORE the agent pays, fully
// offline: base58 decode with the XRPL alphabet (no l, I, O, 0 by alphabet
// absence; leading zeros strip as 0x00 bytes), payload = 0x00 version byte +
// 20-byte account id, checksum = first 4 bytes of sha256(sha256(payload)) via
// node:crypto. Pure deterministic crypto - NO network, NO xrpl lib.
// Verdicts: valid / checksum_fail / malformed.

import { createHash } from "node:crypto";

export const XRPL_ALPHABET = "rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz";
const CHAR_MAP = new Map([...XRPL_ALPHABET].map((c, i) => [c, i]));
export const VERSION_CLASSIC_MAINNET = 0x00;
export const PAYLOAD_LEN = 25; // 1 version + 20 account id + 4 checksum

function sha256d(buf) {
  return createHash("sha256").update(createHash("sha256").update(buf).digest()).digest();
}

// --- pure base58 (XRPL alphabet) codec, unit-tested ---

export function encodeAddress(payload) {
  const bytes = Uint8Array.from(payload);
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let s = "";
  while (n > 0n) {
    s = XRPL_ALPHABET[Number(n % 58n)] + s;
    n /= 58n;
  }
  return XRPL_ALPHABET[0].repeat(zeros) + s;
}

export function decodeAddress(address) {
  const str = String(address || "");
  let n = 0n;
  let zeros = 0;
  let seenDigit = false;
  for (const ch of str) {
    const idx = CHAR_MAP.get(ch);
    if (idx === undefined) return null; // char outside the alphabet
    if (!seenDigit && idx === 0) {
      zeros++; // leading zero char -> leading 0x00 byte
      continue;
    }
    seenDigit = true;
    n = n * 58n + BigInt(idx);
  }
  const body = [];
  while (n > 0n) {
    body.unshift(Number(n % 256n));
    n /= 256n;
  }
  const bytes = Uint8Array.from([...Array(zeros).fill(0), ...body]);
  if (bytes.length !== PAYLOAD_LEN) return null; // not a 25-byte account payload
  return bytes;
}

// --- verdict engine (pure, unit-tested) ---

export function xrplAddressVerdict(address) {
  const bytes = decodeAddress(address);
  if (!bytes) {
    return { verdict: "malformed", checksum_ok: false, is_classic_mainnet: false, flags: [], account_id_hex: null, kind: "undecodable" };
  }
  const stored = bytes.slice(-4);
  const computed = sha256d(bytes.slice(0, PAYLOAD_LEN - 4)).slice(0, 4);
  const checksum_ok = Buffer.compare(Buffer.from(stored), Buffer.from(computed)) === 0;
  const version = bytes[0];
  const is_classic_mainnet = version === VERSION_CLASSIC_MAINNET;
  const account_id = bytes.slice(1, 21);
  const account_id_hex = Buffer.from(account_id).toString("hex");
  const burn = account_id.every((b) => b === 0);

  if (burn) {
    return { verdict: "malformed", checksum_ok, is_classic_mainnet, flags: ["burn_address"], account_id_hex, kind: "burn" };
  }
  if (!checksum_ok) {
    return { verdict: "checksum_fail", checksum_ok: false, is_classic_mainnet, flags: [], account_id_hex, kind: "checksum" };
  }
  if (!is_classic_mainnet) {
    return { verdict: "malformed", checksum_ok: true, is_classic_mainnet: false, flags: ["non_account_version"], account_id_hex, kind: "version" };
  }
  return { verdict: "valid", checksum_ok: true, is_classic_mainnet: true, flags: ["classic_mainnet"], account_id_hex, kind: "classic" };
}

// --- copy (ties back to the panel fear: the checksum IS the typo detector) ---

export function xrplAddressCopy(v, res) {
  const copy = {
    valid: {
      money_note: "address verify: an agent cannot see a typo - the checksum IS the typo detector, and here it passes, so the destination is a well-formed classic mainnet account",
      headline: `valid: ${v.address} decodes clean offline - version byte, account id and 4-byte double-SHA256 checksum all check out`,
      action: `safe to set ${v.address} as Destination${v.label ? ` for ${v.label}` : ""}; log this verdict next to the payment so the check is on the record`,
    },
    checksum_fail: {
      money_note: "address verify: one flipped character passes every visual check, and the ledger cannot refund a typo - the checksum is the only detector and it says this address is corrupted",
      headline: `checksum_fail: the 4-byte double-SHA256 checksum on ${v.address} does not match - a character was dropped, flipped or swapped in transit`,
      action: `do not pay ${v.address}; re-request the address over a second channel and re-run this check before any funds move`,
    },
    malformed_burn: {
      money_note: "address verify: this encodes the ACCOUNT_ZERO burn address - XRP sent there is destroyed with no key to sign it back; the checksum may pass, the destination is still a blackhole",
      headline: `malformed: ${v.address} is the all-zero account id burn address - a valid encoding of a place that keeps your money forever`,
      action: `refuse the payment and flag the counterparty; no real vendor receives funds at the burn address`,
    },
    malformed_undecodable: {
      money_note: "address verify: the string does not decode to a 25-byte account payload, so there is no checksum to trust - paying a string you cannot even decode is paying blind",
      headline: `malformed: ${v.address} does not decode to version byte + 20-byte account id + checksum at all`,
      action: "stop the payment, treat the destination as unknown, and get a fresh address from the counterparty before retrying",
    },
    malformed_version: {
      money_note: "address verify: the checksum passes but the version byte is not the classic-mainnet account prefix - this is a valid encoding of something that is not an account, and an agent cannot see the difference by eye",
      headline: `malformed: ${v.address} decodes with a non-account version byte - likely a node key or other payload, never a payment destination`,
      action: `do not pay ${v.address}; confirm the counterparty meant a classic account address and re-run this check on the corrected string`,
    },
  };
  return copy[res.kind === "burn" ? "malformed_burn" : res.kind === "undecodable" ? "malformed_undecodable" : res.kind === "version" ? "malformed_version" : res.verdict];
}

export function buildXrplAddressVerify(v) {
  const res = xrplAddressVerdict(v.address);
  const copy = xrplAddressCopy(v, res);
  const proof_lines = [
    `- address: ${v.address}`,
    `- label: ${v.label || "none"}`,
    `- address prefix: ${String(v.address || "")[0] || "-"}`,
    `- checksum: ${res.checksum_ok ? "match (4-byte double-SHA256)" : "MISMATCH"}`,
    `- classic mainnet version byte 0x00: ${res.is_classic_mainnet ? "yes" : "no"}`,
    `- account id: ${res.account_id_hex || "undecodable"}`,
    `- flags: ${res.flags.length ? res.flags.join(", ") : "none"}`,
  ];
  return {
    verdict: res.verdict,
    address_prefix: String(v.address || "")[0] || "",
    checksum_ok: res.checksum_ok,
    is_classic_mainnet: res.is_classic_mainnet,
    flags: res.flags,
    account_id_hex: res.account_id_hex || "",
    label: v.label || "",
    money_note: copy.money_note,
    headline: copy.headline,
    action: copy.action,
    proof_lines,
  };
}

// --- tool object ---

export const xrplAddressVerifyTool = {
  slug: "x402-xrpl-address-verify",
  path: "/api/x402/x402-xrpl-address-verify",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno XRPL Address Verify Desk",
  tags: ["agent-tools", "trust", "xrpl", "payments"],
  description:
    "x402 xrpl address verify: An agent cannot see a typo: one flipped character and the XRP lands at a stranger's address forever. x402-xrpl-address-verify checks an XRPL classic address fully offline BEFORE paying: base58 decode, classic-mainnet version byte, 4-byte double-SHA256 checksum, burn-address flag. Verdicts: valid, checksum_fail, malformed. No network, no account, deterministic. $0.002 on Base. Params: address= (required), label=.",
  params: {
    address: { description: "XRPL classic address to verify, required" },
    label: { description: "optional counterparty label for your logs, e.g. coffee-vendor, max 80 chars" },
  },
  required: ["address"],
  exampleQuery: {
    address: "rDTXLQ7ZKZVKz33zJbHjgVShjsBnqMBhmN",
    label: "coffee-vendor",
  },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string" },
      address_prefix: { type: "string" },
      checksum_ok: { type: "boolean" },
      is_classic_mainnet: { type: "boolean" },
      flags: { type: "array", items: { type: "string" } },
      account_id_hex: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" }, "label": { "type": "string" }, "proof_lines": { "type": "array" } },
    required: ["verdict", "checksum_ok", "is_classic_mainnet", "flags", "money_note", "headline", "action"],
  },
  outputExample: {
      "verdict": "valid",
      "address_prefix": "r",
      "checksum_ok": true,
      "is_classic_mainnet": true,
      "flags": [
        "classic_mainnet"
      ],
      "account_id_hex": "88a5a57c829f40f25ea83385bbde6c3d8b4ca082",
      "label": "coffee-vendor",
      "money_note": "address verify: an agent cannot see a typo - the checksum IS the typo detector, and here it passes, so the destination is a well-formed classic mainnet account",
      "headline": "valid: rDTXLQ7ZKZVKz33zJbHjgVShjsBnqMBhmN decodes clean offline - version byte, account id and 4-byte double-SHA256 checksum all check out",
      "action": "safe to set rDTXLQ7ZKZVKz33zJbHjgVShjsBnqMBhmN as Destination for coffee-vendor; log this verdict next to the payment so the check is on the record",
      "proof_lines": [
        "- address: rDTXLQ7ZKZVKz33zJbHjgVShjsBnqMBhmN",
        "- label: coffee-vendor",
        "- address prefix: r",
        "- checksum: match (4-byte double-SHA256)",
        "- classic mainnet version byte 0x00: yes",
        "- account id: 88a5a57c829f40f25ea83385bbde6c3d8b4ca082",
        "- flags: classic_mainnet"
      ]
    },
  validate(q) {
    if (q?.address === undefined || String(q.address).trim() === "") return { ok: false, error: "ADDRESS_REQUIRED" };
    const address = String(q.address).trim();
    if (address.length < 25 || address.length > 36) return { ok: false, error: "ADDRESS_LENGTH_INVALID (want 25-36 chars)" };
    for (const ch of address) {
      if (!CHAR_MAP.has(ch)) return { ok: false, error: "ADDRESS_CHARS_INVALID (base58 XRPL alphabet only - no 0, O, I, l)" };
    }
    const label = q.label === undefined || q.label === null ? "" : String(q.label).trim();
    if (label.length > 80) return { ok: false, error: "LABEL_TOO_LONG (max 80 chars)" };
    return { ok: true, value: { address, label } };
  },
  async run(v) {
    return buildXrplAddressVerify(v);
  },
};

export default xrplAddressVerifyTool;

// tests-x402/test-xrpl-address-verify.mjs — offline checks for x402-xrpl-address-verify
// Crypto facts are computed here with node:crypto, not hardcoded blindly.
// Note: r9cZA1mLK5R5Am25AfFZY3MZer5ss8ykuD (old docs example) was checked and
// FAILS the checksum (stored ade1fdb0 vs computed 8f668f7f), so the known-good
// fixtures below are the xrpl.org-published rDTXLQ7... and the genesis account.
import { createHash } from "node:crypto";
import { encodeAddress, decodeAddress, XRPL_ALPHABET, xrplAddressVerifyTool, xrplAddressVerdict } from "../api/_lib/x402tools/x402-xrpl-address-verify.mjs";

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

const sha256d = (buf) => createHash("sha256").update(createHash("sha256").update(buf).digest()).digest();
const cs4 = (payload) => sha256d(payload).subarray(0, 4);

const GOOD = "rDTXLQ7ZKZVKz33zJbHjgVShjsBnqMBhmN";      // xrpl.org encode_address.js sample output
const GENESIS = "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh"; // genesis account, xrpl.org special addresses
const base = { address: GOOD, label: "coffee-vendor" };

// fixture integrity (computed, not trusted)
ok("GOOD decodes 25 bytes", decodeAddress(GOOD) instanceof Uint8Array && decodeAddress(GOOD).length === 25);
ok("GOOD checksum computed matches stored", Buffer.from(decodeAddress(GOOD).slice(-4)).toString("hex") === cs4(decodeAddress(GOOD).slice(0, 21)).toString("hex"));
ok("GENESIS checksum computed matches stored", Buffer.from(decodeAddress(GENESIS).slice(-4)).toString("hex") === cs4(decodeAddress(GENESIS).slice(0, 21)).toString("hex"));

// module shape
ok("slug", xrplAddressVerifyTool.slug === "x402-xrpl-address-verify");
ok("priceAtomic", xrplAddressVerifyTool.priceAtomic === 2000);
ok("priceLabel", xrplAddressVerifyTool.priceLabel === "0.002");
ok("description length", xrplAddressVerifyTool.description.length <= 450);
ok("description has slug", xrplAddressVerifyTool.description.includes("x402-xrpl-address-verify"));
ok("required present", Array.isArray(xrplAddressVerifyTool.required) && xrplAddressVerifyTool.required.includes("address"));
ok("exampleQuery all strings", Object.values(xrplAddressVerifyTool.exampleQuery).every((x) => typeof x === "string"));
ok("alphabet length", XRPL_ALPHABET.length === 58);
ok("alphabet excludes l I O 0", !/[lIO0]/.test(XRPL_ALPHABET));

// validate errors (SCREAMING_SNAKE)
ok("missing address", xrplAddressVerifyTool.validate({ label: "x" }).error === "ADDRESS_REQUIRED");
ok("empty address", xrplAddressVerifyTool.validate({ ...base, address: "" }).error === "ADDRESS_REQUIRED");
ok("too short", xrplAddressVerifyTool.validate({ ...base, address: "r9cZA1mLK5R5Am25AfFZY3M" }).error.startsWith("ADDRESS_LENGTH_INVALID"));
ok("too long", xrplAddressVerifyTool.validate({ ...base, address: "r".repeat(37) }).error.startsWith("ADDRESS_LENGTH_INVALID"));
ok("invalid char O", xrplAddressVerifyTool.validate({ ...base, address: GOOD.slice(0, 10) + "O" + GOOD.slice(11) }).error.startsWith("ADDRESS_CHARS_INVALID"));
ok("invalid char l", xrplAddressVerifyTool.validate({ ...base, address: GOOD.slice(0, 3) + "l" + GOOD.slice(4) }).error.startsWith("ADDRESS_CHARS_INVALID"));
ok("valid passes", xrplAddressVerifyTool.validate(base).ok === true);
ok("label optional", xrplAddressVerifyTool.validate({ address: GOOD }).ok === true);
ok("label too long", xrplAddressVerifyTool.validate({ ...base, label: "x".repeat(81) }).error === "LABEL_TOO_LONG (max 80 chars)");

// verdict branches
ok("valid on known-good", xrplAddressVerifyTool.validate(base).ok && (await xrplAddressVerifyTool.run(xrplAddressVerifyTool.validate(base).value)).verdict === "valid");
const r = await xrplAddressVerifyTool.run(base);
ok("valid flags classic_mainnet", r.verdict === "valid" && r.flags.includes("classic_mainnet"));
ok("checksum_ok true", r.checksum_ok === true && r.is_classic_mainnet === true);
ok("address_prefix r", r.address_prefix === "r");
ok("genesis also valid", xrplAddressVerdict(GENESIS).verdict === "valid");

// tampered variant -> checksum_fail (computed in-test, last char swapped)
const tam = GOOD.slice(0, -1) + (GOOD.endsWith("N") ? "M" : "N");
ok("tamper stays valid-shaped", xrplAddressVerifyTool.validate({ ...base, address: tam }).ok === true);
ok("tamper checksum_fail", xrplAddressVerdict(tam).verdict === "checksum_fail");
ok("tamper checksum_ok false", xrplAddressVerdict(tam).checksum_ok === false);
const rTam = await xrplAddressVerifyTool.run({ ...base, address: tam });
ok("tamper money_note warns typo", rTam.money_note.includes("typo") && rTam.action.startsWith("do not pay"));

// bitcoin-style string: chars all inside the alphabet but payload is not 25 bytes
ok("bitcoin eater malformed", xrplAddressVerdict("1BitcoinEaterAddressEaterNotXrp").verdict === "malformed");
ok("bitcoin eater validate passes shape", xrplAddressVerifyTool.validate({ ...base, address: "1BitcoinEaterAddressEaterNotXrp" }).ok === true);

// encode/decode roundtrip (random-ish payloads, computed here)
for (let i = 0; i < 3; i++) {
  const payload = new Uint8Array(25);
  payload[0] = 0x00;
  createHash("sha256").update("seed-" + i).digest().subarray(0, 20).forEach((b, j) => { payload[1 + j] = b; });
  cs4(payload.slice(0, 21)).forEach((b, j) => { payload[21 + j] = b; });
  const addr = encodeAddress(payload);
  ok("roundtrip " + i, addr[0] === "r" && Buffer.from(decodeAddress(addr)).toString("hex") === Buffer.from(payload).toString("hex"));
}

// burn-address branch: construct ACCOUNT_ZERO payload with the module encoder
const burnPayload = new Uint8Array(25); // version 0x00 + 20 zero bytes + checksum
cs4(burnPayload.slice(0, 21)).forEach((b, j) => { burnPayload[21 + j] = b; });
const burnAddr = encodeAddress(burnPayload);
ok("constructed burn equals ACCOUNT_ZERO", burnAddr === "rrrrrrrrrrrrrrrrrrrrrhoLvTp");
const rBurn = await xrplAddressVerifyTool.run({ ...base, address: burnAddr });
ok("burn verdict malformed", rBurn.verdict === "malformed");
ok("burn flags", rBurn.flags.includes("burn_address"));
ok("burn money_note blackhole", rBurn.money_note.includes("burn") || rBurn.money_note.includes("blackhole"));

// non-account version byte: checksum ok but version != 0x00
const verPayload = new Uint8Array(25);
verPayload[0] = 0x1c; // node public key prefix, not an account
createHash("sha256").update("node-key").digest().subarray(0, 20).forEach((b, j) => { verPayload[1 + j] = b; });
cs4(verPayload.slice(0, 21)).forEach((b, j) => { verPayload[21 + j] = b; });
const rVer = await xrplAddressVerifyTool.run({ ...base, address: encodeAddress(verPayload) });
ok("non-account version malformed", rVer.verdict === "malformed" && rVer.flags.includes("non_account_version") && rVer.checksum_ok === true);

// undecodable: right char count, wrong payload size
const rBig = await xrplAddressVerifyTool.run({ ...base, address: "r".repeat(36) });
ok("36 r's malformed", rBig.verdict === "malformed" && rBig.flags.length === 0);

// exampleQuery lands the richest passing verdict
const ex = xrplAddressVerifyTool.exampleQuery;
const exV = xrplAddressVerifyTool.validate(ex);
ok("example validates", exV.ok === true);
const rEx = await xrplAddressVerifyTool.run(exV.value);
ok("example richest verdict", rEx.verdict === "valid" && rEx.checksum_ok && rEx.is_classic_mainnet && rEx.flags.includes("classic_mainnet"));

// outputExample satisfies outputSchema (numbers/bools not null)
const os = xrplAddressVerifyTool.outputSchema;
const oe = xrplAddressVerifyTool.outputExample;
ok("example required keys", os.required.every((k) => oe[k] !== undefined));
ok("example types match schema", Object.entries(os.properties).every(([k, spec]) => {
  const val = oe[k];
  if (val === undefined || val === null) return true;
  if (spec.type === "string") return typeof val === "string";
  if (spec.type === "boolean") return typeof val === "boolean";
  if (spec.type === "array") return Array.isArray(val) && val.every((x) => typeof x === "string");
  return false;
}));
ok("run output satisfies schema", os.required.every((k) => rEx[k] !== undefined) && Object.entries(os.properties).every(([k, spec]) => {
  const val = rEx[k];
  if (val === undefined || val === null) return true;
  if (spec.type === "string") return typeof val === "string";
  if (spec.type === "boolean") return typeof val === "boolean";
  if (spec.type === "array") return Array.isArray(val) && val.every((x) => typeof x === "string");
  return false;
}));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);

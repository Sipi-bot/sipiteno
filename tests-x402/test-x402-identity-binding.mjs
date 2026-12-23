// Tests for x402-identity-binding: pure helpers and verdict copy (offline, 0 network).
import {
  normalizeDomain, sameAddr, padUint256, buildTokenURICall, collectPayTos,
  collectErc8004Registrations, chainFromRegistry, resolveMetadataUri,
  domainMatch, bindingVerdict, copyFor,
} from "../api/_lib/x402tools/x402-identity-binding.mjs";

let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) pass++; else { fail++; console.log("FAIL", label); } };

// normalizeDomain
ok(normalizeDomain("example.com") === "example.com", "nd: plain");
ok(normalizeDomain("https://example.com/x402") === "example.com", "nd: url+path");
ok(normalizeDomain("https://www.Example.com/") === "example.com", "nd: www+case");
ok(normalizeDomain("http://example.com:8080/a") === "example.com", "nd: port");
ok(normalizeDomain("example.com?x=1#frag") === "example.com", "nd: query+frag");
ok(normalizeDomain("  EXAMPLE.com  ") === "example.com", "nd: trim");
ok(normalizeDomain("") === null, "nd: empty");
ok(normalizeDomain("not a domain") === null, "nd: spaces");
ok(normalizeDomain("localhost") === null, "nd: no dot");
ok(normalizeDomain(null) === null, "nd: null");
ok(normalizeDomain(42) === null, "nd: number");

// sameAddr
const A = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
ok(sameAddr(A, A.toLowerCase()) === true, "addr: case-insensitive");
ok(sameAddr(A, "0x" + "1".repeat(40)) === false, "addr: different");
ok(sameAddr(A, "nope") === false, "addr: garbage");
ok(sameAddr(A, null) === false, "addr: null");
ok(sameAddr(null, A) === false, "addr: null left");
ok(sameAddr(42, 42) === false, "addr: numbers");

// padUint256 + buildTokenURICall
ok(padUint256(1) === "0x" + "0".repeat(63) + "1", "pad: one");
ok(padUint256("1235480").length === 66, "pad: 66 chars");
const call = buildTokenURICall("0xabc", 7);
ok(call.to === "0xabc", "call: to");
ok(call.data.startsWith("0xc87b56dd"), "call: tokenURI selector");
ok(call.data.length === 2 + 8 + 64, "call: selector + padded id");
ok(call.data.slice(-2) === "07", "call: id 7 right-aligned");

// collectPayTos
ok(collectPayTos({ accepts: [{ payTo: A }] }).length === 1, "pt: accepts.payTo");
ok(collectPayTos({ payment: { payee: A.toLowerCase() } })[0] === A.toLowerCase(), "pt: payee kept");
ok(collectPayTos({ a: { b: { recipient: A } } }).length === 1, "pt: nested recipient");
ok(collectPayTos({ address: A }).length === 1, "pt: address key");
ok(collectPayTos({ url: "https://x.com" }).length === 0, "pt: no addr no hit");
ok(collectPayTos({ balance: A }).length === 0, "pt: wrong key skipped");
ok(collectPayTos([{ payTo: A }]).length === 1, "pt: array of objects");
ok(collectPayTos("0x" + "a".repeat(40)).length === 0, "pt: bare string ignored");
ok(collectPayTos(null).length === 0, "pt: null");

// collectErc8004Registrations
const reg = collectErc8004Registrations({
  registrations: [{ type: "erc8004", chain: "base", agentId: 1235480 }],
});
ok(reg.length === 1, "reg: found");
ok(reg[0].chain === "base" && String(reg[0].agentId) === "1235480", "reg: fields");
const reg2 = collectErc8004Registrations({ metadata: { erc8004: [{ agentId: "42" }] } });
ok(reg2.length === 1 && reg2[0].agentId === "42", "reg: nested erc8004 key");
ok(collectErc8004Registrations({ foo: { bar: 1 } }).length === 0, "reg: none");
ok(collectErc8004Registrations(null).length === 0, "reg: null");
const reg3 = collectErc8004Registrations({ registrations: [{ agentRegistry: "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432", agentId: 5 }] });
ok(reg3.length === 1 && reg3[0].chain === "base", "reg: chain derived from registry addr");

// chainFromRegistry
ok(chainFromRegistry("0x8004A169FB4a3325136EB29fA0ceB6D2e539a432") === "base", "chain: base");
ok(chainFromRegistry("0x8004A818B296C994B39d40e219d425a049a72d0e") === "ethereum", "chain: ethereum");
ok(chainFromRegistry("0x" + "9".repeat(40)) === null, "chain: unknown");
ok(chainFromRegistry(123) === null, "chain: number");

// resolveMetadataUri
ok(resolveMetadataUri("https://x.com/a.json") === "https://x.com/a.json", "uri: https");
ok(resolveMetadataUri("ipfs://QmHash") === "https://ipfs.io/ipfs/QmHash", "uri: ipfs");
ok(resolveMetadataUri("ipfs://ipfs/QmHash") === "https://ipfs.io/ipfs/QmHash", "uri: ipfs ipfs/");
ok(resolveMetadataUri("ftp://x") === null, "uri: unsupported");
ok(resolveMetadataUri("") === null, "uri: empty");
ok(resolveMetadataUri(null) === null, "uri: null");

// domainMatch
ok(domainMatch("https://example.com/agent.json", "example.com") === true, "dm: exact");
ok(domainMatch("https://agent.example.com", "example.com") === false, "dm: subdomain != apex");
ok(domainMatch("not-a-url", "example.com") === false, "dm: garbage");
ok(domainMatch(undefined, "example.com") === false, "dm: null url");
ok(domainMatch("https://example.com", null) === false, "dm: null domain");

// bindingVerdict
ok(bindingVerdict({ discovery: true, registered: true, domain_match: true, payto_conflict: false, chain_ok: true }) === "identity_bound", "v: bound");
ok(bindingVerdict({ discovery: true, registered: true, domain_match: false, payto_conflict: false, chain_ok: true }) === "identity_mismatch", "v: domain mismatch");
ok(bindingVerdict({ discovery: true, registered: true, domain_match: true, payto_conflict: true, chain_ok: true }) === "identity_mismatch", "v: payto mismatch");
ok(bindingVerdict({ discovery: true, registered: false, domain_match: false, payto_conflict: false, chain_ok: true }) === "no_erc8004_registration", "v: unregistered");
ok(bindingVerdict({ discovery: false, registered: false, domain_match: false, payto_conflict: false, chain_ok: true }) === "no_x402_discovery", "v: no discovery");
ok(bindingVerdict({ discovery: true, registered: true, domain_match: true, payto_conflict: false, chain_ok: false }) === "identity_unverifiable", "v: chain down");
ok(bindingVerdict({ discovery: false, registered: false, domain_match: false, payto_conflict: false, chain_ok: false }) === "identity_unverifiable", "v: chain down wins");

// copyFor
for (const v of ["identity_bound", "identity_mismatch", "no_erc8004_registration", "identity_unverifiable", "no_x402_discovery"]) {
  const c = copyFor(v, { domain: "example.com", registrations: 1 });
  ok(c.verdict === v && typeof c.money_note === "string" && typeof c.headline === "string" && typeof c.action === "string", `copy: ${v}`);
  ok(c.headline.length <= 500, `copy: ${v} headline <= 500`);
}
ok(copyFor("identity_bound", { domain: "d.com", registrations: 1 }).headline.includes("d.com"), "copy: domain in headline");

console.log(`pass ${pass} fail ${fail}`);
process.exit(fail === 0 ? 0 : 1);

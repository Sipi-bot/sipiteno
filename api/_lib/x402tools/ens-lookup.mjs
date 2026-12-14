// ENS Lookup: per-call ENS forward/reverse resolution + text records via on-chain ENS registry, keyless.
// Charged only when the requested record resolves.

const RPCS = ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org"];
const REGISTRY = "0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e";
import { createPublicClient as _createPublicClient, http as _http } from "viem";
import { mainnet as _mainnet } from "viem/chains";
import { encodeFunctionData as _encode, getAddress as _getAddress, namehash as _namehash } from "viem";

const RES_ABI = [{ type: "function", name: "resolver", stateMutability: "view", inputs: [{ name: "node", type: "bytes32" }], outputs: [{ name: "", type: "address" }] }];
const ADDR_ABI = [{ type: "function", name: "addr", stateMutability: "view", inputs: [{ name: "node", type: "bytes32" }], outputs: [{ name: "", type: "address" }] }];
const NAME_ABI = [{ type: "function", name: "name", stateMutability: "view", inputs: [{ name: "node", type: "bytes32" }], outputs: [{ name: "", type: "string" }] }];
const TEXT_ABI = [{ type: "function", name: "text", stateMutability: "view", inputs: [{ name: "node", type: "bytes32" }, { name: "key", type: "string" }], outputs: [{ name: "", type: "string" }] }];

let _client = null;
function client() {
  if (!_client) _client = _createPublicClient({ chain: _mainnet, transport: _http(RPCS[0]) });
  return _client;
}

async function rawCall(to, data) {
  const hex = await client().request({ method: "eth_call", params: [{ to, data }, "latest"] });
  const w = [];
  for (let i = 2; i + 64 <= hex.length; i += 64) w.push(BigInt("0x" + hex.slice(i, i + 64)));
  return w;
}

function decodeString(w) {
  if (!w || w.length < 2 || w[1] <= 0n) return null;
  const len = Number(w[1]);
  let s = "";
  for (let i = 2; i < w.length && s.length < len; i++) {
    for (let b = 31; b >= 0 && s.length < len; b--) {
      const ch = Number((w[i] >> BigInt(b * 8)) & 0xffn);
      if (ch) s += String.fromCharCode(ch);
    }
  }
  return s || null;
}

function isEthName(s) {
  return /^[a-zA-Z0-9-_.]{3,255}$/.test(s) && s.toLowerCase().endsWith(".eth");
}
function isAddress(s) {
  return /^0x[0-9a-fA-F]{40}$/.test(s);
}

const TEXT_KEYS = ["com.twitter", "url", "email", "description"];

export const ensLookupTool = {
  slug: "ens-lookup",
  path: "/api/x402/ens-lookup",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno ENS Lookup",
  tags: ["ens", "ens-lookup", "names", "web3", "crypto", "agents", "identity"],
  description:
    "Per-call ENS resolution straight from the Ethereum name registry: .eth name to address, address to primary .eth name, plus profile text records (twitter, url, email). Keyless, on-chain source of truth. Charged only when the record resolves. $0.005 USDC on Base. Free preview at /api/x402/ens-lookup-preview.",
  params: {
    name: { description: "A .eth name to resolve (e.g. vitalik.eth), or a 0x address for reverse lookup" },
  },
  required: ["name"],
  exampleQuery: { name: "vitalik.eth" },
  outputSchema: {
    type: "object",
    properties: { result: { type: "object" }, "query": { "type": "string" }, "kind": { "type": "string" }, "source": { "type": "string" }, "note": { "type": "string" } },
    required: ["result"],
  },
  outputExample: {
      "query": "vitalik.eth",
      "kind": "forward",
      "result": {
        "address": "0xd8da6bf26964af9d7eed9e03e53415d37aa96045",
        "records": {
          "com.twitter": "VitalikButerin",
          "url": "https://vitalik.ca",
          "description": "mi pinxe lo crino tcati"
        }
      },
      "source": "ENS registry on Ethereum mainnet (on-chain read)",
      "note": "Charged only when the record resolved."
    },
  validate(q) {
    const s = String(q?.name ?? "").trim();
    if (isEthName(s)) return { ok: true, value: { kind: "forward", name: s } };
    if (isAddress(s)) return { ok: true, value: { kind: "reverse", address: _getAddress(s) } };
    return { ok: false, error: "invalid_name", hint: "a .eth name like vitalik.eth, or a 0x address" };
  },
  async run(v, _deps) {
    if (!v || typeof v !== "object" || v.kind === undefined) {
      const c = this.validate(v && typeof v === "object" ? v : {});
      if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
      v = c.value;
    }
    let result;
    if (v.kind === "forward") {
      const node = _namehash(v.name);
      const last = { resolver: null, addr: null };
      let resolver = null;
      for (const _rpc of [0]) {
        try {
          const w = await rawCall(REGISTRY, _encode({ abi: RES_ABI, functionName: "resolver", args: [node] }));
          if (w[0] > 0n) resolver = "0x" + w[0].toString(16).padStart(40, "0");
        } catch (e) { return { ok: false, status: 502, error: "registry_unreachable", note: "no payment was taken" }; }
      }
      if (!resolver || resolver === "0x0000000000000000000000000000000000000000") {
        return { ok: false, status: 404, error: "name_not_found", note: "no payment was taken", hint: "check the spelling; unregistered names return 404 and are not charged" };
      }
      last.resolver = resolver;
      const wa = await rawCall(_getAddress(resolver), _encode({ abi: ADDR_ABI, functionName: "addr", args: [node] }));
      if (wa[0] > 0n) last.addr = "0x" + wa[0].toString(16).padStart(40, "0");
      if (!last.addr) {
        return { ok: false, status: 404, error: "no_address_record", note: "no payment was taken" };
      }
      const records = {};
      for (const key of TEXT_KEYS) {
        try {
          const wt = await rawCall(_getAddress(resolver), _encode({ abi: TEXT_ABI, functionName: "text", args: [node, key] }));
          const val = decodeString(wt);
          if (val) records[key] = val;
        } catch { /* optional record */ }
      }
      result = { query: v.name, kind: "forward", result: { address: last.addr, records } };
    } else {
      const node = _namehash(v.address.toLowerCase().slice(2) + ".addr.reverse");
      let w = await rawCall(REGISTRY, _encode({ abi: RES_ABI, functionName: "resolver", args: [node] }));
      if (w[0] <= 0n) {
        return { ok: false, status: 404, error: "no_reverse_record", note: "no payment was taken", hint: "this address has no primary ENS name; not charged" };
      }
      const resolver = "0x" + w[0].toString(16).padStart(40, "0");
      w = await rawCall(_getAddress(resolver), _encode({ abi: NAME_ABI, functionName: "name", args: [node] }));
      const name = decodeString(w);
      if (!name) {
        return { ok: false, status: 404, error: "no_reverse_record", note: "no payment was taken" };
      }
      result = { query: v.address, kind: "reverse", result: { name } };
    }
    return {
      ok: true,
      result: { ...result, source: "ENS registry on Ethereum mainnet (on-chain read)", note: "Charged only when the record resolved." },
    };
  },
};

// x402-mac-info: parse and explain a MAC address, fully offline.
// Agents debugging networks (or scanning device inventories) get MACs in
// every format and need three answers: is it real, who made the hardware,
// and is it randomized for privacy. Send the MAC and I normalize it
// (colon/hyphen/dot/bare), check structure, flag the multicast bit, flag
// locally-administered (randomized) addresses, and identify the vendor from
// an embedded OUI table of the most common hardware makers. Deterministic,
// no external calls, no lookups sent anywhere. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-mac-info-preview.

const OUI = {
  "00:1a:2b": "Ayecom", "00:1b:63": "Apple", "00:1c:b3": "Apple", "00:03:93": "Apple", "28:6d:97": "Apple",
  "ac:de:48": "Apple", "f0:18:98": "Apple", "a4:83:e7": "Apple", "14:99:e2": "Samsung", "00:16:32": "Samsung",
  "8c:77:12": "Samsung", "00:09:0f": "Fortinet", "00:1b:17": "Palo Alto", "00:25:90": "Supermicro",
  "00:50:56": "VMware", "00:0c:29": "VMware", "00:05:69": "VMware", "00:1c:14": "VMware",
  "00:15:5d": "Microsoft Hyper-V", "00:03:ff": "Microsoft", "00:1d:d8": "Microsoft",
  "3c:22:fb": "Apple", "6c:19:8f": "Intel", "00:1f:3b": "Intel", "a0:a8:cd": "Intel",
  "d8:cb:8a": "Intel", "f4:39:8b": "Intel", "00:1a:a0": "Intel", "00:24:d7": "Intel",
  "00:1e:67": "Intel", "00:2b:e9": "Intel", "84:7b:57": "Intel", "00:26:b9": "Intel",
  "00:1a:6f": "Lenovo", "54:e1:ad": "Intel", "e4:54:e8": "Intel", "44:03:2c": "Intel",
  "fc:fb:fb": "Cisco", "00:1b:0d": "Cisco", "00:1d:70": "Cisco", "00:25:45": "Cisco",
  "00:1c:73": "Arista", "00:50:c2": "IEEE private", "b8:27:eb": "Raspberry Pi", "dc:a6:32": "Raspberry Pi",
  "d8:3a:dd": "Raspberry Pi", "e4:5f:01": "Raspberry Pi", "28:cd:c1": "Raspberry Pi",
  "5c:cf:7f": "Espressif (ESP8266)", "24:6f:28": "Espressif (ESP32)", "24:0a:c4": "Espressif (ESP8266)",
  "30:ae:a4": "Espressif (ESP32)", "bc:dd:c2": "Espressif (ESP32)", "a4:cf:12": "Espressif (ESP32)",
  "00:1e:42": "MikroTik", "48:8f:5a": "MikroTik", "d4:ca:6d": "MikroTik", "64:d1:54": "MikroTik",
  "f0:9f:c2": "Ubiquiti", "24:a4:3c": "Ubiquiti", "78:8a:20": "Ubiquiti", "44:d9:e7": "Ubiquiti",
  "e0:63:da": "Ubiquiti", "74:ac:b9": "Ubiquiti", "d8:0d:17": "TP-Link", "50:c7:bf": "TP-Link",
  "ec:08:6b": "Netgear", "a0:40:a0": "Netgear", "b0:b9:8a": "Netgear", "9c:3d:cf": "Netgear",
  "34:ce:00": "Netgear", "00:24:b2": "Netgear", "20:dc:e6": "Netgear", "f8:1a:67": "Netgear",
  "74:da:38": "D-Link", "28:10:7b": "D-Link", "00:1b:11": "D-Link", "00:05:5d": "D-Link",
  "8c:dc:d4": "ASUS", "ac:9e:17": "ASUS", "00:1f:c6": "ASUS", "40:b0:76": "ASUS",
  "88:66:a5": "Huawei", "00:18:82": "Huawei", "00:25:9e": "Huawei", "34:6b:d3": "Huawei",
  "78:1d:ba": "Xiaomi", "64:09:80": "Xiaomi", "ac:c1:ee": "Xiaomi", "f4:f5:d8": "Xiaomi",
  "00:1c:62": "Dell", "00:14:22": "Dell", "b8:ca:3a": "Dell", "f8:db:88": "Dell",
  "00:1a:4b": "HP", "00:1f:29": "HP", "3c:d9:2b": "HP", "b4:39:d6": "HP",
  "00:17:88": "Signify (Philips Hue)", "00:21:57": "Drobo", "00:26:75": "VMware",
  "1c:91:80": "Sony", "00:19:63": "Sony", "34:4b:50": "Sony", "00:0d:4b": "Zebra",
  "d0:22:be": "NVIDIA", "00:04:4b": "NVIDIA", "00:11:b9": "MediaTek", "0c:96:bf": "MediaTek",
  "00:18:4d": "MediaTek", "00:0c:e7": "Wistron", "00:16:cb": "Apple", "00:20:a6": "Cabletron",
  "00:04:75": "Sun", "00:03:ba": "Oracle/Sun", "14:da:e9": "Western Digital", "00:90:a9": "Western Digital",
  "10:68:38": "Synology", "00:11:32": "Synology", "90:09:d0": "Synology", "00:1c:c0": "Intel 3945",
};

export const macInfoTool = {
  slug: "x402-mac-info",
  path: "/api/x402/x402-mac-info",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 MAC Info",
  tags: ["network", "dev", "hardware"],
  description:
    "Parse and explain a MAC address, fully offline. Normalizes any format (colon, hyphen, dot, bare), checks structure, flags the multicast bit, flags locally-administered (randomized/privacy) addresses, and identifies the vendor from an embedded OUI table of common hardware makers (Apple, Intel, Cisco, Raspberry Pi, Espressif, MikroTik, Ubiquiti and more). No lookups sent anywhere. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-mac-info-preview.",
  params: {
    mac: { description: "MAC address in any common format", example: "b8-27-eb-12-34-56" },
  },
  required: ["mac"],
  exampleQuery: { mac: "b8-27-eb-12-34-56" },
  outputSchema: {
    type: "object",
    properties: { normalized: { type: "object" }, valid: { type: "boolean" }, "input": { "type": "string" }, "vendor": { "type": "string" }, "flags": { "type": "object" }, "warnings": { "type": "array" } },
    required: ["normalized", "valid"],
  },
  outputExample: {
      "input": "b8-27-eb-12-34-56",
      "valid": true,
      "normalized": {
        "colon": "b8:27:eb:12:34:56",
        "hyphen": "b8-27-eb-12-34-56",
        "dot": "b827.eb12.3456",
        "eui48": "B827EB123456"
      },
      "vendor": "Raspberry Pi",
      "flags": {
        "multicast": false,
        "locally_administered": false,
        "likely_randomized": false
      },
      "warnings": []
    },
  validate(q) {
    const mac = String(q?.mac || "").trim();
    if (!mac) return { ok: false, error: "missing_mac" };
    if (mac.length > 32) return { ok: false, error: "too_long" };
    return { ok: true, value: { mac } };
  },
  async run(v) {
    const warnings = [];
    let hex = v.mac.toLowerCase().replace(/[^0-9a-f]/g, "");
    const valid = hex.length === 12 && /^[0-9a-f]+$/.test(hex);
    if (!valid) {
      return { ok: true, result: { input: v.mac, valid: false, error: "invalid_mac", hint: "expected 12 hex digits, e.g. b8:27:eb:12:34:56", warnings: ["parsed " + hex.length + " hex chars, need 12"] } };
    }
    const b = [0, 2, 4, 6, 8, 10].map((i) => hex.slice(i, i + 2));
    const oct1 = parseInt(b[0], 16);
    const flags = {
      multicast: !!(oct1 & 0x01),
      locally_administered: !!(oct1 & 0x02),
      likely_randomized: !!(oct1 & 0x02),
    };
    if (flags.likely_randomized) warnings.push("locally-administered bit set: this MAC is likely randomized (privacy MAC), so vendor lookup will not identify the device maker");
    const oui = b.slice(0, 3).join(":");
    const vendor = flags.likely_randomized ? null : (OUI[oui] || null);
    if (!vendor && !flags.likely_randomized) warnings.push("vendor not in embedded OUI table (covers common makers only)");
    return { ok: true, result: {
      input: v.mac,
      valid: true,
      normalized: { colon: b.join(":"), hyphen: b.join("-"), dot: hex.slice(0, 4) + "." + hex.slice(4, 8) + "." + hex.slice(8), eui48: hex.toUpperCase() },
      vendor,
      flags,
      warnings,
    } };
  },
};

import { createPublicKey, verify } from "node:crypto";

export const DEFAULT_BASE_URL = "https://sipiteno.com";

export type PreflightOptions = {
  apiKey?: string;
  referrer?: string;
  preview?: boolean;
  baseUrl?: string;
  fetch?: typeof fetch;
  maxUsd?: number;
  method?: "GET" | "POST";
};

export type CheckOptions = PreflightOptions & {
  params?: Record<string, string | number | boolean | undefined>;
};

export type JsonObject = Record<string, unknown>;

export type Receipt = {
  version?: string;
  receipt_id?: string;
  issued_at?: string;
  endpoint?: string;
  referrer?: string | null;
  rail?: string;
  tx_hash?: string | null;
  amount_usd?: string;
  decision?: string;
  payload_sha256?: string;
  kid?: string;
  sig_b64?: string;
  [key: string]: unknown;
};

export type PublicKeyJwk = {
  kty?: string;
  crv?: string;
  x?: string;
  kid?: string;
  [key: string]: unknown;
};

export class SipitenoError extends Error {
  status: number;
  body: unknown;

  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = "SipitenoError";
    this.status = status;
    this.body = body;
  }
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(obj[key])}`).join(",")}}`;
}

export function scoreFromVerdict(verdict: unknown, flags: unknown): number {
  const list = Array.isArray(flags) ? flags : [];
  const v = String(verdict || "").toLowerCase();
  if (v === "allow" || v === "pass") return Math.max(80, 100 - list.length * 4);
  if (v === "warn") return Math.max(50, 75 - list.length * 5);
  if (v === "block" || v === "fail") return Math.max(10, 40 - list.length * 5);
  return 0;
}

export function topLeaks(flags: unknown, limit = 3): string[] {
  if (!Array.isArray(flags)) return [];
  return flags.map((flag) => String(flag)).filter(Boolean).slice(0, limit);
}

function origin(opts?: { baseUrl?: string }): string {
  return String(opts?.baseUrl || DEFAULT_BASE_URL).replace(/\/$/, "");
}

function headersFor(opts?: PreflightOptions): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const apiKey = opts?.apiKey?.trim();
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
    headers["X-API-Key"] = apiKey;
  }
  const referrer = opts?.referrer?.trim();
  if (referrer) {
    headers["X-Sipi-Referral"] = referrer;
    headers["X-Referrer"] = referrer;
  }
  return headers;
}

function wantsPreview(opts?: PreflightOptions): boolean {
  if (opts?.preview === true) return true;
  if (opts?.preview === false) return false;
  return !opts?.apiKey;
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { error: "invalid_json", raw: text.slice(0, 200) };
  }
}

export async function callEndpoint(
  path: string,
  params: Record<string, string | number | boolean | undefined>,
  opts?: PreflightOptions,
): Promise<JsonObject> {
  const fetchImpl = opts?.fetch || fetch;
  const url = new URL(path, origin(opts) + "/");
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  const res = await fetchImpl(url, { method: "GET", headers: headersFor(opts) });
  const body = await readJson(res);
  if (!res.ok) {
    throw new SipitenoError(`Sipiteno ${path} returned HTTP ${res.status}`, res.status, body);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new SipitenoError(`Sipiteno ${path} returned a non-object body`, res.status, body);
  }
  return body as JsonObject;
}

export async function preflight(url: string, opts?: PreflightOptions): Promise<JsonObject> {
  const preview = wantsPreview(opts);
  const path = preview ? "/api/x402/preflight-preview" : "/api/x402/preflight";
  return callEndpoint(
    path,
    { url, max_usd: opts?.maxUsd, method: opts?.method },
    preview ? { ...opts, apiKey: undefined } : opts,
  );
}

export async function sanctionsScreen(name: string, opts?: CheckOptions): Promise<JsonObject> {
  const preview = wantsPreview(opts);
  const path = preview ? "/api/x402/sanctions-screen-preview" : "/api/x402/sanctions-screen";
  return callEndpoint(path, { name, ...(opts?.params || {}) }, preview ? { ...opts, apiKey: undefined } : opts);
}

export async function euVatVerify(vat: string, opts?: CheckOptions): Promise<JsonObject> {
  const preview = wantsPreview(opts);
  const path = preview ? "/api/x402/vat-check-preview" : "/api/x402/vat-check";
  return callEndpoint(path, { vat, ...(opts?.params || {}) }, preview ? { ...opts, apiKey: undefined } : opts);
}

export async function ibanCheck(iban: string, opts?: CheckOptions): Promise<JsonObject> {
  const preview = wantsPreview(opts);
  const path = preview ? "/api/x402/iban-check-preview" : "/api/x402/iban-check";
  return callEndpoint(path, { iban, ...(opts?.params || {}) }, preview ? { ...opts, apiKey: undefined } : opts);
}

export async function vendorLegalAudit(domain: string, opts?: CheckOptions): Promise<JsonObject> {
  const preview = wantsPreview(opts);
  const path = preview ? "/api/x402/vendor-legal-audit-preview" : "/api/x402/vendor-legal-audit";
  return callEndpoint(path, { domain, ...(opts?.params || {}) }, preview ? { ...opts, apiKey: undefined } : opts);
}

export function verifyReceipt(receipt: Receipt, publicKeyJwk: PublicKeyJwk): boolean {
  if (!receipt || typeof receipt !== "object") return false;
  const sig = receipt.sig_b64;
  if (!sig || typeof sig !== "string") return false;
  if (!publicKeyJwk || publicKeyJwk.kty !== "OKP" || publicKeyJwk.crv !== "Ed25519" || !publicKeyJwk.x) {
    return false;
  }
  const unsigned: Record<string, unknown> = { ...receipt };
  delete unsigned.sig_b64;
  try {
    const key = createPublicKey({ key: publicKeyJwk, format: "jwk" });
    return verify(null, Buffer.from(canonicalJson(unsigned), "utf8"), key, Buffer.from(sig, "base64"));
  } catch {
    return false;
  }
}

export function summarizePreflight(body: JsonObject): {
  verdict: string;
  score: number;
  leaks: string[];
  pass: boolean;
} {
  const result = (body.result && typeof body.result === "object" ? body.result : body) as JsonObject;
  const verdict = String(result.verdict || body.decision || "unknown");
  const flags = result.flags ?? body.flags ?? [];
  const score = scoreFromVerdict(verdict, flags);
  return {
    verdict,
    score,
    leaks: topLeaks(flags),
    pass: verdict === "allow" || verdict === "pass",
  };
}

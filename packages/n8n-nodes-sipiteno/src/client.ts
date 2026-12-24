export const DEFAULT_BASE_URL = "https://sipiteno.com";

export type Operation =
  | "preflight"
  | "sanctionsScreen"
  | "euVatVerify"
  | "ibanCheck"
  | "vendorLegalAudit";

const ROUTES: Record<Operation, { paid: string; preview: string; param: string }> = {
  preflight: { paid: "/api/x402/preflight", preview: "/api/x402/preflight-preview", param: "url" },
  sanctionsScreen: { paid: "/api/x402/sanctions-screen", preview: "/api/x402/sanctions-screen-preview", param: "name" },
  euVatVerify: { paid: "/api/x402/vat-check", preview: "/api/x402/vat-check-preview", param: "vat" },
  ibanCheck: { paid: "/api/x402/iban-check", preview: "/api/x402/iban-check-preview", param: "iban" },
  vendorLegalAudit: { paid: "/api/x402/vendor-legal-audit", preview: "/api/x402/vendor-legal-audit-preview", param: "domain" },
};

export type CallOptions = {
  operation: Operation;
  value: string;
  extra?: Record<string, string | undefined>;
  preview?: boolean;
  apiKey?: string;
  referrer?: string;
  baseUrl?: string;
  fetch?: typeof fetch;
};

export function routeFor(operation: Operation, preview: boolean): { path: string; param: string } {
  const route = ROUTES[operation];
  return { path: preview ? route.preview : route.paid, param: route.param };
}

export function decisionFrom(body: Record<string, unknown>): string {
  const result = body.result && typeof body.result === "object" ? (body.result as Record<string, unknown>) : body;
  const raw = result.verdict ?? result.decision ?? body.decision ?? result.valid ?? body.valid;
  if (raw === true) return "pass";
  if (raw === false) return "fail";
  return String(raw ?? "unknown");
}

export function cleanItem(body: Record<string, unknown>): Record<string, unknown> {
  const result = body.result !== undefined ? body.result : body;
  return {
    decision: decisionFrom(body),
    result,
    _receipt: body._receipt ?? null,
  };
}

export async function callSipiteno(opts: CallOptions): Promise<Record<string, unknown>> {
  const preview = opts.preview !== false && !opts.apiKey ? true : Boolean(opts.preview);
  const { path, param } = routeFor(opts.operation, preview);
  const base = String(opts.baseUrl || DEFAULT_BASE_URL).replace(/\/$/, "");
  const url = new URL(path, base + "/");
  url.searchParams.set(param, opts.value);
  for (const [key, value] of Object.entries(opts.extra || {})) {
    if (value) url.searchParams.set(key, value);
  }
  const headers: Record<string, string> = { Accept: "application/json" };
  if (!preview && opts.apiKey) {
    headers.Authorization = `Bearer ${opts.apiKey}`;
    headers["X-API-Key"] = opts.apiKey;
  }
  if (opts.referrer) {
    headers["X-Sipi-Referral"] = opts.referrer;
    headers["X-Referrer"] = opts.referrer;
  }
  const fetchImpl = opts.fetch || fetch;
  const res = await fetchImpl(url, { method: "GET", headers });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { error: "invalid_json", raw: text.slice(0, 200) };
  }
  if (!res.ok) {
    const err = new Error(`Sipiteno ${path} returned HTTP ${res.status}`) as Error & { status?: number; body?: unknown };
    err.status = res.status;
    err.body = body;
    throw err;
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error(`Sipiteno ${path} returned a non-object body`);
  }
  return cleanItem(body as Record<string, unknown>);
}

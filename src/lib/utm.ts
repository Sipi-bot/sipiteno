const STORAGE_KEY = "sipiteno_utm";
export const UTM_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
] as const;

export type UtmFields = Partial<Record<(typeof UTM_KEYS)[number], string>>;

function readStored(): UtmFields {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const out: UtmFields = {};
    for (const key of UTM_KEYS) {
      const value = parsed[key];
      if (typeof value === "string" && value.trim()) out[key] = value.trim().slice(0, 200);
    }
    return out;
  } catch {
    return {};
  }
}

/** Capture utm_* from the current URL into sessionStorage (first-touch in this tab). */
export function captureUtmsFromUrl(): UtmFields {
  if (typeof window === "undefined") return {};
  const params = new URLSearchParams(window.location.search);
  const incoming: UtmFields = {};
  for (const key of UTM_KEYS) {
    const value = params.get(key);
    if (value && value.trim()) incoming[key] = value.trim().slice(0, 200);
  }
  const stored = readStored();
  // Keep first-touch UTMs; fill only missing keys from a later URL.
  const merged: UtmFields = { ...incoming, ...stored };
  if (Object.keys(incoming).length) {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    } catch {
      /* ignore quota / private mode */
    }
  }
  return Object.keys(merged).length ? merged : stored;
}

export function getUtms(): UtmFields {
  return captureUtmsFromUrl();
}

export function stripeCheckoutUrl(base: string, content?: string): string {
  const utms = getUtms();
  const url = new URL(base);
  for (const key of UTM_KEYS) {
    const value = utms[key];
    if (value && !url.searchParams.has(key)) url.searchParams.set(key, value);
  }
  if (content && !url.searchParams.has("utm_content")) {
    url.searchParams.set("utm_content", content);
  }
  return url.toString();
}

export const STRIPE_RESEARCH_LIST_LINK =
  "https://buy.stripe.com/28EfZggVt04U7kq3jG0x21e";
export const STRIPE_RESEARCH_LIST_WEEKLY_LINK =
  "https://buy.stripe.com/6oU8wObB9aJydIO07u0x21f";

// Monday Dial Sheet (Maryan t2711u, 29 Nov 2026): $97 one-time, $297/month.
export const STRIPE_DIAL_SHEET_LINK =
  "https://buy.stripe.com/cNidR820z6ti7kq9I40x21j";
export const STRIPE_DIAL_SHEET_WEEKLY_LINK =
  "https://buy.stripe.com/00w9AS6gP2d248e2fC0x21k";

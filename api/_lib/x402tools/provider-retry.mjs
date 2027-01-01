// Bounded retries for fixed-host providers. The whole tool run shares one deadline.
export const PROVIDER_TOTAL_MS = 12000;
const blocked = new Set(["host_not_allowed", "blocked_private_address", "blocked_url_host", "blocked_url_scheme", "invalid_url", "too_many_redirects"]);

export function retryAfterMs(headers, fallbackMs, now = Date.now()) {
  const value = headers && typeof headers.get === "function" ? headers.get("retry-after") : null;
  if (value == null || String(value).trim() === "") return fallbackMs;
  const s = String(value).trim();
  if (/^\d+(\.\d+)?$/.test(s)) return Math.ceil(Number(s) * 1000);
  const date = Date.parse(s);
  if (Number.isFinite(date)) return Math.max(0, date - now);
  return fallbackMs;
}

export function bounded(promise, ms, onTimeout) {
  return new Promise((resolve, reject) => {
    const err = () => { const e = new Error("upstream_timeout"); e.name = "TimeoutError"; return e; };
    if (ms <= 0) { reject(err()); return; }
    const timer = setTimeout(() => { try { onTimeout?.(); } catch {} reject(err()); }, ms);
    Promise.resolve(promise).then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}

export function providerReader(doFetch, { totalMs = PROVIDER_TOTAL_MS, fallbackMs = 400 } = {}) {
  const deadline = Date.now() + totalMs;
  return async (url, headers = {}) => {
    let last = { ok: false, kind: "unreachable" };
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      const ms = Math.min(5000, remaining);
      const ctl = new AbortController();
      let delay = fallbackMs;
      try {
        const out = await bounded((async () => {
          const init = { signal: ctl.signal };
          if (Object.keys(headers).length) init.headers = headers;
          const res = await doFetch(url, init);
          if (res.ok) return { ok: true, data: await res.json() };
          try { res.body?.cancel()?.catch?.(() => {}); } catch {}
          return { ok: false, kind: "http", status: res.status, retryable: res.status === 429 || res.status >= 500, retryAfter: retryAfterMs(res.headers, fallbackMs) };
        })(), ms, () => ctl.abort());
        if (out.ok) return out;
        last = out;
        if (!out.retryable) return last;
        delay = out.retryAfter;
      } catch (e) {
        const code = String((e && (e.code || e.message)) || "");
        last = { ok: false, kind: "unreachable" };
        if (blocked.has(code)) return last;
      }
      if (attempt === 1) break;
      // Never retry sooner than the provider asked. If the wait leaves no time
      // for another request, fail closed now instead.
      if (Date.now() + delay >= deadline) break;
      await new Promise((r) => setTimeout(r, delay));
    }
    return last;
  };
}

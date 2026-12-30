// Privacy-safe request logging for /api/x402/* routes.
const MARKER = /^pbb_[A-Za-z0-9_]{1,80}$/;
const MISSING = Symbol("missing");

function header(headers, name) {
  if (!headers) return MISSING;
  if (typeof Headers !== "undefined" && headers instanceof Headers) {
    return headers.has(name) ? headers.get(name) : MISSING;
  }
  if (Object.prototype.hasOwnProperty.call(headers, name) && headers[name] !== undefined) return headers[name];
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === name && headers[key] !== undefined) return headers[key];
  }
  return MISSING;
}

function requestPath(req) {
  let path = "";
  if (typeof req.url === "string") {
    path = req.url.split(/[?#]/, 1)[0];
    if (/^https?:\/\//i.test(path)) path = new URL(req.url).pathname;
  }
  const query = req.query;
  const tool = query && typeof query.tool === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(query.tool) ? query.tool.toLowerCase() : null;
  if ((!path || path === "/api/x402/[tool]" || path.toLowerCase() === "/api/x402/%5btool%5d") && tool) {
    return "/api/x402/" + tool;
  }
  if (path === "/api/x402/list402/status/[id]" || path.toLowerCase() === "/api/x402/list402/status/%5bid%5d") {
    return query && typeof query.id === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(query.id)
      ? "/api/x402/list402/status/" + query.id
      : "/api/x402/list402/status/[id]";
  }
  return path || null;
}

function capture(req) {
  const h = req?.headers;
  const ref = header(h, "x-paidbybots-ref");
  const pbb_ref = ref === MISSING ? null : (typeof ref === "string" && MARKER.test(ref) ? ref : "invalid");
  const auth = header(h, "authorization");
  const authValues = Array.isArray(auth) ? auth : [auth];
  const payment =
    ["x-payment", "payment-signature", "x-payment-response"].some((name) => header(h, name) !== MISSING) ||
    authValues.some((v) => typeof v === "string" && v.slice(0, 8).toLowerCase() === "payment ");
  const id = header(h, "x-vercel-id");
  return {
    method: typeof req?.method === "string" ? req.method : null,
    path: req ? requestPath(req) : null,
    pbb_ref,
    payment,
    vercel_id: typeof id === "string" ? id : null,
  };
}

function emit(data, status) {
  console.log("[x402-req] " + JSON.stringify({
    timestamp: new Date().toISOString(),
    method: data.method,
    path: data.path,
    status,
    pbb_ref: data.pbb_ref,
    payment: data.payment,
    vercel_id: data.vercel_id,
  }));
}

export function logX402Request(req, status) {
  try { emit(capture(req), status); } catch {}
}

export function withX402RequestLog(handler) {
  return async function loggedX402Handler(req, res, ...rest) {
    let data = null;
    let observed;
    let threw = false;
    let result;
    const patches = [];
    try {
      data = capture(req);
    } catch {}
    try {
      if (res) {
        for (const name of ["status", "writeHead"]) {
          try {
            const original = res[name];
            if (typeof original !== "function") continue;
            const descriptor = Object.getOwnPropertyDescriptor(res, name);
            const wrapped = function (...args) {
              try {
                if (typeof args[0] === "number") observed = args[0];
              } catch {}
              return original.apply(this, args);
            };
            res[name] = wrapped;
            patches.push({ name, wrapped, descriptor });
          } catch {}
        }
      }
    } catch {}

    try {
      result = await handler.apply(this, [req, res, ...rest]);
      return result;
    } catch (error) {
      threw = true;
      throw error;
    } finally {
      try {
        let status = observed;
        if (status === undefined && result && typeof result.status === "number") status = result.status;
        if (status === undefined && res) {
          if (typeof res.statusCode === "number") status = res.statusCode;
          else if (typeof res.code === "number" && res.code) status = res.code;
        }
        if (threw && !res?.headersSent) status = 500;
        if (!data) data = capture(req);
        emit(data, typeof status === "number" ? status : 200);
      } catch {}
      for (const { name, wrapped, descriptor } of patches) {
        try {
          if (res[name] === wrapped) {
            if (descriptor) Object.defineProperty(res, name, descriptor);
            else delete res[name];
          }
        } catch {}
      }
    }
  };
}

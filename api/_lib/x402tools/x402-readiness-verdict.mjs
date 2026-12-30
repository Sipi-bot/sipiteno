// x402-readiness-verdict: Lighthouse-style audit for x402 seller endpoints.
// Input: ?url=<absolute https URL of a seller endpoint>. The auditor does a bare
// GET on the url and scores the x402 wall it finds there, criterion by criterion,
// ONLY against the response that was actually fetched: 402 on bare GET, x402 v2,
// sane amount, 0x payTo, exactly one WWW-Authenticate method=tempo challenge,
// valid JSON challenge shape, and preview discipline (-preview urls must answer
// 200 charged:false would_charge:true). Anything that cannot be fetched is
// reported as verdict "unverifiable" with low confidence - never guessed.
// Positioning: a launch-readiness audit for sellers who just put a paid endpoint
// up and get zero agent traffic because the wall is broken or undiscoverable.
// Free preview at /api/x402/x402-readiness-verdict-preview.
import { assertPublicHttpUrl } from "../ssrf-guard.mjs";

const UA = "SipitenoReadinessVerdict/1.0 (+https://sipiteno.com)";
const FETCH_TIMEOUT = 5000;
const MAX_BYTES = 400000;
const MAX_HOPS = 4;
// Sane micro-USDC band for a per-call x402 price (Maryan spec, 20 Dec 2026; floor widened 1000 micro-USDC by Maryan 22 Dec 2026 - sub-cent walls pass, market 71.5% charges <= $0.01).
const MIN_AMOUNT_ATOMIC = 1000;
const MAX_AMOUNT_ATOMIC = 1000000;
const PAYTO_RE = /^0x[0-9a-fA-F]{40}$/;
const MAX_PAYMENT_REQUIRED_CHARS = 65536;

function isPreviewUrl(u) {
  return /-preview\/?(\?|$|#)/.test(String(u || ""));
}

// Fetch the url bare (no payment header) with the SSRF guard applied to every
// redirect hop. Never throws; failures come back as a reason on the record.
export async function fetchWall(rawUrl, fetchImpl) {
  const f = fetchImpl || fetch;
  const rec = {
    url: String(rawUrl).slice(0, 500),
    reachable: false,
    status: null,
    final_url: null,
    content_type: null,
    bytes: 0,
    www_authenticate_count: 0,
    www_authenticate: null,
    body_text: "",
    body_json: null,
    reason: null,
  };
  try {
    let current = await assertPublicHttpUrl(rawUrl);
    let r;
    for (let hop = 0; ; hop++) {
      r = await f(current, {
        headers: { "User-Agent": UA, Accept: "application/json,*/*;q=0.5" },
        signal: AbortSignal.timeout(FETCH_TIMEOUT),
        redirect: "manual",
      });
      if (r.status >= 300 && r.status < 400 && r.headers.get("location") && hop < MAX_HOPS) {
        try { await r.body?.cancel(); } catch {}
        current = await assertPublicHttpUrl(new URL(r.headers.get("location"), current).toString());
        continue;
      }
      break;
    }
    rec.status = r.status;
    rec.reachable = true;
    rec.final_url = String(current).slice(0, 500);
    rec.content_type = (r.headers.get("content-type") || "").split(";")[0] || null;
    // undici combines repeated headers with ", "; challenge blobs never contain
    // ", Payment " (same split heuristic as api/_lib/x402-tempo.mjs B2(a)).
    const wa = r.headers.get("www-authenticate");
    if (wa) {
      rec.www_authenticate = wa.slice(0, 400);
      rec.www_authenticate_count = String(wa).split(/,\s*Payment\s+/).length;
    }
    // Browser-agent readiness (upgrade, 22 Dec 2026): the 21 Dec 2026 public
    // sweep of 260 live endpoints (dev.to/younanix) found the biggest readiness
    // leak is browser agents not being able to read the challenge: 118/260
    // missing Access-Control-Allow-Origin, 136 not exposing a PAYMENT-REQUIRED
    // header. Capture both so the verdict can score them.
    const pr = r.headers.get("payment-required") || r.headers.get("x-payment-required");
    // Keep the whole header (bounded): x402 v2 carries the base64 JSON payment
    // requirements here, and Agorean-style walls put them ONLY here (30 Dec 2026).
    // A 200-char slice cut the base64 mid-way and made it undecodable.
    if (pr) rec.payment_required = pr.slice(0, MAX_PAYMENT_REQUIRED_CHARS);
    const acao = r.headers.get("access-control-allow-origin");
    if (acao) rec.access_control_allow_origin = acao.slice(0, 100);
    const buf = await r.arrayBuffer();
    rec.bytes = buf.byteLength;
    const text = new TextDecoder("utf-8", { fatal: false }).decode(buf.slice(0, MAX_BYTES));
    rec.body_text = text.slice(0, 20000);
    try { rec.body_json = JSON.parse(text); } catch { rec.body_json = null; }
  } catch (e) {
    const msg = String((e && e.message) || e);
    rec.reason = msg.includes("timeout") || msg.includes("abort") ? "timeout"
      : msg.includes("dns") ? "dns_failed"
      : /private|blocked/i.test(msg) ? "url_blocked_by_ssrf_guard"
      : msg.includes("invalid_url") ? "invalid_url"
      : "fetch_failed";
    rec.reason = rec.reason.slice(0, 60);
  }
  return rec;
}

function crit(id, ok, evidence, note) {
  return note === undefined ? { id, ok, evidence } : { id, ok, evidence, note };
}

// Decode an x402 v2 PAYMENT-REQUIRED header value: base64 (or base64url) JSON.
// Tolerant of surrounding whitespace, missing padding and the base64url alphabet.
// Never throws: junk comes back as { ok: false, error }.
export function decodePaymentRequiredHeader(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === "") return { present: false, ok: false, value: null, error: null };
  let s = String(raw).trim().replace(/\s+/g, "");
  // Some servers may send the JSON itself rather than base64.
  if (s.startsWith("{")) {
    try {
      const v = JSON.parse(s);
      return v && typeof v === "object" && !Array.isArray(v) ? { present: true, ok: true, value: v, error: null } : { present: true, ok: false, value: null, error: "header JSON is not an object" };
    } catch { return { present: true, ok: false, value: null, error: "header JSON does not parse" }; }
  }
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(s)) return { present: true, ok: false, value: null, error: "not base64" };
  s = s.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  if (s.length % 4 === 1) return { present: true, ok: false, value: null, error: "invalid base64 length" };
  try {
    const text = Buffer.from(s, "base64").toString("utf8");
    const v = JSON.parse(text);
    if (!v || typeof v !== "object" || Array.isArray(v)) return { present: true, ok: false, value: null, error: "decoded JSON is not an object" };
    return { present: true, ok: true, value: v, error: null };
  } catch {
    return { present: true, ok: false, value: null, error: "decoded value is not JSON" };
  }
}

function stableStringify(v) {
  if (Array.isArray(v)) return "[" + v.map(stableStringify).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + stableStringify(v[k])).join(",") + "}";
  return JSON.stringify(v);
}

// Payment terms compared when both the header and the body carry a challenge.
function termsOf(ch) {
  const list = Array.isArray(ch.accepts) ? ch.accepts : [];
  return {
    x402Version: ch.x402Version ?? null,
    accepts: list.map((a) => (a && typeof a === "object" ? {
      scheme: a.scheme ?? null,
      network: a.network ?? null,
      amount: a.amount ?? a.maxAmountRequired ?? null,
      asset: typeof a.asset === "string" ? a.asset.toLowerCase() : a.asset ?? null,
      payTo: typeof a.payTo === "string" && a.payTo.startsWith("0x") ? a.payTo.toLowerCase() : a.payTo ?? null,
    } : a)),
  };
}

// Merge the two x402 challenge channels of one 402 response:
//   - PAYMENT-REQUIRED header (x402 v2, base64 JSON)
//   - JSON body (x402 v1 style, and v2 servers that mirror the challenge)
// A channel counts as a challenge only when it has a non-empty accepts array.
// When both carry a challenge and their payment terms differ, conflict is set
// and neither is silently preferred for the fields that differ.
export function resolveChallenge(wall) {
  const hdr = decodePaymentRequiredHeader(wall.payment_required);
  const headerChallenge = hdr.ok && challengeShapeOk(hdr.value) ? hdr.value : null;
  const body = wall.body_json;
  const bodyChallenge = challengeShapeOk(body) ? body : null;
  let conflict = null;
  if (headerChallenge && bodyChallenge) {
    const h = termsOf(headerChallenge);
    const b = termsOf(bodyChallenge);
    if (stableStringify(h) !== stableStringify(b)) conflict = { header: h, body: b };
  }
  const challenge = headerChallenge || bodyChallenge;
  const source = headerChallenge && bodyChallenge ? "header+body" : headerChallenge ? "header" : bodyChallenge ? "body" : null;
  return { challenge, source, header: hdr, headerChallenge, bodyChallenge, conflict };
}

function challengeShapeOk(body) {
  return Boolean(
    body && typeof body === "object" && !Array.isArray(body) &&
    body.accepts && Array.isArray(body.accepts) && body.accepts.length > 0
  );
}

// Pure verdict composition - unit-tested offline. wall is a fetchWall record.
export function readinessVerdict({ url }, wall, now = Date.now()) {
  const preview = isPreviewUrl(url) || isPreviewUrl(wall.final_url || "");
  const criteria = [];
  const notes = [];
  let flavor = null;

  if (!wall.reachable || wall.status === null) {
    return {
      verdict: "unverifiable",
      score: 0,
      criteria: [crit("http_fetch", null, wall.reason ? `fetch failed: ${wall.reason}` : "no response", "nothing was fetched, so no criterion could be checked")],
      confidence: "low",
      url: wall.url,
      final_url: wall.final_url,
      notes: `The endpoint could not be fetched (${wall.reason || "no response"}): no criterion was checked and nothing is claimed. Fix reachability (DNS, TLS, firewall) and re-run. This is an independent wall audit, not formal verification.`,
      positioning_note: "independent x402 wall audit from one bare GET - not formal verification, not a security audit of the seller's business",
      checked_at: new Date(now).toISOString(),
    };
  }

  if (preview) {
    // Preview discipline (spec criterion 7): 200 + charged:false + would_charge:true.
    const body = wall.body_json;
    const chargedOk = Boolean(body && typeof body === "object" && body.charged === false);
    const wouldOk = Boolean(body && typeof body === "object" && body.would_charge === true);
    const ev = `HTTP ${wall.status}; body charged=${body && typeof body === "object" && "charged" in body ? JSON.stringify(body.charged) : "absent"}, would_charge=${body && typeof body === "object" && "would_charge" in body ? JSON.stringify(body.would_charge) : "absent"}`;
    criteria.push(crit("preview_discipline", wall.status === 200 && chargedOk && wouldOk, ev,
      wall.status === 200 && chargedOk && wouldOk
        ? "preview answered 200 with charged:false and would_charge:true as required"
        : "a -preview url must answer HTTP 200 with charged:false and would_charge:true so agents can taste the output for free"));
    notes.push("url is a preview endpoint: scored on preview discipline (200 + charged:false + would_charge:true), the 402-wall criteria do not apply to a preview.");
  } else {
    // 1. bare GET answers 402
    criteria.push(crit("http_status_402", wall.status === 402,
      `bare GET answered HTTP ${wall.status}`,
      wall.status === 402
        ? "the wall answers 402 on a bare GET as the x402 protocol requires"
        : `bare GET answered HTTP ${wall.status}, not 402 - agents see no payment challenge and the endpoint is not machine-payable`));

    const body = wall.body_json;
    const is402 = wall.status === 402;
    const resolved = is402 ? resolveChallenge(wall) : null;
    if (!is402) {
      notes.push(`response was HTTP ${wall.status}, not a 402 challenge: challenge-shape criteria (x402Version, amount, payTo, WWW-Authenticate, challenge body) were not checked - they are defined against a 402 response only.`);
    } else if (wall.body_json === null && !resolved.challenge) {
      for (const id of ["x402_version_2", "amount_sane", "pay_to_address", "challenge_body_json"]) {
        criteria.push(crit(id, null, `HTTP 402 but the body is not valid JSON (${wall.content_type || "unknown content-type"}; ${(wall.body_text || "").slice(0, 60) || "empty body"})`, "challenge-shape criteria could not be checked without a JSON body"));
      }
      notes.push("402 body is not valid JSON, so challenge-shape criteria are unverifiable - never guessed.");
    } else {
      // flavor detection: AWS fiat walls (aws:* networks, sentinel payTo, iso4217 assets, quote tokens) vs crypto walls
      // Challenge source: the JSON body when it carries accepts[], otherwise the
      // decoded PAYMENT-REQUIRED header (x402 v2 header-only walls).
      const ch = resolved.challenge || body;
      const src = resolved.source === "header" ? "PAYMENT-REQUIRED header" : "body";
      const acc0 = ch.accepts && ch.accepts[0] ? ch.accepts[0] : {};
      const netStr = typeof acc0.network === "string" ? acc0.network : "";
      const payToStr = typeof acc0.payTo === "string" ? acc0.payTo : "";
      const assetStr = typeof acc0.asset === "string" ? acc0.asset : "";
      const hasQuoteToken = Boolean(ch.extra && typeof ch.extra === "object" && typeof ch.extra.quoteToken === "string" && ch.extra.quoteToken.length > 0);
      const isAwsFiat = netStr.startsWith("aws:") || payToStr === "urn:x402:agentic-commerce:see-quote" || assetStr.startsWith("iso4217:") || hasQuoteToken;
      flavor = isAwsFiat ? "aws-fiat" : "crypto";
      if (isAwsFiat) notes.push("aws-fiat flavor detected (aws:* network, sentinel payTo, iso4217 asset or quote token): scored against the AWS Marketplace agentic-commerce wall shape (fiat amount, iso4217 asset, sentinel payTo, decodable quote token) instead of crypto micro-USDC criteria.");

      // 2. x402Version present and === 2
      const ver = ch.x402Version;
      criteria.push(crit("x402_version_2", ver === 2,
        `${src} x402Version=${JSON.stringify(ver)}`,
        ver === 2 ? "challenge declares x402 v2" : "x402Version must be present and equal to 2 for x402 v2 agents to recognise the wall"));

      if (isAwsFiat) {
        // 3-f. fiat amount: positive decimal + iso4217 currency asset (AWS agentic-commerce shape)
        const amtRaw = acc0.amount;
        const amtNum = amtRaw !== undefined && amtRaw !== null && amtRaw !== "" ? Number(amtRaw) : NaN;
        const amtOk = Number.isFinite(amtNum) && amtNum > 0;
        const curOk = /^iso4217:[A-Z]{3}$/.test(assetStr);
        criteria.push(crit("fiat_amount", amtOk && curOk,
          `accepts[0].amount=${JSON.stringify(amtRaw ?? null)}, accepts[0].asset=${JSON.stringify(assetStr)}`,
          amtOk && curOk
            ? `fiat price ${amtNum} ${assetStr.replace("iso4217:", "")} is well-formed for the AWS agentic-commerce scheme`
            : "an AWS fiat wall must carry a positive decimal amount and an iso4217:<CURRENCY> asset in accepts[0] - without them agents cannot price the call in dollars"));
        // 4-f. payTo sentinel (urn:x402:agentic-commerce:see-quote) or product reference - never a 0x address
        const sentinelOk = typeof payToStr === "string" && payToStr.length > 0 && !/^0x[0-9a-fA-F]{40}$/.test(payToStr);
        criteria.push(crit("fiat_pay_to", sentinelOk,
          `accepts[0].payTo=${payToStr ? JSON.stringify(payToStr.slice(0, 60)) : "absent"}`,
          sentinelOk
            ? `fiat walls route settlement through a sentinel/product reference (${payToStr === "urn:x402:agentic-commerce:see-quote" ? "the documented sentinel URN" : "product reference"}), not a wallet address`
            : "an AWS fiat wall needs a sentinel or product-reference payTo (urn:x402:agentic-commerce:see-quote); a 0x wallet address here means a crypto wall mislabelled as fiat"));
        // extra: seller-signed quote token decodable (JWT, price present) - signed trust, not verified here
        let qtPrice = null;
        let qtCur = null;
        let qtOk = false;
        if (hasQuoteToken) {
          const parts = ch.extra.quoteToken.split(".");
          if (parts.length === 3) {
            try {
              const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
              if (payload && payload.price && payload.price.amount !== undefined) { qtOk = true; qtPrice = payload.price.amount; qtCur = payload.price.currency; }
            } catch { qtOk = false; }
          }
        }
        criteria.push(crit("aws_quote_token", qtOk,
          hasQuoteToken ? `extra.quoteToken present, decodable JWT, signed price=${JSON.stringify(qtPrice)} ${qtCur || ""}` : "extra.quoteToken absent",
          qtOk
            ? "seller-signed quote token is present and decodes with a price - AWS buyers read the price from the quote, not from accepts[0]"
            : "no decodable quote token with a price in extra.quoteToken: AWS agentic buyers obtain the price from the seller-signed quote, so a missing or malformed quote breaks the fiat flow"));
      } else {
      // 3. amount present and sane integer in the 5k-1M micro-USDC band
      const amtRaw = ch.accepts && ch.accepts[0] ? ch.accepts[0].amount : undefined;
      const amt = Number(amtRaw);
      const amtPresent = amtRaw !== undefined && amtRaw !== null && amtRaw !== "";
      const amtInt = amtPresent && Number.isInteger(amt);
      const amtInBand = amtInt && amt >= MIN_AMOUNT_ATOMIC && amt <= MAX_AMOUNT_ATOMIC;
      criteria.push(crit("amount_sane", amtInBand,
        `accepts[0].amount=${JSON.stringify(amtRaw)} (${amtPresent && amtInt ? `${amt} micro-USDC = $${(amt / 1e6).toFixed(2)}` : "not an integer"})`,
        !amtPresent ? "no amount in accepts[0] - agents cannot price the call"
        : !amtInt ? "amount is not an integer in micro-USDC"
        : !amtInBand ? `amount ${amt} is outside the sane 5000-1000000 micro-USDC band ($0.005-$1.00) - flagged, reported anyway`
        : `amount ${amt} micro-USDC ($${(amt / 1e6).toFixed(2)}) is inside the sane band`));

      // 4. payTo present, 0x + 40 hex chars
      const payTo = ch.accepts && ch.accepts[0] ? ch.accepts[0].payTo : undefined;
      criteria.push(crit("pay_to_address", typeof payTo === "string" && PAYTO_RE.test(payTo),
        `accepts[0].payTo=${payTo === undefined ? "absent" : JSON.stringify(String(payTo).slice(0, 44))}`,
        typeof payTo === "string" && PAYTO_RE.test(payTo)
          ? "payTo is a well-formed 0x address (40 hex chars)"
          : "payTo must be present and a 0x address with exactly 40 hex chars - without it the payment has nowhere to settle"));
      }

      // 6. a valid JSON challenge shape, in the body or in the PAYMENT-REQUIRED header
      if (resolved.source === "header") {
        criteria.push(crit("challenge_body_json", true,
          `content-type=${wall.content_type || "unknown"}; body carries no accepts array; PAYMENT-REQUIRED header decodes to JSON with x402Version=${JSON.stringify(ch.x402Version ?? null)} and accepts array length=${ch.accepts.length}`,
          "the x402 v2 challenge (x402Version + non-empty accepts array) is carried in the PAYMENT-REQUIRED header"));
      } else {
        criteria.push(crit("challenge_body_json", challengeShapeOk(body),
          `content-type=${wall.content_type || "unknown"}; body parses as JSON with x402Version=${JSON.stringify(body.x402Version ?? null)} and accepts array length=${Array.isArray(body.accepts) ? body.accepts.length : "none"}`,
          challengeShapeOk(body) ? "402 body is valid JSON with an accepts array - a standard x402 v2 challenge" : "402 body must be valid JSON challenge shape (x402Version + non-empty accepts array), or the PAYMENT-REQUIRED header must carry it"));
      }

      // 6b. header vs body consistency - only when BOTH channels carry a challenge.
      if (resolved.headerChallenge && resolved.bodyChallenge) {
        const cf = resolved.conflict;
        criteria.push(crit("challenge_header_body_consistent", !cf,
          cf
            ? `PAYMENT-REQUIRED header and JSON body disagree: header=${JSON.stringify(cf.header).slice(0, 300)} body=${JSON.stringify(cf.body).slice(0, 300)}`
            : "PAYMENT-REQUIRED header and JSON body carry the same x402Version and accepts terms",
          cf
            ? "the PAYMENT-REQUIRED header and the JSON body advertise different payment terms - agents reading different channels would pay different amounts or payees; make them identical"
            : "header and body challenges agree"));
      }
    }

    // 5. exactly one WWW-Authenticate header, method=tempo (decidable on any response)
    const cnt = wall.www_authenticate_count;
    const wa = wall.www_authenticate || "";
    const tempo = wa.includes('method="tempo"') || /method=tempo/i.test(wa);
    criteria.push(crit("www_authenticate_single_tempo", cnt === 1 && tempo,
      `WWW-Authenticate header count=${cnt}${cnt > 0 ? `, value starts "${wa.slice(0, 80)}"` : ""}`,
      cnt === 0 ? "no WWW-Authenticate header" + (is402 ? " on a 402 - MPP/tempo agents cannot discover the challenge" : "")
      : cnt > 1 ? `${cnt} WWW-Authenticate challenges found - exactly one is required; duplicates confuse agent payment logic` + (tempo ? "; method=tempo present" : "; method=\"tempo\" not found in the header")
      : tempo ? "exactly one WWW-Authenticate header with method=\"tempo\""
          : "exactly one WWW-Authenticate header, but it does not declare method=\"tempo\""));

    if (is402) {
      // 7. price readable by ANY agent class: a PAYMENT-REQUIRED (or
      // X-PAYMENT-REQUIRED) response header, or the full challenge in the JSON
      // body. Server-side agents read the body; browser-hosted agents may only
      // see headers, and the 21 Dec 2026 sweep found 136/260 live endpoints do
      // not expose the header. ok only when at least one channel carries the
      // challenge.
      const prHdr = Boolean(wall.payment_required);
      const bodyChallenge = challengeShapeOk(body);
      criteria.push(crit("payment_price_readable", prHdr || bodyChallenge,
        `PAYMENT-REQUIRED header ${prHdr ? `present (${String(wall.payment_required).slice(0, 60)})` : "absent"}; body challenge ${bodyChallenge ? "readable JSON" : wall.body_json === null ? "not JSON" : "missing accepts array"}`,
        prHdr || bodyChallenge
          ? "the challenge price is readable through the PAYMENT-REQUIRED header or the JSON body"
          : "no PAYMENT-REQUIRED header and no readable JSON challenge: header-only agents (and many browser-hosted agents) cannot see the price at all"));

      // 8. CORS on the challenge: browser-hosted agent buyers (extensions,
      // copilots, in-page agents) cannot read a cross-origin 402 body without
      // Access-Control-Allow-Origin - the single biggest readiness leak in the
      // 21 Dec 2026 sweep (118/260 live endpoints missing it). Server-side
      // agents are unaffected, but browser buyers are a real segment.
      const acao = Boolean(wall.access_control_allow_origin);
      criteria.push(crit("cors_challenge_readable", acao,
        `Access-Control-Allow-Origin ${acao ? `present (${String(wall.access_control_allow_origin).slice(0, 40)})` : "absent"} on the challenge response`,
        acao
          ? "browser-hosted agents can read the cross-origin challenge"
          : "no Access-Control-Allow-Origin on the 402: browser-hosted agent buyers cannot read the challenge body - server-side agents still work, browser buyers bounce"));
    }
  }

  const decided = criteria.filter((c) => c.ok === true || c.ok === false);
  const passed = decided.filter((c) => c.ok === true).length;
  const failed = decided.length - passed;
  const undecided = criteria.filter((c) => c.ok === null).length;
  const score = decided.length ? Math.round((passed / decided.length) * 100) : 0;
  // Honest rule: a wall is only "pass" when every applicable criterion was decidable
  // and passed. Undecided criteria block a pass - readiness is never assumed.
  const verdict = decided.length === 0 ? "unverifiable" : failed === 0 && undecided === 0 ? "pass" : "fail";
  const confidence = verdict === "unverifiable" ? "low" : decided.length === criteria.length && decided.length >= 4 ? "high" : "medium";

  if (verdict === "pass") notes.push(`${passed}/${decided.length} decided criteria pass with score ${score}/100: the wall looks machine-payable to a standard x402 v2 agent.`);
  else if (verdict === "fail") notes.push(`${failed} of ${decided.length} decided criteria failed${undecided ? `, ${undecided} criterion(s) unverifiable - readiness is not confirmed` : ""} (score ${score}/100): fix the failed criteria below - broken walls are the main reason a paid endpoint gets zero agent traffic.`);
  else notes.push("no criterion could be decided from the fetched response.");

  return {
    verdict,
    score,
    flavor,
    criteria,
    confidence,
    url: wall.url,
    final_url: wall.final_url,
    http_status: wall.status,
    preview_checked: preview,
    headline: `${verdict} (${confidence} confidence, score ${score}/100): ${passed}/${decided.length} wall criteria passed on a bare GET${failed ? `, ${failed} failed` : ""}`,
    notes: notes.filter(Boolean).join(" "),
    positioning_note: "independent x402 wall audit from one bare GET of the url - not formal verification, not a security audit, and no claim beyond the fetched response",
    checked_at: new Date(now).toISOString(),
  };
}

export const readinessVerdictTool = {
  slug: "x402-readiness-verdict",
  path: "/api/x402/x402-readiness-verdict",
  priceAtomic: 100000,
  priceLabel: "0.10",
  serviceName: "Sipiteno x402 Readiness Verdict",
  tags: ["x402", "readiness", "launch", "audit", "402", "wall", "seller", "agents", "monetization", "verdict"],
  description:
    "Lighthouse-style audit of an x402 seller endpoint: a bare GET is scored against the wall - 402, x402Version 2, sane amount, 0x payTo, one WWW-Authenticate method=tempo, valid JSON shape, preview discipline, browser-agent readiness (PAYMENT-REQUIRED/body challenge, CORS). Flavor-aware: crypto walls score micro-USDC criteria; AWS Marketplace fiat walls (aws:*) score fiat criteria. Unfetchable = unverifiable, never guessed. $0.10 USDC on Base. Free preview: /api/x402/x402-readiness-verdict-preview.",
  params: {
    url: { type: "string", description: "Absolute https URL of the seller endpoint to audit, e.g. https://seller.com/api/x402/my-tool (append -preview to audit preview discipline instead)." },
  },
  required: ["url"],
  exampleQuery: { url: "https://sipiteno.com/api/x402/x402-gas-verdict" },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["pass", "fail", "unverifiable"] },
      score: { type: "integer" },
      flavor: { type: "string", enum: ["crypto", "aws-fiat", null], description: "crypto = standard x402 crypto wall; aws-fiat = AWS Marketplace agentic-commerce fiat wall (aws:* network, sentinel payTo, quote token)" },
      confidence: { type: "string", enum: ["high", "medium", "low"] },
      criteria: { type: "array", items: { type: "object" } },
      url: { type: "string" }, final_url: { type: "string" }, http_status: { type: ["integer", "null"] },
      preview_checked: { type: "boolean" },
      headline: { type: "string" }, notes: { type: "string" }, positioning_note: { type: "string" },
      method_note: { type: "string" },
      checked_at: { type: "string" },
    },
    required: ["verdict", "score", "confidence", "criteria", "headline", "notes", "checked_at"],
  },
  outputExample: {
    verdict: "pass", score: 100, confidence: "high",
    criteria: [
      { id: "http_status_402", ok: true, evidence: "bare GET answered HTTP 402" },
      { id: "x402_version_2", ok: true, evidence: "body x402Version=2" },
      { id: "amount_sane", ok: true, evidence: "accepts[0].amount=\"100000\" (100000 micro-USDC = $0.10)" },
      { id: "pay_to_address", ok: true, evidence: "accepts[0].payTo=\"0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85\"" },
      { id: "www_authenticate_single_tempo", ok: true, evidence: "WWW-Authenticate header count=1, method=\"tempo\"" },
      { id: "challenge_body_json", ok: true, evidence: "body parses as JSON with accepts array length=1" },
      { id: "payment_price_readable", ok: true, evidence: "PAYMENT-REQUIRED header absent; body challenge readable JSON" },
      { id: "cors_challenge_readable", ok: true, evidence: "Access-Control-Allow-Origin present (*)" },
    ],
    headline: "pass (high confidence, score 100/100): 8/8 wall criteria passed on a bare GET",
    notes: "8/8 decided criteria pass with score 100/100: the wall looks machine-payable to a standard x402 v2 agent.",
    checked_at: "2026-12-20T10:00:00.000Z",
  },
  validate(v) {
    const url = String(v.url || "").trim();
    if (!url) return { ok: false, error: "URL_REQUIRED (?url=https://seller.com/api/x402/your-tool)" };
    if (url.length > 500) return { ok: false, error: "URL_TOO_LONG (max 500 chars)" };
    if (!/^https:\/\//i.test(url)) return { ok: false, error: "URL_INVALID - must be an absolute https:// URL of the seller endpoint" };
    try { new URL(url); } catch { return { ok: false, error: "URL_INVALID - could not parse as an absolute URL" }; }
    return { ok: true, value: { url } };
  },
  async run(q, { fetch: fetchImpl } = {}) {
    const wall = await fetchWall(q.url, fetchImpl);
    const verdict = readinessVerdict(q, wall);
    return {
      ok: true,
      result: {
        ...verdict,
        method_note: "one bare GET (no payment header), SSRF-guarded through every redirect hop; criteria are scored only against that fetched response - a criterion with ok:null was not decidable and is never guessed",
      },
    };
  },
};

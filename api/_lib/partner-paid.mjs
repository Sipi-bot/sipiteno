// Partner-rail branch for servePaid. Runs before the card rail and the 402 flow.
// Returns a handled result or null to fall through. Never logs secrets.
import { resolvePartner, isPartnerComplianceSlug } from "./partner-auth.mjs";

function logPartner(partner, route) {
  try {
    console.log(JSON.stringify({ partner, route }));
  } catch { /* logging is best-effort */ }
}

export async function tryPartnerRail({ tool, req, res, env, deps, query, failClosed, runTool, record, emit }) {
  if (!isPartnerComplianceSlug(tool && tool.slug)) return null;
  const auth = await resolvePartner({ req, env, deps });
  if (auth.reject) {
    await record(401, { billed: "partner-denied", payer: "rapidapi" });
    return res.status(401).json({
      error: auth.error || "invalid_partner_auth",
      charged: false,
      note: "partner authentication failed",
    });
  }
  if (!auth.ok) return null;

  const valid = tool.validate(query);
  if (!valid.ok) return failClosed(valid);

  logPartner(auth.partner, tool.path);
  res.setHeader("X-Partner", auth.partner);

  let out;
  try {
    out = await runTool(valid.value);
  } catch (e) {
    await record(502, { billed: "partner-error", payer: auth.partner });
    return res.status(502).json({
      error: tool.slug + "_unavailable",
      charged: false,
      note: "no partner quota was used; please retry",
      details: String((e && e.message) || e).slice(0, 200),
    });
  }
  if (!out || !out.ok) {
    await emit({ mode: "paid", payer: auth.partner, verdict: out && out.body && out.body.verdict, settled: false, error: (out && out.error) || "error", rail: "partner" });
    await record((out && out.status) || 502, { billed: "partner-error", payer: auth.partner });
    return res.status((out && out.status) || 502).json({
      error: (out && out.error) || tool.slug + "_unavailable",
      charged: false,
      note: (out && out.note) || "no partner quota was used; please retry",
      ...(out && out.body ? out.body : {}),
      ...(out && out.details ? { details: out.details } : {}),
    });
  }

  if (auth.record && auth.store) {
    try {
      const dec = await auth.store.decrement(auth.record.key_hash);
      if (!dec) {
        return res.status(401).json({ error: "partner_key_exhausted", charged: false });
      }
    } catch {
      return res.status(503).json({ error: "partner_store_unavailable", charged: false });
    }
  }

  await emit({ mode: "paid", payer: auth.partner, verdict: out.result && out.result.verdict, settled: true, error: null, rail: "partner" });
  await record(200, { billed: "partner-paid", payer: auth.partner, amount: null, network: "partner" });
  return res.status(200).json({
    ...out.result,
    x402: {
      paid: true,
      rail: "partner",
      partner: auth.partner,
      service: "sipiteno " + tool.slug,
      feedback: "https://sipiteno.com/api/x402-feedback?tool=" + tool.slug,
    },
  });
}

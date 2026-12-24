import { Actor } from "apify";

const ROUTE = "vendor-legal-audit";
const METHOD = "GET";
const ENDPOINT = "https://sipiteno.com/api/x402/" + ROUTE;

function batchFrom(input) {
  if (Array.isArray(input.items) && input.items.length) return input.items;
  if (Array.isArray(input.batch) && input.batch.length) return input.batch;
  const single = { ...input };
  delete single.items;
  delete single.batch;
  return [single];
}

async function callOnce(payload, key) {
  const headers = {
    Accept: "application/json",
    Authorization: "Bearer " + key,
  };
  let url = ENDPOINT;
  const init = { method: METHOD, headers };
  if (METHOD === "POST") {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(payload);
  } else {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(payload || {})) {
      if (v === undefined || v === null || v === "") continue;
      q.set(k, String(v));
    }
    url += "?" + q.toString();
  }
  const res = await fetch(url, init);
  let body = null;
  try { body = await res.json(); } catch { body = { error: "invalid_json", status: res.status }; }
  return { status: res.status, body };
}

async function chargeResult() {
  if (typeof Actor.charge !== "function") return;
  try {
    await Actor.charge({ eventName: "result", count: 1 });
  } catch (e) {
    console.log("charge_skipped", String((e && e.message) || e).slice(0, 160));
  }
}

await Actor.init();
const input = (await Actor.getInput()) || {};
const key = String(process.env.SIPITENO_PARTNER_KEY || "").trim();
if (!key) {
  await Actor.pushData({
    ok: false,
    error: "missing_SIPITENO_PARTNER_KEY",
    note: "Set the Actor secret SIPITENO_PARTNER_KEY to a Sipiteno partner sipi_ key.",
  });
  await Actor.exit({ exitCode: 1 });
}

const items = batchFrom(input);
for (const item of items) {
  try {
    const { status, body } = await callOnce(item, key);
    if (status !== 200) {
      await Actor.pushData({
        ok: false,
        route: ROUTE,
        status,
        error: (body && (body.error || body.note)) || "request_failed",
        input: item,
        details: body,
      });
      continue;
    }
    await Actor.pushData({ ok: true, route: ROUTE, input: item, result: body });
    await chargeResult();
  } catch (e) {
    await Actor.pushData({
      ok: false,
      route: ROUTE,
      error: "actor_request_failed",
      input: item,
      details: String((e && e.message) || e).slice(0, 200),
    });
  }
}

await Actor.exit();

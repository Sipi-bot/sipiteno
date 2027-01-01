// Free, read-only agent friction checks for the free store checker.
import { runAgentFriction, agentFrictionRateLimit } from "./_lib/agent-friction.mjs";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    res.status(405).json({ error: "GET only" });
    return;
  }
  if (!agentFrictionRateLimit(req, res)) return;

  const u = new URL(req.url, "https://sipiteno.com");
  const domain = u.searchParams.get("domain") || "";
  const url = u.searchParams.get("url") || "";
  let result;
  try {
    result = await runAgentFriction({ domain, url });
  } catch {
    result = { error: "Could not run the check. Try again in a minute.", status: 502 };
  }
  res.status(result.error ? (result.status || 400) : 200).json(result);
}

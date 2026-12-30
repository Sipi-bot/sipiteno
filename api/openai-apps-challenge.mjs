// /.well-known/openai-apps-challenge: plain-text domain verification token for the
// OpenAI plugin directory submission. The token comes from the OPENAI_APPS_CHALLENGE
// environment variable. Until it is set, the route returns 404.
export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return res.status(405).send("Method not allowed");
  }
  const token = String(process.env.OPENAI_APPS_CHALLENGE || "").trim();
  if (!token) return res.status(404).send("Not found");
  if (req.method === "HEAD") return res.status(200).end();
  return res.status(200).send(token);
}

import { ResolveCustomerCommand, MarketplaceMeteringClient } from "@aws-sdk/client-marketplace-metering";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  if (req.method === "OPTIONS") return res.status(204).end();

  if (req.method === "GET") {
    return res.status(200).send(
      '<html><head><meta charset="utf-8"><title>Sipi x AWS Marketplace</title>' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<style>body{font-family:system-ui;max-width:640px;margin:60px auto;padding:0 20px;color:#111}' +
      'a{color:#0066cc}</style></head><body>' +
      '<h2>Sipi - AWS Marketplace</h2>' +
      '<p>This is the AWS Marketplace fulfillment endpoint for <b>Agent Prechecks by Sipi</b>.</p>' +
      '<p>After subscribing on AWS Marketplace you are redirected here automatically to activate your account.</p>' +
      '<p>Get your MCP connection details at <a href="https://sipi.bot">sipi.bot</a> - endpoint <code>https://sipi.bot/api/mcp</code>.</p>' +
      '<p>Questions: sales@sipiteno.com</p></body></html>'
    );
  }

  // POST from AWS Marketplace redirect: x-amzn-marketplace-token (form or JSON)
  let token = req.body && (req.body["x-amzn-marketplace-token"] || req.body.token);
  if (!token && typeof req.body === "string") {
    const m = req.body.match(/x-amzn-marketplace-token=([^&]+)/);
    if (m) token = decodeURIComponent(m[1].replace(/\+/g, " "));
  }

  const wantJson = /json=1|json=true/.test(req.url || "");

  if (!token) {
    if (wantJson) return res.status(400).json({ ok: false, error: "missing_token" });
    return res.status(400).send(
      '<html><head><meta charset="utf-8"><title>Sipi x AWS Marketplace</title></head>' +
      '<body style="font-family:system-ui;max-width:640px;margin:60px auto;padding:0 20px">' +
      "<h2>Missing subscription token</h2>" +
      '<p>This endpoint expects an AWS Marketplace redirect. Start from your AWS Marketplace subscription page.</p>' +
      '<p>Questions: sales@sipiteno.com</p></body></html>'
    );
  }

  try {
    const client = new MarketplaceMeteringClient({ region: process.env.AWS_REGION || "us-east-1" });
    const out = await client.send(new ResolveCustomerCommand({ RegistrationToken: token }));
    console.log("[aws-fulfillment] resolved", JSON.stringify({
      CustomerAWSAccountId: out.CustomerAWSAccountId,
      ProductCode: out.ProductCode,
      RecordIdentifier: out.RecordIdentifier,
    }));
    if (wantJson) {
      return res.status(200).json({
        ok: true,
        CustomerAWSAccountId: out.CustomerAWSAccountId,
        ProductCode: out.ProductCode,
        RecordIdentifier: out.RecordIdentifier,
      });
    }
    return res.status(200).send(
      '<html><head><meta charset="utf-8"><title>Subscription activated</title>' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<style>body{font-family:system-ui;max-width:640px;margin:60px auto;padding:0 20px;color:#111}' +
      '.ok{background:#e8f5e9;border-radius:8px;padding:16px 20px;margin:20px 0}' +
      'code{background:#f4f4f4;padding:2px 6px;border-radius:4px}a{color:#0066cc}</style></head><body>' +
      '<h2>Subscription activated</h2>' +
      '<div class="ok">Your AWS account <b>' + (out.CustomerAWSAccountId || "unknown") +
      '</b> is now registered for <b>Agent Prechecks by Sipi</b> (free tier).</div>' +
      '<h3>Next steps</h3><ol>' +
      '<li>Connect your MCP client to <code>https://sipi.bot/api/mcp</code></li>' +
      '<li>Run the precheck tools for domain identity, security headers, and agent readiness</li>' +
      '</ol><p>Docs: <a href="https://sipi.bot">sipi.bot</a> - Support: sales@sipiteno.com</p>' +
      "</body></html>"
    );
  } catch (err) {
    console.error("[aws-fulfillment] ResolveCustomer failed:", err.name, err.message);
    if (wantJson) {
      return res.status(400).json({ ok: false, error: err.name || "resolve_failed" });
    }
    const msg = err.name === "ExpiredTokenException"
      ? "Your subscription link expired. Please subscribe again on AWS Marketplace."
      : "We could not verify your subscription automatically. Contact sales@sipiteno.com and we will activate your account manually.";
    return res.status(400).send(
      '<html><head><meta charset="utf-8"><title>Verification issue</title></head>' +
      '<body style="font-family:system-ui;max-width:640px;margin:60px auto;padding:0 20px">' +
      "<h2>Verification issue</h2><p>" + msg + "</p></body></html>"
    );
  }
}

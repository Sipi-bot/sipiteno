// api/wba-directory.mjs - Web Bot Auth HTTP Message Signatures Directory.
// Serves the site's Ed25519 signing keys as a JWKS at
// /.well-known/http-message-signatures-directory with media type
// application/http-message-signatures-directory+json (per
// draft-meunier-webbotauth-httpsig-directory). When WBA_SIGNING_KEY
// (private Ed25519 JWK JSON) is present in the environment, the response is
// self-signed per section 5.2: covered components ("@authority";req
// "content-digest"), @signature-params with created/expires/keyid/tag.
import { createHash, createPrivateKey, sign as nodeSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const JWKS_PATH = path.join(__dirname, "..", "public/.well-known/http-message-signatures-directory.json");

function b64u(buf) {
  return Buffer.from(buf).toString("base64url");
}

function contentDigestHeader(body) {
  const digest = createHash("sha256").update(body).digest("base64");
  return `sha-256=:${digest}:`;
}

// RFC 9421 structured-fields string serialization of the signature base
function signatureBase({ authority, digest, params }) {
  return `\"@authority\": ${authority}\n\"content-digest\": ${digest}\n\"@signature-params\": ${params}`;
}

export default async function handler(req, res) {
  let jwks;
  try {
    jwks = JSON.parse(readFileSync(JWKS_PATH, "utf8"));
  } catch (e) {
    res.status(500).json({ error: "directory_unavailable" });
    return;
  }
  const body = JSON.stringify(jwks);
  res.setHeader("Content-Type", "application/http-message-signatures-directory+json");
  res.setHeader("Cache-Control", "public, max-age=86400");

  const privJson = process.env.WBA_SIGNING_KEY;
  if (privJson) {
    try {
      const privJwk = JSON.parse(privJson);
      const privKey = createPrivateKey({ key: privJwk, format: "jwk" });
      const created = Math.floor(Date.now() / 1000);
      const expires = created + 3600;
      const kid = jwks.keys[0].kid;
      const params =
        `created=${created};expires=${expires};keyid=\"${kid}\";tag=\"http-message-signatures-directory\"`;
      const digestHeader = contentDigestHeader(body);
      const base = signatureBase({
        authority: req.headers["x-forwarded-host"] || req.headers.host || "sipiteno.com",
        digest: digestHeader,
        params,
      });
      const sig = nodeSign(null, Buffer.from(base, "utf8"), privKey);
      res.setHeader("Signature-Input",
        `sig1=(\"@authority\";req \"content-digest\");${params}`);
      res.setHeader("Signature", `sig1=:${b64u(sig)}:`);
      res.setHeader("Content-Digest", digestHeader);
    } catch (e) {
      // fall through unsigned rather than failing discovery
      res.setHeader("X-WBA-Signing", "error");
    }
  }
  res.status(200).send(body);
}

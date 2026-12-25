import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import SEOHead from "@/components/SEOHead";
import { AgentNav, AgentFooter } from "@/components/AgentChrome";

type Claim = {
  ok?: boolean;
  shown?: boolean;
  api_key?: string;
  plan?: string;
  plan_type?: string;
  quota?: number;
  credits?: number;
  credits_remaining_millicents?: number;
  note?: string;
  error?: string;
};

function claimText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

const BillingSuccess = () => {
  const [params] = useSearchParams();
  const sessionId = params.get("session_id") || "";
  const [claim, setClaim] = useState<Claim | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!sessionId) {
      setError("Missing checkout session.");
      return;
    }
    let cancelled = false;
    fetch(`/api/billing/claim?session_id=${encodeURIComponent(sessionId)}`, { headers: { Accept: "application/json" } })
      .then(async (r) => {
        const parsed = await r.json().catch(() => ({} as Claim));
        const body = parsed && typeof parsed === "object" ? parsed : ({} as Claim);
        if (cancelled) return;
        const message = claimText(body.error) || claimText(body.note) || "Could not load the API key.";
        if (!r.ok) setError(message);
        else if (typeof body.shown !== "boolean") setError(message);
        else setClaim(body);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load the API key.");
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  return (
    <div className="min-h-screen bg-background">
      <SEOHead
        title="Card plan API key | Sipiteno"
        description="Your Sipiteno compliance API key is shown once after card checkout."
        url="https://sipiteno.com/billing/success"
        noindex
      />
      <AgentNav />
      <main id="main" className="container mx-auto px-6 pt-28 pb-20 max-w-2xl">
        <h1 className="text-3xl md:text-4xl font-bold mb-4">Your compliance API key</h1>
        {error && <p className="text-lg mb-4">{error}</p>}
        {!error && !claim && <p className="text-lg mb-4">Confirming payment and issuing your key…</p>}
        {claim && claim.shown && claimText(claim.api_key) && (
          <>
            <p className="text-lg mb-4">
              Copy this key now. It is shown once. Send it as <code>Authorization: Bearer sipi_…</code> on the
              compliance endpoints.
            </p>
            <pre className="bg-muted rounded-lg p-4 overflow-x-auto text-sm mb-4">{claimText(claim.api_key)}</pre>
            <p className="text-sm text-muted-foreground mb-6">
              {claim.plan_type === "prepaid"
                ? `Plan: ${claim.plan}. Prepaid balance: $${((claim.credits_remaining_millicents || 0) / 1000).toFixed(2)} (${claim.credits} credits at the pack's listed unit). Valid 12 months on every paid endpoint.`
                : `Plan: ${claim.plan}. Monthly quota: ${claim.quota} requests.`}
            </p>
          </>
        )}
        {claim && !claim.shown && (
          <p className="text-lg mb-4">{claimText(claim.note) || "This API key was already shown once. Use the key you saved."}</p>
        )}
        <p>
          <Link className="underline underline-offset-4" to="/pricing">
            Back to pricing
          </Link>
        </p>
      </main>
      <AgentFooter />
    </div>
  );
};

export default BillingSuccess;

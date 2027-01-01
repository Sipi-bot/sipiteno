import { FormEvent, useState } from "react";
import { getUtms } from "@/lib/utm";
import { capture } from "@/lib/posthog";

export default function ChecklistCapture() {
  const [email, setEmail] = useState("");
  const [siteUrl, setSiteUrl] = useState("");
  const [consent, setConsent] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [error, setError] = useState("");

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (honeypot.trim()) return;
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Enter a work email.");
      return;
    }
    setError("");
    setStatus("sending");
    const utm = getUtms();
    try {
      const resp = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "Checklist request",
          companyName: siteUrl.trim() || "(checklist)",
          email: email.trim(),
          service: "lead-magnet-checklist-12pt",
          message: "LEAD MAGNET: 12-point Agent-Ready checklist request. Automated nurture is off.",
          marketing_consent: consent,
          honeypot: honeypot,
          utm_source: utm.utm_source || "",
          utm_medium: utm.utm_medium || "",
          utm_campaign: utm.utm_campaign || "",
          utm_content: utm.utm_content || "",
          utm_term: utm.utm_term || "",
          landing_path: window.location.pathname,
        }),
      });
      if (!resp.ok) throw new Error(String(resp.status));
      capture("lead_magnet_checklist", { source: window.location.pathname });
      setStatus("done");
    } catch {
      setStatus("error");
      setError("Could not send. Email sales@sipiteno.com and we will send the checklist.");
    }
  };

  return (
    <section className="border rounded-lg p-6 bg-background" aria-labelledby="checklist-heading">
      <h2 id="checklist-heading" className="text-xl font-bold mb-2">
        Free 12-Point Agent-Ready Store and API Checklist (2027 Edition)
      </h2>
      <p className="text-sm text-muted-foreground mb-4">
        The 12 live checks we run on Shopify Plus stores and x402/MCP APIs, with copy-paste curl commands.
        After you submit, the checklist opens immediately. Automated follow-up email is off.
      </p>
      {status === "done" ? (
        <p>
          Checklist ready:{" "}
          <a className="text-primary underline underline-offset-4" href="/agent-ready-checklist">
            open the 12-point checklist
          </a>
          .
        </p>
      ) : (
        <form method="post" action="/api/contact" onSubmit={onSubmit} className="space-y-3">
          <input
            type="text"
            name="honeypot"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            className="hidden"
            aria-hidden="true"
          />
          <label className="block text-sm font-medium">
            Work email
            <input
              className="mt-1 w-full border rounded-md px-3 py-2 bg-background"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="block text-sm font-medium">
            Store or API URL (optional)
            <input
              className="mt-1 w-full border rounded-md px-3 py-2 bg-background"
              type="text"
              value={siteUrl}
              onChange={(e) => setSiteUrl(e.target.value)}
            />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-1"
            />
            <span>Optional: send me occasional notes. Not required to get the checklist.</span>
          </label>
          <p className="text-sm text-muted-foreground">See our <a className="underline" href="/privacy">privacy policy</a>.</p>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <button
            type="submit"
            disabled={status === "sending"}
            className="bg-primary text-primary-foreground px-4 py-2 rounded-md font-semibold disabled:opacity-60"
          >
            {status === "sending" ? "Sending..." : "Get the checklist"}
          </button>
        </form>
      )}
    </section>
  );
}

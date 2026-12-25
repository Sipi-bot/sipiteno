import { FormEvent, useState } from "react";
import { getUtms } from "@/lib/utm";
import { capture } from "@/lib/posthog";

type Props = {
  source: string;
  heading?: string;
  tone?: "default" | "hero";
};

export default function EmailCapture({
  source,
  heading = "Get a note when we publish the next agent-readiness check",
  tone = "default",
}: Props) {
  const [email, setEmail] = useState("");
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
    if (!consent) {
      setError("Please confirm you want occasional notes.");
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
          fullName: "Email capture",
          companyName: "(email capture)",
          email: email.trim(),
          service: "money-page-email",
          message: `EMAIL CAPTURE from ${source}. Consent: yes. Automated nurture is off.`,
          honeypot: "",
          utm_source: utm.utm_source || "",
          utm_medium: utm.utm_medium || "",
          utm_campaign: utm.utm_campaign || "",
          utm_content: utm.utm_content || "",
          utm_term: utm.utm_term || "",
          landing_path: window.location.pathname,
        }),
      });
      if (!resp.ok) throw new Error(String(resp.status));
      capture("money_page_email", { source });
      setStatus("done");
    } catch {
      setStatus("error");
      setError("Could not send. Email sales@sipiteno.com.");
    }
  };

  const hero = tone === "hero";
  const box = hero
    ? "mt-8 max-w-xl rounded-lg border border-white/30 bg-white/10 p-4"
    : "border rounded-lg p-6 bg-background";
  const muted = hero ? "text-sm opacity-90 mb-3" : "text-sm text-muted-foreground mb-4";
  const input = hero
    ? "mt-1 w-full border border-white/40 rounded-md px-3 py-2 bg-white text-foreground"
    : "mt-1 w-full border rounded-md px-3 py-2 bg-background";
  const button = hero
    ? "bg-white text-primary px-4 py-2 rounded-md font-semibold disabled:opacity-60"
    : "bg-primary text-primary-foreground px-4 py-2 rounded-md font-semibold disabled:opacity-60";

  return (
    <section className={box} aria-labelledby={`email-capture-${source}`}>
      <h2 id={`email-capture-${source}`} className={hero ? "text-lg font-semibold mb-2" : "text-xl font-bold mb-2"}>
        {heading}
      </h2>
      <p className={muted}>
        Work email only. We store the address with the UTM tags from this visit. Automated follow-up email is off.
      </p>
      {status === "done" ? (
        <p>Thanks. We received your email.</p>
      ) : (
        <form onSubmit={onSubmit} className="space-y-3">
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
              className={input}
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-1"
            />
            <span>Send me occasional notes about Sipiteno offers. Unsubscribe anytime.</span>
          </label>
          {error && <p className={hero ? "text-sm" : "text-sm text-destructive"}>{error}</p>}
          <button type="submit" disabled={status === "sending"} className={button}>
            {status === "sending" ? "Sending..." : "Send my email"}
          </button>
        </form>
      )}
    </section>
  );
}

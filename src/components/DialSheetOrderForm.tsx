import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Mail, CheckCircle2 } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import { getUtms, type UtmFields } from "@/lib/utm";

const SERVICE = "Monday Dial Sheet - 5 free rows";

type Props = {
  position: string;
};

const DialSheetOrderForm = ({ position }: Props) => {
  const { toast } = useToast();
  const formId = useId();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [agencyName, setAgencyName] = useState("");
  const [trade, setTrade] = useState("");
  const [metro, setMetro] = useState("");
  const [plan, setPlan] = useState("Just the 5 free rows for now");
  const [setters, setSetters] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [utms, setUtms] = useState<UtmFields>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const labelCls = "text-foreground";
  const hintCls = "text-muted-foreground";
  const errorBoxCls =
    "text-destructive text-sm text-center bg-destructive/10 border border-destructive/30 rounded-lg py-2 px-3";

  useEffect(() => {
    setUtms(getUtms());
  }, []);

  const validate = () => {
    if (honeypot.trim() !== "") return false;
    const next: Record<string, string> = {};
    if (!fullName.trim()) next.fullName = "Please enter your name.";
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      next.email = "Please enter a valid email.";
    }
    if (!trade.trim()) next.trade = "Please choose a trade.";
    if (!metro.trim()) next.metro = "Please enter a US metro, for example Houston, TX.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) {
      toast({
        title: "Please complete the required fields.",
        variant: "destructive",
      });
      return;
    }
    setIsSubmitting(true);
    setSubmitError(false);
    const currentUtms = getUtms();
    const message = `Request: Monday Dial Sheet. Trade: ${trade.trim()}. Metro: ${metro.trim()}. Plan: ${plan}. Setters: ${setters.trim() || "n/a"}.`;
    const payload = {
      fullName: fullName.trim(),
      email: email.trim(),
      companyName: agencyName.trim(),
      phone: "",
      country: "not_specified",
      service: SERVICE,
      trade: trade.trim(),
      metro: metro.trim(),
      plan,
      setters: setters.trim(),
      niche: trade.trim(),
      city: metro.trim(),
      message,
      honeypot,
      landing_path: typeof window !== "undefined" ? window.location.pathname : "",
      ...currentUtms,
    };
    try {
      const resp = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!resp.ok) throw new Error(`contact api ${resp.status}`);
      trackEvent("dial_sheet_requested", {
        position,
        trade: trade.trim(),
        metro: metro.trim(),
        plan,
        utm_source: currentUtms.utm_source || "none",
      });
      setSubmitted(true);
      toast({
        title: "Request received.",
        description: `I'll email 5 rows for ${trade.trim()} in ${metro.trim()} to ${email.trim()} within 24 hours.`,
      });
    } catch {
      trackEvent("dial_sheet_request_failed", { position });
      setSubmitError(true);
      toast({
        title: "Something went wrong.",
        description:
          "Email sales@sipiteno.com with your trade and metro and I'll take it from there.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="text-center p-2" role="status">
        <CheckCircle2 className="w-8 h-8 mx-auto mb-3 text-secondary" aria-hidden="true" />
        <p className="font-semibold text-lg mb-2">
          Thanks. I'll email 5 rows for {trade} in {metro} to {email} within 24 hours.
        </p>
        <p className={`text-sm ${hintCls}`}>
          Prefer to write?{" "}
          <a
            href="mailto:sales@sipiteno.com?subject=Dial%20Sheet"
            onClick={() => trackEvent("dial_sheet_request_click", { position, via: "mailto" })}
            className="underline underline-offset-4"
          >
            sales@sipiteno.com
          </a>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3 md:space-y-4">
      <div>
        <Label htmlFor={`${formId}-dial-name`} className={labelCls}>
          Name <span className="text-destructive" aria-hidden="true">*</span>
          <span className="sr-only"> required</span>
        </Label>
        <Input
          id={`${formId}-dial-name`}
          required
          aria-required="true"
          aria-invalid={!!errors.fullName}
          aria-describedby={errors.fullName ? `${formId}-dial-name-error` : undefined}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          className={errors.fullName ? "border-destructive" : ""}
          placeholder="Your name"
          autoComplete="name"
        />
        {errors.fullName && (
          <p id={`${formId}-dial-name-error`} className="text-destructive text-sm mt-1">
            {errors.fullName}
          </p>
        )}
      </div>
      <div>
        <Label htmlFor={`${formId}-dial-email`} className={labelCls}>
          Email <span className="text-destructive" aria-hidden="true">*</span>
          <span className="sr-only"> required</span>
        </Label>
        <Input
          id={`${formId}-dial-email`}
          type="email"
          required
          aria-required="true"
          aria-invalid={!!errors.email}
          aria-describedby={errors.email ? `${formId}-dial-email-error` : undefined}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={errors.email ? "border-destructive" : ""}
          placeholder="you@company.com"
          autoComplete="email"
        />
        {errors.email && (
          <p id={`${formId}-dial-email-error`} className="text-destructive text-sm mt-1">
            {errors.email}
          </p>
        )}
      </div>
      <div>
        <Label htmlFor={`${formId}-dial-agency`} className={labelCls}>
          Agency name <span className={`font-normal ${hintCls}`}>(optional)</span>
        </Label>
        <Input
          id={`${formId}-dial-agency`}
          value={agencyName}
          onChange={(e) => setAgencyName(e.target.value)}
          placeholder="Agency or call centre"
          autoComplete="organization"
        />
      </div>
      <div>
        <Label htmlFor={`${formId}-dial-trade`} className={labelCls}>
          Trade <span className="text-destructive" aria-hidden="true">*</span>
          <span className="sr-only"> required</span>
        </Label>
        <select
          id={`${formId}-dial-trade`}
          required
          aria-required="true"
          aria-invalid={!!errors.trade}
          aria-describedby={errors.trade ? `${formId}-dial-trade-error` : undefined}
          value={trade}
          onChange={(e) => setTrade(e.target.value)}
          className={`flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-base md:text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
            errors.trade ? "border-destructive" : ""
          }`}
        >
          <option value="" disabled>
            Select a trade
          </option>
          <option value="HVAC">HVAC</option>
          <option value="Plumbing">Plumbing</option>
          <option value="Roofing">Roofing</option>
          <option value="Electrical">Electrical</option>
          <option value="Other">Other</option>
        </select>
        {errors.trade && (
          <p id={`${formId}-dial-trade-error`} className="text-destructive text-sm mt-1">
            {errors.trade}
          </p>
        )}
      </div>
      <div>
        <Label htmlFor={`${formId}-dial-metro`} className={labelCls}>
          Metro <span className="text-destructive" aria-hidden="true">*</span>
          <span className="sr-only"> required</span>
        </Label>
        <Input
          id={`${formId}-dial-metro`}
          required
          aria-required="true"
          aria-invalid={!!errors.metro}
          aria-describedby={errors.metro ? `${formId}-dial-metro-error` : undefined}
          value={metro}
          onChange={(e) => setMetro(e.target.value)}
          className={errors.metro ? "border-destructive" : ""}
          placeholder="Houston, TX"
        />
        {errors.metro && (
          <p id={`${formId}-dial-metro-error`} className="text-destructive text-sm mt-1">
            {errors.metro}
          </p>
        )}
      </div>
      <div>
        <Label htmlFor={`${formId}-dial-plan`} className={labelCls}>
          Plan
        </Label>
        <select
          id={`${formId}-dial-plan`}
          value={plan}
          onChange={(e) => setPlan(e.target.value)}
          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-base md:text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <option value="Just the 5 free rows for now">Just the 5 free rows for now</option>
          <option value="One sheet - $97">One sheet - $97</option>
          <option value="Every Monday - $297/mo">Every Monday - $297/mo</option>
        </select>
      </div>
      <div>
        <Label htmlFor={`${formId}-dial-setters`} className={labelCls}>
          Setters on your team <span className={`font-normal ${hintCls}`}>(optional)</span>
        </Label>
        <Input
          id={`${formId}-dial-setters`}
          value={setters}
          onChange={(e) => setSetters(e.target.value)}
          placeholder="e.g. 4"
        />
      </div>
      <input
        type="text"
        name="honeypot"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
        style={{ display: "none" }}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
      />
      {UTM_HIDDEN(utms)}
      {submitError && (
        <p role="alert" className={errorBoxCls}>
          Something went wrong. Email{" "}
          <a
            href="mailto:sales@sipiteno.com?subject=Dial%20Sheet"
            onClick={() => trackEvent("dial_sheet_request_click", { position, via: "mailto" })}
            className="underline"
          >
            sales@sipiteno.com
          </a>{" "}
          with your trade and metro and I'll take it from there.
        </p>
      )}
      <Button
        type="submit"
        onClick={() => trackEvent("dial_sheet_request_click", { position, via: "form_submit" })}
        size="lg"
        className="w-full font-bold text-base md:text-lg h-12 md:h-14 shadow-lg hover:shadow-xl transition-all duration-300 hover:-translate-y-0.5 disabled:hover:translate-y-0 bg-secondary hover:bg-secondary/80 text-secondary-foreground"
        disabled={isSubmitting}
      >
        {isSubmitting ? (
          <>
            <Loader2 className="w-5 h-5 mr-2 animate-spin" />Sending…
          </>
        ) : (
          <>
            <Mail className="w-5 h-5 mr-2" aria-hidden="true" />
            Send me 5 free rows
          </>
        )}
      </Button>
      <p className={`text-center text-xs ${hintCls}`}>
        I'll email this address about this order only. I will not add you to a mailing list.
      </p>
    </form>
  );
};

function UTM_HIDDEN(utms: UtmFields) {
  return (
    <>
      {(["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const).map((key) => (
        <input key={key} type="hidden" name={key} value={utms[key] || ""} readOnly />
      ))}
    </>
  );
}

export default DialSheetOrderForm;

import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Mail, CheckCircle2 } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import { getUtms, type UtmFields } from "@/lib/utm";

const SERVICE = "Research list - 10-row sample";

type Props = {
  position: "hero" | "research_list";
  variant?: "on-dark" | "on-light";
};

const SampleRequestForm = ({ position, variant = "on-light" }: Props) => {
  const { toast } = useToast();
  const formId = useId();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [niche, setNiche] = useState("");
  const [city, setCity] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [utms, setUtms] = useState<UtmFields>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const onDark = variant === "on-dark";
  const labelCls = onDark ? "text-white" : "text-foreground";
  const hintCls = onDark ? "text-white/70" : "text-muted-foreground";
  const errorBoxCls = onDark
    ? "text-red-100 text-sm text-center bg-red-500/20 border border-red-400/40 rounded-lg py-2 px-3"
    : "text-destructive text-sm text-center bg-destructive/10 border border-destructive/30 rounded-lg py-2 px-3";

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
    if (!niche.trim()) next.niche = "Please enter a niche, for example HVAC or roofing.";
    if (!city.trim()) next.city = "Please enter a city, for example Columbus, OH.";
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
    const message = `Request: 10 free sample rows. Niche: ${niche.trim()}. City: ${city.trim()}.`;
    const payload = {
      fullName: fullName.trim(),
      email: email.trim(),
      companyName: companyName.trim(),
      phone: "",
      country: "not_specified",
      service: SERVICE,
      niche: niche.trim(),
      city: city.trim(),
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
      trackEvent("sample_requested", {
        position,
        niche: niche.trim(),
        city: city.trim(),
        utm_source: currentUtms.utm_source || "none",
      });
      setSubmitted(true);
      toast({
        title: "Request received.",
        description: `We'll email 10 sample rows for ${niche.trim()} in ${city.trim()} to ${email.trim()}.`,
      });
    } catch {
      trackEvent("sample_request_failed", { position });
      setSubmitError(true);
      toast({
        title: "Something went wrong.",
        description: "Email sales@sipiteno.com with your niche and city and we'll take it from there.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className={onDark ? "text-white text-center p-2" : "text-center p-2"} role="status">
        <CheckCircle2 className="w-8 h-8 mx-auto mb-3 text-secondary" aria-hidden="true" />
        <p className="font-semibold text-lg mb-2">Thanks. We'll email 10 sample rows for {niche} in {city} to {email}.</p>
        <p className={`text-sm ${hintCls}`}>
          Prefer to write?{" "}
          <a href="mailto:sales@sipiteno.com?subject=10-row%20sample" onClick={() => trackEvent("sample_request_click", { position, via: "mailto" })} className="underline underline-offset-4">
            sales@sipiteno.com
          </a>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3 md:space-y-4">
      <div>
        <Label htmlFor={`${formId}-sample-name`} className={labelCls}>
          Name <span className="text-destructive" aria-hidden="true">*</span>
          <span className="sr-only"> required</span>
        </Label>
        <Input
          id={`${formId}-sample-name`}
          required
          aria-required="true"
          aria-invalid={!!errors.fullName}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          className={errors.fullName ? "border-destructive" : ""}
          placeholder="Your name"
          autoComplete="name"
        />
        {errors.fullName && <p className="text-destructive text-sm mt-1">{errors.fullName}</p>}
      </div>
      <div>
        <Label htmlFor={`${formId}-sample-email`} className={labelCls}>
          Email <span className="text-destructive" aria-hidden="true">*</span>
          <span className="sr-only"> required</span>
        </Label>
        <Input
          id={`${formId}-sample-email`}
          type="email"
          required
          aria-required="true"
          aria-invalid={!!errors.email}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={errors.email ? "border-destructive" : ""}
          placeholder="you@company.com"
          autoComplete="email"
        />
        {errors.email && <p className="text-destructive text-sm mt-1">{errors.email}</p>}
      </div>
      <div>
        <Label htmlFor={`${formId}-sample-niche`} className={labelCls}>
          Niche <span className="text-destructive" aria-hidden="true">*</span>
          <span className="sr-only"> required</span>
        </Label>
        <Input
          id={`${formId}-sample-niche`}
          required
          aria-required="true"
          aria-invalid={!!errors.niche}
          value={niche}
          onChange={(e) => setNiche(e.target.value)}
          className={errors.niche ? "border-destructive" : ""}
          placeholder="e.g. HVAC, roofing, plumbing"
        />
        {errors.niche && <p className="text-destructive text-sm mt-1">{errors.niche}</p>}
      </div>
      <div>
        <Label htmlFor={`${formId}-sample-city`} className={labelCls}>
          City <span className="text-destructive" aria-hidden="true">*</span>
          <span className="sr-only"> required</span>
        </Label>
        <Input
          id={`${formId}-sample-city`}
          required
          aria-required="true"
          aria-invalid={!!errors.city}
          value={city}
          onChange={(e) => setCity(e.target.value)}
          className={errors.city ? "border-destructive" : ""}
          placeholder="e.g. Columbus, OH"
        />
        {errors.city && <p className="text-destructive text-sm mt-1">{errors.city}</p>}
      </div>
      <div>
        <Label htmlFor={`${formId}-sample-company`} className={labelCls}>
          Company <span className={`font-normal ${hintCls}`}>(optional)</span>
        </Label>
        <Input
          id={`${formId}-sample-company`}
          value={companyName}
          onChange={(e) => setCompanyName(e.target.value)}
          placeholder="Agency or call centre"
          autoComplete="organization"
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
          <a href="mailto:sales@sipiteno.com?subject=10-row%20sample" onClick={() => trackEvent("sample_request_click", { position, via: "mailto" })} className="underline">
            sales@sipiteno.com
          </a>{" "}
          with your niche and city and we'll take it from there.
        </p>
      )}
      <Button
        type="submit"
        onClick={() => trackEvent("sample_request_click", { position, via: "form_submit" })}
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
            Get 10 free rows first
          </>
        )}
      </Button>
      <p className={`text-center text-xs md:text-sm ${hintCls}`}>
        Tell me the niche and city. You get 10 sample rows by email, free, no card.
      </p>
      <p className={`text-center text-xs ${hintCls}`}>
        I'll email this address about this order only. I will not add you to a mailing list.
      </p>
      <p className={`text-center text-xs ${hintCls}`}>
        Email{" "}
        <a href="mailto:sales@sipiteno.com?subject=10-row%20sample" onClick={() => trackEvent("sample_request_click", { position, via: "mailto" })} className="underline underline-offset-4">
          sales@sipiteno.com
        </a>{" "}
        with the niche and city. Subject: 10-row sample.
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

export default SampleRequestForm;

/* 12-point checklist capture. Posts to /api/contact. Does not send nurture email. */
(function () {
  var CHECKLIST_SERVICE = "lead-magnet-checklist-12pt";

  function bind(form) {
    if (!form || form.getAttribute("data-bound") === "1") return;
    form.setAttribute("data-bound", "1");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var msg = form.querySelector("[data-lead-msg]");
      var btn = form.querySelector('button[type="submit"]');
      var btnLabel = btn ? btn.textContent : "";
      var email = (form.email && form.email.value ? form.email.value : "").trim();
      var url = (form.site_url && form.site_url.value ? form.site_url.value : "").trim();
      var honey = form.honeypot && form.honeypot.value ? form.honeypot.value : "";
      // Forms marked data-consent-optional (the /x402-api-check form) have a
      // separate, optional marketing checkbox; the checklist never depends on it.
      var optionalConsent = form.hasAttribute("data-consent-optional");
      var consentBox = optionalConsent ? form.marketing_consent : form.consent;
      var consent = !!(consentBox && consentBox.checked);
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        if (msg) msg.textContent = "Enter a work email.";
        return;
      }
      if (!optionalConsent && !consent) {
        if (msg) msg.textContent = "Please confirm you want the checklist and occasional notes.";
        return;
      }
      if (window.SipiUtm) window.SipiUtm.fillForm(form);
      var utm = window.SipiUtm ? window.SipiUtm.get() : {};
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Sending...";
      }
      var payload = {
        fullName: "Checklist request",
        companyName: url || "(checklist)",
        email: email,
        service: CHECKLIST_SERVICE,
        // Fixed text: the visitor's URL is never copied into the message.
        message: "LEAD MAGNET: 12-point Agent-Ready checklist request. Automated nurture is off.",
        honeypot: honey,
        utm_source: utm.utm_source || "",
        utm_medium: utm.utm_medium || "",
        utm_campaign: utm.utm_campaign || "",
        utm_content: utm.utm_content || "",
        utm_term: utm.utm_term || "",
        landing_path: utm.landing_path || location.pathname,
      };
      if (optionalConsent) payload.marketing_consent = consent;
      fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
        .then(function (r) {
          if (r.status === 429) {
            var err = new Error("429");
            err.limited = true;
            throw err;
          }
          if (!r.ok) throw new Error(String(r.status));
          if (window.__ph) window.__ph("lead_magnet_checklist", { source: location.pathname });
          var box = form.parentNode;
          form.style.display = "none";
          var done = box.querySelector("[data-lead-done]");
          if (done) done.style.display = "block";
        })
        .catch(function (err) {
          if (msg) {
            msg.textContent = err && err.limited
              ? "Too many requests. Please try again later."
              : "Could not send. Email sales@sipiteno.com and we will send the checklist.";
          }
          if (btn) {
            btn.disabled = false;
            btn.textContent = btnLabel;
          }
        });
    });
  }

  document.querySelectorAll("form[data-lead-magnet]").forEach(bind);
})();

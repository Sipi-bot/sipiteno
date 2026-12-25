/* 12-point checklist capture. Posts to /api/contact. Does not send nurture email. */
(function () {
  function utmPayload() {
    return window.SipiUtm ? window.SipiUtm.get() : {};
  }

  function bind(form) {
    if (!form || form.getAttribute("data-bound") === "1") return;
    form.setAttribute("data-bound", "1");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var msg = form.querySelector("[data-lead-msg]");
      var btn = form.querySelector('button[type="submit"]');
      var email = (form.email && form.email.value ? form.email.value : "").trim();
      var url = (form.site_url && form.site_url.value ? form.site_url.value : "").trim();
      var consent = form.consent && form.consent.checked;
      var honey = form.honeypot && form.honeypot.value;
      if (honey) return;
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        if (msg) msg.textContent = "Enter a work email.";
        return;
      }
      if (!consent) {
        if (msg) msg.textContent = "Please confirm you want the checklist and occasional notes.";
        return;
      }
      if (window.SipiUtm) window.SipiUtm.fillForm(form);
      var utm = utmPayload();
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Sending...";
      }
      fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "Checklist request",
          companyName: url || "(checklist)",
          email: email,
          service: "lead-magnet-checklist-12pt",
          message:
            "LEAD MAGNET: 12-point Agent-Ready checklist request. URL: " +
            (url || "(none)") +
            ". Consent: yes. Automated nurture is off.",
          honeypot: "",
          utm_source: utm.utm_source || "",
          utm_medium: utm.utm_medium || "",
          utm_campaign: utm.utm_campaign || "",
          utm_content: utm.utm_content || "",
          utm_term: utm.utm_term || "",
          landing_path: utm.landing_path || location.pathname,
        }),
      })
        .then(function (r) {
          if (!r.ok) throw new Error(String(r.status));
          if (window.__ph) window.__ph("lead_magnet_checklist", { source: location.pathname });
          var box = form.parentNode;
          form.style.display = "none";
          var done = box.querySelector("[data-lead-done]");
          if (done) done.style.display = "block";
        })
        .catch(function () {
          if (msg) msg.textContent = "Could not send. Email sales@sipiteno.com and we will send the checklist.";
          if (btn) {
            btn.disabled = false;
            btn.textContent = "Get the checklist";
          }
        });
    });
  }

  document.querySelectorAll("form[data-lead-magnet]").forEach(bind);
})();

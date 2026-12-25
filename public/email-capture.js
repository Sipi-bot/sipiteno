/* Compact email capture for static money pages. Posts to /api/contact with UTM. */
(function () {
  function bind(form) {
    if (!form || form.getAttribute("data-bound") === "1") return;
    form.setAttribute("data-bound", "1");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var msg = form.querySelector("[data-email-msg]");
      var btn = form.querySelector('button[type="submit"]');
      var email = (form.email && form.email.value ? form.email.value : "").trim();
      var consent = form.consent && form.consent.checked;
      var honey = form.honeypot && form.honeypot.value;
      var source = form.getAttribute("data-email-capture") || location.pathname;
      if (honey) return;
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        if (msg) msg.textContent = "Enter a work email.";
        return;
      }
      if (!consent) {
        if (msg) msg.textContent = "Please confirm you want occasional notes.";
        return;
      }
      if (window.SipiUtm) window.SipiUtm.fillForm(form);
      var utm = window.SipiUtm ? window.SipiUtm.get() : {};
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Sending...";
      }
      fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "Email capture",
          companyName: "(email capture)",
          email: email,
          service: "money-page-email",
          message: "EMAIL CAPTURE from " + source + ". Consent: yes. Automated nurture is off.",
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
          if (window.__ph) window.__ph("money_page_email", { source: source });
          form.style.display = "none";
          if (msg) msg.textContent = "Thanks. We received your email.";
        })
        .catch(function () {
          if (msg) msg.textContent = "Could not send. Email sales@sipiteno.com.";
          if (btn) {
            btn.disabled = false;
            btn.textContent = "Send my email";
          }
        });
    });
  }

  document.querySelectorAll("form[data-email-capture]").forEach(bind);
})();

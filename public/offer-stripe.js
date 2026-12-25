/* Show a Stripe CTA only when its env-configured link is present. */
(function () {
  var cfg = window.SIPI_STRIPE || {};
  document.querySelectorAll("[data-stripe]").forEach(function (el) {
    var key = el.getAttribute("data-stripe");
    var url = key && cfg[key] ? String(cfg[key]).trim() : "";
    if (url && /^https:\/\//i.test(url)) {
      if (el.tagName === "A") el.setAttribute("href", url);
      el.hidden = false;
      el.removeAttribute("aria-hidden");
    } else {
      el.hidden = true;
      el.setAttribute("aria-hidden", "true");
      if (el.tagName === "A") el.removeAttribute("href");
    }
  });
  var scarcity = document.querySelector("[data-scarcity]");
  if (scarcity) {
    var on = cfg.expressScanScarcity === true || cfg.expressScanScarcity === "1" || cfg.expressScanScarcity === "true";
    var text = cfg.expressScanScarcityText ? String(cfg.expressScanScarcityText).trim() : "";
    if (on && text) {
      scarcity.hidden = false;
      scarcity.textContent = text;
    } else {
      scarcity.hidden = true;
      scarcity.textContent = "";
    }
  }
  document.querySelectorAll("[data-stripe-missing]").forEach(function (el) {
    var keys = (el.getAttribute("data-stripe-missing") || "").split(",");
    var any = keys.some(function (k) {
      var url = cfg[k.trim()] ? String(cfg[k.trim()]).trim() : "";
      return url && /^https:\/\//i.test(url);
    });
    el.hidden = any;
  });
})();

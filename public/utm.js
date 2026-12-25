/* First-touch UTM persistence for sipiteno.com static pages.
   Spec: sessionStorage key sipi_utm. Also writes sipiteno_utm so the SPA helper can read it. */
(function (w) {
  var KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];
  var STORE = "sipi_utm";
  var STORE_SPA = "sipiteno_utm";

  function readStore(key) {
    try {
      var raw = w.sessionStorage.getItem(key);
      if (!raw) return {};
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function writeStore(key, value) {
    try {
      w.sessionStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      /* private mode */
    }
  }

  function capture() {
    var params = new URLSearchParams(w.location.search);
    var incoming = {};
    var i;
    for (i = 0; i < KEYS.length; i++) {
      var v = params.get(KEYS[i]);
      if (v && String(v).trim()) incoming[KEYS[i]] = String(v).trim().slice(0, 200);
    }
    var stored = readStore(STORE);
    var spa = readStore(STORE_SPA);
    var merged = {};
    for (i = 0; i < KEYS.length; i++) {
      var k = KEYS[i];
      merged[k] = stored[k] || spa[k] || incoming[k] || "";
    }
    merged.landing_path = stored.landing_path || spa.landing_path || (w.location.pathname + w.location.search).slice(0, 200);
    if (Object.keys(incoming).length || !stored.landing_path) {
      writeStore(STORE, merged);
      writeStore(STORE_SPA, merged);
    }
    return merged;
  }

  w.SipiUtm = {
    capture: capture,
    get: function () {
      var stored = readStore(STORE);
      if (stored && stored.landing_path) return stored;
      return capture();
    },
    fillForm: function (form) {
      if (!form) return;
      var utm = w.SipiUtm.get();
      var fields = KEYS.concat(["landing_path"]);
      for (var i = 0; i < fields.length; i++) {
        var name = fields[i];
        var input = form.querySelector('[name="' + name + '"]');
        if (input) input.value = utm[name] || "";
      }
    },
  };

  capture();
})(window);

/* PostHog pageview for static offer pages. Reuses the existing project key from src/lib/posthog.ts. */
(function (w) {
  var KEY = "phc_lyZCgvTpicjLzAO3rY2GhxuX5WUc5jQjP8ZVwwJqauX";
  var HOST = "https://eu.i.posthog.com";
  try {
    var did = w.localStorage.getItem("ph_fleet_did");
    if (!did) {
      did = Math.random().toString(36).slice(2) + "-" + Date.now();
      w.localStorage.setItem("ph_fleet_did", did);
    }
    var utm = w.SipiUtm ? w.SipiUtm.get() : {};
    var props = {
      $host: location.host,
      $current_url: location.href,
      $pathname: location.pathname,
      $referrer: document.referrer,
      $lib: "sipiteno-static",
    };
    ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "landing_path"].forEach(function (k) {
      if (utm[k]) props[k] = utm[k];
    });
    fetch(HOST + "/i/v0/e/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: KEY,
        event: "$pageview",
        distinct_id: did,
        properties: props,
        timestamp: new Date().toISOString(),
      }),
      keepalive: true,
    }).catch(function () {});
    w.__ph = function (ev, extra) {
      var p = {};
      var k;
      for (k in props) p[k] = props[k];
      if (extra) for (k in extra) p[k] = extra[k];
      fetch(HOST + "/i/v0/e/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: KEY,
          event: ev,
          distinct_id: did,
          properties: p,
          timestamp: new Date().toISOString(),
        }),
        keepalive: true,
      }).catch(function () {});
    };
  } catch (e) {
    /* analytics must never break the page */
  }
})(window);

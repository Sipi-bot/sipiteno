(function () {
  var ORIGIN = (document.currentScript && document.currentScript.src)
    ? new URL(document.currentScript.src).origin
    : "https://sipiteno.com";
  var SEL = "[data-sipiteno-checker],[data-pbb-checker]";

  function scoreOf(verdict, flags) {
    var n = Array.isArray(flags) ? flags.length : 0;
    var v = String(verdict || "").toLowerCase();
    if (v === "allow" || v === "pass") return Math.max(80, 100 - n * 4);
    if (v === "warn") return Math.max(50, 75 - n * 5);
    if (v === "block" || v === "fail") return Math.max(10, 40 - n * 5);
    return 0;
  }

  function leaksOf(flags) {
    return Array.isArray(flags) ? flags.slice(0, 3).map(String) : [];
  }

  function mount(host) {
    if (host.shadowRoot) return;
    var root = host.attachShadow({ mode: "open" });
    root.innerHTML =
      "<style>" +
      ":host{all:initial;display:block;font:14px/1.4 system-ui,sans-serif;color:#0f172a}" +
      ".box{border:1px solid #cbd5e1;border-radius:12px;padding:12px;background:#fff;max-width:420px}" +
      "h2{margin:0 0 8px;font-size:16px}label{display:block;margin-bottom:6px}" +
      "input{width:100%;box-sizing:border-box;padding:8px;border:1px solid #94a3b8;border-radius:8px}" +
      "button{margin-top:8px;padding:8px 12px;border:0;border-radius:8px;background:#0f172a;color:#fff;cursor:pointer}" +
      ".muted{color:#475569;font-size:12px}ul{margin:6px 0 0 18px;padding:0}" +
      ".ok{color:#15803d}.warn{color:#b45309}.bad{color:#b91c1c}" +
      "</style>" +
      '<div class="box">' +
      "<h2>Sipiteno x402 checker</h2>" +
      '<label>Endpoint URL<input type="url" placeholder="https://example.com/api" /></label>' +
      '<button type="button">Check</button>' +
      '<p class="muted status">Paste an x402 URL. Free preview, nothing is paid.</p>' +
      '<div class="out" hidden></div>' +
      "</div>";

    var input = root.querySelector("input");
    var button = root.querySelector("button");
    var status = root.querySelector(".status");
    var out = root.querySelector(".out");

    function render(body) {
      var result = body && body.result && typeof body.result === "object" ? body.result : body || {};
      var verdict = result.verdict || body.decision || "unknown";
      var flags = result.flags || [];
      var score = scoreOf(verdict, flags);
      var leaks = leaksOf(flags);
      var cls = score >= 80 ? "ok" : score >= 50 ? "warn" : "bad";
      var report = ORIGIN + "/api/x402/preflight-preview?url=" + encodeURIComponent(input.value.trim());
      out.hidden = false;
      out.innerHTML =
        '<p class="' + cls + '"><strong>' + score + "/100</strong> · " + String(verdict) + "</p>" +
        (leaks.length
          ? "<p>Top leaks</p><ul>" + leaks.map(function (x) { return "<li>" + x.replace(/[<>&]/g, "") + "</li>"; }).join("") + "</ul>"
          : "<p>Top leaks: none</p>") +
        '<p><a href="' + report + '" target="_blank" rel="noopener">Get full report on Sipiteno</a></p>';
      status.textContent = "Preview complete. No payment was taken.";
    }

    button.addEventListener("click", function () {
      var url = String(input.value || "").trim();
      if (!/^https?:\/\//i.test(url)) {
        status.textContent = "Enter an http(s) URL.";
        return;
      }
      status.textContent = "Checking…";
      out.hidden = true;
      fetch(ORIGIN + "/api/x402/preflight-preview?url=" + encodeURIComponent(url), {
        headers: { Accept: "application/json" },
      })
        .then(function (res) { return res.json().then(function (body) { return { ok: res.ok, body: body }; }); })
        .then(function (pack) {
          if (!pack.ok) {
            status.textContent = (pack.body && (pack.body.error || pack.body.hint)) || "Check failed.";
            return;
          }
          render(pack.body);
        })
        .catch(function () {
          status.textContent = "Network error. Try again.";
        });
    });
  }

  function boot() {
    document.querySelectorAll(SEL).forEach(mount);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

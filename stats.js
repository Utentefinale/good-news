// Contatore aperture aggregato e senza identificatori.
// Non usa cookie/storage, non invia IP/user-agent/contenuti/preferenze:
// solo modalità, classe dispositivo e categoria grossolana di provenienza.
(function () {
  "use strict";
  var nav = window.navigator || {};
  if (nav.doNotTrack === "1" || window.doNotTrack === "1" || nav.globalPrivacyControl === true) return;

  function sourceCategory() {
    try {
      if (!document.referrer) return "direct";
      var host = new URL(document.referrer).hostname.toLowerCase();
      if (host === window.location.hostname) return "direct";
      if (/(^|\.)(google|bing|duckduckgo|yahoo|ecosia|brave)\./.test(host)) return "search";
      if (/(^|\.)(facebook|instagram|tiktok|youtube|x|twitter|linkedin|threads|whatsapp|telegram)\./.test(host)) return "social";
      return "other";
    } catch (e) { return "other"; }
  }
  function deviceClass() {
    var w = Math.min(window.innerWidth || 0, window.screen && window.screen.width || window.innerWidth || 0);
    if (w > 0 && w < 768) return "phone";
    if (w >= 768 && w < 1180) return "tablet";
    return "desktop";
  }
  var standalone = (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || nav.standalone === true;
  var payload = JSON.stringify({
    event: "open",
    mode: standalone ? "standalone" : "browser",
    device: deviceClass(),
    source: sourceCategory()
  });
  try {
    if (nav.sendBeacon && nav.sendBeacon("stats.php", new Blob([payload], { type: "application/json" }))) return;
  } catch (e) {}
  fetch("stats.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: payload, keepalive: true, credentials: "omit", cache: "no-store" }).catch(function () {});
})();

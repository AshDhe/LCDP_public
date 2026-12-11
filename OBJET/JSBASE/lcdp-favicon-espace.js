(() => {
  "use strict";
  // Identité visuelle uniquement : aucune décision d'accès ni de session.
  function appliquer() {
    const page = window.location.pathname.split("/").pop();
    const tunnel = /^(?:CODA|CODR|preparer-acces-parc)\.html$/.test(page);
    const demande = tunnel ? new URLSearchParams(window.location.search).get("espace") : null;
    const espace = demande === "coach" || demande === "parc"
      ? demande : document.documentElement.dataset.lcdpEspace;
    if (espace !== "coach" && espace !== "parc") return;
    const config = window.SITE_CONFIG;
    if (typeof config?.objetUrl !== "function") return;
    const href = config.objetUrl("/IMAG/LOGO/favicon-" + espace + ".png");
    document.head.querySelectorAll('link[rel~="icon"]').forEach(lien => lien.remove());
    const lien = document.createElement("link");
    lien.rel = "icon";
    lien.type = "image/png";
    lien.sizes = "32x32";
    lien.href = href;
    document.head.appendChild(lien);
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", appliquer, { once: true });
  } else appliquer();
})();

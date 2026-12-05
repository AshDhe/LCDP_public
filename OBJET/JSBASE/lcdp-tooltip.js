/* La Clé du Parc — contrôleur commun des infobulles.
   Le CSS propriétaire assure l’ancrage ; aucun placement dans la page par JS.
   Une infobulle ne répond qu’au survol réel par une souris. */
(function () {
  "use strict";
  if (window.LCDPInfobulles) return;
  const attribut = "data-lcdp-tooltip";
  const selecteur = "[" + attribut + "], [title]";
  const suppression = new Map();
  let bulle, actif, survole, ignore;
  let pret = false;
  const ancrageDisponible = typeof HTMLElement.prototype.showPopover === "function" &&
    typeof HTMLElement.prototype.hidePopover === "function" &&
    typeof ToggleEvent !== "undefined" && "source" in ToggleEvent.prototype &&
    Boolean(window.CSS && CSS.supports("position-area: top"));

  function texte(element) {
    if (!element) return "";
    if (element.hasAttribute(attribut)) return (element.getAttribute(attribut) || "").trim();
    const valeur = element.getAttribute("title");
    return (valeur === "" && suppression.has(element) ? suppression.get(element) : valeur || "").trim();
  }

  function cible(noeud) {
    if (!(noeud instanceof Element) || noeud.closest(".lcdp-tooltip__bubble, [data-lcdp-tooltip-ignore], [contenteditable]:not([contenteditable='false'])")) return null;
    const element = noeud.closest(selecteur);
    if (!(element instanceof HTMLElement) ||
        element.matches("iframe, frame, link, meta, script, style, html, body, head, template") ||
        element.closest(".lcdp-tooltip") && !element.hasAttribute(attribut)) return null;
    return texte(element) ? element : null;
  }

  function neutraliser(element) {
    const titre = element?.getAttribute("title");
    if (titre) {
      suppression.set(element, titre);
      element.setAttribute("title", "");
    }
  }

  function restaurer() {
    for (const [element, titre] of suppression) {
      if (element === survole) continue;
      if (element.getAttribute("title") === "") element.setAttribute("title", titre);
      suppression.delete(element);
    }
  }

  function decrire(element, ajouter) {
    if (!element || !bulle) return;
    const ids = (element.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean).filter(id => id !== bulle.id);
    if (ajouter) ids.push(bulle.id);
    if (ids.length) element.setAttribute("aria-describedby", ids.join(" "));
    else element.removeAttribute("aria-describedby");
  }

  function fermer() {
    if (actif) decrire(actif, false);
    actif = null;
    if (bulle) {
      if (bulle.matches(":popover-open")) bulle.hidePopover();
      bulle.removeAttribute("data-lcdp-tooltip-ouvert");
      bulle.hidden = true;
    }
    restaurer();
  }

  function ouvrir(element) {
    // Sans ancrage natif fiable, aucune infobulle personnalisée flottante.
    if (!pret || !ancrageDisponible || !element || element !== survole ||
        element === ignore || !element.isConnected || !element.matches(":hover")) return;
    if (actif === element) return;
    fermer();
    const contenu = texte(element);
    if (!contenu) return;
    if (!bulle) {
      bulle = document.createElement("span");
      bulle.className = "lcdp-tooltip__bubble lcdp-tooltip__bubble--flottante lcdp-tooltip__bubble--ancree";
      let id = "lcdp-tooltip-commun";
      while (document.getElementById(id)) id += "-b";
      bulle.id = id;
      bulle.setAttribute("role", "tooltip");
      bulle.setAttribute("popover", "manual");
      bulle.hidden = true;
    }
    const modal = element.closest("dialog[open]");
    (modal || document.body).appendChild(bulle);
    neutraliser(element);
    actif = element;
    bulle.textContent = contenu;
    bulle.hidden = false;
    bulle.setAttribute("data-lcdp-tooltip-ouvert", "");
    decrire(element, true);
    try {
      bulle.showPopover({ source: element });
      if (!bulle.matches(":popover-open")) fermer();
    } catch (erreur) {
      fermer();
    }
  }

  function changerSurvol(element) {
    if (element === survole) return;
    survole = element;
    ignore = null;
    fermer();
    if (element) ouvrir(element);
  }

  document.addEventListener("pointerover", event => {
    if (event.pointerType !== "mouse") return;
    changerSurvol(cible(event.target));
  }, true);

  document.addEventListener("pointerout", event => {
    if (event.pointerType !== "mouse") return;
    if (survole && survole.contains(event.relatedTarget)) return;
    changerSurvol(cible(event.relatedTarget));
  }, true);

  function suspendre() {
    // Ne jamais rouvrir tant que la souris n’a pas quitté l’objet.
    ignore = survole;
    fermer();
  }

  document.addEventListener("pointerdown", suspendre, true);
  document.addEventListener("click", suspendre, true);
  document.addEventListener("pointercancel", suspendre, true);
  document.addEventListener("keydown", event => {
    if (["Escape", "Enter", " "].includes(event.key)) suspendre();
  }, true);
  window.addEventListener("resize", suspendre);
  document.addEventListener("scroll", suspendre, true);
  window.addEventListener("blur", suspendre);
  document.addEventListener("visibilitychange", suspendre);

  const observateur = new MutationObserver(() => {
    if (!actif) return;
    if (!actif.isConnected || !actif.matches(":hover") ||
        actif.closest("[hidden], [aria-hidden='true']")) { suspendre(); return; }
    const contenu = texte(actif);
    if (!contenu) { suspendre(); return; }
    if (actif.getAttribute("title")) neutraliser(actif);
    if (bulle.textContent !== contenu) bulle.textContent = contenu;
  });
  observateur.observe(document.documentElement, {subtree:true, childList:true, attributes:true, attributeFilter:["title", attribut, "hidden", "aria-hidden"]});

  // Une seule feuille CSS commune, à URL stable.
  function chargerCss() {
    const href = window.SITE_CONFIG && window.SITE_CONFIG.objetUrl("/CSSBASE/lcdp-tooltip.css");
    if (!href) return;
    const url = new URL(href, document.baseURI).href;
    let lien = Array.from(document.querySelectorAll("link[rel='stylesheet']")).find(n => n.href === url);
    const charge = () => { pret = true; if (survole) ouvrir(survole); };
    if (lien && lien.sheet) { charge(); return; }
    if (!lien) {
      lien = document.createElement("link");
      lien.rel = "stylesheet";
      lien.href = url;
      lien.addEventListener("load", charge, {once:true});
      document.head.appendChild(lien);
    } else lien.addEventListener("load", charge, {once:true});
  }
  window.LCDPInfobulles = Object.freeze({ fermer: suspendre });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", chargerCss, {once:true});
  else chargerCss();
})();

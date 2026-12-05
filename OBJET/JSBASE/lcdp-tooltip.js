/* La Clé du Parc — contrôleur commun des infobulles.
   Le graphisme et le positionnement sont exclusivement dans lcdp-tooltip.css.
   data-lcdp-tooltip : contrat explicite ; title : compatibilité des vues existantes. */
(function () {
  "use strict";
  if (window.LCDPInfobulles) return;
  const attribut = "data-lcdp-tooltip";
  const selecteur = "[" + attribut + "], [title]";
  const suppression = new Map();
  let bulle, actif, survole, focalise, tactile, ignore, surBulle = false;
  let attenteFermeture, attenteTactile;
  let pret = false;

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
    const titre = element.getAttribute("title");
    if (titre) {
      suppression.set(element, titre);
      element.setAttribute("title", "");
    }
  }

  function restaurer() {
    for (const [element, titre] of suppression) {
      if (element === survole || element === focalise || element === tactile || element === actif) continue;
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
    clearTimeout(attenteFermeture);
    if (actif) decrire(actif, false);
    actif = null;
    surBulle = false;
    if (bulle) {
      if (typeof bulle.hidePopover === "function" && bulle.matches(":popover-open")) bulle.hidePopover();
      bulle.removeAttribute("data-lcdp-tooltip-ouvert");
      bulle.hidden = true;
    }
    restaurer();
  }

  function ouvrir(element) {
    if (!pret || !element || !element.isConnected || element === ignore || !texte(element)) return;
    clearTimeout(attenteFermeture);
    if (actif === element) return;
    fermer();
    const contenu = texte(element);
    if (!contenu) return;
    if (!bulle) {
      bulle = document.createElement("span");
      bulle.className = "lcdp-tooltip__bubble lcdp-tooltip__bubble--flottante";
      let id = "lcdp-tooltip-commun";
      while (document.getElementById(id)) id += "-b";
      bulle.id = id;
      bulle.setAttribute("role", "tooltip");
      bulle.hidden = true;
      if (typeof bulle.showPopover === "function") bulle.setAttribute("popover", "manual");
      if (typeof bulle.showPopover === "function" && window.CSS && CSS.supports("position-area: top") &&
          typeof ToggleEvent !== "undefined" && "source" in ToggleEvent.prototype) {
        bulle.classList.add("lcdp-tooltip__bubble--ancree");
      }
      bulle.addEventListener("pointerenter", () => { surBulle = true; clearTimeout(attenteFermeture); });
      bulle.addEventListener("pointerleave", () => { surBulle = false; programmerFermeture(); });
    }
    const modal = element.closest("dialog[open]");
    (modal || document.body).appendChild(bulle);
    neutraliser(element);
    actif = element;
    bulle.textContent = contenu;
    bulle.hidden = false;
    bulle.setAttribute("data-lcdp-tooltip-ouvert", "");
    decrire(element, true);
    if (typeof bulle.showPopover === "function") {
      try { bulle.showPopover({ source: element }); }
      catch (erreur) {
        bulle.removeAttribute("popover");
        bulle.classList.remove("lcdp-tooltip__bubble--ancree");
      }
    }
    restaurer();
  }

  function programmerFermeture() {
    clearTimeout(attenteFermeture);
    attenteFermeture = setTimeout(() => {
      if (surBulle) return;
      const suivant = survole || focalise || tactile;
      if (suivant && suivant !== ignore) ouvrir(suivant);
      else fermer();
    }, 180);
  }

  function actualiser() {
    const suivant = survole || focalise || tactile;
    if (suivant && suivant !== ignore) ouvrir(suivant);
    else programmerFermeture();
    restaurer();
  }

  document.addEventListener("pointerover", event => {
    if (event.pointerType === "touch") return;
    if (bulle && bulle.contains(event.target)) return;
    const element = cible(event.target);
    if (element === survole) return;
    survole = element;
    if (ignore && ignore !== element && ignore !== focalise) ignore = null;
    actualiser();
  }, true);

  document.addEventListener("pointerout", event => {
    if (event.pointerType === "touch" || !survole) return;
    if (survole.contains(event.relatedTarget)) return;
    if (bulle && bulle.contains(event.relatedTarget)) surBulle = true;
    const precedent = survole;
    survole = cible(event.relatedTarget);
    if (ignore === precedent && ignore !== focalise) ignore = null;
    actualiser();
  }, true);

  document.addEventListener("focusin", event => {
    const element = cible(event.target);
    if (!element || !event.target.matches(":focus-visible")) return;
    focalise = element;
    ignore = null;
    actualiser();
  }, true);

  document.addEventListener("focusout", event => {
    if (focalise && focalise.contains(event.relatedTarget)) return;
    const precedent = focalise;
    focalise = null;
    if (ignore === precedent && ignore !== survole) ignore = null;
    actualiser();
  }, true);

  document.addEventListener("pointerdown", event => {
    clearTimeout(attenteTactile);
    if (event.pointerType !== "touch") {
      if (actif && !actif.contains(event.target) && !(bulle && bulle.contains(event.target))) fermer();
      return;
    }
    const element = cible(event.target);
    tactile = null;
    ignore = null;
    fermer();
    if (!element) return;
    if (element.matches("[aria-disabled='true'], :disabled")) {
      tactile = element;
      ouvrir(element);
    } else {
      attenteTactile = setTimeout(() => { tactile = element; ouvrir(element); }, 500);
    }
  }, true);
  for (const nom of ["pointerup", "pointercancel"]) {
    document.addEventListener(nom, () => clearTimeout(attenteTactile), true);
  }

  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !actif) return;
    ignore = actif;
    tactile = null;
    fermer();
  }, true);

  function reinitialiser() {
    clearTimeout(attenteTactile);
    survole = focalise = tactile = ignore = null;
    fermer();
  }
  window.addEventListener("resize", reinitialiser);
  document.addEventListener("scroll", event => {
    if (bulle && bulle.contains(event.target)) return;
    reinitialiser();
  }, true);
  window.addEventListener("blur", reinitialiser);

  // Les vues peuvent être remplacées ou les textes actualisés pendant l'affichage.
  const observateur = new MutationObserver(() => {
    if (!actif) return;
    if (!actif.isConnected || actif.closest("[hidden], [aria-hidden='true']")) { reinitialiser(); return; }
    const contenu = texte(actif);
    if (!contenu) { reinitialiser(); return; }
    if (actif.getAttribute("title")) neutraliser(actif);
    if (bulle.textContent !== contenu) bulle.textContent = contenu;
  });
  observateur.observe(document.documentElement, {subtree:true, childList:true, attributes:true, attributeFilter:["title", attribut, "hidden", "aria-hidden"]});

  // Une seule ressource CSS commune, à URL stable. Le titre natif reste disponible
  // tant que le chargement du style propriétaire n'est pas confirmé.
  function chargerCss() {
    const href = window.SITE_CONFIG && window.SITE_CONFIG.objetUrl("/CSSBASE/lcdp-tooltip.css");
    if (!href) return;
    const url = new URL(href, document.baseURI).href;
    let lien = Array.from(document.querySelectorAll("link[rel='stylesheet']")).find(n => n.href === url);
    if (lien && lien.sheet) { pret = true; return; }
    if (!lien) {
      lien = document.createElement("link");
      lien.rel = "stylesheet";
      lien.href = url;
      lien.addEventListener("load", () => { pret = true; actualiser(); }, {once:true});
      document.head.appendChild(lien);
    } else lien.addEventListener("load", () => { pret = true; actualiser(); }, {once:true});
  }
  window.LCDPInfobulles = Object.freeze({ fermer: reinitialiser });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", chargerCss, {once:true});
  else chargerCss();
})();

(() => {
  "use strict";
  const controles = new WeakMap();
  let compteur = 0;
  const scriptUrl = document.currentScript.src;
  let modelePromesse;
  function chargerModele() {
    if (!modelePromesse) {
      modelePromesse = (async () => {
        const url = new URL("../HTMLBASE/01-box-accordeon.html?v=20261202-accordeon-v1", scriptUrl).href;
        const reponse = await fetch(url, { cache: "no-cache" });
        if (!reponse.ok) throw new Error("Gabarit accordéon indisponible.");
        const template = document.createElement("template");
        template.innerHTML = (await reponse.text()).trim();
        const modele = template.content.querySelector("[data-lcdp-accordeon-item]");
        if (!modele || !modele.querySelector("[data-lcdp-accordeon-question]") ||
            !modele.querySelector("[data-lcdp-accordeon-panel]") ||
            !modele.querySelector("[data-lcdp-accordeon-contenu]")) {
          throw new Error("Gabarit accordéon incomplet.");
        }
        return modele;
      })().catch(erreur => { modelePromesse = null; throw erreur; });
    }
    return modelePromesse;
  }
  const autorisees = new Set(["P", "BR", "STRONG", "EM", "UL", "OL", "LI", "A"]);
  const dangereuses = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "SVG", "MATH", "FORM", "INPUT", "BUTTON", "TEXTAREA", "SELECT", "TEMPLATE"]);
  const classeBoutonFAQ = "lcdp-button lcdp-button--haut-etroit lcdp-button-orange lcdp-editorial-action-button lcdp-button--deux-niveaux";
  function nettoyer(value) {
    const template = document.createElement("template");
    template.innerHTML = String(value || "");
    function copier(source, cible) {
      for (const node of source.childNodes) {
        if (node.nodeType === 3) { cible.appendChild(document.createTextNode(node.textContent)); continue; }
        if (node.nodeType !== 1 || dangereuses.has(node.tagName)) continue;
        if (!autorisees.has(node.tagName)) { copier(node, cible); continue; }
        const element = document.createElement(node.tagName.toLowerCase());
        if (node.tagName === "A") {
          let href = String(node.getAttribute("data-site-href") || node.getAttribute("href") || "").trim();
          if (href.startsWith("/") && !href.startsWith("//")) {
            const config = window.SITE_CONFIG || {};
            const membre = href.startsWith("/ESPACE-MEMBRE/");
            const fonction = membre ? config.membreUrl : config.publicUrl;
            const base = membre ? config.membreBaseUrl || config.MEMBRE_BASE : config.publicBaseUrl || config.PUBLIC_BASE;
            if (typeof fonction === "function") href = fonction(href);
            else if (base) href = String(base).replace(/\/+$/, "") + href;
          }
          if (!/[\x00-\x20\x7f]/.test(href) && /^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(href)) {
            element.setAttribute("href", href);
            if (/^https?:/i.test(href)) element.setAttribute("rel", "noopener noreferrer");
            // Recréer exclusivement le bouton éditorial standard, jamais du HTML arbitraire.
            if (node.getAttribute("class") === classeBoutonFAQ && node.children.length === 1 && node.firstElementChild.tagName === "SPAN" && node.childNodes.length === 1) {
              const span = node.firstElementChild;
              const br = span.querySelector("br");
              const strong = span.querySelector("strong");
              if (br && strong && span.childNodes.length === 3 && span.firstChild.nodeType === 3 && span.childNodes[1] === br && span.lastChild === strong && strong.childNodes.length === 1 && strong.firstChild.nodeType === 3) {
                const ligne1 = span.firstChild.textContent.trim(), ligne2 = strong.textContent.trim();
                if (ligne1 && ligne2) {
                  element.className = classeBoutonFAQ;
                  const texte = document.createElement("span");
                  const gras = document.createElement("strong"); gras.textContent = ligne2;
                  texte.append(document.createTextNode(ligne1), document.createElement("br"), gras);
                  element.appendChild(texte); cible.appendChild(element); continue;
                }
              }
            }
          }
        }
        copier(node, element);
        if (element.tagName === "P" && element.childNodes.length === 1 && element.firstElementChild?.className === classeBoutonFAQ) element.classList.add("lcdp-actions-centrees");
        cible.appendChild(element);
      }
    }
    const fragment = document.createDocumentFragment();
    copier(template.content, fragment);
    return fragment;
  }
  async function afficher(racine, blocs, options = {}) {
    if (!racine) throw new TypeError("Racine accordéon manquante.");
    const valides = (Array.isArray(blocs) ? blocs : []).filter(bloc => bloc && String(bloc.titre || "").trim());
    const modele = valides.length ? await chargerModele() : null;
    controles.get(racine)?.();
    racine.replaceChildren();
    racine.classList.add("lcdp-accordeon", "lcdp-stack-large");
    const elements = [];
    const prefixe = "lcdp-accordeon-" + (++compteur);
    // Le contenu défile dans le main du wrapper.
    const defilement = racine.closest(".lcdp-site-main") || document.scrollingElement;
    let imageDeCorrection = 0;

    function ouvrir(item, ouvert) {
      item.button.setAttribute("aria-expanded", String(ouvert));
      item.panel.hidden = !ouvert;
      item.panel.inert = !ouvert;
      item.panel.setAttribute("aria-hidden", String(!ouvert));
    }

    function maintenirQuestion(item, positionInitiale) {
      // Conserver la position de la question lorsque le conteneur peut défiler,
      // sans créer d'espace artificiel au-dessus de la FAQ.
      const ecart = item.button.getBoundingClientRect().top - positionInitiale;
      if (defilement && Math.abs(ecart) > 0.5) defilement.scrollTop += ecart;
    }

    function basculer(item) {
      const position = item.button.getBoundingClientRect().top;
      const estOuvert = item.button.getAttribute("aria-expanded") === "true";

      // Le nouvel élément s'ouvre et le précédent se ferme sans
      // deux animations de hauteur qui déplacent la position à l'écran.
      if (!estOuvert) ouvrir(item, true);
      for (const autre of elements) {
        if (autre !== item && !autre.panel.hidden) ouvrir(autre, false);
      }
      if (estOuvert) ouvrir(item, false);

      maintenirQuestion(item, position);
      if (imageDeCorrection) window.cancelAnimationFrame(imageDeCorrection);
      imageDeCorrection = window.requestAnimationFrame(() => {
        imageDeCorrection = 0;
        maintenirQuestion(item, position);
      });
    }

    for (const bloc of valides) {
      const id = prefixe + "-" + elements.length;
      const article = modele.cloneNode(true);
      const button = article.querySelector("[data-lcdp-accordeon-question]");
      const panel = article.querySelector("[data-lcdp-accordeon-panel]");
      const inner = article.querySelector("[data-lcdp-accordeon-contenu]");
      article.id = id;
      button.id = id + "-question";
      button.textContent = String(bloc.titre).replace(/([^\s?])\s*\?/gu, "$1\u00a0?");
      button.setAttribute("aria-expanded", "false");
      button.setAttribute("aria-controls", id + "-reponse");
      panel.id = id + "-reponse";
      panel.hidden = true; panel.inert = true;
      panel.setAttribute("aria-hidden", "true");
      panel.setAttribute("aria-labelledby", button.id);
      inner.appendChild(nettoyer(bloc.html));
      racine.appendChild(article);
      const item = { button, panel, inner, article, idBloc: String(bloc.id || "") }; elements.push(item);
      button.addEventListener("click", () => basculer(item));
    }
    const cible = options.ouvrirId ? elements.find(item => item.idBloc === options.ouvrirId) : null;
    if (cible) ouvrir(cible, true);
    else if (elements.length && options.ouvrirPremier !== false) ouvrir(elements[0], true);
    controles.set(racine, () => {
      if (imageDeCorrection) window.cancelAnimationFrame(imageDeCorrection);
    });
    if (!elements.length) { const p = document.createElement("p"); p.textContent = String(options.messageVide ?? "Aucun contenu disponible."); racine.appendChild(p); }
    return cible || null;
  }
  window.LCDP_ACCORDEON = Object.freeze({ afficher });
})();

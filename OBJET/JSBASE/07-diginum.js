/* OBJET 07-box-diginum — pavé numérique réutilisable. */
(() => {
  "use strict";

  let dialogueOuvert = false;
  const URL_DIGINUM = document.currentScript?.src || urlObjet("/JSBASE/07-diginum.js");

  function urlObjet(chemin) {
    if (typeof window.LCDP_urlObjet === "function") return window.LCDP_urlObjet(chemin);
    const base = String(window.LCDP_OBJET_BASE || "").replace(/\/+$/, "");
    return base + "/" + String(chemin || "").replace(/^\/+/, "");
  }

  async function chargerModele() {
    const response = await fetch(urlObjet("/HTMLBASE/07-diginum.html"), {
      method: "GET", credentials: "omit", cache: "no-store"
    });
    if (!response.ok) throw new Error("Objet Diginum indisponible.");
    const template = document.createElement("template");
    template.innerHTML = (await response.text()).trim();
    const racine = template.content.querySelector("[data-lcdp-box-diginum]");
    if (!racine) throw new Error("Structure de l'objet Diginum incomplète.");
    return racine;
  }

  /**
   * ouvrir({ titre, placeholder, longueurMax, autoValider, verifier }) → Promise<string|null>
   * hote: conteneur optionnel ; sans hôte, affichage historique dans body.
   * autoValider(code) : retourne true si la saisie doit être soumise.
   * verifier(code) : retourne null/false/"" si valide, sinon un message de refus.
   * notifierRefus(message, profil) : notification optionnelle, sans changer les autres consommateurs.
   * modeMontant: true active la virgule, la validation explicite et la fermeture par bouton.
   * En mode code, le déclencheur reste autoValider.
   */
  async function ouvrir(options = {}) {
    if (dialogueOuvert) return null;
    const hote = options.hote ?? document.body;
    if (!(hote instanceof HTMLElement) || !hote.isConnected) throw new Error("Hôte du Diginum indisponible.");
    const integre = hote !== document.body;
    dialogueOuvert = true;
    let racine;
    try {
      racine = await chargerModele();
    } catch (erreur) {
      dialogueOuvert = false;
      throw erreur;
    }

    const titre = racine.querySelector("[data-lcdp-diginum-title]");
    const affichage = racine.querySelector("[data-lcdp-diginum-display]");
    const zoneMessage = racine.querySelector("[data-lcdp-diginum-message]");
    const boutonEffacer = racine.querySelector("[data-lcdp-diginum-effacer]");
    const chiffres = Array.from(racine.querySelectorAll("[data-lcdp-diginum-digit]"));
    const boutons = Array.from(racine.querySelectorAll("button"));
    const carte = racine.querySelector(".lcdp-box-diginum__card");
    if (![titre, affichage, zoneMessage, boutonEffacer, carte].every(Boolean) || chiffres.length !== 10) {
      dialogueOuvert = false;
      throw new Error("Touches de l'objet Diginum incomplètes.");
    }

    titre.textContent = String(options.titre || "Saisir un code");
    affichage.placeholder = String(options.placeholder || "exemple 08");
    const iconeEffacer = racine.querySelector("[data-lcdp-diginum-picto-effacer]");
    if (iconeEffacer) {
      // Depuis le dossier du script : ne dépend pas des préfixes IMAG/PICTO.
      const scriptUrl = new URL("../IMAG/PICTO/07-diginum-effacer.svg", URL_DIGINUM);
      iconeEffacer.addEventListener("error", () => {
        // Picto vectoriel de secours, identique au fichier fourni.
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("fill", "none");
        svg.setAttribute("aria-hidden", "true");
        svg.style.cssText = "width:24px;height:24px";
        const paths = ["M9 4H19a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H9l-7-8 7-8Z", "m11 9 6 6m0-6-6 6"];
        paths.forEach(d => {
          const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
          path.setAttribute("d", d);
          path.setAttribute("stroke", "currentColor");
          path.setAttribute("stroke-width", "1.8");
          path.setAttribute("stroke-linecap", "round");
          path.setAttribute("stroke-linejoin", "round");
          svg.appendChild(path);
        });
        iconeEffacer.replaceWith(svg);
      }, { once: true });
      iconeEffacer.src = scriptUrl.href;
    }

    const longueurMax = Number.isInteger(options.longueurMax) && options.longueurMax > 0 ? options.longueurMax : 6;
    const precedentFocus = document.activeElement;
    const html = document.documentElement;
    const ancienOverflow = html.style.overflow;
    const corps = document.body;
    const ancienOverflowBody = corps.style.overflow;
    const modeMontant = options.modeMontant === true;
    let code = modeMontant && /^\d{1,3}(?:,\d{1,2})?$/.test(String(options.valeurInitiale || "")) ? String(options.valeurInitiale) : "";
    if (modeMontant) affichage.value = code;
    let verificationEnCours = false;
    let notificationEnCours = false;
    let ferme = false;
    let resoudre;
    const resultat = new Promise(resolve => { resoudre = resolve; });

    if (modeMontant) {
      racine.setAttribute("data-lcdp-montant", "");
      affichage.setAttribute("aria-label", "Montant saisi en euros");
      const aide = racine.querySelector("#lcdp-diginum-hint");
      if (aide) aide.textContent = "Saisissez un montant avec le pavé numérique, puis validez. La virgule permet de saisir les centimes.";
      const creer = (classe, texte, action) => {
        const bouton = document.createElement("button");
        bouton.type = "button";
        bouton.className = classe;
        bouton.textContent = texte;
        bouton.addEventListener("click", action);
        boutons.push(bouton);
        return bouton;
      };
      const virgule = creer("lcdp-box-diginum__touche", ",", () => ajouter(","));
      virgule.setAttribute("aria-label", "Virgule");
      racine.querySelector(".lcdp-box-diginum__touches").appendChild(virgule);
      carte.insertBefore(creer("lcdp-box-diginum__validate", "Valider le montant", () => void valider()), zoneMessage);
      carte.appendChild(creer("lcdp-box-diginum__cancel", "Fermer", () => fermer(null)));
    }

    // La dernière case du pavé de PLANIFIER reçoit une commande de sortie.
    if (!modeMontant && hote.id === "lcdp-planifier-dialogues-slot") {
      const boutonFermer = document.createElement("button");
      boutonFermer.type = "button";
      boutonFermer.className = "lcdp-box-diginum__touche lcdp-box-diginum__touche--fermer";
      boutonFermer.setAttribute("aria-label", "Fermer");
      const croix = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      croix.setAttribute("viewBox", "0 0 24 24");
      croix.setAttribute("width", "20");
      croix.setAttribute("height", "20");
      croix.setAttribute("aria-hidden", "true");
      croix.setAttribute("focusable", "false");
      const trait = document.createElementNS("http://www.w3.org/2000/svg", "path");
      trait.setAttribute("d", "M6 6l12 12M18 6L6 18");
      trait.setAttribute("fill", "none");
      trait.setAttribute("stroke", "currentColor");
      trait.setAttribute("stroke-width", "2.5");
      trait.setAttribute("stroke-linecap", "round");
      croix.appendChild(trait);
      boutonFermer.appendChild(croix);
      boutonFermer.addEventListener("click", () => fermer(null));
      racine.querySelector(".lcdp-box-diginum__touches").appendChild(boutonFermer);
      boutons.push(boutonFermer);
    }

    // Touches optionnelles : aucun changement aux autres usages du Diginum.
    const codesSpeciaux = Array.isArray(options.codesSpeciaux)
      ? [...new Set(options.codesSpeciaux.map(valeur => String(valeur).toUpperCase())
        .filter(valeur => /^[0-9][A-Z]$/.test(valeur) && valeur !== "2A" && valeur !== "2B"))]
      : [];
    if (codesSpeciaux.length) {
      const zoneSpeciaux = document.createElement("div");
      zoneSpeciaux.className = "lcdp-box-diginum__speciaux";
      zoneSpeciaux.setAttribute("role", "group");
      zoneSpeciaux.setAttribute("aria-label", "Codes de département spéciaux");
      codesSpeciaux.forEach(valeur => {
        const bouton = document.createElement("button");
        bouton.type = "button";
        bouton.className = "lcdp-box-diginum__touche";
        bouton.textContent = valeur;
        bouton.addEventListener("click", () => {
          if (ferme || verificationEnCours) return;
          code = valeur;
          affichage.value = code;
          montrerMessage("");
          void valider();
        });
        zoneSpeciaux.appendChild(bouton);
        boutons.push(bouton);
      });
      racine.querySelector(".lcdp-box-diginum__touches").insertAdjacentElement("afterend", zoneSpeciaux);
    }

    function montrerMessage(message) {
      zoneMessage.textContent = String(message || "");
      zoneMessage.hidden = !message;
    }
    async function notifierRefus(message, profil) {
      if (typeof options.notifierRefus !== "function") { montrerMessage(message); return; }
      notificationEnCours = true;
      const inertInitial = racine.inert;
      racine.inert = true;
      try { await options.notifierRefus(String(message), profil); }
      catch { montrerMessage(message); }
      finally {
        racine.inert = inertInitial;
        notificationEnCours = false;
        if (!ferme) carte.focus({preventScroll:true});
      }
    }
    function fermer(valeur) {
      if (ferme) return;
      ferme = true;
      document.removeEventListener("keydown", clavier, true);
      racine.remove();
      if (!integre) {
        html.style.overflow = ancienOverflow;
        corps.style.overflow = ancienOverflowBody;
      }
      dialogueOuvert = false;
      if (precedentFocus instanceof HTMLElement && document.contains(precedentFocus)) precedentFocus.focus({ preventScroll: true });
      resoudre(valeur);
    }
    async function valider() {
      if (ferme || verificationEnCours) return;
      if (!code) { montrerMessage(modeMontant ? "Saisissez un montant." : "Saisissez un code."); return; }
      verificationEnCours = true;
      boutons.forEach(bouton => { bouton.disabled = true; });
      racine.setAttribute("aria-busy", "true");
      montrerMessage("");
      try {
        const message = typeof options.verifier === "function" ? await options.verifier(code) : null;
        if (ferme) return;
        if (message) { await notifierRefus(String(message), "information"); return; }
        fermer(code);
      } catch (erreur) {
        if (!ferme) await notifierRefus(erreur?.message || "Vérification indisponible. Réessayez.", erreur?.information === true ? "information" : "erreur");
      } finally {
        verificationEnCours = false;
        racine.removeAttribute("aria-busy");
        if (!ferme) boutons.forEach(bouton => { bouton.disabled = false; });
      }
    }
    function ajouter(chiffre) {
      if (ferme || verificationEnCours || code.length >= longueurMax) return;
      if (modeMontant && !/^\d{1,3}(?:,\d{0,2})?$/.test(code + chiffre)) return;
      code += chiffre;
      affichage.value = code;
      montrerMessage("");
      if (!modeMontant && ((typeof options.autoValider === "function" && options.autoValider(code) === true) || (typeof options.autoValider !== "function" && code.length === longueurMax))) void valider();
    }
    function effacer() {
      if (ferme || verificationEnCours) return;
      code = code.slice(0, -1);
      affichage.value = code;
      montrerMessage("");
    }
    function clavier(event) {
      if (ferme || notificationEnCours) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (!verificationEnCours || options.bloquerFermeturePendantVerification !== true) fermer(null);
        return;
      }
      if (modeMontant && (/^\d$/.test(event.key) || [",", ".", "Backspace"].includes(event.key))) {
        event.preventDefault(); event.stopPropagation();
        if (event.key === "Backspace") effacer(); else ajouter(event.key === "." ? "," : event.key);
        return;
      }
      // Ne jamais afficher le clavier natif : la saisie utilise les touches de la box.
      if (/^\d$/.test(event.key) || event.key === "Backspace") {
        event.preventDefault(); event.stopPropagation(); return;
      }
      if (event.key === "Tab") {
        const actifs = boutons.filter(bouton => !bouton.disabled);
        if (!actifs.length) { event.preventDefault(); return; }
        const index = actifs.indexOf(document.activeElement);
        if (event.shiftKey && index <= 0) { event.preventDefault(); actifs[actifs.length - 1].focus(); }
        else if (!event.shiftKey && index === actifs.length - 1) { event.preventDefault(); actifs[0].focus(); }
      }
    }

    chiffres.forEach(bouton => bouton.addEventListener("click", () => ajouter(bouton.dataset.lcdpDiginumDigit)));
    boutonEffacer.addEventListener("click", effacer);
    racine.addEventListener("click", event => {
      if (event.target === racine &&
          (!verificationEnCours || options.bloquerFermeturePendantVerification !== true)) fermer(null);
    });
    document.addEventListener("keydown", clavier, true);
    if (!hote.isConnected) {
      fermer(null);
      return resultat;
    }
    hote.appendChild(racine);
    if (!integre) {
      html.style.overflow = "hidden";
      corps.style.overflow = "hidden";
    }
    carte.focus({ preventScroll: true });
    return resultat;
  }

  window.LCDP_diginum = Object.freeze({ ouvrir });
})();

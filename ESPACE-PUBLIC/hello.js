(() => {
  "use strict";

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialiserHello);
  } else {
    initialiserHello();
  }

  function initialiserHello() {
    appliquerRoutesSite(document);

    initialiserBandeauRestreint().catch((erreur) => {
      console.error("Erreur bandeau restreint hello :", erreur);
    });

    initialiserRetourPublic();
    renseignerNextHello();
    initialiserFormulaireAccesPublic();
    initialiserBoutonOffres();
    initialiserFooterHello().catch((erreur) => {
      console.error("Erreur footer hello :", erreur);
    });
    window.LCDP_initialiserCarrouselHello().catch((erreur) => {
      console.error("Erreur carrousel hello :", erreur);
    });
    afficherErreurAccesSiNecessaire();
  }

  function initialiserRetourPublic() {
    const modele = document.getElementById("lcdp-hello-retour-public-modele");
    if (!modele) return;
    const destination = new URL(construireUrlSite("/ESPACE-PUBLIC/accueil-public.html"), window.location.href);
    // Le droit d'accès est vérifié par la passerelle publique, jamais déduit
    // d'un référent, d'un paramètre, d'un cookie lisible ou du dépôt de prévisualisation.
    if (window.location.origin !== "https://lacleduparc.fr" ||
        destination.origin !== window.location.origin) return;

    let verification = null;
    let lien = null;
    function masquer() {
      verification?.abort();
      verification = null;
      lien?.remove();
      lien = null;
    }
    async function verifier() {
      masquer();
      const controle = new AbortController();
      verification = controle;
      try {
        const reponse = await fetch(destination.href, {
          credentials: "same-origin", cache: "no-store",
          redirect: "error", signal: controle.signal
        });
        if (!reponse.ok || reponse.url !== destination.href ||
            !reponse.headers.get("content-type")?.includes("text/html")) return;
        const html = await reponse.text();
        if (verification !== controle || controle.signal.aborted ||
            !html.includes('data-lcdp-affichage-legal="nav-accueil-public"')) return;
        const nouveauLien = modele.content.firstElementChild.cloneNode(true);
        nouveauLien.href = destination.href;
        modele.after(nouveauLien);
        lien = nouveauLien;
      } catch {
        // Redirection vers Hello, refus ou indisponibilité : aucun lien.
      } finally {
        if (verification === controle) verification = null;
      }
    }
    window.addEventListener("pagehide", masquer);
    window.addEventListener("pageshow", event => { if (event.persisted) verifier(); });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") verifier();
    });
    verifier();
  }

  async function initialiserBandeauRestreint() {
    const slot = document.getElementById("lcdp-bandeau-slot");

    if (!slot) {
      return;
    }

    slot.innerHTML = "";

    const fragment = await chargerFragmentSite("/ESPACE-PUBLIC/box-bandeau-nav-public.html");
    slot.appendChild(fragment);

    configurerBandeauRestreint(slot);
    appliquerRoutesSite(slot);
  }

  function configurerBandeauRestreint(slot) {
    const lien = slot.querySelector(".lcdp-box-bandeau-nav__logo-link");
    const libelle = slot.querySelector("[data-lcdp-bandeau-nav-label], .lcdp-box-bandeau-nav__space-label");
    const burgerSlot = slot.querySelector("[data-lcdp-burger-slot], .lcdp-box-bandeau-nav__burger-slot");

    if (lien) {
      lien.setAttribute("href", construireUrlSite("/ESPACE-PUBLIC/hello.html"));
      lien.setAttribute("data-site-href", "/ESPACE-PUBLIC/hello.html");
      lien.setAttribute("aria-label", "Accueil restreint La Clé du Parc");
    }

    if (libelle) {
      libelle.textContent = "";
      libelle.classList.add("lcdp-bandeau-restreint-label");

      const titre = document.createElement("span");
      titre.className = "lcdp-bandeau-restreint-title";
      titre.textContent = "La Clé du Parc";

      const sousTitre = document.createElement("span");
      sousTitre.className = "lcdp-bandeau-restreint-subtitle";
      sousTitre.textContent = "Accès restreint";

      libelle.appendChild(titre);
      libelle.appendChild(sousTitre);
    }

    if (burgerSlot && burgerSlot.parentNode) {
      burgerSlot.parentNode.removeChild(burgerSlot);
    }
  }

  async function initialiserFooterHello() {
    const slot = document.getElementById("lcdp-footer-slot");

    if (!slot) {
      return;
    }

    slot.innerHTML = "";

    const fragment = await chargerFragmentSite("/OBJET/HTMLBASE/02-footer.html");
    // Hello ne doit pas exposer de lien vers la FAQ publique, même via un clic droit.
    const lienProtection = fragment.querySelector(".lcdp-box-footer__protection");
    if (lienProtection) {
      const bouton = document.createElement("button");
      bouton.type = "button";
      bouton.className = lienProtection.className;
      bouton.textContent = lienProtection.textContent;
      bouton.setAttribute("aria-haspopup", "dialog");
      bouton.addEventListener("click", () => {
        window.LCDP_DOCUMENTS_LEGAUX?.ouvrirProtectionMineurs().catch(erreur => {
          console.error("Erreur protection des mineurs Hello :", erreur);
        });
      });
      lienProtection.replaceWith(bouton);
    }
    slot.appendChild(fragment);
    appliquerRoutesSite(slot);
  }

  function renseignerNextHello() {
    const champNext = document.getElementById("hello-next");

    if (!champNext) {
      return;
    }

    const params = new URLSearchParams(window.location.search);
    champNext.value = normaliserNext(params.get("next"));
  }

  function normaliserNext(value) {
    const texte = String(value || "").trim();

    if (!texte || !texte.startsWith("/") || texte.startsWith("//")) {
      return "/";
    }

    if (texte.startsWith("/ESPACE-PUBLIC/hello.html")) {
      return "/";
    }

    return texte;
  }

  function initialiserFormulaireAccesPublic() {
    const formulaire = document.getElementById("formulaire-acces-public");
    const champEmail = document.getElementById("emailmembre");
    const champMotDePasse = document.getElementById("password");
    const caseAfficherMotDePasse = document.getElementById("afficher-password");

    if (caseAfficherMotDePasse && champMotDePasse) {
      caseAfficherMotDePasse.addEventListener("change", () => {
        champMotDePasse.type = caseAfficherMotDePasse.checked ? "text" : "password";
      });
    }

    if (!formulaire || !champEmail || !champMotDePasse) {
      return;
    }

    formulaire.setAttribute("action", construireUrlSite("/__lcdp-public-login"));

    formulaire.addEventListener("submit", (event) => {
      const email = String(champEmail.value || "").trim().toLowerCase();
      const motDePasse = String(champMotDePasse.value || "").trim();

      if (!email || !emailValidePourAccesPublic(email)) {
        event.preventDefault();
        afficherAlerte("E-mail invalide", "Veuillez renseigner une adresse e-mail valide.").catch((erreur) => {
          console.error("Erreur alerte email hello :", erreur);
        });
        champEmail.focus();
        return;
      }

      if (!motDePasse) {
        event.preventDefault();
        afficherAlerte("Champ manquant", "Veuillez renseigner le mot de passe d'accès.").catch((erreur) => {
          console.error("Erreur alerte mot de passe hello :", erreur);
        });
        champMotDePasse.focus();
      }
    });
  }

  function initialiserBoutonOffres() {
    // Hello reste une page d'accès restreint : aucun lien vers les offres réservées.
    const offres = [
      {
        id: "lcdp-hello-offres",
        message: "Vous devez vous connecter à votre compte membre pour consulter nos offres."
      },
      {
        id: "lcdp-hello-contrat-parc",
        message: "Vous devez être connecté à votre compte Parc pour consulter le contrat Parc.",
        contact: true
      },
      {
        id: "lcdp-hello-offres-coach",
        message: "Vous devez vous connecter à votre compte Coach pour consulter nos offres Coach.",
        contact: true
      }
    ];
    let ouvertureEnCours = false;
    offres.forEach(offre => {
      const bouton = document.getElementById(offre.id);
      if (!bouton) return;
      // Réutiliser le lien de contact déjà présent dans le même bloc éditorial.
      const lienContact = offre.contact ? bouton.closest("section")?.querySelector("a[data-site-href]") : null;
      if (offre.contact && !lienContact) {
        console.error("Lien de contact Hello introuvable :", offre.id);
      }
      bouton.addEventListener("click", async () => {
        if (ouvertureEnCours || document.getElementById("lcdp-lightbox-slot")?.children.length) return;
        ouvertureEnCours = true;
        try {
          const options = offre.contact
            ? { connexion: true, libelleConfirmation: "Contact", actionConfirmation: () => lienContact?.click() }
            : { connexion: true };
          await afficherAlerte("Connexion nécessaire", offre.message, options);
        } finally {
          ouvertureEnCours = false;
          if (document.activeElement === document.body && bouton.isConnected) bouton.focus();
        }
      });
    });
  }

  function afficherErreurAccesSiNecessaire() {
    const params = new URLSearchParams(window.location.search);
    const erreurAccesPublic = String(params.get("erreur") || "").trim();

    if (!erreurAccesPublic) {
      return;
    }

    window.addEventListener("load", () => {
      const messages = {
        email: {
          titre: "E-mail invalide",
          message: "Veuillez renseigner une adresse e-mail valide."
        },
        password_empty: {
          titre: "Champ manquant",
          message: "Veuillez renseigner le mot de passe d'accès."
        },
        password: {
          titre: "Mot de passe incorrect",
          message: "Le mot de passe saisi est incorrect."
        },
        base: {
          titre: "Erreur",
          message: "L'accès n'a pas pu être enregistré. Veuillez réessayer."
        }
      };

      const erreur = messages[erreurAccesPublic];

      if (erreur) {
        afficherAlerte(erreur.titre, erreur.message).catch((erreurAlerte) => {
          console.error("Erreur alerte accès hello :", erreurAlerte);
        });
      }

      const champEmail = document.getElementById("emailmembre");
      const champMotDePasse = document.getElementById("password");

      if ((erreurAccesPublic === "email" || erreurAccesPublic === "base") && champEmail) {
        champEmail.focus();
      }

      if ((erreurAccesPublic === "password" || erreurAccesPublic === "password_empty") && champMotDePasse) {
        champMotDePasse.focus();
      }
    });
  }

  async function afficherAlerte(titre, message, { connexion = false, libelleConfirmation = "Mon compte", actionConfirmation = null } = {}) {
    const slot = document.getElementById("lcdp-lightbox-slot");
    const texte = titre ? titre + "\n\n" + message : message;

    if (!slot) {
      window.alert(texte);
      return;
    }

    const focusInitial = document.activeElement;
    try {
      const chemin = connexion ? "/HTMLBASE/02-dialogue-information-choix.html" : "/HTMLBASE/02-dialogue-reference-erreur.html";
      const fragment = await chargerFragmentObjet(chemin);
      if (connexion && slot.children.length) return;
      slot.replaceChildren(fragment);
      const dialogue = slot.querySelector(connexion ? '[data-lcdp-dialogue-reference="information-actions"]' : '[data-lcdp-dialogue-reference="erreur"]');
      const titreElement = slot.querySelector("[data-lcdp-dialogue-titre]");
      const messageElement = slot.querySelector("[data-lcdp-dialogue-message]");
      const fermerBouton = slot.querySelector(connexion ? '[data-lcdp-dialogue-action="annuler"]' : '[data-lcdp-dialogue-action="fermer"]');
      const confirmer = connexion ? slot.querySelector('[data-lcdp-dialogue-action="confirmer"]') : null;
      if (!dialogue || !titreElement || !messageElement || !fermerBouton || (connexion && !confirmer)) {
        throw new Error("Structure du dialogue incomplète.");
      }
      titreElement.textContent = titre || "Erreur";
      messageElement.textContent = message || "";
      fermerBouton.textContent = connexion ? "Annuler" : "Fermer";
      if (confirmer) confirmer.textContent = libelleConfirmation;

      await new Promise(resolve => {
        let termine = false;
        const fermer = () => {
          if (termine) return;
          termine = true;
          document.removeEventListener("keydown", gererClavier);
          slot.replaceChildren();
          if (focusInitial?.isConnected && typeof focusInitial.focus === "function") focusInitial.focus();
          resolve();
        };
        const gererClavier = event => {
          if (event.key === "Escape") {
            event.preventDefault();
            fermer();
          } else if (connexion && event.key === "Tab") {
            event.preventDefault();
            const elements = [fermerBouton, confirmer];
            const index = elements.indexOf(document.activeElement);
            elements[index < 0 ? (event.shiftKey ? elements.length - 1 : 0) : (index + (event.shiftKey ? -1 : 1) + elements.length) % elements.length].focus();
          }
        };
        fermerBouton.addEventListener("click", fermer, { once: true });
        confirmer?.addEventListener("click", () => {
          fermer();
          if (actionConfirmation) actionConfirmation();
          else window.location.assign(construireUrlSite("/ESPACE-PUBLIC/connexion-membre.html?source=hello"));
        }, { once: true });
        dialogue.addEventListener("click", event => {
          if (event.target === dialogue) fermer();
        });
        document.addEventListener("keydown", gererClavier);
        dialogue.tabIndex=-1;dialogue.focus({preventScroll:true});
      });
    } catch (erreur) {
      slot.replaceChildren();
      console.error("Erreur alerte hello :", erreur);
      window.alert(texte);
    }
  }

  // Le manifeste et les images sont publiés ensemble dans LCDP_public.
  function emailValidePourAccesPublic(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
  }

  async function chargerFragmentSite(chemin) {
    const reponse = await fetch(construireUrlSite(chemin), {
      method: "GET",
      credentials: "same-origin",
      cache: "no-cache"
    });

    if (!reponse.ok) {
      throw new Error("Fragment introuvable : " + chemin);
    }

    const html = await reponse.text();
    const template = document.createElement("template");
    template.innerHTML = html.trim();

    return template.content.cloneNode(true);
  }

  async function chargerFragmentObjet(chemin) {
    const reponse = await fetch(construireUrlObjet(chemin), {
      method: "GET",
      credentials: "same-origin",
      cache: "force-cache"
    });

    if (!reponse.ok) {
      throw new Error("Fragment objet introuvable : " + chemin);
    }

    const html = await reponse.text();
    const template = document.createElement("template");
    template.innerHTML = html.trim();

    return template.content.cloneNode(true);
  }

  function appliquerRoutesSite(racine) {
    const zone = racine || document;

    zone.querySelectorAll("[data-site-href]").forEach((element) => {
      element.setAttribute("href", construireUrlSite(element.getAttribute("data-site-href")));
    });

    zone.querySelectorAll("[data-site-src]").forEach((element) => {
      element.setAttribute("src", construireUrlSite(element.getAttribute("data-site-src")));
    });

    zone.querySelectorAll("a[href^='/']").forEach((element) => {
      element.setAttribute("href", construireUrlSite(element.getAttribute("href")));
    });

    zone.querySelectorAll("img[src^='/']").forEach((element) => {
      element.setAttribute("src", construireUrlSite(element.getAttribute("src")));
    });
  }

  function construireUrlSite(chemin) {
    const valeur = String(chemin || "");

    if (urlTechniqueOuAbsolue(valeur)) {
      return valeur;
    }

    const config = window.SITE_CONFIG || {};

    if (typeof config.publicUrl === "function") {
      return config.publicUrl(valeur);
    }

    const base = nettoyerBaseUrl(
      config.publicBaseUrl ||
      config.PUBLIC_BASE ||
      window.SITE_BASE ||
      ""
    );

    if (base) {
      return base + "/" + valeur.replace(/^\/+/, "");
    }

    return valeur.startsWith("/") ? ".." + valeur : valeur;
  }

  function construireUrlObjet(chemin) {
    const valeur = String(chemin || "");

    if (urlTechniqueOuAbsolue(valeur)) {
      return valeur;
    }

    const config = window.SITE_CONFIG || {};

    if (typeof config.objetUrl === "function") {
      return config.objetUrl(valeur);
    }

    const objetBase = nettoyerBaseUrl(
      config.objetBaseUrl ||
      config.OBJET_BASE ||
      ""
    );

    const cheminNettoye = valeur
      .replace(/^\/+/, "")
      .replace(/^OBJET\/+/, "");

    if (objetBase) {
      return objetBase + "/" + cheminNettoye;
    }

    return "../OBJET/" + cheminNettoye;
  }

  function urlTechniqueOuAbsolue(value) {
    return (
      !value ||
      value.startsWith("#") ||
      value.startsWith("mailto:") ||
      value.startsWith("tel:") ||
      value.startsWith("http://") ||
      value.startsWith("https://") ||
      value.startsWith("data:")
    );
  }

  function nettoyerBaseUrl(value) {
    return String(value || "").replace(/\/+$/, "");
  }
})();

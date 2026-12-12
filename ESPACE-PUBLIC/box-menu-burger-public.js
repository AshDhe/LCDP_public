(() => {
  "use strict";

  let initialisationEnCours = null;
  let modeleBurgerAttente = null;

  const siteBase = (
    window.SITE_BASE ||
    window.SITE_CONFIG?.publicBaseUrl ||
    window.SITE_CONFIG?.siteBase ||
    ""
  ).replace(/\/$/, "");

  const comptesPublics = {
    membre: {
      label: "Espace MEMBRE",
      icone: "👤",
      cheminConnexion: "/ESPACE-PUBLIC/connexion-membre.html?source=menu-mon-compte"
    },
    parc: {
      label: "Espace PARC",
      icone: "🌳",
      cheminConnexion: "/ESPACE-PUBLIC/connexion-parc.html?source=menu-mon-compte"
    },
    coach: {
      label: "Espace COACH",
      icone: "👟",
      cheminConnexion: "/ESPACE-PUBLIC/connexion-coach.html?source=menu-mon-compte"
    }
  };

  function construireUrlSite(chemin) {
    if (!chemin) return chemin;

    if (
      chemin.startsWith("#") ||
      chemin.startsWith("mailto:") ||
      chemin.startsWith("tel:") ||
      chemin.startsWith("http://") ||
      chemin.startsWith("https://") ||
      chemin.startsWith("data:")
    ) {
      return chemin;
    }

    if (siteBase) {
      return chemin.startsWith("/")
        ? siteBase + chemin
        : siteBase + "/" + chemin.replace(/^\.\//, "");
    }

    return chemin.startsWith("/") ? ".." + chemin : chemin;
  }

  function obtenirWorkerUserRouteurUrl() {
    const config = window.SITE_CONFIG || {};

    if (config.workerUserRouteurUrl) {
      return config.workerUserRouteurUrl;
    }

    if (config.WORKER_USER_ROUTEUR_URL) {
      return config.WORKER_USER_ROUTEUR_URL;
    }

    if (typeof config.apiUrl === "function") {
      return config.apiUrl("user-routeur-api");
    }

    return "https://user-routeur-api.lacleduparc.fr";
  }

  // Le Worker vérifie la session côté serveur : un cookie de présence seul
  // ne donne jamais droit à l'affichage du menu membre.
  function obtenirWorkerIndexMembreUrl() {
    const config = window.SITE_CONFIG || {};
    return String(
      config.workerIndexMembreUrl ||
      config.WORKER_INDEX_MEMBRE_URL ||
      config.W_INDEX_MEMBRE_URL ||
      (typeof config.apiUrl === "function" ? config.apiUrl("index-membre-api") : "") ||
      "https://index-membre-api.lacleduparc.fr"
    ).replace(/\/+$/, "");
  }

  async function obtenirSessionMembreActive() {
    const reponse = await fetch(obtenirWorkerIndexMembreUrl() + "/index", {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers: { "Accept": "application/json" }
    });
    const donnees = await reponse.json().catch(() => null);
    if (reponse.ok && donnees?.success === true && donnees?.connected === true) return donnees;
    if ((reponse.status === 401 && donnees?.connected === false) ||
        (reponse.ok && donnees?.success === true && donnees?.connected === false)) return null;
    // Une panne de l’API ne constitue pas une preuve d’absence de session.
    throw new Error("Impossible de vérifier la session membre.");
  }

  function construireUrlMembre(chemin) {
    const config = window.SITE_CONFIG || {};
    if (typeof window.LCDP_urlMembre === "function") {
      return window.LCDP_urlMembre(chemin);
    }
    if (typeof config.membreUrl === "function") {
      return config.membreUrl(chemin);
    }
    const base = String(
      config.membreBaseUrl || config.MEMBRE_BASE ||
      (["ashdhe.github.io", "huguespavret.github.io"].includes(window.location.hostname)
        ? "https://" + window.location.hostname + "/LCDP_membre"
        : "https://membre.lacleduparc.fr")
    ).replace(/\/+$/, "");
    return base + chemin;
  }

  function construireUrlScriptMenuMembre() {
    return construireUrlMembre("/ESPACE-MEMBRE/box-menu-burger-membre.js");
  }

  let chargementScriptMenuMembre = null;
  function assurerScriptMenuMembre() {
    if (chargementScriptMenuMembre) return chargementScriptMenuMembre;
    chargementScriptMenuMembre = (async () => {
      // Le menu membre peut vivre dans une page publique : charger sa dépendance
      // commune, jamais le config.js membre (qui initialise la session membre).
      if (!window.LCDP_CSS_PROPRIETAIRES) {
        await new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src = construireUrlSite("/OBJET/JSBASE/chargement-css-proprietaires.js");
          script.onload = () => window.LCDP_CSS_PROPRIETAIRES
            ? resolve()
            : (script.remove(), reject(new Error("Chargeur CSS commun non initialisé.")));
          script.onerror = () => { script.remove(); reject(new Error("Chargeur CSS commun indisponible.")); };
          document.head.appendChild(script);
        });
      }
      if (typeof window.LCDP_chargerCssDialogueUneFois !== "function" ||
          typeof window.LCDP_chargerCssProprietaireUneFois !== "function") {
        throw new Error("Fonctions CSS communes indisponibles.");
      }
      if (typeof window.LCDP_initialiserMenuBurgerMembre === "function") return;
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = construireUrlScriptMenuMembre();
        script.onload = () => typeof window.LCDP_initialiserMenuBurgerMembre === "function"
          ? resolve()
          : (script.remove(), reject(new Error("Initialisation du menu membre introuvable.")));
        script.onerror = () => { script.remove(); reject(new Error("Script du menu membre introuvable.")); };
        document.body.appendChild(script);
      });
    })().catch((erreur) => {
      chargementScriptMenuMembre = null;
      throw erreur;
    });
    return chargementScriptMenuMembre;
  }

  async function essayerInitialiserMenuMembre(slot) {
    // Un retour de déconnexion est une demande explicite d'accueil public.
    // Les autres sessions restent indépendantes et accessibles par le choix de compte.
    const retourDeconnexion = new URLSearchParams(window.location.search).get("deconnexion");
    if (document.body.classList.contains("public-home") &&
        ["membre", "parc", "coach"].includes(retourDeconnexion)) return false;
    const etat = await obtenirSessionMembreActive();
    if (!etat) return false;
    const accueilMembre = construireUrlMembre("/ESPACE-MEMBRE/accueil-membre.html");
    if (document.body.classList.contains("public-home")) {
      window.location.replace(accueilMembre);
      return true;
    }
    try {
      await assurerScriptMenuMembre();
      await window.LCDP_initialiserMenuBurgerMembre({
        etatMembre: {
          abonne: etat.abonne === true,
          abonnementSuspendu: etat.abonnementSuspendu === true || etat.suspendu === true,
          paiementSuspension: etat.paiementSuspension || null,
          statutabo: etat.statutabo || "",
          fin: etat.abonnementEnCours?.fin || "",
          statuda: etat.statuda,
          dateda: etat.dateda || null,
          datenext: etat.datenext || null
        }
      });
      const logo = slot.closest("[data-lcdp-box-bandeau-nav]")?.querySelector(".lcdp-box-bandeau-nav__logo-link");
      if (logo) logo.href = accueilMembre;
      slot.dataset.lcdpBurgerType = "membre";
      slot.dataset.lcdpBurgerInitialise = "true";
      return true;
    } catch (erreur) {
      console.error("Menu membre indisponible sur la page publique :", erreur);
      slot.replaceChildren(modeleBurgerAttente.cloneNode(true));
      throw erreur;
    }
  }

  async function chargerFragment(chemin) {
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

  function chargerCssUneFois(chemin) {
    const href = construireUrlSite(chemin);
    const hrefComplet = new URL(href, window.location.href).href;

    const existe = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
      .some((link) => link.href === hrefComplet);

    if (existe) {
      return;
    }

    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    document.head.appendChild(link);
  }

  function assurerLightboxSlot() {
    let slot = document.getElementById("lcdp-lightbox-slot");

    if (slot) {
      return slot;
    }

    slot = document.createElement("div");
    slot.id = "lcdp-lightbox-slot";
    (document.querySelector(".lcdp-app-wrapper") || document.querySelector(".lcdp-site-page")).appendChild(slot);

    return slot;
  }

  function ouvrirMenu(boutonBurger, navBurger) {
    boutonBurger.setAttribute("aria-expanded", "true");
    navBurger.hidden = false;
    navBurger.removeAttribute("hidden");
  }

  function fermerMenu(boutonBurger, navBurger) {
    boutonBurger.setAttribute("aria-expanded", "false");
    navBurger.hidden = true;
    navBurger.setAttribute("hidden", "");
  }

  function basculerMenu(boutonBurger, navBurger) {
    const ouvert = boutonBurger.getAttribute("aria-expanded") === "true";

    if (ouvert) {
      fermerMenu(boutonBurger, navBurger);
      return;
    }

    ouvrirMenu(boutonBurger, navBurger);
  }

  function fermerDialogue(slot) {
    slot.innerHTML = "";
  }

  function construireUrlConnexion(compte) {
    const configuration = comptesPublics[compte];

    if (!configuration) {
      return construireUrlSite("/ESPACE-PUBLIC/connexion-membre.html?source=menu-mon-compte");
    }

    return construireUrlSite(configuration.cheminConnexion);
  }

  async function redirigerCompte(compte) {
    const workerUrl = obtenirWorkerUserRouteurUrl();

    if (!workerUrl) {
      window.location.href = construireUrlConnexion(compte);
      return;
    }

    try {
      const reponse = await fetch(workerUrl, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ compte })
      });

      if (!reponse.ok) {
        throw new Error("Routeur utilisateur indisponible.");
      }

      const data = await reponse.json().catch(() => null);

      if (data && data.redirectUrl) {
        window.location.href = window.SITE_CONFIG?.normaliserRedirectionCompte?.(data.redirectUrl) || data.redirectUrl;
        return;
      }

      window.location.href = construireUrlConnexion(compte);

    } catch (erreur) {
      console.error("Erreur routeur utilisateur :", erreur);
      window.location.href = construireUrlConnexion(compte);
    }
  }

  async function ouvrirDialogueMonComptePublic() {
    const slot = assurerLightboxSlot();
    const focusInitial = document.activeElement;
    slot.replaceChildren(await chargerFragment("/OBJET/HTMLBASE/02-dialogue-choix-compte.html"));
    const dialogue = slot.querySelector("[data-lcdp-box-dialogue-bouton][data-lcdp-connexion]");
    const titre = slot.querySelector("[data-lcdp-dialogue-title]");
    const texte = slot.querySelector("[data-lcdp-dialogue-text]");
    const fermerBouton = slot.querySelector("[data-lcdp-dialogue-close]");
    const choix = [...slot.querySelectorAll("[data-lcdp-choix-compte]")];
    if (!dialogue || !titre || !texte || !fermerBouton || choix.length !== 3 ||
        choix.some(b => !Object.hasOwn(comptesPublics,b.dataset.lcdpChoixCompte))) {
      slot.replaceChildren();
      throw new Error("Structure de dialogue Mon compte incomplète.");
    }
    titre.textContent = "Connexion";
    texte.textContent = "Connexion à un compte";
    let termine = false;
    function fermer() {
      if (termine) return false;
      termine = true;
      document.removeEventListener("keydown", clavier);
      fermerDialogue(slot);
      if (focusInitial?.isConnected) focusInitial.focus({preventScroll:true});
      return true;
    }
    function clavier(e) {
      if (e.key === "Escape") {e.preventDefault(); fermer();}
      else if (e.key === "Tab") {
        const boutons = [fermerBouton,...choix];
        const i = boutons.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) {e.preventDefault(); boutons.at(-1).focus();}
        else if (!e.shiftKey && (i < 0 || i === boutons.length-1)) {e.preventDefault(); boutons[0].focus();}
      }
    }
    fermerBouton.addEventListener("click", fermer);
    dialogue.addEventListener("click", e => {if(e.target===dialogue) fermer();});
    choix.forEach(b => b.addEventListener("click", () => {if(fermer()) redirigerCompte(b.dataset.lcdpChoixCompte);}));
    document.addEventListener("keydown", clavier);
    choix[0].focus({preventScroll:true});
  }

  // Charger le composant commun uniquement à la demande, sans changer de page.
  async function ouvrirGalerieDepuisMenu(focus) {
    if (typeof window.LCDP_BANDEAU_IMAGE?.ouvrirGalerie !== "function") {
      if (!window.LCDP_chargementGalerieCommune) {
        window.LCDP_chargementGalerieCommune = new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src = window.SITE_CONFIG.objetUrl("/JSBASE/bandeau-image.js");
          script.onload = () => typeof window.LCDP_BANDEAU_IMAGE?.ouvrirGalerie === "function"
            ? resolve() : reject(new Error("Galerie indisponible."));
          script.onerror = () => { script.remove(); reject(new Error("Galerie indisponible.")); };
          document.head.appendChild(script);
        }).catch(error => { delete window.LCDP_chargementGalerieCommune; throw error; });
      }
      await window.LCDP_chargementGalerieCommune;
    }
    await window.LCDP_BANDEAU_IMAGE.ouvrirGalerie(focus);
  }

  function creerLienMenu(item, boutonBurger, navBurger) {
    if (item.action === "galerie") {
      const bouton = document.createElement("button");
      bouton.type = "button";
      bouton.className = "lcdp-box-menu-burger__button-link";
      bouton.textContent = item.label;
      bouton.setAttribute("aria-haspopup", "dialog");
      bouton.addEventListener("click", () => {
        fermerMenu(boutonBurger, navBurger);
        boutonBurger.focus({ preventScroll: true });
        ouvrirGalerieDepuisMenu(boutonBurger).catch(error => {
          console.error("Galerie indisponible :", error);
          window.alert("La galerie est momentanément indisponible.");
        });
      });
      return bouton;
    }

    if (item.action === "mon-compte") {
      const bouton = document.createElement("button");
      bouton.type = "button";
      bouton.className = "lcdp-box-menu-burger__button-link";
      bouton.textContent = item.label;

      bouton.addEventListener("click", () => {
        fermerMenu(boutonBurger, navBurger);
        ouvrirDialogueMonComptePublic().catch((erreur) => {
          console.error("Erreur dialogue Mon compte :", erreur);
          window.location.href = construireUrlConnexion("membre");
        });
      });

      return bouton;
    }

    const lien = document.createElement("a");
    lien.className = "lcdp-box-menu-burger__link";
    if (item.label === "Boutique club") lien.classList.add("lcdp-box-menu-burger__link--boutique");
    lien.textContent = item.label;
    lien.href = construireUrlSite(item.href);

    lien.addEventListener("click", () => {
      fermerMenu(boutonBurger, navBurger);
    });

    return lien;
  }

  async function initialiserMenuBurgerPublic() {
    const slot = document.querySelector("[data-lcdp-burger-slot]");

    if (!slot) {
      return;
    }

    if (slot.dataset.lcdpBurgerInitialise === "true") {
      return;
    }

    if (initialisationEnCours) {
      return initialisationEnCours;
    }

    initialisationEnCours = (async () => {
      // Le pictogramme du bandeau est déjà visible, mais inactif tant que la session
      // n’est pas vérifiée. Aucun lien membre ou public n’est exposé prématurément.
      const attente = slot.querySelector("[data-lcdp-burger-attente]");
      if (attente) {
        modeleBurgerAttente = attente.cloneNode(true);
      } else if (modeleBurgerAttente) {
        // Restauration depuis le cache de navigation : neutraliser l’ancien menu.
        slot.replaceChildren(modeleBurgerAttente.cloneNode(true));
      } else {
        throw new Error("Structure du burger dans le bandeau public absente.");
      }
      if (await essayerInitialiserMenuMembre(slot)) return;
      const logo = slot.closest("[data-lcdp-box-bandeau-nav]")?.querySelector(".lcdp-box-bandeau-nav__logo-link");
      if (logo) logo.href = construireUrlSite("/ESPACE-PUBLIC/accueil-public.html");

      const boutonBurger = slot.querySelector("[data-lcdp-burger-button]");
      const navBurger = slot.querySelector("[data-lcdp-burger-nav]");
      const listeBurger = slot.querySelector("[data-lcdp-burger-list]");

      if (!boutonBurger || !navBurger || !listeBurger) {
        throw new Error("Structure du menu burger générique incomplète.");
      }

      fermerMenu(boutonBurger, navBurger);

      const liensPublics = [
        {
          label: "Accueil La Clé du Parc",
          roleGraphique: "accueil",
          href: "/ESPACE-PUBLIC/accueil-public.html"
        },
        {
          label: "Connexion",
          roleGraphique: "compte",
          action: "mon-compte"
        },
        {
          label: "L’association",
          href: "/ESPACE-PUBLIC/association.html"
        },
        {
          label: "Actualité",
          href: "/ESPACE-PUBLIC/actualite.html"
        },
        {
          label: "Être invité(e)",
          href: "/ESPACE-PUBLIC/inscription.html"
        },
        {
          label: "Galerie",
          action: "galerie"
        },
        {
          label: "Témoignages",
          href: "/ESPACE-PUBLIC/temoignages.html"
        },
        {
          label: "FAQ",
          roleGraphique: "faq",
          href: "/ESPACE-PUBLIC/FAQ-public.html"
        },
        {
          label: "Bénévolat",
          href: "/ESPACE-PUBLIC/benevolat.html"
        },
        {
          label: "Membre bienfaiteur",
          href: "/ESPACE-PUBLIC/membre-bienfaiteur.html"
        },
        {
          label: "Boutique club",
          href: "/ESPACE-PUBLIC/boutique.html"
        }
      ];

      listeBurger.innerHTML = "";

      liensPublics.forEach((item) => {
        const element = creerLienMenu(item, boutonBurger, navBurger);
        element.dataset.lcdpMenuRole = item.roleGraphique || "standard";
        listeBurger.appendChild(element);
      });

      boutonBurger.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        basculerMenu(boutonBurger, navBurger);
      });

      navBurger.addEventListener("click", (event) => {
        event.stopPropagation();
      });

      document.addEventListener("click", (event) => {
        if (!slot.contains(event.target)) {
          fermerMenu(boutonBurger, navBurger);
        }
      });

      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          fermerMenu(boutonBurger, navBurger);
        }
      });

      const racine = slot.querySelector("[data-lcdp-box-menu-burger]");
      racine?.removeAttribute("data-lcdp-burger-attente");
      racine?.removeAttribute("aria-busy");
      boutonBurger.setAttribute("aria-label", "Ouvrir le menu");
      boutonBurger.disabled = false;
      slot.dataset.lcdpBurgerType = "public";
      slot.dataset.lcdpBurgerInitialise = "true";
    })();

    try {
      await initialisationEnCours;
    } finally {
      initialisationEnCours = null;
    }
  }

  window.LCDP_initialiserMenuBurgerPublic = initialiserMenuBurgerPublic;
  window.LCDP_ouvrirDialogueMonCompte = ouvrirDialogueMonComptePublic;

  document.addEventListener("lcdp:ouvrir-dialogue-mon-compte", () => {
    ouvrirDialogueMonComptePublic().catch(console.error);
  });

  // Une page restaurée depuis le cache de navigation doit revérifier la session.
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    const slot = document.querySelector("[data-lcdp-burger-slot]");
    if (!slot) return;
    delete slot.dataset.lcdpBurgerInitialise;
    delete slot.dataset.lcdpBurgerType;
    initialiserMenuBurgerPublic().catch(console.error);
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      initialiserMenuBurgerPublic().catch(console.error);
    });
  } else {
    initialiserMenuBurgerPublic().catch(console.error);
  }
})();

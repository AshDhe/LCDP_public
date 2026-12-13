(() => {
  "use strict";

  const siteBase = (
    window.SITE_BASE ||
    window.SITE_CONFIG?.publicBaseUrl ||
    window.SITE_CONFIG?.siteBase ||
    ""
  ).replace(/\/$/, "");

  const config = window.SITE_CONFIG || {};
  const MODE_USAGE_PUBLIC =
    "consultation-publique";
  const MODE_USAGE_MEMBRE =
    "reservation-membre";
  const MODE_USAGE_ADMIN =
    "consultation-admin";
  const MESSAGE_PLANIFICATION_PUBLIQUE =
    "Connectez-vous à votre espace membre pour consulter le planning du parc.";
  const dossierImagesParc = "/IMAG/PARC";
  const clesPlagesPlanning = [
    "plage1",
    "plage2",
    "plage3",
    "plage4",
    "plage5"
  ];
  const endpointNouvelleDateMembre = String(
    config.workerNouvelleDateMembreUrl ||
    config.WORKER_NOUVELLE_DATE_MEMBRE_URL ||
    (typeof config.apiUrl === "function"
      ? config.apiUrl("nouvelle-date-membre-api")
      : "")
  ).replace(/\/$/, "");

  // Service indépendant : seules les données de présentation transitent par ce Worker.
  const endpointFicheParc = String(
    config.workerFicheParcUrl ||
    config.WORKER_FICHE_PARC_URL ||
    (typeof config.apiUrl === "function"
      ? config.apiUrl("fiche-parc-api")
      : "")
  ).replace(/\/$/, "");

  // Lecture publique des textes associes aux photographies des parcs publies.
  const endpointPhotoEditorialParc = String(
    config.workerParcAdminUrl ||
    config.WORKER_PARC_ADMIN_URL ||
    (typeof config.apiUrl === "function"
      ? config.apiUrl("parc-admin-api")
      : "")
  ).replace(/\/$/, "");
  const cachePhotoEditorialParc = new Map();

  const endpointPlanningParc = String(
    config.workerPlanningParcUrl ||
    config.WORKER_PLANNING_PARC_URL ||
    (typeof config.apiUrl === "function"
      ? config.apiUrl("planning-parc-api")
      : "")
  ).replace(/\/$/, "");

  const endpointFluxm = String(
    config.workerFluxmUrl ||
    config.WORKER_FLUXM_URL ||
    (typeof config.apiUrl === "function"
      ? config.apiUrl("fluxm-api")
      : "")
  ).replace(/\/$/, "");

  const endpointPartagePages = String(
    config.workerPartagePagesUrl ||
    config.WORKER_PARTAGE_PAGES_URL ||
    config.workerPartagePageUrl ||
    config.WORKER_PARTAGE_PAGE_URL ||
    (typeof config.apiUrl === "function"
      ? config.apiUrl("partage-pages-api")
      : "")
  ).replace(/\/$/, "");

  const pageConnexionMembre = construireUrlSite(
    "/ESPACE-PUBLIC/connexion-membre.html"
  );

  let pageInitialisee = false;
  let promesseAlertePublique = null;
  let parcActif = null;
  let accesPublic = null;
  const parametresPartage = new URLSearchParams(window.location.search);
  // Le contexte Parc demande une autorisation serveur distincte, sans repli sur le partage.
  const consultationParc = document.documentElement.dataset.lcdpEspace === "public" &&
    /\/ESPACE-PUBLIC\/fiche-parc\.html$/.test(window.location.pathname) &&
    parametresPartage.get("contexte") === "parc";
  const tokenPartage = consultationParc ? "" : nettoyerTexte(parametresPartage.get("token"));
  const contextePartage = consultationParc ? "" : nettoyerTexte(parametresPartage.get("ctx"));
  const vuePartage = nettoyerTexte(parametresPartage.get("vue")).toLowerCase();
  const sessionPartage = consultationParc ? "" : initialiserSessionPartageNavigateur();

  const etatInteraction = {
    templateShiftDetail: null,
    templateJourMois: null,
    templateHeureJour: null,
    templateCardParc: null,
    calendrier: null
  };

  window.LCDP_FicheParc = {
    chargerFicheParc,
    rendreCarteDansConteneur: ajouterCarteParc,
    monterDansConteneur:
      monterParcoursFicheParcDansConteneur,
    rendreDansConteneur: rendreFicheParcDansConteneur,
    monterPageDansConteneur: monterPageFicheParcDansConteneur,
    rendrePlanningDansConteneur: rendrePlanningParcDansConteneur,
    ouvrirDialoguePartageEmails: ouvrirDialoguePartageEmailsPublic
  };

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      initialiserPagePubliqueSiPresente
    );
  } else {
    initialiserPagePubliqueSiPresente();
  }

  function initialiserPagePubliqueSiPresente() {
    if (!document.getElementById("lcdp-fiche-parc-slot")) {
      return;
    }

    initialiserPage();
  }

  async function initialiserPage() {
    if (pageInitialisee) {
      return;
    }

    pageInitialisee = true;
    appliquerRoutesSite(document);
    // Préchargement non bloquant : l’alerte Planning doit apparaître immédiatement.
    promesseAlertePublique = chargerFragmentObjetFiche({}, "/HTMLBASE/02-dialogue-reference-erreur.html").catch(() => null);

    const promesseBandeau = initialiserBandeau().catch((erreur) => {
      console.warn("Bandeau public indisponible.", erreur);
    });

    const promesseFooter = initialiserFooter().catch((erreur) => {
      console.warn("Footer indisponible.", erreur);
    });

    try {
      await initialiserObjetsInteraction();

      const referenceParc = lireParcDepuisUrl();
      const fiche = await chargerFicheParc(referenceParc.idparc);
      const parc = {
        ...referenceParc,
        ...(fiche.parc || {}),
        resparc: fiche.resparc || null,
        parcsDepartement: Array.isArray(fiche.parcsDepartement)
          ? fiche.parcsDepartement
          : [],
        localitesCarte: Array.isArray(fiche.localites)
          ? fiche.localites
          : [],
        acces: fiche.acces || null,
        nomDepartement: fiche.nomDepartement || fiche.parc?.nomDepartement || ""
      };

      accesPublic = fiche.acces || null;

      parcActif = parc;
      await afficherFicheParc(parc, fiche);

      // ?vue=carte ouvre directement la vue Carte du contrôleur commun.

      if (vuePartage === "planning") {
        await ouvrirShiftDetailParc(parc, "planning");
      }

      afficherStatut("", true);
    } catch (erreur) {
      console.error("Erreur fiche parc :", erreur);
      // En cas d'échec, supprimer le squelette de chargement, pas le message.
      document.getElementById("lcdp-fiche-parc-slot")?.replaceChildren();
      window.LCDP_terminerAttenteArrivee?.();
      afficherStatut(
        erreur.message || "Impossible d’afficher la fiche du parc.",
        false
      );
    }

    await Promise.allSettled([
      promesseBandeau,
      promesseFooter
    ]);
    window.LCDP_terminerAttenteArrivee?.();
  }

  function lireParcDepuisUrl() {
    const parametres = new URLSearchParams(window.location.search);

    return {
      idparc: nettoyerTexte(parametres.get("idparc")),
      nom: nettoyerTexte(
        parametres.get("nom") ||
        parametres.get("nomparc")
      ),
      dptmt: nettoyerDepartement(
        parametres.get("dptmt") ||
        parametres.get("departement")
      ),
      prez: nettoyerTexte(
        parametres.get("prez") ||
        parametres.get("presentation") ||
        parametres.get("description")
      ),
      latparc: nettoyerTexte(
        parametres.get("latparc") ||
        parametres.get("latitude")
      ),
      lngparc: nettoyerTexte(
        parametres.get("lngparc") ||
        parametres.get("longitude")
      ),
      contact: nettoyerTexte(
        parametres.get("contact") ||
        parametres.get("contactparc")
      ),
      emailparc: nettoyerTexte(
        parametres.get("emailparc") ||
        parametres.get("email")
      ),
      telparc: nettoyerTexte(
        parametres.get("telparc") ||
        parametres.get("telephone") ||
        parametres.get("tel")
      )
    };
  }

  async function chargerFicheParc(idparc) {
    const identifiant = nettoyerTexte(idparc);

    if (!identifiant) {
      throw new Error("Identifiant du parc manquant dans le lien partagé.");
    }

    if (!endpointFicheParc) {
      throw new Error("Le service de fiche parc n’est pas configuré.");
    }

    const reponse = await fetch(
      endpointFicheParc +
        "/fiche-parc?idparc=" +
        encodeURIComponent(identifiant) +
        (consultationParc ? "&contexte=parc" :
          "&token=" + encodeURIComponent(tokenPartage) +
          "&ctx=" + encodeURIComponent(contextePartage)),
      {
        method: "GET",
        credentials: "include",
        cache: "no-store",
        headers: construireHeadersAccesPartage({
          "Accept": "application/json"
        })
      }
    );

    const data = await reponse.json().catch(() => null);

    if (
      !reponse.ok ||
      !data ||
      (data.success !== true && data.ok !== true)
    ) {
      throw new Error(
        nettoyerTexte(data?.message) ||
        "Impossible de charger la fiche du parc."
      );
    }

    if (consultationParc && (data.success !== true || data.contexte !== "parc" ||
        nettoyerTexte(data.parc?.idparc) !== identifiant)) {
      throw new Error("Le service Fiche Parc ne confirme pas l’autorisation professionnelle pour ce parc.");
    }

    return {
      parc: data.parc || null,
      resparc: data.resparc || null,
      parcsDepartement: Array.isArray(data.parcs) ? data.parcs : [],
      localites: Array.isArray(data.localites) ? data.localites : [],
      acces: data.acces || null,
      nomDepartement: data.nomDepartement || ""
    };
  }

  async function monterPageFicheParcDansConteneur(slot, parc, options = {}) {

    if (!slot) {
      throw new Error("Slot fiche parc introuvable.");
    }

    // Conserver la fiche d'attente plein format pendant le chargement du fragment.
    const fragmentShift = await chargerFragmentObjetFiche(
      options,
      "/HTMLBASE/04-shift-detail-parc.html"
    );
    const shift = fragmentShift.querySelector(
      "[data-lcdp-box-shift-detail-parc]"
    );
    const contenuShift = fragmentShift.querySelector(
      "[data-lcdp-shift-detail-parc-content]"
    );

    if (!shift || !contenuShift) {
      throw new Error("Structure de la fiche parc incomplète.");
    }

    shift.classList.add("lcdp-box-shift-detail-parc--page");
    shift.dataset.lcdpShiftVue = "fiche";
    shift.removeAttribute("role");
    shift.removeAttribute("aria-modal");

    const boutonFermerShift = shift.querySelector(
      "[data-lcdp-shift-detail-parc-close]"
    );

    if (options.masquerFermeture === true) {
      boutonFermerShift?.remove();
    } else if (boutonFermerShift) {
      boutonFermerShift.addEventListener("click", () => {
        if (typeof options.onFermer === "function") {
          options.onFermer();
          return;
        }
        const retour = document.referrer;
        if (retour && new URL(retour, window.location.href).origin === window.location.origin && window.history.length > 1) {
          window.history.back();
        } else {
          window.location.assign(construireUrlSite("/ESPACE-PUBLIC/accueil-public.html"));
        }
      });
    }

    const attente = document.createElement("div");
    attente.className = "lcdp-fiche-parc-public__attente";
    attente.setAttribute("role", "status");
    attente.setAttribute("aria-label", "Chargement de la fiche du parc");
    attente.innerHTML = `<div class="lcdp-loading-spinner" aria-hidden="true">
        <svg class="lcdp-loading-spinner__track" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"></circle></svg>
        <svg class="lcdp-loading-spinner__arc" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-dasharray="100" stroke-dashoffset="75"></circle></svg>
        <span class="lcdp-loading-spinner__dot"></span>
      </div>`;
    shift.querySelector(".lcdp-box-shift-detail-parc__card")?.appendChild(attente);
    shift.classList.add("lcdp-fiche-parc-public__en-chargement");
    slot.replaceChildren(shift);

    const controleur = await monterParcoursFicheParcDansConteneur(
      contenuShift,
      parc,
      {
        ...options,
        modeUsage: MODE_USAGE_PUBLIC,
        onVueChange: async (vue, parcCible, api) => {
          shift.dataset.lcdpShiftVue = vue;
          if (typeof options.onVueChange === "function") await options.onVueChange(vue, parcCible, api);
        }
      }
    );

    shift.classList.remove("lcdp-fiche-parc-public__en-chargement");
    attente.remove();

    (options.appliquerRoutes || appliquerRoutesSite)(slot);
    return controleur;
  }

  async function afficherFicheParc(parc, ficheInitiale = null) {
    const slot = document.getElementById("lcdp-fiche-parc-slot");
    await monterPageFicheParcDansConteneur(slot, parc, {
      vueInitiale: new URLSearchParams(window.location.search).get("vue") === "carte" ? "carte" : "fiche",
      templateCardParc: etatInteraction.templateCardParc,
      chargerFicheParc: (idparc) =>
        ficheInitiale &&
        nettoyerTexte(idparc) === nettoyerTexte(parc.idparc || parc.id)
          ? ficheInitiale
          : chargerFicheParc(idparc),
      onReserver: afficherBlocageReservationPublique,
      onPlanning: ouvrirPlanningPublic,
      onPartager: (parcCible, typePartage) => partagerFicheParc(parcCible, typePartage),
      onOuvrirFicheParc: ouvrirFicheParcDepuisCarte,
      onOuvrirPlanningParc: ouvrirPlanningPublic,
      onReserverParc: afficherBlocageReservationPublique,
      onVueChange: (vue, parcCible) => {
        document.title = nomParcAffiche(parcCible?.nom || parcCible?.nomparc || "Parc") + " - La Clé du Parc";
      }
    });
    document.title = nomParcAffiche(parc.nom || "Parc") + " - La Clé du Parc";
  }

  // Sans substitution, une photographie n’existe que si sa ressource réelle se charge.
  // Aucun remplacement par cardlogo, ni texte de substitution.
  async function verifierPhotoFiche(src, options) {
    if (!src || src === construireUrlObjetFiche(options, "/IMAG/PARC/cardlogo.webp")) return false;
    return new Promise(resolve => {
      const image = new Image();
      let fini = false;
      const terminer = valeur => {
        if (fini) return;
        fini = true;
        clearTimeout(delai);
        image.onload = image.onerror = null;
        resolve(valeur);
      };
      const delai = setTimeout(() => terminer(false), 8000);
      image.onload = () => terminer(image.naturalWidth > 0);
      image.onerror = () => terminer(false);
      image.src = src;
    });
  }

  async function rendreFicheParcDansConteneur(
    slot,
    parc,
    options = {}
  ) {
    if (!slot) {
      throw new Error("Slot fiche parc introuvable.");
    }

    slot.innerHTML = "";

    const fragmentFiche = await chargerFragmentObjetFiche(
      options,
      "/HTMLBASE/04-fiche-parc.html"
    );
    const fiche = fragmentFiche.querySelector(
      "[data-lcdp-box-fiche-parc]"
    );

    if (!fiche) {
      throw new Error("Structure de la fiche parc incomplète.");
    }

    fiche.classList.add("lcdp-box-fiche-parc--shift-detail");
    const sansSubstitution = options.sansSubstitution === true;

    const nom = nettoyerTexte(
      parc?.nom || parc?.nomparc || "Parc"
    ) || "Parc";
    const titre = fiche.querySelector(
      "[data-lcdp-fiche-parc-title]"
    );
    const boutonLeParc = fiche.querySelector(
      "[data-lcdp-fiche-parc-action-le-parc]"
    );
    const boutonPartager = fiche.querySelector(
      "[data-lcdp-fiche-parc-action-partager]"
    );
    const boutonCarte = fiche.querySelector(
      "[data-lcdp-fiche-parc-action-carte]"
    );
    const boutonPlanning = fiche.querySelector(
      "[data-lcdp-fiche-parc-action-planning]"
    );
    const boutonPlanifier = fiche.querySelector(
      "[data-lcdp-fiche-parc-action-planifier]"
    );
    const iconePartager = fiche.querySelector(
      "[data-lcdp-fiche-parc-action-partager-icone]"
    );
    const iconeCarte = fiche.querySelector(
      "[data-lcdp-fiche-parc-action-carte-icone]"
    );
    const iconePlanning = fiche.querySelector(
      "[data-lcdp-fiche-parc-action-planning-icone]"
    );
    const iconePlanifier = fiche.querySelector(
      "[data-lcdp-fiche-parc-action-planifier-icone]"
    );
    const presentation = fiche.querySelector(
      "[data-lcdp-fiche-parc-presentation]"
    );
    const titrePresentation = fiche.querySelector(
      '.lcdp-box-fiche-parc__section[aria-label="Présentation du parc"] h3'
    );
    const galerieSlot = fiche.querySelector(
      "[data-lcdp-fiche-parc-galerie-slot]"
    );
    const carteSlot = fiche.querySelector(
      "[data-lcdp-fiche-parc-map-slot]"
    );
    // Le contenu reste identique ; seule la carte est déplacée dans une vue
    // distincte lorsque le parcours commun fournit son action Carte.
    const carteDisponible = !sansSubstitution || (parc?.validcarte === true && parc?.latparc != null && parc?.lngparc != null);
    const carteDansVueDediee = typeof options.onCarte === "function" && carteDisponible;
    if (carteDansVueDediee) {
      carteSlot?.closest(".lcdp-box-fiche-parc__section--map")?.remove();
    }
    // Compatibilité avec un fragment de fiche plus ancien : celui-ci ne
    // contenait pas la section Ouverture, donc rien ne pouvait s'afficher.
    let ouverture = fiche.querySelector(
      "[data-lcdp-fiche-parc-ouverture]"
    );
    if (!ouverture) {
      const sectionAcces = fiche.querySelector(
        '.lcdp-box-fiche-parc__section[aria-label="Accès Ma Clé"]'
      );
      if (sectionAcces) {
        const sectionOuverture = document.createElement("section");
        sectionOuverture.className = "lcdp-box-fiche-parc__section";
        sectionOuverture.setAttribute("aria-label", "Ouverture en cours");
        const titreOuverture = document.createElement("h3");
        titreOuverture.textContent = "Ouverture en cours";
        ouverture = document.createElement("div");
        ouverture.className = "lcdp-box-fiche-parc__box-text";
        ouverture.setAttribute("data-lcdp-fiche-parc-ouverture", "");
        sectionOuverture.append(titreOuverture, ouverture);
        sectionAcces.before(sectionOuverture);
      }
    }
    const exterieur = fiche.querySelector(
      "[data-lcdp-fiche-parc-exterieur]"
    );
    const espaceReserve = fiche.querySelector(
      "[data-lcdp-fiche-parc-espace-reserve]"
    );
    const acces = fiche.querySelector(
      "[data-lcdp-fiche-parc-acces]"
    );
    const boutonFermer = fiche.querySelector(
      "[data-lcdp-fiche-parc-close]"
    );

    if (titre) {
      titre.textContent = nomParcAffiche(nom);
    }
    const departementSousTitre = fiche.querySelector("[data-lcdp-fiche-parc-departement]");
    if (departementSousTitre) {
      const code = nettoyerDepartement(parc?.dptmt || parc?.departement);
      const libelle = nettoyerTexte(options.nomDepartement || parc?.nomDepartement || parc?.nomdepartement);
      departementSousTitre.textContent = libelle || (code ? "Département " + code : "");
      departementSousTitre.hidden = !(libelle || code);
      const sousTitreCarte = fiche.querySelector("[data-lcdp-fiche-parc-map-departement]");
      if (sousTitreCarte) {
        sousTitreCarte.textContent = libelle ? `${libelle} (${code})` : (code ? `Département ${code}` : "");
        sousTitreCarte.hidden = !(libelle || code);
      }
    }
    if (normaliserModeUsagePlanning(options) === MODE_USAGE_MEMBRE) {
      fiche.classList.add("lcdp-box-fiche-parc--planifier-tunnel");
      // La sélection du parc et l'ouverture du planning se font dans la liste des parcs.
      boutonPlanning?.remove();
      boutonPlanifier?.remove();
    }

    if (normaliserModeUsagePlanning(options) !== MODE_USAGE_MEMBRE) {
      fiche.classList.add("lcdp-box-fiche-parc--publique");
      // Même barre d'actions que dans PLANIFIER : uniquement Partager.
      boutonPlanning?.remove();
      boutonPlanifier?.remove();
    }

    if (boutonLeParc) {
      boutonLeParc.remove();
    }

    if (options.partageAutorise === false) boutonPartager?.remove();
    if (!carteDisponible) boutonCarte?.remove();
    if (titrePresentation) {
      monterBandeauLeParc(titrePresentation, [
        carteDansVueDediee ? boutonCarte : null,
        options.partageAutorise === false ? null : boutonPartager
      ]);
      const actionsEntete = fiche.querySelector("[data-lcdp-fiche-parc-actions]");
      if (actionsEntete && !actionsEntete.childElementCount) actionsEntete.remove();
    }

    if (boutonPartager) {
      boutonPartager.addEventListener("click", (event) => {
        event.preventDefault();
        executerActionFiche(
          options.onPartager || partagerFicheParc,
          parc
        );
      });
    }

    if (boutonCarte) {
      if (carteDansVueDediee) {
        boutonCarte.addEventListener("click", (event) => {
          event.preventDefault();
          executerActionFiche(options.onCarte, parc);
        });
      } else {
        // Les anciens contextes de rendu direct conservent la carte intégrée.
        boutonCarte.remove();
      }
    }

    if (boutonPlanning && normaliserModeUsagePlanning(options) === MODE_USAGE_MEMBRE) {
      boutonPlanning.remove();
    } else if (boutonPlanning) {
      boutonPlanning.addEventListener("click", (event) => {
        event.preventDefault();
        executerActionFiche(
          options.onPlanning || ouvrirPlanningPublic,
          parc
        );
      });
    }

    if (boutonPlanifier) {
      boutonPlanifier.addEventListener("click", (event) => {
        event.preventDefault();
        executerActionFiche(
          options.onReserver || ouvrirReservationMembre,
          parc
        );
      });
    }

    [
      [iconePartager, "partager"],
      [iconeCarte, "localiser"],
      [iconePlanning, "planning"],
      [iconePlanifier, "reserver"]
    ].forEach(([icone, nomIcone]) => {
      if (!icone) {
        return;
      }

      icone.src = construireUrlObjetFiche(
        options,
        "/IMAG/PICTO/picto-" + nomIcone + ".svg"
      );
    });

    remplirBlocTexteFiche(
      presentation,
      nettoyerTexte(
        parc?.prez ||
        parc?.presentation ||
        parc?.description ||
        ""
      ) || "Présentation non renseignée."
    );

    // La première photographie devient l'en-tête, sans répétition dans la galerie.
    const editorialPublic = sansSubstitution ? {photoseditorial:parc?.photoseditorial || {},accesfiche:parc?.accesfiche || null} : await obtenirEditorialPublicParc(parc);
    const photoPrincipale = fiche.querySelector("[data-lcdp-fiche-parc-photo-principale]");
    const photoEntete = photoPrincipale?.closest(".lcdp-box-fiche-parc__photo-entete");
    const srcPrincipale = photoPrincipale ? construireUrlImageCardParcFiche(options, parc) : "";
    const photoReelle = !sansSubstitution || await verifierPhotoFiche(srcPrincipale, options);
    if (photoPrincipale && photoEntete && photoReelle) {
      fiche.classList.add("lcdp-box-fiche-parc--photo-entete");
      const editorial = editorialPublic.photoseditorial?.["card1.webp"] || {};
      photoPrincipale.alt = String(editorial.alt || "Photographie du parc " + nom);
      const secours = construireUrlObjetFiche(options, "/IMAG/PARC/cardlogo.webp");
      photoPrincipale.addEventListener("error", () => {
        if (sansSubstitution) {
          fiche.classList.remove("lcdp-box-fiche-parc--photo-entete");
          photoPrincipale.remove();
          return;
        }
        if (photoPrincipale.getAttribute("src") === secours) return;
        photoPrincipale.alt = "Image d’illustration par défaut";
        photoPrincipale.src = secours;
      });
      photoPrincipale.src = srcPrincipale;
      photoPrincipale.hidden = false;
      if (boutonFermer) photoEntete.appendChild(boutonFermer);
      // Conserver les textes éditoriaux associés à la première photo, après la présentation.
      if (presentation && [editorial.titre, editorial.legende, editorial.texte].some(valeur => String(valeur || "").trim())) {
        const complement = document.createElement("div");
        complement.className = "lcdp-box-fiche-parc__box-text";
        for (const valeur of [editorial.titre, editorial.legende, editorial.texte]) {
          if (!String(valeur || "").trim()) continue;
          const paragraphe = document.createElement("p");
          paragraphe.textContent = String(valeur).trim();
          complement.appendChild(paragraphe);
        }
        presentation.after(complement);
      }
    }
    if (sansSubstitution && !photoReelle) photoPrincipale?.remove();
    await ajouterGalerieParc(galerieSlot, parc, options, photoPrincipale && photoReelle ? 2 : 1, 4);
    const parcAvecAccesFiche = editorialPublic.accesfiche
      ? { ...parc, accesfiche: editorialPublic.accesfiche }
      : parc;
    if (!carteDansVueDediee) {
      if (sansSubstitution && (parc?.validcarte !== true || parc?.latparc == null || parc?.lngparc == null)) {
        carteSlot?.closest(".lcdp-box-fiche-parc__section")?.remove();
      } else {
        await ajouterCarteParc(carteSlot, parc, options);
      }
    }

    if (sansSubstitution) {
      const renseigner = (element, texte, conserver = false) => {
        if (!element) return;
        const valeur = typeof texte === "string" ? texte.trim() : "";
        element.replaceChildren();
        if (valeur) remplirBlocTexteFiche(element, valeur);
        else if (!conserver) element.closest(".lcdp-box-fiche-parc__section")?.remove();
      };
      const complementPhoto = photoReelle && ["titre","legende","texte"].some(c => String(editorialPublic.photoseditorial?.["card1.webp"]?.[c] || "").trim());
      renseigner(presentation, parc?.prez, complementPhoto || carteDansVueDediee || options.partageAutorise !== false);
      renseigner(ouverture, parc?.texteOuvertureMois);
      renseigner(exterieur, parc?.exterieur);
      renseigner(espaceReserve, construireTexteZonesReserveesParc(parcAvecAccesFiche));
      const imageEntree = fiche.querySelector("[data-lcdp-fiche-parc-entree-image]");
      const departement = nettoyerDepartement(parc?.dptmt);
      const dossier = String(parc?.nom || "").trim().replace(/\s+/g,"_");
      const srcEntree = departement && dossier ? construireUrlObjetFiche(options,"/IMAG/ACCESPARC/"+encodeURIComponent(departement)+"/"+encodeURIComponent(dossier)+"/entree1.webp") : "";
      const entreeReelle = imageEntree && await verifierPhotoFiche(srcEntree, options);
      if (entreeReelle) {
        imageEntree.alt = "Entrée du parc " + nom;
        imageEntree.addEventListener("error",()=>imageEntree.closest(".lcdp-box-fiche-parc__galerie")?.remove(),{once:true});
        imageEntree.src = srcEntree;imageEntree.hidden = false;
      } else imageEntree?.closest(".lcdp-box-fiche-parc__galerie")?.remove();
      renseigner(acces, construireTexteEntreeParc(parcAvecAccesFiche), entreeReelle);
    } else {
      // Ne pas confondre les anciens horaires libres et la synthèse mensuelle
      // de Planning Park. Celle-ci doit être fournie par le service fiche-parc.
      remplirBlocOuvertureEnCours(
        ouverture,
        typeof parc?.texteOuvertureMois === "string" && parc.texteOuvertureMois.trim()
          ? parc.texteOuvertureMois
          : "Information non renseignée."
      );
      remplirBlocTexteFiche(
        exterieur,
        nettoyerTexte(parc?.exterieur || "")
      );
      remplirBlocTexteFiche(
        espaceReserve,
        construireTexteZonesReserveesParc(parcAvecAccesFiche)
      );
      remplirBlocAccesMaCle(
        acces,
        construireTexteEntreeParc(parcAvecAccesFiche)
      );
      afficherImageEntreeParc(
        fiche.querySelector("[data-lcdp-fiche-parc-entree-image]"),
        parc,
        options
      );
    }
    if (boutonFermer) {
      if (options.masquerBoutonFermer === true) {
        boutonFermer.remove();
      } else if (typeof options.onFermer === "function") {
        boutonFermer.addEventListener("click", () => {
          options.onFermer();
        });
      }
    }

    slot.appendChild(fiche);

    const appliquerRoutes =
      typeof options.appliquerRoutes === "function"
        ? options.appliquerRoutes
        : appliquerRoutesSite;

    appliquerRoutes(fiche);
    return fiche;
  }


  // Une seule composition de bandeau pour la fiche et sa vue Carte.
  function monterBandeauLeParc(titre, actions) {
    titre.textContent = "Le parc";
    const actionsBandeau = document.createElement("span");
    actionsBandeau.className = "lcdp-box-fiche-parc__actions-bandeau";
    actions.filter(Boolean).forEach(action => {
      action.className = "lcdp-box-fiche-parc__picto-bandeau";
      action.querySelector(".lcdp-card-action-libelle")?.remove();
      actionsBandeau.append(action);
    });
    if (!actionsBandeau.childElementCount) return;
    titre.classList.add("lcdp-box-fiche-parc__titre-avec-actions");
    const bandeau = document.createElement("div");
    bandeau.className = "lcdp-box-fiche-parc__bandeau-presentation";
    titre.before(bandeau);
    bandeau.append(titre, actionsBandeau);
  }

  // Vue Carte du parcours partagé : utilise la section et le moteur carto
  // existants, et conserve le même header dans les deux espaces.
  async function rendreVueCarteParcDansConteneur(slot, parc, options = {}) {
    if (!slot) {
      throw new Error("Conteneur de carte du parc introuvable.");
    }

    const fragment = await chargerFragmentObjetFiche(
      options,
      "/HTMLBASE/04-fiche-parc.html"
    );
    const fiche = fragment.querySelector("[data-lcdp-box-fiche-parc]");
    const carteSection = fiche?.querySelector(".lcdp-box-fiche-parc__section--map");
    const card = fiche?.querySelector(".lcdp-box-fiche-parc__card");
    const entete = fiche?.querySelector(".lcdp-box-fiche-parc__header");
    const actions = fiche?.querySelector("[data-lcdp-fiche-parc-actions]");
    const retourFiche = fiche?.querySelector("[data-lcdp-fiche-parc-action-le-parc]");
    const partager = fiche?.querySelector("[data-lcdp-fiche-parc-action-partager]");
    const carteSlot = carteSection?.querySelector("[data-lcdp-fiche-parc-map-slot]");

    if (![fiche, carteSection, card, entete, actions, retourFiche, partager, carteSlot].every(Boolean)) {
      throw new Error("Structure de la vue Carte du parc incomplète.");
    }

    fiche.classList.add("lcdp-box-fiche-parc--shift-detail", "lcdp-box-fiche-parc--vue-carte");
    card.replaceChildren(entete, carteSection);
    // Le même bandeau que sur la fiche remplace la barre de gros boutons.
    const titreBandeau = carteSection.querySelector("h3");
    if (!titreBandeau) throw new Error("Titre du bandeau Carte indisponible.");
    if (options.partageAutorise === false) partager.remove();
    monterBandeauLeParc(titreBandeau, [retourFiche, options.partageAutorise === false ? null : partager]);
    actions.remove();
    carteSection.querySelector("[data-lcdp-fiche-parc-map-departement]")?.remove();

    const nom = nettoyerTexte(parc?.nom || parc?.nomparc || "Parc") || "Parc";
    const titre = fiche.querySelector("[data-lcdp-fiche-parc-title]");
    if (titre) titre.textContent = nomParcAffiche(nom);

    const code = nettoyerDepartement(parc?.dptmt || parc?.departement);
    const libelle = nettoyerTexte(options.nomDepartement || parc?.nomDepartement || parc?.nomdepartement);
    const texteDepartement = libelle ? (code ? `${libelle} (${code})` : libelle) : (code ? `Département ${code}` : "");
    const sousTitre = fiche.querySelector("[data-lcdp-fiche-parc-departement]");
    if (sousTitre) {
      sousTitre.textContent = texteDepartement;
      sousTitre.hidden = !(libelle || code);
    }
    const sousTitreCarte = fiche.querySelector("[data-lcdp-fiche-parc-map-departement]");
    if (sousTitreCarte) {
      sousTitreCarte.textContent = libelle ? `${libelle} (${code})` : (code ? `Département ${code}` : "");
      sousTitreCarte.hidden = !(libelle || code);
    }

    retourFiche.removeAttribute("aria-current");
    retourFiche.setAttribute("aria-label", "Retour à la fiche du parc");
    retourFiche.setAttribute("data-lcdp-tooltip", "Retour à la fiche du parc");
    [
      [retourFiche, "presentation"], [partager, "partager"]
    ].forEach(([action, nomIcone]) => {
      const icone = action.querySelector("img");
      if (icone) icone.src = construireUrlObjetFiche(options, "/IMAG/PICTO/picto-" + nomIcone + ".svg");
    });
    retourFiche.addEventListener("click", (event) => {
      event.preventDefault();
      executerActionFiche(options.onRetourFiche, parc);
    });
    partager.addEventListener("click", (event) => {
      event.preventDefault();
      executerActionFiche(options.onPartager || partagerFicheParc, parc);
    });

    const appliquerRoutes = typeof options.appliquerRoutes === "function"
      ? options.appliquerRoutes
      : appliquerRoutesSite;

    slot.replaceChildren(fiche);
    appliquerRoutes(fiche);
    // Le même moteur cartographique reste seul responsable des données,
    // des marqueurs, des zooms et de la carte des parcs voisins.
    return ajouterCarteParc(carteSlot, parc, {
      ...options,
      carteFicheVueDediee: true
    });
  }

  async function monterParcoursFicheParcDansConteneur(
    slot,
    parcSource,
    options = {}
  ) {
    if (!slot) {
      throw new Error("Slot du parcours Fiche Parc introuvable.");
    }

    let actif = true;
    let operationCourante = 0;
    let vueCourante = "";
    let parcCourant = {
      ...(parcSource || {})
    };
    let promesseFicheComplete = null;

    function identifiantParc(parc) {
      return nettoyerTexte(
        parc?.idparc ||
        parc?.id
      );
    }

    function actualiserParc(parc) {
      const identifiantActuel = identifiantParc(parcCourant);
      const nouvelIdentifiant = identifiantParc(parc);

      if (
        nouvelIdentifiant &&
        identifiantActuel &&
        nouvelIdentifiant !== identifiantActuel
      ) {
        promesseFicheComplete = null;
      }

      parcCourant = {
        ...parcCourant,
        ...(parc || {})
      };

      return parcCourant;
    }

    async function obtenirFicheComplete(parc) {
      actualiserParc(parc);

      const idparc = identifiantParc(parcCourant);

      if (!idparc) {
        throw new Error("Identifiant du parc manquant.");
      }

      if (!promesseFicheComplete) {
        const chargeur =
          typeof options.chargerFicheParc === "function"
            ? options.chargerFicheParc
            : chargerFicheParc;

        const identifiantCharge = idparc;

        promesseFicheComplete = Promise.resolve(
          chargeur(identifiantCharge)
        ).then((fiche) => {
          if (
            identifiantParc(parcCourant) !==
            identifiantCharge
          ) {
            return parcCourant;
          }

          parcCourant = {
            ...parcCourant,
            ...(fiche?.parc || {}),
            resparc: fiche?.resparc || null,
            nomDepartement: fiche?.nomDepartement || "",
            parcsDepartement: Array.isArray(
              fiche?.parcsDepartement
            )
              ? fiche.parcsDepartement
              : [],
            localitesCarte: Array.isArray(
              fiche?.localites
            )
              ? fiche.localites
              : [],
            acces: fiche?.acces || null
          };

          return parcCourant;
        }).catch((erreur) => {
          promesseFicheComplete = null;
          throw erreur;
        });
      }

      return promesseFicheComplete;
    }

    async function signalerErreur(erreur) {
      if (typeof options.onErreur !== "function") {
        return;
      }

      await options.onErreur(
        erreur?.message ||
        "Impossible d’afficher la Fiche Parc."
      );
    }

    async function partager(parc, typePartage) {
      if (options.partageAutorise === false) return;
      const action =
        typeof options.onPartager === "function"
          ? options.onPartager
          : partagerFicheParc;

      await action(
        actualiserParc(parc),
        typePartage
      );
    }

    async function verifierPlanification(parc, onAffiche) {
      const parcCible = actualiserParc(parc);
      const modeUsage =
        normaliserModeUsagePlanning(options);

      if (modeUsage !== MODE_USAGE_MEMBRE) {
        await afficherBlocageReservationPublique();
        return false;
      }

      if (
        typeof options.verifierReservation ===
        "function"
      ) {
        return (
          await options.verifierReservation(
            parcCible,
            api,
            onAffiche
          )
        ) !== false;
      }

      await afficherBlocageReservationPublique();
      return false;
    }

    async function ouvrirPlanningPourPlanification(
      parc
    ) {
      const parcCible = actualiserParc(parc);

      await afficherVue(
        "planning",
        parcCible
      );
    }

    // Les commandes de la fiche passent par le même contrôleur dans tous
    // les espaces ; seuls les gestionnaires d'accès diffèrent.
    async function ouvrirPlanningSelonDroits(parcCible) {
      if (
        normaliserModeUsagePlanning(options) === MODE_USAGE_PUBLIC &&
        typeof options.onPlanning === "function"
      ) {
        await options.onPlanning(actualiserParc(parcCible));
        return;
      }

      await afficherVueSecurisee("planning", parcCible);
    }

    async function informerChoixJour(parc) {
      const parcCible = actualiserParc(parc);

      if (
        !(await verifierPlanification(parcCible))
      ) {
        return;
      }

      const action =
        typeof options.onInformation === "function"
          ? options.onInformation
          : (message) =>
              afficherAlerteFicheParc(
                message,
                "orange",
                "OK",
                { profil: "information", titre: "Information planning" }
              );

      await action(
        "Choisissez votre journée."
      );
    }

    async function planifierJour(contexte) {
      const parcCible = actualiserParc(
        contexte?.parc || parcCourant
      );

      if (
        !(await verifierPlanification(parcCible, contexte.onAffiche))
      ) {
        return;
      }

      const segment = contexte.segment;
      await options.onChoixReservation({
        parc: parcCible, dateIso: contexte.jour.date, heure: segment.debut,
        heureFin: segment.fin, plagebookd: segment.plage,
        retourMois: contexte.fermerJour,
        onAffiche: contexte.onAffiche,
        planningMembre: segment.planningMembre || [],
        actualiser: async () => {
          const frais = await chargerPlanningJourCommun({parc:parcCible}, contexte.jour.date, options);
          contexte.fermerJour();
          await afficherMoisPlanningParcCommun(slot, contexte.etatPlanning, options);
          await afficherJourPlanningParcCommun(slot, contexte.etatPlanning, frais, options);
        }
      });
    }

    async function afficherVueSecurisee(vue, parc) {
      try {
        await afficherVue(vue, parc);
      } catch (erreur) {
        console.error(
          "Erreur navigation Fiche Parc commune :",
          erreur
        );
        await signalerErreur(erreur);
      }
    }

    async function afficherVue(vueDemandee, parc) {
      const vue = ["fiche", "carte", "planning"]
        .includes(vueDemandee)
        ? vueDemandee
        : "fiche";
      const operation = ++operationCourante;

      actualiserParc(parc);

      const parcAffiche =
        vue === "fiche" || vue === "carte"
          ? await obtenirFicheComplete(parcCourant)
          : parcCourant;

      if (!actif || operation !== operationCourante) {
        return;
      }

      const ancienneVue = slot.querySelector(
        ":scope > .lcdp-fiche-parc__shift-view"
      );
      const nouvelleVue = document.createElement("div");
      nouvelleVue.className =
        "lcdp-fiche-parc__shift-view " +
        "lcdp-fiche-parc__shift-view--enter";

      if (vue === "fiche") {
        await rendreFicheParcDansConteneur(
          nouvelleVue,
          parcAffiche,
          {
            ...options,
            masquerBoutonFermer: true,
            onReserver: ouvrirPlanningPourPlanification,
            onPlanning: ouvrirPlanningSelonDroits,
            onPartager: (parcCible) =>
              partager(parcCible, "fiche"),
            onCarte: (parcCible) =>
              afficherVueSecurisee("carte", parcCible),
            onOuvrirFicheParc: (parcCible) =>
              normaliserModeUsagePlanning(options) === MODE_USAGE_PUBLIC &&
              typeof options.onOuvrirFicheParc === "function"
                ? options.onOuvrirFicheParc(parcCible)
                : afficherVueSecurisee("fiche", parcCible),
            onOuvrirPlanningParc: ouvrirPlanningSelonDroits,
            onReserverParc:
              normaliserModeUsagePlanning(options) === MODE_USAGE_PUBLIC &&
              typeof options.onReserverParc === "function"
                ? options.onReserverParc
                : ouvrirPlanningPourPlanification
          }
        );
      } else if (vue === "carte") {
        nouvelleVue._lcdpControleurCarte = await rendreVueCarteParcDansConteneur(
          nouvelleVue,
          parcAffiche,
          {
            ...options,
            onRetourFiche: (parcCible) =>
              afficherVueSecurisee("fiche", parcCible),
            onPartager: (parcCible) =>
              partager(parcCible, "fiche"),
            onOuvrirFicheParc: (parcCible) =>
              normaliserModeUsagePlanning(options) === MODE_USAGE_PUBLIC &&
              typeof options.onOuvrirFicheParc === "function"
                ? options.onOuvrirFicheParc(parcCible)
                : afficherVueSecurisee("fiche", parcCible),
            onOuvrirPlanningParc: ouvrirPlanningSelonDroits
          }
        );
      } else if (vue === "planning") {
        await rendrePlanningParcDansConteneur(
          nouvelleVue,
          parcAffiche,
          {
            ...options,
            onReserver: informerChoixJour,
            onPlanifierJour: planifierJour,
            onPartager: (parcCible) =>
              partager(parcCible, "planning"),
            onRetourPresentation: (parcCible) =>
              afficherVueSecurisee(
                "fiche",
                parcCible || parcAffiche
              ),
            onErreur: options.onErreur
          }
        );
      }

      if (!actif || operation !== operationCourante) {
        nouvelleVue._lcdpControleurCarte?.detruire?.();
        return;
      }

      ancienneVue?._lcdpControleurCarte?.detruire?.();
      nouvelleVue.classList.remove("lcdp-fiche-parc__shift-view--enter");
      slot.replaceChildren(nouvelleVue);
      vueCourante = vue;

      if (typeof options.onVueChange === "function") {
        await options.onVueChange(
          vueCourante,
          parcCourant,
          api
        );
      }
    }

    const api = {
      afficherFiche: (parc) =>
        afficherVue("fiche", parc || parcCourant),
      afficherCarte: (parc) =>
        afficherVue("carte", parc || parcCourant),
      afficherPlanning: (parc) =>
        afficherVue("planning", parc || parcCourant),
      afficherReservation: (parc) =>
        ouvrirPlanningPourPlanification(
          parc || parcCourant
        ),
      getParc: () => parcCourant,
      getVue: () => vueCourante,
      detruire: () => {
        actif = false;
        operationCourante += 1;
        slot.querySelector(".lcdp-fiche-parc__shift-view")
          ?._lcdpControleurCarte?.detruire?.();
      }
    };

    await afficherVue(
      options.vueInitiale || "fiche",
      parcCourant
    );

    return api;
  }


  function accesFicheDuParc(parc) {
    // Le worker ne livre ici que les textes destinés à la fiche publique.
    // Les instructions détaillées (check-in, chemins, présence et règlement)
    // demeurent accessibles exclusivement à leur circuit autorisé.
    if (parc?.accesfiche && typeof parc.accesfiche === "object") {
      return parc.accesfiche;
    }
    return null;
  }

  function construireTexteEntreeParc(parc) {
    // La fiche publique utilise exclusivement la rubrique Entrée d'Accès détail
    // autorisée par le service public, jamais l'ancien champ entreeparc.
    const valeur = accesFicheDuParc(parc)?.entree;
    return typeof valeur === "string" ? valeur.trim() : "";
  }

  function construireTexteZonesReserveesParc(parc) {
    const accesFiche = accesFicheDuParc(parc);
    if (accesFiche === null) {
      // Compatibilité temporaire avec l'ancien service fiche-parc.
      return typeof parc?.espacereserve === "string" ? parc.espacereserve.trim() : "";
    }
    return [accesFiche.zonereservee1, accesFiche.zonereservee2]
      .filter(texte => typeof texte === "string" && texte.trim())
      .map(texte => texte.trim())
      .join("\n");
  }

  function remplirBlocOuvertureEnCours(conteneur, texte) {
    if (!conteneur) return;
    conteneur.replaceChildren();
    const lignes = String(texte || "")
      .split(/\r?\n/)
      .map(ligne => ligne.trim().replace(/\s+/g, " "))
      .filter(Boolean);
    const indexConnexion = lignes.findIndex(ligne => /^connectez[- ]vous\b/i.test(ligne));
    const avant = (indexConnexion >= 0 ? lignes.slice(0, indexConnexion) : lignes).join(" ");
    const connexion = indexConnexion >= 0 ? lignes.slice(indexConnexion).join(" ") : "";
    const paragraphe = document.createElement("p");
    paragraphe.textContent = avant || "Information non renseignée.";
    conteneur.appendChild(paragraphe);
    if (connexion) {
      const paragrapheConnexion = document.createElement("p");
      paragrapheConnexion.textContent = connexion;
      conteneur.appendChild(paragrapheConnexion);
    }
  }

  function remplirBlocAccesMaCle(conteneur, texteEntree) {
    if (!conteneur) return;
    conteneur.replaceChildren();
    // Brief du 13 novembre : texte Entrée de Parc Admin, deux lignes fixes,
    // puis la photo entree1.webp montée immédiatement après ce bloc.
    // Un seul paragraphe : retours à la ligne, jamais de ligne blanche.
    const lignes = [
      String(texteEntree || "").trim() || "Information non renseignée.",
      "L’accès détaillé au parc est communiqué avec votre CLÉ.",
      "Votre contact La Clé du Parc dans l'application : @camille."
    ];
    const paragraphe = document.createElement("p");
    lignes.forEach((ligne, index) => {
      if (index) paragraphe.appendChild(document.createElement("br"));
      paragraphe.appendChild(document.createTextNode(ligne));
    });
    conteneur.appendChild(paragraphe);
  }

  function afficherImageEntreeParc(image, parc, options) {
    if (!image) return;
    const departement = nettoyerDepartement(parc?.dptmt || parc?.departement);
    // Identique à la nomenclature du module ADMIN Accès détail :
    // les espaces du nom de parc sont remplacés par des underscores.
    const dossierParc = String(parc?.nom || "").trim().replace(/\s+/g, "_");
    const imageDefaut = construireUrlObjetFiche(options, "/IMAG/PARC/cardlogo.webp");
    const imageParc = departement && dossierParc
      ? construireUrlObjetFiche(
          options,
          "/IMAG/ACCESPARC/" +
            encodeURIComponent(departement) + "/" +
            encodeURIComponent(dossierParc) + "/entree1.webp"
        )
      : imageDefaut;
    image.alt = "Entrée du parc " + nettoyerTexte(parc?.nom || "");
    image.hidden = false;
    image.addEventListener("error", () => {
      if (image.src === new URL(imageDefaut, document.baseURI).href) {
        image.hidden = true;
        return;
      }
      image.src = imageDefaut;
    });
    image.src = imageParc;
  }

  function remplirBlocTexteFiche(conteneur, texte) {
    if (!conteneur) {
      return;
    }

    conteneur.innerHTML = "";

    const lignes = String(texte || "")
      .split("\n")
      .map(nettoyerTexte)
      .filter(Boolean);

    if (!lignes.length) {
      lignes.push("Non renseigné.");
    }

    lignes.forEach((ligne) => {
      const paragraphe = document.createElement("p");
      const prefixeContact =
        "Votre contact La Clé du Parc :";

      if (ligne.startsWith(prefixeContact)) {
        const libelleContact =
          document.createElement("span");

        libelleContact.className =
          "lcdp-box-fiche-parc__contact-label";
        libelleContact.textContent = prefixeContact;

        paragraphe.appendChild(libelleContact);
        paragraphe.appendChild(
          document.createTextNode(
            ligne.slice(prefixeContact.length)
          )
        );
      } else {
        paragraphe.textContent = ligne;
      }

      conteneur.appendChild(paragraphe);
    });
  }

  async function chargerFragmentObjetFiche(options, chemin) {
    if (typeof options?.chargerFragmentObjet === "function") {
      return options.chargerFragmentObjet(chemin);
    }

    return chargerFragment(construireUrlObjetFiche(options, chemin));
  }

  function construireUrlObjetFiche(options, chemin) {
    if (typeof options?.construireUrlObjet === "function") {
      return options.construireUrlObjet(chemin);
    }

    const valeur = String(chemin || "");

    if (
      valeur.startsWith("http://") ||
      valeur.startsWith("https://") ||
      valeur.startsWith("data:")
    ) {
      return valeur;
    }

    if (typeof window.LCDP_urlObjet === "function") {
      return window.LCDP_urlObjet(valeur);
    }

    if (typeof config.objetUrl === "function") {
      return config.objetUrl(valeur);
    }

    const objetBase = String(
      config.objetBaseUrl ||
      config.OBJET_BASE ||
      ""
    ).replace(/\/$/, "");

    if (objetBase) {
      return objetBase + "/" + valeur.replace(/^\/+/, "");
    }

    return construireUrlSite(
      "/OBJET/" + valeur.replace(/^\/+/, "")
    );
  }

  function chargerStyleObjetFiche(options, chemin) {
    const href = construireUrlObjetFiche(options, chemin);
    const styleExistant = Array.from(
      document.querySelectorAll('link[rel="stylesheet"]')
    ).find((link) => {
      const cheminDeclare = link.dataset.siteHref || "";
      const cheminObjet = "/OBJET" + chemin;

      if (cheminDeclare === cheminObjet) {
        return true;
      }

      try {
        return new URL(link.href, window.location.href).href ===
          new URL(href, window.location.href).href;
      } catch {
        return false;
      }
    });

    if (styleExistant) {
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      link.dataset.lcdpStyleObjet = chemin;
      link.addEventListener("load", resolve, { once: true });
      link.addEventListener(
        "error",
        () => reject(
          new Error("Style OBJET introuvable : " + chemin)
        ),
        { once: true }
      );
      document.head.appendChild(link);
    });
  }

  async function obtenirTemplateCardParcFiche(options) {
    if (options?.templateCardParc) {
      return options.templateCardParc;
    }

    const fragment = await chargerFragmentObjetFiche(
      options,
      "/HTMLBASE/04-card-parc.html"
    );
    const template = fragment.querySelector(
      "[data-lcdp-box-card-parc]"
    );

    if (!template) {
      throw new Error("Template Card Parc introuvable.");
    }

    return template;
  }

  function construireUrlImageGalerieFiche(
    options,
    parc,
    fichier
  ) {
    if (
      typeof options?.construireUrlImageParcFichier ===
      "function"
    ) {
      return options.construireUrlImageParcFichier(
        parc,
        fichier
      );
    }

    // La galerie réside dans /OBJET/IMAG/PARC, y compris depuis la page publique.
    // Un chemin /IMAG/PARC seul viserait à tort la racine du site public.
    return construireUrlObjetFiche(options, construireCheminImageParc(parc, fichier));
  }

  function construireUrlImageCardParcFiche(options, parc) {
    if (
      typeof options?.construireUrlImageCardParc ===
      "function"
    ) {
      return options.construireUrlImageCardParc(parc);
    }

    // Le recto et la galerie partagent la même source OBJET. La base du
    // site courant (MEMBRE) ne doit jamais être utilisée pour l'image Parc.
    const chemin = construireCheminImageParc(parc, "card1.webp");
    return construireUrlObjetFiche(options, chemin || "/IMAG/PARC/cardlogo.webp");
  }

  function executerActionFiche(action, parc) {
    if (typeof action !== "function") {
      return;
    }

    Promise.resolve(action(parc)).catch(console.error);
  }

  async function obtenirEditorialPublicParc(parc) {
    const idparc = String(parc?.idparc || parc?.id || "").trim();
    const local = {
      photoseditorial: parc?.photoseditorial &&
        typeof parc.photoseditorial === "object" ? parc.photoseditorial : null,
      accesfiche: parc?.accesfiche &&
        typeof parc.accesfiche === "object" ? parc.accesfiche : null
    };
    if (!idparc || !endpointPhotoEditorialParc) {
      return { photoseditorial: local.photoseditorial || {}, accesfiche: local.accesfiche };
    }
    if (!cachePhotoEditorialParc.has(idparc)) {
      const lecture = fetch(
        endpointPhotoEditorialParc + "/photoeditorial-public?idparc=" +
          encodeURIComponent(idparc),
        {
          method: "GET",
          credentials: "omit",
          cache: "no-store",
          headers: { Accept: "application/json" }
        }
      ).then(async response => {
        if (!response.ok) return {};
        const data = await response.json().catch(() => null);
        if (data?.success !== true) return {};
        return {
          photoseditorial: data.photoseditorial &&
            typeof data.photoseditorial === "object" ? data.photoseditorial : {},
          accesfiche: data.accesfiche &&
            typeof data.accesfiche === "object" ? data.accesfiche : null
        };
      }).catch(() => ({}));
      cachePhotoEditorialParc.set(idparc, lecture);
    }
    const publicData = await cachePhotoEditorialParc.get(idparc);
    return {
      photoseditorial: local.photoseditorial || publicData.photoseditorial || {},
      accesfiche: local.accesfiche || publicData.accesfiche || null
    };
  }

  async function obtenirPhotoEditorialParc(parc) {
    return (await obtenirEditorialPublicParc(parc)).photoseditorial;
  }

  async function ajouterGalerieParc(
    slot,
    parc,
    options = {},
    premierIndex = 1,
    dernierIndex = 4
  ) {
    if (!slot) {
      throw new Error("Slot galerie fiche parc introuvable.");
    }

    slot.innerHTML = "";

    if (
      typeof window.LCDP_ajouterGalerie !==
      "function"
    ) {
      throw new Error("Objet galerie V3 introuvable.");
    }

    const nom = nettoyerTexte(
      parc?.nom || parc?.nomparc || "Parc"
    ) || "Parc";
    const cartes = [];
    const sansSubstitution = options.sansSubstitution === true;
    const editorialPhoto = sansSubstitution ? parc?.photoseditorial || {} : await obtenirPhotoEditorialParc(parc);

    for (let index = premierIndex; index <= dernierIndex; index += 1) {
      const numero = String(index).padStart(2, "0");
      // La première photo de la fiche est celle de la Card Parc.
      const fichierImage = index === 1 ? "card1.webp" : String(index - 1).padStart(2, "0") + ".jpg";

      const metadonnees = editorialPhoto[fichierImage] || {};
      cartes.push({
        sansImageSecours: sansSubstitution,
        titre: String(metadonnees.titre || ""),
        imageSrc: construireUrlImageGalerieFiche(
          options,
          parc,
          fichierImage
        ),
        imageAlt: String(metadonnees.alt || "Photo " + numero + " du parc de " + nom),
        imageLegende: window.LCDP_nomParcPhoto(nom) + (metadonnees.legende ? " — " + metadonnees.legende : ""),
        texte: String(metadonnees.texte || "")
      });
    }

    const cartesReelles = sansSubstitution ? (await Promise.all(cartes.map(async carte => await verifierPhotoFiche(carte.imageSrc, options) ? carte : null))).filter(Boolean) : cartes;
    if (sansSubstitution && !cartesReelles.length) {
      slot.closest(".lcdp-box-fiche-parc__section")?.remove();
      return;
    }
    await window.LCDP_ajouterGalerie(slot, {
      titre: "",
      ariaLabel: "Galerie photo du parc",
      cartes: cartesReelles
    });
  }

  let chargementEchelleCarte;
  async function ajouterCarteParc(slot, parc, options = {}) {
    if (!slot) return;

    slot.innerHTML = "";

    const [fragment, reponseGeojson, fragmentRecto] = await Promise.all([
      chargerFragmentObjetFiche(options, "/HTMLBASE/04-carte-dynamique.html"),
      fetch(construireUrlObjetFiche(options, "/DATA/04-carte-dynamique.geojson"), {
        method: "GET",
        credentials: "omit",
        cache: "no-cache",
        headers: {
          "Accept": "application/geo+json, application/json"
        }
      }),
      options.carteFicheVueDediee
        ? chargerFragmentObjetFiche(options, "/HTMLBASE/04-card-parc.html")
        : Promise.resolve(null)
    ]);

    if (!reponseGeojson.ok) {
      throw new Error("GeoJSON de la carte introuvable.");
    }

    const geojson = await reponseGeojson.json();
    const carte = fragment.querySelector("[data-lcdp-carte-dynamique]");

    if (!carte) {
      throw new Error("Structure de la carte dynamique incomplète.");
    }

    carte.classList.add("lcdp-carte-dynamique--fiche-parc");
    slot.appendChild(carte);

    const entete = carte.querySelector(".lcdp-carte-dynamique__header");
    const filtres = carte.querySelector("[data-lcdp-carte-filters]");
    const statut = carte.querySelector("[data-lcdp-carte-status]");
    const svg = carte.querySelector("[data-lcdp-carte-svg]");
    const coucheDepartements = carte.querySelector("[data-lcdp-carte-departements-layer]");
    const coucheSelection = carte.querySelector("[data-lcdp-carte-selection-layer]");
    const coucheLocalites = carte.querySelector("[data-lcdp-carte-localites-layer]");
    const coucheParcs = carte.querySelector("[data-lcdp-carte-parcs-layer]");
    const boutonZoomPlus = carte.querySelector("[data-lcdp-carte-zoom-plus]");
    const boutonZoomMoins = carte.querySelector("[data-lcdp-carte-zoom-moins]");
    const cardSlot = carte.querySelector("[data-lcdp-carte-card-slot]");

    if (
      !svg ||
      !coucheDepartements ||
      !coucheSelection ||
      !coucheLocalites ||
      !coucheParcs ||
      !boutonZoomPlus ||
      !boutonZoomMoins ||
      !cardSlot
    ) {
      throw new Error("Structure SVG de la carte dynamique incomplète.");
    }

    if (entete) entete.hidden = true;
    if (filtres) filtres.hidden = true;
    if (statut) statut.hidden = true;
    cardSlot.hidden = true;
    if (options.carteNavigation) {
      carte.classList.add("lcdp-carte-dynamique--navigation");
      cardSlot.className = "lcdp-planifier-carte-cartouche";
      carte.appendChild(cardSlot);
    }
    if (options.carteFicheVueDediee) {
      // Même emplacement sous la carte que le cartouche du parcours
      // départemental ; aucun calque ou panneau dans le SVG.
      carte.classList.add("lcdp-carte-dynamique--vue-fiche");
      cardSlot.className = "lcdp-planifier-carte-cartouche lcdp-planifier-parcs-diaporama";
      carte.appendChild(cardSlot);
    }

    svg.setAttribute("focusable", "false");
    svg.setAttribute("tabindex", "-1");
    // Même cadrage proportionnel dans la fiche et dans la vue CARTE de PLANIFIER.
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");

    if (options.carteNavigation) svg.setAttribute("role", "group");

    const codeDepartement = nettoyerDepartement(parc.dptmt || parc.departement);
    const features = Array.isArray(geojson?.features) ? geojson.features : [];
    const traces = [];

    features.forEach((feature) => {
      const code = nettoyerDepartement(feature?.properties?.code);
      const trace = construireTraceGeometrie(feature?.geometry);

      if (code && trace) {
        traces.push({ code, trace });
      }
    });

    if (!traces.length) {
      throw new Error("Données cartographiques incomplètes.");
    }

    coucheDepartements.innerHTML = "";
    coucheSelection.innerHTML = "";
    coucheLocalites.innerHTML = "";
    coucheParcs.innerHTML = "";

    traces.forEach(({ code, trace }) => {
      const path = creerElementSvg("path");
      path.setAttribute("d", trace.d);
      path.setAttribute("class", "lcdp-carte-dynamique__departement");
      path.dataset.code = code;
      coucheDepartements.appendChild(path);

      if (code === codeDepartement) {
        const selection = creerElementSvg("path");
        selection.setAttribute("d", trace.d);
        selection.setAttribute(
          "class",
          "lcdp-carte-dynamique__departement-selection"
        );
        coucheSelection.appendChild(selection);
      }
    });

    const traceSelectionnee = traces.find((item) => item.code === codeDepartement);
    const bboxFrance = fusionnerBbox(traces.map((item) => item.trace.bbox));
    const bboxCible = traceSelectionnee?.trace?.bbox || bboxFrance;
    // La fiche reprend exactement l'emprise initiale de la vue CARTE.
    const viewBoxInitiale = bboxVersViewBox(bboxCible, traceSelectionnee ? 0.04 : 0.045);

    if (!viewBoxInitiale) {
      throw new Error("Emprise cartographique inexploitable.");
    }

    let viewBoxCourante = [...viewBoxInitiale];
    const viewBoxLimite = bboxVersViewBox(bboxFrance, 0.045) || [...viewBoxInitiale];

    function appliquerViewBox() {
      svg.setAttribute("viewBox", viewBoxCourante.join(" "));
      actualiserTailleElementsCarte();
    }

    function actualiserTailleElementsCarte() {
      const rectangle = svg.getBoundingClientRect();
      const largeurMesuree = rectangle.width || svg.clientWidth || 800;
      const hauteurMesuree = rectangle.height || svg.clientHeight || 450;
      // preserveAspectRatio="meet" : l’axe limitant détermine l’échelle réelle.
      const uniteEcran = Math.max(
        viewBoxCourante[2] / Math.max(1, largeurMesuree),
        viewBoxCourante[3] / Math.max(1, hauteurMesuree)
      );
      const rayonLocalite = Math.max(0.035, uniteEcran * 4.2);
      const carteMobile = largeurMesuree <= 520;
      const tailleLibelle = Math.max(0.12, uniteEcran * (carteMobile ? 12.5 : 11));
      const decalageLibelle = Math.max(0.08, uniteEcran * (carteMobile ? 10 : 7));

      // Taille et couleurs volontairement identiques sur la carte du diaporama
      // et sur la fiche parc, sans dépendre des règles CSS contextuelles.
      coucheLocalites
        .querySelectorAll(".lcdp-carte-dynamique__localite-marker")
        .forEach((marker) => {
          marker.setAttribute("r", String(rayonLocalite));
        });

      coucheLocalites
        .querySelectorAll(".lcdp-carte-dynamique__localite-label")
        .forEach((libelle) => {
          const x = Number(libelle.dataset.pointX);
          const y = Number(libelle.dataset.pointY);

          libelle.setAttribute("font-size", String(tailleLibelle));

          if (carteMobile) {
            libelle.setAttribute("x", String(x));
            libelle.setAttribute("y", String(y - decalageLibelle));
            libelle.setAttribute("text-anchor", "middle");
          } else {
            libelle.setAttribute("x", String(x + decalageLibelle));
            libelle.setAttribute("y", String(y));
            libelle.setAttribute("text-anchor", "start");
          }
        });
    }

    function zoomer(facteur) {
      const [x, y, largeur, hauteur] = viewBoxCourante;
      const centreX = x + largeur / 2;
      const centreY = y + hauteur / 2;
      const largeurMin = Math.max(0.25, viewBoxInitiale[2] / 12);
      const hauteurMin = Math.max(0.25, viewBoxInitiale[3] / 12);
      const largeurFinale = Math.min(
        viewBoxLimite[2],
        Math.max(largeurMin, largeur * facteur)
      );
      const hauteurFinale = Math.min(
        viewBoxLimite[3],
        Math.max(hauteurMin, hauteur * facteur)
      );

      viewBoxCourante = [
        centreX - largeurFinale / 2,
        centreY - hauteurFinale / 2,
        largeurFinale,
        hauteurFinale
      ];
      appliquerViewBox();
    }

    boutonZoomPlus.addEventListener("click", () => zoomer(0.82));
    boutonZoomMoins.addEventListener("click", () => zoomer(1.22));

    let glissement = null;
    let pincementTactile = null;

    function distanceEntrePointeurs(a, b) {
      return Math.hypot(b.x - a.x, b.y - a.y);
    }

    function centreEntrePointeurs(a, b) {
      return {
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2
      };
    }

    function bornerDimensionsViewBox(largeur, hauteur) {
      const largeurMin = Math.max(0.25, viewBoxInitiale[2] / 12);
      const hauteurMin = Math.max(0.25, viewBoxInitiale[3] / 12);

      return {
        largeur: Math.min(viewBoxLimite[2], Math.max(largeurMin, largeur)),
        hauteur: Math.min(viewBoxLimite[3], Math.max(hauteurMin, hauteur))
      };
    }

    function convertirTouchEnPoint(touch) {
      return {
        x: touch.clientX,
        y: touch.clientY
      };
    }

    function demarrerPincementTactile(touches) {
      if (!touches || touches.length < 2) {
        pincementTactile = null;
        return;
      }

      const premier = convertirTouchEnPoint(touches[0]);
      const second = convertirTouchEnPoint(touches[1]);
      const distance = distanceEntrePointeurs(premier, second);

      if (!(distance > 0)) {
        pincementTactile = null;
        return;
      }

      const centre = centreEntrePointeurs(premier, second);
      const rect = svg.getBoundingClientRect();
      const largeurEcran = Math.max(1, rect.width);
      const hauteurEcran = Math.max(1, rect.height);

      pincementTactile = {
        distance,
        viewBox: [...viewBoxCourante],
        ancreX:
          viewBoxCourante[0] +
          ((centre.x - rect.left) / largeurEcran) * viewBoxCourante[2],
        ancreY:
          viewBoxCourante[1] +
          ((centre.y - rect.top) / hauteurEcran) * viewBoxCourante[3]
      };
    }

    svg.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "touch") {
        return;
      }

      const cible = event.target instanceof Element ? event.target : null;

      if (cible?.closest(".lcdp-carte-dynamique__marker")) {
        return;
      }

      svg.setPointerCapture(event.pointerId);
      glissement = {
        x: event.clientX,
        y: event.clientY,
        viewBox: [...viewBoxCourante]
      };
      svg.classList.add("is-dragging");
    });

    svg.addEventListener("pointermove", (event) => {
      if (event.pointerType === "touch" || !glissement) {
        return;
      }

      const largeurEcran = Math.max(1, svg.getBoundingClientRect().width);
      const hauteurEcran = Math.max(1, svg.getBoundingClientRect().height);
      const dx = (event.clientX - glissement.x) * glissement.viewBox[2] / largeurEcran;
      const dy = (event.clientY - glissement.y) * glissement.viewBox[3] / hauteurEcran;

      viewBoxCourante = [
        glissement.viewBox[0] - dx,
        glissement.viewBox[1] - dy,
        glissement.viewBox[2],
        glissement.viewBox[3]
      ];
      appliquerViewBox();
    });

    function terminerInteractionPointeur(event) {
      if (event?.pointerType === "touch") {
        return;
      }

      if (
        glissement &&
        event?.pointerId !== undefined &&
        svg.hasPointerCapture(event.pointerId)
      ) {
        svg.releasePointerCapture(event.pointerId);
      }

      glissement = null;
      svg.classList.remove("is-dragging");
    }

    svg.addEventListener("pointerup", terminerInteractionPointeur);
    svg.addEventListener("pointercancel", terminerInteractionPointeur);

    svg.addEventListener("touchstart", (event) => {
      if (event.touches.length < 2) {
        pincementTactile = null;
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      demarrerPincementTactile(event.touches);
    }, { passive: false });

    svg.addEventListener("touchmove", (event) => {
      if (event.touches.length < 2) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      if (!pincementTactile) {
        demarrerPincementTactile(event.touches);
      }

      if (!pincementTactile) {
        return;
      }

      const premier = convertirTouchEnPoint(event.touches[0]);
      const second = convertirTouchEnPoint(event.touches[1]);
      const distance = distanceEntrePointeurs(premier, second);
      const centre = centreEntrePointeurs(premier, second);

      if (!(distance > 0)) {
        return;
      }

      const facteur = pincementTactile.distance / distance;
      const dimensions = bornerDimensionsViewBox(
        pincementTactile.viewBox[2] * facteur,
        pincementTactile.viewBox[3] * facteur
      );

      const rect = svg.getBoundingClientRect();
      const largeurEcran = Math.max(1, rect.width);
      const hauteurEcran = Math.max(1, rect.height);

      viewBoxCourante = [
        pincementTactile.ancreX -
          ((centre.x - rect.left) / largeurEcran) * dimensions.largeur,
        pincementTactile.ancreY -
          ((centre.y - rect.top) / hauteurEcran) * dimensions.hauteur,
        dimensions.largeur,
        dimensions.hauteur
      ];

      appliquerViewBox();
    }, { passive: false });

    svg.addEventListener("touchend", (event) => {
      if (event.touches.length >= 2) {
        demarrerPincementTactile(event.touches);
      } else {
        pincementTactile = null;
      }
    }, { passive: true });

    svg.addEventListener("touchcancel", () => {
      pincementTactile = null;
    }, { passive: true });

    const bloquerZoomNavigateurDansCarte = (event) => {
      event.preventDefault();
      event.stopPropagation();
    };

    svg.addEventListener("gesturestart", bloquerZoomNavigateurDansCarte, {
      passive: false
    });
    svg.addEventListener("gesturechange", bloquerZoomNavigateurDansCarte, {
      passive: false
    });
    svg.addEventListener("gestureend", bloquerZoomNavigateurDansCarte, {
      passive: false
    });

    window.addEventListener("resize", actualiserTailleElementsCarte);
    const observateurDimensionsCarte = typeof ResizeObserver === "function"
      ? new ResizeObserver(() => actualiserTailleElementsCarte())
      : null;
    observateurDimensionsCarte?.observe(svg);

    // Source commune aux deux cartes : localités validées par le service.
    // Une localité par département, avec coordonnées et libellé obligatoires.
    const localitesDejaTracees = new Set();
    (Array.isArray(parc.localitesCarte) ? parc.localitesCarte : [])
      .forEach((localite) => {
        const nom = nettoyerTexte(localite?.nom);
        const latitude = localite?.latitude;
        const longitude = localite?.longitude;
        if (!nom || latitude == null || longitude == null ||
            String(latitude).trim() === "" || String(longitude).trim() === "") return;
        const point = projeterCoordonnee(longitude, latitude);
        if (!point) return;
        const cle = nettoyerDepartement(localite?.dptmt || parc.dptmt || parc.departement);
        if (localitesDejaTracees.has(cle)) return;
        localitesDejaTracees.add(cle);

        const groupe = creerElementSvg("g");
        groupe.setAttribute("aria-label", "Localité : " + nom);
        const marker = creerElementSvg("circle");
        marker.setAttribute("cx", String(point.x));
        marker.setAttribute("cy", String(point.y));
        marker.setAttribute("r", "0.1");
        marker.setAttribute("class", "lcdp-carte-dynamique__localite-marker");
        const titre = creerElementSvg("title");
        titre.textContent = "Localité : " + nom;
        marker.appendChild(titre);

        const libelle = creerElementSvg("text");
        libelle.setAttribute("x", String(point.x));
        libelle.setAttribute("y", String(point.y));
        libelle.setAttribute("dominant-baseline", "middle");
        libelle.setAttribute("class", "lcdp-carte-dynamique__localite-label");
        libelle.dataset.pointX = String(point.x);
        libelle.dataset.pointY = String(point.y);
        libelle.textContent = nom.toLocaleUpperCase("fr");

        groupe.appendChild(marker);
        groupe.appendChild(libelle);
        coucheLocalites.appendChild(groupe);
      });

    let numeroCard = 0;
    let carteDetruite = false;

    function fermerCardParc() {
      numeroCard += 1;
      cardSlot.innerHTML = "";
      cardSlot.hidden = true;
      cardSlot.classList.remove("is-open");
    }

    async function ouvrirCardParc(parcCarte) {
      const numero = ++numeroCard;
      if (typeof options.creerCardParcCarte === "function") {
        const card = await options.creerCardParcCarte(parcCarte);
        if (carteDetruite || numero !== numeroCard || !card) return;
        cardSlot.replaceChildren(card);
        cardSlot.hidden = false;
        cardSlot.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
        return;
      }
      const card = (await obtenirTemplateCardParcFiche(options)).cloneNode(true);
      if (carteDetruite || numero !== numeroCard) return;
      card.classList.add("lcdp-box-card-parc--carte-publique");
      card.removeAttribute("data-action");
      card.removeAttribute("tabindex");
      const image = card.querySelector("[data-lcdp-card-parc-image]");
      const media = card.querySelector(".lcdp-box-card-parc__media");
      const titre = card.querySelector("[data-lcdp-card-parc-title]");
      const meta = card.querySelector("[data-lcdp-card-parc-meta]");
      const description = card.querySelector(
        "[data-lcdp-card-parc-description]"
      );
      const actions = card.querySelector(
        ".lcdp-card-actions"
      );
      const badgePrepa = card.querySelector(
        "[data-lcdp-card-parc-badge-prepa]"
      );
      const nomParc = nettoyerTexte(parcCarte?.nom || parcCarte?.nomparc) || "Parc";
      const departement = nettoyerDepartement(parcCarte?.dptmt || parcCarte?.departement);
      // Les noms en base peuvent déjà finir par « - 45 » ou « (45) ».
      // Le titre ne doit jamais redoubler « Parc de » (préfixe du template).
      const suffixe = departement
        ? new RegExp("(?:\\s*[-–—]\\s*|\\s*\\()" + departement + "\\)?\\s*$", "i")
        : null;
      const nomSansNumero = suffixe ? nomParc.replace(suffixe, "").trim() : nomParc;
      const titreClassique = nomParcAffiche(nomSansNumero + (departement ? " (" + departement + ")" : ""));

      if (titre) {
        const titreComplet = titre.closest(".lcdp-box-card-parc__title");
        if (titreComplet) titreComplet.textContent = titreClassique;
        else titre.textContent = titreClassique;
      }
      // Modèle de cartouche identique à PLANIFIER, quel que soit l'espace :
      // photo et nom complet en majuscules, préfixe compris.
      if (media) {
        media.classList.add("lcdp-box-card-parc__media--avec-nom");
        const nomImage = card.querySelector("[data-lcdp-card-parc-nom-image]");
        if (nomImage) {
          nomImage.textContent = window.LCDP_nomParcPhoto(nomSansNumero + (departement ? " (" + departement + ")" : ""));
        }
        card.querySelector(".lcdp-box-card-parc__body")?.remove();
      }

      if (meta) {
        meta.remove();
      }

      if (description) {
        description.remove();
      }

      if (actions) {
        actions.remove();
      }

      if (badgePrepa && options.carteFicheVueDediee) {
        badgePrepa.remove();
      } else if (badgePrepa) {
        const statutCarte = nettoyerTexte(parcCarte?.statut).toLowerCase();
        const projet = statutCarte === "prepa";
        let nouveau = false;
        if (statutCarte === "enligne" && parcCarte?.datestatut) {
          const debut = new Date(parcCarte.datestatut);
          if (Number.isFinite(debut.getTime())) {
            const fin = new Date(debut.getTime());
            const jour = debut.getUTCDate();
            fin.setUTCDate(1);
            fin.setUTCMonth(fin.getUTCMonth() + 2);
            const dernierJour = new Date(Date.UTC(
              fin.getUTCFullYear(), fin.getUTCMonth() + 1, 0
            )).getUTCDate();
            fin.setUTCDate(Math.min(jour, dernierJour));
            nouveau = Date.now() >= debut.getTime() && Date.now() < fin.getTime();
          }
        }
        badgePrepa.hidden = !projet && !nouveau;
        badgePrepa.textContent = projet ? "PROJET" : "NOUVEAU";
        badgePrepa.classList.toggle("lcdp-box-card-parc__badge--nouveau", nouveau);
      }

      if (image) {
        const src = construireUrlImageCardParcFiche(
          options,
          parcCarte
        );

        const imageDefaut = construireUrlObjetFiche(options, "/IMAG/PARC/cardlogo.webp");
        if (options.sansSubstitution === true && !(await verifierPhotoFiche(src, options))) {
          if (carteDetruite || numero !== numeroCard) return;
          cardSlot.replaceChildren();
          cardSlot.hidden = true;
          return;
        }
        if (carteDetruite || numero !== numeroCard) return;
        image.addEventListener("error", () => {
          if (options.sansSubstitution === true) {
            if (numero === numeroCard) { cardSlot.replaceChildren(); cardSlot.hidden = true; }
            return;
          }
          if (image.src !== new URL(imageDefaut, document.baseURI).href) {
            image.src = imageDefaut;
          } else if (media) {
            media.hidden = true;
          }
        });
        image.alt = "Image du parc " + nomParc;
        image.src = src || imageDefaut;
      }

      if (options.carteFicheVueDediee) {
        // Recto officiel du diaporama : on réutilise son gabarit et
        // le média de la Card Parc (photo, légende et badge).
        const recto = fragmentRecto?.querySelector("[data-lcdp-card-recto-verso]")?.cloneNode(true);
        const ouvrirRecto = recto?.querySelector("[data-lcdp-diaporama-retourner]");
        if (!recto || !ouvrirRecto || !media) {
          throw new Error("Recto officiel de la Card Parc introuvable.");
        }
        recto.classList.add("lcdp-card-recto-verso--recto-seul");
        recto.querySelector("[data-lcdp-diaporama-dos-contenu]")?.replaceChildren();
        // Dans la vue Carte, la photo reste purement informative.
        // Remplacer le bouton du recto par un élément non interactif :
        // aucun clic, retour Fiche ou focus clavier sur l'image.
        const photoStatique = document.createElement("div");
        photoStatique.className = ouvrirRecto.className;
        photoStatique.classList.add("lcdp-carte-dynamique__photo-statique");
        photoStatique.appendChild(media);
        ouvrirRecto.replaceWith(photoStatique);
        cardSlot.replaceChildren(recto);
        cardSlot.hidden = false;
        cardSlot.removeAttribute("hidden");
        return;
      }

      const boutonFermerCard = document.createElement("button");
      boutonFermerCard.type = "button";
      boutonFermerCard.className =
        "lcdp-carte-dynamique__card-close";
      boutonFermerCard.textContent = "×";
      boutonFermerCard.setAttribute(
        "aria-label",
        "Fermer la Card Parc"
      );
      boutonFermerCard.addEventListener(
        "click",
        fermerCardParc
      );

      cardSlot.replaceChildren(
        boutonFermerCard,
        card
      );
      cardSlot.hidden = false;
      cardSlot.removeAttribute("hidden");
      cardSlot.classList.add("is-open");
    }

    const idParcActif = nettoyerTexte(parc.idparc || parc.id);
    const parcsDepartement = Array.isArray(parc.parcsDepartement) && parc.parcsDepartement.length
      ? parc.parcsDepartement
      : [parc];
    const parcsCarteParId = new Map();

    parcsDepartement.forEach((parcCarte) => {
      const idparc = nettoyerTexte(parcCarte?.idparc || parcCarte?.id);

      if (idparc) {
        parcsCarteParId.set(idparc, parcCarte);
      }
    });

    function ajouterMarqueurParc(parcCarte, estParcActif) {
      const longitude = parcCarte.lngparc ?? parcCarte.longitude ?? parcCarte.lngloc;
      const latitude = parcCarte.latparc ?? parcCarte.latitude ?? parcCarte.latloc;
      if (options.carteNavigation && (
        longitude == null || latitude == null ||
        String(longitude).trim() === "" || String(latitude).trim() === ""
      )) return;
      const rayonKm = Number(svg.dataset.lcdpCarteRayonZoneKm || 15);
      const point = projeterCoordonnee(longitude, latitude, rayonKm);

      if (!point) return;

      const idparc = nettoyerTexte(parcCarte.idparc || parcCarte.id);
      const groupe = creerElementSvg("g");
      groupe.dataset.idparc = idparc;

      const marker = creerElementSvg("circle");
      marker.setAttribute("cx", String(point.x));
      marker.setAttribute("cy", String(point.y));
      marker.setAttribute("r", String(point.rayonZone));
      marker.setAttribute("class", "lcdp-carte-dynamique__marker");
      marker.dataset.idparc = idparc;
      marker.dataset.statut = nettoyerTexte(parcCarte.statut).toLowerCase();
      marker.classList.toggle("is-validcarte", parcCarte.validcarte === true);
      marker.classList.toggle(
        "lcdp-carte-dynamique__marker--parc-actif",
        estParcActif
      );
      marker.setAttribute("focusable", "false");
      marker.setAttribute("tabindex", "-1");
      marker.setAttribute("aria-hidden", "true");
      if (options.carteNavigation) {
        marker.setAttribute("focusable", "true");
        marker.setAttribute("tabindex", "0");
        marker.removeAttribute("aria-hidden");
        marker.setAttribute("role", "button");
        marker.setAttribute("aria-label", "Afficher " + (parcCarte.nom || parcCarte.nomparc || "le parc") + " — zone indicative de localisation");
        marker.addEventListener("keydown", (event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          event.stopPropagation();
          ouvrirCardParc(parcCarte).catch(console.error);
        });
      }

      groupe.appendChild(marker);
      coucheParcs.appendChild(groupe);
    }

    const parcsSecondaires = [];
    let parcCourant = null;

    parcsDepartement.forEach((parcCarte) => {
      const idparc = nettoyerTexte(parcCarte.idparc || parcCarte.id);

      if (idparc && idparc === idParcActif) {
        parcCourant = parcCarte;
        return;
      }

      parcsSecondaires.push(parcCarte);
    });

    parcsSecondaires.forEach((parcCarte) => {
      ajouterMarqueurParc(parcCarte, false);
    });

    if (!options.carteNavigation || parcCourant) {
      ajouterMarqueurParc(parcCourant || parc, !options.carteNavigation);
    }

    svg.addEventListener("click", (event) => {
      const cible = event.target instanceof Element ? event.target : null;
      const marker = cible?.closest(".lcdp-carte-dynamique__marker");

      if (!marker) return;

      event.preventDefault();
      event.stopPropagation();

      const parcCarte = parcsCarteParId.get(
        nettoyerTexte(marker.dataset.idparc)
      );

      if (parcCarte) {
        ouvrirCardParc(parcCarte).catch(console.error);
      }
    });

    svg.setAttribute(
      "aria-label",
      "Carte du département " + (codeDepartement || "du parc")
    );

    appliquerViewBox();
    let controleurEchelle;
    try {
      if (!window.LCDP_carteEchelle) {
        chargementEchelleCarte ||= chargerScriptUneFois(construireUrlObjetFiche(options, "/JSBASE/04-carte-echelle.js")).catch(error => {
          chargementEchelleCarte = null;
          throw error;
        });
        await chargementEchelleCarte;
      }
      controleurEchelle = window.LCDP_carteEchelle?.initialiser(carte);
    } catch (error) {
      console.warn("Échelle cartographique indisponible.", error);
    }
    if (options.carteFicheVueDediee) {
      // Premier affichage : le recto du parc actif est déjà visible.
      await ouvrirCardParc(parcCourant || parc);
    }
    return {
      detruire() {
        carteDetruite = true;
        numeroCard += 1;
        window.removeEventListener("resize", actualiserTailleElementsCarte);
        observateurDimensionsCarte?.disconnect();
        controleurEchelle?.detruire();
      }
    };
  }


  function ouvrirFicheParcDepuisCarte(parcCarte) {
    const idparc = nettoyerTexte(
      parcCarte?.idparc || parcCarte?.id
    );

    if (!idparc) {
      return;
    }

    const url = construireUrlAvecParc(
      construireUrlSite(
        "/ESPACE-PUBLIC/fiche-parc.html"
      ),
      parcCarte,
      consultationParc ? { contexte: "parc" } : {}
    );

    window.location.href = url;
  }

  function construireUrlImageCardParc(parcCarte) {
    const chemin = construireCheminImageParc(
      parcCarte,
      "card1.webp"
    );

    return construireUrlSite("/OBJET" + (chemin || "/IMAG/PARC/cardlogo.webp"));
  }

  function projeterCoordonnee(longitude, latitude, rayonKm = 0) {
    const lon = Number(longitude);
    const lat = Number(latitude);

    if (longitude == null || latitude == null ||
        String(longitude).trim() === "" || String(latitude).trim() === "" ||
        !Number.isFinite(lon) || !Number.isFinite(lat)) {
      return null;
    }

    const latitudeBornee = Math.max(-85.05112878, Math.min(85.05112878, lat));
    const latitudeRadians = latitudeBornee * Math.PI / 180;
    const sinus = Math.sin(latitudeRadians);

    return {
      x: ((lon + 180) / 360) * 1000,
      y: (0.5 - Math.log((1 + sinus) / (1 - sinus)) / (4 * Math.PI)) * 1000,
      // Rayon en unités Mercator, indépendant du zoom et de la sélection.
      rayonZone: rayonKm * 1000 / (2 * Math.PI * 6371.0088 * Math.cos(latitudeRadians))
    };
  }

  function construireTraceGeometrie(geometry) {
    const type = String(geometry?.type || "");
    const coordinates = geometry?.coordinates;
    const parties = [];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    function ajouterAnneau(anneau) {
      if (!Array.isArray(anneau) || anneau.length < 3) return;

      const points = anneau
        .map((coord) => projeterCoordonnee(coord?.[0], coord?.[1]))
        .filter(Boolean);

      if (points.length < 3) return;

      points.forEach((point) => {
        minX = Math.min(minX, point.x);
        minY = Math.min(minY, point.y);
        maxX = Math.max(maxX, point.x);
        maxY = Math.max(maxY, point.y);
      });

      parties.push(
        "M " + points.map((point) => point.x.toFixed(4) + " " + point.y.toFixed(4)).join(" L ") + " Z"
      );
    }

    if (type === "Polygon" && Array.isArray(coordinates)) {
      coordinates.forEach(ajouterAnneau);
    } else if (type === "MultiPolygon" && Array.isArray(coordinates)) {
      coordinates.forEach((polygone) => {
        if (Array.isArray(polygone)) polygone.forEach(ajouterAnneau);
      });
    }

    if (!parties.length || ![minX, minY, maxX, maxY].every(Number.isFinite)) {
      return null;
    }

    return { d: parties.join(" "), bbox: [minX, minY, maxX, maxY] };
  }

  function fusionnerBbox(boxes) {
    const valides = boxes.filter((bbox) => Array.isArray(bbox) && bbox.length === 4 && bbox.every(Number.isFinite));
    if (!valides.length) return null;

    return [
      Math.min(...valides.map((bbox) => bbox[0])),
      Math.min(...valides.map((bbox) => bbox[1])),
      Math.max(...valides.map((bbox) => bbox[2])),
      Math.max(...valides.map((bbox) => bbox[3]))
    ];
  }

  function bboxVersViewBox(bbox, ratioMarge = 0.12) {
    if (!bbox) return null;

    const largeur = Math.max(0.5, bbox[2] - bbox[0]);
    const hauteur = Math.max(0.5, bbox[3] - bbox[1]);
    const marge = Math.max(0.35, Math.max(largeur, hauteur) * ratioMarge);

    return [
      bbox[0] - marge,
      bbox[1] - marge,
      largeur + marge * 2,
      hauteur + marge * 2
    ];
  }

  function creerElementSvg(nom) {
    return document.createElementNS("http://www.w3.org/2000/svg", nom);
  }

  function creerConteneurActionsFicheParc() {
    const conteneur = document.createElement("div");
    conteneur.className =
      "lcdp-box-fiche-parc__actions-style " +
      "lcdp-card--commandes";

    const actions = document.createElement("div");
    actions.className =
      "lcdp-card-actions " +
      "lcdp-card-actions--reserver " +
      "lcdp-box-fiche-parc__actions-grid";

    conteneur.appendChild(actions);

    return { conteneur, actions };
  }

  function creerActionsFicheParc(parc, options = {}) {
    const structure = creerConteneurActionsFicheParc();

    const actionPartager = creerActionPartagerFicheParc(options);
    actionPartager.addEventListener("click", () => {
      executerActionFiche(
        options.onPartager || partagerFicheParc,
        parc
      );
    });

    const boutonPlanning = creerBoutonActionFicheParc(
      {
        libelle: "Planifier",
        ariaLabel: "Planifier un accès",
        icone: "planning",
        variante: "orange-contour"
      },
      options
    );
    boutonPlanning.addEventListener("click", () => {
      executerActionFiche(
        options.onPlanning || ouvrirPlanningPublic,
        parc
      );
    });

    const boutonReserver = creerBoutonActionFicheParc(
      {
        libelle: "RÉSERVER",
        ariaLabel: "Réserver dans ce parc",
        icone: "reserver",
        variante: "orange-plein"
      },
      options
    );
    boutonReserver.addEventListener("click", () => {
      executerActionFiche(
        options.onReserver || ouvrirReservationMembre,
        parc
      );
    });

    structure.actions.appendChild(actionPartager);
    structure.actions.appendChild(boutonPlanning);
    structure.actions.appendChild(boutonReserver);

    return structure.conteneur;
  }

  function creerBoutonActionFicheParc(
    configuration,
    options = {}
  ) {
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className =
      "lcdp-button " +
      "lcdp-card-action " +
      "lcdp-card-action--" +
      configuration.variante;
    bouton.setAttribute(
      "aria-label",
      configuration.ariaLabel || configuration.libelle
    );
    bouton.setAttribute("data-lcdp-tooltip", configuration.ariaLabel || configuration.libelle);

    const icone = document.createElement("img");
    icone.className =
      "lcdp-card-action-icone " +
      "lcdp-card-action-icone--" +
      configuration.icone;
    icone.src = construireUrlObjetFiche(
      options,
      "/IMAG/PICTO/picto-" +
        configuration.icone +
        ".svg"
    );
    icone.alt = "";
    icone.width = 22;
    icone.height = 22;
    icone.decoding = "async";
    icone.draggable = false;
    icone.setAttribute("aria-hidden", "true");

    const libelle = document.createElement("span");
    libelle.className =
      "lcdp-card-action-libelle";
    libelle.textContent = configuration.libelle;

    bouton.appendChild(icone);
    bouton.appendChild(libelle);

    return bouton;
  }

  function creerActionPartagerFicheParc(options = {}) {
    return creerBoutonActionFicheParc(
      {
        libelle: "Partager",
        ariaLabel: "Partager la page du parc",
        icone: "partager",
        variante: "vert-contour"
      },
      options
    );
  }


  function normaliserModeUsagePlanning(options = {}) {
    if (options.modeUsage === MODE_USAGE_ADMIN) return MODE_USAGE_ADMIN;
    return options.modeUsage === MODE_USAGE_MEMBRE
      ? MODE_USAGE_MEMBRE
      : MODE_USAGE_PUBLIC;
  }

  function contexteApiDepuisModeUsage(options = {}) {
    return normaliserModeUsagePlanning(options) ===
      MODE_USAGE_MEMBRE
      ? "membre"
      : "public";
  }

  function convertirCleMoisPlanning(valeur) {
    const match = String(valeur || "")
      .trim()
      .match(/^(\d{4})-(\d{2})$/);

    if (!match) {
      return null;
    }

    const annee = Number(match[1]);
    const mois = Number(match[2]);

    if (
      !Number.isInteger(annee) ||
      !Number.isInteger(mois) ||
      mois < 1 ||
      mois > 12
    ) {
      return null;
    }

    return { annee, mois };
  }

  async function chargerDroitsPlanningCommun(
    parc,
    options = {}
  ) {
    if (
      typeof options.chargerDroitsPlanning ===
      "function"
    ) {
      return options.chargerDroitsPlanning(parc);
    }

    if (!endpointPlanningParc) {
      throw new Error(
        "Le service planning parc n’est pas configuré."
      );
    }

    const idparc = nettoyerTexte(
      parc?.idparc ||
      parc?.id
    );

    if (!idparc) {
      throw new Error("Identifiant du parc manquant.");
    }

    const contexte =
      contexteApiDepuisModeUsage(options);
    const url =
      endpointPlanningParc +
      "/droits-planning?idparc=" +
      encodeURIComponent(idparc) +
      "&contexte=" +
      encodeURIComponent(contexte) +
      "&token=" +
      encodeURIComponent(tokenPartage) +
      "&ctx=" +
      encodeURIComponent(contextePartage);
    const reponse = await fetch(url, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers: construireHeadersAccesPartage({
        "Accept": "application/json"
      })
    });
    const data =
      await reponse.json().catch(() => null);

    if (
      !reponse.ok ||
      !data ||
      (data.ok !== true &&
        data.success !== true) ||
      !data.droitsPlanning
    ) {
      throw new Error(
        nettoyerTexte(data?.message) ||
        "Impossible de déterminer la période consultable."
      );
    }

    return data.droitsPlanning;
  }

  async function afficherLimiteHorizonPlanning(
    etatPlanning,
    options = {}
  ) {
    const droits =
      etatPlanning?.droitsPlanning || {};
    if (etatPlanning?.modeUsage === MODE_USAGE_MEMBRE && typeof options.onLimiteHorizon === "function") {
      await options.onLimiteHorizon(droits);
      return;
    }
    let message = "";

    if (etatPlanning?.modeUsage === MODE_USAGE_ADMIN) {
      message = "Vous avez atteint la limite de consultation du planning."; 
    } else if (
      etatPlanning?.modeUsage ===
      MODE_USAGE_PUBLIC
    ) {
      message =
        droits.sessionMembreActive === true
          ? "Les mois suivants sont consultables depuis la rubrique Réserver de votre espace membre."
          : "Vous devez être connecté à votre espace membre pour consulter les mois suivants.";
    } else {
      message = droits.abonnementActif
        ? "Votre abonnement ne permet pas de consulter le mois suivant."
        : "Vous n'avez pas d'abonnement pour voir le mois suivant.";
    }

    if (
      typeof options.onInformation ===
      "function"
    ) {
      await options.onInformation(message);
      return;
    }

    await afficherAlerteFicheParc(
      message,
      "orange",
      "OK",
      { profil: "information", titre: "Consultation du planning" }
    );
  }

  async function rendrePlanningParcDansConteneur(
    slot,
    parc,
    options = {}
  ) {
    if (!slot) {
      throw new Error("Slot planning parc introuvable.");
    }

    if (normaliserModeUsagePlanning(options) === MODE_USAGE_PUBLIC) {
      await afficherBlocageReservationPublique();
      return;
    }

    const droitsPlanning =
      await chargerDroitsPlanningCommun(
        parc,
        options
      );
    const moisMinimum =
      convertirCleMoisPlanning(
        droitsPlanning.moisMinimum
      );
    const moisMaximum =
      convertirCleMoisPlanning(
        droitsPlanning.moisMaximum
      );

    if (!moisMinimum || !moisMaximum) {
      throw new Error(
        "Bornes de consultation du planning indisponibles."
      );
    }

    const etatPlanning = {
      parc,
      annee: moisMinimum.annee,
      mois: moisMinimum.mois,
      planning: [],
      droitsPlanning,
      modeUsage:
        normaliserModeUsagePlanning(options),
      moisMinimum,
      moisMaximum
    };

    await afficherMoisPlanningParcCommun(
      slot,
      etatPlanning,
      options
    );

    return etatPlanning;
  }


  async function afficherMoisPlanningParcCommun(
    slot,
    etatPlanning,
    options
  ) {
    slot.innerHTML = "";
    slot.classList.add("lcdp-fiche-parc__planning-slot");

    const fragment = await chargerFragmentObjetFiche(
      options,
      "/HTMLBASE/04-calendrier-mois.html"
    );
    slot.appendChild(fragment);

    const calendrier = slot.querySelector(
      "[data-lcdp-box-calendrier-mois]"
    );
    const commande = slot.querySelector(
      "[data-lcdp-calendrier-mois-commande]"
    );
    const titre = slot.querySelector(
      "[data-lcdp-calendrier-mois-title]"
    );
    const meta = slot.querySelector(
      "[data-lcdp-calendrier-mois-meta]"
    );
    const boutonFermer = slot.querySelector(
      "[data-lcdp-calendrier-mois-close]"
    );
    const boutonPrecedent = slot.querySelector(
      "[data-lcdp-calendrier-mois-prev]"
    );
    const boutonSuivant = slot.querySelector(
      "[data-lcdp-calendrier-mois-next]"
    );
    const moisCourant = slot.querySelector(
      "[data-lcdp-calendrier-mois-current]"
    );
    const message = slot.querySelector(
      "[data-lcdp-calendrier-mois-message]"
    );
    const grille = slot.querySelector(
      "[data-lcdp-calendrier-mois-grid]"
    );

    if (
      !calendrier ||
      !commande ||
      !titre ||
      !meta ||
      !boutonFermer ||
      !boutonPrecedent ||
      !boutonSuivant ||
      !moisCourant ||
      !message ||
      !grille
    ) {
      throw new Error("Structure calendrier mensuel incomplète.");
    }

    calendrier.dataset.lcdpPlanningParcLecture = "true";
    const lectureAdminDirecte = etatPlanning.modeUsage === MODE_USAGE_ADMIN &&
      !slot.closest("[data-lcdp-box-shift-detail-parc]");
    if (!lectureAdminDirecte) {
      calendrier.classList.add("lcdp-box-calendrier-mois--shift-detail");
    }

    const shiftDetail = calendrier.closest(
      "[data-lcdp-box-shift-detail-parc]"
    );
    shiftDetail?.classList.remove(
      "lcdp-box-shift-detail-parc--planning-jour"
    );

    const nomParc = nettoyerTexte(
      etatPlanning.parc?.nom ||
      etatPlanning.parc?.nomparc ||
      "Parc"
    ) || "Parc";
    titre.textContent = etatPlanning.modeUsage === MODE_USAGE_ADMIN
      ? "Planning — " + nomParc
      : "Planifier un accès";
    meta.hidden = true;
    meta.textContent = "";
    boutonFermer.hidden = !lectureAdminDirecte;
    if (lectureAdminDirecte && typeof options.onFermerPlanning === "function") {
      boutonFermer.addEventListener("click", options.onFermerPlanning);
    }

    titre.insertAdjacentElement("afterend", commande);
    commande.classList.add(
      "lcdp-fiche-parc__commande-detail",
      "lcdp-box-legende-host"
    );
    commande.replaceChildren();
    if (etatPlanning.modeUsage !== MODE_USAGE_ADMIN) {
      commande.appendChild(creerActionsPlanningParcCommun(etatPlanning.parc, options));
    }
    commande.appendChild(creerEtapePlanning(etatPlanning.modeUsage === MODE_USAGE_ADMIN
      ? "Etape 1 - Date à consulter" : "Etape 1 - Date à planifier"));
    commande.appendChild(
      await chargerLegendePlanningParcCommun(options, true)
    );

    function actualiserNavigation() {
      const auMinimum = moisPlanningCommunIdentique(
        etatPlanning,
        etatPlanning.moisMinimum
      );
      const moisPrecedentEntierementPasse =
        moisPrecedentPlanningCommunEntierementPasse(
          etatPlanning
        );
      const precedentInterdit =
        auMinimum || moisPrecedentEntierementPasse;
      const auMaximum = moisPlanningCommunIdentique(
        etatPlanning,
        etatPlanning.moisMaximum
      );

      boutonPrecedent.disabled = precedentInterdit;
      boutonPrecedent.setAttribute(
        "aria-disabled",
        precedentInterdit ? "true" : "false"
      );
      // Au dernier mois, le clic explique la limite sans demander le mois interdit.
      boutonSuivant.disabled = false;
      boutonSuivant.setAttribute(
        "aria-disabled",
        "false"
      );
      boutonSuivant.dataset.lcdpHorizonLimite =
        auMaximum ? "true" : "false";
    }

    async function actualiserMois() {
      const courant = dateAujourdhuiIso().slice(0, 7).split("-").map(Number);
      const decalage = (etatPlanning.annee - courant[0]) * 12 + etatPlanning.mois - courant[1];
      const libelle = document.createElement("span");
      libelle.textContent = decalage === 0 ? "Mois M" : "Mois M+" + decalage;
      const dateMois = document.createElement("strong");
      dateMois.className = "lcdp-box-calendrier-mois__date-reelle";
      const dateTexte = formaterMoisAnnee(etatPlanning.annee, etatPlanning.mois);
      dateMois.textContent = dateTexte.charAt(0).toUpperCase() + dateTexte.slice(1);
      moisCourant.replaceChildren(libelle, dateMois);
      message.hidden = true;
      message.textContent = "";
      grille.classList.add(
        "lcdp-box-calendrier-mois__grid--loading"
      );
      grille.setAttribute("aria-busy", "true");

      try {
        const planning = await chargerPlanningMoisCommun(
          etatPlanning,
          options
        );
        etatPlanning.planning = planning;
        remplirGrillePlanningParcCommun(
          grille,
          etatPlanning,
          planning,
          options,
          slot
        );
      } catch (erreur) {
        console.error(
          "Erreur planning parc commun :",
          erreur
        );
        message.hidden = false;
        message.textContent =
          erreur?.message ||
          "Impossible de charger le planning du parc.";

        if (typeof options.onErreur === "function") {
          Promise.resolve(
            options.onErreur(message.textContent)
          ).catch(console.error);
        }
      } finally {
        grille.classList.remove(
          "lcdp-box-calendrier-mois__grid--loading"
        );
        grille.removeAttribute("aria-busy");
      }
    }

    boutonPrecedent.addEventListener("click", () => {
      if (
        moisPlanningCommunIdentique(
          etatPlanning,
          etatPlanning.moisMinimum
        ) ||
        moisPrecedentPlanningCommunEntierementPasse(
          etatPlanning
        )
      ) {
        return;
      }

      changerMois(etatPlanning, -1);
      actualiserNavigation();
      actualiserMois().catch(console.error);
    });

    boutonSuivant.addEventListener(
      "click",
      () => {
        if (
          moisPlanningCommunIdentique(
            etatPlanning,
            etatPlanning.moisMaximum
          )
        ) {
          afficherLimiteHorizonPlanning(
            etatPlanning,
            options
          ).catch(console.error);
          return;
        }

        changerMois(etatPlanning, 1);
        actualiserNavigation();
        actualiserMois().catch(console.error);
      }
    );

    actualiserNavigation();
    await actualiserMois();
  }

  function creerActionsPlanningParcCommun(parc, options) {
    const barre = document.createElement("div");
    barre.className =
      "lcdp-box-fiche-parc__actions-barre " +
      "lcdp-card--commandes";
    barre.setAttribute("aria-label", "Actions du parc");

    const boutonPresentation = creerBoutonActionFicheParc(
      {
        libelle: "Le parc",
        ariaLabel: "Revenir à la présentation du parc",
        icone: "presentation",
        variante: "vert-plein"
      },
      options
    );
    boutonPresentation.addEventListener("click", () => {
      executerActionFiche(
        options.onRetourPresentation,
        parc
      );
    });

    const actionPartager = creerActionPartagerFicheParc(options);
    actionPartager.addEventListener("click", () => {
      executerActionFiche(
        options.onPartager || partagerFicheParc,
        parc
      );
    });

    barre.appendChild(boutonPresentation);
    barre.appendChild(actionPartager);

    return barre;
  }

  async function chargerLegendePlanningParcCommun(options, expliquerSynthese = false) {

    const fragment = await chargerFragmentObjetFiche(
      options,
      "/HTMLBASE/04-legende.html"
    );
    const legende = fragment.querySelector(
      "[data-lcdp-box-legende]"
    );
    const contenu = fragment.querySelector(
      "[data-lcdp-legende-contenu]"
    );

    if (!legende || !contenu) {
      throw new Error("Structure Box Légende incomplète.");
    }

    legende.setAttribute("role", "group");
    legende.setAttribute(
      "aria-label",
      "Légende des couleurs du planning"
    );

    contenu.replaceChildren();
    const lignes = [
      [{libelle:"Accès des invités :"}],
      [{libelle:"Réservé"}, {libelle:"DUO",couleur:"bleu-fonce"}, {libelle:"COACH",couleur:"violet"}, {libelle:"FAMILLE",couleur:"orange-fonce"}],
      [{libelle:"Mixte"}, {libelle:"DUO/COACH",couleur:"bleu-clair"}, {libelle:"DUO/COACH/FAMILLE",couleur:"orange-clair"}],
      [{libelle:"vous avez déjà planifié cet horaire dans un parc",couleur:"vert",avant:true}],
      [{libelle:"membres qui ont planifié",couleur:"gris-fonce",avant:true}]
    ];
    for (const configurations of lignes) {
      const ligne = document.createElement("div"); ligne.className="lcdp-box-legende__ligne";
      for (const c of configurations) {
        const item=document.createElement("span"); item.className="lcdp-box-legende__item";
        const texte=document.createElement("span"); texte.className="lcdp-box-legende__libelle"; texte.textContent=c.libelle;
        const carre=document.createElement("span"); carre.className="lcdp-box-legende__carre lcdp-box-legende__carre--"+c.couleur;
        carre.setAttribute("aria-hidden","true");
        if(c.avant && c.couleur)item.append(carre,document.createTextNode(" "));
        item.append(texte); if(!c.avant && c.couleur)item.append(carre);
        ligne.append(item);
      }
      contenu.append(ligne);
    }

    return legende;
  }

  async function chargerPlanningMoisCommun(
    etatPlanning,
    options
  ) {
    if (typeof options.chargerPlanningMois === "function") {
      const planning = await options.chargerPlanningMois(
        etatPlanning
      );
      return Array.isArray(planning) ? planning : [];
    }

    if (!endpointPlanningParc) {
      throw new Error(
        "Le service planning parc n’est pas configuré."
      );
    }

    const idparc = nettoyerTexte(
      etatPlanning.parc?.idparc ||
      etatPlanning.parc?.id
    );

    if (!idparc) {
      throw new Error("Identifiant du parc manquant.");
    }

    const url =
      endpointPlanningParc +
      "/planning-parc-mois?idparc=" +
      encodeURIComponent(idparc) +
      "&annee=" +
      encodeURIComponent(etatPlanning.annee) +
      "&mois=" +
      encodeURIComponent(etatPlanning.mois) +
      "&token=" +
      encodeURIComponent(tokenPartage) +
      "&ctx=" +
      encodeURIComponent(contextePartage) +
      "&contexte=" +
      encodeURIComponent(
        contexteApiDepuisModeUsage(options)
      );
    const reponse = await fetch(url, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers: construireHeadersAccesPartage({
        "Accept": "application/json"
      })
    });
    const data = await reponse.json().catch(() => null);

    if (
      !reponse.ok ||
      !data ||
      (data.ok !== true && data.success !== true)
    ) {
      throw new Error(
        nettoyerTexte(data?.message) ||
        "Impossible de charger le planning du parc."
      );
    }

    return Array.isArray(data.planning)
      ? data.planning
      : [];
  }

  function remplirGrillePlanningParcCommun(
    grille,
    etatPlanning,
    planning,
    options,
    slotRacine
  ) {
    grille.innerHTML = "";

    const planningParDate = new Map(
      (Array.isArray(planning) ? planning : []).map(
        (jour) => [String(jour.date || ""), jour]
      )
    );
    const premierJour = new Date(
      etatPlanning.annee,
      etatPlanning.mois - 1,
      1
    );
    const nombreJours = new Date(
      etatPlanning.annee,
      etatPlanning.mois,
      0
    ).getDate();
    const decalageLundi =
      (premierJour.getDay() + 6) % 7;

    for (
      let index = 0;
      index < decalageLundi;
      index += 1
    ) {
      const vide = obtenirTemplateJourPlanning(options)
        .cloneNode(true);
      vide.classList.add(
        "lcdp-box-card-jour-in-calendrier-mois--empty"
      );
      vide.disabled = true;
      vide.setAttribute("aria-hidden", "true");
      grille.appendChild(vide);
    }

    for (
      let numeroJour = 1;
      numeroJour <= nombreJours;
      numeroJour += 1
    ) {
      const dateIso = construireDateIso(
        etatPlanning.annee,
        etatPlanning.mois,
        numeroJour
      );
      const planningJour = planningParDate.get(dateIso);
      const card = creerCardJourPlanningParcCommun(
        etatPlanning,
        dateIso,
        numeroJour,
        planningJour,
        options
      );

      if (!card.disabled) {
        card.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          ouvrirJourPlanningParcCommun(
            slotRacine,
            etatPlanning,
            dateIso,
            options
          ).catch(console.error);
        });
      }

      grille.appendChild(card);
    }
  }

  function obtenirTemplateJourPlanning(options) {
    const template =
      options.templateJourMois ||
      etatInteraction.templateJourMois;

    if (!template) {
      throw new Error(
        "Template jour du planning introuvable."
      );
    }

    return template;
  }

  function obtenirTemplateHeurePlanning(options) {
    const template =
      options.templateHeureJour ||
      etatInteraction.templateHeureJour;

    if (!template) {
      throw new Error(
        "Template horaire du planning introuvable."
      );
    }

    return template;
  }

  function creerCardJourPlanningParcCommun(
    etatPlanning,
    dateIso,
    numeroJour,
    planningJour,
    options
  ) {
    const card = obtenirTemplateJourPlanning(options)
      .cloneNode(true);
    const numero = card.querySelector(
      "[data-lcdp-card-jour-mois-number]"
    );
    const ouvert = Boolean(planningJour?.ouvert);
    const estPasse = dateIso < dateAujourdhuiIso();
    const estAujourdhui =
      dateIso === dateAujourdhuiIso();

    card.dataset.date = dateIso;
    card.dataset.idparc = nettoyerTexte(
      etatPlanning.parc?.idparc ||
      etatPlanning.parc?.id
    );
    card.dataset.lcdpPlanningCommun = "true";
    card.classList.add(
      "lcdp-box-card-jour-in-calendrier-mois--planning-lecture"
    );
    card.setAttribute(
      "aria-label",
      construireLibelleJourPlanning(dateIso, ouvert)
    );

    if (numero) {
      numero.textContent = String(numeroJour);
    }

    if (estAujourdhui) {
      card.classList.add(
        "lcdp-box-card-jour-in-calendrier-mois--today"
      );
    }

    const plagesOuvertes = Object.values(planningJour?.plages || {}).filter(p => p.ouverte === true);
    const complet = plagesOuvertes.length > 0 && plagesOuvertes.every(p => Number(p.jauge) >= 100);
    card.disabled = estPasse || !ouvert || complet;
    if (complet) card.setAttribute("data-lcdp-tooltip", "Toutes les plages sont complètes.");

    if (estPasse) {
      card.classList.add(
        "lcdp-box-card-jour-in-calendrier-mois--past"
      );
    }

    if (!ouvert) {
      card.classList.add(
        "lcdp-box-card-jour-in-calendrier-mois--closed"
      );
    }

    if (!card.disabled) {
      card.setAttribute("data-lcdp-tooltip", "Afficher le détail horaire de la journée");
      card.removeAttribute("aria-disabled");
    } else {
      card.setAttribute("aria-disabled", "true");
    }

    clesPlagesPlanning.forEach((nomPlage) => {
      const slot = card.querySelector(
        '[data-lcdp-card-jour-mois-slot="' +
        nomPlage +
        '"]'
      );

      if (!slot) {
        return;
      }

      slot.hidden = false;
      slot.className =
        "lcdp-box-card-jour-in-calendrier-mois__slot";
      slot.removeAttribute("style");
      slot.removeAttribute("data-lcdp-tooltip");
      appliquerRenduPlagePlanningCommun(
        slot,
        nomPlage,
        planningJour?.plages?.[nomPlage] || null
      );
    });

    return card;
  }

  function appliquerRenduPlagePlanningCommun(
    slot,
    nomPlage,
    plage
  ) {
    if (!plage || plage.ouverte !== true) {
      slot.classList.add("lcdp-plage-fermee");
      slot.setAttribute("data-lcdp-tooltip", construireTitrePlagePlanningCommun(
        nomPlage,
        null
      ));
      return;
    }

    slot.classList.remove("lcdp-plage-fermee");
    const couleurs = normaliserListeCouleursPlanningCommun(
      plage
    );

    if (couleurs.length > 1) {
      slot.classList.add(
        "lcdp-box-card-jour-in-calendrier-mois__slot--multicolore"
      );
      dessinerRepartitionPlanning(slot, repartirCouleursPlanning(couleurs));
    } else {
      slot.classList.add(
        "lcdp-box-card-jour-in-calendrier-mois__slot--" +
        (couleurs[0] || "bleu-clair")
      );
    }

    const largeurJauge = normaliserLargeurJaugePlanning(
      plage.jauge
    );

    if (largeurJauge > 0) {
      slot.classList.add(
        "lcdp-box-card-jour-in-calendrier-mois__slot--avec-jauge"
      );
      slot.dataset.lcdpJauge = String(largeurJauge);
    }

    ajouterJaugePersonnelle(slot, plage.planningMembre, false);
    slot.setAttribute("data-lcdp-tooltip", construireTitrePlagePlanningCommun(
      nomPlage,
      plage
    ));
  }

  async function ouvrirJourPlanningParcCommun(
    slot,
    etatPlanning,
    dateIso,
    options
  ) {
    const planningJour =
      (etatPlanning.planning || []).find(
        (jour) => String(jour.date || "") === dateIso
      );

    if (!planningJour?.ouvert) {
      return;
    }

    try {
      const jour = await chargerPlanningJourCommun(
        etatPlanning,
        dateIso,
        options
      );
      await afficherJourPlanningParcCommun(
        slot,
        etatPlanning,
        jour,
        options
      );
    } catch (erreur) {
      console.error(
        "Erreur détail journalier du planning parc :",
        erreur
      );

      if (typeof options.onErreur === "function") {
        await options.onErreur(
          erreur?.message ||
          "Impossible de charger le détail de cette journée."
        );
      }
    }
  }

  async function chargerPlanningJourCommun(
    etatPlanning,
    dateIso,
    options
  ) {
    if (typeof options.chargerPlanningJour === "function") {
      return options.chargerPlanningJour(
        etatPlanning,
        dateIso
      );
    }

    if (!endpointPlanningParc) {
      throw new Error(
        "Le service planning parc n’est pas configuré."
      );
    }

    const idparc = nettoyerTexte(
      etatPlanning.parc?.idparc ||
      etatPlanning.parc?.id
    );

    if (!idparc || !dateIso) {
      throw new Error("Parc ou date manquant.");
    }

    const url =
      endpointPlanningParc +
      "/planning-parc-jour?idparc=" +
      encodeURIComponent(idparc) +
      "&date=" +
      encodeURIComponent(dateIso) +
      "&token=" +
      encodeURIComponent(tokenPartage) +
      "&ctx=" +
      encodeURIComponent(contextePartage) +
      "&contexte=" +
      encodeURIComponent(
        contexteApiDepuisModeUsage(options)
      );
    const reponse = await fetch(url, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers: construireHeadersAccesPartage({
        "Accept": "application/json"
      })
    });
    const data = await reponse.json().catch(() => null);

    if (
      !reponse.ok ||
      !data ||
      (data.ok !== true && data.success !== true)
    ) {
      throw new Error(
        nettoyerTexte(data?.message) ||
        "Impossible de charger le détail de cette journée."
      );
    }

    return data.jour || {
      date: dateIso,
      ouvert: false,
      segments: []
    };
  }

  async function afficherJourPlanningParcCommun(
    slot,
    etatPlanning,
    jour,
    options
  ) {
    const shiftExistant = slot.closest("[data-lcdp-box-shift-detail-parc]");
    const calendrierDirect = etatPlanning.modeUsage === MODE_USAGE_ADMIN && !shiftExistant
      ? slot.querySelector("[data-lcdp-box-calendrier-mois]") : null;
    const shiftDetail = shiftExistant || calendrierDirect;
    const carteShift = slot.closest(".lcdp-box-shift-detail-parc__card") ||
      calendrierDirect?.querySelector(".lcdp-box-calendrier-mois__card");
    const hoteOverlay = carteShift || slot;
    const ancienneOverlay = hoteOverlay.querySelector(
      ":scope > .lcdp-fiche-parc__planning-jour-overlay"
    ) || slot.querySelector(
      ":scope > .lcdp-fiche-parc__planning-jour-overlay"
    );

    if (ancienneOverlay) {
      if (
        typeof ancienneOverlay._lcdpFermerJour ===
        "function"
      ) {
        ancienneOverlay._lcdpFermerJour();
      } else {
        ancienneOverlay.remove();
      }
    }

    const positionScrollAvantJour =
      carteShift?.scrollTop || 0;
    const elementFocusAvantJour =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    slot.classList.add("lcdp-fiche-parc__planning-slot");

    const overlay = document.createElement("div");
    overlay.className = "lcdp-fiche-parc__planning-jour-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute(
      "aria-label",
      "Détail horaire du parc"
    );

    const conteneurJour = document.createElement("div");
    conteneurJour.className = "lcdp-fiche-parc__planning-jour-box";

    const fragment = await chargerFragmentObjetFiche(
      options,
      "/HTMLBASE/04-calendrier-jour.html"
    );
    conteneurJour.appendChild(fragment);
    overlay.appendChild(conteneurJour);
    hoteOverlay.appendChild(overlay);

    const calendrier = conteneurJour.querySelector(
      "[data-lcdp-box-calendrier-jour]"
    );
    const titre = conteneurJour.querySelector(
      "[data-lcdp-calendrier-jour-title]"
    );
    const meta = conteneurJour.querySelector(
      "[data-lcdp-calendrier-jour-meta]"
    );
    const message = conteneurJour.querySelector(
      "[data-lcdp-calendrier-jour-message]"
    );
    const grille = conteneurJour.querySelector(
      "[data-lcdp-calendrier-jour-grid]"
    );
    const boutonFermer = conteneurJour.querySelector(
      "[data-lcdp-calendrier-jour-close]"
    );
    const corps = conteneurJour.querySelector(
      ".lcdp-box-calendrier-jour__body"
    );

    if (
      !calendrier ||
      !titre ||
      !meta ||
      !message ||
      !grille ||
      !boutonFermer ||
      !corps
    ) {
      throw new Error("Structure calendrier jour incomplète.");
    }

    calendrier.classList.add(
      "lcdp-box-calendrier-jour--shift-detail",
      "lcdp-box-calendrier-jour--planning-lecture",
      "lcdp-box-calendrier-jour--planning-overlay"
    );

    const boutonFermerShift = shiftDetail?.querySelector(
      "[data-lcdp-shift-detail-parc-close], [data-lcdp-calendrier-mois-close]"
    );
    const etatBoutonFermerShift = boutonFermerShift
      ? {
          disabled: boutonFermerShift.disabled,
          ariaDisabled:
            boutonFermerShift.getAttribute(
              "aria-disabled"
            ),
          tabindex:
            boutonFermerShift.getAttribute(
              "tabindex"
            )
        }
      : null;
    const vuesMensuelles = Array.from(
      calendrierDirect && carteShift ? carteShift.children : slot.children
    ).filter(element => element !== overlay);
    const etatsVuesMensuelles = vuesMensuelles.map(
      (element) => ({
        element,
        inert: element.hasAttribute("inert")
      })
    );

    shiftDetail?.classList.add(
      "lcdp-box-shift-detail-parc--planning-jour"
    );

    if (carteShift) {
      carteShift.scrollTop = 0;
    }

    if (boutonFermerShift) {
      boutonFermerShift.disabled = true;
      boutonFermerShift.setAttribute(
        "aria-disabled",
        "true"
      );
      boutonFermerShift.setAttribute(
        "tabindex",
        "-1"
      );
    }

    etatsVuesMensuelles.forEach(({ element }) => {
      element.setAttribute("inert", "");
    });

    let jourFerme = false;

    const fermerJour = () => {
      if (jourFerme) {
        return;
      }

      jourFerme = true;
      document.removeEventListener(
        "keydown",
        gererEchapJour,
        true
      );
      overlay.remove();

      etatsVuesMensuelles.forEach(
        ({ element, inert }) => {
          if (!inert) {
            element.removeAttribute("inert");
          }
        }
      );

      if (boutonFermerShift && etatBoutonFermerShift) {
        boutonFermerShift.disabled =
          etatBoutonFermerShift.disabled;

        if (
          etatBoutonFermerShift.ariaDisabled ===
          null
        ) {
          boutonFermerShift.removeAttribute(
            "aria-disabled"
          );
        } else {
          boutonFermerShift.setAttribute(
            "aria-disabled",
            etatBoutonFermerShift.ariaDisabled
          );
        }

        if (
          etatBoutonFermerShift.tabindex === null
        ) {
          boutonFermerShift.removeAttribute(
            "tabindex"
          );
        } else {
          boutonFermerShift.setAttribute(
            "tabindex",
            etatBoutonFermerShift.tabindex
          );
        }
      }

      shiftDetail?.classList.remove(
        "lcdp-box-shift-detail-parc--planning-jour"
      );

      if (carteShift) {
        carteShift.scrollTop =
          positionScrollAvantJour;
      }

      if (
        elementFocusAvantJour &&
        document.body.contains(
          elementFocusAvantJour
        )
      ) {
        elementFocusAvantJour.focus({
          preventScroll: true
        });
      }
    };

    function gererEchapJour(event) {
      if (document.querySelector("[data-lcdp-box-dialogue-bouton], [data-lcdp-box-alerte]")) return;
      if (
        event.key !== "Escape" ||
        !document.body.contains(overlay)
      ) {
        return;
      }

      event.preventDefault();
      event.stopImmediatePropagation();
      fermerJour();
    }

    overlay._lcdpFermerJour = fermerJour;

    document.addEventListener(
      "keydown",
      gererEchapJour,
      true
    );

    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) {
        event.preventDefault();
        event.stopPropagation();
        fermerJour();
      }
    });

    boutonFermer.hidden = false;
    boutonFermer.removeAttribute("hidden");
    boutonFermer.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      fermerJour();
    });

    const nomParc = nettoyerTexte(
      etatPlanning.parc?.nom ||
      etatPlanning.parc?.nomparc ||
      "Parc"
    ) || "Parc";
    titre.textContent = nomParcAffiche(nomParc);
    meta.textContent = "";
    meta.classList.add(
      "lcdp-box-calendrier-jour__meta--legende",
      "lcdp-box-legende-host"
    );
    meta.appendChild(creerEtapePlanning("Etape 2 - Horaire"));
    meta.appendChild(
      await chargerLegendePlanningParcCommun(options)
    );

    const dateCourante = document.createElement("h3");
    dateCourante.className =
      "lcdp-box-calendrier-jour__date-planning";
    dateCourante.textContent =
      formaterDatePlanningLongue(jour.date);
    corps.insertBefore(dateCourante, message);

    const segments = Array.isArray(jour?.segments)
      ? jour.segments
      : [];

    segments.forEach((segment) => {
      grille.appendChild(
        creerCardSegmentPlanningCommun(
          segment,
          options,
          {
            conteneurJour,
            etatPlanning,
            calendrier,
            corps,
            grille,
            message,
            parc: etatPlanning.parc,
            jour,
            dateIso: jour.date,
            fermerJour
          }
        )
      );
    });

    if (etatPlanning.modeUsage !== MODE_USAGE_ADMIN) {
      const note = document.createElement("p");
      note.className = "lcdp-box-legende lcdp-planning-checkin";
      note.textContent = "Votre check in est actif 15 minutes avant le démarrage de la plage horaire choisie et 30 minutes après";
      grille.insertAdjacentElement("afterend", note);
    }
    message.hidden = grille.children.length > 0;
    message.textContent = grille.children.length
      ? ""
      : "Aucun horaire n’est disponible pour cette date.";

    window.requestAnimationFrame(() => {
      titre.tabIndex=-1;titre.focus({preventScroll:true});
    });
  }

  function construireDateBookdFicheParc(dateIso, heure) {
    // Les horaires du parc sont toujours interprétés en Europe/Paris,
    // indépendamment du fuseau configuré sur le téléphone.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateIso || "")) ||
        !/^\d{2}:\d{2}$/.test(String(heure || ""))) return "";
    const cible = Date.parse(dateIso + "T" + heure + ":00Z");
    if (!Number.isFinite(cible) || new Date(cible).toISOString().slice(0, 16) !== dateIso + "T" + heure) return "";
    const format = new Intl.DateTimeFormat("fr-FR", {
      timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
    });
    const lireLocal = (instant) => {
      const p = Object.fromEntries(format.formatToParts(new Date(instant)).map(part => [part.type, part.value]));
      return p.year + "-" + p.month + "-" + p.day + "T" + p.hour + ":" + p.minute + ":" + p.second;
    };
    let instant = cible;
    for (let i = 0; i < 3; i += 1) {
      instant += cible - Date.parse(lireLocal(instant) + "Z");
    }
    // Refuse notamment une heure qui n'existe pas au passage à l'heure d'été.
    if (lireLocal(instant).slice(0, 16) !== dateIso + "T" + heure) return "";
    return new Date(instant).toISOString();
  }

  function creerEtapePlanning(texte) {
    const etape=document.createElement("p"); etape.className="lcdp-planning-etape"; etape.textContent=texte; return etape;
  }

  function ajouterJaugePersonnelle(element, reservations, avecTexte) {
    if (!Array.isArray(reservations) || !reservations.length) return;
    const jauge=document.createElement("span"); jauge.className="lcdp-planning-jauge-membre";
    const resa=reservations.some(r=>r.invitation !== true), invit=reservations.some(r=>r.invitation === true);
    const types=[resa ? "Résa" : "",invit ? "Invit" : ""].filter(Boolean).join(" / ");
    jauge.textContent=avecTexte ? types : ""; jauge.setAttribute("aria-label",types);
    element.classList.add("lcdp-planning-avec-membre"); element.appendChild(jauge);
  }

  let choixSegmentPlanningEnCours = false;
  function creerCardSegmentPlanningCommun(
    segment,
    options,
    contexte
  ) {
    const card = obtenirTemplateHeurePlanning(options)
      .cloneNode(true);
    const label = card.querySelector(
      "[data-lcdp-card-heure-jour-label]"
    );
    const couleurs = normaliserListeCouleursPlanningCommun(
      segment
    );
    const libelle = construireLibelleSegmentPlanningCommun(
      segment
    );
    const modeReservationMembre =
      normaliserModeUsagePlanning(options) ===
      MODE_USAGE_MEMBRE;

    card.removeAttribute("data-action");
    card.classList.add(
      "lcdp-box-card-heure-in-calendrier-jour--planning-lecture"
    );

    if (modeReservationMembre) {
      card.disabled = false;
      card.removeAttribute("aria-disabled");
      card.classList.add(
        "lcdp-box-card-heure-in-calendrier-jour--planning-action"
      );
    } else {
      card.disabled = true;
      card.setAttribute(
        "aria-disabled",
        "true"
      );
    }

    if (couleurs.length > 1) {
      card.classList.add(
        "lcdp-box-card-heure-in-calendrier-jour--multicolore"
      );
      dessinerRepartitionPlanning(card, repartirCouleursPlanning(couleurs));
    } else {
      card.classList.add(
        "lcdp-box-card-heure-in-calendrier-jour--" +
        (couleurs[0] || "bleu-clair")
      );
    }

    if (Array.isArray(segment.segmentsDetail) && segment.segmentsDetail.length > 1) {
      const minutes = heure => { const [h,m]=heure.split(":").map(Number); return h*60+m+(segment.plage === "plage5" && h<6 ? 1440:0); };
      const debut = minutes(segment.debut), fin = minutes(segment.fin), parties = [];
      let curseur = debut;
      if (fin > debut) {
        for (const detail of segment.segmentsDetail) {
          const a = Math.max(debut, minutes(detail.debut)), b = Math.min(fin, minutes(detail.fin));
          if (a > curseur) parties.push({couleur: "vide", debut: (curseur-debut)/(fin-debut)*100, fin: (a-debut)/(fin-debut)*100});
          if (b > a) parties.push(...repartirCouleursPlanning(normaliserListeCouleursPlanningCommun(detail), (a-debut)/(fin-debut)*100, (b-debut)/(fin-debut)*100));
          curseur = Math.max(curseur, b);
        }
        if (curseur < fin) parties.push({couleur: "vide", debut: (curseur-debut)/(fin-debut)*100, fin: 100});
        card.classList.add("lcdp-box-card-heure-in-calendrier-jour--multicolore");
        dessinerRepartitionPlanning(card, parties);
      }
    }

    const largeurJauge =
      normaliserLargeurJaugePlanning(
        segment?.jauge
      );

    if (largeurJauge > 0) {
      card.classList.add(
        "lcdp-box-card-heure-in-calendrier-jour--avec-jauge"
      );
      card.dataset.lcdpJauge = String(largeurJauge);
    }

    card.setAttribute("data-lcdp-tooltip", modeReservationMembre
      ? "Choisir la plage " + libelle
      : libelle);
    card.setAttribute(
      "aria-label",
      modeReservationMembre
        ? "Choisir la plage " + libelle
        : libelle
    );

    if (label) {
      label.textContent = libelle;
    }

    ajouterJaugePersonnelle(card, segment.planningMembre, true);
    // Une réservation sur cette plage appartient au membre même si elle a été
    // faite dans un autre parc ou département : affichage intégral en rouge.
    const reserveAilleurs = modeReservationMembre &&
      typeof options.verifierPlageReserveeMembre === "function" &&
      options.verifierPlageReserveeMembre(contexte.jour.date, segment.plage);
    const occupes = Array.isArray(segment.planningMembre) &&
      segment.planningMembre.some(r => r && r.statut !== "cancd");
    if (modeReservationMembre && (reserveAilleurs || occupes)) {
      card.classList.add("lcdp-planifier-heure--reservation");
      card.dataset.indisponible = "deja-reserve";
      card.setAttribute("data-lcdp-tooltip", "Vous avez déjà un accès planifié sur cette plage.");
      card.setAttribute("aria-label", card.getAttribute("data-lcdp-tooltip"));
    }
    const dateDebut = construireDateBookdFicheParc(contexte.jour.date, segment.debut);
    if (modeReservationMembre && !occupes && (Number(segment.jauge) >= 100 || !dateDebut || Date.parse(dateDebut) <= Date.now())) {
      card.disabled = true; card.setAttribute("aria-disabled", "true");
    }
    if (modeReservationMembre) {
      card.addEventListener(
        "click",
        async (event) => {
          event.preventDefault();
          event.stopPropagation();
          if (choixSegmentPlanningEnCours) return;
          choixSegmentPlanningEnCours = true;
          const ariaBusy = card.getAttribute("aria-busy");
          const ariaLabel = card.getAttribute("aria-label");
          card.setAttribute("data-lcdp-attente-locale", "");
          card.setAttribute("aria-busy", "true");
          card.setAttribute("aria-label", "Vérification de cet horaire");
          let attenteRetiree = false;
          const terminer = () => {
            if (attenteRetiree) return;
            attenteRetiree = true;
            card.removeAttribute("data-lcdp-attente-locale");
            for (const [nom,valeur] of [["aria-busy",ariaBusy],["aria-label",ariaLabel]]) {
              if (valeur === null) card.removeAttribute(nom);
              else card.setAttribute(nom,valeur);
            }
          };

          const action =
            typeof options.onPlanifierJour ===
            "function"
              ? options.onPlanifierJour
              : afficherBlocageReservationPublique;
          const jourCible = {
            ...contexte.jour,
            segments: [segment]
          };

          try {
            await action({
              ...contexte,
              jour: jourCible,
              segment,
              onAffiche: terminer
            });
          } catch (erreur) {
            if (typeof options.onErreur === "function") await options.onErreur(
              erreur?.message || "Impossible de sélectionner cette plage.", {onAffiche: terminer});
            else console.error(erreur);
          } finally {
            terminer();
            choixSegmentPlanningEnCours = false;
          }
        }
      );
    }

    return card;
  }


  function normaliserCouleurPlanningCommun(couleur) {
    const valeur = String(couleur || "gris-clair")
      .trim()
      .toLowerCase()
      .replaceAll("_", "-");
    const autorisees = [
      "gris-moyen",
      "bleu-clair",
      "bleu-fonce",
      "violet",
      "orange-clair",
      "orange-fonce"
    ];

    return autorisees.includes(valeur)
      ? valeur
      : "bleu-clair";
  }

  function normaliserListeCouleursPlanningCommun(plage) {
    const valeurs = Array.isArray(plage?.couleurs)
      ? plage.couleurs
      : [plage?.couleur];
    const couleurs = valeurs
      .map(normaliserCouleurPlanningCommun)
      .filter(Boolean);

    return couleurs.length
      ? [...new Set(couleurs)]
      : ["bleu-clair"];
  }

  function repartirCouleursPlanning(couleurs, debut = 0, fin = 100) {
    return couleurs.map((couleur, index) => ({
      couleur,
      debut: debut + (fin - debut) * index / couleurs.length,
      fin: debut + (fin - debut) * (index + 1) / couleurs.length
    }));
  }

  // Les rectangles SVG décrivent les données de répartition ; la palette et
  // la mise en page résident exclusivement dans le CSS propriétaire.
  function dessinerRepartitionPlanning(element, parties) {
    element.querySelector("[data-lcdp-planning-visuel]")?.remove();
    const svg = creerElementSvg("svg");
    svg.setAttribute("class", "lcdp-planning-visuel");
    svg.setAttribute("data-lcdp-planning-visuel", "");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.setAttribute("viewBox", "0 0 100 1");
    svg.setAttribute("preserveAspectRatio", "none");
    parties.forEach(({couleur, debut, fin}) => {
      if (!(fin > debut)) return;
      const rect = creerElementSvg("rect");
      rect.setAttribute("class", "lcdp-planning-visuel__" + couleur);
      rect.setAttribute("x", String(debut));
      rect.setAttribute("y", "0");
      rect.setAttribute("width", String(fin-debut));
      rect.setAttribute("height", "1");
      svg.appendChild(rect);
    });
    element.prepend(svg);
  }

  function normaliserLargeurJaugePlanning(valeur) {
    const largeur = Number(valeur);
    return Number.isFinite(largeur) ? Math.max(0, Math.min(100, largeur)) : 0;
  }

  function construireTitrePlagePlanningCommun(
    nomPlage,
    plage
  ) {
    const numero = String(nomPlage || "")
      .replace("plage", "");

    if (!plage?.ouverte) {
      return "Plage " + numero + " fermée";
    }

    const categories = Array.isArray(plage.categories)
      ? plage.categories
      : [];
    const libelles = categories.map((categorie) => {
      if (categorie === "DUO") return "Duo";
      if (categorie === "COACH") return "Coach";
      if (categorie === "FAMILLE") return "Famille";
      return String(categorie || "");
    }).filter(Boolean);
    const morceaux = [
      "Plage " + numero,
      plage.debut && plage.fin
        ? plage.debut + "–" + plage.fin
        : "horaire ouvert",
      libelles.length
        ? libelles.join(" + ")
        : "ouverte"
    ];

    if (plage.privatisation) {
      morceaux.push("privatisation");
    }

    return morceaux.join(" · ");
  }

  function construireLibelleSegmentPlanningCommun(segment) {
    return (
      formaterHeureAffichee(segment?.debut) +
      "–" +
      formaterHeureAffichee(segment?.fin)
    );
  }

  function construireLibelleJourPlanning(dateIso, ouvert) {
    const date = new Date(dateIso + "T00:00:00");
    const libelle = Number.isNaN(date.getTime())
      ? dateIso
      : date.toLocaleDateString("fr-FR", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric"
        });

    return libelle +
      (ouvert ? " disponible" : " indisponible");
  }

  function formaterDatePlanningLongue(dateIso) {
    const date = new Date(dateIso + "T12:00:00");

    return Number.isNaN(date.getTime())
      ? dateIso
      : date.toLocaleDateString("fr-FR", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric"
        });
  }

  function moisPrecedentPlanningCommunEntierementPasse(etat) {
    if (!etat) {
      return true;
    }

    const dernierJourMoisPrecedent = new Date(
      Number(etat.annee),
      Number(etat.mois) - 1,
      0
    );
    const maintenant = new Date();
    const aujourdHui = new Date(
      maintenant.getFullYear(),
      maintenant.getMonth(),
      maintenant.getDate()
    );

    return dernierJourMoisPrecedent < aujourdHui;
  }

  function moisPlanningCommunIdentique(etat, borne) {
    if (!etat || !borne) {
      return false;
    }

    return (
      Number(etat.annee) === Number(borne.annee) &&
      Number(etat.mois) === Number(borne.mois)
    );
  }

  async function initialiserObjetsInteraction() {
    const [fragmentShift, fragmentJour, fragmentHeure, fragmentCardParc] = await Promise.all([
      chargerFragment("/OBJET/HTMLBASE/04-shift-detail-parc.html"),
      chargerFragment("/OBJET/HTMLBASE/04-card-jour-in-calendrier-mois.html"),
      chargerFragment("/OBJET/HTMLBASE/04-card-heure-in-calendrier-jour.html"),
      chargerFragment("/OBJET/HTMLBASE/04-card-parc.html")
    ]);

    etatInteraction.templateShiftDetail = fragmentShift.querySelector(
      "[data-lcdp-box-shift-detail-parc]"
    );
    etatInteraction.templateJourMois = fragmentJour.querySelector(
      "[data-lcdp-card-jour-mois]"
    );
    etatInteraction.templateHeureJour = fragmentHeure.querySelector(
      "[data-lcdp-card-heure-jour]"
    );
    etatInteraction.templateCardParc = fragmentCardParc.querySelector(
      "[data-lcdp-box-card-parc]"
    );

    if (
      !etatInteraction.templateShiftDetail ||
      !etatInteraction.templateJourMois ||
      !etatInteraction.templateHeureJour ||
      !etatInteraction.templateCardParc
    ) {
      throw new Error("Objets fiche, planning et réservation incomplets.");
    }
  }

  async function autoriserPlanificationFicheParc() {
    await afficherBlocageReservationPublique();
    return false;
  }

  async function ouvrirReservationMembre() {
    await afficherBlocageReservationPublique();
  }

  async function informerChoixJourDepuisPlanningPublic() {
    await afficherBlocageReservationPublique();
  }

  async function planifierJourDepuisPlanningPublic() {
    await afficherBlocageReservationPublique();
  }

  async function afficherBlocageReservationPublique() {
    const connexionDemandee = await afficherAlerteFicheParc(
      MESSAGE_PLANIFICATION_PUBLIQUE,
      "vert-plein",
      "Connexion",
      { profil: "information", titre: "Connexion nécessaire", annulationPossible: true }
    );
    if (connexionDemandee) {
      window.location.href = pageConnexionMembre + "?source=fiche-parc";
    }
  }


  async function ouvrirPlanningPublic(parc) {
    await afficherBlocageReservationPublique();
  }
  async function ouvrirShiftDetailParc(parc, vue) {
    // Le lien partagé ?vue=planning affiche aussi le teasing de connexion.
    if (vue === "planning") {
      await afficherBlocageReservationPublique();
      return;
    }
    const slot = document.getElementById("lcdp-lightbox-slot");

    if (!slot) {
      throw new Error("Slot lightbox introuvable.");
    }

    const shift = etatInteraction.templateShiftDetail.cloneNode(true);
    const contenu = shift.querySelector("[data-lcdp-shift-detail-parc-content]");
    const boutonFermer = shift.querySelector("[data-lcdp-shift-detail-parc-close]");

    if (!contenu || !boutonFermer) {
      throw new Error("Structure Shift Detail Parc incomplète.");
    }

    const fermer = () => {
      fermerShiftDetailParcEnDouceur(slot, shift).catch(console.error);
    };

    boutonFermer.addEventListener("click", fermer);
    shift.addEventListener("click", (event) => {
      if (event.target === shift) fermer();
    });

    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape" && slot.contains(shift)) fermer();
      },
      { once: true }
    );

    await afficherVueShiftDetailParc(contenu, parc, vue);
    slot.replaceChildren(shift);
    requestAnimationFrame(() => {
      shift.classList.add("lcdp-box-shift-detail-parc--visible");
    });
  }
  async function afficherVueShiftDetailParc(contenu, parc, vue) {
    if (!contenu) return;

    const ancienneVue = contenu.querySelector(
      ":scope > .lcdp-fiche-parc__shift-view"
    );
    const nouvelleVue = document.createElement("div");
    nouvelleVue.className =
      "lcdp-fiche-parc__shift-view lcdp-fiche-parc__shift-view--enter";

    if (vue === "planning") {
      await rendrePlanningParcDansConteneur(
        nouvelleVue,
        parc,
        {
          templateJourMois: etatInteraction.templateJourMois,
          templateHeureJour: etatInteraction.templateHeureJour,
          modeUsage: MODE_USAGE_PUBLIC,
          onReserver: (parcCible) =>
            informerChoixJourDepuisPlanningPublic(
              parcCible
            ),
          onPlanifierJour:
            planifierJourDepuisPlanningPublic,
          onPartager: (parcCible) =>
            partagerFicheParc(parcCible, "planning"),
          onRetourPresentation: () => {
            const slot = document.getElementById(
              "lcdp-lightbox-slot"
            );
            const shift = slot?.querySelector(
              "[data-lcdp-box-shift-detail-parc]"
            );

            if (slot && shift) {
              fermerShiftDetailParcEnDouceur(
                slot,
                shift
              ).catch(console.error);
            }
          }
        }
      );
    } else {
      await afficherCalendrierMoisParcDansShift(
        nouvelleVue,
        parc,
        vue
      );
    }

    ancienneVue?._lcdpControleurCarte?.detruire?.();
    nouvelleVue.classList.remove("lcdp-fiche-parc__shift-view--enter");
    contenu.replaceChildren(nouvelleVue);
  }
  async function afficherCalendrierMoisParcDansShift(contenu, parc, mode) {
    const fragment = await chargerFragment("/OBJET/HTMLBASE/04-calendrier-mois.html");
    contenu.appendChild(fragment);

    const calendrier = contenu.querySelector("[data-lcdp-box-calendrier-mois]");
    const commande = contenu.querySelector("[data-lcdp-calendrier-mois-commande]");
    const titre = contenu.querySelector("[data-lcdp-calendrier-mois-title]");
    const meta = contenu.querySelector("[data-lcdp-calendrier-mois-meta]");
    const boutonFermer = contenu.querySelector("[data-lcdp-calendrier-mois-close]");
    const boutonPrecedent = contenu.querySelector("[data-lcdp-calendrier-mois-prev]");
    const boutonSuivant = contenu.querySelector("[data-lcdp-calendrier-mois-next]");
    const grille = contenu.querySelector("[data-lcdp-calendrier-mois-grid]");

    if (
      !calendrier || !commande || !titre || !meta || !boutonFermer ||
      !boutonPrecedent || !boutonSuivant || !grille
    ) {
      throw new Error("Structure calendrier mensuel incomplète.");
    }

    calendrier.classList.add("lcdp-box-calendrier-mois--shift-detail");
    calendrier.dataset.lcdpModeFicheParc = mode;

    const nomParc = parc.nom || parc.nomparc || "Parc";
    const departement = nettoyerDepartement(parc.dptmt || parc.departement);

    titre.textContent =
      nomParcAffiche(nomParc) + (departement ? " - " + departement : "");
    meta.hidden = true;
    meta.textContent = "";
    boutonFermer.hidden = true;

    titre.insertAdjacentElement("afterend", commande);
    commande.classList.add("lcdp-fiche-parc__commande-detail");
    commande.innerHTML = "";

    const boutonFiche = creerBoutonCommande(
      "Présentation du parc",
      "lcdp-fiche-parc__action-retour-presentation",
      () => {
        const slot = document.getElementById("lcdp-lightbox-slot");
        const shift = slot?.querySelector("[data-lcdp-box-shift-detail-parc]");
        if (slot && shift) {
          fermerShiftDetailParcEnDouceur(slot, shift).catch(console.error);
        }
      }
    );

    if (mode === "planning") {
      const barreActionsPlanning = creerActionsPlanningParcCommun(
        parc,
        {
          onRetourPresentation: () => {
            const slot = document.getElementById(
              "lcdp-lightbox-slot"
            );
            const shift = slot?.querySelector(
              "[data-lcdp-box-shift-detail-parc]"
            );

            if (slot && shift) {
              fermerShiftDetailParcEnDouceur(
                slot,
                shift
              ).catch(console.error);
            }
          },
          onPartager: (parcCible) =>
            partagerFicheParc(
              parcCible,
              "planning"
            ),
          onReserver: (parcCible) =>
            informerChoixJourDepuisPlanningPublic(
              parcCible
            ),
          onPlanifierJour:
            planifierJourDepuisPlanningPublic
        }
      );

      commande.appendChild(barreActionsPlanning);
    } else {
      const boutonPlanning = creerBoutonCommande(
        "Planning",
        "lcdp-button-primary",
        () => afficherVueShiftDetailParc(contenu.parentElement, parc, "planning")
      );

      commande.appendChild(boutonFiche);
      commande.appendChild(boutonPlanning);
    }

    const maintenant = new Date();
    etatInteraction.calendrier = {
      parc,
      mode,
      annee: maintenant.getFullYear(),
      mois: maintenant.getMonth() + 1,
      planning: [],
      contenu
    };

    boutonPrecedent.addEventListener("click", () => {
      changerMois(etatInteraction.calendrier, -1);
      afficherCalendrierMoisActif().catch(console.error);
    });

    boutonSuivant.addEventListener("click", () => {
      changerMois(etatInteraction.calendrier, 1);
      afficherCalendrierMoisActif().catch(console.error);
    });

    grille.addEventListener("click", (event) => {
      const card = event.target.closest("[data-lcdp-card-jour-mois]");
      if (!card || card.disabled || mode !== "reservation") return;
      ouvrirCalendrierJourDepuisCard(card).catch(console.error);
    });

    await afficherCalendrierMoisActif();
  }

  async function fermerShiftDetailParcEnDouceur(slot, shift) {
    if (!slot || !shift) return;

    shift.classList.add("lcdp-box-shift-detail-parc--closing");
    await attendre(160);

    if (slot.contains(shift)) {
      slot.innerHTML = "";
    }

    etatInteraction.calendrier = null;
  }

  function creerBoutonCommande(label, style, action) {
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className = "lcdp-button " + style;
    bouton.textContent = label;
    bouton.addEventListener("click", action);
    return bouton;
  }
  async function afficherCalendrierMoisActif() {
    const etat = etatInteraction.calendrier;
    if (!etat || !etat.contenu) return;

    const moisCourant = etat.contenu.querySelector("[data-lcdp-calendrier-mois-current]");
    const message = etat.contenu.querySelector("[data-lcdp-calendrier-mois-message]");
    const grille = etat.contenu.querySelector("[data-lcdp-calendrier-mois-grid]");

    if (!moisCourant || !message || !grille) return;

    moisCourant.textContent = formaterMoisAnnee(etat.annee, etat.mois);
    message.hidden = true;
    message.textContent = "";
    grille.classList.add("lcdp-box-calendrier-mois__grid--loading");

    try {
      const planning = await chargerPlanningParcMois(etat);
      etat.planning = planning;
      remplirGrilleCalendrier(grille, etat, planning);
    } catch (error) {
      console.error("Erreur planning parc :", error);
      message.hidden = false;
      message.textContent = error.message || "Impossible de charger le planning du parc.";
    } finally {
      grille.classList.remove("lcdp-box-calendrier-mois__grid--loading");
    }
  }

  async function chargerPlanningParcMois(etat) {
    const endpoint = etat.mode === "reservation"
      ? endpointNouvelleDateMembre
      : endpointPlanningParc;

    if (!endpoint) {
      throw new Error("Le service planning parc n’est pas configuré.");
    }

    const idparc = nettoyerTexte(etat.parc.idparc || etat.parc.id);
    if (!idparc) throw new Error("Identifiant du parc manquant.");

    const url =
      endpoint +
      "/planning-parc-mois?idparc=" + encodeURIComponent(idparc) +
      "&annee=" + encodeURIComponent(etat.annee) +
      "&mois=" + encodeURIComponent(etat.mois) +
      "&token=" + encodeURIComponent(tokenPartage) +
      "&ctx=" + encodeURIComponent(contextePartage);

    const reponse = await fetch(url, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers: construireHeadersAccesPartage({
        "Accept": "application/json"
      })
    });

    const data = await reponse.json().catch(() => null);

    if (reponse.status === 401) {
      throw new Error("Cette fonction nécessite une session membre active.");
    }

    if (!reponse.ok || !data || (data.ok !== true && data.success !== true)) {
      throw new Error(nettoyerTexte(data?.message) || "Impossible de charger le planning du parc.");
    }

    return Array.isArray(data.planning) ? data.planning : [];
  }

  function remplirGrilleCalendrier(grille, etat, planning) {
    grille.innerHTML = "";

    const planningParDate = new Map(
      planning.map((jour) => [String(jour.date || ""), jour])
    );
    const premierJour = new Date(etat.annee, etat.mois - 1, 1);
    const nombreJours = new Date(etat.annee, etat.mois, 0).getDate();
    const decalageLundi = (premierJour.getDay() + 6) % 7;

    for (let index = 0; index < decalageLundi; index += 1) {
      const vide = etatInteraction.templateJourMois.cloneNode(true);
      vide.classList.add("lcdp-box-card-jour-in-calendrier-mois--empty");
      vide.disabled = true;
      vide.setAttribute("aria-hidden", "true");
      grille.appendChild(vide);
    }

    for (let jour = 1; jour <= nombreJours; jour += 1) {
      const dateIso = construireDateIso(etat.annee, etat.mois, jour);
      grille.appendChild(
        creerCardJourCalendrier(etat, dateIso, jour, planningParDate.get(dateIso))
      );
    }
  }

  function creerCardJourCalendrier(etat, dateIso, numeroJour, planningJour) {
    const card = etatInteraction.templateJourMois.cloneNode(true);
    const numero = card.querySelector("[data-lcdp-card-jour-mois-number]");
    const ouvert = Boolean(planningJour?.ouvert);
    const estPasse = dateIso < dateAujourdhuiIso();

    card.dataset.date = dateIso;
    card.dataset.idparc = nettoyerTexte(etat.parc.idparc || etat.parc.id);
    card.setAttribute("aria-label", formaterDateFr(dateIso) + (ouvert ? " disponible" : " fermé"));

    if (numero) numero.textContent = String(numeroJour);

    if (dateIso === dateAujourdhuiIso()) {
      card.classList.add("lcdp-box-card-jour-in-calendrier-mois--today");
    }

    if (estPasse) {
      card.classList.add("lcdp-box-card-jour-in-calendrier-mois--past");
      card.disabled = true;
    }

    if (!ouvert) {
      card.classList.add("lcdp-box-card-jour-in-calendrier-mois--closed");
      card.disabled = true;
    }

    if (etat.mode !== "reservation") {
      card.disabled = true;
      card.setAttribute("aria-disabled", "true");
    }

    ["plage1", "plage2", "plage3"].forEach((nomPlage) => {
      const slot = card.querySelector('[data-lcdp-card-jour-mois-slot="' + nomPlage + '"]');
      if (!slot) return;

      const plage = planningJour?.plages?.[nomPlage];
      const couleur = normaliserCouleurClasse(plage?.ouverte ? plage.couleur : "gris_clair");
      slot.className =
        "lcdp-box-card-jour-in-calendrier-mois__slot " +
        "lcdp-box-card-jour-in-calendrier-mois__slot--" + couleur;
    });

    return card;
  }

  async function ouvrirCalendrierJourDepuisCard(card) {
    const etat = etatInteraction.calendrier;
    const dateIso = nettoyerTexte(card.dataset.date);
    const planningJour = etat?.planning?.find((jour) => String(jour.date || "") === dateIso);

    if (!etat || !planningJour?.ouvert) {
      throw new Error("Aucun horaire disponible pour cette date.");
    }

    const contenu = etat.contenu;
    contenu.innerHTML = "";

    const fragment = await chargerFragment("/OBJET/HTMLBASE/04-calendrier-jour.html");
    contenu.appendChild(fragment);

    const calendrier = contenu.querySelector("[data-lcdp-box-calendrier-jour]");
    const titre = contenu.querySelector("[data-lcdp-calendrier-jour-title]");
    const meta = contenu.querySelector("[data-lcdp-calendrier-jour-meta]");
    const message = contenu.querySelector("[data-lcdp-calendrier-jour-message]");
    const grille = contenu.querySelector("[data-lcdp-calendrier-jour-grid]");
    const boutonFermer = contenu.querySelector("[data-lcdp-calendrier-jour-close]");

    if (!calendrier || !titre || !meta || !message || !grille || !boutonFermer) {
      throw new Error("Structure calendrier journalier incomplète.");
    }

    calendrier.classList.add("lcdp-box-calendrier-jour--shift-detail");
    boutonFermer.hidden = true;
    titre.textContent = "Votre heure d’arrivée";
    meta.textContent = formaterDateFr(dateIso) + " · " + (etat.parc.nom || "Parc");

    const navigation = document.createElement("div");
    navigation.className = "lcdp-fiche-parc__navigation-shift";
    navigation.appendChild(
      creerBoutonCommande("Retour au planning", "lcdp-button-secondary", () => {
        afficherVueShiftDetailParc(contenu, etat.parc, "reservation").catch(console.error);
      })
    );
    calendrier.querySelector(".lcdp-box-calendrier-jour__header")?.prepend(navigation);

    const plages = construirePlagesJour(planningJour);
    const heures = genererHeuresDisponibles();

    heures.forEach((heure) => {
      const plage = trouverPlagePourHeure(plages, heure);
      if (!plage) return;

      const bouton = etatInteraction.templateHeureJour.cloneNode(true);
      const label = bouton.querySelector("[data-lcdp-card-heure-jour-label]");
      bouton.classList.add(
        "lcdp-box-card-heure-in-calendrier-jour--" + normaliserCouleurClasse(plage.couleur)
      );
      bouton.dataset.idparc = nettoyerTexte(etat.parc.idparc || etat.parc.id);
      bouton.dataset.date = dateIso;
      bouton.dataset.heure = heure;
      bouton.dataset.plagebookd = plage.nom;
      if (label) label.textContent = formaterHeureAffichee(heure);

      bouton.addEventListener("click", () => {
        traiterChoixHeure(bouton, etat.parc).catch(console.error);
      });
      grille.appendChild(bouton);
    });

    message.hidden = grille.children.length > 0;
    message.textContent = grille.children.length
      ? ""
      : "Aucun horaire d’arrivée n’est disponible pour cette date.";
  }

  function construirePlagesJour(planningJour) {
    const plages = [];
    const definitions = {
      plage1: { debut: "06:00", fin: "13:00" },
      plage2: { debut: "13:00", fin: "19:00" },
      plage3: { debut: "19:00", fin: "21:30" }
    };

    Object.entries(definitions).forEach(([nom, defaut]) => {
      const plage = planningJour?.plages?.[nom];
      if (!plage?.ouverte) return;

      plages.push({
        nom,
        debut: plage.debut || defaut.debut,
        fin: plage.fin || defaut.fin,
        couleur: normaliserCouleurClasse(plage.couleur)
      });
    });

    return plages;
  }

  function genererHeuresDisponibles() {
    const heures = [];
    for (let minutes = 6 * 60; minutes <= 21 * 60; minutes += 30) {
      heures.push(
        String(Math.floor(minutes / 60)).padStart(2, "0") + ":" +
        String(minutes % 60).padStart(2, "0")
      );
    }
    return heures;
  }

  function trouverPlagePourHeure(plages, heure) {
    const minutes = convertirHeureEnMinutes(heure);
    return plages.find((plage) => {
      return minutes >= convertirHeureEnMinutes(plage.debut) &&
        minutes < convertirHeureEnMinutes(plage.fin);
    }) || null;
  }

  function convertirHeureEnMinutes(heure) {
    const [h, m] = String(heure || "00:00").split(":").map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : 0;
  }

  async function traiterChoixHeure(bouton, parc) {
    const dateIso = nettoyerTexte(bouton.dataset.date);
    const heure = nettoyerTexte(bouton.dataset.heure);
    const plagebookd = nettoyerTexte(bouton.dataset.plagebookd);
    const idparc = nettoyerTexte(bouton.dataset.idparc);

    const confirme = await ouvrirConfirmationShift(
      "Confirmer l’heure d’arrivée",
      "Vous avez choisi le " + formaterDateFr(dateIso) + " à " + formaterHeureAffichee(heure) + "."
    );

    if (!confirme) return;

    bouton.disabled = true;

    try {
      await enregistrerReservation({
        idparc,
        datebookd: new Date(dateIso + "T" + heure + ":00").toISOString(),
        plagebookd
      });

      await afficherMessageShift("Votre nouvelle date a bien été enregistrée.", "information");
      const slot = document.getElementById("lcdp-lightbox-slot");
      if (slot) slot.innerHTML = "";
    } catch (error) {
      bouton.disabled = false;
      await afficherMessageShift(error.message || "Impossible d’enregistrer la réservation.");
    }
  }

  async function enregistrerReservation(payload) {
    if (!endpointFluxm) {
      throw new Error("Le service de réservation n’est pas configuré.");
    }

    const reponse = await fetch(endpointFluxm + "/creer-reservation", {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      headers: {
        "Accept": "application/json",
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });

    const data = await reponse.json().catch(() => null);

    if (reponse.status === 401) {
      window.location.href = pageConnexionMembre + "?source=fiche-parc&motif=inactive";
      return null;
    }

    if (!reponse.ok || !data || (data.ok !== true && data.success !== true)) {
      throw new Error(nettoyerTexte(data?.message) || "Impossible d’enregistrer la réservation.");
    }

    return data.reservation || null;
  }

  async function ouvrirConfirmationShift(titre, texte) {
    const hote = document.createElement("div");
    try {
      hote.appendChild(await chargerFragmentObjetFiche({}, "/HTMLBASE/02-dialogue-reference-choix.html"));
      const dialogue = hote.querySelector('[data-lcdp-dialogue-reference="choix"]');
      const titreDialogue = hote.querySelector("[data-lcdp-dialogue-titre]");
      const message = hote.querySelector("[data-lcdp-dialogue-message]");
      const annuler = hote.querySelector('[data-lcdp-dialogue-action="annuler"]');
      const confirmer = hote.querySelector('[data-lcdp-dialogue-action="confirmer"]');
      if (!dialogue || !titreDialogue || !message || !annuler || !confirmer) {
        throw new Error("Structure CHOIX incomplète.");
      }
      titreDialogue.textContent = titre;
      message.textContent = texte;
      annuler.textContent = "Annuler";
      confirmer.textContent = "Confirmer";
      dialogue.dataset.lcdpDialogueContext = "conteneur";
      (document.querySelector(".lcdp-app-wrapper") || document.querySelector(".lcdp-site-page")).appendChild(hote);
      return await new Promise(resolve => {
        let termine = false;
        const fermer = valeur => {
          if (termine) return;
          termine = true;
          hote.remove();
          resolve(valeur);
        };
        annuler.addEventListener("click", () => fermer(false), { once: true });
        confirmer.addEventListener("click", () => fermer(true), { once: true });
        dialogue.addEventListener("click", event => {
          if (event.target === dialogue) fermer(false);
        });
        { const boiteFocus = confirmer?.closest('[data-lcdp-dialogue-reference], dialog, [role="dialog"], [role="alertdialog"], .lcdp-dialogue-ref'); if (boiteFocus) { const cibleFocus = boiteFocus.querySelector('[data-lcdp-dialogue-titre], h1, h2, h3') || boiteFocus; cibleFocus.tabIndex = -1; cibleFocus.focus({ preventScroll: true }); } }
      });
    } catch (erreur) {
      hote.remove();
      throw erreur;
    }
  }

  async function afficherMessageShift(message, profil = null) {
    await afficherAlerteFicheParc(
      message,
      "orange",
      "Fermer",
      profil === "information" ? { profil: "information", titre: "Réservation enregistrée" } : {}
    );
  }

  async function afficherAlerteFicheParc(
    message,
    couleurAction = "orange",
    libelleBouton = "OK",
    options = {}
  ) {
    if (options.profil === "information") {
      const conteneur = document.createElement("div");
      try {
        conteneur.appendChild(await chargerFragmentObjetFiche({}, "/HTMLBASE/02-dialogue-reference-information.html"));
        const dialogue = conteneur.querySelector('[data-lcdp-dialogue-reference="information"]');
        const titre = conteneur.querySelector("[data-lcdp-dialogue-titre]");
        const texte = conteneur.querySelector("[data-lcdp-dialogue-message]");
        const bouton = conteneur.querySelector('[data-lcdp-dialogue-action="compris"]');
        if (!dialogue || !titre || !texte || !bouton) throw new Error("Structure INFORMATION incomplète.");
        titre.textContent = options.titre || "Information";
        texte.textContent = String(message || "");
        bouton.textContent = libelleBouton;
        dialogue.dataset.lcdpDialogueContext = "conteneur";
        (document.querySelector(".lcdp-app-wrapper") || document.querySelector(".lcdp-site-page")).appendChild(conteneur);
        const annulationPossible = options.annulationPossible === true;
        let boutonAnnuler = null;
        if (annulationPossible) {
          boutonAnnuler = document.createElement("button");
          boutonAnnuler.type = "button";
          boutonAnnuler.className = "lcdp-dialogue-ref__bouton lcdp-dialogue-ref__bouton--secondaire";
          boutonAnnuler.textContent = "Fermer";
          bouton.parentElement.prepend(boutonAnnuler);
        }
        return await new Promise(resolve => {
          let resolu = false;
          const fermer = valeur => {
            if (resolu) return;
            resolu = true;
            conteneur.remove();
            resolve(valeur);
          };
          bouton.addEventListener("click", () => fermer(true), { once: true });
          boutonAnnuler?.addEventListener("click", () => fermer(false), { once: true });
          if (annulationPossible) {
            dialogue.addEventListener("click", event => {
              if (event.target === dialogue) fermer(false);
            });
          }
          { const boiteFocus = bouton?.closest('[data-lcdp-dialogue-reference], dialog, [role="dialog"], [role="alertdialog"], .lcdp-dialogue-ref'); if (boiteFocus) { const cibleFocus = boiteFocus.querySelector('[data-lcdp-dialogue-titre], h1, h2, h3') || boiteFocus; cibleFocus.tabIndex = -1; cibleFocus.focus({ preventScroll: true }); } }
        });
      } catch (error) {
        conteneur.remove();
        throw error;
      }
    }

    const conteneur = document.createElement("div");
    const focusInitial = document.activeElement;
    try {
      const fragmentPrecharge = promesseAlertePublique ? await promesseAlertePublique : null;
      const fragment = fragmentPrecharge
        ? fragmentPrecharge.cloneNode(true)
        : await chargerFragmentObjetFiche({}, "/HTMLBASE/02-dialogue-reference-erreur.html");
      conteneur.appendChild(fragment);

      const dialogue = conteneur.querySelector('[data-lcdp-dialogue-reference="erreur"]');
      const titre = conteneur.querySelector("[data-lcdp-dialogue-titre]");
      const texte = conteneur.querySelector("[data-lcdp-dialogue-message]");
      const bouton = conteneur.querySelector('[data-lcdp-dialogue-action="fermer"]');

      if (!dialogue || !titre || !texte || !bouton) {
        throw new Error("Structure ERREUR de la fiche parc incomplète.");
      }

      titre.textContent = options.titre || "Erreur";
      texte.textContent = String(message || "");
      bouton.textContent = libelleBouton;
      if (couleurAction === "vert") {
        bouton.classList.remove("lcdp-dialogue-ref__bouton--principal");
        bouton.classList.add("lcdp-dialogue-ref__bouton--secondaire");
      } else if (couleurAction === "orange") {
        bouton.classList.add("lcdp-button-orange");
      }

      dialogue.dataset.lcdpDialogueContext = "conteneur";
      (document.querySelector(".lcdp-app-wrapper") || document.querySelector(".lcdp-site-page")).appendChild(conteneur);
      return await new Promise(resolve => {
        let termine = false;
        const fermer = valeur => {
          if (termine) return;
          termine = true;
          document.removeEventListener("keydown", clavier);
          conteneur.remove();
          if (focusInitial?.isConnected && typeof focusInitial.focus === "function") {
            focusInitial.focus({ preventScroll: true });
          }
          resolve(valeur);
        };
        const clavier = event => {
          if (event.key === "Escape") { event.preventDefault(); fermer(false); }
        };
        bouton.addEventListener("click", () => fermer(true), { once: true });
        dialogue.addEventListener("click", event => {
          if (event.target === dialogue) fermer(false);
        });
        document.addEventListener("keydown", clavier);
        { const boiteFocus = bouton?.closest('[data-lcdp-dialogue-reference], dialog, [role="dialog"], [role="alertdialog"], .lcdp-dialogue-ref'); if (boiteFocus) { const cibleFocus = boiteFocus.querySelector('[data-lcdp-dialogue-titre], h1, h2, h3') || boiteFocus; cibleFocus.tabIndex = -1; cibleFocus.focus({ preventScroll: true }); } }
      });
    } catch (erreur) {
      conteneur.remove();
      throw erreur;
    }
  }

  function changerMois(etat, delta) {
    const date = new Date(etat.annee, etat.mois - 1 + delta, 1);
    etat.annee = date.getFullYear();
    etat.mois = date.getMonth() + 1;
  }

  function construireDateIso(annee, mois, jour) {
    return String(annee) + "-" + String(mois).padStart(2, "0") + "-" + String(jour).padStart(2, "0");
  }

  function dateAujourdhuiIso() {
    const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(p=>[p.type,p.value]));
    return p.year+"-"+p.month+"-"+p.day;
  }

  function formaterMoisAnnee(annee, mois) {
    return new Intl.DateTimeFormat("fr-FR", {
      month: "long",
      year: "numeric"
    }).format(new Date(annee, mois - 1, 1));
  }

  function formaterDateFr(dateIso) {
    const date = new Date(dateIso + "T12:00:00");
    return Number.isNaN(date.getTime())
      ? dateIso
      : date.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
  }

  function formaterHeureAffichee(heure) {
    const match = String(heure || "").match(/^(\d{2}):(\d{2})$/);
    return match ? String(Number(match[1])) + "h" + match[2] : heure;
  }

  function normaliserCouleurClasse(couleur) {
    const valeur = String(couleur || "gris_clair").trim().toLowerCase();
    if (["vert", "orange", "rouge_clair", "rouge", "gris_fonce", "gris_clair"].includes(valeur)) {
      return valeur;
    }
    if (valeur === "fonce") return "gris_fonce";
    return "gris_clair";
  }

  function attendre(delai) {
    return new Promise((resolve) => window.setTimeout(resolve, delai));
  }

  async function partagerFicheParc(
    parc,
    typepartage = "fiche"
  ) {
    const emails = await ouvrirDialoguePartageEmailsPublic();

    if (!emails) {
      return;
    }

    try {
      const resultat = await envoyerPartagePublic(
        parc,
        emails,
        typepartage
      );

      await afficherAlerteFicheParc(
        nettoyerTexte(resultat?.message) ||
        "Le partage a bien été envoyé.",
        "vert",
        "OK",
        { profil: "information", titre: "Partage envoyé" }
      );
    } catch (error) {
      await afficherAlerteFicheParc(
        normaliserMessageErreurPartagePublic(error?.message),
        "vert"
      );
    }
  }

  // Objet Dialogue Champ et champs de formulaire communs aux espaces public et membre.
  async function ouvrirDialoguePartageEmailsPublic({
    hote = (document.querySelector(".lcdp-app-wrapper") || document.querySelector(".lcdp-site-page")),
    chargerObjet = chemin => chargerFragment("/OBJET" + chemin)
  } = {}) {
    const [fragment, fragmentChamp] = await Promise.all([
      chargerObjet("/HTMLBASE/04-dialogue-champ.html"),
      chargerObjet("/HTMLBASE/03-champ-formulaire.html")
    ]);
    const conteneur = document.createElement("div");
    conteneur.appendChild(fragment);
    const box = conteneur.querySelector("[data-lcdp-box-dialogue-champ]");
    const form = conteneur.querySelector("[data-lcdp-dialogue-champ-form]");
    const titre = conteneur.querySelector("[data-lcdp-dialogue-champ-title]");
    const message = conteneur.querySelector("[data-lcdp-dialogue-champ-error]");
    const liste = conteneur.querySelector("[data-lcdp-dialogue-champ-content]");
    const actions = conteneur.querySelector("[data-lcdp-dialogue-champ-actions]");
    const envoyer = conteneur.querySelector("[data-lcdp-dialogue-champ-submit]");
    const annuler = conteneur.querySelector("[data-lcdp-dialogue-champ-cancel]");
    const modeleChamp = fragmentChamp.querySelector("[data-lcdp-box-champ-formulaire]");
    if (![box, form, titre, message, liste, actions, envoyer, annuler, modeleChamp].every(Boolean)
      || !modeleChamp.querySelector("[data-lcdp-champ-control]")) {
      throw new Error("Structure du formulaire de partage incomplète.");
    }

    titre.textContent = "Partager ce parc";
    titre.tabIndex = -1;
    message.hidden = true;
    form.autocomplete = "off";
    envoyer.textContent = "Envoyer";
    envoyer.classList.remove("lcdp-button-accueil-blue");
    envoyer.classList.add("lcdp-button--foret");

    function creerLienAction(libelle, action) {
      const lien = document.createElement("a");
      lien.href = "#";
      lien.className = "lcdp-link-secondary";
      lien.textContent = libelle;
      lien.setAttribute("role", "button");
      lien.addEventListener("click", event => {
        event.preventDefault();
        action();
      });
      lien.addEventListener("keydown", event => {
        if (event.key === " ") {
          event.preventDefault();
          action();
        }
      });
      return lien;
    }

    const ajouter = creerLienAction("Ajouter un email", () => ajouterChamp(true));

    function actualiserChamps() {
      const champs = Array.from(liste.children);
      champs.forEach((champ, index) => {
        const input = champ.querySelector("input[type='email']");
        input.name = "destinataire-" + (index + 1);
        input.setAttribute("aria-label", "Adresse e-mail " + (index + 1));
      });
      const dernier = champs[champs.length - 1];
      dernier.querySelector("[data-lcdp-partage-ajout]").appendChild(ajouter);
      message.hidden = true;
    }

    function ajouterChamp(avecFocus = false) {
      const premier = liste.children.length === 0;
      const champ = modeleChamp.cloneNode(true);
      champ.querySelector("[data-lcdp-champ-label-zone]")?.remove();
      const input = document.createElement("input");
      input.type = "email";
      input.placeholder = "Adresse e-mail";
      input.autocomplete = "off";
      champ.querySelector("[data-lcdp-champ-control]").appendChild(input);

      const ligneActions = document.createElement("div");
      ligneActions.className = "lcdp-box-formulaire__options";
      const emplacementAjout = document.createElement("span");
      emplacementAjout.setAttribute("data-lcdp-partage-ajout", "");
      ligneActions.appendChild(emplacementAjout);
      if (!premier) {
        const supprimer = creerLienAction("Supprimer l’email", () => {
          const suivant = champ.nextElementSibling;
          champ.remove();
          actualiserChamps();
          (suivant?.querySelector("input[type='email']") || ajouter).focus();
        });
        ligneActions.appendChild(supprimer);
      }
      champ.appendChild(ligneActions);
      liste.appendChild(champ);
      actualiserChamps();
      if (avecFocus) input.focus();
    }

    ajouterChamp();

    const focusAvant = document.activeElement;
    if(!hote || hote===document.body)throw Error("Wrapper de partage indisponible.");
    box.dataset.lcdpDialogueContext = "conteneur";
    hote.appendChild(conteneur);
    // Le dialogue reçoit le focus, jamais un champ destinataire à l'ouverture.
    titre.focus({preventScroll:true});

    return new Promise(resolve => {
      let resolu = false;
      function fermer(valeur) {
        if (resolu) return;
        resolu = true;
        conteneur.remove();
        if (valeur === null && focusAvant?.isConnected) focusAvant.focus({preventScroll:true});
        resolve(valeur);
      }

      form.addEventListener("submit", event => {
        event.preventDefault();
        const emailsSaisis = Array.from(liste.querySelectorAll("input[type='email']"))
          .map(input => nettoyerEmailPartage(input.value)).filter(Boolean);
        const emails = [...new Set(emailsSaisis)];
        let erreur = "";
        if (!emailsSaisis.length) erreur = "Renseignez au moins une adresse e-mail.";
        else if (emailsSaisis.some(email => !emailValidePartage(email))) erreur = "Une adresse e-mail est invalide.";
        else if (emails.length > 10) erreur = "Le partage est limité à 10 adresses e-mail.";
        if (erreur) {
          message.textContent = erreur;
          message.hidden = false;
          return;
        }
        fermer(emails);
      });
      annuler.addEventListener("click", () => fermer(null));
      box.addEventListener("click", event => {
        if (event.target === box) fermer(null);
      });
      box.addEventListener("keydown", event => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          fermer(null);
        }
      });
    });
  }

  async function envoyerPartagePublic(
    parc,
    emails,
    typepartage
  ) {
    if (!endpointPartagePages) {
      throw new Error(
        "Le service de partage est temporairement indisponible."
      );
    }

    const typeNormalise = typepartage === "planning"
      ? "planning"
      : "fiche";
    const idparc = nettoyerTexte(
      parc?.idparc || parc?.id
    );
    const nomparc = nettoyerTexte(
      parc?.nom || parc?.nomparc
    );
    const dptmt = nettoyerDepartement(
      parc?.dptmt || parc?.departement
    );

    if (!idparc || !nomparc) {
      throw new Error("Le parc à partager est incomplet.");
    }

    const reponse = await fetch(endpointPartagePages, {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      headers: construireHeadersAccesPartage({
        "Accept": "application/json",
        "Content-Type": "application/json"
      }),
      body: JSON.stringify({
        typepartage: typeNormalise,
        idparc,
        nomparc,
        dptmt,
        emails,
        tokenPartage,
        contextePartage
      })
    });
    const data = await reponse.json().catch(() => null);

    if (
      !reponse.ok ||
      !data ||
      (data.ok !== true && data.success !== true)
    ) {
      throw new Error(
        nettoyerTexte(data?.message) ||
        "Le partage n’a pas pu être envoyé."
      );
    }

    return data;
  }

  function normaliserMessageErreurPartagePublic(message) {
    const texte = nettoyerTexte(message);

    if (!texte) {
      return "Le partage n’a pas pu être envoyé pour le moment. Merci de réessayer dans quelques instants.";
    }

    if (
      texte.includes("session membre") ||
      texte.includes("session de partage") ||
      texte.includes("Lien de partage") ||
      texte.includes("lien de partage")
    ) {
      return "Ce lien de partage n’est plus valide. Demandez un nouveau partage de cette page.";
    }

    if (
      texte.includes("Variables manquantes") ||
      texte.includes("configuration") ||
      texte.includes("service de partage")
    ) {
      return "Le service de partage est temporairement indisponible.";
    }

    return texte;
  }

  function nettoyerEmailPartage(value) {
    return String(value || "")
      .trim()
      .toLowerCase();
  }

  function emailValidePartage(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
      String(email || "")
    );
  }

  function initialiserSessionPartageNavigateur() {
    const cleStockage = "lcdp_partage_parc";
    let valeur = "";

    try {
      const fragment = String(window.location.hash || "")
        .replace(/^#/, "");
      const parametresFragment = new URLSearchParams(fragment);
      valeur = nettoyerTexte(
        parametresFragment.get("partage_session")
      );

      if (valeur) {
        window.sessionStorage.setItem(cleStockage, valeur);
        window.history.replaceState(
          null,
          document.title,
          window.location.pathname +
            window.location.search
        );
      } else {
        valeur = nettoyerTexte(
          window.sessionStorage.getItem(cleStockage)
        );
      }
    } catch {
      valeur = "";
    }

    return valeur;
  }

  function construireHeadersAccesPartage(headers = {}) {
    const resultat = { ...headers };

    if (sessionPartage) {
      resultat["X-LCDP-Partage-Session"] = sessionPartage;
    }

    return resultat;
  }

  function construireUrlAvecParc(
    urlSource,
    parc,
    parametresComplementaires = {}
  ) {
    const url = new URL(
      urlSource,
      window.location.href
    );

    if (parc.idparc) {
      url.searchParams.set(
        "idparc",
        parc.idparc
      );
    }

    if (parc.nom) {
      url.searchParams.set("nom", parc.nom);
    }

    if (parc.dptmt) {
      url.searchParams.set(
        "dptmt",
        parc.dptmt
      );
    }

    Object.entries(
      parametresComplementaires
    ).forEach(([cle, valeur]) => {
      if (valeur !== undefined && valeur !== null) {
        url.searchParams.set(
          cle,
          String(valeur)
        );
      }
    });

    return url.toString();
  }

  function construireCheminImageParc(
    parc,
    fichier
  ) {
    const departement = nettoyerDepartement(
      parc.dptmt
    );
    const dossierParc =
      normaliserNomParcPourChemin(parc.nom);
    const nomFichier = String(fichier || "")
      .replace(/^\/+/, "");

    if (
      !departement ||
      !dossierParc ||
      !nomFichier
    ) {
      return (
        dossierImagesParc +
        "/cardlogo.webp"
      );
    }

    return (
      dossierImagesParc +
      "/" +
      encodeURIComponent(departement) +
      "/" +
      encodeURIComponent(dossierParc) +
      "/" +
      encodeURIComponent(nomFichier)
    );
  }

  function construireTexteAccesParc(parc) {
    // Source unique du bloc « Accès Ma Clé » : public.parcs.entreeparc.
    // Le texte permanent est initialisé en base par le SQL précédent.
    const texteEnregistre = parc?.entreeparc;
    return typeof texteEnregistre === "string" && texteEnregistre.trim()
      ? texteEnregistre.trim()
      : "Accès au parc non renseigné.";
  }

  function normaliserNomParcPourChemin(valeur) {
    return String(valeur || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .replace(/_+/g, "_");
  }

  function nettoyerDepartement(valeur) {
    const departement = String(valeur || "")
      .trim()
      .toUpperCase()
      .replace(/\s+/g, "");

    if (/^[1-9]$/.test(departement)) {
      return "0" + departement;
    }

    return departement;
  }

  // Affichage uniquement : evite « Parc de Parc de ... » sans modifier les noms en base.
  function nomParcAffiche(valeur) {
    const brut = nettoyerTexte(valeur);
    const sansPrefixe = brut.replace(/^(?:parc\s+(?:(?:de|du|des)\s+|d[’\']\s*)?)+/i, "").trim();
    const prefixe = /^parc\s+(du|des)\s+/i.test(brut)
      ? "Parc " + brut.match(/^parc\s+(du|des)\s+/i)[1].toLowerCase() + " "
      : /^parc\s+d[’']/i.test(brut) ? "Parc d’" : "Parc de ";
    return (prefixe + (sansPrefixe || brut || "nom inconnu")).toLocaleUpperCase("fr-FR");
  }

  function nettoyerTexte(valeur) {
    return String(valeur || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function afficherStatut(message, termine) {
    const statut = document.getElementById(
      "lcdp-fiche-parc-status"
    );

    if (!statut) {
      return;
    }

    if (termine) {
      statut.hidden = true;
      statut.textContent = "";
      return;
    }

    statut.hidden = false;
    statut.textContent =
      message || "[Chargement de la fiche parc]";
  }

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
        : siteBase +
            "/" +
            chemin.replace(/^\.\//, "");
    }

    return chemin.startsWith("/")
      ? ".." + chemin
      : chemin;
  }

  function construireUrlMembre(chemin) {
    const valeur = String(chemin || "");

    if (
      valeur.startsWith("http://") ||
      valeur.startsWith("https://")
    ) {
      return valeur;
    }

    if (
      typeof config.membreUrl === "function"
    ) {
      return config.membreUrl(valeur);
    }

    const membreBase = String(
      config.membreBaseUrl ||
      config.MEMBRE_BASE ||
      config.siteBase ||
      siteBase ||
      ""
    ).replace(/\/$/, "");

    if (membreBase) {
      return valeur.startsWith("/")
        ? membreBase + valeur
        : membreBase +
            "/" +
            valeur.replace(/^\.\//, "");
    }

    return valeur.startsWith("/")
      ? ".." + valeur
      : valeur;
  }

  function appliquerRoutesSite(
    racine = document
  ) {
    racine
      .querySelectorAll("[data-site-href]")
      .forEach((element) => {
        element.setAttribute(
          "href",
          construireUrlSite(
            element.dataset.siteHref
          )
        );
      });

    racine
      .querySelectorAll("[data-site-src]")
      .forEach((element) => {
        element.setAttribute(
          "src",
          construireUrlSite(
            element.dataset.siteSrc
          )
        );
      });

    racine
      .querySelectorAll("a[href^='/']")
      .forEach((element) => {
        element.setAttribute(
          "href",
          construireUrlSite(
            element.getAttribute("href")
          )
        );
      });

    racine
      .querySelectorAll("img[src^='/']")
      .forEach((element) => {
        element.setAttribute(
          "src",
          construireUrlSite(
            element.getAttribute("src")
          )
        );
      });
  }

  async function chargerFragment(chemin) {
    const reponse = await fetch(
      construireUrlSite(chemin),
      {
        method: "GET",
        credentials: "same-origin",
        cache: "no-cache"
      }
    );

    if (!reponse.ok) {
      throw new Error(
        "Fragment introuvable : " + chemin
      );
    }

    const html = await reponse.text();
    const template =
      document.createElement("template");

    template.innerHTML = html.trim();

    return template.content.cloneNode(true);
  }

  function chargerScriptUneFois(chemin) {
    const src = construireUrlSite(chemin);

    if (
      document.querySelector(
        `script[data-lcdp-script="${chemin}"]`
      )
    ) {
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const script =
        document.createElement("script");

      script.src = src;
      script.defer = true;
      script.dataset.lcdpScript = chemin;
      script.onload = resolve;
      script.onerror = () => {
        reject(
          new Error(
            "Script introuvable : " + chemin
          )
        );
      };

      document.body.appendChild(script);
    });
  }

  async function initialiserBandeau() {
    const slot = document.getElementById(
      "lcdp-bandeau-slot"
    );

    if (!slot) {
      return;
    }

    slot.innerHTML = "";

    const bandeau = await chargerFragment(
      "/ESPACE-PUBLIC/box-bandeau-nav-public.html"
    );

    slot.appendChild(bandeau);
    appliquerRoutesSite(slot);

    await chargerScriptUneFois(
      "/ESPACE-PUBLIC/box-menu-burger-public.js"
    );

    if (
      typeof window
        .LCDP_initialiserMenuBurgerPublic ===
      "function"
    ) {
      await window
        .LCDP_initialiserMenuBurgerPublic();
    }
  }

  async function initialiserFooter() {
    const slot = document.getElementById(
      "lcdp-footer-slot"
    );

    if (!slot) {
      return;
    }

    slot.innerHTML = "";

    const footer = await chargerFragment(
      "/OBJET/HTMLBASE/02-footer.html"
    );

    slot.appendChild(footer);
    appliquerRoutesSite(slot);
  }
})();

(() => {
  "use strict";
  // Présentation PLANIFIER commune : aucun droit, appel API ou action de réservation.
  const DOSSIER_IMAGES_PARC_OBJET = "/IMAG/PARC";
  const NOM_IMAGE_CARD_PARC = "card1.webp";

  function composerEntetePhotoPlanning(entete, titre, statut, ligneParc, croix, construireUrlObjet) {
    entete.classList.add("lcdp-card-parc-light", "lcdp-planifier-entete-photo");
    const media = document.createElement("div");
    media.className = "lcdp-box-card-parc__media lcdp-box-card-parc__media--avec-nom";
    const photo = document.createElement("img");
    photo.className = "lcdp-box-card-parc__image";
    photo.alt = "";
    photo.decoding = "async";
    const haut = document.createElement("div");
    haut.className = "lcdp-planifier-photo-titres";
    haut.append(titre, statut);
    ligneParc.classList.add("lcdp-card-parc-light__pied");
    const nom = ligneParc.querySelector(".lcdp-planifier-parc-en-tete");
    nom?.classList.add("lcdp-box-card-parc__nom-image");
    media.append(photo, haut, ligneParc, croix);
    entete.prepend(media);
    const secours = construireUrlObjet(DOSSIER_IMAGES_PARC_OBJET + "/cardlogo.webp");
    photo.addEventListener("error", () => {
      if (photo.getAttribute("src") !== secours) {
        photo.alt = "Image d’illustration par défaut";
        photo.src = secours;
      }
    });
    return parc => {
      entete.toggleAttribute("data-lcdp-parc-selectionne", Boolean(parc));
      const url = parc ? construireUrlImageParc(parc, construireUrlObjet) : secours;
      if (photo.getAttribute("src") !== url) photo.src = url;
      photo.alt = parc ? "Photo du parc " + nomParcAvecDepartementPlanifier(parc) : "";
    };
  }

  function habillerNavigationPlanning(navigation) {
    if (!navigation) return;
    const cadre = document.createElement("div");
    cadre.className = "lcdp-box-carousel lcdp-box-carousel--progression lcdp-planifier-navigation-carrousel";
    cadre.setAttribute("data-lcdp-box-carousel", "");
    cadre.setAttribute("data-lcdp-carousel-initialise", "true");
    navigation.before(cadre);
    cadre.appendChild(navigation);
    navigation.classList.add("lcdp-box-carousel__navigation");
    const boutons = navigation.querySelectorAll("button");
    boutons.forEach((bouton, index) => {
      bouton.classList.remove("lcdp-box-calendrier-mois__nav-button");
      bouton.classList.add("lcdp-box-carousel__button", index === 0 ? "lcdp-box-carousel__button--prev" : "lcdp-box-carousel__button--next");
      const ns = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(ns, "svg");
      for (const [k,v] of Object.entries({viewBox:"0 0 12 12",width:"10",height:"10","aria-hidden":"true",focusable:"false"})) svg.setAttribute(k,v);
      svg.classList.add("lcdp-box-carousel__chevron");
      const trace = document.createElementNS(ns, "path");
      for (const [k,v] of Object.entries({d:index === 0 ? "M 8 2 L 4 6 L 8 10" : "M 4 2 L 8 6 L 4 10",fill:"none",stroke:"currentColor","stroke-width":"1.7","stroke-linecap":"round","stroke-linejoin":"round"})) trace.setAttribute(k,v);
      svg.appendChild(trace);
      bouton.replaceChildren(svg);
    });
  }

  function definitionsAutorisationsPlanifier() {
    return [
      ["duo", "DUO SEUL", "🧑‍🤝‍🧑"],
      ["famille", "+ FAMILLE", "🏠"],
      ["coach", "+ COACH", "🏋️"],
      ["famille-coach", "TOUS", "🌟"]
    ];
  }

  function creerPictoAutorisationPlanifier(type) {
    const definition = definitionsAutorisationsPlanifier().find(item => item[0] === type);
    if (!definition) return null;
    const icone = document.createElement("span");
    icone.className = "lcdp-planifier-filtre-categorie__picto";
    icone.textContent = definition[2];
    icone.setAttribute("aria-hidden", "true");
    return icone;
  }

  function ajouterPictosAutorisationsPlanifier(conteneur, autorisation) {
    const types = ["duo",
      ...(autorisation === "coach" || autorisation === "famille-coach" ? ["coach"] : []),
      ...(autorisation === "famille" || autorisation === "famille-coach" ? ["famille"] : [])];
    conteneur.append(" (" + types.map(type => type.toUpperCase()).join(", ") + ")");
    for (const type of types) {
      const picto = creerPictoAutorisationPlanifier(type);
      conteneur.append(" ", picto);
    }
  }

  function determinerAutorisationPlage(plage) {
    // La présence de DUO n'affecte pas la couleur : seul compte le droit
    // supplémentaire d'accueillir des invités FAMILLE et/ou COACH.
    const categories = Array.isArray(plage?.categories)
      ? plage.categories.map(valeur => String(valeur || "").trim().toUpperCase())
      : [];
    const famille = categories.includes("FAMILLE");
    const coach = categories.includes("COACH");
    if (famille && coach) return "famille-coach";
    if (famille) return "famille";
    if (coach) return "coach";
    return "duo";
  }

  function appliquerRenduPlageLecture(slot, nomPlage, plage, appliquerVisibiliteCategorie = () => {}) {
    const plageOuverte = plage && plage.ouverte === true;
    if (!plageOuverte) {
      // Conserver un contour très léger : les cinq plages restent repérables.
      slot.classList.add("lcdp-planifier-plage--non-ouverte");
      slot.setAttribute("data-lcdp-tooltip", construireTitrePlagePlanning(nomPlage, null));
      return;
    }
    slot.classList.remove("lcdp-planifier-plage--masquee");
    const autorisation = determinerAutorisationPlage(plage);
    slot.classList.add("lcdp-planifier-plage--" + autorisation);
    slot.dataset.autorisation = autorisation;
    appliquerVisibiliteCategorie(slot, autorisation);
    const largeurJauge = normaliserLargeurJauge(plage?.jauge);
    if (largeurJauge > 0) {
      slot.classList.add("lcdp-box-card-jour-in-calendrier-mois__slot--avec-jauge");
      slot.classList.add("lcdp-planifier-jauge--" + largeurJauge);
    }
    slot.setAttribute("data-lcdp-tooltip", construireTitrePlagePlanning(nomPlage, plage));
  }

  function normaliserLargeurJauge(value) {
    const largeur = Number(value);

    if (![0, 60, 80, 100].includes(largeur)) {
      return 0;
    }

    return largeur;
  }

  function construireTitrePlagePlanning(nomPlage, plage) {
    const numero = String(nomPlage || "").replace("plage", "");

    if (!plage || plage.ouverte !== true) {
      return "Plage " + numero + " fermée";
    }

    const categories = Array.isArray(plage.categories)
      ? plage.categories
      : [];

    const libellesCategories = categories.map((categorie) => {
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
      libellesCategories.length
        ? libellesCategories.join(" + ")
        : "ouverte"
    ];

    if (plage.privatisation) {
      morceaux.push("privatisation");
    }

    const ratio = Number(plage.ratio);

    if (Number.isFinite(ratio) && ratio >= 0) {
      morceaux.push(
        "occupation " + Math.round(ratio * 100) + " %"
      );
    }

    return morceaux.join(" · ");
  }

  function construireUrlImageParc(parc, construireUrlObjet) {
    const departement = nettoyerDepartement(parc?.dptmt || parc?.departement || "");
    const dossierParc = normaliserNomParcPourChemin(parc?.nom || parc?.nomparc || "");

    if (!departement || !dossierParc) {
      return construireUrlObjet(DOSSIER_IMAGES_PARC_OBJET + "/parc-defaut.webp");
    }

    return construireUrlObjet(
      DOSSIER_IMAGES_PARC_OBJET +
      "/" + encodeURIComponent(departement) +
      "/" + encodeURIComponent(dossierParc) +
      "/" + NOM_IMAGE_CARD_PARC
    );
  }

  function nomParcAvecDepartementPlanifier(parc) {
    const code = String(parc?.dptmt || parc?.departement || '').trim();
    let nom = String(parc?.nom || parc?.nomparc || 'Parc').trim() || 'Parc';
    if (code && /^\d{2,3}$/.test(code)) {
      const suffixe = new RegExp('(?:\\s*[-–—]\\s*|\\s*\\()' + code + '\\)?\\s*$', 'i');
      nom = nom.replace(suffixe, '').trim() || nom;
    }
    // Règle commune de présentation : le nom du parc est toujours en majuscules,
    // même si une réponse intermédiaire ne respecte pas la casse de public.parcs.nom.
    return nomParcAfficheMembre(nom) + (code ? ' (' + code + ')' : '');
  }

  function nomParcAfficheMembre(valeur) {
    const brut = String(valeur || '').trim();
    return (/^parc\s+(?:de|du|des)\s+|^parc\s+d[’']/i.test(brut) ? brut : 'Parc de ' + (brut.replace(/^parc\s*/i, '') || 'nom inconnu')).toLocaleUpperCase('fr-FR');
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

  // Constructeur de présentation unique des calendriers PLANIFIER.
  // Les contrôleurs injectent données, droits et actions, sans modifier la structure des cartes.
  const CLES_PLAGES = ["plage1","plage2","plage3","plage4","plage5"];

  function actualiserTitreFiltresPlanifier(titre, coach = false) {
    if (!titre) return;
    if (coach) {
      titre.textContent = "FILTRE COACH (PRÉSENCE PARC)";
      return;
    }
    const label = document.createElement("button");
    label.type = "button";
    // Label d'action de référence : rayon 6 px, sans le badge pilule.
    label.className = "lcdp-ui-badge--action lcdp-ui-badge--amber";
    label.textContent = "Filtres invités (accès parc)";
    titre.replaceChildren(label);
    // Le label utilise le même contrôleur de repli que le chevron.
    label.addEventListener("click", () => {
      titre.closest("[data-lcdp-repli-entete]")?.querySelector(".lcdp-button--repli")?.click();
    });
    synchroniserLabelFiltresPlanifier(titre);
  }

  function synchroniserLabelFiltresPlanifier(titre) {
    const label = titre?.querySelector(".lcdp-ui-badge--action");
    const commande = titre?.closest("[data-lcdp-repli-entete]")?.querySelector(".lcdp-button--repli");
    if (!label || !commande) return;
    for (const attribut of ["aria-controls", "aria-expanded"]) {
      const valeur = commande.getAttribute(attribut);
      if (valeur !== null) label.setAttribute(attribut, valeur);
    }
  }

  function relierLabelFiltresPlanifier(titre, commande) {
    if (!commande) return;
    synchroniserLabelFiltresPlanifier(titre);
    commande.addEventListener("click", () => synchroniserLabelFiltresPlanifier(titre));
  }

  function associerMentionAbonnementDate(date, mention) {
    let bloc = date.parentElement;
    if (!bloc.classList.contains("lcdp-planifier-date-abonnement")) {
      bloc = document.createElement("div");
      bloc.className = "lcdp-planifier-date-abonnement";
      date.before(bloc);
      bloc.appendChild(date);
    }
    bloc.querySelector(".lcdp-planifier-mention-abonnement-mois, .lcdp-planifier-mention-abonnement-jour")?.remove();
    bloc.appendChild(mention);
  }

  function construireDateIso(annee, mois, jour) {
    return [
      String(annee).padStart(4, "0"),
      String(mois).padStart(2, "0"),
      String(jour).padStart(2, "0")
    ].join("-");
  }

  function construireLibelleJour(dateIso, ouvert) {
    const date = new Date(dateIso + "T12:00:00Z");
    const libelleDate = Number.isNaN(date.getTime())
      ? dateIso
      : date.toLocaleDateString("fr-FR", {
          timeZone: "Europe/Paris",
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric"
        });

    return libelleDate + (ouvert ? " disponible" : " indisponible");
  }

  function formaterMoisAnnee(annee, mois) {
    const date = new Date(Date.UTC(annee, mois - 1, 1, 12));

    return date.toLocaleDateString("fr-FR", {
      timeZone: "Europe/Paris",
      month: "long",
      year: "numeric"
    });
  }

  function formaterHeureAffichee(heure) {
    return String(heure || "").replace(":", "h");
  }

  function construireFiltresInvites(fragmentLegende, filtres, onChange) {
    const legende = fragmentLegende?.querySelector("[data-lcdp-box-legende]") || document.createElement("div");
    legende.className = "lcdp-box-legende lcdp-planifier-legende-autorisations";
    legende.setAttribute("role", "group");
    legende.setAttribute("aria-label", "Filtrer les plages par catégories autorisées");
    const contenuLegende = legende.querySelector("[data-lcdp-legende-contenu]") || document.createElement("div");
    contenuLegende.className = "lcdp-box-legende__contenu";
    if (!contenuLegende.parentNode) legende.appendChild(contenuLegende);
    contenuLegende.replaceChildren();
    const titreFiltres = document.createElement("span");
    titreFiltres.className = "lcdp-box-legende__titre";
    actualiserTitreFiltresPlanifier(titreFiltres);
    contenuLegende.appendChild(titreFiltres);
    const ligneLegende = document.createElement("div");
    ligneLegende.className = "lcdp-box-legende__ligne";
    for (const [type, libelle] of definitionsAutorisationsPlanifier()) {
      const duoPermanent = type === "duo";
      const item = document.createElement(duoPermanent ? "span" : "label");
      item.className = "lcdp-box-legende__item lcdp-planifier-filtre-categorie";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.className = "lcdp-planifier-filtre-categorie__input";
      input.value = type;
      input.checked = duoPermanent || filtres.has(type);
      input.disabled = duoPermanent;
      input.setAttribute("aria-label", "Afficher " + libelle);
      const carre = document.createElement("span");
      carre.className = "lcdp-box-legende__carre lcdp-box-legende__carre--" + type;
      carre.setAttribute("aria-hidden", "true");
      const coche = document.createElement("span");
      coche.className = "lcdp-planifier-filtre-categorie__coche";
      coche.textContent = "✓";
      if (!duoPermanent) carre.appendChild(coche);
      const texte = document.createElement("span");
      texte.className = "lcdp-box-legende__libelle";
      texte.textContent = libelle;
      const icone = creerPictoAutorisationPlanifier(type);
      input.addEventListener("change", () => {
        if (input.checked) filtres.add(type);
        else filtres.delete(type);
        onChange();
        // Le filtre est exclusivement visuel : aucune écriture ni appel réseau.
      });
      // DUO SEUL : même état visuel sélectionné, pastille sans coche.
      // Le checkbox désactivé conserve :checked pour le CSS existant.
      item.append(icone, texte, input, carre);
      ligneLegende.appendChild(item);
    }
    contenuLegende.appendChild(ligneLegende);

    return {legende, contenuLegende, titreFiltres, ligneLegende};
  }

  function construireLegendePlanning(fragmentLegende, {avecEtatsMembre = true} = {}) {
    const legendePlanning = fragmentLegende?.querySelector("[data-lcdp-box-legende]")?.cloneNode(true)
      || document.createElement("div");
    legendePlanning.className = "lcdp-box-legende lcdp-planifier-legende-planning";
    legendePlanning.setAttribute("role", "group");
    legendePlanning.setAttribute("aria-label", "Légende du planning");
    const contenuPlanning = legendePlanning.querySelector("[data-lcdp-legende-contenu]")
      || document.createElement("div");
    contenuPlanning.className = "lcdp-box-legende__contenu";
    if (!contenuPlanning.parentNode) legendePlanning.appendChild(contenuPlanning);
    contenuPlanning.replaceChildren();
    const lignesPlanning = [0, 1].map(() => {
      const ligne = document.createElement("div");
      ligne.className = "lcdp-box-legende__ligne";
      return ligne;
    });
    let itemAccesClos = null;
    for (const [libelle, etatJour, rang, court] of [
      ["planification en cours", "lcdp-box-legende__carre--planification-en-cours", 0, "Planification"],
      ["abonnement en cours", "lcdp-planifier-jour--abonnement-couvert", 0, "Abonnement"],
      ["accès fermé", "lcdp-box-legende__carre--acces-clos", 0, "Accès fermé"],
      ["accès planifié dans le réseau", "lcdp-box-legende__carre--bleu-fonce", 1, "Accès planifié réseau"],
      ["invitation reçue dans le réseau", "lcdp-box-legende__carre--bleu-clair", 1, "Invitation reçue réseau"]
    ]) {
      if (!avecEtatsMembre && etatJour !== "lcdp-box-legende__carre--acces-clos") continue;
      const item = document.createElement("span");
      item.className = "lcdp-box-legende__item";
      const carre = document.createElement("span");
      carre.className = "lcdp-box-legende__carre " + etatJour;
      carre.setAttribute("aria-hidden", "true");
      const texte = document.createElement("span");
      texte.className = "lcdp-box-legende__libelle";
      texte.textContent = court;
      item.setAttribute("aria-label", libelle);
      item.setAttribute("title", libelle);
      item.append(carre, texte);
      if (etatJour === "lcdp-box-legende__carre--acces-clos") itemAccesClos = item;
      lignesPlanning[rang].appendChild(item);
    }
    contenuPlanning.append(...lignesPlanning.filter(ligne => ligne.childElementCount));

    return {legendePlanning, itemAccesClos};
  }

  function preparerCalendrierMois(calendrier) {
    calendrier.setAttribute("role","region");
    calendrier.removeAttribute("aria-modal");
    calendrier.setAttribute("aria-label","Planning mensuel");
    const titre=calendrier.querySelector("[data-lcdp-calendrier-mois-title]");
    const meta=calendrier.querySelector("[data-lcdp-calendrier-mois-meta]");
    const courant=calendrier.querySelector("[data-lcdp-calendrier-mois-current]");
    const grille=calendrier.querySelector("[data-lcdp-calendrier-mois-grid]");
    const message=calendrier.querySelector("[data-lcdp-calendrier-mois-message]");
    const precedent=calendrier.querySelector("[data-lcdp-calendrier-mois-prev]");
    const suivant=calendrier.querySelector("[data-lcdp-calendrier-mois-next]");
    const fermer=calendrier.querySelector("[data-lcdp-calendrier-mois-close]");
    const carteMois=calendrier.querySelector(".lcdp-box-calendrier-mois__card");
    if (![titre,meta,courant,grille,message,precedent,suivant,fermer,carteMois].every(Boolean)) throw new Error("Structure du planning mensuel incomplète.");
    calendrier.querySelector("[data-lcdp-calendrier-mois-commande]")?.remove();
    const enteteFiltres=document.createElement("div");
    enteteFiltres.className="lcdp-planifier-entete-filtres";
    titre.replaceWith(enteteFiltres);meta.remove();
    return {titre,meta,courant,grille,message,precedent,suivant,fermer,carteMois,enteteFiltres};
  }

  function installerCadreGrilleMois(grille, legendePlanning) {
    grille.parentNode.append(legendePlanning);
    const cadreGrille=document.createElement("div");
    cadreGrille.className="lcdp-planifier-cadre-grille-mois";
    grille.before(cadreGrille);cadreGrille.appendChild(grille);
    return cadreGrille;
  }

  function preparerCalendrierJour(calendrier, {region=true}={}) {
    if (region) {
      calendrier.setAttribute("role","region");calendrier.removeAttribute("aria-modal");
      calendrier.setAttribute("aria-label","Choix des horaires du parc");
    }
    const titre=calendrier.querySelector("[data-lcdp-calendrier-jour-title]");
    const meta=calendrier.querySelector("[data-lcdp-calendrier-jour-meta]");
    const message=calendrier.querySelector("[data-lcdp-calendrier-jour-message]");
    const grille=calendrier.querySelector("[data-lcdp-calendrier-jour-grid]");
    const boutonFermer=calendrier.querySelector("[data-lcdp-calendrier-jour-close]");
    const header=calendrier.querySelector(".lcdp-box-calendrier-jour__header");
    const listeHoraires=grille?.closest("[data-lcdp-box-liste-card]");
    if (![titre,meta,message,grille,boutonFermer,header,listeHoraires].every(Boolean)) throw new Error("Structure calendrier jour incomplète.");
    return {titre,meta,message,grille,boutonFermer,header,listeHoraires};
  }

  function installerNavigationJour(modeleNavigation, meta) {
    if (!modeleNavigation) throw new Error("Navigation calendrier indisponible.");
    const navigation=modeleNavigation.cloneNode(true);
    const precedent=navigation.querySelector("[data-lcdp-calendrier-mois-prev]");
    const suivant=navigation.querySelector("[data-lcdp-calendrier-mois-next]");
    const date=navigation.querySelector("[data-lcdp-calendrier-mois-current]");
    if (![precedent,suivant,date].every(Boolean)) throw new Error("Commandes de navigation indisponibles.");
    precedent.removeAttribute("data-lcdp-calendrier-mois-prev");
    suivant.removeAttribute("data-lcdp-calendrier-mois-next");
    precedent.setAttribute("aria-label","Jour précédent");suivant.setAttribute("aria-label","Jour suivant");
    date.removeAttribute("data-lcdp-calendrier-mois-current");date.setAttribute("data-lcdp-calendrier-jour-current","");
    date.setAttribute("aria-live","polite");meta.hidden=true;meta.after(navigation);
    habillerNavigationPlanning(navigation);
    return {navigation,precedent,suivant,date};
  }

  function creerCardJourVide(templateJour) {
    const card = templateJour.cloneNode(true);
    card.classList.add("lcdp-box-card-jour-in-calendrier-mois--empty");
    card.disabled = true;
    card.setAttribute("aria-hidden", "true");
    return card;
  }

  function remplirPlagesJour(card, planningJour, mode, options) {
    const clesActives = mode === "lecture"
      ? CLES_PLAGES
      : CLES_PLAGES;

    CLES_PLAGES.forEach((nomPlage) => {
      const slot = card.querySelector(
        '[data-lcdp-card-jour-mois-slot="' + nomPlage + '"]'
      );

      if (!slot) return;

      slot.hidden = !clesActives.includes(nomPlage);
      slot.className = "lcdp-box-card-jour-in-calendrier-mois__slot";
      delete slot.dataset.autorisation;
      slot.removeAttribute("style");
      slot.removeAttribute("data-lcdp-tooltip");

      if (slot.hidden) {
        return;
      }

      const donnee = planningJour?.plages?.[nomPlage] || null;
      const plage = options.normaliserPlage ? options.normaliserPlage(donnee) : donnee;

      if (mode === "lecture") {
        if (options.autorisationInconnue?.(plage)) {
          slot.hidden = true;
          return;
        }
        appliquerRenduPlageLecture(slot, nomPlage, plage, options.appliquerVisibiliteCategorie);
        return;
      }

      if (plage?.ouverte === true) {
        const autorisation = determinerAutorisationPlage(plage);
        slot.classList.add("lcdp-planifier-plage--" + autorisation);
        slot.dataset.autorisation = autorisation;
        options.appliquerVisibiliteCategorie?.(slot, autorisation);
      } else {
        slot.classList.add("lcdp-box-card-jour-in-calendrier-mois__slot--gris-clair");
      }
    });
  }

  function creerCardJourCalendrier(templateJour, etatCalendrier, dateIso, numeroJour, planningJour, options) {
    const card = templateJour.cloneNode(true);
    const numero = card.querySelector("[data-lcdp-card-jour-mois-number]");
    const modeLecture = etatCalendrier.modePlanning === "lecture";
    const ouvert = Boolean(planningJour && planningJour.ouvert);
    const estPasse = dateIso < options.aujourdhui;
    const estAujourdhui = dateIso === options.aujourdhui;

    card.dataset.date = dateIso;
    card.dataset.idparc = String(
      etatCalendrier.parc.idparc ||
      etatCalendrier.parc.id ||
      ""
    );
    card.setAttribute(
      "aria-label",
      construireLibelleJour(dateIso, ouvert)
    );

    if (numero) {
      numero.textContent = String(numeroJour);
    }

    if (modeLecture) {
      card.classList.add(
        "lcdp-box-card-jour-in-calendrier-mois--planning-lecture"
      );
    } else {
      card.classList.add(
        "lcdp-box-card-jour-in-calendrier-mois--reservation-trois-plages"
      );
    }

    if (estAujourdhui) {
      card.classList.add("lcdp-box-card-jour-in-calendrier-mois--today");
    }

    // La couverture VISUELLE inclut les abonnements non résiliés, payés ou non.
    // Elle est distincte des droits de réserver, qui exigent toujours « paye ».
    // Un parc fermé et une date passée ne reçoivent jamais le fond vert.
    if (modeLecture && !estPasse && ouvert &&
        options.jourCouvert?.(dateIso)) {
      card.classList.add("lcdp-planifier-jour--abonnement-couvert");
    }

    if (options.dateInterdite?.(dateIso)) {
      card.disabled = true;
      card.classList.add("lcdp-box-card-jour-in-calendrier-mois--hors-abonnement");
    }
    if (estPasse) {
      card.classList.add("lcdp-box-card-jour-in-calendrier-mois--past");
      card.disabled = true;
    }

    if (!ouvert) {
      card.classList.add("lcdp-box-card-jour-in-calendrier-mois--closed");
      // En lecture, une journée future reste consultable même si le parc est fermé.
      // Pendant la préparation d'un abonnement, seules les journées ouvertes
      // permettent de sélectionner un créneau provisoire.
      if (estPasse || options.preparationAbonnement) card.disabled = true;
    }

    if (modeLecture && !card.disabled) {
      card.setAttribute("data-lcdp-tooltip", "Afficher le détail horaire de la journée");
      card.removeAttribute("aria-disabled");
    }

    remplirPlagesJour(
      card,
      planningJour,
      modeLecture ? "lecture" : "reservation", options
    );

    // Aucun slot sur un jour passé ou sur une journée entièrement fermée.
    // L'attribut hidden est également protégé en CSS contre les anciennes règles.
    if (modeLecture && (estPasse || !ouvert)) {
      card.querySelectorAll("[data-lcdp-card-jour-mois-slot]").forEach((slot) => {
        slot.hidden = true;
      });
    }

    if (modeLecture) {
      // D'abord les réservations existantes, puis les accès provisoires ABO-RÉZA.
      // Le rendu des réservations existantes efface les classes de repérage :
      // inverser cet ordre faisait disparaître l'accès pourtant retenu au panier.
      options.ajouterAccesMembre?.(card, dateIso, estPasse);
    }
    return card;
  }

  function remplirGrilleCalendrier(grille, etatCalendrier, planning, templateJour, options) {
    grille.replaceChildren();

    const planningParDate = new Map(
      (Array.isArray(planning) ? planning : []).map((jour) => [String(jour.date || ""), jour])
    );

    const premierJour = new Date(etatCalendrier.annee, etatCalendrier.mois - 1, 1);
    const nombreJours = new Date(etatCalendrier.annee, etatCalendrier.mois, 0).getDate();
    const decalageLundi = (premierJour.getDay() + 6) % 7;

    for (let i = 0; i < decalageLundi; i += 1) {
      grille.appendChild(creerCardJourVide(templateJour));
    }

    for (let jour = 1; jour <= nombreJours; jour += 1) {
      const dateIso = construireDateIso(etatCalendrier.annee, etatCalendrier.mois, jour);
      const card = creerCardJourCalendrier(templateJour, etatCalendrier, dateIso, jour, planningParDate.get(dateIso), options);
      options.onCard?.(card, dateIso);
      grille.appendChild(card);
    }
  }

  function creerCardHeure(templateHeure, contexte, heure, plage, reservationPlage, options = {}) {
    const card = templateHeure.cloneNode(true);
    const label = card.querySelector("[data-lcdp-card-heure-jour-label]");
    const heurePassee = options.heurePassee === true;
    const autorisation = plage.autorisation;
    const idparc = String(contexte.parc.idparc || contexte.parc.id || "");
    card.classList.add("lcdp-planifier-choix-plage");
    card.removeAttribute("data-action");
    card.dataset.idparc = idparc;
    card.dataset.date = contexte.dateIso;
    card.dataset.heure = heure;
    card.dataset.plagebookd = plage.nom;
    if (autorisation) card.dataset.lcdpPlanifierAutorisationJour = autorisation;
    const periode = formaterHeureAffichee(heure) + " – " + formaterHeureAffichee(plage.fin);
    if (label) label.textContent = periode;

    // Identité visuelle du mois : couleurs des autorisations et liseré neutre.
    if (!plage.ouverte) {
      card.classList.add("lcdp-planifier-heure--fermee");
      card.dataset.indisponible = "fermee";
    } else if (autorisation) {
      card.classList.add("lcdp-planifier-heure--" + autorisation);
    }
    const accesProvisoire = options.accesProvisoire === true;
    if (accesProvisoire) {
      card.dataset.indisponible = "deja-reserve";
      card.classList.add("lcdp-planifier-heure--reservation");
    } else if (reservationPlage && reservationPlage.statut !== "cancd") {
      const estInvitation = reservationPlage.invitation === true;
      card.dataset.indisponible = estInvitation ? "invitation" : "deja-reserve";
      card.classList.add(estInvitation ? "lcdp-planifier-heure--invitation" : "lcdp-planifier-heure--reservation");
    } else if (heurePassee) {
      card.dataset.indisponible = "passee";
    } else if (plage.ouverte) {
      const largeurJauge = normaliserLargeurJauge(plage.data?.jauge);
      if (largeurJauge > 0) card.classList.add("lcdp-planifier-jauge--" + largeurJauge);
      // Une plage complète reste distincte d'une plage fermée.
      if (largeurJauge === 100) card.dataset.indisponible = "complete";
    }
    // Libellé secondaire de chaque créneau, distinct de l'horaire principal.
    const sousLibellesAutorisation = {
      duo: "DUO SEUL",
      famille: "DUO + FAMILLE",
      coach: "DUO + COACH",
      "famille-coach": "TOUS"
    };
    const sousLibelle = card.dataset.indisponible === "deja-reserve"
      ? "Accès déjà planifié dans un parc"
      : card.dataset.indisponible === "invitation"
        ? "Invitation déjà planifiée dans un parc"
        : card.dataset.indisponible === "complete"
          ? "Plage complète"
          : card.dataset.indisponible === "fermee" || card.dataset.indisponible === "passee"
            ? "Accès clos"
            : sousLibellesAutorisation[autorisation] || "DUO SEUL";
    const detail = document.createElement("span");
    detail.className = "lcdp-planifier-choix-plage__detail";
    detail.textContent = card.dataset.indisponible ? sousLibelle : "Autorisé";
    if (!card.dataset.indisponible) {
      ajouterPictosAutorisationsPlanifier(detail, autorisation);
    }
    card.appendChild(detail);
    card.setAttribute("aria-label", "Plage " + periode + " : " + sousLibelle);
    if (!autorisation && plage.ouverte) {
      detail.textContent = "Autorisations non renseignées";
      card.setAttribute("aria-label", "Plage " + periode + " : Autorisations non renseignées");
    }
    if (options.lectureSeule) {
      // Même carte et mêmes classes, sans interaction de réservation ni atténuation :disabled.
      const lecture = document.createElement("div");
      for (const {name,value} of Array.from(card.attributes)) {
        if (name !== "type" && name !== "disabled") lecture.setAttribute(name,value);
      }
      lecture.setAttribute("aria-disabled","true");
      lecture.append(...card.childNodes);
      return lecture;
    }
    return card;
  }

  window.LCDP_PlanningPresentation = Object.freeze({actualiserTitreFiltresPlanifier, synchroniserLabelFiltresPlanifier, relierLabelFiltresPlanifier, associerMentionAbonnementDate, construireDateIso, construireLibelleJour, formaterMoisAnnee, formaterHeureAffichee, construireFiltresInvites, construireLegendePlanning, preparerCalendrierMois, installerCadreGrilleMois, preparerCalendrierJour, installerNavigationJour, creerCardJourVide, remplirPlagesJour, creerCardJourCalendrier, remplirGrilleCalendrier, creerCardHeure, composerEntetePhotoPlanning, habillerNavigationPlanning, definitionsAutorisationsPlanifier, creerPictoAutorisationPlanifier, ajouterPictosAutorisationsPlanifier, determinerAutorisationPlage, appliquerRenduPlageLecture, normaliserLargeurJauge, construireTitrePlagePlanning, construireUrlImageParc, nomParcAvecDepartementPlanifier, nomParcAfficheMembre, normaliserNomParcPourChemin, nettoyerDepartement});
})();

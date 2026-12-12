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

  window.LCDP_PlanningPresentation = Object.freeze({composerEntetePhotoPlanning, habillerNavigationPlanning, definitionsAutorisationsPlanifier, creerPictoAutorisationPlanifier, ajouterPictosAutorisationsPlanifier, determinerAutorisationPlage, appliquerRenduPlageLecture, normaliserLargeurJauge, construireTitrePlagePlanning, construireUrlImageParc, nomParcAvecDepartementPlanifier, nomParcAfficheMembre, normaliserNomParcPourChemin, nettoyerDepartement});
})();

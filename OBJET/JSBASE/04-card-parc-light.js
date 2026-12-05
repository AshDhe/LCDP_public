(() => {
  "use strict";

  // Photos déjà présentes dans le dépôt, sans duplication des ressources.
  // card2.webp reste le chemin de référence pour une nouvelle photo de verso.
  const photosExistantes = {
    "41/AMOY_TREGY": [
      "41/AMOY TREGY/F9CBDB79-E125-4010-9F6F-637B25E4699F-1024x683.jpg",
      "41/AMOY TREGY/images (1).jpg",
      "41/AMOY TREGY/images (2).jpg",
      "41/AMOY TREGY/images.jpg"
    ],
    "41/AVARAY": [
      "41/AVARAY/117701097.OVYarztd.jpg",
      "41/AVARAY/4ae9b522.avif",
      "41/AVARAY/b74ae51a.webp",
      "41/AVARAY/images (3).jpg",
      "41/AVARAY/images.jpg"
    ],
    "41/BASSES_FONTAINES": [
      "41/BASSES FONTAINES/images (1).jpg",
      "41/BASSES FONTAINES/images (2).jpg",
      "41/BASSES FONTAINES/images (3).jpg",
      "41/BASSES FONTAINES/images.jpg"
    ],
    "41/BEAUMONT": [
      "41/BEAUMONT/images (1).jpg",
      "41/BEAUMONT/images (2).jpg",
      "41/BEAUMONT/images (3).jpg",
      "41/BEAUMONT/images (4).jpg",
      "41/BEAUMONT/images.jpg"
    ],
    "41/BEAUREGARD": [
      "41/BEAUREGARD/images (1).jpg",
      "41/BEAUREGARD/images (2).jpg",
      "41/BEAUREGARD/images.jpg"
    ],
    "41/CERCAY": [
      "41/CERCAY/19374.jpg",
      "41/CERCAY/chateau-de-cercay-41_b.jpg",
      "41/CERCAY/images (1).jpg",
      "41/CERCAY/images (5).jpg",
      "41/CERCAY/images.jpg"
    ],
    "41/CHALAY": [
      "41/CHALAY/19516.jpg",
      "41/CHALAY/chateau-chalay.jpg",
      "41/CHALAY/chateau-de-chalay-41-montoire_b.jpg"
    ],
    "41/CHANTECAILLE": [
      "41/CHANTECAILLE/images (1).jpg",
      "41/CHANTECAILLE/images (2).jpg",
      "41/CHANTECAILLE/images (3).jpg",
      "41/CHANTECAILLE/images.jpg"
    ],
    "41/CHENAYS": [
      "41/CHENAYS/chateau-du-chesnay-41-vouzon_b.jpg",
      "41/CHENAYS/images (1).jpg",
      "41/CHENAYS/images (4).jpg",
      "41/CHENAYS/images.jpg"
    ],
    "41/CHITENAY": [
      "41/CHITENAY/$_57.jpg",
      "41/CHITENAY/chateau-de-chitenay-41_b.jpg",
      "41/CHITENAY/images (1).jpg",
      "41/CHITENAY/images (2).jpg",
      "41/CHITENAY/images.jpg"
    ],
    "41/COUR_SUR_LOIRE": [
      "41/COUR SUR LOIRE/chateau-de-cour-sur-loire-loir-et-cher_cd.jpg",
      "41/COUR SUR LOIRE/images.jpg",
      "41/COUR SUR LOIRE/Le-Château-672x460.png",
      "41/COUR SUR LOIRE/pa00098425-cour-sur-loire-chateau.jpg"
    ],
    "41/COURBOUZON": [
      "41/COURBOUZON/311123339.jpg",
      "41/COURBOUZON/images (1).jpg"
    ],
    "41/DIZIERS": [
      "41/DIZIERS/chateau-de-diziers-41_a.jpg",
      "41/DIZIERS/images (1).jpg",
      "41/DIZIERS/images (2).jpg",
      "41/DIZIERS/images.jpg"
    ],
    "41/DU_MOULIN": [
      "41/DU_MOULIN/images (1).jpg",
      "41/DU_MOULIN/images (2).jpg",
      "41/DU_MOULIN/images (3).jpg",
      "41/DU_MOULIN/images.jpg"
    ],
    "41/LA_NOUE": [
      "41/LA_NOUE/image.webp",
      "41/LA_NOUE/images (1).jpg",
      "41/LA_NOUE/images (2).jpg",
      "41/LA_NOUE/images (3).jpg",
      "41/LA_NOUE/images.jpg"
    ],
    "41/MENARS": [
      "41/MENARS/27088908.jpg",
      "41/MENARS/images (1).jpg",
      "41/MENARS/images (2).jpg",
      "41/MENARS/images (3).jpg",
      "41/MENARS/images (4).jpg",
      "41/MENARS/images (r1).jpg",
      "41/MENARS/images.jpg"
    ],
    "41/MESLAY": [
      "41/MESLAY/images (1).jpg",
      "41/MESLAY/images (3).jpg",
      "41/MESLAY/images.jpg"
    ],
    "41/ROCHAMBEAU": [
      "41/ROCHAMBEAU/images (1).jpg",
      "41/ROCHAMBEAU/images (2).jpg",
      "41/ROCHAMBEAU/images.jpg"
    ],
    "41/SAINT_DENIS": [
      "41/SAINT_DENIS/images (1).jpg",
      "41/SAINT_DENIS/images (3).jpg",
      "41/SAINT_DENIS/images.jpg"
    ],
    "41/VILLESAVIN": [
      "41/VILLESAVIN/images (1).jpg",
      "41/VILLESAVIN/images (2).jpg",
      "41/VILLESAVIN/images.jpg"
    ],
    "49/LAUNAY": [
      "49/LAUNAY/images (4).jpg"
    ]
  };

  function sourcesVerso(photoRecto) {
    const recto = new URL(photoRecto, document.baseURI);
    const racine = recto.pathname.lastIndexOf("/IMAG/PARC/");
    const defaut = racine >= 0
      ? new URL(recto.pathname.slice(0, racine) + "/IMAG/PARC/galeriedefaut.jpg", recto).href
      : new URL("galeriedefaut.jpg", recto).href;
    const candidates = [];
    if (recto.pathname.endsWith("/card1.webp")) {
      const cle = recto.pathname.split("/").slice(-3,-1).map(decodeURIComponent).join("/");
      const existantes = (photosExistantes[cle] || []).map(chemin =>
        new URL("../../" + chemin.split("/").map(encodeURIComponent).join("/"), recto).href);
      candidates.push(new URL("card2.webp", recto).href, ...existantes);
    }
    // Même image de secours que la galerie de la fiche parc.
    return [...new Set([...candidates, defaut])].filter(url => url !== recto.href);
  }

  function chargerImage(image, url) {
    return new Promise(resolve => {
      const terminer = ok => {
        image.removeEventListener("load", chargee);
        image.removeEventListener("error", erreur);
        resolve(ok);
      };
      const chargee = () => terminer(image.naturalWidth > 0);
      const erreur = () => terminer(false);
      image.addEventListener("load", chargee);
      image.addEventListener("error", erreur);
      image.src = url;
      if (image.complete) terminer(image.naturalWidth > 0);
    });
  }

  let compteurInfobulle = 0;
  function installerInfobulles(pied, planning, info, disponible) {
    pied.classList.add("lcdp-tooltip");
    const infobulles = new Map();
    const afficher = actif => {
      for (const [bouton, bulle] of infobulles) bulle.hidden = bouton !== actif;
    };
    pied.addEventListener("pointerleave", () => afficher(null));
    for (const [bouton, texte] of [[planning, disponible ? "Planning" : "Ouverture de ce parc prochainement."], [info, "Informations"]]) {
      bouton.removeAttribute("title");
      const bulle = document.createElement("span");
      bulle.className = "lcdp-tooltip__bubble";
      do { bulle.id = "lcdp-tooltip-card-parc-light-" + (++compteurInfobulle); }
      while (document.getElementById(bulle.id));
      bulle.setAttribute("role", "tooltip");
      bulle.hidden = true;
      if (bouton === planning && !disponible) {
        bulle.append("Ouverture de ce parc", document.createElement("br"), "prochainement.");
      } else {
        bulle.textContent = texte;
      }
      bouton.setAttribute("aria-describedby", bulle.id);
      infobulles.set(bouton, bulle);
      bouton.addEventListener("pointerenter", event => {
        if (event.pointerType !== "touch") afficher(bouton);
      });
      bouton.addEventListener("focus", () => {
        if (bouton.matches(":focus-visible")) afficher(bouton);
      });
      bouton.addEventListener("blur", () => afficher(null));
      // Une activation ouvre la fonctionnalité, jamais une infobulle persistante.
      bouton.addEventListener("pointerdown", () => afficher(null));
      bouton.addEventListener("click", () => afficher(null));
      bouton.addEventListener("keydown", event => {
        if (["Escape", "Enter", " "].includes(event.key)) afficher(null);
      });
      pied.appendChild(bulle);
    }
  }

  function creerCardParcLight(modele, options) {
    const card = modele.cloneNode(true);
    const boutonPhoto = card.querySelector("[data-lcdp-card-parc-light-photo]");
    const recto = card.querySelector("[data-lcdp-card-parc-light-recto]");
    const verso = card.querySelector("[data-lcdp-card-parc-light-verso]");
    const titre = card.querySelector("[data-lcdp-card-parc-nom-image]");
    const planning = card.querySelector('[data-action="voir-planning-parc"]');
    const info = card.querySelector('[data-action="ouvrir-fiche-parc"]');
    const picto = card.querySelector("[data-lcdp-card-parc-light-planning]");
    const pied = card.querySelector(".lcdp-card-parc-light__pied");
    if (![boutonPhoto, recto, verso, titre, planning, info, picto, pied].every(Boolean)) throw Error("Objet Card Parc Light incomplet.");
    const nom = options.nom || "Parc";
    card.dataset.idparc = String(options.idparc || "");
    titre.textContent = options.titre || nom;
    recto.alt = "Photo du parc " + nom;
    verso.alt = "Deuxième photo du parc " + nom;
    recto.addEventListener("error", () => { if (options.photoDefaut) recto.src = options.photoDefaut; }, {once:true});
    recto.src = options.photoRecto;
    picto.src = options.pictoPlanning;
    for (const action of [planning,info]) action.dataset.idparc = card.dataset.idparc;
    planning.setAttribute("aria-label", "Choisir une date du parc " + nom);
    info.setAttribute("aria-label", "Informations du parc " + nom);
    if (!options.planningDisponible) {
      planning.setAttribute("aria-disabled", "true");
    }
    installerInfobulles(pied, planning, info, options.planningDisponible);
    const candidats = sourcesVerso(options.photoRecto);
    let versoPret = false, chargement = false;
    function afficherFace(retournee) {
      boutonPhoto.setAttribute("aria-pressed", String(retournee));
      boutonPhoto.setAttribute("aria-label", retournee ? "Revenir à la première photo" : "Voir la deuxième photo");
      recto.setAttribute("aria-hidden", String(retournee));
      verso.setAttribute("aria-hidden", String(!retournee));
    }
    boutonPhoto.addEventListener("click", async () => {
      if (chargement) return;
      if (versoPret) {
        afficherFace(boutonPhoto.getAttribute("aria-pressed") !== "true");
        return;
      }
      chargement = true;
      boutonPhoto.setAttribute("aria-busy", "true");
      try {
        for (const url of candidats) {
          if (await chargerImage(verso, url)) {
            verso.alt = new URL(url).pathname.endsWith("/galeriedefaut.jpg")
              ? "Image d’illustration par défaut"
              : "Deuxième photo du parc " + nom;
            versoPret = true;
            afficherFace(true);
            return;
          }
        }
        verso.removeAttribute("src");
        // Un échec réseau ne désactive pas définitivement le retournement.
        boutonPhoto.setAttribute("aria-label", "Réessayer d’afficher la deuxième photo");
      } finally {
        chargement = false;
        boutonPhoto.removeAttribute("aria-busy");
      }
    });
    return card;
  }
  window.LCDP_creerCardParcLight = creerCardParcLight;
})();

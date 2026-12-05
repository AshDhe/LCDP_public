/* Chargement CSS canonique : ignore les versions d'URL et respecte les imports du central. */
(function () {
  "use strict";
  if (window.LCDP_CSS_PROPRIETAIRES) return;
  const inclusDansCentral = new Set([
    "cssbase.css",
    "lcdp-bandeau-nav.css",
    "lcdp-menu-burger.css",
    "lcdp-footer.css",
    "lcdp-accueil.css",
    "lcdp-planifier-page.css",
    "lcdp-admin-layout.css",
    "lcdp-ecrans-systeme.css",
    "lcdp-wrapper.css",
    "lcdp-tooltip.css",
    "lcdp-bouton-lien-picto.css",
    "lcdp-boite-dialogue.css",
    "lcdp-formulaire.css",
    "lcdp-invitation-abonnement.css",
    "lcdp-liste-commandes.css",
    "lcdp-central-module-13-editorial-email.css",
    "lcdp-box-texte.css",
    "parc.css",
    "lcdp-liste-card.css",
    "lcdp-card-parc.css",
    "lcdp-card-jour.css",
    "lcdp-objets-specifiques.css",
    "lcdp-image.css",
    "lcdp-attente.css",
    "lcdp-commande.css",
    "lcdp-calendrier-annuel.css",
    "lcdp-card-heure.css",
    "lcdp-planning.css",
    "lcdp-filtre.css",
    "lcdp-ma-cle.css",
    "lcdp-paiement.css",
    "lcdp-attestation-dfa.css"
  ]);
  const enCours = new Map();
  function chargerCssProprietaireUneFois(href) {
    const cible = new URL(href, document.baseURI);
    const cle = cible.origin + cible.pathname;
    if (enCours.has(cle)) return enCours.get(cle);
    const nom = cible.pathname.split("/").pop();
    const deja = [...document.querySelectorAll('link[rel="stylesheet"][href]')].some(lien => {
      const actuel = new URL(lien.href, document.baseURI);
      return actuel.origin === cible.origin && (actuel.pathname === cible.pathname ||
        (inclusDansCentral.has(nom) && actuel.pathname === cible.pathname.replace(/[^/]+$/, "lcdp-central-mobile-first.css")));
    });
    if (deja) return Promise.resolve();
    const promesse = new Promise((resolve, reject) => {
      const lien = document.createElement("link");
      lien.rel = "stylesheet";
      lien.href = cible.href;
      lien.onload = resolve;
      lien.onerror = () => { lien.remove(); reject(new Error("CSS indisponible : " + nom)); };
      document.head.appendChild(lien);
    }).catch(erreur => { enCours.delete(cle); throw erreur; });
    enCours.set(cle, promesse);
    return promesse;
  }
  async function chargerCssDialogueUneFois(href) {
    const dialogue = new URL(href, document.baseURI);
    const bouton = new URL(dialogue.href);
    bouton.pathname = bouton.pathname.replace(/[^/]+$/, "lcdp-bouton-lien-picto.css");
    await chargerCssProprietaireUneFois(bouton.href);
    await chargerCssProprietaireUneFois(dialogue.href);
  }
  window.LCDP_CSS_PROPRIETAIRES = Object.freeze({ chargerCssProprietaireUneFois, chargerCssDialogueUneFois });
  window.LCDP_chargerCssProprietaireUneFois = chargerCssProprietaireUneFois;
  window.LCDP_chargerCssDialogueUneFois = chargerCssDialogueUneFois;
})();

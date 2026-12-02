(() => {
  "use strict";
  const roles = new Map([["membre", "Membre"], ["coach", "Coach"], ["parc", "Parc"]]);
  const base = document.currentScript.src;
  const urlObjet = chemin => new URL("../" + chemin, base).href;
  let modelePromesse;

  async function chargerModele() {
    const reponse = await fetch(urlObjet("HTMLBASE/01-box-citation.html?v=20261202-citation-v1"), { cache: "no-cache" });
    if (!reponse.ok) throw new Error("Fragment citation indisponible.");
    const template = document.createElement("template");
    template.innerHTML = (await reponse.text()).trim();
    const carte = template.content.querySelector("[data-lcdp-box-citation]");
    if (!carte || !carte.querySelector("[data-lcdp-citation-texte]") ||
        !carte.querySelector("[data-lcdp-citation-signature]")) {
      throw new Error("Fragment citation incomplet.");
    }
    return carte;
  }

  // Le moteur ne connaît ni l'API métier ni les pages qui fournissent les citations.
  window.LCDP_monterCitations = async function (liste, citations) {
    if (!liste || !Array.isArray(citations)) throw new TypeError("Liste de citations invalide.");
    const valides = citations.filter(item => item && roles.has(item.auteur) &&
      typeof item.texte === "string" && item.texte.trim());
    const fragment = document.createDocumentFragment();
    if (valides.length) {
      if (!modelePromesse) {
        modelePromesse = chargerModele().catch(erreur => { modelePromesse = null; throw erreur; });
      }
      const modele = await modelePromesse;
      for (const item of valides) {
        const carte = modele.cloneNode(true);
        carte.classList.add("lcdp-cartouche-citation--" + item.auteur);
        carte.querySelector("[data-lcdp-citation-texte]").textContent = "« " + item.texte + " »";
        carte.querySelector("[data-lcdp-citation-signature]").textContent = "— " + roles.get(item.auteur);
        fragment.append(carte);
      }
    }
    const nombre = fragment.childElementCount;
    liste.replaceChildren(fragment);
    return nombre;
  };

  async function initialiserCitationsEditoriales() {
    const listes = document.querySelectorAll("[data-lcdp-citations-editoriales]");
    if (!listes.length) return;
    try {
      const reponse = await fetch(urlObjet("DATA/01-citations-editoriales.json?v=20261202-citation-v1"), { cache: "no-cache" });
      if (!reponse.ok) throw new Error("Citations éditoriales indisponibles.");
      const data = await reponse.json();
      if (data.schema !== 1 || !Array.isArray(data.citations)) throw new Error("Données de citations invalides.");
      await Promise.all(Array.from(listes, liste => window.LCDP_monterCitations(liste, data.citations)));
    } catch (erreur) {
      console.error("Citations éditoriales :", erreur);
      for (const liste of listes) {
        const etat = document.createElement("p");
        etat.setAttribute("role", "status");
        etat.textContent = "Les citations sont momentanément indisponibles.";
        liste.replaceChildren(etat);
      }
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialiserCitationsEditoriales, { once: true });
  } else {
    initialiserCitationsEditoriales();
  }
})();

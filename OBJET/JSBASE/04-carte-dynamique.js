(() => {
  "use strict";
  // Paramétrage d'un objet carte existant, sans styles ni dépendance à une page.
  function configurerStatuts(carte, options = {}) {
    const champ = carte.querySelector("[data-lcdp-carte-etat]");
    const filtres = carte.querySelector("[data-lcdp-carte-filters]");
    const legende = options.legende;
    const contenu = legende?.querySelector("[data-lcdp-legende-contenu]");
    if (!champ || !filtres || !contenu) throw Error("Objets carte et légende incomplets.");
    const statuts = [...options.statuts];
    carte.dataset.lcdpCartePalette = options.palette;
    const select = champ.tagName === "SELECT" ? champ : document.createElement("select");
    if (select !== champ) {
      select.className = champ.className;
      select.setAttribute("data-lcdp-carte-etat", "");
      champ.replaceWith(select);
    }
    select.setAttribute("aria-label", options.libelleFiltre);
    select.replaceChildren(new Option(options.libelleTous, ""), ...statuts.map(s => new Option(s, s)));
    select.value = options.valeurInitiale;
    legende.setAttribute("aria-label", options.libelleLegende);
    const ligne = document.createElement("div");
    ligne.className = "lcdp-box-legende__ligne";
    const titre = document.createElement("strong");
    titre.textContent = options.titreLegende;
    ligne.append(titre);
    for (const statut of statuts) {
      const item = document.createElement("span");
      item.className = "lcdp-box-legende__item";
      const symbole = document.createElement("span");
      symbole.className = "lcdp-box-legende__carre lcdp-box-legende__carre--rond";
      symbole.dataset.statut = statut;
      symbole.setAttribute("aria-hidden", "true");
      const libelle = document.createElement("span");
      libelle.className = "lcdp-box-legende__libelle";
      libelle.textContent = statut;
      item.append(symbole, libelle);
      ligne.append(item);
    }
    const note = document.createElement("span");
    note.className = "lcdp-text-muted";
    note.textContent = options.noteLegende;
    contenu.replaceChildren(ligne, note);
    filtres.after(legende);
    return select;
  }
  window.LCDP_CARTE_DYNAMIQUE = Object.freeze({ configurerStatuts });
})();

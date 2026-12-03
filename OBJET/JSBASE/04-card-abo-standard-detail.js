(() => {
  "use strict";
  let modeleEnCours;
  async function chargerModele() {
    if (!modeleEnCours) {
      modeleEnCours = (async () => {
        const url = window.SITE_CONFIG.objetUrl("/HTMLBASE/04-card-abo-standard-detail.html?v=20261203-card-abo-v3");
        const r = await fetch(url, {cache:"no-cache",credentials:"omit",signal:AbortSignal.timeout(15000)});
        if (!r.ok) throw Error("Carte abonnement standard détail indisponible.");
        const doc = new DOMParser().parseFromString(await r.text(),"text/html");
        const modele = doc.querySelector("[data-lcdp-box-card-abo-standard-detail]");
        if (!modele) throw Error("Gabarit de carte abonnement standard détail invalide.");
        return modele;
      })().catch(e=>{modeleEnCours=null;throw e;});
    }
    return modeleEnCours;
  }
  function calculerUaMax(offre) {
    const base=2+offre.famille;
    if(offre.groupeabo==="1J") return {valeur:5*base,unite:"jour"};
    return {valeur:offre.duoplus==null||offre.freqduoplus==null?null:60*base+offre.duoplus*offre.freqduoplus,unite:"mois"};
  }
  // Carte unique : TABLO ABO en liste, Détail en consultation individuelle.
  window.LCDP_creerCardAboStandardDetail = async function(o,{code=o.groupeabo,duree,debut,detail,avecSouscription=false}={}) {
    const modele=await chargerModele();
        const creer = (tag, classe, valeur, role) => {
          const el = document.createElement(tag);
          if (classe) el.className = "lcdp-offre-abonnement__" + classe;
          if (valeur != null) el.textContent = String(valeur);
          if (role) el.setAttribute("role", role);
          return el;
        };
        const ligne = modele.cloneNode(true);
        const abo = ligne.querySelector(".lcdp-offre-abonnement__abonnement");
        const identite = ligne.querySelector(".lcdp-offre-abonnement__identite");
        identite.append(creer("span","nom",o.nomabo.toLocaleUpperCase("fr-FR")),creer("span","code","("+code+")"));
        const pastilleDuree = creer("span",null,duree);
        pastilleDuree.className = "lcdp-ui-badge lcdp-ui-badge--green lcdp-ui-badge--compact";
        identite.append(pastilleDuree);
        if (avecSouscription) {
        const souscrire = creer("button",null,"Souscrire");
        souscrire.type = "button";
        souscrire.className = "lcdp-ui-badge--action lcdp-ui-badge--amber lcdp-ui-badge--compact";
        souscrire.setAttribute("data-lcdp-tabloabo-souscrire",code);
        souscrire.setAttribute("aria-label","Souscrire un abonnement — "+o.nomabo);
        abo.append(souscrire);
        }
        const ua = calculerUaMax(o);
        const meta = ligne.querySelector(".lcdp-offre-abonnement__meta");
        const pastilleUa = creer("span",null,(ua.valeur == null ? "–" : ua.valeur)+" UA max / "+ua.unite);
        pastilleUa.className = "lcdp-ui-badge lcdp-ui-badge--blue lcdp-ui-badge--compact";
        meta.append(pastilleUa,creer("span","detail",detail));
        const debutCell = ligne.querySelector(".lcdp-offre-abonnement__demarrage");
        debutCell.append(creer("span","debut",debut));
        const privileges = ligne.querySelector(".lcdp-offre-abonnement__privileges");
        const quotas = creer("table",null);
        quotas.className = "lcdp-tabloabo__grille";
        quotas.setAttribute("aria-label","Extension possible des privilèges d’invitation");
        const labels = ["DUO","DUO+","FAMILLE","Max Duo"];
        const colgroup = creer("colgroup",null);
        for (let i=0;i<5;i++) colgroup.append(creer("col",null));
        const thead = creer("thead",null), tbody = creer("tbody",null);
        const entete = creer("tr",null);
        const th = (libelle,classe,scope) => {
          const cellule = creer("th",classe,libelle);
          cellule.setAttribute("scope",scope);
          return cellule;
        };
        entete.append(th("Invité","libelle","col"));
        labels.forEach(label=>entete.append(th(label,"label-mobile","col")));
        thead.append(entete);
        function ajouterLigneQuotas(libelle, valeurs, unite) {
          const rang = creer("tr",null);
          rang.append(th(libelle,"libelle","row"));
          valeurs.forEach((valeur,i)=>{
            const cellule = creer("td",null);
            const description = i === 1 && libelle === "par accès" && valeur !== null
              ? (o.duoplus ?? "non renseigné") + " invité(s) supplémentaires / " + (o.freqduoplus ?? "non renseigné") + " fois par mois"
              : valeur === null ? "non applicable ou non renseigné" : valeur+" "+unite;
            cellule.setAttribute("aria-label",labels[i]+" : "+description);
            if (valeur !== null) {
              const pastille = creer("span",null,valeur);
              pastille.className = "lcdp-pastille-compteur lcdp-pastille-compteur--compacte";
              cellule.append(pastille);
            } else {
              const tiret = creer("span",null,"–");
              tiret.className = "lcdp-text-muted";
              cellule.append(tiret);
            }
            rang.append(cellule);
          });
          tbody.append(rang);
        }
        const duoPlus = o.duoplus === 0 || o.freqduoplus === 0 || (o.duoplus == null && o.freqduoplus == null)
          ? null : `${o.duoplus ?? "–"}/${o.freqduoplus ?? "–"}`;
        ajouterLigneQuotas("par accès",[1,duoPlus,o.famille,null],"invité(s) par accès");
        ajouterLigneQuotas("par abonnement",[null,null,null,o.maxduo],"invités DUO différents par abonnement");
        const extension = creer("tr",null);
        const libelleExtension = th("Extension","libelle","row");
        libelleExtension.classList.add("lcdp-offre-abonnement__extension");
        extension.append(libelleExtension);
        labels.forEach(label=>{
          const cellule = creer("td","extension","Oui");
          if (!avecSouscription) cellule.append("*");
          cellule.setAttribute("aria-label","Extension "+label+(avecSouscription?" : oui, selon les offres disponibles":" : oui, commandée séparément si besoin"));
          extension.append(cellule);
        });
        tbody.append(extension);
        const autres = code === "1A"
          ? "Recherche paramétrée, recherche IA, IG COACH"
          : ["3M","5M"].includes(code) ? "Recherche paramétrée" : "";
        const autre = creer("tr","autre");
        const libelleAutre = th("Autre :","libelle","row");
        libelleAutre.classList.add("lcdp-offre-abonnement__extension");
        autre.append(libelleAutre);
        const contenuAutre = creer("td","extension",autres || "–");
        contenuAutre.setAttribute("colspan","4");
        if (!autres) {
          contenuAutre.classList.add("lcdp-offre-abonnement__autre--vide");
          contenuAutre.setAttribute("aria-label","Aucun autre privilège");
        }
        autre.append(contenuAutre);
        tbody.append(autre);
        quotas.append(colgroup,thead,tbody);
        privileges.append(quotas);
        return ligne;
  };
})();

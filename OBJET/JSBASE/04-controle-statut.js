/* Contrôle transversal des commandes. Source : index membre, sans écriture métier.
 * Les dialogues restent les objets INFORMATION propriétaires déjà en service. */
(() => {
  "use strict";
  function situation(etat) {
    if (!(etat?.sessionConfirmee === true || (etat?.connected === true && etat?.success === true))) return "inconnu";
    const causes = etat.causesSuspension;
    const paiement = etat.paiementSuspension || etat.paiementRegularisation;
    const vrai = v => v === true || String(v).trim().toLowerCase() === "true" || v === 1;
    const echeances = (Array.isArray(paiement?.echeances) && paiement.echeances.some(e => Number(e?.numero || e?.echeance) >= 1)) || Boolean(paiement?.echeance);
    if ((Array.isArray(causes) && causes.includes("impaye")) || vrai(etat.abonnementSuspendu) || vrai(etat.suspendu) || echeances) return "impaye";
    if (Array.isArray(causes) && causes.includes("fermeture_volontaire")) return "compte-ferme";
    if (etat.compteSuspendu === true || etat.statutCompte === "suspendu" || (Array.isArray(causes) && causes.length)) return "compte-suspendu";
    if (etat.statutCompte !== "actif" || etat.ecritureAutorisee !== true || !Array.isArray(causes)) return "inconnu";
    return "actif";
  }
  async function lireIndex() {
    const cfg = window.SITE_CONFIG || {};
    const base = cfg.workerIndexMembreUrl || cfg.WORKER_INDEX_MEMBRE_URL || cfg.W_INDEX_MEMBRE_URL ||
      (typeof cfg.apiUrl === "function" ? cfg.apiUrl("index-membre-api") : "");
    if (!base) return null;
    try {
      const r = await fetch(String(base).replace(/\/+$/, "") + "/index", {
        credentials:"include",cache:"no-store",signal:AbortSignal.timeout(12000),headers:{Accept:"application/json"}
      });
      return r.ok ? await r.json() : null;
    } catch (e) { console.warn("État du compte indisponible :", e); return null; }
  }
  function presentation(type) {
    if (type === "impaye") return {profil:"abonnement-impaye",titre:"Abonnement impayé",message:null,libelleAction:"Payer",valeurAction:"payer"};
    if (type === "compte-ferme") return {profil:"compte-ferme",titre:"Compte en cours de fermeture",message:null,libelleAction:"Réouvrir",valeurAction:"rouvrir"};
    return {profil:"information",titre:type === "compte-suspendu" ? "Compte suspendu" : "Information",
      message:type === "compte-suspendu" ? "Votre compte est actuellement suspendu. Cette fonctionnalité n’est pas disponible." : "Impossible de vérifier que votre compte permet d’accéder à cette fonctionnalité.",
      libelleAction:"Fermer",valeurAction:"fermer"};
  }
  // Adaptateur des pages de commande ne disposant pas du moteur de dialogue PLANIFIER.
  // Aucun nouveau gabarit ni CSS : les textes canoniques des profils sont conservés.
  async function afficherInformation(type, onAffiche) {
    const p = presentation(type);
    const slot = document.getElementById("lcdp-lightbox-slot");
    if (!slot || slot.childElementCount) throw Error("Dialogue de commande indisponible.");
    const cfg = window.SITE_CONFIG || {};
    const chemin = "/HTMLBASE/02-dialogue-reference-" + p.profil + ".html";
    const url = typeof window.LCDP_urlObjet === "function" ? window.LCDP_urlObjet(chemin) : cfg.objetUrl(chemin);
    const r = await fetch(url,{cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(12000)});
    if (!r.ok) throw Error("Dialogue de commande indisponible.");
    const template = document.createElement("template");
    template.innerHTML = (await r.text()).trim();
    const boite = template.content.querySelector('[data-lcdp-dialogue-reference="' + p.profil + '"]');
    const titre = boite?.querySelector("[data-lcdp-dialogue-titre]");
    const message = boite?.querySelector("[data-lcdp-dialogue-message]");
    const bouton = boite?.querySelector('[data-lcdp-dialogue-action="compris"]');
    if (!boite || !titre || !message || !bouton || slot.childElementCount) throw Error("Structure INFORMATION indisponible.");
    const avant = document.activeElement;
    const etats = [...(slot.closest(".lcdp-app-wrapper")?.children || [])].filter(e => e !== slot && !e.contains(slot)).map(e => [e,e.inert]);
    boite.dataset.lcdpDialogueContext = "conteneur";
    titre.textContent = p.titre;
    if (p.message !== null) message.textContent = p.message;
    bouton.textContent = p.libelleAction;
    return new Promise(resolve => {
      let termine = false;
      const clore = valeur => {
        if (termine) return;
        termine = true;
        document.removeEventListener("keydown", clavier, true);
        boite.remove();
        etats.forEach(([e,v])=>{e.inert=v;});
        if (avant?.isConnected) avant.focus({preventScroll:true});
        resolve(valeur);
      };
      const clavier = e => {
        if (e.key === "Escape") {e.preventDefault();e.stopImmediatePropagation();clore("fermer");}
        if (e.key === "Tab") {e.preventDefault();bouton.focus();}
      };
      bouton.addEventListener("click",()=>clore(p.valeurAction),{once:true});
      boite.addEventListener("click",e=>{if(e.target===boite)clore("fermer");});
      slot.append(boite);
      etats.forEach(([e])=>{e.inert=true;});
      document.addEventListener("keydown",clavier,true);
      onAffiche?.();
      titre.tabIndex=-1;titre.focus({preventScroll:true});
    });
  }
  // Garde d'ouverture pour les autres tunnels authentifiés. Les exceptions
  // (inscription et paiements) ne l'appellent pas : aucun blocage global.
  async function verifierOuverture({onAffiche,origine="mon-compte"} = {}) {
    const type = situation(await lireIndex());
    if (type === "actif") return "autorise";
    const choix = await afficherInformation(type,onAffiche);
    if (choix !== "payer" && choix !== "rouvrir") return "bloque";
    const cfg = window.SITE_CONFIG || {};
    const chemin = choix === "rouvrir"
      ? "/ESPACE-MEMBRE/mes-informations.html?mode=rouvrir"
      : "/ESPACE-MEMBRE/paiements-en-attente.html?origine=" + encodeURIComponent(origine);
    const url = typeof window.LCDP_urlMembre === "function" ? window.LCDP_urlMembre(chemin) : cfg.membreUrl(chemin);
    window.location.replace(url);
    return "navigation_sortie";
  }
  window.LCDP_controleCommande = Object.freeze({situation,lireIndex,presentation,afficherInformation,verifierOuverture});
})();

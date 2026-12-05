/* Référentiel transversal des contrôles d’ouverture. Le statut du compte est une condition interne.
 * Les dialogues restent les objets INFORMATION propriétaires déjà en service. */
(() => {
  "use strict";
  if(window.LCDP_controleOuverture?.ouvrirDestination)return;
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
    const p = typeof type === "object" ? type : presentation(type);
    const slot = document.getElementById("lcdp-lightbox-slot");
    if (!slot || slot.childElementCount) throw Error("Dialogue de commande indisponible.");
    const cfg = window.SITE_CONFIG || {};
    const objet=chemin=>typeof window.LCDP_urlObjet==="function"?window.LCDP_urlObjet(chemin):cfg.objetUrl(chemin);
    if(typeof window.LCDP_chargerCssDialogueUneFois==="function")await window.LCDP_chargerCssDialogueUneFois(objet("/CSSBASE/lcdp-boite-dialogue.css"));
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
  // Conditions d'ouverture communes à la source et au contrôle défensif de destination.
  function refusFonctionnalite(etat, fonctionnalite) {
    if (fonctionnalite === "abonnement") {
      const connue = etat?.statudaConnue === true || (etat?.statudaConnue === undefined && Object.hasOwn(etat || {}, "statuda"));
      if (!connue) return {titre:"Abonnement",message:"Impossible de vérifier le statut de votre DA."};
      if (String(etat.statuda ?? "").trim().toLowerCase() !== "oui")
        return {titre:"Abonnement",message:"Un DA valide est nécessaire pour souscrire un abonnement."};
    }
    if (fonctionnalite === "recherche-nouvelle") {
      const abonne = etat?.abonne === true || ["true","1","oui"].includes(String(etat?.abonne).trim().toLowerCase());
      if (!abonne) return {titre:"Recherche enregistrée",message:"Un abonnement est nécessaire."};
    }
    return null;
  }
  function estPermanent(etat) {
    return ["1A","11M","10M"].includes(String(etat?.typeabo||etat?.abonnementEnCours?.typeabo||etat?.abonnementEnCours?.typeaboPrix||"").trim().toUpperCase());
  }
  function refusQuotaRecherche(alertes, permanent) {
    if(!Array.isArray(alertes))throw Error("Vérification des recherches indisponible.");
    return alertes.length >= (permanent?2:1)
      ? {titre:"Recherche enregistrée",message:"Le quota de recherches enregistrées est atteint. Modifiez-les depuis MON COMPTE."} : null;
  }
  // Même attente visuelle que PLANIFIER, sans temporisation de retour ni navigation.
  function commencerAttente(libelle="Vérification des conditions d’ouverture") {
    const masque=document.createElement("div");
    masque.className="lcdp-attente-plein-ecran";
    masque.setAttribute("role","status");masque.setAttribute("aria-label",libelle);
    const roue=document.createElement("span");roue.className="lcdp-attente-indicateur";roue.setAttribute("aria-hidden","true");masque.append(roue);
    const page=document.querySelector(".lcdp-site-page");
    const inert=page?.inert; if(page)page.inert=true;
    document.body.append(masque);
    let termine=false;
    return ()=>{if(termine)return;termine=true;masque.remove();if(page)page.inert=inert;};
  }
  async function pendantVerification(operation, libelle) {
    const terminer=commencerAttente(libelle);
    try{return await operation();}finally{terminer();}
  }
  // Garde d'ouverture pour les autres tunnels authentifiés. Les exceptions
  // (inscription et paiements) ne l'appellent pas : aucun blocage global.
  async function verifierOuverture({onAffiche,origine="mon-compte",fonctionnalite,attente=false,verificationComplementaire,etatVerifie} = {}) {
    const verifier=async()=>{
      const etat=etatVerifie ?? await lireIndex();
      const type=situation(etat);
      if(type!=="actif")return type;
      return refusFonctionnalite(etat,fonctionnalite) || (verificationComplementaire ? await verificationComplementaire(etat) : null);
    };
    const refus=attente ? await pendantVerification(verifier) : await verifier();
    if (!refus) return "autorise";
    const profil=typeof refus==="object" ? {...presentation("inconnu"),...refus} : refus;
    const choix = await afficherInformation(profil,onAffiche);
    if (choix !== "payer" && choix !== "rouvrir") return "bloque";
    const cfg = window.SITE_CONFIG || {};
    const chemin = choix === "rouvrir"
      ? "/ESPACE-MEMBRE/mes-informations.html?mode=rouvrir"
      : "/ESPACE-MEMBRE/paiements-en-attente.html?origine=" + encodeURIComponent(origine);
    const url = typeof window.LCDP_urlMembre === "function" ? window.LCDP_urlMembre(chemin) : cfg.membreUrl(chemin);
    window.location.replace(url);
    return "navigation_sortie";
  }
  let navigationEnCours=false;
  async function ouvrirDestination(destination,options={}){
    if(navigationEnCours)return "en_cours";
    navigationEnCours=true;
    try{
      const resultat=await verifierOuverture({attente:true,...options});
      if(resultat==="autorise")window.location.assign(destination);
      return resultat;
    }finally{navigationEnCours=false;}
  }
  window.LCDP_controleOuverture = Object.freeze({situation,lireIndex,presentation,afficherInformation,verifierOuverture,refusFonctionnalite,pendantVerification,ouvrirDestination,estPermanent,refusQuotaRecherche});
})();

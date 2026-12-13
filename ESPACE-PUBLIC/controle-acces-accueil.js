/* Adaptateur commun des commandes d'accueil, règles dans 04-controle-ouverture.js. */
(() => {
  'use strict';
  if(window.LCDP_AccueilDroits)return;
  const actions={planifier:'planifier',mes_acces:'mes-acces',ma_cle:'ma-cle'};
  let chargement;
  async function charger(){
    if(window.LCDP_controleOuverture?.ouvrir)return window.LCDP_controleOuverture;
    if(window.LCDP_chargerControleOuverture)return window.LCDP_chargerControleOuverture();
    if(!chargement)chargement=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src=window.SITE_CONFIG.objetUrl('/JSBASE/04-controle-ouverture.js');
      script.onload=()=>window.LCDP_controleOuverture?.ouvrir?resolve(window.LCDP_controleOuverture):reject(new Error('Contrôleur indisponible.'));
      script.onerror=()=>{script.remove();reject(new Error('Contrôleur indisponible.'));};
      document.head.append(script);
    }).catch(e=>{chargement=null;throw e;});
    return chargement;
  }
  async function executer(action,options={}){
    const fonctionnalite=action==='planifier'&&options.planifierMode==='ia'?'planifier-ia':actions[action];
    if(!fonctionnalite)throw new Error('Action non référencée.');
    const controle=await charger();
    const resultat=await controle.ouvrir({fonctionnalite,origine:options.origine||(/ESPACE-MEMBRE/.test(location.pathname)?'accueil-membre':'accueil-public'),retourSessionInactive:true,afficherSessionInactive:options.afficherSessionInactive,onAffiche:options.onAffiche,ouvrirTransfert:options.surNavigateurNonProprietaire});
    return ['autorise','navigation_sortie'].includes(resultat)?'ouvert':['non_connecte','en_cours','annule'].includes(resultat)?resultat:'refuse';
  }
  window.LCDP_AccueilDroits=Object.freeze({executer});
})();

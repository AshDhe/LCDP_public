/* Objet partagé : envoi des formulaires publics protégés, sans style propre. */
(() => {
 'use strict';
 let chargementTurnstile;
 function chargerTurnstile(){
  if(window.turnstile)return Promise.resolve();
  if(!chargementTurnstile)chargementTurnstile=new Promise((resolve,reject)=>{
   const s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';s.async=true;
   s.onload=()=>window.turnstile?resolve():reject(new Error('Vérification indisponible.'));
   s.onerror=()=>{s.remove();chargementTurnstile=null;reject(new Error('Vérification indisponible. Réessayez.'));};document.head.appendChild(s);
  });return chargementTurnstile;
 }

 // Connexions : même chargement Turnstile et même widget, jeton neuf par tentative.
 window.LCDP_jetonConnexion=async function(endpoint,role,bouton){
  const action='connexion-'+role;
  const r=await fetch(endpoint.replace(/\/+$/,'')+'/turnstile',{cache:'no-store',credentials:'omit',headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000)});
  const configuration=await r.json().catch(()=>null);
  // Compatibilité de déploiement : seuls les anciens workers sans cette route
  // conservent leur authentification actuelle. Les nouveaux exigent le jeton.
  if([404,405].includes(r.status)&&configuration?.success===false)return null;
  if(!r.ok||configuration?.success!==true||configuration.action!==action||!configuration.sitekey)throw Error('La vérification de sécurité est indisponible. Réessayez.');
  let timer;
  try{
   await Promise.race([chargerTurnstile(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('La vérification de sécurité est indisponible. Réessayez.')),15000);})]);
  }finally{clearTimeout(timer);}
  const widget=document.createElement('div');
  widget.setAttribute('aria-label','Protection du formulaire');
  bouton.before(widget);
  let id=null,delai;
  try{
   return await new Promise((resolve,reject)=>{
    const erreur=()=>reject(Error('La vérification de sécurité a échoué. Réessayez.'));
    delai=setTimeout(erreur,120000);
    id=window.turnstile.render(widget,{sitekey:configuration.sitekey,action,size:'flexible',appearance:'interaction-only','response-field':false,
     callback:token=>typeof token==='string'&&token?resolve(token):erreur(),
     'expired-callback':erreur,'error-callback':erreur,'timeout-callback':erreur});
   });
  }finally{
   clearTimeout(delai);
   if(id!==null)try{window.turnstile.remove(id);}catch{}
   widget.remove();
  }
 };
 async function message(texte, options = {}) {
  const slot = document.getElementById('lcdp-lightbox-slot');
  const erreurDialogue = options.erreur === true;
  const retourAccueil = !erreurDialogue && options.retourAccueil === true;
  let zone;
  let dialog;
  const focusInitial = document.activeElement;
  try {
   if (!slot) throw new Error('Emplacement du dialogue indisponible.');
   const config = window.SITE_CONFIG || {};
   const base = String(config.objetBaseUrl || config.OBJET_BASE || ((window.SITE_BASE || '') + '/OBJET')).replace(/\/$/,'');
   const objet = chemin => base ? base + chemin : '../OBJET' + chemin;
   for (const nom of ['lcdp-bouton-lien-picto.css', 'lcdp-boite-dialogue.css']) {
      const css = objet('/CSSBASE/' + nom);
      if ([...document.querySelectorAll('link[rel="stylesheet"][href]')].some(lien => { const actuel = new URL(lien.href, document.baseURI); const cible = new URL(css, document.baseURI); return actuel.origin === cible.origin && (actuel.pathname === cible.pathname || actuel.pathname.endsWith('/lcdp-central-mobile-first.css')); })) continue;
      await new Promise((resolve, reject) => {
        const lien = document.createElement('link');
        lien.rel = 'stylesheet';
        lien.href = css;
        lien.onload = resolve;
        lien.onerror = () => { lien.remove(); reject(new Error('CSS indisponible : ' + nom)); };
        document.head.appendChild(lien);
      });
    }
   const chemin = erreurDialogue ? '/HTMLBASE/02-dialogue-reference-erreur.html'
                : retourAccueil ? '/HTMLBASE/02-dialogue-information-choix.html'
                                : '/HTMLBASE/02-dialogue-reference-information.html';
   const r = await fetch(objet(chemin), { credentials:'same-origin' });
   if (!r.ok) throw new Error('Dialogue de confirmation indisponible.');
   const template = document.createElement('template');
   template.innerHTML = (await r.text()).trim();
   // Le dialogue de référence est préparé avant de retirer le voile d'attente.
   zone = document.createElement('div');
   zone.append(template.content.cloneNode(true));
   dialog = zone.querySelector(erreurDialogue ? '[data-lcdp-dialogue-reference="erreur"]' : retourAccueil
    ? '[data-lcdp-dialogue-reference="information-actions"]'
    : '[data-lcdp-dialogue-reference="information"]');
   const titre = dialog?.querySelector('[data-lcdp-dialogue-titre]');
   const cible = dialog?.querySelector('[data-lcdp-dialogue-message]');
   const boutonOk = dialog?.querySelector(erreurDialogue ? '[data-lcdp-dialogue-action="fermer"]' : retourAccueil
    ? '[data-lcdp-dialogue-action="confirmer"]'
    : '[data-lcdp-dialogue-action="compris"]');
   const boutonFermer = retourAccueil ? dialog?.querySelector('[data-lcdp-dialogue-action="annuler"]') : null;
   if (!dialog || !titre || !cible || !boutonOk || (retourAccueil && !boutonFermer)) {
    throw new Error('Structure du dialogue de référence incomplète.');
   }
   titre.textContent = options.titre || (erreurDialogue ? 'Une erreur est survenue' : 'Demande enregistrée');
   cible.textContent = texte || '';
   boutonOk.textContent = options.libelleBouton || (erreurDialogue ? 'Fermer' : 'OK');
   if (boutonFermer) boutonFermer.textContent = 'Fermer';
   slot.append(zone);
   return await new Promise(resolve => {
    let termine = false;
    const fermer = valeur => {
     if (termine) return;
     termine = true;
     document.removeEventListener('keydown',clavier);
     options.onFermeture?.();
     zone.remove();
     if (focusInitial?.isConnected && typeof focusInitial.focus === 'function') focusInitial.focus();
     resolve(valeur);
    };
    const clavier = event => {
     if (event.key === 'Escape') {event.preventDefault();fermer(false);}
     if ((erreurDialogue || options.boutonUnique) && event.key === 'Tab') {
      event.preventDefault();boutonOk.focus();
     }
     if (retourAccueil && event.key === 'Tab') {
      if (event.shiftKey && document.activeElement === boutonFermer) {
       event.preventDefault();boutonOk.focus();
      } else if (!event.shiftKey && document.activeElement === boutonOk) {
       event.preventDefault();boutonFermer.focus();
      }
     }
    };
    boutonOk.addEventListener('click',()=>fermer(true),{once:true});
    boutonFermer?.addEventListener('click',()=>fermer(false),{once:true});
    dialog.addEventListener('click',event=>{if(event.target===dialog)fermer(false);});
    document.addEventListener('keydown',clavier);
    // Le dialogue est inséré et ses actions sont prêtes avant de retirer le voile.
    options.onPret?.();
    dialog.tabIndex=-1;dialog.focus({preventScroll:true});
   });
  } catch (erreur) {
   zone?.remove();
   console.error('Dialogue de confirmation formulaire indisponible :',erreur);
   if (!erreurDialogue && !options.sansAlerteNative) window.alert(texte);
   // Une ressource indisponible ne déclenche jamais de redirection sans validation.
   return false;
  }
 }
 function destinationContact(){
  const c=window.SITE_CONFIG||{};
  const base=String(c.publicBaseUrl||c.PUBLIC_BASE||window.SITE_BASE||c.siteBase||'').replace(/\/+$/,'');
  const urlPublic=chemin=>new URL(typeof c.publicUrl==='function'?c.publicUrl(chemin):base+chemin,window.location.href);
  const sources=new Map(['hello','association','le-club','accueil-public'].map(nom=>[nom,urlPublic('/ESPACE-PUBLIC/'+nom+'.html')]));
  const source=new URLSearchParams(window.location.search).get('source');
  const origine=sources.get(source);
  // Les liens de contact transmettent explicitement leur provenance.
  // Le référent ne complète cette information que s'il est cohérent, ou en son absence.
  try{
   const referent=new URL(document.referrer);
   const connue=[...sources.values()].some(page=>page.origin===referent.origin&&page.pathname===referent.pathname);
   if(connue&&(!origine||(origine.origin===referent.origin&&origine.pathname===referent.pathname)))return referent;
  }catch{}
  return origine||sources.get('accueil-public');
 }
 window.LCDP_brancherFormulaireProtege=async function(form,config){
  if(form.dataset.protege==='true')return;form.dataset.protege='true';
  const bouton=form.querySelector('[type="submit"]');if(!bouton)throw new Error('Bouton absent.');
  const contactProtege=['coach','resparc'].includes(config.type);
  const juridique=config.type==='juridique';
  const validationContact=contactProtege||juridique;
  const validateurs=new Map();
  if(validationContact)form.noValidate=true;
  for(const champ of config.champs){
   const field=form.elements.namedItem(champ.name);if(!field)continue;
   if(config.type==='coach' && champ.type==='checkbox'){field.required=false;continue;}
   field.required=true;
   // Même validation que le worker, sans requête supplémentaire.
   if (['resparc','coach','juridique'].includes(config.type)) {
    const telephone = /^(?:telresp|telcoach)$/.test(champ.name);
    const departement = /^(?:dptmtresp|dptmtcoach)$/.test(champ.name);
    const email = /^(?:emailresp|emailcoach|email)$/.test(champ.name);
    const verifier = () => {
     const brut = String(field.value || '');
     const valeur = brut.trim();
     let erreur = '';
     if (brut && !valeur) erreur = 'Ce champ ne peut pas contenir uniquement des espaces.';
     else if (juridique && champ.maxlength && valeur.length>champ.maxlength) erreur = 'Respectez la longueur maximale de '+champ.maxlength+' caractères.';
     else if (valeur && email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valeur)) erreur = 'Saisissez une adresse mail valide.';
     else if (valeur && telephone && (!/^\+?[0-9(). \-]+$/.test(valeur) || !/^\d{10,15}$/.test(valeur.replace(/\D/g,'')))) erreur = 'Saisissez un numéro de téléphone de 10 à 15 chiffres.';
     else if (valeur && departement && !/^(?:0[1-9]|1[0-9]|2[1-9]|[3-8][0-9]|9[0-5]|2A|2B|97[1-6])$/i.test(valeur)) erreur = 'Saisissez un code département valide (ex. 08, 2A ou 971).';
     field.setCustomValidity(erreur);
    };
    validateurs.set(field,verifier);
    field.addEventListener('input',verifier);
    field.addEventListener('change',verifier);
    verifier();
   }
   if(/^(?:nomresp|prenomresp|nomcoach|prenomcoach|nom|prenom)$/.test(champ.name))field.pattern="[\\p{L}\\p{M}][\\p{L}\\p{M} '\u2019.\\-]*";
  }
  const statut=document.createElement('p');statut.className='lcdp-box-formulaire__note';statut.setAttribute('role','status');form.append(statut);
  const widget=document.createElement('div');
  if(juridique){
   const note=form.querySelector('[data-lcdp-formulaire-note]');
   if(note)bouton.before(note);
   statut.hidden=true;
   widget.className='lcdp-box-formulaire__fields';
   bouton.before(statut,widget);
  }else{
   form.querySelector('[data-lcdp-formulaire-actions]')?.before(widget);
   if(!widget.isConnected)bouton.before(widget);
  }
  function afficherStatut(texte){
   statut.textContent=texte;
   if(juridique)statut.hidden=!texte;
  }
  // Objet CSS d'attente transversal : pas de pictogramme local.
  let delaiVerification=null,attenteEnvoi=null;
  const ariaLabelInitial=bouton.getAttribute('aria-label');
  const ariaBusyInitial=bouton.getAttribute('aria-busy');
  if(contactProtege){
   const c=window.SITE_CONFIG||{};
   const base=String(c.objetBaseUrl||c.OBJET_BASE||((window.SITE_BASE||'..')+'/OBJET')).replace(/\/+$/,'');
   const href=typeof c.objetUrl==='function'?c.objetUrl('/CSSBASE/lcdp-attente.css'):base+'/CSSBASE/lcdp-attente.css';
   if(!document.querySelector('link[data-lcdp-attente-css]')){
    const lien=document.createElement('link');lien.rel='stylesheet';lien.href=href;lien.setAttribute('data-lcdp-attente-css','');document.head.appendChild(lien);
   }
   attenteEnvoi=document.createElement('div');
   attenteEnvoi.hidden=true;
   attenteEnvoi.setAttribute('role','status');
   attenteEnvoi.setAttribute('aria-label','Envoi de votre demande en cours');
   attenteEnvoi.className='lcdp-attente-envoi';
   const icone=document.createElement('span');icone.className='lcdp-attente-indicateur';icone.setAttribute('aria-hidden','true');
   attenteEnvoi.appendChild(icone);document.body.appendChild(attenteEnvoi);
  }
  function afficherAttenteVerification(active){
   if(!validationContact)return;
   clearTimeout(delaiVerification);
   bouton.classList.toggle('lcdp-action-attente',active);
   if(active){
    bouton.setAttribute('aria-busy','true');bouton.setAttribute('aria-label','Vérification du formulaire en cours');
    delaiVerification=setTimeout(()=>{
     afficherAttenteVerification(false);
     afficherStatut('La vérification prend plus de temps que prévu. Si une case de vérification est affichée, cochez-la. Sinon, rechargez la page pour réessayer.');
    },30000);
   }else{
    if(ariaBusyInitial===null)bouton.removeAttribute('aria-busy');else bouton.setAttribute('aria-busy',ariaBusyInitial);
    if(ariaLabelInitial===null)bouton.removeAttribute('aria-label');else bouton.setAttribute('aria-label',ariaLabelInitial);
   }
  }
  function afficherAttenteEnvoi(active) {
   if (juridique) {
    clearTimeout(delaiVerification);
    bouton.classList.toggle('lcdp-action-attente',active);
    if(active){bouton.setAttribute('aria-busy','true');bouton.setAttribute('aria-label','Envoi de votre demande en cours');}
    else afficherAttenteVerification(false);
   }
   if (!attenteEnvoi) return;
   attenteEnvoi.hidden = !active;
  }
  afficherAttenteVerification(true);
  let token='',id=crypto.randomUUID(),empreinte='',enCours=false,widgetId=null;
  let ferme=false;
  if(config.type==='juridique')form.addEventListener('lcdp:fermer-formulaire',()=>{
   ferme=true;token='';bouton.disabled=true;clearTimeout(delaiVerification);
   if(widgetId!==null)try{window.turnstile.remove(widgetId);}catch{}
  },{once:true});
  bouton.disabled=true;afficherStatut(['coach','resparc'].includes(config.type)?'':'Préparation de la vérification…');
  let validationEnCours=false, envoiConfirme=false;
  form.addEventListener('submit',async event=>{
   event.preventDefault();if(ferme||enCours||validationEnCours||envoiConfirme)return;
   if(validationContact){
    for(const champ of config.champs){
     const field=form.elements.namedItem(champ.name);
     if(!field)continue;
     validateurs.get(field)?.();
     if(!field.willValidate||field.validity.valid)continue;
     const v=field.validity;
     const detail=v.valueMissing?'Renseignez ce champ.':v.patternMismatch&&/^(?:nomresp|prenomresp|nomcoach|prenomcoach)$/.test(champ.name)?'Saisissez un nom ou un prénom sans chiffre.':v.typeMismatch?'Saisissez une adresse mail valide.':v.tooLong?'Respectez la longueur maximale de '+champ.maxlength+' caractères.':field.validationMessage||'Vérifiez la valeur saisie.';
     const texte=champ.label+' : '+detail;
     afficherStatut(texte);
     validationEnCours=true;
     try{await message(texte,{erreur:true,titre:'Information à corriger'});}
     finally{validationEnCours=false;field.focus();}
     return;
    }
   }else if(!form.reportValidity())return;
   if(!token){afficherStatut('Validez la vérification avant l’envoi.');return;}
   const donnees={};for(const champ of config.champs){const field=form.elements.namedItem(champ.name);donnees[champ.name]=config.type==='coach' && champ.type==='checkbox'?field?.checked===true:String(field?.value||'').trim();}
   // Le Worker juridique existant enregistre le champ motif : conserver l'objet et la demande.
   if(config.type==='juridique' && Object.hasOwn(donnees,'objet')){
    donnees.motif='Objet : '+donnees.objet+'\n\nVotre demande : '+donnees.motif;
    delete donnees.objet;
   }
   const contenu=JSON.stringify(donnees);if(empreinte && empreinte!==contenu)id=crypto.randomUUID();empreinte=contenu;
   enCours=true;bouton.disabled=true;form.setAttribute('aria-busy','true');afficherStatut('Envoi en cours…');afficherAttenteEnvoi(true);
   try{
    const r=await fetch(config.endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,donnees,token}),signal:AbortSignal.timeout(45000)});
    const data=await r.json().catch(()=>null);if(!r.ok||data?.ok!==true)throw new Error(data?.message||'Envoi non confirmé. Réessayez.');
    const contact=contactProtege;
    const confirmation=typeof data.message==='string'&&data.message.trim()?data.message:'Votre demande est enregistrée. Merci.';
    if(juridique){
     envoiConfirme=true;token='';clearTimeout(delaiVerification);
     afficherStatut(confirmation);
     let dialoguePret=false;
     await message(confirmation,{
      titre:'Votre demande est enregistrée',libelleBouton:'Fermer',boutonUnique:true,sansAlerteNative:true,
      onPret:()=>{dialoguePret=true;afficherAttenteEnvoi(false);}
     });
     afficherAttenteEnvoi(false);
     if(dialoguePret)config.onSucces?.();
     return;
    }
    if(contact){
     envoiConfirme=true;
     token='';
     clearTimeout(delaiVerification);
     // Retirer le formulaire pendant que le voile est encore visible.
     // Le dialogue possède son propre emplacement, extérieur au formulaire.
     (form.closest('#lcdp-contact-contenu')||form).remove();
     let dialoguePret=false;
     await message(confirmation,{
      retourAccueil:true,
      sansAlerteNative:true,
      onPret:()=>{dialoguePret=true;afficherAttenteEnvoi(false);},
      onFermeture:()=>afficherAttenteEnvoi(true)
     });
     // En cas d'indisponibilité du modèle, confirmer tout de même l'enregistrement.
     if(!dialoguePret)window.alert(confirmation);
     afficherAttenteEnvoi(true);
     window.location.replace(destinationContact().href);
     return;
    }
    form.reset();id=crypto.randomUUID();empreinte='';afficherStatut(confirmation);
    await message(confirmation);
   }catch(e){
    if(envoiConfirme){
     console.error('Retour après enregistrement indisponible :',e);
     if(!juridique)window.location.assign(destinationContact().href);
     else afficherAttenteEnvoi(false);
     return;
    }
    afficherStatut(e.name==='TimeoutError'?'Envoi non confirmé. Réessayez avec les mêmes informations.':e.message||'Envoi non confirmé. Réessayez.');
    if(validationContact)await message(statut.textContent,{erreur:true,onPret:()=>afficherAttenteEnvoi(false)});
   }
   finally{
    enCours=false;form.removeAttribute('aria-busy');token='';bouton.disabled=true;
    if(!envoiConfirme){
     afficherAttenteEnvoi(false);
     if(widgetId!==null){afficherAttenteVerification(true);window.turnstile.reset(widgetId);}
    }
   }
  });
  try{
   const r=await fetch(config.endpoint,{headers:{Accept:'application/json'},cache:'no-store'});const data=await r.json();
   if(!r.ok||data.type!==config.type||!data.sitekey)throw new Error('Formulaire momentanément indisponible.');
   await chargerTurnstile();
   if(ferme)return;
   widgetId=window.turnstile.render(widget,{sitekey:data.sitekey,action:config.type,size:'flexible',appearance:validationContact?'interaction-only':'always',
    callback:value=>{if(envoiConfirme||ferme)return;afficherAttenteVerification(false);token=value;bouton.disabled=enCours;afficherStatut('');},
    'expired-callback':()=>{if(envoiConfirme||ferme)return;afficherAttenteVerification(true);token='';bouton.disabled=true;afficherStatut('Vérification expirée. Renouvelez-la.');},
    'error-callback':()=>{if(envoiConfirme||ferme)return;afficherAttenteVerification(false);token='';bouton.disabled=true;afficherStatut('Vérification indisponible. Réessayez.');}});
  }catch(e){afficherAttenteVerification(false);afficherStatut(e.message||'Formulaire momentanément indisponible. Rechargez la page.');}
 };
})();

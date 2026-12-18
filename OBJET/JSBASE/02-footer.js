(() => {
  'use strict';

  const CHEMIN_MENTIONS_LEGALES = '/ESPACE-PUBLIC/mentions-legales.html';
  const construireUrlMentionsLegales = () => {
    const config = window.SITE_CONFIG || {};
    if (typeof config.publicUrl === 'function') return config.publicUrl(CHEMIN_MENTIONS_LEGALES);
    if (typeof window.LCDP_urlPublic === 'function') return window.LCDP_urlPublic(CHEMIN_MENTIONS_LEGALES);
    const base = String(config.publicBaseUrl || config.PUBLIC_BASE || window.LCDP_PUBLIC_BASE || window.SITE_BASE || '').replace(/\/+$/, '');
    return base ? base + CHEMIN_MENTIONS_LEGALES : CHEMIN_MENTIONS_LEGALES;
  };
  function normaliserLienMentionsLegales(racine = document) {
    racine.querySelectorAll('[data-lcdp-footer-mentions-legales], [data-lcdp-box-footer] a[href*="mentions-legales"]').forEach(element => {
      element.removeAttribute('data-lcdp-footer-mentions-legales');
      element.removeAttribute('onclick');
      element.href = construireUrlMentionsLegales();
      element.dataset.siteHref = CHEMIN_MENTIONS_LEGALES;
    });
  }
  function ouvrirPageMentionsLegales(event) {
    event?.preventDefault();
    window.location.assign(construireUrlMentionsLegales());
    return false;
  }
  document.addEventListener('click', event => {
    const declencheur = event.target.closest('[data-lcdp-footer-mentions-legales]');
    if (!declencheur) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    ouvrirPageMentionsLegales();
  }, true);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => normaliserLienMentionsLegales(), {once:true});
  } else normaliserLienMentionsLegales();
  window.LCDP_ouvrirMentionsLegalesFooter = ouvrirPageMentionsLegales;
  window.LCDP_chargerMentionsLegalesFooterDepuisObjet = ouvrirPageMentionsLegales;
  window.LCDP_initialiserFooterMentionsLegales = () => { normaliserLienMentionsLegales(); return true; };
})();

(() => {
  'use strict';
  if (window.LCDP_verificationFooterInstalle) return;
  window.LCDP_verificationFooterInstalle = true;

  // Styles exclusivement issus du CSS central : spinner c085, dialogue c066, alerte c033.
  const tokens = new Set(String(document.documentElement.getAttribute('data-lcdp-css') || '').split(/\s+/).filter(Boolean));
  ['c085', 'c066', 'c033'].forEach(token => tokens.add(token));
  document.documentElement.setAttribute('data-lcdp-css', [...tokens].join(' '));

  const CLE_PUBLIQUE = '0x4AAAAAAFiynf6HIp1GlPxM';
  const API_VERIFICATION = 'https://lacleduparc.fr/api/verification';
  const SVG_NS = 'http://www.w3.org/2000/svg';
  let actif = null;
  let chargementTurnstile = null;
  const attentes = new Set();
  let calqueCommun = null;

  function urlObjet(chemin) {
    const config = window.SITE_CONFIG || {};
    if (typeof config.objetUrl === 'function') return config.objetUrl(chemin);
    if (typeof window.LCDP_urlObjet === 'function') return window.LCDP_urlObjet(chemin);
    return String(config.objetBaseUrl || config.OBJET_BASE || window.LCDP_OBJET_BASE || '/OBJET').replace(/\/+$/, '') + chemin;
  }
  async function chargerFragment(chemin) {
    const reponse = await fetch(urlObjet(chemin), {method:'GET', credentials:'same-origin', cache:'no-cache'});
    if (!reponse.ok) throw new Error('Composant indisponible : ' + chemin);
    const template = document.createElement('template');
    template.innerHTML = (await reponse.text()).trim();
    return template.content.cloneNode(true);
  }
  function creerSpinner() {
    const conteneur = document.createElement('div');
    conteneur.className = 'lcdp-loading-spinner';
    conteneur.setAttribute('aria-hidden', 'true');
    for (const type of ['track','arc']) {
      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox','0 0 36 36');
      svg.setAttribute('class','lcdp-loading-spinner__' + type);
      const cercle = document.createElementNS(SVG_NS, 'circle');
      [['cx','18'],['cy','18'],['r','16'],['fill','none'],['stroke','currentColor'],['stroke-width','3'],['stroke-linecap','round']].forEach(([nom,valeur]) => cercle.setAttribute(nom,valeur));
      if (type === 'arc') { cercle.setAttribute('stroke-dasharray','100'); cercle.setAttribute('stroke-dashoffset','75'); }
      svg.append(cercle); conteneur.append(svg);
    }
    const point = document.createElement('span');
    point.className = 'lcdp-loading-spinner__dot';
    conteneur.append(point);
    return conteneur;
  }
  function creerCalque() {
    const calque = document.createElement('div');
    calque.className = 'lcdp-verification-envoi-attente lcdp-verification-envoi-actif';
    calque.setAttribute('role','status');
    calque.setAttribute('aria-label','Vérification en cours');
    calque.append(creerSpinner());
    document.body.append(calque);
    return calque;
  }
  window.LCDP_chargement = {
    afficher() {
      const jeton = {};
      attentes.add(jeton);
      if (!calqueCommun) calqueCommun = creerCalque();
      return jeton;
    },
    masquer(jeton) {
      if (!attentes.delete(jeton)) return;
      if (attentes.size === 0 && calqueCommun) {calqueCommun.remove(); calqueCommun = null;}
    }
  };
  function chargerTurnstile() {
    if (window.turnstile?.render) return Promise.resolve(window.turnstile);
    if (chargementTurnstile) return chargementTurnstile;
    chargementTurnstile = new Promise((resolve,reject) => {
      let script = document.querySelector('script[data-lcdp-turnstile]');
      if (!script) {
        script = document.createElement('script');
        script.dataset.lcdpTurnstile = '';
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        document.head.append(script);
      }
      let termine = false;
      const debut = Date.now();
      const echouer = () => {
        if (termine) return;
        termine = true;
        script.remove();
        chargementTurnstile = null;
        reject(new Error('La vérification ne répond pas. Fermez puis réessayez.'));
      };
      script.addEventListener('error',echouer,{once:true});
      (function verifier() {
        if (termine) return;
        if (window.turnstile?.render) {termine = true; resolve(window.turnstile); return;}
        if (Date.now() - debut >= 15000) {echouer(); return;}
        setTimeout(verifier,100);
      })();
    });
    return chargementTurnstile;
  }
  let cssDialogueReference = null;
  async function assurerCssDialogueReference() {
    if (cssDialogueReference) return cssDialogueReference;
    cssDialogueReference = (async () => {
      for (const nom of ['lcdp-bouton-lien-picto.css', 'lcdp-boite-dialogue.css']) {
        const href = urlObjet('/CSSBASE/' + nom);
        if ([...document.querySelectorAll('link[rel="stylesheet"][href]')].some(lien => { const actuel = new URL(lien.href, document.baseURI); const cible = new URL(href, document.baseURI); return actuel.origin === cible.origin && (actuel.pathname === cible.pathname || actuel.pathname.endsWith('/lcdp-central-mobile-first.css')); })) continue;
        await new Promise((resolve, reject) => {
          const lien = document.createElement('link');
          lien.rel = 'stylesheet';
          lien.href = href;
          lien.onload = resolve;
          lien.onerror = () => { lien.remove(); reject(new Error('CSS indisponible : ' + nom)); };
          document.head.appendChild(lien);
        });
      }
    })().catch(erreur => { cssDialogueReference = null; throw erreur; });
    return cssDialogueReference;
  }
  async function afficherAlerte(message,type = 'information',retour = null,titrePersonnalise = null,onAffiche = null) {
    let racine;
    const information = type !== 'erreur';
    try {
      await assurerCssDialogueReference();
      const fragment = await chargerFragment(information
        ? '/HTMLBASE/02-dialogue-reference-information.html'
        : '/HTMLBASE/02-dialogue-reference-erreur.html');
      racine = fragment.querySelector(information
        ? '[data-lcdp-dialogue-reference="information"]'
        : '[data-lcdp-dialogue-reference="erreur"]');
      const titre = racine?.querySelector('[data-lcdp-dialogue-titre]');
      const texte = racine?.querySelector('[data-lcdp-dialogue-message]');
      const ok = racine?.querySelector(information
        ? '[data-lcdp-dialogue-action="compris"]'
        : '[data-lcdp-dialogue-action="fermer"]');
      if (!racine || !titre || !texte || !ok) throw new Error('Structure du dialogue de référence incomplète.');
      titre.textContent = titrePersonnalise || (information ? 'Vérification envoyée' : 'Erreur de vérification');
      texte.textContent = message;
      ok.textContent = titrePersonnalise ? "J'ai compris" : 'OK';
      const wrapper=retour?.closest('.lcdp-app-wrapper')||document.querySelector('.lcdp-app-wrapper');
      if(!wrapper)throw Error('Wrapper de vérification indisponible.');
      racine.dataset.lcdpDialogueContext='conteneur';
      wrapper.append(fragment);
      await new Promise(resolve => {
        let termine = false;
        function terminer() {
          if (termine) return;
          termine = true;
          document.removeEventListener('keydown',echap);
          racine.remove();
          resolve();
        }
        function echap(event) {
          if (event.key === 'Escape') { event.preventDefault(); terminer(); }
        }
        ok.addEventListener('click',terminer,{once:true});
        racine.addEventListener('click',event => {
          if (event.target === racine) terminer();
        });
        document.addEventListener('keydown',echap);
        onAffiche?.();
        racine.tabIndex=-1;racine.focus({preventScroll:true});
      });
    } catch (erreur) {
      racine?.remove();
      console.error('Dialogue de vérification indisponible :',erreur);
      onAffiche?.();
      window.alert(message);
    }
    if (retour?.isConnected) retour.focus();
  }
  // Confidentialité : une source de texte et un dialogue pour les seuls espaces privés concernés.
  const TEXTE_CONFIDENTIALITE = "Les contenus de cette page sont la propriété de l’association La Clé du Parc. L’ensemble des informations présentées sur cette page est de nature confidentielle, conformément aux conditions d’utilisation acceptées pour la consultation de l’application.";
  function confidentialiteAutorisee(footer) {
    const chemin = window.location.pathname;
    return footer.hasAttribute('data-lcdp-footer-parc')
      ? /(?:^|\/)ESPACE-PARC\//.test(chemin) && document.documentElement.dataset.lcdpEspace === 'parc'
      : /(?:^|\/)ESPACE-MEMBRE\//.test(chemin) && document.documentElement.dataset.lcdpEspace === 'membre';
  }
  function actualiserConfidentialite(racine = document) {
    const footers = racine.matches?.('[data-lcdp-box-footer]') ? [racine] : racine.querySelectorAll?.('[data-lcdp-box-footer]') || [];
    for (const footer of footers) {
      const autorise = confidentialiteAutorisee(footer);
      footer.querySelectorAll('[data-lcdp-footer-confidentialite], [data-lcdp-footer-confidentialite-separator]').forEach(element => {
        element.hidden = !autorise;
        if (element.tagName === 'BUTTON') element.disabled = !autorise;
      });
    }
  }
  actualiserConfidentialite();
  const observerFooter = new MutationObserver(modifications => {
    for (const modification of modifications) for (const noeud of modification.addedNodes) {
      if (noeud.nodeType === 1) actualiserConfidentialite(noeud);
    }
  });
  observerFooter.observe(document.documentElement, {childList:true,subtree:true});
  let confidentialiteEnCours = false;
  document.addEventListener('click', async event => {
    const bouton = event.target.closest('[data-lcdp-footer-confidentialite]');
    if (!bouton) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const footer = bouton.closest('[data-lcdp-box-footer]');
    if (!footer || bouton.disabled || !confidentialiteAutorisee(footer) || confidentialiteEnCours || actif) return;
    confidentialiteEnCours = true;
    try { await afficherAlerte(TEXTE_CONFIDENTIALITE, 'information', bouton, 'Confidentialité'); }
    finally { confidentialiteEnCours = false; }
  }, true);

  let fragmentsVerification = null;
  function chargerFragmentsVerification() {
    if (!fragmentsVerification) {
      fragmentsVerification = Promise.all([
        chargerFragment('/HTMLBASE/04-dialogue-champ.html'),
        chargerFragment('/HTMLBASE/03-champ-formulaire.html')
      ]).catch(erreur => { fragmentsVerification = null; throw erreur; });
    }
    return fragmentsVerification;
  }
  // Précharger uniquement les deux fragments HTML, pas le service antirobot externe.
  chargerFragmentsVerification().catch(() => {});

  // Même identité persistante que le parcours de récupération du compte membre.
  function obtenirIdentiteNavigateur() {
    const nom = 'lcdp_navigateur_proprietaire';
    const lire = () => document.cookie.split(';').map(s => s.trim()).find(s => s.startsWith(nom + '='))?.slice(nom.length + 1) || '';
    const existante = lire();
    if (/^[a-f0-9]{64}$/.test(existante)) return existante;
    const valeur = Array.from(crypto.getRandomValues(new Uint8Array(32)), v => v.toString(16).padStart(2, '0')).join('');
    const domaine = /(^|\.)lacleduparc\.fr$/i.test(window.location.hostname) ? '; Domain=.lacleduparc.fr' : '';
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = nom + '=' + valeur + '; Path=/; Max-Age=34560000; SameSite=Lax' + domaine + secure;
    if (lire() !== valeur) throw new Error('Autorisez les cookies dans ce navigateur pour poursuivre.');
    return valeur;
  }
  function normaliserMot(mot) {
    return mot.replace(/[a-z]/g, lettre => lettre.toUpperCase());
  }
  function emailValide(email) {
    return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }
  function lireSaisieVerification(historique, nouveau, mots) {
    const saisie = {
      historique: historique.value.trim().toLowerCase(),
      nouveau: nouveau.value.trim().toLowerCase(),
      mots: mots.map(champ => normaliserMot(champ.value))
    };
    historique.setCustomValidity(emailValide(saisie.historique) ? '' : 'Saisissez une adresse e-mail valide.');
    nouveau.setCustomValidity(emailValide(saisie.nouveau) ? '' : 'Saisissez une adresse e-mail valide.');
    mots.forEach((champ,i) => champ.setCustomValidity(/^[A-Z]{4}$/.test(saisie.mots[i]) ? '' : 'Saisissez exactement quatre lettres sans accent.'));
    return saisie;
  }

  function messageDelaiReessai(data) {
    // Le serveur fixe seul le délai ; ne pas déduire une durée d'un statut HTTP.
    const convertir = valeur => {
      if (typeof valeur === 'string' && valeur) return Date.parse(valeur);
      if (typeof valeur === 'number' && Number.isFinite(valeur)) return valeur < 1e12 ? valeur * 1000 : valeur;
      return NaN;
    };
    const delai = convertir(data?.retryAt) - convertir(data?.serverNow);
    if (!Number.isFinite(delai) || delai <= 0) return '';
    const minutes = Math.ceil(delai / 60000);
    return ' Réessayez dans ' + minutes + (minutes === 1 ? ' minute.' : ' minutes.');
  }

  async function creerFormulaire(boutonRetour) {
    const [modeleDialogue, modeleChamp] = await chargerFragmentsVerification();
    const fragment = modeleDialogue.cloneNode(true);
    const boite = fragment.querySelector('[data-lcdp-box-dialogue-champ]');
    const titre = boite?.querySelector('[data-lcdp-dialogue-champ-title]');
    const contenu = boite?.querySelector('[data-lcdp-dialogue-champ-content]');
    const form = boite?.querySelector('[data-lcdp-dialogue-champ-form]');
    const erreur = boite?.querySelector('[data-lcdp-dialogue-champ-error]');
    const fermer = boite?.querySelector('[data-lcdp-dialogue-champ-close]');
    const annuler = boite?.querySelector('[data-lcdp-dialogue-champ-cancel]');
    const envoyer = boite?.querySelector('[data-lcdp-dialogue-champ-submit]');
    if (![boite,titre,contenu,form,erreur,fermer,annuler,envoyer].every(Boolean)) throw new Error('Dialogue centralisé incomplet');

    titre.textContent = 'Vérification';
    envoyer.textContent = 'Envoyer';
    envoyer.disabled = true;
    function creerEmail(id, libelle) {
      const groupe = modeleChamp.cloneNode(true).querySelector('[data-lcdp-box-champ-formulaire]');
      const zoneEtiquette = groupe?.querySelector('[data-lcdp-champ-label-zone]');
      const zoneControle = groupe?.querySelector('[data-lcdp-champ-control]');
      if (![groupe,zoneEtiquette,zoneControle].every(Boolean)) throw new Error('Champ formulaire centralisé incomplet');
      const etiquette = document.createElement('label');
      etiquette.className = 'lcdp-box-champ-formulaire__label';
      etiquette.htmlFor = id;
      etiquette.textContent = libelle;
      const obligatoire = document.createElement('span');
      obligatoire.className = 'lcdp-box-champ-formulaire__required';
      obligatoire.textContent = '*';
      etiquette.append(obligatoire);
      const email = document.createElement('input');
      email.id = id; email.type = 'email'; email.required = true; email.maxLength = 254;
      email.autocomplete = 'off'; email.spellcheck = false;
      email.addEventListener('input', () => email.setCustomValidity(''));
      zoneEtiquette.append(etiquette);
      zoneControle.append(email);
      contenu.append(groupe);
      return email;
    }
    const introduction = document.createElement('p');
    introduction.className = 'lcdp-box-formulaire__note';
    introduction.textContent = 'Pour récupérer votre compte : 1. Renseignez son adresse e-mail connue de vous. 2. Renseignez une adresse e-mail nouvelle à laquelle vous seul(e) avez accès aujourd\'hui. 3. Renseignez votre CODR.';
    contenu.append(introduction);
    const historique = creerEmail('lcdp-verification-historique', 'Adresse e-mail historique');
    const nouveau = creerEmail('lcdp-verification-nouveau', 'Nouvelle adresse e-mail');
    // Composant CODR identique à celui de la page CODR : quatre cases, masquées par défaut.
    const groupeCode = document.createElement('fieldset');
    groupeCode.className = 'lcdp-box-champ-formulaire lcdp-box-champ-formulaire--code';
    const legende = document.createElement('legend');
    legende.className = 'lcdp-box-champ-formulaire__label lcdp-box-champ-formulaire__label-zone';
    legende.textContent = 'Code de récupération (CODR)';
    const avertissementCodr = document.createElement('p');
    avertissementCodr.className = 'lcdp-box-champ-formulaire__description';
    const attention = document.createElement('strong');
    attention.textContent = 'Attention';
    avertissementCodr.append(attention, " : en cas d'erreur vous ne pourrez pas essayer de nouveau avant 30 minutes.");
    const cases = document.createElement('div');
    cases.className = 'lcdp-box-champ-formulaire__code-cases';
    const mots = Array.from({length:4}, (_,i) => {
      const champ = document.createElement('input');
      champ.type = 'password'; champ.inputMode = 'text'; champ.maxLength = 4;
      champ.required = true; champ.pattern = '[A-Z]{4}'; champ.autocomplete = 'off';
      champ.spellcheck = false; champ.setAttribute('autocapitalize','characters');
      champ.setAttribute('aria-label','Mot ' + (i + 1) + ' du CODR');
      champ.addEventListener('input', () => {
        champ.value = normaliserMot(champ.value);
        champ.setCustomValidity('');
      });
      champ.addEventListener('keydown', event => {
        if (event.key === 'Backspace' && !champ.value && i > 0) mots[i - 1].focus();
      });
      cases.append(champ);
      return champ;
    });
    groupeCode.append(legende,avertissementCodr,cases);
    const etiquetteAfficher = document.createElement('label');
    etiquetteAfficher.className = 'lcdp-box-champ-formulaire__checkbox-line';
    const afficherCode = document.createElement('input');
    afficherCode.type = 'checkbox';
    afficherCode.addEventListener('change', () => mots.forEach(champ => {champ.type = afficherCode.checked ? 'text' : 'password';}));
    const texteAfficher = document.createElement('span');
    texteAfficher.textContent = 'Afficher le CODR';
    etiquetteAfficher.append(afficherCode,texteAfficher);
    const challenge = document.createElement('div');
    challenge.setAttribute('aria-label','Protection antirobot');
    contenu.append(groupeCode,etiquetteAfficher,challenge);
    const wrapper=boutonRetour?.closest('.lcdp-app-wrapper')||document.querySelector('.lcdp-app-wrapper');
    if(!wrapper)throw Error('Wrapper de vérification indisponible.');
    boite.dataset.lcdpDialogueContext='conteneur';
    wrapper.append(fragment);

    const etat = {boite,form,envoyer,fermer,annuler,erreur,challenge,
      widget:null,token:'',phase:'formulaire',retour:boutonRetour,delaiProtection:null,relances:0};
    const messageErreur = texte => {erreur.textContent = texte; erreur.hidden = !texte;};
    etat.fermerBoite = () => {
      if (etat.phase !== 'formulaire') return;
      clearTimeout(etat.delaiProtection);
      if (etat.widget !== null && window.turnstile) {
        try {window.turnstile.remove(etat.widget);} catch { /* La fermeture reste possible. */ }
      }
      mots.forEach(champ => {champ.value = '';});
      boite.remove();
      if (actif === etat) actif = null;
      if (boutonRetour.isConnected) boutonRetour.focus();
    };
    fermer.addEventListener('click',etat.fermerBoite);
    annuler.addEventListener('click',etat.fermerBoite);
    boite.addEventListener('keydown',event => {
      if (event.key === 'Escape') {event.preventDefault();etat.fermerBoite();}
    });
    form.addEventListener('submit',async event => {
      event.preventDefault();
      if (etat.phase !== 'formulaire') return;
      const saisie = lireSaisieVerification(historique, nouveau, mots);
      if (!form.reportValidity()) return;
      if (!etat.token) {messageErreur('La protection antirobot n’est pas encore validée.'); return;}
      let navigateur;
      try {navigateur = obtenirIdentiteNavigateur();}
      catch {messageErreur('Autorisez les cookies dans ce navigateur pour poursuivre.'); return;}
      messageErreur('');
      etat.phase = 'envoi'; envoyer.disabled = true; fermer.disabled = true; annuler.disabled = true;
      clearTimeout(etat.delaiProtection);
      const token = etat.token; etat.token = '';
      boite.hidden = true;
      const attente = window.LCDP_chargement.afficher();
      let succes = false;
      let message = '';
      try {
        const reponse = await fetch(API_VERIFICATION,{
          method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',
          cache:'no-store',body:JSON.stringify({...saisie,navigateur,token}),signal:AbortSignal.timeout(40000)
        });
        let data = null;
        try {data = await reponse.json();} catch { /* Une réponse HTML est possible. */ }
        succes = reponse.ok && data?.ok === true;
        message = typeof data?.message === 'string' && data.message ? data.message :
          succes ? 'Un e-mail vous invite à finaliser la récupération de votre compte.' :
          reponse.status === 429 ? 'Service occupé. Réessayez plus tard.' : 'Envoi impossible. Réessayez plus tard.';
        if (!succes && [403,429].includes(reponse.status)) message += messageDelaiReessai(data);
      } catch {message = 'Envoi non confirmé. Réessayez plus tard.';}
      const terminerAttente = () => window.LCDP_chargement.masquer(attente);
      if (succes) {
        etat.phase = 'formulaire';
        etat.fermerBoite();
        await afficherAlerte(message,'validation',boutonRetour,null,terminerAttente);
      } else {
        // Ne pas conserver les mots après une tentative ni réutiliser le jeton consommé.
        mots.forEach(champ => {champ.value = ''; champ.type = 'password'; champ.setCustomValidity('');});
        afficherCode.checked = false;
        etat.phase = 'alerte';
        await afficherAlerte(message,'erreur',boutonRetour,null,terminerAttente);
        boite.hidden = false;
        etat.phase = 'formulaire';
        envoyer.disabled = true; fermer.disabled = false; annuler.disabled = false;
        etat.token = '';
        if (etat.widget !== null && window.turnstile) {
          try {
            etat.relances = 0;
            window.turnstile.reset(etat.widget);
            etat.surveillerProtection();
          } catch {messageErreur('Protection antirobot indisponible. Fermez puis réessayez.');}
        }
        mots[0].focus();
      }
    });
    historique.focus();
    return etat;
  }

  document.addEventListener('click',async event => {
    const bouton = event.target.closest('[data-lcdp-footer-verification], [popovertarget="lcdp-footer-verification-info"]');
    if (!bouton || bouton.getAttribute('popovertargetaction') === 'hide') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (actif) return;
    // Ancien popover : ne pas laisser deux dialogues ouverts.
    document.getElementById('lcdp-footer-verification-info')?.hidePopover?.();
    actif = {phase:'ouverture'};
    const attente = window.LCDP_chargement.afficher();
    // Le service antirobot démarre en parallèle : il ne bloque plus l'affichage ni la saisie.
    const protection = chargerTurnstile().then(api => ({api}), erreur => ({erreur}));
    let etat;
    try {
      etat = await creerFormulaire(bouton);
      actif = etat;
    } catch (erreur) {
      actif = null;
      await afficherAlerte(erreur.message || 'Vérification indisponible. Réessayez.','erreur',bouton,null,()=>window.LCDP_chargement.masquer(attente));
      return;
    }
    window.LCDP_chargement.masquer(attente);
    const {api,erreur:erreurProtection} = await protection;
    if (!etat.boite.isConnected || actif !== etat) return;
    if (erreurProtection) {
      etat.erreur.textContent = erreurProtection.message || 'Protection antirobot indisponible. Fermez puis réessayez.';
      etat.erreur.hidden = false;
      return;
    }
    etat.surveillerProtection = () => {
      clearTimeout(etat.delaiProtection);
      etat.delaiProtection = setTimeout(() => {
        if (!etat.boite.isConnected || etat.token || etat.phase !== 'formulaire') return;
        if (etat.relances < 1 && etat.widget !== null) {
          etat.relances++;
          api.reset(etat.widget);
          etat.surveillerProtection();
        } else {
          etat.envoyer.disabled = true;
          etat.erreur.textContent = 'La protection antirobot ne répond pas. Fermez puis réessayez.';
          etat.erreur.hidden = false;
        }
      },15000);
    };
    try {
      etat.widget = api.render(etat.challenge,{
        sitekey:CLE_PUBLIQUE,action:'verification',theme:'light',appearance:'interaction-only',
        retry:'auto','retry-interval':8000,
        size:window.innerWidth < 350 ? 'compact' : 'flexible',
        callback:token => {
          if (!etat.boite.isConnected || etat.phase !== 'formulaire') return;
          clearTimeout(etat.delaiProtection);
          etat.token = token;
          etat.envoyer.disabled = !token;
          etat.erreur.textContent = ''; etat.erreur.hidden = true;
        },
        'expired-callback':() => {
          etat.token = '';
          etat.envoyer.disabled = true;
          if (etat.phase === 'formulaire' && etat.boite.isConnected) {api.reset(etat.widget);etat.surveillerProtection();}
        },
        'timeout-callback':() => {
          etat.token = ''; etat.envoyer.disabled = true;
          etat.erreur.textContent = 'La protection antirobot a expiré. Fermez puis réessayez.';
          etat.erreur.hidden = false;
        },
        'error-callback':() => {
          etat.token = ''; etat.envoyer.disabled = true;
          etat.erreur.textContent = 'Protection antirobot indisponible. Fermez puis réessayez.';
          etat.erreur.hidden = false;
          return true;
        }
      });
      if (!etat.token) etat.surveillerProtection();
    } catch {
      etat.envoyer.disabled = true;
      etat.erreur.textContent = 'Protection antirobot indisponible. Fermez puis réessayez.';
      etat.erreur.hidden = false;
    }
  },true);
})();

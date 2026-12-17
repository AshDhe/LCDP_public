(() => {
  'use strict';
  const form = document.getElementById('formulaire-connexion-parc');
  if (!form) return;
  const email = document.getElementById('emailparc');
  const password = document.getElementById('mdpparc');
  const button = document.getElementById('bouton-valider-formulaire');
  const show = document.getElementById('afficher-mdp-parc');
  if (!email || !password || !button) return;

  const config = window.SITE_CONFIG || {};
  const endpoint = String(
    config.workerConnexionParcUrl ||
    config.WORKER_CONNEXION_PARC_URL ||
    'https://connexion-parc-api.lacleduparc.fr'
  ).replace(/\/+$/, '');
  const dest = typeof config.parcUrl === 'function'
    ? config.parcUrl('/ESPACE-PARC/accueil-parc.html')
    : String(config.parcBaseUrl || 'https://membre.lacleduparc.fr').replace(/\/+$/, '') + '/ESPACE-PARC/accueil-parc.html';
  const lost = document.getElementById('lien-mot-de-passe-oublie');
  if (lost) {
    lost.href = typeof config.parcUrl === 'function'
      ? config.parcUrl('/ESPACE-PARC/mdp-perdu-parc.html')
      : String(config.parcBaseUrl || 'https://membre.lacleduparc.fr').replace(/\/+$/, '') + '/ESPACE-PARC/mdp-perdu-parc.html';
  }
  show?.addEventListener('change', () => { password.type = show.checked ? 'text' : 'password'; });
  const slot = document.getElementById('lcdp-lightbox-slot');
  const objetUrl = path => typeof config.objetUrl === 'function'
    ? config.objetUrl(path)
    : String(config.objetBaseUrl || config.OBJET_BASE || 'https://lacleduparc.fr/OBJET').replace(/\/+$/, '') + path;

  async function message(t, information = false) {
    if (!slot) { window.alert(t); return; }
    let zone;
    const focusInitial = document.activeElement;
    try {
      for (const nom of ['lcdp-bouton-lien-picto.css', 'lcdp-boite-dialogue.css']) {
        const hrefCss = objetUrl('/CSSBASE/' + nom);
        if ([...document.querySelectorAll('link[rel="stylesheet"][href]')].some(lien => { const actuel = new URL(lien.href, document.baseURI); const cible = new URL(hrefCss, document.baseURI); return actuel.origin === cible.origin && (actuel.pathname === cible.pathname || actuel.pathname.endsWith('/lcdp-central-mobile-first.css')); })) continue;
        await new Promise((resolve, reject) => {
          const feuille = document.createElement('link');
          feuille.rel = 'stylesheet';
          feuille.href = hrefCss;
          feuille.onload = resolve;
          feuille.onerror = () => { feuille.remove(); reject(new Error('CSS indisponible : ' + nom)); };
          document.head.appendChild(feuille);
        });
      }
      const profil = information ? 'information' : 'erreur';
      const response = await fetch(objetUrl('/HTMLBASE/02-dialogue-reference-' + profil + '.html'), { cache: 'no-cache' });
      if (!response.ok) throw new Error('Dialogue ERREUR indisponible.');
      const template = document.createElement('template');
      template.innerHTML = (await response.text()).trim();
      zone = document.createElement('div');
      zone.append(template.content.cloneNode(true));
      slot.append(zone);
      const dialogue = zone.querySelector('[data-lcdp-dialogue-reference="' + profil + '"]');
      const titre = zone.querySelector('[data-lcdp-dialogue-titre]');
      const texte = zone.querySelector('[data-lcdp-dialogue-message]');
      const bouton = zone.querySelector('[data-lcdp-dialogue-action="' + (information ? 'compris' : 'fermer') + '"]');
      if (!dialogue || !titre || !texte || !bouton) throw new Error('Dialogue ERREUR incomplet.');
      titre.textContent = information ? 'Information' : 'Connexion impossible';
      texte.textContent = t;
      bouton.textContent = 'Fermer';
      await new Promise(resolve => {
        let fermee = false;
        const fermer = () => {
          if (fermee) return;
          fermee = true;
          document.removeEventListener('keydown', gererClavier);
          zone.remove();
          if (focusInitial?.isConnected && typeof focusInitial.focus === 'function') focusInitial.focus();
          resolve();
        };
        const gererClavier = event => {
          if (event.key === 'Escape') { event.preventDefault(); fermer(); }
        };
        bouton.addEventListener('click', fermer, { once: true });
        dialogue.addEventListener('click', event => { if (event.target === dialogue) fermer(); });
        document.addEventListener('keydown', gererClavier);
        dialogue.tabIndex=-1;dialogue.focus({preventScroll:true});
      });
    } catch (error) {
      zone?.remove();
      console.warn('Dialogue ERREUR connexion indisponible :', error);
      window.alert(t);
    }
  }

  async function choisirCompte(comptes) {
    if (!slot || !Array.isArray(comptes) || comptes.length < 2) throw Error('Sélection du compte indisponible.');
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (comptes.some(c => !uuid.test(c?.idresp || '') || typeof c.maitre !== 'boolean') ||
        new Set(comptes.map(c => c.idresp)).size !== comptes.length) throw Error('Liste des comptes invalide.');
    const focusInitial = document.activeElement;
    const charger = async chemin => {
      const r = await fetch(objetUrl(chemin), {cache:'no-cache', signal:AbortSignal.timeout(10000)});
      if (!r.ok) throw Error('Ressource de sélection indisponible.');
      const t = document.createElement('template');
      t.innerHTML = (await r.text()).trim();
      return t.content;
    };
    const [modele, carte] = await Promise.all([
      charger('/HTMLBASE/02-dialogue-reference-information.html'),
      charger('/HTMLBASE/04-card-membre.html')
    ]);
    const zone = document.createElement('div');
    zone.append(modele.cloneNode(true));
    const dialogue = zone.querySelector('[data-lcdp-dialogue-reference="information"]');
    const titre = zone.querySelector('[data-lcdp-dialogue-titre]');
    const texte = zone.querySelector('[data-lcdp-dialogue-message]');
    const annuler = zone.querySelector('[data-lcdp-dialogue-action="compris"]');
    if (!dialogue || !titre || !texte || !annuler) throw Error('Dialogue de sélection incomplet.');
    titre.textContent = 'Choisissez votre compte Parc';
    texte.textContent = 'Plusieurs comptes Parc correspondent à vos identifiants de connexion. Pour faciliter vos connexions, nous vous conseillons d’utiliser un mot de passe différent pour chacun de vos comptes Parc.';
    annuler.textContent = 'Annuler';
    const liste = document.createElement('ul');
    liste.className = 'lcdp-box-card-membre__liste-identite lcdp-box-formulaire__fields';
    liste.setAttribute('aria-label','Comptes Parc disponibles');
    for (const compte of comptes) {
      const fragment = carte.cloneNode(true);
      const item = fragment.querySelector('[data-lcdp-card-membre]');
      const identite = item?.querySelector('.lcdp-box-card-membre__identite');
      const nom = item?.querySelector('[data-lcdp-card-membre-nom]');
      const prenom = item?.querySelector('[data-lcdp-card-membre-prenom]');
      if (!item || !identite || !nom || !prenom) throw Error('Cartouche de compte incomplète.');
      nom.textContent = compte.maitre ? 'Mon compte Parc' : String(compte.nomresp || '').trim();
      prenom.textContent = compte.maitre ? '' : String(compte.prenomresp || '').trim();
      if (!nom.textContent && !prenom.textContent) nom.textContent = 'Responsable délégant';
      nom.hidden = !nom.textContent;
      prenom.hidden = !prenom.textContent;
      const statut = document.createElement('span');
      statut.textContent = compte.maitre ? 'Compte maître' : 'Compte délégué';
      identite.append(statut);
      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'lcdp-dialogue-ref__bouton lcdp-dialogue-ref__bouton--principal lcdp-button--compact lcdp-button--foret';
      action.textContent = 'Choisir';
      action.setAttribute('aria-label', 'Choisir : ' + [nom.textContent, prenom.textContent, statut.textContent].filter(Boolean).join(' '));
      action.dataset.idcompte = compte.idresp;
      item.append(action);
      liste.append(fragment);
    }
    texte.after(liste);
    slot.append(zone);
    return new Promise(resolve => {
      let termine = false;
      const fermer = choix => {
        if (termine) return;
        termine = true;
        document.removeEventListener('keydown', clavier);
        zone.remove();
        if (focusInitial?.isConnected) focusInitial.focus();
        resolve(choix);
      };
      const clavier = event => {
        if (event.key === 'Escape') {event.preventDefault(); fermer(null);}
        if (event.key === 'Tab') {
          const elements = [...dialogue.querySelectorAll('button:not([disabled])')];
          if (!elements.length) return;
          const i = elements.indexOf(document.activeElement);
          if (event.shiftKey && i <= 0) {event.preventDefault(); elements.at(-1).focus();}
          else if (!event.shiftKey && (i === elements.length - 1 || i < 0)) {event.preventDefault(); elements[0].focus();}
        }
      };
      liste.querySelectorAll('button[data-idcompte]').forEach(b => b.addEventListener('click', () => fermer(b.dataset.idcompte), {once:true}));
      annuler.addEventListener('click', () => fermer(null), {once:true});
      dialogue.addEventListener('click', event => {if (event.target === dialogue) fermer(null);});
      document.addEventListener('keydown', clavier);
      liste.querySelector('button').focus({preventScroll:true});
    });
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    const e = email.value.trim().toLowerCase(), pwd = password.value;
    if (!e || !pwd) {
      await message('Renseignez votre adresse e-mail et votre mot de passe.', true);
      return;
    }
    button.disabled = true;
    button.setAttribute('aria-label', 'Connexion en cours');
    button.setAttribute('aria-busy','true');
    button.classList.add('is-loading');
    try {
      const connecter = async idcompte => {
        button.classList.add('is-loading');
        button.setAttribute('aria-busy','true');
        const turnstileToken=await window.LCDP_jetonConnexion(endpoint,'parc',button);
        const r = await fetch(endpoint + '/login', {
          method:'POST', credentials:'include', cache:'no-store',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({email:e,password:pwd,...(idcompte ? {idcompte} : {}),...(turnstileToken ? {turnstileToken} : {})}),
          signal:AbortSignal.timeout(25000)
        });
        return {r,data:await r.json().catch(() => null)};
      };
      let {r,data} = await connecter(null);
      let selection = null;
      if (r.status === 409 && data?.choix_requis === true) {
        button.classList.remove('is-loading');
        button.setAttribute('aria-busy','false');
        selection = await choisirCompte(data.comptes);
        if (!selection) {password.value=''; return;}
        ({r,data} = await connecter(selection));
      }
      if (!r.ok || data?.success !== true) throw Object.assign(Error(data?.message || 'Connexion impossible.'), {information:Boolean(data && [400,401,403,409,410,422,429].includes(r.status))});
      if (selection && data.idresp !== selection) throw Error('Le compte sélectionné ne peut pas être confirmé.');

      const controle = await fetch(endpoint + '/session', {
        method: 'GET', credentials: 'include', cache: 'no-store',
        signal: AbortSignal.timeout(15000)
      });
      const etat = await controle.json().catch(() => null);
      if (!controle.ok || etat?.success !== true || etat?.connected === false || !(etat.idresp || etat.id) || ((selection || data.idresp) && (etat.idresp || etat.id) !== (selection || data.idresp))) {
        throw Error('La session ne peut pas être confirmée. Vérifiez les cookies puis réessayez.');
      }
      password.value = '';
      window.location.replace(window.LCDP_NAVIGATION_RETOUR?.destinationConnexion?.("parc",dest)||dest);
    } catch (err) {
      button.classList.remove('is-loading');
      button.setAttribute('aria-busy','false');
      await message(err.message || 'Connexion impossible.', err.information === true);
    } finally {
      button.classList.remove('is-loading');
      button.setAttribute('aria-busy','false');
      button.disabled = false;
      button.setAttribute('aria-label', 'Connexion');
    }
  });
  form.dataset.connexionInitialisee = 'true';
})();

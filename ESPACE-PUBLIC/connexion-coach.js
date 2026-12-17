(() => {
  'use strict';
  const form = document.getElementById('formulaire-connexion-coach');
  if (!form) return;
  const email = document.getElementById('emailcoach');
  const password = document.getElementById('mdpcoach');
  const button = document.getElementById('bouton-valider-formulaire');
  const show = document.getElementById('afficher-mdp-coach');
  if (!email || !password || !button) return;

  const config = window.SITE_CONFIG || {};
  const endpoint = String(
    config.workerConnexionCoachUrl ||
    config.WORKER_CONNEXION_COACH_URL ||
    'https://connexion-coach-api.lacleduparc.fr'
  ).replace(/\/+$/, '');
  const dest = typeof config.coachUrl === 'function'
    ? config.coachUrl('/ESPACE-COACH/accueil-coach.html')
    : String(config.coachBaseUrl || 'https://coach.lacleduparc.fr').replace(/\/+$/, '') + '/ESPACE-COACH/accueil-coach.html';
  const lost = document.getElementById('lien-mot-de-passe-oublie');
  if (lost) {
    lost.href = typeof config.coachUrl === 'function'
      ? config.coachUrl('/ESPACE-COACH/mdp-perdu-coach.html')
      : String(config.coachBaseUrl || 'https://coach.lacleduparc.fr').replace(/\/+$/, '') + '/ESPACE-COACH/mdp-perdu-coach.html';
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
      const turnstileToken=await window.LCDP_jetonConnexion(endpoint,'coach',button);
      const r = await fetch(endpoint + '/login', {
        method: 'POST', credentials: 'include', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: e, password: pwd, ...(turnstileToken ? {turnstileToken} : {}) })
      });
      const data = await r.json().catch(() => null);
      if (r.status===403 && data?.reason==="inscription_incomplete" && typeof data.nextUrl==="string") {
        const u=new URL(data.nextUrl);
        if(u.origin!=="https://lacleduparc.fr"||!/^\/ESPACE-PUBLIC\/(CODA|CODR|preparer-acces-parc)\.html$/.test(u.pathname)||u.searchParams.get("espace")!=="coach"||!u.hash)throw Error("Parcours de sécurisation indisponible.");
        password.value="";
        window.location.replace(u.href);
        return;
      }
      if (!r.ok || data?.success !== true) throw Object.assign(Error(data?.message || 'Connexion impossible.'), { information: Boolean(data && [400, 401, 403, 409, 410, 422, 429].includes(r.status)) });

      const controle = await fetch(endpoint + '/session', {
        method: 'GET', credentials: 'include', cache: 'no-store',
        signal: AbortSignal.timeout(15000)
      });
      const etat = await controle.json().catch(() => null);
      if (!controle.ok || etat?.success !== true || etat?.connected === false || !(etat.idcoach || etat.id)) {
        throw Error('La session ne peut pas être confirmée. Vérifiez les cookies puis réessayez.');
      }
      password.value = '';
      const source = new URLSearchParams(window.location.search).get("source");
      if (source === "inscription-terminee" || source === "mon-compte-coach") {
        const chemin = "/ESPACE-COACH/mes-informations-coach.html";
        const compte = typeof config.coachUrl === "function"
          ? config.coachUrl(chemin)
          : String(config.coachBaseUrl || "https://coach.lacleduparc.fr").replace(/\/+$/, "") + chemin;
        window.location.replace(compte);
        return;
      }
      window.location.replace(window.LCDP_NAVIGATION_RETOUR?.destinationConnexion?.("coach",dest)||dest);
    } catch (err) {
      button.classList.remove('is-loading');
      button.setAttribute('aria-busy','false');
      await message(err.message || 'Connexion impossible.', err.information === true);
      button.disabled = false;
      button.setAttribute('aria-label', 'Connexion');
    }
  });
  form.dataset.connexionInitialisee = 'true';
})();

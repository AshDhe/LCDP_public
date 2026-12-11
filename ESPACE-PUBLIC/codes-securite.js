(() => {
  "use strict";
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialiserCode);
  else initialiserCode();

  async function initialiserCode() {
    appliquerRoutesSite(document);
    const type = document.body.dataset.codeType;
    if(document.documentElement.dataset.lcdpEspace==="coach")document.querySelector('section[aria-label="Connexion au compte membre"]')?.setAttribute("aria-label","Connexion au compte coach");
    const flow = String(window.LCDP_SIGNUP_FLOW || "");
    delete window.LCDP_SIGNUP_FLOW;
    // La présentation est définie dans le HTML et ne dépend pas du jeton.
    let token = String(window.LCDP_CODE_TOKEN || "");
    delete window.LCDP_CODE_TOKEN;
    const form = document.getElementById("formulaire-code-securite");
    const bouton = document.getElementById("bouton-valider-code");
    const attente = document.getElementById("lcdp-attente-arrivee");
    const afficherAttente = (actif, texte = "Validation en cours…") => {
      attente.setAttribute("aria-label", texte);
      attente.hidden = !actif;
    };
    const saisie = [...document.querySelectorAll("[data-code-value]")];
    const confirmation = [...document.querySelectorAll("[data-code-confirmation]")];
    const endpoint = nettoyerBaseUrl(window.SITE_CONFIG?.workerMdptokenzTunnelUrl || window.SITE_CONFIG?.workerMdptokenzUrl || window.SITE_CONFIG?.WORKER_MDPTOKENZ_URL ||
      (typeof window.SITE_CONFIG?.apiUrl === "function" ? window.SITE_CONFIG.apiUrl("mdptokenz-api") : ""));
    let enCours = false, autorise = false, redirectionEnCours = false;
    // La casse visible (CSS) doit correspondre à la valeur envoyée au serveur.
    // Seules les lettres ASCII minuscules sont converties ; accents et autres caractères restent refusés.
    const normaliser = v => type === "codr" ? v.replace(/[a-z]/g, lettre => lettre.toUpperCase()) : v;
    const afficherCode = document.getElementById("afficher-code");
    const etat = actif => { [...saisie, ...confirmation, afficherCode, bouton].forEach(champ => { champ.disabled = !actif; }); };
    let operation = "creation";
    async function erreurSaisie(detail) {
      enCours=true;
      try { await afficherInformation("", detail, "information"); }
      finally { enCours=false; saisie[0].focus(); }
    }
    etat(false);
    afficherCode.addEventListener("change", event => {
      [...saisie,...confirmation].forEach(champ => { champ.type = event.target.checked ? "text" : "password"; });
    });
    for (const groupe of [saisie,confirmation]) groupe.forEach((champ,i) => {
      if (type === "coda") champ.addEventListener("input", () => {
        champ.value = champ.value.replace(/[^0-9]/g, "").slice(-1);
        if (champ.value && i < 3) groupe[i+1].focus();
      });
      if (type === "codr") champ.addEventListener("input", () => {
        champ.value = normaliser(champ.value);
      });
      champ.addEventListener("keydown", event => {
        if (event.key === "Backspace" && !champ.value && i > 0) groupe[i-1].focus();
      });
    });
    async function appeler(action, valeurs = {}) {
      const reponse = await fetch(endpoint, { method: "POST", credentials: "omit", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, type, token, ...(flow?{flow}:{}), ...valeurs }) });
      const resultat = await reponse.json().catch(() => null);
      if (!resultat) throw new Error("Le service est momentanément indisponible.");
      return { reponse, resultat };
    }
    if (!endpoint || !["coda","codr"].includes(type)) {
      await afficherInformation("", "Le service de sécurisation est indisponible. Réessayez.", "erreur"); return;
    }
    if (!/^[a-f0-9]{64}$/.test(token)) {
      await afficherInformation("", "Ouvrez cette page depuis le lien reçu par e-mail.", "information"); return;
    }
    afficherAttente(true, "Vérification de votre parcours…");
    try {
      if(flow) {
        const state=await appeler("flow-state");
        if(!state.reponse.ok||!state.resultat.success) {
          await afficherInformation("",state.resultat.message || "Reprenez votre parcours depuis le lien reçu par e-mail.", [400, 401, 403, 409, 410, 422, 429].includes(state.reponse.status) ? "information" : "erreur"); return;
        }
        if(state.resultat.stage!==type) { window.location.replace(state.resultat.nextUrl); redirectionEnCours = true; return; }
      }
      const { reponse, resultat } = await appeler("setup-status");
      if (!reponse.ok || !resultat.success) {
        await afficherInformation("", resultat.message || "Le lien n’est pas utilisable. Rouvrez le lien reçu par e-mail.", [400, 401, 403, 409, 410, 422, 429].includes(reponse.status) ? "information" : "erreur"); return;
      }
      operation = resultat.operation || "creation";
      // Un lien autonome valide conserve le même CSS ; seul son libellé change.
      if (!flow) {
        const nom = type === "coda" ? "CODA" : "CODR";
        const libelle = type === "coda" ? "code d’accès" : "code de récupération";
        document.querySelectorAll(".lcdp-step-progress, .lcdp-step-progress__badge").forEach(element => element.remove());
        const titre = document.querySelector(".lcdp-box-formulaire__title");
        const sousTitre = document.querySelector(".lcdp-box-formulaire__subtitle");
        const note = document.getElementById("note-creation-code");
        if (titre) titre.textContent = "Définir le " + libelle + " (" + nom + ")";
        if (sousTitre) sousTitre.textContent = "Finalisez la sécurité de votre compte";
        if (note) note.textContent = "Gardez ce code personnel et confidentiel.";
        bouton.querySelector("span").textContent = "Enregistrer";
        bouton.setAttribute("aria-label", "Enregistrer le " + nom);
        bouton.setAttribute("data-lcdp-tooltip", "Enregistrer le " + nom);
      }
      if (operation === "modification") {
        const titre=document.querySelector(".lcdp-box-formulaire__title");
        if (titre) titre.textContent=type==="coda"?"Modifier le code d’accès (CODA)":"Redéfinir le code de récupération (CODR)";
        const note=document.getElementById("note-creation-code");
        if (note) note.textContent="Gardez ce code personnel. Ce lien sert uniquement à la modification autorisée de votre "+(type==="coda"?"CODA.":"CODR.");
      }
      autorise = true; etat(true);
    } catch { await afficherInformation("", "La vérification est indisponible. Rouvrez le lien reçu par e-mail pour réessayer.", "erreur"); }
    finally { if (!redirectionEnCours) afficherAttente(false); }
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (enCours || !autorise) return;
      const valeurs = saisie.map(champ => normaliser(champ.value));
      const confirmations = confirmation.map(champ => normaliser(champ.value));
      const format = type === "coda" ? /^[0-9]$/ : /^[A-Z]{4}$/;
      const invalide = valeurs.findIndex(v => !format.test(v));
      if (invalide !== -1) { await erreurSaisie(type === "coda" ? "Saisissez les quatre chiffres." : "Mot " + (invalide + 1) + " : saisissez exactement quatre lettres de A à Z, sans accent."); return; }
      if (type === "codr") {
        const confirmationInvalide = confirmations.findIndex(v => !format.test(v));
        if (confirmationInvalide !== -1) { await erreurSaisie("Confirmation du mot " + (confirmationInvalide + 1) + " : saisissez exactement quatre lettres de A à Z, sans accent."); return; }
      }
      if (valeurs.some((v,i) => v !== confirmations[i])) { await erreurSaisie("La confirmation ne correspond pas. Vérifiez la saisie et l’ordre."); return; }
      if (valeurs.some(v => valeurs.filter(x => x === v).length > 2)) { await erreurSaisie(type === "coda" ? "Un même chiffre apparaît au maximum deux fois." : "Répétition d'un même mot autorisée une fois."); return; }
      if (type === "coda" && valeurs[0] === valeurs[2] && valeurs[1] === valeurs[3]) {
        await erreurSaisie("La même paire de chiffres ne peut pas être répétée."); return;
      }
      if (type === "coda" && valeurs.some((v,i) => i < 3 && Math.abs(Number(v) - Number(valeurs[i+1])) === 1)) {
        await erreurSaisie("Deux chiffres côte à côte ne doivent pas se suivre, dans un sens ou dans l’autre."); return;
      }
      enCours = true; etat(false); afficherAttente(true);
      try {
        const { reponse, resultat } = await appeler("setup-save", type === "coda" ? { coda: valeurs.join("") } : { mots: valeurs });
        if (!reponse.ok || !resultat.success) {
          await afficherInformation("",resultat.message || "Le code n’a pas pu être enregistré.",[400, 401, 403, 409, 410, 422, 429].includes(reponse.status) ? "information" : "erreur");
          if (![400,409,503].includes(reponse.status)) etat(true);
          else autorise = false;
          return;
        }
        if(flow && resultat.nextUrl) {
          token="";autorise=false;
          [...saisie,...confirmation].forEach(champ=>{champ.value="";});
          window.location.replace(resultat.nextUrl);
          redirectionEnCours = true;
          return;
        }
        token = ""; autorise = false;
        [...saisie,...confirmation].forEach(champ => { champ.value = ""; });
        const nom=type==="coda"?"CODA":"CODR";
        const texte=operation==="modification" ? "Votre "+nom+" est mis à jour. Vous pouvez vous reconnecter à votre compte." : "Votre " + nom + " est enregistré. Retrouvez les informations relatives à vos codes de sécurité depuis votre page Mon Compte dans l’application.";
        redirectionEnCours = true;
        await afficherInformation("",texte,"information",construireUrlPublique("/ESPACE-PUBLIC/hello.html"));
      } catch { autorise = false; await afficherInformation("","La réponse n’a pas pu être confirmée. Rouvrez le lien reçu par e-mail pour vérifier si le code a été enregistré.","erreur"); }
      finally { if (!redirectionEnCours) { enCours = false; afficherAttente(false); } }
    });
  }
  function appliquerRoutesSite(racine = document) {
    racine.querySelectorAll("[data-site-href]").forEach((element) => {
      element.setAttribute("href", construireUrlPublique(element.dataset.siteHref));
    });

    racine.querySelectorAll("[data-site-src]").forEach((element) => {
      element.setAttribute("src", construireUrlPublique(element.dataset.siteSrc));
    });

    racine.querySelectorAll("a[href^='/']").forEach((element) => {
      element.setAttribute("href", construireUrlPublique(element.getAttribute("href")));
    });

    racine.querySelectorAll("img[src^='/']").forEach((element) => {
      element.setAttribute("src", construireUrlPublique(element.getAttribute("src")));
    });
  }


  async function afficherInformation(titre, message, type = "information", redirectUrl = null) {
    const slot = document.getElementById("lcdp-lightbox-slot");
    const attenteTunnel = document.getElementById("lcdp-attente-arrivee");
    const masquerAttente = () => { if (attenteTunnel) attenteTunnel.hidden = true; };

    if (!slot) {
      masquerAttente();
      alert(message || titre);

      if (redirectUrl) {
        window.location.href = redirectUrl;
      }

      return;
    }

    slot.innerHTML = "";

    try {
      const information = type === "information";
      const fragment = await chargerFragmentObjet(information
        ? "/HTMLBASE/02-dialogue-reference-information.html"
        : "/HTMLBASE/02-dialogue-reference-erreur.html");
      slot.appendChild(fragment);

      const alerte = slot.querySelector(information
        ? '[data-lcdp-dialogue-reference="information"]'
        : '[data-lcdp-dialogue-reference="erreur"]');
      const messageElement = slot.querySelector("[data-lcdp-dialogue-message]");
      const titreElement = slot.querySelector("[data-lcdp-dialogue-titre]");
      const boutonOk = slot.querySelector(information
        ? '[data-lcdp-dialogue-action="compris"]'
        : '[data-lcdp-dialogue-action="fermer"]');

      if (!alerte || !messageElement || !titreElement || !boutonOk) {
        throw new Error("Structure du dialogue incomplète.");
      }

      titreElement.textContent = titre || (information ? "Information" : "Erreur");
      messageElement.textContent = message || "";
      boutonOk.textContent = "Fermer";
      masquerAttente();

      await new Promise((resolve) => {
        const fermer = () => {
          slot.innerHTML = "";
          resolve();
        };

        boutonOk.addEventListener("click", () => {
          if (redirectUrl) {
            if (attenteTunnel) {
              attenteTunnel.setAttribute("aria-label", "Ouverture de la page…");
              attenteTunnel.hidden = false;
            }
          }
          fermer();
        }, { once: true });

      });

      if (redirectUrl) {
        window.location.href = redirectUrl;
      }

    } catch (error) {
      console.error("Erreur alerte V3 :", error);
      masquerAttente();
      alert(message || titre);

      if (redirectUrl) {
        window.location.href = redirectUrl;
      }
    }
  }

  async function chargerFragmentObjet(chemin) {
    const reponse = await fetch(construireUrlObjet(chemin), {
      method: "GET",
      credentials: "same-origin",
      cache: "force-cache"
    });

    if (!reponse.ok) {
      throw new Error("Fragment objet introuvable : " + chemin);
    }

    const html = await reponse.text();
    const template = document.createElement("template");
    template.innerHTML = html.trim();

    return template.content.cloneNode(true);
  }

  function construireUrlObjet(chemin) {
    const valeur = String(chemin || "");

    if (urlTechniqueOuAbsolue(valeur)) {
      return valeur;
    }

    const config = window.SITE_CONFIG || {};

    if (typeof config.objetUrl === "function") {
      return config.objetUrl(valeur);
    }

    const objetBaseUrl = nettoyerBaseUrl(
      config.objetBaseUrl ||
      config.OBJET_BASE ||
      ""
    );

    if (objetBaseUrl) {
      return joindreBaseEtChemin(objetBaseUrl, valeur.replace(/^\/?OBJET\//, ""));
    }

    return construireUrlPublique("/OBJET/" + valeur.replace(/^\/+/, "").replace(/^BOX\//, "BOX/"));
  }

  function construireUrlPublique(chemin) {
    const valeur = String(chemin || "");

    if (urlTechniqueOuAbsolue(valeur)) {
      return valeur;
    }

    const config = window.SITE_CONFIG || {};

    if (typeof config.publicUrl === "function") {
      return config.publicUrl(valeur);
    }

    const publicBaseUrl = nettoyerBaseUrl(
      config.publicBaseUrl ||
      config.PUBLIC_BASE ||
      window.SITE_BASE ||
      ""
    );

    if (publicBaseUrl) {
      return joindreBaseEtChemin(publicBaseUrl, valeur);
    }

    return valeur.startsWith("/") ? ".." + valeur : valeur;
  }

  function construireUrlMembre(chemin) {
    const valeur = String(chemin || "");

    if (urlTechniqueOuAbsolue(valeur)) {
      return valeur;
    }

    const config = window.SITE_CONFIG || {};

    if (typeof config.membreUrl === "function") {
      return config.membreUrl(valeur);
    }

    const membreBaseUrl = nettoyerBaseUrl(
      config.membreBaseUrl ||
      config.MEMBRE_BASE ||
      ""
    );

    if (membreBaseUrl) {
      return joindreBaseEtChemin(membreBaseUrl, valeur);
    }

    return valeur.startsWith("/") ? valeur : "/" + valeur;
  }

  function joindreBaseEtChemin(baseUrl, chemin) {
    const base = nettoyerBaseUrl(baseUrl);
    const cheminNettoye = "/" + String(chemin || "").replace(/^\/+/, "");

    if (!base) {
      return cheminNettoye;
    }

    return base + cheminNettoye;
  }

  function nettoyerBaseUrl(value) {
    return String(value || "").replace(/\/+$/, "");
  }

  function urlTechniqueOuAbsolue(value) {
    return (
      !value ||
      value.startsWith("#") ||
      value.startsWith("mailto:") ||
      value.startsWith("tel:") ||
      value.startsWith("http://") ||
      value.startsWith("https://") ||
      value.startsWith("data:")
    );
  }

})();
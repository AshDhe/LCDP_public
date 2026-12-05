(() => {
  "use strict";

  const FORMULAIRE_INSCRIPTION_MEMBRE_CONFIG = {
    id: "formulaire-inscription-membre",
    ariaLabel: "Formulaire d'inscription membre invité",
    titre: "Membre invité",
    sousTitre: "Inscription au club",
    sousTitreClasse: "lcdp-box-formulaire__subtitle--accent",
    introHtml: `
      <p>
        Être membre invité du club est gratuit. Inscrivez-vous pour voir les parcs et être invité(e) par les membres abonnés.
      </p>
    `,
    champs: [
      {
        type: "text",
        id: "nommembre",
        name: "nommembre",
        label: "NOM",
        required: true,
        placeholder: "Votre NOM * en majuscule",
        autocomplete: "family-name",
        description: ""
      },
      {
        type: "text",
        id: "prenommembre",
        name: "prenommembre",
        label: "Prénom",
        required: true,
        placeholder: "Votre Prénom *",
        autocomplete: "given-name",
        description: ""
      },
      {
        type: "text",
        id: "dptmtmembre",
        name: "dptmtmembre",
        label: "Département de référence",
        required: true,
        placeholder: "Ex. : 08 - Modifiable plus tard",
        inputmode: "text",
        autocomplete: "off",
        description: ""
      },
      {
        type: "email",
        id: "emailmembre",
        name: "emailmembre",
        label: "Votre adresse e-mail personnelle",
        required: true,
        placeholder: "Votre adresse e-mail personnelle *",
        autocomplete: "email",
        autocapitalize: "none",
        spellcheck: "false",
        description: "C'est l'identifiant de connexion pour l'application. Modifiable par la suite."
      },
      {
        type: "checkbox",
        id: "unikuser",
        name: "unikuser",
        label: "",
        checkboxLabel: "Je confirme être l'unique utilisateur de l'adresse e-mail.",
        required: true,
        description: ""
      },
      {
        type: "email",
        id: "emailparrain",
        name: "emailparrain",
        label: "Êtes-vous invité(e) par un membre ?",
        required: false,
        placeholder: "E-mail du membre qui vous invite",
        autocomplete: "email",
        autocapitalize: "none",
        spellcheck: "false",
        description: ""
      },
      {
        type: "checkbox",
        id: "regleclub_v1",
        name: "regleclub_v1",
        label: "Règlement du club",
        checkboxLabel: "J'accepte le règlement du club. Cette acceptation est obligatoire.",
        checkboxParts: ["J'accepte le ", { text: "règlement du club", href: "/ESPACE-PUBLIC/reglement-club.html" }, ". Cette acceptation est obligatoire."],
        required: true,
        descriptionHtml: ``
      },
      {
        type: "checkbox",
        id: "regleapp_v1",
        name: "regleapp_v1",
        label: "Règlement de l’application",
        checkboxLabel: "J'accepte le règlement de l'application. Cette acceptation est obligatoire.",
        checkboxParts: ["J'accepte le ", { text: "règlement de l'application", href: "/ESPACE-PUBLIC/reglement-app.html" }, ". Cette acceptation est obligatoire."],
        required: true,
        descriptionHtml: ``
      }
    ],
    bouton: {
      id: "bouton-envoyer-inscription",
      type: "button",
      label: "Inscription",
      style: "lcdp-button-primary lcdp-button--haut-etroit"
    },
    noteHtml: `
      <span class="lcdp-box-champ-formulaire__required">*</span> Votre réponse nécessaire.<br>
      Ce formulaire est soumis au règlement du club<br>
      et au règlement de l'application.
    `
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialiserPage);
  } else {
    initialiserPage();
  }

  async function initialiserPage() {
    if (typeof window.LCDP_creerFormulaire !== "function") {
      console.error("Objet formulaire V3 introuvable.");
      await afficherAlerte("Le composant formulaire est introuvable.");
      return;
    }

    await window.LCDP_creerFormulaire(
      "lcdp-formulaire-inscription-slot",
      FORMULAIRE_INSCRIPTION_MEMBRE_CONFIG
    );

    masquerLibellesRedondants();
    associerConfirmationEmail();
    appliquerVarianteSousTitreFormulaireInscription();
    await initialiserFormulaireInscriptionMembre();
  }

  function masquerLibellesRedondants() {
    for (const id of ["nommembre", "prenommembre", "emailmembre", "regleclub_v1", "regleapp_v1"]) {
      const input = document.getElementById(id);
      const zone = input?.closest(".lcdp-box-champ-formulaire")?.querySelector("[data-lcdp-champ-label-zone]");
      if (!zone) continue;
      if (input.type !== "checkbox") {
        const label = zone.querySelector("label");
        if (label) input.setAttribute("aria-label", label.textContent.replace(/\s*\*\s*$/, "").trim());
        input.setAttribute("aria-required", "true");
      }
      zone.hidden = true;
    }
  }

  // La confirmation appartient au champ e-mail : pas de bloc ni de titre séparé.
  function associerConfirmationEmail() {
    const email = document.getElementById("emailmembre");
    const caseUnique = document.getElementById("unikuser");
    const blocEmail = email?.closest(".lcdp-box-champ-formulaire");
    const blocCase = caseUnique?.closest(".lcdp-box-champ-formulaire");
    const ligneCase = caseUnique?.closest(".lcdp-box-champ-formulaire__checkbox-line");
    const controleEmail = blocEmail?.querySelector("[data-lcdp-champ-control]");
    if (!controleEmail || !blocCase || !ligneCase || blocCase === blocEmail) return;

    controleEmail.appendChild(ligneCase);
    blocCase.remove();
  }

  function appliquerVarianteSousTitreFormulaireInscription() {
    const sousTitre = document.querySelector(
      "#formulaire-inscription-membre .lcdp-box-formulaire__subtitle"
    );

    if (sousTitre) {
      sousTitre.classList.add("lcdp-box-formulaire__subtitle--accent");
    }
  }

  async function initialiserFormulaireInscriptionMembre() {
    const racineFormulaire = document.getElementById("formulaire-inscription-membre");
    const form = obtenirElementFormulaireInscription(racineFormulaire);
    const submitButton = document.getElementById("bouton-envoyer-inscription");

    const redirectUrl = construireUrlPublique(
      "/index.html?source=formulaire-inscription-membre"
    );

    let turnstileToken="";
    let widgetId=null;
    let envoiEnCours = false;
    let libelleBoutonInitial = "Inscription";
    let invitation = null;
    let publications = null;

    if (!racineFormulaire || !form) {
      console.error("Formulaire introuvable.");
      afficherAlerte(
        "Le formulaire est introuvable. Veuillez réessayer plus tard."
      );
      return;
    }

    if (!submitButton) {
      console.error("Bouton d'envoi introuvable.");
      afficherAlerte(
        "Le bouton d'envoi est introuvable. Veuillez réessayer plus tard."
      );
      return;
    }

    form.noValidate = true;
    form.setAttribute("novalidate", "novalidate");
    libelleBoutonInitial = submitButton.textContent || libelleBoutonInitial;

    form.addEventListener("submit", envoyerFormulaire);
    submitButton.addEventListener("click", envoyerFormulaire);
    function mettreBoutonEnAttente(libelle = "Vérification de sécurité en cours") {
      submitButton.type = "button";
      submitButton.disabled = false;
      submitButton.setAttribute("aria-busy", "true");
      submitButton.setAttribute("aria-label", libelle);
    }

    function terminerAttenteBouton(disponible) {
      submitButton.removeAttribute("aria-busy");
      submitButton.removeAttribute("aria-label");
      submitButton.textContent = libelleBoutonInitial;
      submitButton.type = disponible ? "submit" : "button";
      submitButton.disabled = !disponible;
    }

    mettreBoutonEnAttente();
    try {
      invitation = await preparerInscriptionInvitee(form);
      const url=obtenirWorkerInscriptionMembreUrl();
      if(!url)throw new Error("Service non configuré.");
      const response=await fetch(url,{credentials:"omit",cache:"no-store"});
      const configuration=await response.json();
      if(!response.ok||!configuration.sitekey)throw new Error("Protection indisponible.");
      // Compatibilité durant le déploiement du Worker : seules les versions effectivement
      // fournies par le serveur peuvent être enregistrées comme acceptées.
      if (configuration.publications !== undefined) {
        const refs=configuration.publications;
        if(!Array.isArray(refs)||refs.length!==2)throw Error("Les règlements sont indisponibles.");
        publications={};
        for(const [doc,champ] of [["reglement-app","regleapp_v1"],["reglement-club","regleclub_v1"]]){
          const p=refs.find(x=>x.document===doc);
          if(!p||!String(p.version||"").trim()||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.idpublication||""))throw Error("Référence du règlement indisponible.");
          const input=form.querySelector("#"+champ);
          const lien=input?.closest(".lcdp-box-champ-formulaire__checkbox-line")?.querySelector("a");
          if(!input||!lien)throw Error("Lien du règlement indisponible.");
          input.checked=false;
          lien.href=url+"/reglement-publication?id="+encodeURIComponent(p.idpublication);
          lien.textContent += " ("+String(p.version).trim().replace(/^version\s+/i,"V.")+")";
          publications[doc]=p.idpublication;
        }
      }
      await chargerTurnstile();
      const emplacement=document.createElement("div");
      emplacement.setAttribute("aria-label","Protection du formulaire");
      submitButton.parentNode.insertBefore(emplacement,submitButton);
      widgetId=window.turnstile.render(emplacement,{sitekey:configuration.sitekey,action:"inscription-membre",appearance:"interaction-only",
        callback(token){turnstileToken=token;if(!envoiEnCours)terminerAttenteBouton(Boolean(token));},
        "expired-callback"(){turnstileToken="";if(!envoiEnCours)mettreBoutonEnAttente();},
        "error-callback"(){turnstileToken="";if(!envoiEnCours)terminerAttenteBouton(false);}
      });
    } catch (erreur) {
      terminerAttenteBouton(false);
      await afficherAlerte(erreur?.message || "La protection du formulaire est indisponible. Rechargez la page pour réessayer.");
    }
    function renouvelerProtection(){
      envoiEnCours=false;turnstileToken="";mettreBoutonEnAttente();
      if(widgetId!==null)window.turnstile.reset(widgetId);
    }

    async function envoyerFormulaire(event) {
      if (event) {
        event.preventDefault();
        event.stopPropagation();
      }

      if (envoiEnCours || submitButton.disabled || submitButton.type !== "submit") return;

      if(!turnstileToken)return;
      const erreur = verifierFormulaire(form);

      if (erreur) {
        await afficherAlerte(erreur, "", "saisie");
        return;
      }

      const workerUrl = obtenirWorkerInscriptionMembreUrl();

      if (!workerUrl) {
        await afficherAlerte(
          "L’adresse du service d'inscription membre n’est pas configurée."
        );
        return;
      }

      envoiEnCours = true;
      mettreBoutonEnAttente("Envoi en cours");

      const data = {...lireDonneesFormulaire(form),turnstileToken};
      if(publications) {
        data.publication_app=publications["reglement-app"];
        data.publication_club=publications["reglement-club"];
      }
      if (invitation) data.invitationToken = invitation.token;

      try {
        const response = await fetch(workerUrl, {
          method: "POST",
          credentials: "omit",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(data)
        });

        const result = await response.json().catch(() => null);

        if (!response.ok || !result || result.success !== true) {
          const messageErreur = result?.erreurs
            ? result.erreurs[0]
            : result?.message || "Erreur lors de l’envoi du formulaire.";

          await afficherAlerte(expliciterErreurIdentite(messageErreur, data), "", profilRefusInscription(response.status, result));

          if(result?.reason==="reglements_modifies") {
            // Aucun consentement n'est reporté vers une version nouvelle.
            for(const id of ["regleapp_v1","regleclub_v1"]){const c=form.querySelector("#"+id);if(c)c.checked=false;}
            window.location.reload();
            return;
          }
          renouvelerProtection();
          return;
        }

        form.reset();

        await afficherAlerte(
          result.message || "Consultez votre messagerie pour poursuivre votre inscription.",
          redirectUrl,
          "information"
        );
      } catch (error) {
        console.error("Erreur formulaire inscription membre :", error);

        await afficherAlerte(
          "Il n'est pas possible d'envoyer le formulaire pour le moment."
        );

        renouvelerProtection();
      }
    }
  }

  // L'adresse de l'invité vient du Worker, jamais du texte transmis dans le lien.
  async function preparerInscriptionInvitee(form) {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const token = params.get("invitation");
    if (!token) return null;
    const service = params.get("service") || "";
    if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))
      throw new Error("Lien d'invitation invalide.");
    let origin;
    try {
      const url = new URL(service);
      if (url.protocol !== "https:" || !url.hostname.endsWith(".lacleduparc.fr") ||
          url.username || url.password || url.pathname !== "/" || url.search || url.hash)
        throw new Error("Service invalide.");
      origin = url.origin;
    } catch { throw new Error("Service d'invitation invalide."); }
    const response = await fetch(origin + "/invitation/inscription/contexte?token=" + encodeURIComponent(token),
      { method:"GET", credentials:"omit", cache:"no-store", referrerPolicy:"no-referrer" });
    const result = await response.json().catch(() => null);
    if (!response.ok || result?.success !== true || !result.emailmembre)
      throw new Error("Le lien d'invitation est invalide ou expiré.");
    const email = form.querySelector('[name="emailmembre"]');
    if (!email) throw new Error("Champ e-mail introuvable.");
    email.value = String(result.emailmembre).trim().toLowerCase();
    email.readOnly = true;
    email.setAttribute("aria-readonly", "true");
    return { token };
  }

  function obtenirWorkerInscriptionMembreUrl() {
    return nettoyerBaseUrl(
      window.SITE_CONFIG?.workerFormInscriptionMembreUrl ||
      window.SITE_CONFIG?.WORKER_FORM_INSCRIPTION_MEMBRE_URL ||
      ""
    );
  }

  function obtenirElementFormulaireInscription(racineFormulaire) {
    if (!racineFormulaire) {
      return null;
    }

    if (racineFormulaire.tagName && racineFormulaire.tagName.toUpperCase() === "FORM") {
      return racineFormulaire;
    }

    return racineFormulaire.querySelector ? racineFormulaire.querySelector("form") : null;
  }

  function lireDonneesFormulaire(form) {
    return {
      nommembre: getValue(form, "nommembre"),
      prenommembre: getValue(form, "prenommembre"),
      dptmtmembre: getValue(form, "dptmtmembre"),
      emailmembre: getValue(form, "emailmembre"),
      emailparrain: getValue(form, "emailparrain"),
      unikuser: getChecked(form, "unikuser"),
      regleclub_v1: getChecked(form, "regleclub_v1"),
      regleapp_v1: getChecked(form, "regleapp_v1")
    };
  }

  function getValue(form, name) {
    const field = form.querySelector(`[name="${name}"]`);
    return field ? field.value.trim() : "";
  }

  function getChecked(form, name) {
    const field = form.querySelector(`[name="${name}"]`);
    return field ? field.checked : false;
  }

  function verifierFormulaire(form) {
    const nommembre = getValue(form, "nommembre");
    const prenommembre = getValue(form, "prenommembre");
    const dptmtmembre = getValue(form, "dptmtmembre");
    const emailmembre = getValue(form, "emailmembre");
    const emailparrain = getValue(form, "emailparrain");
    const emailmembreNormalise = normaliserEmailPourComparaison(emailmembre);
    const emailparrainNormalise = normaliserEmailPourComparaison(emailparrain);

    const unikuser = form.querySelector("#unikuser");
    const regleclub = form.querySelector("#regleclub_v1");
    const regleapp = form.querySelector("#regleapp_v1");

    const erreurNom = erreurIdentite(nommembre, "nom");
    if (erreurNom) return erreurNom;

    const erreurPrenom = erreurIdentite(prenommembre, "prénom");
    if (erreurPrenom) return erreurPrenom;

    if (!dptmtmembre) {
      return "Un département est nécessaire.";
    }

    if (!/^(?:0[1-9]|1[0-9]|2[1-9]|[3-8][0-9]|9[0-5]|2A|2B|97[1-6])$/i.test(dptmtmembre)) {
      return "Le numéro de département n'est pas valide.";
    }

    if (!emailmembreNormalise) {
      return "Votre adresse e-mail est obligatoire.";
    }

    if (!isValidEmail(emailmembreNormalise)) {
      return "Votre adresse e-mail n'est pas valide.";
    }

    if (emailparrainNormalise && !isValidEmail(emailparrainNormalise)) {
      return "L’adresse e-mail du membre qui vous invite n'est pas valide.";
    }

    if (emailparrainNormalise && emailmembreNormalise === emailparrainNormalise) {
      return "L’adresse e-mail du membre qui vous invite doit être différente de votre adresse e-mail.";
    }

    if (!unikuser || unikuser.checked !== true) {
      return "Vous devez confirmer être l'unique utilisateur de l'adresse e-mail.";
    }

    if (!regleclub || regleclub.checked !== true) {
      return "Le règlement du club doit être accepté.";
    }

    if (!regleapp || regleapp.checked !== true) {
      return "Le règlement de l’application doit être accepté.";
    }

    return "";
  }

  function normaliserEmailPourComparaison(email) {
    return String(email || "").trim().toLowerCase();
  }

  function nomValide(value){return value.length>0&&value.length<=120&&/^[\p{L}\p{M}][\p{L}\p{M} .’'\-]*$/u.test(value.normalize("NFC"));}
  function erreurIdentite(value, champ) {
    if (!value) return "Renseignez votre " + champ + ".";
    if (value.length > 120) return "Votre " + champ + " ne doit pas dépasser 120 caractères.";
    if (/\p{N}/u.test(value)) return "Votre " + champ + " ne doit pas contenir de chiffres.";
    if (!nomValide(value)) return "Votre " + champ + " doit commencer par une lettre et ne contenir que des lettres, des espaces, des apostrophes, des points ou des traits d’union.";
    return "";
  }

  function expliciterErreurIdentite(message, data) {
    if (/^Vérifiez (?:votre|le) (nom|prénom) \(120 caractères maximum\)\.$/u.test(message)) {
      const champ = message.includes("prénom") ? "prénom" : "nom";
      const valeur = champ === "prénom" ? data.prenommembre : data.nommembre;
      return erreurIdentite(valeur, champ) || "Vérifiez votre " + champ + " : 120 caractères maximum, sans chiffre ni caractère non autorisé.";
    }
    return message;
  }

  async function chargerTurnstile(){
    if(window.turnstile)return;
    const existant=document.querySelector('script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]');
    if(existant){
      await new Promise((resolve,reject)=>{let essais=0;const timer=setInterval(()=>{if(window.turnstile){clearInterval(timer);resolve();}else if(++essais>=200){clearInterval(timer);reject(new Error("Protection indisponible."));}},100);});return;
    }
    await new Promise((resolve,reject)=>{const script=document.createElement("script");script.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";script.onload=resolve;script.onerror=reject;document.head.appendChild(script);});
    if(!window.turnstile)throw new Error("Protection indisponible.");
  }
  function isValidEmail(email) {
    return String(email||"").length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
  }

  function profilRefusInscription(statut, result) {
    return ((statut === 400 || statut === 422) && Array.isArray(result?.erreurs) && result.erreurs.length > 0)
      || (statut >= 400 && statut < 500 && result?.reason === "reglements_modifies")
      || statut === 429 ? "saisie" : null;
  }

  async function afficherAlerte(message, redirectUrl = "", profil = null) {
    const slot = document.getElementById("lcdp-lightbox-slot");
    const alerteObligatoire = Boolean(redirectUrl);
    const texteMessage = message || "";

    if (!slot || typeof window.LCDP_chargerFragmentObjet !== "function") {
      alert(texteMessage);

      if (redirectUrl) {
        window.location.href = redirectUrl;
      }

      return;
    }

    slot.innerHTML = "";

    try {
      const inscriptionEnregistree = profil === "information";
      const information = inscriptionEnregistree || profil === "saisie";
      const fragment = await window.LCDP_chargerFragmentObjet(information
        ? "/HTMLBASE/02-dialogue-reference-information.html"
        : "/HTMLBASE/02-dialogue-reference-erreur.html");
      slot.appendChild(fragment);

      const alerte = slot.querySelector(information
        ? '[data-lcdp-dialogue-reference="information"]'
        : '[data-lcdp-dialogue-reference="erreur"]');
      const messageElement = slot.querySelector("[data-lcdp-dialogue-message]");
      const titre = slot.querySelector("[data-lcdp-dialogue-titre]");
      const boutonOk = slot.querySelector(information
        ? '[data-lcdp-dialogue-action="compris"]'
        : '[data-lcdp-dialogue-action="fermer"]');

      if (!alerte || !messageElement || !titre || !boutonOk) {
        throw new Error("Structure du dialogue incomplète.");
      }

      titre.textContent = inscriptionEnregistree ? "Inscription enregistrée" : information ? "Information" : "Erreur";
      messageElement.textContent = texteMessage;
      boutonOk.textContent = inscriptionEnregistree ? "Continuer" : "Fermer";

      await new Promise((resolve) => {
        let termine = false;
        const fermer = () => {
          if (termine) return;
          termine = true;
          document.removeEventListener("keydown", gererClavier);
          slot.replaceChildren();
          resolve();
        };
        const gererClavier = event => {
          if (!alerteObligatoire && event.key === "Escape") {
            event.preventDefault();
            fermer();
          }
        };
        boutonOk.addEventListener("click", fermer, { once: true });
        if (!alerteObligatoire) {
          alerte.addEventListener("click", event => {
            if (event.target === alerte) fermer();
          }, { once: true });
          document.addEventListener("keydown", gererClavier);
        }
        { const boiteFocus = boutonOk?.closest('[data-lcdp-dialogue-reference], dialog, [role="dialog"], [role="alertdialog"], .lcdp-dialogue-ref'); if (boiteFocus) { const cibleFocus = boiteFocus.querySelector('[data-lcdp-dialogue-titre], h1, h2, h3') || boiteFocus; cibleFocus.tabIndex = -1; cibleFocus.focus({ preventScroll: true }); } }
      });

      if (redirectUrl) {
        window.location.href = redirectUrl;
      }
    } catch (error) {
      console.error("Erreur alerte V3 :", error);

      alert(texteMessage);

      if (redirectUrl) {
        window.location.href = redirectUrl;
      }
    }
  }

  function construireUrlPublique(chemin) {
    if (typeof window.LCDP_construireUrlSite === "function") {
      return window.LCDP_construireUrlSite(chemin);
    }

    const valeur = String(chemin || "");

    if (
      valeur.startsWith("#") ||
      valeur.startsWith("mailto:") ||
      valeur.startsWith("tel:") ||
      valeur.startsWith("http://") ||
      valeur.startsWith("https://")
    ) {
      return valeur;
    }

    const publicBaseUrl = nettoyerBaseUrl(
      window.SITE_CONFIG?.publicBaseUrl ||
      window.SITE_CONFIG?.PUBLIC_BASE ||
      window.SITE_BASE ||
      ""
    );

    if (publicBaseUrl) {
      return joindreBaseEtChemin(publicBaseUrl, valeur);
    }

    return valeur.startsWith("/") ? ".." + valeur : valeur;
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
})();

(() => {
  "use strict";
  if (window.LCDP_CONTACT_INFO) return;

  const contenu = Object.freeze({
    verification: {
      titre: "Vérification",
      texte: "Écrivez à l’administrateur depuis votre messagerie personnelle en lui indiquant l’email associé à votre compte membre dans l’application.",
      email: "verification@lacleduparc.fr"
    }
  });

  // Présentation assurée par lcdp-central-mobile-first.css.

  function element(tag, classe, texte) {
    const node = document.createElement(tag);
    if (classe) node.className = classe;
    if (texte) node.textContent = texte;
    return node;
  }

  let juridiqueEnCours = false;
  function urlObjet(chemin) {
    const configuration = window.SITE_CONFIG || {};
    const base = String(configuration.objetBaseUrl || configuration.OBJET_BASE || "https://lacleduparc.fr/OBJET").replace(/\/+$/, "");
    return typeof configuration.objetUrl === "function" ? configuration.objetUrl(chemin) : base + chemin;
  }
  async function chargerObjet(chemin, fonction) {
    if (typeof window[fonction] === "function") return;
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = urlObjet(chemin);
      const delai = setTimeout(() => { script.remove(); reject(new Error("Formulaire indisponible.")); }, 15000);
      script.onload = () => { clearTimeout(delai); typeof window[fonction] === "function" ? resolve() : reject(new Error("Objet incomplet.")); };
      script.onerror = () => { clearTimeout(delai); script.remove(); reject(new Error("Formulaire indisponible.")); };
      document.head.appendChild(script);
    });
  }
  async function ouvrirJuridique() {
    if (juridiqueEnCours) return;
    const precedent = document.activeElement;
    const wrapper = precedent?.closest(".lcdp-app-wrapper") || document.querySelector(".lcdp-app-wrapper");
    const original = wrapper?.querySelector(":scope > .lcdp-site-main, :scope > .public-home__main");
    if (!original) throw new Error("Page juridique indisponible.");
    juridiqueEnCours = true;
    const main = element("main", "lcdp-site-main");
    main.innerHTML = `<section class="lcdp-page-section" aria-label="Domaine juridique">
      <div class="lcdp-page-container"><div class="lcdp-page-content lcdp-stack-large">
        <div class="lcdp-editorial-page-heading">
          <a class="lcdp-editorial-back-link" href="#" data-lcdp-juridique-retour><svg aria-hidden="true" focusable="false" viewBox="0 0 24 24"><path d="m15 19-7-7 7-7"></path></svg> <span>Retour à la page précédente</span></a>
        </div>
        <h1 class="lcdp-title-page-center" tabindex="-1">Domaine juridique</h1>
        <div class="lcdp-box-formulaire__note" role="status" data-lcdp-juridique-statut>Chargement du formulaire…</div>
        <div data-lcdp-juridique-formulaire></div>
      </div></div>
    </section>`;
    const slot = main.querySelector("[data-lcdp-juridique-formulaire]");
    const statut = main.querySelector("[data-lcdp-juridique-statut]");
    const sans = wrapper.classList.contains("lcdp-app-wriper--sans");
    const scroll = original.scrollTop;
    let ferme = false;
    let form;
    main.querySelector("[data-lcdp-juridique-retour]").addEventListener("click", event => {
      event.preventDefault();
      if (form?.getAttribute("aria-busy") === "true") return;
      ferme = true;
      form?.dispatchEvent(new Event("lcdp:fermer-formulaire"));
      main.replaceWith(original);
      if (sans) wrapper.classList.add("lcdp-app-wriper--sans");
      original.scrollTop = scroll;
      juridiqueEnCours = false;
      precedent?.focus({ preventScroll: true });
    });
    wrapper.classList.remove("lcdp-app-wriper--sans");
    original.replaceWith(main);
    main.querySelector("h1").focus({ preventScroll: true });
    try {
      await chargerObjet("/JSBASE/03-formulaire.js", "LCDP_creerFormulaire");
      await chargerObjet("/JSBASE/03-formulaire-protege.js", "LCDP_brancherFormulaireProtege");
      if (ferme) return;
      const champs = [
        { type:"text", id:"nom-juridique", name:"nom", label:"Nom", maxlength:120, autocomplete:"family-name" },
        { type:"text", id:"prenom-juridique", name:"prenom", label:"Prénom", maxlength:120, autocomplete:"given-name" },
        { type:"email", id:"email-juridique", name:"email", label:"Email", maxlength:254, autocomplete:"email" },
        { type:"text", id:"objet-juridique", name:"objet", label:"Objet", maxlength:120 },
        { type:"textarea", id:"motif-juridique", name:"motif", label:"Votre demande", maxlength:3000 }
      ].map(champ => ({ ...champ, required:true, validationNative:true }));
      form = await window.LCDP_creerFormulaire(slot, {
        id:"formulaire-contact-juridique", ariaLabel:"Domaine juridique", validationNative:true,
        reutiliserModeleChamp:true, champs,
        bouton:{ type:"submit", label:"Envoyer ma demande", style:"lcdp-button-primary", disabled:true },
        noteHtml:"Les informations sont exclusivement utilisées pour traiter votre demande. Ne transmettez pas de mot de passe ni de données sensibles inutiles."
      });
      if (ferme) return;
      form.elements.namedItem("motif").rows = 5;
      statut.hidden = true;
      await window.LCDP_brancherFormulaireProtege(form, {
        type:"juridique", endpoint:"https://lacleduparc.fr/api/demande-juridique", champs
      });
    } catch (error) {
      if (!ferme) {
        statut.hidden = false;
        statut.textContent = "Le formulaire n’a pas pu être chargé. Retournez aux mentions légales puis réessayez.";
        slot.replaceChildren();
      }
      console.error("Formulaire juridique indisponible :", error);
    }
  }

  function ouvrir(type) {
    if (type === "juridique") return ouvrirJuridique();
    const config = contenu[type];
    if (!config) throw new Error("Type de contact inconnu.");
    if (document.querySelector("[data-lcdp-contact-info]")) return;
    const precedent = document.activeElement;
    const dialogue = element("dialog", "lcdp-contact-info");
    dialogue.dataset.lcdpContactInfo = type;
    dialogue.setAttribute("aria-labelledby", "lcdp-contact-titre");
    dialogue.setAttribute("aria-describedby", "lcdp-contact-texte");
    const titre = element("h2", "lcdp-contact-info__title", config.titre);
    titre.id = "lcdp-contact-titre";
    const texte = element("p", "lcdp-contact-info__text", config.texte);
    texte.id = "lcdp-contact-texte";
    const adresse = element("a", "lcdp-contact-info__email", config.email);
    adresse.href = "mailto:" + config.email;
    const actions = element("div", "lcdp-contact-info__actions");
    const ok = element("button", "lcdp-button lcdp-button-primary", "Fermer");
    ok.type = "button";
    actions.appendChild(ok);
    dialogue.append(titre, texte, adresse, actions);
    document.body.appendChild(dialogue);

    const terminer = () => dialogue.close();
    ok.addEventListener("click", terminer);
    // Éviter de fermer simultanément la fenêtre des mentions sous cette infobox.
    dialogue.addEventListener("keydown", event => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); }
    });

    dialogue.addEventListener("cancel", event => event.preventDefault());
    dialogue.addEventListener("close", () => {
      dialogue.remove();
      if (precedent?.isConnected) precedent.focus();
    }, { once: true });
    titre.tabIndex=-1;titre.setAttribute('autofocus','');
    dialogue.showModal();titre.focus({preventScroll:true});
  }

  window.LCDP_CONTACT_INFO = Object.freeze({ ouvrir });
})();

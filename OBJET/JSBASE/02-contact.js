(() => {
  "use strict";
  if (window.LCDP_CONTACT_INFO) return;

  const contenu = Object.freeze({
    verification: {
      titre: "Vérification",
      texte: "Écrivez à l’administrateur depuis votre messagerie personnelle en lui indiquant l’email associé à votre compte membre dans l’application.",
      email: "verification@lacleduparc.fr"
    },
    juridique: {
      titre: "Demande juridique",
      texte: "Pour toute question concernant les mentions légales ou vos données personnelles, écrivez à l’administrateur depuis votre messagerie personnelle. Si votre demande concerne votre compte membre, indiquez l’email associé à ce compte.",
      email: "juridique@lacleduparc.fr"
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
  async function ouvrirJuridique() {
    if (juridiqueEnCours || document.querySelector("[data-lcdp-contact-info]")) return;
    juridiqueEnCours = true;
    const precedent = document.activeElement;
    let dialogue;
    try {
      const configuration = window.SITE_CONFIG || {};
      const base = String(configuration.objetBaseUrl || configuration.OBJET_BASE || "https://lacleduparc.fr/OBJET").replace(/\/+$/, "");
      const chemin = "/HTMLBASE/02-dialogue-reference-information.html";
      const url = typeof configuration.objetUrl === "function" ? configuration.objetUrl(chemin) : base + chemin;
      const reponse = await fetch(url, { cache: "no-cache" });
      if (!reponse.ok) throw new Error("Dialogue de référence indisponible.");
      const modele = document.createElement("template");
      modele.innerHTML = (await reponse.text()).trim();
      dialogue = modele.content.querySelector('[data-lcdp-dialogue-reference="information"]');
      const titre = dialogue?.querySelector("[data-lcdp-dialogue-titre]");
      const texte = dialogue?.querySelector("[data-lcdp-dialogue-message]");
      const ok = dialogue?.querySelector('[data-lcdp-dialogue-action="compris"]');
      const wrapper = precedent?.closest(".lcdp-app-wrapper") || document.querySelector(".lcdp-app-wrapper");
      if (!dialogue || !titre || !texte || !ok || !wrapper) throw new Error("Dialogue juridique incomplet.");

      const config = contenu.juridique;
      dialogue.dataset.lcdpContactInfo = "juridique";
      dialogue.dataset.lcdpDialogueContext = "conteneur";
      titre.textContent = config.titre;
      texte.textContent = config.texte;
      const adresse = element("a", "lcdp-link-secondary", config.email);
      adresse.href = "mailto:" + config.email;
      texte.append(document.createElement("br"), document.createElement("br"), adresse);
      ok.textContent = "OK";

      const ecouteurs = new AbortController();
      function fermer() {
        ecouteurs.abort();
        dialogue.remove();
        juridiqueEnCours = false;
        if (precedent?.isConnected) precedent.focus({ preventScroll: true });
      }
      ok.addEventListener("click", fermer, { signal: ecouteurs.signal });
      // La boîte est indépendante de la vue des mentions : Échap ne ferme pas la vue sous-jacente.
      document.addEventListener("keydown", event => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopImmediatePropagation();
          fermer();
        } else if (event.key === "Tab") {
          const elements = [adresse, ok];
          const index = elements.indexOf(document.activeElement);
          if (event.shiftKey && index <= 0) { event.preventDefault(); ok.focus(); }
          else if (!event.shiftKey && (index < 0 || index === elements.length - 1)) { event.preventDefault(); adresse.focus(); }
        }
      }, { capture: true, signal: ecouteurs.signal });
      wrapper.appendChild(dialogue);
      titre.tabIndex = -1;
      titre.focus({ preventScroll: true });
    } catch (error) {
      dialogue?.remove();
      juridiqueEnCours = false;
      throw error;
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

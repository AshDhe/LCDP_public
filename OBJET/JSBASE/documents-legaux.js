(() => {
  "use strict";

  const BALISES_AUTORISEES = new Set([
    "P",
    "BR",
    "STRONG",
    "EM",
    "UL",
    "OL",
    "LI",
    "A"
  ]);

  const SELECTEUR_DANGEREUX = [
    "script",
    "style",
    "iframe",
    "object",
    "embed",
    "svg",
    "math",
    "form",
    "input",
    "button",
    "textarea",
    "select",
    "template"
  ].join(",");

  function nettoyerHtml(htmlBrut) {
    const template = document.createElement("template");
    template.innerHTML = String(htmlBrut || "");

    template.content
      .querySelectorAll(SELECTEUR_DANGEREUX)
      .forEach((element) => element.remove());

    Array.from(template.content.querySelectorAll("div"))
      .reverse()
      .forEach((element) => {
        const contientBloc = Array.from(element.children)
          .some((enfant) => {
            return ["P", "UL", "OL"].includes(enfant.tagName);
          });

        if (contientBloc) {
          element.replaceWith(...element.childNodes);
          return;
        }

        const paragraphe = document.createElement("p");

        while (element.firstChild) {
          paragraphe.appendChild(element.firstChild);
        }

        element.replaceWith(paragraphe);
      });

    Array.from(template.content.querySelectorAll("*")).forEach((element) => {
      if (!BALISES_AUTORISEES.has(element.tagName)) {
        element.replaceWith(...element.childNodes);
        return;
      }

      Array.from(element.attributes).forEach((attribut) => {
        const nom = attribut.name.toLowerCase();

        if (
          element.tagName === "BR" &&
          nom === "data-lcdp-soft-break" &&
          attribut.value === "true"
        ) {
          return;
        }

        if (
          element.tagName === "A" &&
          (nom === "href" || nom === "data-site-href")
        ) {
          const url = normaliserUrlLien(attribut.value);

          if (url) {
            element.setAttribute(attribut.name, url);
          } else {
            element.removeAttribute(attribut.name);
          }

          return;
        }

        if (
          element.tagName === "A" &&
          nom === "class" &&
          attribut.value === "lcdp-link-secondary"
        ) {
          return;
        }

        element.removeAttribute(attribut.name);
      });
    });

    return normaliserParagraphesHtml(template.innerHTML)
      .replace(/<p>(?:\s|&nbsp;|<br(?:\s[^>]*)?>)*<\/p>/gi, "")
      .trim();
  }

  function normaliserParagraphesHtml(html) {
    const tokens = String(html || "").match(
      /<[^>]+>|[^<]+/g
    ) || [];
    const pileInline = [];
    const resultat = [];
    let dansParagraphe = false;
    let profondeurListe = 0;

    function ouvrirParagraphe() {
      if (dansParagraphe) return;
      resultat.push("<p>");
      dansParagraphe = true;
    }

    function fermerParagraphe() {
      if (!dansParagraphe) return;

      fermerInlineOuverts(resultat, pileInline);
      resultat.push("</p>");
      dansParagraphe = false;
    }

    function scinderParagraphe() {
      if (!dansParagraphe) return;

      const inlineAReouvrir = pileInline.slice();
      fermerInlineOuverts(resultat, pileInline);
      resultat.push("</p><p>");

      inlineAReouvrir.forEach((inline) => {
        resultat.push(inline.ouverture);
        pileInline.push(inline);
      });
    }

    function ajouterTexteNormalise(token) {
      const texte = String(token || "").replace(/\r\n?/g, "\n");
      const lignes = texte.split("\n");
      const lignesUtiles = lignes
        .map((ligne) => String(ligne).replace(/&nbsp;/gi, " ").trim())
        .filter(Boolean);

      if (lignesUtiles.length <= 1) {
        if (
          dansParagraphe ||
          texte.replace(/&nbsp;/gi, " ").trim()
        ) {
          ouvrirParagraphe();
          resultat.push(texte);
        }

        return;
      }

      let premiereLigne = true;

      lignes.forEach((ligne) => {
        const contenu = String(ligne)
          .replace(/&nbsp;/gi, " ")
          .trim();

        if (!contenu) return;

        if (!premiereLigne) {
          scinderParagraphe();
        }

        ouvrirParagraphe();
        resultat.push(contenu);
        premiereLigne = false;
      });
    }

    tokens.forEach((token) => {
      const balise = token.match(
        /^<\/?([a-z0-9]+)\b[^>]*>$/i
      );

      if (!balise) {
        if (profondeurListe > 0) {
          resultat.push(token);
          return;
        }

        ajouterTexteNormalise(token);
        return;
      }

      const nom = String(balise[1] || "").toLowerCase();
      const fermeture = /^<\//.test(token);

      if (nom === "ul" || nom === "ol") {
        if (fermeture) {
          resultat.push(token);
          profondeurListe = Math.max(0, profondeurListe - 1);
        } else {
          fermerParagraphe();
          resultat.push(token);
          profondeurListe += 1;
        }

        return;
      }

      if (profondeurListe > 0) {
        resultat.push(token);
        return;
      }

      if (nom === "p") {
        if (fermeture) {
          fermerParagraphe();
        } else {
          fermerParagraphe();
          ouvrirParagraphe();
        }

        return;
      }

      if (nom === "br") {
        const sautSouple = /\bdata-lcdp-soft-break\s*=\s*["']true["']/i
          .test(token);

        if (sautSouple) {
          ouvrirParagraphe();
          resultat.push('<br data-lcdp-soft-break="true">');
        } else {
          scinderParagraphe();
        }

        return;
      }

      if (["strong", "em", "a"].includes(nom)) {
        if (fermeture) {
          if (!dansParagraphe) return;

          resultat.push("</" + nom + ">");

          for (let index = pileInline.length - 1; index >= 0; index -= 1) {
            if (pileInline[index].nom === nom) {
              pileInline.splice(index, 1);
              break;
            }
          }
        } else {
          ouvrirParagraphe();
          resultat.push(token);
          pileInline.push({
            nom,
            ouverture: token
          });
        }

        return;
      }

      resultat.push(token);
    });

    fermerParagraphe();

    return resultat.join("");
  }

  function fermerInlineOuverts(resultat, pileInline) {
    for (let index = pileInline.length - 1; index >= 0; index -= 1) {
      resultat.push("</" + pileInline[index].nom + ">");
    }

    pileInline.length = 0;
  }

  function normaliserUrlLien(value) {
    const url = String(value || "").trim();

    if (!url || url.startsWith("//")) return "";

    const compact = url
      .replace(/[\u0000-\u0020\u007f]+/g, "")
      .toLowerCase();

    return (
      compact.startsWith("http://") ||
      compact.startsWith("https://") ||
      compact.startsWith("mailto:") ||
      compact.startsWith("tel:") ||
      compact.startsWith("/") ||
      compact.startsWith("#") ||
      compact.startsWith("../") ||
      compact.startsWith("./")
    ) ? url : "";
  }

  const ETAT_BOX_MENTIONS = {
    ouverte: false,
    chargement: false,
    contenu: null,
    focusAvantOuverture: null,
    gestionnaireClavier: null
  };

  function estPageFormulaireMentions() {
    return document.body?.classList.contains("lcdp-page-formulaire-liste-attente") ||
      document.body?.classList.contains("lcdp-page-contact-coach") ||
      document.body?.classList.contains("lcdp-page-contact-parc");
  }

  function estPageAvecMentionsIntegrees() {
    return document.body?.classList.contains("lcdp-page-hello") ||
      estPageFormulaireMentions();
  }

  // Le serveur reste seul juge de la validité de l'accès public (cookie Hello).
  // Une redirection vers Hello n'est jamais suivie par cette vérification.
  async function accesPageMentionsLegales(url) {
    if (new URL(url, window.location.href).origin !== window.location.origin) return false;
    const controleur = new AbortController();
    const minuteur = window.setTimeout(() => controleur.abort(), 5000);
    try {
      const reponse = await fetch(url, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        redirect: "manual",
        headers: { Accept: "text/html" },
        signal: controleur.signal
      });
      if (!reponse.ok || reponse.redirected) return false;
      // Une page d'erreur ou Hello renvoyée avec un statut 200 ne vaut pas accès.
      return (await reponse.text()).includes('id="lcdp-mentions-legales-contenu"');
    } catch {
      return false;
    } finally {
      window.clearTimeout(minuteur);
    }
  }

  let verificationMentionsEnCours = false;
  async function ouvrirMentionsLegales() {
    if (!estPageAvecMentionsIntegrees() || ETAT_BOX_MENTIONS.ouverte || verificationMentionsEnCours) return;
    if (!estPageFormulaireMentions()) return ouvrirVueMentions();

    verificationMentionsEnCours = true;
    try {
      const url = construireUrlPublic("/ESPACE-PUBLIC/mentions-legales.html");
      if (await accesPageMentionsLegales(url)) {
        window.location.assign(url);
      } else {
        await ouvrirVueMentions();
      }
    } finally {
      verificationMentionsEnCours = false;
    }
  }

  function endpointEditingAdmin() {
    const config = window.SITE_CONFIG || {};

    return String(
      config.workerEditingAdminUrl ||
      config.WORKER_EDITING_ADMIN_URL ||
      config.workerEditingAdminFallbackUrl ||
      config.WORKER_EDITING_ADMIN_FALLBACK_URL ||
      ""
    ).replace(/\/+$/, "");
  }

  function construireUrlPublic(path) {
    const valeur = String(path || "");
    const config = window.SITE_CONFIG || {};

    if (
      !valeur ||
      valeur.startsWith("#") ||
      valeur.startsWith("mailto:") ||
      valeur.startsWith("tel:") ||
      valeur.startsWith("http://") ||
      valeur.startsWith("https://") ||
      valeur.startsWith("data:")
    ) {
      return valeur;
    }

    if (typeof config.publicUrl === "function") {
      return config.publicUrl(valeur);
    }

    const base = String(
      config.publicBaseUrl ||
      config.PUBLIC_BASE ||
      window.SITE_BASE ||
      ""
    ).replace(/\/+$/, "");

    if (base) {
      return base + "/" + valeur.replace(/^\/+/, "");
    }

    return valeur;
  }

  function appliquerRoutesDansMentions(racine) {
    racine.querySelectorAll("[data-site-href]").forEach((element) => {
      element.setAttribute(
        "href",
        construireUrlPublic(element.getAttribute("data-site-href"))
      );
    });
  }

  function construireUrlObjet(path) {
    const valeur = String(path || "");
    const config = window.SITE_CONFIG || {};

    if (
      !valeur ||
      valeur.startsWith("#") ||
      valeur.startsWith("mailto:") ||
      valeur.startsWith("tel:") ||
      valeur.startsWith("http://") ||
      valeur.startsWith("https://") ||
      valeur.startsWith("data:")
    ) {
      return valeur;
    }

    if (typeof config.objetUrl === "function") {
      return config.objetUrl(valeur);
    }

    const cheminNettoye = valeur
      .replace(/^\/+/, "")
      .replace(/^OBJET\/+/, "");

    const baseObjet = String(
      config.objetBaseUrl ||
      config.OBJET_BASE ||
      ""
    ).replace(/\/+$/, "");

    if (baseObjet) {
      return baseObjet + "/" + cheminNettoye;
    }

    return construireUrlPublic("/OBJET/" + cheminNettoye);
  }

  async function chargerFragmentObjet(path) {
    const response = await fetch(construireUrlObjet(path), {
      method: "GET",
      credentials: "same-origin",
      cache: "no-cache"
    });

    if (!response.ok) {
      throw new Error("Fragment objet introuvable : " + path);
    }

    const template = document.createElement("template");
    template.innerHTML = (await response.text()).trim();

    return template.content.cloneNode(true);
  }

  async function chargerMentionsLegales() {
    if (ETAT_BOX_MENTIONS.contenu) {
      return ETAT_BOX_MENTIONS.contenu;
    }

    // Une seule chaîne de chargement pour le wrapper légal de Hello et des formulaires.
    const config = window.SITE_CONFIG || {};
    const endpoints = Array.from(new Set([
      endpointEditingAdmin(),
      config.workerEditingAdminFallbackUrl,
      config.WORKER_EDITING_ADMIN_FALLBACK_URL
    ].map(value => String(value || "").replace(/\/+$/, "")).filter(Boolean)));

    if (!endpoints.length || !endpoints[0]) {
      throw new Error("Service des mentions légales non configuré.");
    }

    let derniereErreur = null;
    for (const endpoint of endpoints) {
      const controleur = new AbortController();
      const minuteur = window.setTimeout(() => controleur.abort(), 5000);
      try {
        const response = await fetch(
          endpoint + "/public/mentions-legales",
          {
            method: "GET",
            credentials: "omit",
            cache: "no-store",
            headers: { Accept: "application/json" },
            signal: controleur.signal
          }
        );
        const data = await response.json().catch(() => null);
        if (
          !response.ok ||
          !data ||
          data.success !== true ||
          !Array.isArray(data.blocs) ||
          data.blocs.length < 1
        ) {
          throw new Error(
            data?.message ||
            data?.detail ||
            "Les mentions légales ne peuvent pas être chargées."
          );
        }

        ETAT_BOX_MENTIONS.contenu = {
          titre: String(data.titre || "Mentions légales"),
          blocs: data.blocs
        };
        return ETAT_BOX_MENTIONS.contenu;
      } catch (error) {
        derniereErreur = error;
      } finally {
        window.clearTimeout(minuteur);
      }
    }

    throw new Error("Les mentions légales ne peuvent pas être chargées.", { cause: derniereErreur });
  }

  // Même source éditoriale que la FAQ publique, mais un seul bloc dans Hello.
  const ID_FAQ_PROTECTION = "q-01da8975-0922-4dd4-a635-0c044a580169";
  async function chargerProtectionMineurs() {
    const config = window.SITE_CONFIG || {};
    const endpoints = [...new Set([
      endpointEditingAdmin(),
      config.workerEditingAdminFallbackUrl,
      config.WORKER_EDITING_ADMIN_FALLBACK_URL
    ].map(value => String(value || "").replace(/\/+$/, "")).filter(Boolean))];
    for (const endpoint of endpoints) {
      const controleur = new AbortController();
      const minuteur = window.setTimeout(() => controleur.abort(), 5000);
      try {
        const response = await fetch(endpoint + "/public/faq", {
          method: "GET", credentials: "omit", cache: "no-store",
          headers: { Accept: "application/json" }, signal: controleur.signal
        });
        const data = await response.json();
        if (!response.ok || data?.success !== true || !Array.isArray(data.blocs)) continue;
        const bloc = data.blocs.find(item => String(item?.id || "") === ID_FAQ_PROTECTION);
        if (bloc && String(bloc.titre || "").trim()) return bloc;
      } catch (error) {
        console.warn("FAQ protection des mineurs indisponible :", error);
      } finally {
        window.clearTimeout(minuteur);
      }
    }
    throw new Error("La FAQ Protection des mineurs est temporairement indisponible.");
  }

  async function rendreProtectionMineurs(structure, bloc) {
    const moteur = window.LCDP_ACCORDEON;
    if (typeof moteur?.afficher !== "function") throw new Error("Accordéon indisponible.");
    // Le rendu est préparé hors DOM : aucune ancre interne ne devient cliquable.
    const racine = document.createElement("div");
    await moteur.afficher(racine, [bloc], { ouvrirId: ID_FAQ_PROTECTION });
    for (const lien of racine.querySelectorAll("a[href]")) {
      const href = lien.getAttribute("href") || "";
      if (/^(mailto:|tel:)/i.test(href)) continue;
      let externe = false;
      try {
        const url = new URL(href);
        const host = url.hostname.toLowerCase();
        externe = ["https:", "http:"].includes(url.protocol) &&
          host !== window.location.hostname.toLowerCase() &&
          host !== "lacleduparc.fr" && !host.endsWith(".lacleduparc.fr") &&
          !host.endsWith(".github.io") && host !== "github.com" &&
          !host.endsWith(".workers.dev");
      } catch { /* Les liens relatifs ne sont pas autorisés dans Hello. */ }
      if (!externe) lien.replaceWith(...lien.childNodes);
    }
    if (structure.overlay.isConnected) structure.contenu.replaceChildren(racine);
  }

  function creerStructureBoxMentions() {
    const overlay = document.createElement("div");
    overlay.className = "lcdp-legal-lightbox";
    overlay.setAttribute("data-lcdp-legal-lightbox", "");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "lcdp-legal-lightbox-title");

    const carte = document.createElement("section");
    carte.className = "lcdp-legal-lightbox__card";

    const boutonFermer = document.createElement("button");
    boutonFermer.type = "button";
    boutonFermer.className = "lcdp-legal-lightbox__close";
    boutonFermer.setAttribute("aria-label", "Fermer les mentions légales");
    boutonFermer.textContent = "×";

    const entete = document.createElement("header");
    entete.className = "lcdp-legal-lightbox__header";

    const titre = document.createElement("h2");
    titre.id = "lcdp-legal-lightbox-title";
    titre.className = "lcdp-legal-lightbox__title";
    titre.textContent = "Mentions légales";

    const contenu = document.createElement("div");
    contenu.className = "lcdp-legal-lightbox__content";
    contenu.setAttribute("data-lcdp-legal-lightbox-content", "");

    entete.appendChild(titre);
    carte.appendChild(boutonFermer);
    carte.appendChild(entete);
    carte.appendChild(contenu);
    overlay.appendChild(carte);

    return {
      overlay,
      carte,
      boutonFermer,
      titre,
      contenu
    };
  }

  function rendreChargement(contenu) {
    contenu.innerHTML = "";

    const message = document.createElement("p");
    message.className = "lcdp-legal-lightbox__status";
    message.textContent = "Chargement des mentions légales…";
    contenu.appendChild(message);
  }

  function rendreErreur(contenu, message) {
    contenu.innerHTML = "";

    const texte = document.createElement("p");
    texte.className = "lcdp-legal-lightbox__status lcdp-legal-lightbox__status--error";
    texte.textContent = String(message || "Les mentions légales ne peuvent pas être chargées.");
    contenu.appendChild(texte);
  }

  async function rendreDocumentMentions(documentPublic, conteneur, titrePage) {
    const fragment = document.createDocumentFragment();
    let dernierContenu = null;
    let index = 0;
    if (typeof window.LCDP_rendreRubriqueRepliable !== "function") {
      throw new Error("Composant de rubrique indisponible.");
    }

    titrePage.textContent = documentPublic.titre;

    const gabarit = await chargerFragmentObjet("/HTMLBASE/01-text.html");
    for (const bloc of documentPublic.blocs) {
      const titre = String(bloc?.titre || "").trim();
      const html = nettoyerHtml(String(bloc?.html || ""));
      if (!titre || !html) continue;

      const enveloppe = document.createElement("div");
      enveloppe.appendChild(gabarit.cloneNode(true));
      const box = enveloppe.querySelector("[data-lcdp-boxtext]");
      if (!box) throw new Error("Objet BoxText incomplet.");
      const titreSection = box.querySelector("[data-lcdp-boxtext-title]");
      titreSection.id = `lcdp-mentions-legales-bloc-${index + 1}`;
      titreSection.textContent = titre;
      box.classList.add("lcdp-box-formulaire--lecture-compacte");
      dernierContenu = box.querySelector("[data-lcdp-boxtext-content]");
      dernierContenu.innerHTML = html;
      if (!/^\s*(?:(?:article|section|chapitre)\s*)?\d+(?=\s|[.):\-])/i.test(titre)) {
        enveloppe.classList.add("lcdp-legal-section--numerotation-auto");
      }
      window.LCDP_rendreRubriqueRepliable?.(box, { deployee: index === 0 });
      index += 1;
      fragment.appendChild(enveloppe);
    }

    if (!dernierContenu) throw new Error("Aucun contenu publié.");
    const actions = document.createElement("div");
    actions.className = "lcdp-contact-juridique-actions";
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className = "lcdp-button lcdp-button-secondary";
    bouton.textContent = "Demande juridique";
    bouton.addEventListener("click", async () => {
      if (bouton.getAttribute("aria-busy") === "true") return;
      bouton.classList.add("lcdp-action-attente");
      bouton.setAttribute("aria-busy", "true");
      try { await window.LCDP_DOCUMENTS_LEGAUX.ouvrirDemandeJuridique(); }
      catch (error) { console.error(error); }
      finally {
        bouton.classList.remove("lcdp-action-attente");
        bouton.removeAttribute("aria-busy");
      }
    });
    actions.appendChild(bouton);
    conteneur.replaceChildren(fragment);
    conteneur.insertAdjacentElement("afterend", actions);
    appliquerRoutesDansMentions(conteneur);
    conteneur.querySelectorAll("[data-site-src]").forEach(element => element.setAttribute("src", construireUrlPublic(element.getAttribute("data-site-src"))));
  }

  let vueMentions = null;

  async function ouvrirVueMentions() {
    if (ETAT_BOX_MENTIONS.ouverte) return;
    const wrapper = document.querySelector(".lcdp-app-wrapper");
    const slot = document.getElementById("lcdp-lightbox-slot");
    if (!wrapper || !slot) throw new Error("Wrapper de page introuvable.");
    const main = document.createElement("main");
    main.className = "lcdp-site-main";
    main.innerHTML = `<section class="lcdp-page-section" aria-label="Mentions légales">
      <div class="lcdp-page-container">
        <div class="lcdp-page-content lcdp-stack-large lcdp-document-legal">
          <div class="lcdp-editorial-page-heading">
            <h1 class="lcdp-title-page-center lcdp-document-legal__title" id="lcdp-mentions-legales-titre" tabindex="-1">Mentions légales</h1>
          </div>
          <div class="lcdp-editorial-page-heading"><a class="lcdp-editorial-back-link" href="#" data-lcdp-retour-mentions><svg aria-hidden="true" focusable="false" viewBox="0 0 24 24"><path d="m15 19-7-7 7-7"></path> </svg> <span> Retour à la page précédente </span></a></div>
          <div id="lcdp-mentions-legales-contenu" class="lcdp-stack-large lcdp-document-legal__content" aria-busy="true"></div>
        </div>
      </div>
    </section>`;
    const titre = main.querySelector("#lcdp-mentions-legales-titre");
    const contenu = main.querySelector("#lcdp-mentions-legales-contenu");
    const bouton = main.querySelector("[data-lcdp-retour-mentions]");
    const original = Array.from(wrapper.childNodes);
    const sans = wrapper.classList.contains("lcdp-app-wriper--sans");
    const unifie = document.body.classList.contains("lcdp-formulaire-public-unifie");
    const scroll = original.find(node => node.classList?.contains("lcdp-site-main"))?.scrollTop || 0;
    const focus = document.activeElement;
    vueMentions = { wrapper, original, sans, unifie, scroll, focus, main };
    ETAT_BOX_MENTIONS.ouverte = true;
    const attente = document.createElement("div");
    attente.id = "lcdp-mentions-legales-attente";
    attente.className = "lcdp-attente-plein-ecran";
    attente.setAttribute("role", "status");
    attente.setAttribute("aria-label", "Chargement des mentions légales");
    attente.innerHTML = `<div class="lcdp-loading-spinner" aria-hidden="true">
      <svg class="lcdp-loading-spinner__track" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"></circle></svg>
      <svg class="lcdp-loading-spinner__arc" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-dasharray="100" stroke-dashoffset="75"></circle></svg>
      <span class="lcdp-loading-spinner__dot"></span>
    </div>`;
    // Le document est construit hors DOM. Seul le spinner officiel couvre la page d’origine.
    wrapper.appendChild(attente);
    bouton.addEventListener("click", event => {
      event.preventDefault();
      fermerVueMentions();
    });
    try {
      const documentMentions = await chargerMentionsLegales();
      if (vueMentions?.main !== main) return;
      await rendreDocumentMentions(documentMentions, contenu, titre);
    } catch (error) {
      if (vueMentions?.main === main) {
        const message = document.createElement("p");
        message.className = "lcdp-text-muted";
        message.setAttribute("role", "alert");
        message.textContent = "Les mentions légales ne peuvent pas être chargées. Réessayez.";
        contenu.replaceChildren(message);
      }
    } finally {
      contenu.setAttribute("aria-busy", "false");
      if (vueMentions?.main === main) {
        // Une seule mutation visible : le document complet remplace la page et son attente.
        wrapper.classList.remove("lcdp-app-wriper--sans");
        document.body.classList.remove("lcdp-formulaire-public-unifie");
        document.body.classList.add("lcdp-page-document-legal");
        wrapper.replaceChildren(main, slot);
        titre.focus({ preventScroll: true });
      }
      attente.remove();
    }
  }

  function fermerVueMentions() {
    if (!vueMentions) return;
    const { wrapper, original, sans, unifie, scroll, focus } = vueMentions;
    vueMentions = null;
    document.body.classList.remove("lcdp-page-document-legal");
    if (unifie) document.body.classList.add("lcdp-formulaire-public-unifie");
    if (sans) wrapper.classList.add("lcdp-app-wriper--sans");
    wrapper.replaceChildren(...original);
    const main = original.find(node => node.classList?.contains("lcdp-site-main"));
    if (main) main.scrollTop = scroll;
    ETAT_BOX_MENTIONS.ouverte = false;
    focus?.focus({ preventScroll: true });
  }

  function ouvrirContactInfo(type) {
    if (window.LCDP_CONTACT_INFO) return Promise.resolve(window.LCDP_CONTACT_INFO.ouvrir(type));
    if (!window.LCDP_contactInfoChargement) {
      const config = window.SITE_CONFIG || {};
      const base = String(config.objetBaseUrl || config.OBJET_BASE || "https://lacleduparc.fr/OBJET").replace(/\/+$/, "");
      const src = typeof config.objetUrl === "function" ? config.objetUrl("/JSBASE/02-contact.js") : base + "/JSBASE/02-contact.js";
      window.LCDP_contactInfoChargement = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = src;
        script.onload = () => window.LCDP_CONTACT_INFO ? resolve() : reject(new Error("Infobox indisponible."));
        script.onerror = () => { script.remove(); reject(new Error("Infobox indisponible.")); };
        document.head.appendChild(script);
      }).catch(error => { window.LCDP_contactInfoChargement = null; throw error; });
    }
    return window.LCDP_contactInfoChargement.then(() => window.LCDP_CONTACT_INFO.ouvrir(type));
  }

  async function ouvrirInfoboxDemandeJuridique() {
    // Point d’entrée conservé pour les boutons existants ; aucun formulaire ni POST.
    try { await ouvrirContactInfo("juridique"); }
    catch (error) { console.error("Formulaire juridique indisponible :", error); }
  }

  function fermerBoxMentions() {
    if (vueMentions) return fermerVueMentions();
    const overlay = document.querySelector("[data-lcdp-legal-lightbox]");

    if (!overlay) return;

    if (ETAT_BOX_MENTIONS.gestionnaireClavier) {
      document.removeEventListener(
        "keydown",
        ETAT_BOX_MENTIONS.gestionnaireClavier
      );
      ETAT_BOX_MENTIONS.gestionnaireClavier = null;
    }

    overlay.remove();
    document.body.classList.remove("lcdp-legal-lightbox-open");
    ETAT_BOX_MENTIONS.ouverte = false;
    ETAT_BOX_MENTIONS.chargement = false;

    if (
      ETAT_BOX_MENTIONS.focusAvantOuverture &&
      typeof ETAT_BOX_MENTIONS.focusAvantOuverture.focus === "function"
    ) {
      ETAT_BOX_MENTIONS.focusAvantOuverture.focus();
    }

    ETAT_BOX_MENTIONS.focusAvantOuverture = null;
  }

  async function ouvrirBoxMentions(protection = false) {
    if (!estPageAvecMentionsIntegrees() || ETAT_BOX_MENTIONS.ouverte ||
        (protection && !document.body?.classList.contains("lcdp-page-hello"))) {
      return;
    }

    const slot = document.getElementById("lcdp-lightbox-slot");

    if (!slot) {
      throw new Error("Slot de fenêtre introuvable.");
    }

    ETAT_BOX_MENTIONS.ouverte = true;
    ETAT_BOX_MENTIONS.chargement = true;
    ETAT_BOX_MENTIONS.focusAvantOuverture = document.activeElement;

    slot.innerHTML = "";

    const structure = creerStructureBoxMentions();
    rendreChargement(structure.contenu);
    if (protection) {
      structure.titre.textContent = "Protection des mineurs";
      structure.boutonFermer.setAttribute("aria-label", "Fermer la protection des mineurs");
      structure.contenu.firstElementChild.textContent = "Chargement de la FAQ…";
    }
    slot.appendChild(structure.overlay);
    document.body.classList.add("lcdp-legal-lightbox-open");

    const fermer = () => fermerBoxMentions();

    structure.boutonFermer.addEventListener("click", fermer);
    structure.overlay.addEventListener("click", (event) => {
      if (event.target === structure.overlay) {
        fermer();
      }
    });

    ETAT_BOX_MENTIONS.gestionnaireClavier = (event) => {
      if (event.key !== "Escape") {
        return;
      }

      if (
        structure.overlay.querySelector(
          "[data-lcdp-box-dialogue-bouton], " +
          "[data-lcdp-box-alerte]"
        )
      ) {
        return;
      }

      event.preventDefault();
      fermer();
    };

    document.addEventListener(
      "keydown",
      ETAT_BOX_MENTIONS.gestionnaireClavier
    );

    const titreFocus=structure.overlay.querySelector('h1,h2,h3')||structure.overlay;
    titreFocus.tabIndex=-1;titreFocus.focus({preventScroll:true});

    try {
      if (protection) {
        const bloc = await chargerProtectionMineurs();
        if (!structure.overlay.isConnected) return;
        await rendreProtectionMineurs(structure, bloc);
      }
    } catch (error) {
      if (!structure.overlay.isConnected) return;

      rendreErreur(
        structure.contenu,
        String(error?.message || error || "")
      );
    } finally {
      if (structure.overlay.isConnected) ETAT_BOX_MENTIONS.chargement = false;
    }
  }

  function estLienFooterMentions(element) {
    if (!element || !estPageAvecMentionsIntegrees()) {
      return false;
    }

    const lien = element.closest(
      "[data-lcdp-box-footer] a[href*='mentions-legales'], " +
      "[data-lcdp-box-footer] a[data-site-href*='mentions-legales'], " +
      "a[data-lcdp-ouvrir-mentions-legales]"
    );

    return lien || false;
  }

  document.addEventListener(
    "click",
    (event) => {
      const lien = estLienFooterMentions(event.target);

      if (!lien) return;

      event.preventDefault();
      event.stopPropagation();

      ouvrirMentionsLegales().catch((error) => {
        console.error("Erreur box mentions légales :", error);
      });
    },
    true
  );

  // Une publication est une référence métier d'opt-in, pas un second gabarit.
  async function chargerReglementPublication(code, idPublication) {
    if (!["reglement-app", "reglement-club"].includes(code) ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idPublication || "")) {
      throw new Error("Publication du règlement introuvable.");
    }
    const cfg = window.SITE_CONFIG || {};
    const endpoint = String(cfg.workerFormInscriptionMembreUrl || cfg.WORKER_FORM_INSCRIPTION_MEMBRE_URL || "").replace(/\/+$/, "");
    if (!endpoint) throw new Error("Service de publication non configuré.");
    const url = endpoint + "/reglement-publication?id=" + encodeURIComponent(idPublication);
    const response = await fetch(url, {
      method: "GET", credentials: "omit", cache: "no-store",
      headers: { Accept: "application/json" }
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || data?.success !== true || data.document !== code ||
        data.idpublication !== idPublication || !Array.isArray(data.blocs) || !data.blocs.length) {
      throw new Error("Le règlement correspondant à cette publication est indisponible.");
    }
    return { titre: String(data.titre || ""), blocs: data.blocs };
  }

  window.LCDP_DOCUMENTS_LEGAUX = Object.freeze({
    nettoyerHtml,
    rendreDocumentMentions,
    chargerReglementPublication,
    ouvrirMentionsLegales,
    ouvrirProtectionMineurs: () => ouvrirBoxMentions(true),
    fermerMentionsLegales: fermerBoxMentions,
    ouvrirDemandeJuridique: () => ouvrirContactInfo("juridique")
  });
})();

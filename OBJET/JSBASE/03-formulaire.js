(() => {
  "use strict";

  const siteBase = (
    window.SITE_BASE ||
    window.SITE_CONFIG?.publicBaseUrl ||
    window.SITE_CONFIG?.siteBase ||
    ""
  ).replace(/\/$/, "");

  const objetBase = (
    window.SITE_CONFIG?.objetBaseUrl ||
    window.SITE_CONFIG?.OBJET_BASE ||
    (siteBase ? siteBase + "/OBJET" : "../OBJET")
  ).replace(/\/$/, "");

  function construireUrlSite(chemin) {
    if (!chemin) return chemin;

    if (
      chemin.startsWith("#") ||
      chemin.startsWith("mailto:") ||
      chemin.startsWith("tel:") ||
      chemin.startsWith("http://") ||
      chemin.startsWith("https://") ||
      chemin.startsWith("data:")
    ) {
      return chemin;
    }

    if (siteBase) {
      return chemin.startsWith("/")
        ? siteBase + chemin
        : siteBase + "/" + chemin.replace(/^\.\//, "");
    }

    return chemin.startsWith("/") ? ".." + chemin : chemin;
  }

  function construireUrlObjet(chemin) {
    if (!chemin) return chemin;

    if (
      chemin.startsWith("#") ||
      chemin.startsWith("mailto:") ||
      chemin.startsWith("tel:") ||
      chemin.startsWith("http://") ||
      chemin.startsWith("https://") ||
      chemin.startsWith("data:")
    ) {
      return chemin;
    }

    const cheminNettoye = chemin
      .replace(/^\/+/, "")
      .replace(/^OBJET\/+/, "");

    return objetBase + "/" + cheminNettoye;
  }

  function appliquerRoutesSite(racine = document) {
    racine.querySelectorAll("[data-site-href]").forEach((element) => {
      element.setAttribute("href", construireUrlSite(element.dataset.siteHref));
    });

    racine.querySelectorAll("[data-site-src]").forEach((element) => {
      element.setAttribute("src", construireUrlSite(element.dataset.siteSrc));
    });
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

  function ajouterAttributs(element, attributs = {}) {
    Object.entries(attributs).forEach(([nom, valeur]) => {
      if (valeur === undefined || valeur === null || valeur === false) {
        return;
      }

      if (valeur === true) {
        element.setAttribute(nom, "");
        return;
      }

      element.setAttribute(nom, String(valeur));
    });
  }

  function ajouterClasses(element, classes) {
    String(classes || "")
      .split(/\s+/)
      .filter(Boolean)
      .forEach((nomClasse) => element.classList.add(nomClasse));
  }

  function appliquerValeurControle(element, champ) {
    if (champ.value === undefined || champ.value === null) {
      return;
    }

    element.value = String(champ.value);
  }

  function normaliserModeFormulaire(value) {
    return String(value || "").trim().toLowerCase() === "lecture"
      ? "lecture"
      : "saisie";
  }

  function resoudreModeChamp(champ, modeFormulaire) {
    const modeChamp = String(champ?.mode || "")
      .trim()
      .toLowerCase();

    if (modeChamp === "lecture" || modeChamp === "saisie") {
      return modeChamp;
    }

    return modeFormulaire;
  }

  function creerLabel(champ) {
    const label = document.createElement("label");
    label.className = "lcdp-box-champ-formulaire__label";
    label.setAttribute("for", champ.id || champ.name);
    label.textContent = champ.label || "";

    if (champ.required) {
      const span = document.createElement("span");
      span.className = "lcdp-box-champ-formulaire__required";
      span.textContent = "*";
      label.appendChild(span);
    }

    return label;
  }

  function creerHeading(champ) {
    const titre = document.createElement("h2");
    titre.className = "lcdp-box-champ-formulaire__heading";
    titre.textContent = champ.label || "";

    if (champ.required) {
      const span = document.createElement("span");
      span.className = "lcdp-box-champ-formulaire__required";
      span.textContent = "*";
      titre.appendChild(span);
    }

    return titre;
  }

  function creerControleStandard(champ) {
    const type = champ.type || "text";
    const element = document.createElement(
      type === "textarea" ? "textarea" : "input"
    );

    if (type !== "textarea") {
      element.type = type;
    }

    element.id = champ.id || champ.name;
    element.name = champ.name;

    ajouterAttributs(element, {
      placeholder: champ.placeholder,
      autocomplete: champ.autocomplete,
      autocapitalize: champ.autocapitalize,
      spellcheck: champ.spellcheck,
      inputmode: champ.inputmode,
      min: champ.min,
      max: champ.max,
      step: champ.step,
      maxlength: champ.maxlength,
      readonly: champ.readonly === true,
      disabled: champ.disabled === true,
      required: champ.validationNative === true && champ.required
    });

    if (champ.readonly === true) {
      element.setAttribute("aria-readonly", "true");
    }

    appliquerValeurControle(element, champ);

    return element;
  }

  function creerControleLecture(champ) {
    const output = document.createElement("output");

    output.id = champ.id || champ.name;

    if (champ.name) {
      output.name = champ.name;
    }

    output.className = "lcdp-box-champ-formulaire__lecture";
    output.setAttribute("aria-readonly", "true");

    ajouterClasses(output, champ.controlClassName);
    appliquerValeurControle(output, champ);

    return output;
  }

  function creerControleSelect(champ) {
    const select = document.createElement("select");

    select.id = champ.id || champ.name;
    select.name = champ.name;

    ajouterAttributs(select, {
      disabled: champ.disabled === true,
      required: champ.validationNative === true && champ.required
    });

    (Array.isArray(champ.options) ? champ.options : [])
      .forEach((option) => {
        const element = document.createElement("option");
        const valeur =
          option && typeof option === "object"
            ? option.value
            : option;
        const label =
          option && typeof option === "object"
            ? option.label
            : option;

        element.value = valeur === null || valeur === undefined
          ? ""
          : String(valeur);
        element.textContent = label === null || label === undefined
          ? element.value
          : String(label);

        if (option && typeof option === "object") {
          element.disabled = option.disabled === true;
        }

        select.appendChild(element);
      });

    appliquerValeurControle(select, champ);

    return select;
  }

  function creerControleCheckbox(champ) {
    const label = document.createElement("label");
    label.className = "lcdp-box-champ-formulaire__checkbox-line";
    label.setAttribute("for", champ.id || champ.name);

    const input = document.createElement("input");
    input.type = "checkbox";
    input.id = champ.id || champ.name;
    input.name = champ.name;
    input.checked = champ.checked === true || champ.value === true;

    ajouterAttributs(input, {
      disabled: champ.disabled === true,
      required: champ.validationNative === true && champ.required
    });

    const span = document.createElement("span");
    if (Array.isArray(champ.checkboxParts)) {
      champ.checkboxParts.forEach((part) => {
        if (typeof part === "string") {
          span.appendChild(document.createTextNode(part));
        } else if (part && part.href && part.text) {
          const link = document.createElement("a");
          link.href = construireUrlSite(part.href);
          link.textContent = part.text;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.addEventListener("click", (event) => event.stopPropagation());
          span.appendChild(link);
        }
      });
    } else {
      span.textContent = champ.checkboxLabel || champ.label || "";
    }

    label.appendChild(input);
    label.appendChild(span);

    return label;
  }

  async function creerChamp(champ, modeFormulaire = "saisie", modeleChamp = null) {
    const fragment = modeleChamp ? modeleChamp.cloneNode(true) : await chargerFragmentObjet("/HTMLBASE/03-champ-formulaire.html");

    const element = fragment.querySelector("[data-lcdp-box-champ-formulaire]");
    const labelZone = fragment.querySelector("[data-lcdp-champ-label-zone]");
    const description = fragment.querySelector("[data-lcdp-champ-description]");
    const control = fragment.querySelector("[data-lcdp-champ-control]");

    if (!element || !labelZone || !description || !control) {
      throw new Error("Structure du champ formulaire V3 incomplète.");
    }

    ajouterClasses(element, champ.className);

    const modeChamp = resoudreModeChamp(champ, modeFormulaire);

    if (champ.type === "checkbox") {
      labelZone.appendChild(creerHeading(champ));
      control.appendChild(creerControleCheckbox(champ));
    } else {
      labelZone.appendChild(creerLabel(champ));

      if (modeChamp === "lecture") {
        element.classList.add("lcdp-box-champ-formulaire--lecture");
        control.appendChild(creerControleLecture(champ));
      } else {
        control.appendChild(
          champ.type === "select"
            ? creerControleSelect(champ)
            : creerControleStandard(champ)
        );
      }
    }

    if (champ.descriptionHtml) {
      description.innerHTML = champ.descriptionHtml;
      description.hidden = false;
    } else if (champ.description) {
      description.textContent = champ.description;
      description.hidden = false;
    }

    appliquerRoutesSite(element);

    return element;
  }

  function actualiserEnteteFormulaire(header) {
    if (!header) return;

    const contientElementVisible = Array.from(header.children).some((element) => {
      return element.hidden !== true && !element.hasAttribute("hidden");
    });

    header.hidden = contientElementVisible !== true;
  }

  async function creerFormulaire(slotId, configuration) {
    const slot =
      typeof slotId === "string"
        ? document.getElementById(slotId)
        : slotId;

    if (!slot || !configuration) {
      return null;
    }

    slot.innerHTML = "";

    const fragment = await chargerFragmentObjet("/HTMLBASE/03-formulaire.html");
    slot.appendChild(fragment);

    const form = slot.querySelector("[data-lcdp-box-formulaire]");
    const header = slot.querySelector(".lcdp-box-formulaire__header");
    const titre = slot.querySelector("[data-lcdp-formulaire-title]");
    const sousTitre = slot.querySelector("[data-lcdp-formulaire-subtitle]");
    const intro = slot.querySelector("[data-lcdp-formulaire-intro]");
    const fields = slot.querySelector("[data-lcdp-formulaire-fields]");
    const actions = slot.querySelector("[data-lcdp-formulaire-actions]");
    const note = slot.querySelector("[data-lcdp-formulaire-note]");

    if (!form || !header || !titre || !sousTitre || !intro || !fields || !actions || !note) {
      throw new Error("Structure du formulaire V3 incomplète.");
    }

    if (configuration.id) {
      form.id = configuration.id;
    }

    if (configuration.ariaLabel) {
      form.setAttribute("aria-label", configuration.ariaLabel);
    }

    ajouterClasses(form, configuration.formClassName);
    ajouterClasses(fields, configuration.fieldsClassName);
    ajouterClasses(actions, configuration.actionsClassName);

    const modeFormulaire = normaliserModeFormulaire(
      configuration.mode
    );

    if (modeFormulaire === "lecture") {
      form.classList.add("lcdp-box-formulaire--lecture");
    }

    if (configuration.validationNative === true) {
      form.noValidate = false;
      form.removeAttribute("novalidate");
    } else {
      form.noValidate = true;
      form.setAttribute("novalidate", "novalidate");
    }

    const texteTitre = String(configuration.titre || "").trim();
    titre.textContent = texteTitre;
    titre.hidden = !texteTitre;

    const texteSousTitre = String(configuration.sousTitre || "").trim();
    sousTitre.textContent = texteSousTitre;
    sousTitre.hidden = !texteSousTitre;

    if (configuration.sousTitreClasse) {
      String(configuration.sousTitreClasse)
        .split(/\s+/)
        .filter(Boolean)
        .forEach((nomClasse) => sousTitre.classList.add(nomClasse));
    }

    if (configuration.introHtml) {
      intro.innerHTML = configuration.introHtml;
      intro.hidden = false;
    } else {
      intro.innerHTML = "";
      intro.hidden = true;
    }

    actualiserEnteteFormulaire(header);

    if (Array.isArray(configuration.champs)) {
      // Option locale : réutiliser le même fragment pour éviter une requête par champ.
      const modeleChamp = configuration.reutiliserModeleChamp && configuration.champs.length
        ? await chargerFragmentObjet("/HTMLBASE/03-champ-formulaire.html")
        : null;
      for (const champ of configuration.champs) {
        fields.appendChild(
          await creerChamp(champ, modeFormulaire, modeleChamp)
        );
      }
    }

    const boutons = Array.isArray(configuration.boutons)
      ? configuration.boutons
      : configuration.bouton
        ? [configuration.bouton]
        : [];

    boutons.forEach((configurationBouton) => {
      const bouton = document.createElement("button");
      bouton.type = configurationBouton.type || "submit";

      if (configurationBouton.id) {
        bouton.id = configurationBouton.id;
      }

      bouton.className =
        "lcdp-button " +
        (configurationBouton.style || "lcdp-button-primary");
      bouton.textContent =
        configurationBouton.label || "Envoyer";

      if (configurationBouton.disabled === true) {
        bouton.disabled = true;
      }

      actions.appendChild(bouton);
    });

    if (configuration.noteHtml) {
      note.innerHTML = configuration.noteHtml;
      note.hidden = false;
    }

    appliquerRoutesSite(slot);

    return form;
  }

  // Accordéon générique : le contenu s’ouvre sous sa commande.
  // Une interaction ne déplace pas la position de lecture du wrapper.
  function actualiserRepli(bouton, contenu, ouvert, libelle, conserverPosition = false) {
    const main = conserverPosition ? bouton.closest(".lcdp-app-wrapper > .lcdp-site-main") : null;
    const position = main ? main.scrollTop : 0;
    contenu.hidden = !ouvert;
    contenu.inert = !ouvert;
    bouton.setAttribute("aria-expanded", String(ouvert));
    bouton.setAttribute("aria-label", (ouvert ? "Replier " : "Déplier ") + libelle);
    bouton.textContent = ouvert ? "−" : "+";
    if (main) {
      // Recalculer le flux avant de restaurer le défilement, y compris si
      // le navigateur ajuste automatiquement son ancre pendant le repli.
      void main.scrollHeight;
      main.scrollTop = position;
    }
  }

  window.LCDP_actualiserRepli = actualiserRepli;

  // Commande générique de repli d'un objet titré. Les nœuds de contenu
  // restent en place dans le DOM : valeurs, écouteurs et filtres sont conservés.
  // Une copie DOM (par exemple une autre vue du même objet) est réinitialisable.
  const zonesRepliables = new WeakMap();
  let sequenceRepli = 0;
  function rendreZoneRepliable(zone, titre, { deployee, libelle = "le contenu" } = {}) {
    if (!zone || !titre || !zone.contains(titre)) return;
    if (zonesRepliables.has(zone)) return zonesRepliables.get(zone);
    let entete = zone.querySelector(":scope > [data-lcdp-repli-entete]");
    let contenu = zone.querySelector(":scope > [data-lcdp-repli-contenu]");
    if (!entete || !contenu) {
      entete = document.createElement("div");
      entete.className = "lcdp-box-formulaire__options";
      entete.setAttribute("data-lcdp-repli-entete", "");
      contenu = document.createElement("div");
      contenu.className = "lcdp-box-formulaire__contenu-repliable";
      contenu.setAttribute("data-lcdp-repli-contenu", "");
      const elements = Array.from(zone.childNodes).filter(element => element !== titre);
      entete.appendChild(titre);
      contenu.append(...elements);
      zone.append(entete, contenu);
    }
    let bouton = entete.querySelector(":scope > .lcdp-button--repli");
    if (!bouton) {
      bouton = document.createElement("button");
      bouton.type = "button";
      bouton.className = "lcdp-button--repli";
      entete.appendChild(bouton);
    }
    let id;
    do { id = "lcdp-zone-repli-" + (++sequenceRepli); }
    while (document.getElementById(id));
    contenu.id = id;
    bouton.setAttribute("aria-controls", id);
    const actualiser = (ouvert, conserverPosition = false) =>
      actualiserRepli(bouton, contenu, ouvert, libelle, conserverPosition);
    actualiser(deployee === undefined ? !contenu.hidden : deployee === true);
    bouton.addEventListener("click", () => actualiser(contenu.hidden, true));
    zonesRepliables.set(zone, bouton);
    return bouton;
  }

  window.LCDP_rendreZoneRepliable = rendreZoneRepliable;

  // Objet de consultation indépendant : conserve les champs et leurs écouteurs.
  function rendreRubriqueRepliable(rubrique, { deployee = false } = {}) {
    if (!rubrique || rubrique.hasAttribute("data-lcdp-rubrique-repliable")) return;
    const titre = rubrique.querySelector(":scope > :is(.lcdp-boxtext__title, .lcdp-box-champ-formulaire__heading)");
    if (!titre?.id) return;

    const contenu = document.createElement("div");
    contenu.id = titre.id + "-contenu";
    contenu.className = "lcdp-box-formulaire__fields lcdp-box-formulaire__contenu-repliable";

    const libelle = document.createElement("span");
    libelle.id = titre.id + "-libelle";
    libelle.append(...titre.childNodes);
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className = "lcdp-button--repli";
    bouton.setAttribute("aria-controls", contenu.id);
    rubrique.setAttribute("aria-labelledby", libelle.id);
    titre.append(libelle, bouton);

    function actualiserEtat(ouvert, conserverPosition = false) {
      actualiserRepli(bouton, contenu, ouvert, libelle.textContent.trim(), conserverPosition);
    }
    actualiserEtat(deployee === true);
    for (const element of Array.from(rubrique.childNodes)) {
      if (element !== titre) contenu.appendChild(element);
    }
    rubrique.appendChild(contenu);
    rubrique.setAttribute("data-lcdp-rubrique-repliable", "");
    bouton.addEventListener("click", () => actualiserEtat(contenu.hidden, true));
    return bouton;
  }

  window.LCDP_rendreRubriqueRepliable = rendreRubriqueRepliable;
  window.LCDP_creerFormulaire = creerFormulaire;
  window.LCDP_construireUrlSite = construireUrlSite;
  window.LCDP_construireUrlObjet = construireUrlObjet;
  window.LCDP_chargerFragmentObjet = chargerFragmentObjet;
})();

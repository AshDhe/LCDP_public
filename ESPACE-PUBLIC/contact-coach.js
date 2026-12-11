(() => {
 "use strict";
 const configuration = {
  "id": "formulaire-contact-coach",
  "ariaLabel": "Formulaire de contact",
  "titre": "Formulaire de contact",
  "validationNative": true,
  "champs": [
    {
      "type": "text",
      "id": "nomcoach",
      "name": "nomcoach",
      "label": "NOM",
      "placeholder": "NOM",
      "required": true,
      "validationNative": true,
      "maxlength": 120,
      "autocomplete": "family-name"
    },
    {
      "type": "text",
      "id": "prenomcoach",
      "name": "prenomcoach",
      "label": "Prénom",
      "placeholder": "Prénom",
      "required": true,
      "validationNative": true,
      "maxlength": 120,
      "autocomplete": "given-name"
    },
    {
      "type": "email",
      "id": "emailcoach",
      "name": "emailcoach",
      "label": "Adresse mail",
      "placeholder": "Adresse mail",
      "required": true,
      "validationNative": true,
      "maxlength": 254,
      "autocomplete": "email"
    },
    {
      "type": "tel",
      "id": "telcoach",
      "name": "telcoach",
      "label": "Ligne directe",
      "placeholder": "Ligne directe",
      "required": true,
      "validationNative": true,
      "maxlength": 120,
      "autocomplete": "tel"
    },
    {
      "type": "textarea",
      "id": "metiercoach",
      "name": "metiercoach",
      "label": "Votre activité",
      "placeholder": "Votre activité",
      "required": true,
      "validationNative": true,
      "maxlength": 200
    },
    {"type":"checkbox","id":"sport","name":"sport","label":"Sport","required":false},
    {"type":"checkbox","id":"culture","name":"culture","label":"Culture","required":false},
    {"type":"checkbox","id":"art","name":"art","label":"Art","required":false},
    {"type":"checkbox","id":"recreatif","name":"recreatif","label":"Récréatif","required":false},
    {
      "type": "text",
      "id": "dptmtcoach",
      "name": "dptmtcoach",
      "label": "Département de référence",
      "placeholder": "Département - Exemple : 08",
      "required": true,
      "validationNative": true,
      "maxlength": 3,
      "inputmode": "text"
    }
  ],
  "bouton": {
    "type": "submit",
    "label": "Envoyer ma demande",
    "style": "lcdp-button-primary"
  },
  "noteHtml": "Les informations que vous partagez dans ce formulaire sont soumises à l'application des <a href=\"#mentions-legales\" data-lcdp-ouvrir-mentions-legales>mentions légales</a> et exclusivement réservées au club La Clé du Parc dans le cadre de votre demande.",
  "introHtml": `<div class="lcdp-box-formulaire__note lcdp-contact-intro">Cette demande ne crée pas de compte COACH. Notre équipe vous recontacte pour étudier votre demande.</div>
    <section class="lcdp-boxtext__content" aria-labelledby="contact-coach-compte-title">
      <h2 id="contact-coach-compte-title" class="lcdp-text-strong-left lcdp-contact-titre">Le compte COACH La Clé du Parc</h2>
      <ul>
        <li>Inscrivez-vous gratuitement comme coach d'activité (sportive, culturelle, artistique, récréative) et bénéficiez de la dynamique territoriale unique de La Clé du Parc pour organiser des moments d'exception avec vos client(e)s.</li>
        <li>Oeuvrez de cette façon aussi pour la santé, le bien-être et le lien de proximité en ouvrant pour vos client(e)s l'accès aux parcs d'exception du réseau La Clé du Parc.</li>
        <li>Bénéficiez du service de soutien La Clé du Parc pour relayer vos offres de service auprès de nos passionné(e)s de plein air d'exception.</li>
      </ul>
    </section>`
};
 window.LCDP_initialiserContactCoach = async function() {
  const form=await window.LCDP_creerFormulaire("formulaire-coach-slot",configuration);
  configuration.champs.forEach((champ, index) => {
    const controle = form.elements.namedItem(champ.name);
    if (!controle) return;
    controle.setAttribute("aria-label", champ.label);
    const zone = controle.closest(".lcdp-box-champ-formulaire")?.querySelector(".lcdp-box-champ-formulaire__label-zone");
    if (!zone) return;
    if (index === 0) {
      const label = zone.querySelector("label");
      if (label) label.textContent = "Information de contact";
    } else {
      zone.hidden = true;
    }
  });
  const activite=form.elements.namedItem("metiercoach");
  activite.rows=2;
  const zoneActivite=activite.closest("[data-lcdp-champ-control]");
  const optionsActivite=document.createElement("div");
  optionsActivite.className="lcdp-box-formulaire__options";
  zoneActivite.append(optionsActivite);
  for(const nom of ["sport","culture","art","recreatif"]){
    const controle=form.elements.namedItem(nom);
    const bloc=controle.closest("[data-lcdp-box-champ-formulaire]");
    const etiquette=controle.closest("label");
    optionsActivite.append(etiquette);
    bloc.remove();
  }
  const actions = form.querySelector(".lcdp-box-formulaire__actions");
  actions?.classList.add("lcdp-contact-actions");
  actions?.querySelector('button[type="submit"]')?.classList.add("lcdp-button--formulaire-contact");
  document.dispatchEvent(new CustomEvent("lcdp:contact-formulaire-pret", {detail: {type: "coach"}}));
  const endpoint=window.SITE_CONFIG?.workerContactCoachUrl || "https://lacleduparc.fr/api/contact-coach";
  await window.LCDP_brancherFormulaireProtege(form,{type:"coach",endpoint,champs:configuration.champs});
 };
})();

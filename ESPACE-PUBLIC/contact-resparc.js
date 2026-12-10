(() => {
 "use strict";
 const configuration = {
  "id": "formulaire-contact-resparc",
  "ariaLabel": "Formulaire de contact",
  "titre": "Formulaire de contact",
  "validationNative": true,
  "champs": [
    {
      "type": "text",
      "id": "nomresp",
      "name": "nomresp",
      "label": "NOM",
      "placeholder": "NOM",
      "required": true,
      "validationNative": true,
      "maxlength": 120,
      "autocomplete": "family-name"
    },
    {
      "type": "text",
      "id": "prenomresp",
      "name": "prenomresp",
      "label": "Prénom",
      "placeholder": "Prénom",
      "required": true,
      "validationNative": true,
      "maxlength": 120,
      "autocomplete": "given-name"
    },
    {
      "type": "email",
      "id": "emailresp",
      "name": "emailresp",
      "label": "Adresse mail",
      "placeholder": "Adresse mail",
      "required": true,
      "validationNative": true,
      "maxlength": 254,
      "autocomplete": "email"
    },
    {
      "type": "tel",
      "id": "telresp",
      "name": "telresp",
      "label": "Ligne directe",
      "placeholder": "Ligne directe",
      "required": true,
      "validationNative": true,
      "maxlength": 120,
      "autocomplete": "tel"
    },
    {
      "type": "text",
      "id": "nomparccontact",
      "name": "nomparccontact",
      "label": "Votre parc",
      "placeholder": "Votre parc",
      "required": true,
      "validationNative": true,
      "maxlength": 240
    },
    {
      "type": "text",
      "id": "dptmtresp",
      "name": "dptmtresp",
      "label": "Département",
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
  "introHtml": `<div class="lcdp-box-formulaire__note lcdp-contact-intro">Cette demande ne crée pas de compte PARC. Notre équipe vous recontacte pour étudier votre demande.</div>
    <section class="lcdp-boxtext__content" aria-labelledby="contact-parc-compte-title">
      <h2 id="contact-parc-compte-title" class="lcdp-text-strong-left lcdp-contact-titre">Le compte PARC La Clé du Parc</h2>
      <ul>
        <li>Inscrivez votre parc dans la dynamique territoriale unique de La Clé du Parc. Gardez un contrôle total de votre parc et oeuvrez vous aussi pour la santé, le bien-être et le lien de proximité en accordant un accès occasionnel et contrôlé à certaines zones de votre parc.</li>
        <li>Suivez la fréquentation de votre parc par nos membres abonnés et invités. Nous prenons en charge l'accès nominatif et contrôlé des membres La Clé du Parc depuis leur entrée jusqu'à leur sortie selon les conditions que vous avez fixées dans votre convention réseau.</li>
        <li>Bénéficiez si besoin, sous réserve de la validité de vos demandes, des services de soutien La Clé du Parc pour favoriser l'engagement bénévole et financier des passionné(e)s de plein air sur vos projets de préservation patrimoniale et relayer vos offres de service (hébergement, événement, restauration).</li>
      </ul>
    </section>`
};
 window.LCDP_initialiserContactResparc = async function() {
  const form=await window.LCDP_creerFormulaire("formulaire-resparc-slot",configuration);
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
  const actions = form.querySelector(".lcdp-box-formulaire__actions");
  actions?.classList.add("lcdp-contact-actions");
  actions?.querySelector('button[type="submit"]')?.classList.add("lcdp-button--formulaire-contact");
  document.dispatchEvent(new CustomEvent("lcdp:contact-formulaire-pret", {detail: {type: "parc"}}));
  const endpoint=window.SITE_CONFIG?.workerContactResparcUrl || "https://lacleduparc.fr/api/contact-resparc";
  await window.LCDP_brancherFormulaireProtege(form,{type:"resparc",endpoint,champs:configuration.champs});
 };
})();

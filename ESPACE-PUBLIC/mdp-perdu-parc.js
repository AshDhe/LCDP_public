(() => {
  "use strict";
  const config=window.SITE_CONFIG||{};
  const chemin="/ESPACE-PARC/mdp-perdu-parc.html";
  const destination=typeof config.parcUrl==="function"?config.parcUrl(chemin):"https://membre.lacleduparc.fr/ESPACE-PARC/mdp-perdu-parc.html";
  window.location.replace(destination);
})();

(() => {
  "use strict";
  const config=window.SITE_CONFIG||{};
  const chemin="/ESPACE-COACH/mdp-perdu-coach.html";
  const destination=typeof config.coachUrl==="function"?config.coachUrl(chemin):"https://membre.lacleduparc.fr/ESPACE-COACH/mdp-perdu-coach.html";
  window.location.replace(destination);
})();

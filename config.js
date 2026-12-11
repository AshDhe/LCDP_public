(function () {
  const host = window.location.hostname;
  // Identification graphique uniquement : aucun effet sur les droits ni les sessions.
  const page = window.location.pathname.split("/").pop();
  const tunnelCoach = /^(?:CODA|CODR|preparer-acces-parc)\.html$/.test(page) && new URLSearchParams(location.search).get("espace")==="coach";
  document.documentElement.dataset.lcdpEspace =
    tunnelCoach || /^(?:coach|connexion-coach|mdp-perdu-coach)\.html$/.test(page) ? "coach" :
    /^(?:responsable-parc|connexion-parc|mdp-perdu-parc)\.html$/.test(page) ? "parc" : "public";

  const isGithub =
    host === "ashdhe.github.io" ||
    host === "huguespavret.github.io";

  const githubOrigin = "https://" + host;

  const CONFIG = {
    github: {
      publicBase: githubOrigin + "/LCDP_public",
      objetBase: githubOrigin + "/LCDP_public/OBJET",
      membreBase: githubOrigin + "/LCDP_membre",
      parcBase: githubOrigin + "/LCDP_membre",
      coachBase: githubOrigin + "/LCDP_membre",
      adminBase: githubOrigin + "/LCDP_admin"
    },

    production: {
      publicBase: "https://lacleduparc.fr",
      objetBase: "https://lacleduparc.fr/OBJET",
      membreBase: "https://membre.lacleduparc.fr",
      parcBase: "https://membre.lacleduparc.fr",
      coachBase: "https://membre.lacleduparc.fr",
      adminBase: "https://admin.lacleduparc.fr"
    }
  };

  const active = isGithub ? CONFIG.github : CONFIG.production;

  const WORKERS = {
    mdptokenz: "https://mdptokenz-api.lacleduparc.fr",
    connexionMembre: "https://connexion-membre-api.lacleduparc.fr",
    formInscriptionMembre: "https://form-inscription-membre-api.lacleduparc.fr",
    la: "https://la-api.lacleduparc.fr",
    userRouteur: "https://user-routeur-api.lacleduparc.fr",
    laCleDuParc: "https://la-cle-du-parc-api.lacleduparc.fr",
    ficheParc: "https://fiche-parc-api.lacleduparc.fr",
    editingAdmin: "https://editing-admin-api.lacleduparc.fr",
    editingAdminFallback: "https://w-editing-admin.hugues-pavret.workers.dev"
  };

  function buildUrl(base, path) {
    return base.replace(/\/$/, "") + "/" + String(path || "").replace(/^\/+/, "");
  }

  window.SITE_CONFIG = {
    publicBaseUrl: active.publicBase,
    siteBase: active.publicBase,
    objetBaseUrl: active.objetBase,

    membreBaseUrl: active.membreBase,
    parcBaseUrl: active.parcBase,
    coachBaseUrl: active.coachBase,
    adminBaseUrl: active.adminBase,

    workerMdptokenzUrl: WORKERS.mdptokenz,
    workerMdptokenzCoachUrl: "https://mdptokenz-coach-api.lacleduparc.fr",
    workerMdptokenzTunnelUrl: tunnelCoach ? "https://mdptokenz-coach-api.lacleduparc.fr" : WORKERS.mdptokenz,
    workerConnexionMembreUrl: WORKERS.connexionMembre,
    workerConnexionParcUrl: "https://connexion-parc-api.lacleduparc.fr",
    workerConnexionCoachUrl: "https://connexion-coach-api.lacleduparc.fr",
    workerFormInscriptionMembreUrl: WORKERS.formInscriptionMembre,
    workerUserRouteurUrl: WORKERS.userRouteur,
    workerLaCleDuParcUrl: WORKERS.laCleDuParc,
    workerLaUrl: WORKERS.la,
    workerFicheParcUrl: WORKERS.ficheParc,
    workerEditingAdminUrl: WORKERS.editingAdmin,
    workerEditingAdminFallbackUrl: WORKERS.editingAdminFallback,
    WORKER_LA_URL: WORKERS.la,
    WORKER_FICHE_PARC_URL: WORKERS.ficheParc,
    WORKER_EDITING_ADMIN_URL: WORKERS.editingAdmin,
    WORKER_EDITING_ADMIN_FALLBACK_URL: WORKERS.editingAdminFallback,

    PUBLIC_BASE: active.publicBase,
    SITE_BASE: active.publicBase,
    OBJET_BASE: active.objetBase,
    MEMBRE_BASE: active.membreBase,
    PARC_BASE: active.parcBase,
    COACH_BASE: active.coachBase,
    ADMIN_BASE: active.adminBase,

    WORKER_MDPTOKENZ_URL: WORKERS.mdptokenz,
    WORKER_CONNEXION_MEMBRE_URL: WORKERS.connexionMembre,
    WORKER_FORM_INSCRIPTION_MEMBRE_URL: WORKERS.formInscriptionMembre,
    WORKER_USER_ROUTEUR_URL: WORKERS.userRouteur,
    WORKER_LA_CLE_DU_PARC_URL: WORKERS.laCleDuParc,
    W_LA_CLE_DU_PARC_URL: WORKERS.laCleDuParc,

    normaliserRedirectionCompte(value) {
      try {
        const u = new URL(value);
        const p = u.pathname.replace(/^\/LCDP_(?:coach|parc)(?=\/)/, "");
        if (/^\/ESPACE-(?:COACH|PARC)\//.test(p) && (["https://coach.lacleduparc.fr", "https://parc.lacleduparc.fr"].includes(u.origin) || (["https://ashdhe.github.io", "https://huguespavret.github.io"].includes(u.origin) && /^\/LCDP_(?:coach|parc)\//.test(u.pathname)))) return buildUrl(active.membreBase,p)+u.search+u.hash;
      } catch {}
      return value;
    },

    publicUrl(path) {
      return buildUrl(active.publicBase, path);
    },

    objetUrl(path) {
      return buildUrl(active.objetBase, path);
    },

    membreUrl(path) {
      return buildUrl(active.membreBase, path);
    },

    parcUrl(path) {
      return buildUrl(active.parcBase, path);
    },

    coachUrl(path) {
      return buildUrl(active.coachBase, path);
    },

    adminUrl(path) {
      return buildUrl(active.adminBase, path);
    },

    apiUrl(workerSubdomain) {
      return "https://" + workerSubdomain + ".lacleduparc.fr";
    }
  };

  // Le verrou « Ma Clé » est contrôlé exclusivement dans les espaces authentifiés.
  // Le site public ne sonde pas /lock-status et ne modifie pas window.fetch.
})();


// Contrôleur d’infobulles commun, sans style local ni duplication.
(() => {
  "use strict";
  if (window.LCDPInfobulles || document.querySelector("script[data-lcdp-infobulles]")) return;
  const script = document.createElement("script");
  script.src = window.SITE_CONFIG.objetUrl("/JSBASE/lcdp-tooltip.js");
  script.setAttribute("data-lcdp-infobulles", "");
  script.addEventListener("error", () => { script.remove(); console.error("Contrôleur d’infobulles indisponible."); }, {once:true});
  document.head.appendChild(script);
})();

// Favicon commun des espaces professionnels (sans effet sur l'authentification).
(() => {
  "use strict";
  if (document.querySelector("script[data-lcdp-favicon-espace]")) return;
  const script = document.createElement("script");
  script.src = window.SITE_CONFIG.objetUrl("/JSBASE/lcdp-favicon-espace.js");
  script.setAttribute("data-lcdp-favicon-espace", "");
  document.head.appendChild(script);
})();

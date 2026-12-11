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

  function construireUrlRessource(chemin) {
    if (!chemin) return chemin;

    if (
      chemin.startsWith("/OBJET/") ||
      chemin.startsWith("OBJET/") ||
      chemin.startsWith("/IMAG/") ||
      chemin.startsWith("IMAG/") ||
      chemin.startsWith("/HTMLBASE/") ||
      chemin.startsWith("HTMLBASE/") ||
      chemin.startsWith("/JSBASE/") ||
      chemin.startsWith("JSBASE/") ||
      chemin.startsWith("/DATA/") ||
      chemin.startsWith("DATA/")
    ) {
      return construireUrlObjet(chemin);
    }

    return construireUrlSite(chemin);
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

  function construireUrlsRessource(chemin) {
    if (!chemin) return [];

    const urls = [];
    const ajouterUrl = (url) => {
      if (url && !urls.includes(url)) {
        urls.push(url);
      }
    };

    ajouterUrl(construireUrlRessource(chemin));

    if (
      chemin.startsWith("/OBJET/") ||
      chemin.startsWith("OBJET/") ||
      chemin.startsWith("/IMAG/") ||
      chemin.startsWith("IMAG/")
    ) {
      const cheminObjet = chemin
        .replace(/^\/+/, "")
        .replace(/^OBJET\/+/, "");

      ajouterUrl(construireUrlSite("/OBJET/" + cheminObjet));
      ajouterUrl("../OBJET/" + cheminObjet);
    }

    return urls;
  }

  function appliquerSourceImage(image, chemin) {
    const urls = construireUrlsRessource(chemin);
    const urlsImageDefaut = construireUrlsRessource(
      "/IMAG/PARC/cardlogo.webp"
    );

    urlsImageDefaut.forEach((url) => {
      if (url && !urls.includes(url)) {
        urls.push(url);
      }
    });

    let indexUrl = 0;

    if (urls.length === 0) {
      image.removeAttribute("src");
      return;
    }

    image.onerror = () => {
      indexUrl += 1;

      if (indexUrl >= urls.length) {
        image.onerror = null;
        return;
      }

      image.src = urls[indexUrl];
    };

    image.src = urls[0];
  }

  function creerCarteGalerie(carte) {
    const article = document.createElement("article");
    article.className = "lcdp-box-galerie__card";

    const titre = document.createElement("h3");
    titre.className = "lcdp-box-galerie__card-title";
    titre.textContent = carte.titre || "";

    const image = document.createElement("img");
    image.className = "lcdp-box-galerie__image";
    image.alt = carte.imageAlt || "";
    image.loading = "lazy";
    image.decoding = "async";
    if (carte.lienImage) {
      // Inventaire : ouvrir le fichier réel, sans substituer une image de secours.
      const lien = document.createElement("a");
      lien.href = construireUrlRessource(carte.imageSrc);
      lien.target = "_blank";
      lien.rel = "noopener noreferrer";
      lien.setAttribute("aria-label", carte.imageAlt || "Ouvrir l’image");
      image.addEventListener("error", () => {
        image.hidden = true;
        lien.textContent = "Image indisponible — ouvrir le fichier";
      }, {once:true});
      image.src = lien.href;
      lien.append(image);
      article.append(titre, lien);
    } else if (carte.sansImageSecours === true) {
      image.addEventListener("error", () => article.remove(), {once:true});
      image.src = construireUrlRessource(carte.imageSrc);
      article.append(titre, image);
    } else {
      appliquerSourceImage(image, carte.imageSrc || "");
      article.append(titre, image);
    }
    titre.hidden = !carte.titre;

    if (carte.imageLegende) {
      const legende = document.createElement("p");
      legende.className = "lcdp-box-galerie__legend";
      legende.textContent = carte.imageLegende;
      article.appendChild(legende);
    }

    const texte = document.createElement("p");
    texte.className = "lcdp-box-galerie__text";
    texte.textContent = carte.texte || "";

    texte.hidden = !carte.texte;
    article.appendChild(texte);

    return article;
  }

  async function ajouterGalerie(slotId, configuration) {
    const slot =
      typeof slotId === "string"
        ? document.getElementById(slotId)
        : slotId;

    if (!slot || !configuration) {
      return;
    }

    slot.innerHTML = "";

    const fragment = await chargerFragmentObjet("/HTMLBASE/03-galerie.html");
    slot.appendChild(fragment);

    const galerie = slot.querySelector("[data-lcdp-box-galerie]");
    const titre = slot.querySelector("[data-lcdp-galerie-title]");
    const liste = slot.querySelector("[data-lcdp-galerie-list]");

    if (!galerie || !titre || !liste) {
      throw new Error("Structure du bloc galerie V3 incomplète.");
    }

    if (configuration.ariaLabel) {
      galerie.setAttribute("aria-label", configuration.ariaLabel);
    }

    titre.textContent = configuration.titre || "";
    if (configuration.masquerTitre === true) titre.closest("header").hidden = true;
    liste.innerHTML = "";

    if (Array.isArray(configuration.cartes)) {
      configuration.cartes.forEach((carte) => {
        liste.appendChild(creerCarteGalerie(carte));
      });
    }
  }

  // Référence unique des noms de parc sur les photos.
  function nomParcPhoto(valeur) {
    const nom = String(valeur || "").replace(/\s+/g, " ").trim()
      .replace(/^(?:parc\b(?:\s+(?:(?:de|du|des)\b|d[’']))?\s*)+/i, "").trim();
    return ("PARC DE " + (nom || "NOM INCONNU")).toLocaleUpperCase("fr-FR");
  }

  // Inventaire en lecture seule du dépôt public : aucun catalogue parallèle.
  // Les URL des images restent celles de l'objet, pas les URL de téléchargement GitHub.
  async function inventorierImagesParc(departement, nomParc, urlObjet = construireUrlObjet) {
    const dpt = String(departement || "").trim().toUpperCase().replace(/\s+/g,"").replace(/^[1-9]$/,v=>"0"+v);
    const nom = String(nomParc || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^_+|_+$/g,"");
    if (!dpt || !nom || !/^[0-9]{2,3}$|^2[AB]$/.test(dpt)) throw Error("Identité du parc incomplète.");
    const racine = "OBJET/IMAG/PARC/" + dpt + "/" + nom;
    const api = "https://api.github.com/repos/AshDhe/LCDP_public/contents/";
    const encode = chemin => chemin.split("/").map(encodeURIComponent).join("/");
    const images = [];
    async function lireDossier(chemin, initial = false) {
      const reponse = await fetch(api + encode(chemin), {cache:"no-cache", credentials:"omit", signal:AbortSignal.timeout(15000)});
      if (initial && reponse.status === 404) return;
      if (!reponse.ok) throw Error("Inventaire indisponible (HTTP " + reponse.status + ").");
      const items = await reponse.json();
      if (!Array.isArray(items) || items.length >= 1000) throw Error("Inventaire incomplet : dossier non énumérable intégralement.");
      for (const item of items) {
        if (typeof item.path !== "string" || !item.path.startsWith(chemin + "/") || item.path.slice(chemin.length+1).includes("/")) throw Error("Entrée de dossier invalide.");
        if (item.type === "dir") await lireDossier(item.path);
        else if (item.type === "file" && /\.(?:webp|jpe?g|png|avif|gif|svg|bmp|tiff?|ico|heic|heif)$/i.test(item.name)) {
          images.push({titre:item.name, imageAlt:item.name, imageSrc:urlObjet("/"+encode(item.path.slice("OBJET/".length))), lienImage:true});
        }
      }
    }
    await lireDossier(racine, true);
    return images.sort((a,b)=>Number(b.titre.toLowerCase()==="card1.webp")-Number(a.titre.toLowerCase()==="card1.webp")||a.titre.localeCompare(b.titre,"fr",{numeric:true})||a.imageSrc.localeCompare(b.imageSrc));
  }

  window.LCDP_inventorierImagesParc = inventorierImagesParc;
  window.LCDP_nomParcPhoto = nomParcPhoto;
  window.LCDP_ajouterGalerie = ajouterGalerie;
})();

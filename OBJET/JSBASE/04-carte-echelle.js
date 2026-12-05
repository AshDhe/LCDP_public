/* Echelle fixe de 10 km pour l'objet carte dynamique, projection Mercator LCDP (monde = 1000). */
(() => {
  "use strict";
  if (window.LCDP_carteEchelle) return;

  const DISTANCE_KM = 10;
  const RAYON_TERRE_KM = 6371.0088;
  const MONDE = 1000;
  const instances = new WeakMap();

  // Les marqueurs représentent une zone indicative, jamais le point GPS exact.
  // Maille stable de 0,1° : le zoom ne révèle pas de décimales supplémentaires.
  function pointParcApproximatif(longitude, latitude) {
    if (longitude == null || latitude == null ||
        String(longitude).trim() === "" || String(latitude).trim() === "") return null;
    const lon = Number(longitude);
    const lat = Number(latitude);
    if (!Number.isFinite(lon) || !Number.isFinite(lat) ||
        Math.abs(lon) > 180 || Math.abs(lat) > 90) return null;
    const lonZone = Math.round(lon * 10) / 10;
    const latZone = Math.max(-85.05112878, Math.min(85.05112878, Math.round(lat * 10) / 10));
    const phi = latZone * Math.PI / 180;
    return {
      x: (lonZone + 180) * MONDE / 360,
      y: (0.5 - Math.asinh(Math.tan(phi)) / (2 * Math.PI)) * MONDE
    };
  }

  function rayonMarqueurParc(uniteEcran, actif = false) {
    return 18 * uniteEcran * (actif ? 1.3 : 1);
  }

  function longueurProjetee(latitude) {
    const cos = Math.cos(latitude);
    const rapport = Math.sin(DISTANCE_KM / (2 * RAYON_TERRE_KM)) / cos;
    return rapport > 0 && rapport <= 1
      ? 2 * Math.asin(rapport) * MONDE / (2 * Math.PI)
      : NaN;
  }

  function initialiser(carte) {
    if (!carte || instances.has(carte)) return instances.get(carte);
    const svg = carte.querySelector("[data-lcdp-carte-svg]");
    const echelle = carte.querySelector("[data-lcdp-carte-echelle]");
    const barre = echelle?.querySelector("[data-lcdp-carte-echelle-barre]");
    const libelle = echelle?.querySelector("[data-lcdp-carte-echelle-libelle]");
    const shell = echelle?.parentElement;
    if (!svg || !echelle || !barre || !libelle || !shell) return;

    function actualiser() {
      const largeur = shell.clientWidth;
      const hauteur = shell.clientHeight;
      const rect = svg.getBoundingClientRect();
      const vb = svg.viewBox.baseVal;
      if (!(largeur > 0 && hauteur > 0 && rect.width > 0 && rect.height > 0 && vb.width > 0 && vb.height > 0)) {
        echelle.hidden = true;
        echelle.setAttribute("hidden", "");
        return;
      }

      // Le SVG principal est en xMidYMid meet, avec la même échelle sur X et Y.
      const pixelsParUnite = Math.min(rect.width / vb.width, rect.height / vb.height);
      const shellRect = shell.getBoundingClientRect();
      const yBarre = shellRect.top + shell.clientTop + hauteur - 9;
      const yProjete = vb.y + vb.height / 2 + (yBarre - rect.top - rect.height / 2) / pixelsParUnite;
      // Latitude locale à la hauteur de la graduation (Mercator inverse).
      const y = Math.max(0, Math.min(MONDE, Math.max(vb.y, Math.min(vb.y + vb.height, yProjete))));
      const latitude = Math.atan(Math.sinh(Math.PI * (1 - 2 * y / MONDE)));
      const longueur = longueurProjetee(latitude) * pixelsParUnite;
      const x = 12;
      echelle.setAttribute("viewBox", "0 0 " + largeur + " 32");
      libelle.setAttribute("x", String(x));
      // Ne jamais masquer la légende entière à cause du zoom.
      // Si dix kilomètres ne tiennent pas, le libellé reste visible sans
      // dessiner une graduation fausse ou tronquée.
      if (!Number.isFinite(longueur) || longueur <= 0 || x + longueur > largeur - 12) {
        barre.removeAttribute("d");
        libelle.textContent = "10 km (hors cadre)";
      } else {
        barre.setAttribute("d", "M " + x + " 19 V 23 H " + (x + longueur) + " V 19");
        libelle.textContent = "10 km";
      }
      echelle.removeAttribute("hidden");
    }

    const mutations = new MutationObserver(actualiser);
    mutations.observe(svg, { attributes: true, attributeFilter: ["viewBox", "preserveAspectRatio"] });
    const dimensions = typeof ResizeObserver === "function" ? new ResizeObserver(actualiser) : null;
    dimensions?.observe(shell);
    dimensions?.observe(svg);
    window.addEventListener("resize", actualiser);
    const controleur = {
      actualiser,
      detruire() {
        mutations.disconnect();
        dimensions?.disconnect();
        window.removeEventListener("resize", actualiser);
        instances.delete(carte);
      }
    };
    instances.set(carte, controleur);
    actualiser();
    return controleur;
  }
  window.LCDP_carteEchelle = Object.freeze({ initialiser, pointParcApproximatif, rayonMarqueurParc });
})();

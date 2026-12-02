(() => {
  "use strict";
  const ns = "http://www.w3.org/2000/svg";
  const scriptUrl = document.currentScript.src;
  const urlObjet = chemin => new URL("../" + chemin, scriptUrl).href;
  const etatsAutorises = new Set(["oui", "en cours", ""]);
  const projectUrl = "https://wlhxmlsbezlxmqwykjrr.supabase.co";
  const publishableKey = "sb_publishable_9LLDVcohdp9KYkcdjcjVkw_N3lk4M7q";
  let ressources;

  function projeter(lon, lat) {
    const sinus = Math.sin(Math.max(-85.05112878, Math.min(85.05112878, lat)) * Math.PI / 180);
    return [(lon + 180) / 360 * 1000, (0.5 - Math.log((1 + sinus) / (1 - sinus)) / (4 * Math.PI)) * 1000];
  }

  async function charger(url, options, json) {
    const reponse = await fetch(url, options);
    if (!reponse.ok) throw new Error("Ressource de la carte nationale indisponible.");
    return json ? reponse.json() : reponse.text();
  }

  async function chargerRessources() {
    const [html, geo, rows] = await Promise.all([
      charger(urlObjet("HTMLBASE/01-box-carte-nationale.html?v=20261202-carte-nationale-v1"), { cache: "no-cache" }, false),
      charger(window.SITE_CONFIG.objetUrl("/DATA/04-carte-dynamique.geojson"), undefined, true),
      charger(projectUrl + "/rest/v1/dptmt?select=code,presence&order=code", {
        headers: { apikey: publishableKey, Accept: "application/json" },
        cache: "no-store", credentials: "omit"
      }, true)
    ]);
    const template = document.createElement("template");
    template.innerHTML = html.trim();
    const modele = template.content.querySelector("[data-lcdp-box-carte-nationale]");
    if (!modele || !modele.querySelector("[data-lcdp-carte-nationale-svg]")) {
      throw new Error("Gabarit de carte nationale incomplet.");
    }
    if (!Array.isArray(rows) || !Array.isArray(geo?.features) ||
        rows.length !== 96 || geo.features.length !== 96) {
      throw new Error("Référentiel incomplet.");
    }
    const etats = new Map(rows.map(r => [String(r.code), r.presence ?? ""]));
    const codesGeo = new Set(geo.features.map(f => String(f.properties.code)));
    if (etats.size !== 96 || codesGeo.size !== 96 || geo.features.some(f => !etats.has(String(f.properties.code)))) {
      throw new Error("Codes départementaux incohérents.");
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const traces = [];
    for (const f of geo.features) {
      const etat = etats.get(String(f.properties.code));
      if (!etatsAutorises.has(etat)) throw new Error("Statut inconnu.");
      const polygons = f.geometry.type === "Polygon" ? [f.geometry.coordinates] :
        f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [];
      const d = polygons.flatMap(p => p.map(ring => ring.map((coord, i) => {
        const [x, y] = projeter(coord[0], coord[1]);
        if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("Coordonnée invalide.");
        minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
        return (i === 0 ? "M" : "L") + x.toFixed(5) + " " + y.toFixed(5);
      }).join(" ") + " Z")).join(" ");
      if (!d) throw new Error("Géométrie manquante.");
      traces.push({ d, etat });
    }
    const marge = Math.max(maxX - minX, maxY - minY) * 0.025;
    const viewBox = [minX - marge, minY - marge, maxX - minX + 2 * marge, maxY - minY + 2 * marge];
    if (!viewBox.every(Number.isFinite) || viewBox[2] <= 0 || viewBox[3] <= 0) throw new Error("Emprise invalide.");
    return { modele, traces, viewBox: viewBox.join(" ") };
  }

  async function initialiser(slot) {
    if (slot.dataset.lcdpCarteNationaleInitialisee) return;
    slot.dataset.lcdpCarteNationaleInitialisee = "true";
    slot.setAttribute("aria-busy", "true");
    slot.replaceChildren();
    try {
      if (!ressources) ressources = chargerRessources();
      const { modele, traces, viewBox } = await ressources;
      const carte = modele.cloneNode(true);
      const svg = carte.querySelector("[data-lcdp-carte-nationale-svg]");
      const fragment = document.createDocumentFragment();
      for (const trace of traces) {
        const chemin = document.createElementNS(ns, "path");
        chemin.setAttribute("d", trace.d);
        chemin.setAttribute("data-presence", trace.etat);
        // Aucun title, texte, nom, numéro, tabindex ni gestionnaire de survol.
        fragment.append(chemin);
      }
      svg.setAttribute("viewBox", viewBox);
      svg.replaceChildren(fragment);
      svg.removeAttribute("hidden");
      slot.replaceChildren(carte);
    } catch (erreur) {
      console.error("Carte nationale :", erreur);
      const statut = document.createElement("p");
      statut.className = "lcdp-carte-nationale__statut";
      statut.setAttribute("role", "status");
      statut.textContent = "Carte nationale momentanément indisponible.";
      slot.replaceChildren(statut);
    } finally {
      slot.removeAttribute("aria-busy");
    }
  }

  function demarrer() {
    document.querySelectorAll("[data-lcdp-carte-nationale-slot], [data-lcdp-carte-presence]").forEach(initialiser);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", demarrer, { once: true });
  } else {
    demarrer();
  }
})();

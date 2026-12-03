/* Verrou de navigation des tunnels LCDP.
 * Un seul dispositif de cadre et de garde navigateur, sans logique métier.
 * Les appels imbriqués (réservation dans ABO-RÉZA, etc.) possèdent chacun leur bail.
 * Le navigateur conserve la maîtrise de ses commandes natives et de la fermeture d'onglet. */
(() => {
  "use strict";
  if (window.LCDP_verrouTunnel) return;
  const classe = "lcdp-app-wriper--sans";
  const cadres = new Map();
  let total = 0, url, etat, activation = false;
  function armer() {
    url = window.location.href;
    etat = {...window.history.state, lcdpTunnel: true};
    window.history.pushState(etat, "", url);
  }
  function rearmer(e) {
    if (!total || activation || !e.isTrusted || !window.navigator?.userActivation?.hasBeenActive) return;
    activation = true;
    armer();
  }
  function retour(e) {
    if (!total) return;
    e.stopImmediatePropagation();
    window.history.pushState(etat, "", url);
  }
  function clavier(e) {
    if (!total) return;
    rearmer(e);
    const reculer = e.key === "BrowserBack" || (e.altKey && e.key === "ArrowLeft") ||
      (e.metaKey && e.key === "[");
    if (e.key !== "Escape" && !reculer) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  function annulationNative(e) {
    if (!total) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  function activer(wrapper = document.querySelector(".lcdp-app-wrapper")) {
    if (!wrapper?.classList) throw Error("Wrapper de tunnel indisponible.");
    let cadre = cadres.get(wrapper);
    if (!cadre) {
      const slots = [...wrapper.children].filter(e => e.id === "lcdp-bandeau-slot" || e.id === "lcdp-footer-slot" ||
        e.classList.contains("lcdp-box-bandeau-nav") || e.classList.contains("lcdp-box-footer"));
      cadre = {nombre:0,classeInitiale:wrapper.classList.contains(classe),
        slots:slots.map(e=>({e,hidden:e.hidden,inert:e.inert}))};
      cadres.set(wrapper,cadre);
      wrapper.classList.add(classe);
      cadre.slots.forEach(({e})=>{e.hidden=true;e.inert=true;});
    }
    cadre.nombre++;
    if (++total === 1) {
      activation = !window.navigator?.userActivation || window.navigator.userActivation.hasBeenActive;
      try { armer(); } catch (e) { console.warn("Historique du tunnel indisponible :",e); }
    }
    let ferme = false;
    return () => {
      if (ferme) return;
      ferme = true;
      total--;
      if (--cadre.nombre === 0) {
        if (!cadre.classeInitiale) wrapper.classList.remove(classe);
        cadre.slots.forEach(({e,hidden,inert})=>{if(e.isConnected){e.hidden=hidden;e.inert=inert;}});
        cadres.delete(wrapper);
      }
    };
  }
  // Les écouteurs sont posés une fois, en capture, avant les scripts métier.
  window.addEventListener("click",rearmer,true);
  window.addEventListener("keydown",clavier,true);
  window.addEventListener("popstate",retour,true);
  document.addEventListener("cancel",annulationNative,true);
  window.LCDP_verrouTunnel = Object.freeze({activer,actif:()=>total>0});
  function initialiser() {
    for (const wrapper of document.querySelectorAll(".lcdp-app-wrapper[data-lcdp-tunnel]")) activer(wrapper);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded",initialiser,{once:true});
  else initialiser();
})();

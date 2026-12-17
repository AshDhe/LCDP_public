import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const lire = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const code = lire("OBJET/JSBASE/lcdp-navigation-retour.js");
const base = "https://lacleduparc.fr/ESPACE-PUBLIC/";
const accueil = base + "accueil-public.html";

function simuler(page, { precedente, referent = "", navigationAPI = true } = {}) {
  let clic, destination, cle;
  const courant = new URL(base + page);
  const window = {
    location: { origin: courant.origin, pathname: courant.pathname, href: courant.href,
      replace(url) { destination = url; } },
    history: {},
    navigation: navigationAPI ? {
      currentEntry: { index: precedente ? 1 : 0, key: "courant", url: courant.href },
      entries() { return precedente ? [{ index: 0, key: "origine", url: precedente }, this.currentEntry] : [this.currentEntry]; },
      traverseTo(key) { cle = key; return { finished: Promise.resolve() }; }
    } : undefined
  };
  const document = { referrer: referent, addEventListener(type, cb) { if (type === "click") clic = cb; } };
  vm.runInNewContext(code, { window, document, URL });
  const lien = { href: accueil, hasAttribute() { return false; } };
  let intercepte = false;
  clic({ button: 0, target: { closest() { return lien; } }, preventDefault() { intercepte = true; } });
  return { intercepte, destination, cle, api: window.LCDP_NAVIGATION_RETOUR };
}

for (const page of ["coach.html", "responsable-parc.html"]) {
  test(page + " : lien de retour gris avant le titre et script partagé", () => {
    const html = lire("ESPACE-PUBLIC/" + page);
    assert.match(html, /class="lcdp-editorial-page-heading"[\s\S]*?class="lcdp-editorial-back-link"[^>]*data-lcdp-retour[\s\S]*?Retour à la page précédente[\s\S]*?<h1/);
    assert.match(html, /href="\.\/accueil-public\.html"/);
    assert.match(html, /src="\.\.\/OBJET\/JSBASE\/lcdp-navigation-retour\.js"/);
  });
  test(page + " : retour réel vers Hello ou Association", () => {
    for (const origine of ["hello.html", "association.html", "le-club.html?source=association#coachs"]) {
      const r = simuler(page, { precedente: base + origine });
      assert.equal(r.intercepte, true);
      assert.equal(r.cle, "origine");
      assert.equal(r.api.precedente().url, base + origine);
    }
  });
  test(page + " : retour par référent sans Navigation API", () => {
    const origine = base + "association.html?source=club#soutien-parcs";
    const r = simuler(page, { navigationAPI: false, referent: origine });
    assert.equal(r.intercepte, true);
    assert.equal(r.destination, origine);
  });
  test(page + " : le lien d'accueil reste le repli sans origine publique sûre", () => {
    for (const origine of [undefined, "https://exemple.org/ESPACE-PUBLIC/hello.html", "https://lacleduparc.fr/ESPACE-MEMBRE/accueil-membre.html", base + "hello.html?token=exemple"]) {
      const r = simuler(page, { precedente: origine });
      assert.equal(r.intercepte, false);
      assert.equal(r.cle, undefined);
      assert.equal(r.destination, undefined);
    }
  });
}

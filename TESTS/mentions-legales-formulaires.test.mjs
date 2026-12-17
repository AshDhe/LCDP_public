import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const lire = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const source = lire("OBJET/JSBASE/documents-legaux.js");
const css = lire("OBJET/CSSBASE/lcdp-boite-dialogue.css");
const origine = "https://lacleduparc.fr";
const urlMentions = origine + "/ESPACE-PUBLIC/mentions-legales.html";
const formulaires = [
  ["formulaire-liste-attente.html", "lcdp-page-formulaire-liste-attente"],
  ["responsable-parc.html", "lcdp-page-contact-parc"],
  ["coach.html", "lcdp-page-contact-coach"]
];

function simuler(page, classe, reponse, sourceParam = "") {
  const requetes = [], destinations = [], listeners = {};
  const classes = new Set([classe]);
  class Noeud {
    constructor() { this.children = []; this.isConnected = true; }
    setAttribute() {}
    addEventListener() {}
    appendChild(n) { this.children.push(n); }
    querySelector() { return null; }
    querySelectorAll() { return []; }
    focus() {}
    remove() { this.isConnected = false; }
  }
  const slot = new Noeud();
  const document = {
    body: { classList: {
      contains: c => classes.has(c),
      add: c => classes.add(c),
      remove: c => classes.delete(c)
    }},
    getElementById: id => id === "lcdp-lightbox-slot" ? slot : null,
    createElement: () => new Noeud(),
    querySelector: sel => sel === "[data-lcdp-legal-lightbox]" ? slot.children.at(-1) : null,
    addEventListener: (type, cb) => { listeners[type] = cb; },
    removeEventListener() {}
  };
  const window = {
    location: {
      origin: origine,
      href: origine + "/ESPACE-PUBLIC/" + page + sourceParam,
      assign: url => destinations.push(url)
    },
    SITE_CONFIG: {
      publicUrl: path => origine + path,
      workerEditingAdminUrl: "https://editing-admin-api.lacleduparc.fr",
      workerEditingAdminFallbackUrl: "https://fallback.example"
    },
    setTimeout, clearTimeout
  };
  vm.runInNewContext(source, {
    document, window, URL, AbortController, console,
    fetch: async (url, options) => {
      requetes.push({ url, options });
      if (url === urlMentions) {
        if (reponse instanceof Error) throw reponse;
        return reponse;
      }
      return { ok: true, json: async () => ({ success: true, titre: "Mentions légales", blocs: [{}] }) };
    }
  });
  return { api: window.LCDP_DOCUMENTS_LEGAUX, requetes, destinations, classes, slot, listeners };
}

const autorise = { ok: true, redirected: false, text: async () => lire("ESPACE-PUBLIC/mentions-legales.html") };
const refuse = { ok: false, status: 0, type: "opaqueredirect" };
const verification = t => {
  const { url, options } = t.requetes[0];
  assert.equal(url, urlMentions);
  assert.equal(options.credentials, "same-origin");
  assert.equal(options.redirect, "manual");
  assert.equal(options.cache, "no-store");
};

for (const [page, classe] of formulaires) {
  test(page + " : session publique valide, page autonome même avec source=hello", async () => {
    const t = simuler(page, classe, autorise, "?source=hello");
    await t.api.ouvrirMentionsLegales();
    verification(t);
    assert.deepEqual(t.destinations, [urlMentions]);
    assert.equal(t.slot.children.length, 0);
    assert.equal(t.requetes.length, 1);
  });

  test(page + " : accès refusé, wrapper de Hello même depuis une autre origine", async () => {
    const t = simuler(page, classe, refuse, "?source=association");
    await t.api.ouvrirMentionsLegales();
    verification(t);
    assert.deepEqual(t.destinations, []);
    assert.equal(t.classes.has("lcdp-legal-lightbox-open"), true);
    assert.equal(t.slot.children[0].className, "lcdp-legal-lightbox");
    assert.equal(t.slot.children[0].children[0].className, "lcdp-legal-lightbox__card");
    assert.equal(t.requetes[1].url, "https://editing-admin-api.lacleduparc.fr/public/mentions-legales");
    t.api.fermerMentionsLegales();
    assert.equal(t.classes.has("lcdp-legal-lightbox-open"), false);
  });

  test(page + " : réponse inattendue ou réseau indisponible, aucune navigation", async () => {
    for (const reponse of [
      { ok: true, redirected: false, text: async () => lire("ESPACE-PUBLIC/hello.html") },
      { ok: true, redirected: true },
      new Error("Hors ligne")
    ]) {
      const t = simuler(page, classe, reponse);
      await t.api.ouvrirMentionsLegales();
      assert.deepEqual(t.destinations, []);
      assert.equal(t.classes.has("lcdp-legal-lightbox-open"), true);
    }
  });
}

test("Hello : wrapper direct, sans sondage de l'espace public", async () => {
  const t = simuler("hello.html", "lcdp-page-hello", autorise);
  await t.api.ouvrirMentionsLegales();
  assert.equal(t.requetes.length, 1);
  assert.equal(t.requetes[0].url, "https://editing-admin-api.lacleduparc.fr/public/mentions-legales");
  assert.deepEqual(t.destinations, []);
  assert.equal(t.classes.has("lcdp-legal-lightbox-open"), true);
});

test("Page publique ordinaire : le lien naturel des mentions n'est pas intercepté", () => {
  const t = simuler("association.html", "lcdp-page-association", autorise);
  t.listeners.click({ target: { closest() { throw new Error("Lien intercepté"); } }, preventDefault() { throw new Error("Navigation bloquée"); } });
  assert.equal(t.requetes.length, 0);
});

test("Mentions légales : gabarit commun, variante étroite réservée à la protection des mineurs", () => {
  const selecteur = 'body.lcdp-page-hello #lcdp-lightbox-slot > [data-lcdp-legal-lightbox]:where(:has(> .lcdp-legal-lightbox__card > .lcdp-legal-lightbox__close[aria-label="Fermer la protection des mineurs"]))';
  assert.equal(css.split(selecteur).length - 1, 4);
  assert.match(source, /setAttribute\("aria-label", "Fermer la protection des mineurs"\)/);
  assert.match(css, /\.lcdp-legal-lightbox__card\s*\{\s*position: relative;\s*width: min\(100%, 920px\)/);
  assert.ok(!css.includes('body:is(.lcdp-page-hello, .lcdp-page-formulaire-liste-attente, .lcdp-page-contact-coach, .lcdp-page-contact-parc) #lcdp-lightbox-slot > [data-lcdp-legal-lightbox]'));
  assert.ok(lire("ESPACE-PUBLIC/hello.html").includes('id="lcdp-lightbox-slot"'));
  for (const [page, classe] of formulaires) {
    const html = lire("ESPACE-PUBLIC/" + page);
    assert.ok(html.includes(classe));
    assert.ok(html.includes('id="lcdp-lightbox-slot"'));
  }
});

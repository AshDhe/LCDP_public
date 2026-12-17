import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const lire = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const cheminCommun = "ESPACE-PUBLIC/page-contact-public.js";
const origine = "https://lacleduparc.fr";

for (const [page, classe, script, fonction, noms] of [
  ["coach", "lcdp-page-contact-coach", "contact-coach.js", "LCDP_initialiserContactCoach", ["nomcoach", "prenomcoach", "emailcoach", "telcoach", "metiercoach", "dptmtcoach"]],
  ["responsable-parc", "lcdp-page-contact-parc", "contact-resparc.js", "LCDP_initialiserContactResparc", ["nomresp", "prenomresp", "emailresp", "telresp", "nomparccontact", "dptmtresp"]]
]) {
  test(page + " : point d'entrée historique autorisé et chargement du formulaire spécifique", async () => {
    const html = lire("ESPACE-PUBLIC/" + page + ".html");
    assert.ok(html.includes('src="./page-contact-public.js"'));
    assert.ok(!html.includes('src="./' + page + '.js"'));
    let resolveReady, form = null;
    const pret = new Promise(resolve => { resolveReady = resolve; });
    const chargements = [];
    const attente = { hidden: false };
    const erreur = { hidden: true };
    const contenu = { hidden: true, querySelector() { return form; } };
    const callbacks = {};
    let observeur;
    const document = {
      body: { classList: { contains: cls => cls === classe }, appendChild(element) {
        chargements.push(element.src);
        queueMicrotask(() => element.onload());
      }},
      createElement: () => ({ dataset: {} }),
      querySelector: sel => sel === "#lcdp-contact-erreur button" ? { addEventListener() {} } : null,
      getElementById: id => ({ "lcdp-contact-attente": attente, "lcdp-contact-erreur": erreur, "lcdp-contact-contenu": contenu })[id],
      querySelectorAll: () => [],
      addEventListener: (type, cb) => { callbacks[type] = cb; }
    };
    const window = {
      SITE_CONFIG: { publicBaseUrl: origine },
      setTimeout: () => 1,
      clearTimeout() {},
      [fonction]: async () => {
        form = {
          querySelector: () => ({}),
          elements: { namedItem: nom => noms.includes(nom) ? {} : null }
        };
        observeur();
        callbacks["lcdp:contact-formulaire-pret"]();
        resolveReady();
      }
    };
    vm.runInNewContext(lire(cheminCommun), {
      document, window, console, MutationObserver: class {
        constructor(fn) { observeur = fn; }
        observe() {}
        disconnect() {}
      }
    });
    await pret;
    assert.deepEqual(chargements, [
      origine + "/OBJET/JSBASE/03-formulaire.js",
      origine + "/OBJET/JSBASE/03-formulaire-protege.js",
      origine + "/ESPACE-PUBLIC/" + script
    ]);
    assert.equal(attente.hidden, true);
    assert.equal(erreur.hidden, true);
    assert.equal(contenu.hidden, false);
  });
}

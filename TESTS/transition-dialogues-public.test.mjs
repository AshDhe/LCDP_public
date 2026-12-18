import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const code = readFileSync(new URL("../OBJET/JSBASE/02-footer.js", import.meta.url), "utf8");
const debut = code.indexOf("  async function afficherAlerte(");
const fin = code.indexOf("  // Confidentialité", debut);
assert.ok(debut >= 0 && fin > debut);

for (const type of ["validation", "erreur"]) {
  test("Footer : masque conservé jusqu’au dialogue prêt (" + type + ")", async () => {
    let transmettre, masque = true, insere = false, focus = false;
    const chargement = new Promise(resolve => { transmettre = resolve; });
    const titre = {}, texte = {};
    let clic;
    const ok = { addEventListener(nom, action) { clic = action; } };
    const racine = {
      dataset: {},
      querySelector(selecteur) {
        if (selecteur.includes("titre")) return titre;
        if (selecteur.includes("message")) return texte;
        return ok;
      },
      addEventListener() {},
      remove() {},
      focus() { focus = true; }
    };
    const fragment = { querySelector: () => racine };
    const wrapper = { append() {
      assert.equal(masque, true);
      assert.equal(texte.textContent, "Réponse du serveur");
      assert.equal(ok.textContent, "OK");
      insere = true;
    } };
    const contexte = {
      assurerCssDialogueReference: async () => {},
      chargerFragment: () => chargement,
      document: { querySelector: () => wrapper, addEventListener() {}, removeEventListener() {} },
      window: { alert() { assert.fail("Alerte native inattendue"); } },
      console
    };
    vm.runInNewContext(code.slice(debut, fin) + "\nglobalThis.afficher = afficherAlerte;", contexte);
    const operation = contexte.afficher("Réponse du serveur", type, null, null, () => {
      assert.equal(insere, true);
      assert.equal(typeof clic, "function");
      masque = false;
    });
    await Promise.resolve();
    assert.equal(masque, true);
    assert.equal(insere, false);
    transmettre(fragment);
    // Le dialogue reste ouvert, sans conserver le masque jusqu’à sa fermeture.
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(masque, false);
    assert.equal(focus, true);
    clic();
    await operation;
  });
}
test("Footer : les réponses et erreurs d'ouverture transmettent la fin d'attente au dialogue", () => {
  assert.match(code, /afficherAlerte\(message,'validation',boutonRetour,null,terminerAttente\)/);
  assert.match(code, /afficherAlerte\(message,'erreur',boutonRetour,null,terminerAttente\)/);
  assert.match(code, /'erreur',bouton,null,\(\)=>window\.LCDP_chargement\.masquer\(attente\)\)/);
  assert.doesNotMatch(code, /finally\s*\{window\.LCDP_chargement\.masquer\(attente\);\}/);
});

const codePreparation = readFileSync(new URL("../ESPACE-PUBLIC/preparer-acces-parc.js", import.meta.url), "utf8");
test("Préparation d’accès : le voile initial reste présent jusqu’à la boîte prête", async () => {
  let masque = true, insere = false, focus = false, clic, transmettre;
  const chargement = new Promise(resolve => { transmettre = resolve; });
  const titre = { focus() { focus = true; } }, message = {};
  const bouton = { addEventListener(nom, action) { clic = action; } };
  const boite = { querySelector(s) { return s.includes("titre") ? titre : s.includes("message") ? message : bouton; } };
  const fragment = { querySelector: () => boite };
  const slot = { replaceChildren(contenu) {
    if (contenu) {
      assert.equal(masque, true);
      assert.equal(message.textContent, "Erreur de vérification");
      insere = true;
    }
  } };
  const contexte = {
    dialogueEnCours: false, messageConfirmation: null, config: { objetUrl: p => p }, slotDialogue: slot,
    document: {
      querySelector: () => ({ inert: false }),
      createElement: () => ({ content: fragment }),
      addEventListener() {}, removeEventListener() {}
    },
    fetch: () => chargement,
    afficherAttente(active) { assert.equal(insere, true); masque = active; },
    alert() { assert.fail("Alerte native inattendue"); }, console
  };
  const debut = codePreparation.indexOf("  async function ouvrirDialogue(");
  const fin = codePreparation.indexOf("  async function informerErreur(", debut);
  assert.ok(debut >= 0 && fin > debut);
  vm.runInNewContext(codePreparation.slice(debut, fin) + "\nglobalThis.ouvrir = ouvrirDialogue;", contexte);
  const operation = contexte.ouvrir("erreur", "Erreur", "Erreur de vérification", "Fermer", null, () => {
    assert.equal(insere, true);
    assert.equal(typeof clic, "function");
    masque = false;
  });
  await Promise.resolve();
  assert.equal(masque, true);
  assert.equal(insere, false);
  transmettre({ ok: true, text: async () => "<fragment>" });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(masque, false);
  assert.equal(focus, true);
  clic();
  await operation;
});
test("Préparation d’accès : les deux fins d’initialisation attendent le dialogue", () => {
  assert.match(codePreparation, /informerErreur\(texte, information, terminerInitialisation\)/);
  assert.match(codePreparation, /await informerErreur\(texte,true,terminerInitialisation\)/);
});

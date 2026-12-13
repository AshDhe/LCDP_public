import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";
import vm from "node:vm";

// Tests des fonctions réellement utilisées par l'espace public, sans charger le navigateur.
const racine = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const code = readFileSync(resolve(racine, "ESPACE-PUBLIC/pages-listes-public.js"), "utf8");

function chargerConstructionUrl(base) {
  const debut = code.indexOf("function construireUrlSite(chemin) {");
  const fin = code.indexOf("function appliquerRoutesSite(", debut);
  assert.ok(debut >= 0 && fin > debut, "Fonction de routage public introuvable");
  const contexte = { baseDeTest: base };
  vm.runInNewContext(
    "const siteBase = baseDeTest;\n" + code.slice(debut, fin) + "\nglobalThis.construire = construireUrlSite;",
    contexte,
    { filename: "pages-listes-public.js" }
  );
  return contexte.construire;
}

test("PUBLIC : les liens internes utilisent la base configurée", () => {
  const url = chargerConstructionUrl("https://lacleduparc.fr");
  assert.equal(url("/ESPACE-PUBLIC/actualite.html"), "https://lacleduparc.fr/ESPACE-PUBLIC/actualite.html");
  assert.equal(url("./ESPACE-PUBLIC/actualite.html"), "https://lacleduparc.fr/ESPACE-PUBLIC/actualite.html");
});

test("PUBLIC : les ancres, liens externes et protocoles autorisés restent intacts", () => {
  const url = chargerConstructionUrl("https://lacleduparc.fr");
  for (const valeur of ["#contact", "mailto:test@example.org", "tel:+33123456789", "https://exemple.org/page", "http://exemple.org", "data:image/svg+xml,test"]) {
    assert.equal(url(valeur), valeur);
  }
});

test("PUBLIC : en absence de base, les chemins locaux restent relatifs", () => {
  const url = chargerConstructionUrl("");
  assert.equal(url("/ESPACE-PUBLIC/actualite.html"), "../ESPACE-PUBLIC/actualite.html");
  assert.equal(url("./actualite.html"), "./actualite.html");
  assert.equal(url(""), "");
});

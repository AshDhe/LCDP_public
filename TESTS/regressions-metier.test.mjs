import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import vm from "node:vm";

const racine = resolve(dirname(fileURLToPath(import.meta.url)), "..");
function lire(chemin) { return readFileSync(resolve(racine, chemin), "utf8"); }
function extraire(source, debut, fin) {
  const a = source.indexOf(debut), b = source.indexOf(fin, a + debut.length);
  assert.ok(a >= 0 && b > a, "Fonction de production introuvable : " + debut);
  return source.slice(a, b);
}

const inscription = lire("ESPACE-PUBLIC/formulaire-liste-attente.js");
const codeValidation = extraire(inscription, "function normaliserDepartementListeAttente(", "async function chargerTurnstileListe(") +
  "\n" + extraire(inscription, "function isValidEmailListeAttente(", "function obtenirEndpointListeAttente(");
const validation = {};
vm.runInNewContext(codeValidation + "\nglobalThis.outils = { normaliserDepartementListeAttente, validerPayloadListeAttente, nomValideListe, isValidEmailListeAttente };", validation);
const { normaliserDepartementListeAttente: departement, validerPayloadListeAttente: valider, nomValideListe: nom, isValidEmailListeAttente: email } = validation.outils;
const payload = (changements = {}) => ({
  nom: "Dupont", prenom: "Élodie", departement: "75", age: null,
  email: "elodie@example.org", texte_libre: "", ...changements
});

test("PUBLIC : le département à un chiffre reçoit son zéro initial", () => {
  assert.equal(departement("7"), "07");
  assert.equal(departement(" 2b "), "2B");
  assert.equal(departement("971"), "971");
});
test("PUBLIC : une identité accentuée et un département valide sont acceptés", () => {
  assert.equal(valider(payload({ nom: "D’Été", prenom: "Jean-Luc", departement: "2A", age: 18 })), "");
  assert.equal(valider(payload({ age: 100, departement: "974" })), "");
});
test("PUBLIC : les identités absentes sont refusées", () => {
  assert.match(valider(payload({ nom: "" })), /nom/i);
  assert.match(valider(payload({ prenom: "" })), /prénom/i);
});
test("PUBLIC : les chiffres et les noms trop longs sont refusés", () => {
  assert.equal(nom("Dupond2"), false);
  assert.match(valider(payload({ nom: "A".repeat(121) })), /120/);
  assert.match(valider(payload({ nom: "Dupond2" })), /chiffres/);
});
test("PUBLIC : les départements absents ou non reconnus sont refusés", () => {
  assert.match(valider(payload({ departement: "" })), /département/);
  assert.match(valider(payload({ departement: "00" })), /valide/);
  assert.match(valider(payload({ departement: "20" })), /valide/);
});
test("PUBLIC : les âges hors des limites sont refusés", () => {
  for (const age of [17, 101, Number.NaN, 20.5]) {
    assert.match(valider(payload({ age })), /18 et 100/);
  }
});
test("PUBLIC : un âge optionnel n'est pas exigé", () => {
  assert.equal(valider(payload({ age: null })), "");
});
test("PUBLIC : les e-mails absents et mal formés sont refusés", () => {
  assert.match(valider(payload({ email: "" })), /e-mail/);
  assert.match(valider(payload({ email: "invalid" })), /conforme/);
  assert.equal(email("test@example.org"), true);
  assert.equal(email("x".repeat(246) + "@a.fr"), false);
});
test("PUBLIC : la longueur du texte libre reste plafonnée", () => {
  assert.equal(valider(payload({ texte_libre: "a".repeat(2000) })), "");
  assert.match(valider(payload({ texte_libre: "a".repeat(2001) })), /2 000/);
});

const connexion = lire("ESPACE-PUBLIC/connexion-membre.js");
const codeRetour = extraire(connexion, "function normaliserUrlRetourMembre(", "function lireCookie(");
const codeBase = extraire(connexion, "function nettoyerBaseUrl(", "function urlTechniqueOuAbsolue(");
function normaliserRetour(retour, options = {}) {
  const contexte = {
    URL,
    window: {
      location: { href: "https://lacleduparc.fr/ESPACE-PUBLIC/connexion-membre.html" },
      SITE_CONFIG: options.config ?? { membreBaseUrl: "https://membre.lacleduparc.fr" }
    }
  };
  if (options.autoriser) contexte.window.LCDP_estUrlRetourMembreValide = options.autoriser;
  vm.runInNewContext(codeBase + "\n" + codeRetour + "\nglobalThis.verifier = normaliserUrlRetourMembre;", contexte);
  return contexte.verifier(retour);
}
test("PUBLIC : une URL de retour membre légitime est conservée", () => {
  const url = "https://membre.lacleduparc.fr/ESPACE-MEMBRE/mes-informations.html";
  assert.equal(normaliserRetour(url), url);
});
test("PUBLIC : un retour externe ou d'un autre espace est refusé", () => {
  assert.equal(normaliserRetour("https://evil.example/ESPACE-MEMBRE/mes-informations.html"), "");
  assert.equal(normaliserRetour("https://membre.lacleduparc.fr/ESPACE-PUBLIC/hello.html"), "");
  assert.equal(normaliserRetour("javascript:alert(1)"), "");
});
test("PUBLIC : le retour vers l'accueil membre n'est pas repris", () => {
  assert.equal(normaliserRetour("https://membre.lacleduparc.fr/ESPACE-MEMBRE/accueil-membre.html"), "");
});
test("PUBLIC : sans origine membre fiable, aucun retour n'est accepté", () => {
  assert.equal(normaliserRetour("https://membre.lacleduparc.fr/ESPACE-MEMBRE/mes-informations.html", {config:{}}), "");
});
test("PUBLIC : le validateur de retour installé reste prioritaire", () => {
  const url = "https://membre.lacleduparc.fr/ESPACE-MEMBRE/mes-informations.html";
  assert.equal(normaliserRetour(url, { autoriser: () => false }), "");
  assert.equal(normaliserRetour(url, { autoriser: valeur => valeur === url }), url);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const code = readFileSync(new URL("../ESPACE-PUBLIC/connexion-coach.js", import.meta.url), "utf8");
async function connecter(source, session = {success: true, idcoach: "coach-1"}) {
  let submit, destination, alerte;
  const form = {dataset: {}, addEventListener(type, cb) { if (type === "submit") submit = cb; }};
  const email = {value: "test@example.org"}, password = {value: "test"}, button = {disabled: false, setAttribute() {}, classList:{add(){},remove(){}}};
  const elements = {"formulaire-connexion-coach": form, emailcoach: email, mdpcoach: password, "bouton-valider-formulaire": button};
  const routes = [], payloads = [];
  const window = {
    SITE_CONFIG: {workerConnexionCoachUrl: "https://connexion-coach-api.lacleduparc.fr", coachUrl: path => "https://membre.lacleduparc.fr" + path},
    LCDP_jetonConnexion: async (endpoint, role, bouton) => {assert.equal(role,"coach");assert.equal(bouton.disabled,true);return "jeton-test";},
    location: {search: source ? "?source=" + source : "", replace(url) { destination = url; }},
    alert(message) { alerte = message; }
  };
  vm.runInNewContext(code, {
    document: {getElementById: id => elements[id] || null}, window, URLSearchParams, URL, AbortSignal,
    fetch: async (url, options) => {
      routes.push(url);
      if(url.endsWith("/login"))payloads.push(JSON.parse(options.body));
      return {ok: true, json: async () => url.endsWith("/login") ? {success: true} : session};
    }
  });
  assert.equal(typeof submit, "function");
  await submit({preventDefault() {}});
  return {destination, alerte, routes, payloads};
}
test("COACH : fin de l'inscription, compte après vérification de session", async () => {
  const r = await connecter("inscription-terminee");
  assert.equal(r.destination, "https://membre.lacleduparc.fr/ESPACE-COACH/mes-informations-coach.html");
  assert.equal(r.routes.length, 2);
  assert.equal(r.payloads[0].turnstileToken,"jeton-test");
  assert.ok(r.routes[1].endsWith("/session"));
});
test("COACH : connexion ordinaire, accueil", async () => {
  assert.equal((await connecter("")).destination, "https://membre.lacleduparc.fr/ESPACE-COACH/accueil-coach.html");
});
test("COACH : reprise de Mon compte après expiration", async () => {
  assert.equal((await connecter("mon-compte-coach")).destination, "https://membre.lacleduparc.fr/ESPACE-COACH/mes-informations-coach.html");
});
test("COACH : aucune redirection vers le compte si session non confirmée", async () => {
  const r = await connecter("inscription-terminee", {success: true, connected: false, idcoach: "coach-1"});
  assert.equal(r.destination, undefined);
  assert.match(r.alerte, /session ne peut pas être confirmée/);
});

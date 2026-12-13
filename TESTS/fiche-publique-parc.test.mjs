import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const code = readFileSync(new URL("../ESPACE-PUBLIC/fiche-parc.js", import.meta.url), "utf8");
const debut = code.indexOf("  async function chargerFicheParc(idparc)");
const fin = code.indexOf("  async function monterPageFicheParcDansConteneur", debut);
assert.ok(debut >= 0 && fin > debut);
const idparc = "11111111-2222-4333-8444-555555555555";
function charger(consultationParc, data, ok = true) {
  const appels = [];
  const ctx = {
    consultationParc, endpointFicheParc: "https://api.example",
    tokenPartage: "partage", contextePartage: "ctx",
    nettoyerTexte: v => String(v ?? "").trim(),
    construireHeadersAccesPartage: h => h,
    fetch: async (url, opts) => {
      appels.push({url: new URL(url), opts});
      return {ok, json: async () => data};
    }
  };
  vm.runInNewContext(code.slice(debut, fin) + "\nglobalThis.charger = chargerFicheParc;", ctx);
  return {charger: ctx.charger, appels};
}

test("Fiche publique Parc : autorisation professionnelle explicite et cookies", async () => {
  const c = charger(true, {success:true, contexte:"parc", parc:{idparc}});
  assert.equal((await c.charger(idparc)).parc.idparc, idparc);
  assert.equal(c.appels[0].url.searchParams.get("contexte"), "parc");
  assert.equal(c.appels[0].url.searchParams.has("token"), false);
  assert.equal(c.appels[0].url.searchParams.has("ctx"), false);
  assert.equal(c.appels[0].opts.credentials, "include");
});
test("Fiche publique Parc : pas de repli sur une autorisation ordinaire", async () => {
  for (const data of [{success:true, parc:{idparc}}, {success:true, contexte:"parc", parc:{idparc:"autre"}}, {ok:true, contexte:"parc", parc:{idparc}}]) {
    const c = charger(true, data);
    await assert.rejects(c.charger(idparc));
    assert.equal(c.appels.length, 1);
  }
  await assert.rejects(charger(true, {message:"Accès refusé"}, false).charger(idparc));
});
test("Fiche publique ordinaire : le partage conserve ses paramètres", async () => {
  const c = charger(false, {ok:true, parc:{idparc}});
  await c.charger(idparc);
  assert.equal(c.appels[0].url.searchParams.get("token"), "partage");
  assert.equal(c.appels[0].url.searchParams.get("ctx"), "ctx");
  assert.equal(c.appels[0].url.searchParams.has("contexte"), false);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const code=readFileSync(new URL("../ESPACE-PUBLIC/preparer-acces-parc.js",import.meta.url),"utf8");
const debut=code.indexOf("  function texteConfirmation(){");
const fin=code.indexOf("  async function termine(){",debut);
assert.ok(debut>=0&&fin>debut);
function texte(coach,emailConfirmationCoach){
  return vm.runInNewContext(code.slice(debut,fin)+"\ntexteConfirmation()",{coach,emailConfirmationCoach,inscriptionTerminee:true,modeActualisation:false,appareilNonMobile:false});
}
test("COACH : inscription validée et échec mail distingués",()=>{
  assert.match(texte(true,"non_confirmee"),/envoi de l’e-mail de confirmation n’est pas confirmé/);
  assert.match(texte(true,"simulation"),/Mode simulation/);
  assert.equal(texte(true,"confirmee_service"),"Connectez-vous à votre compte.");
});
test("MEMBRE : texte de confirmation préservé",()=>{
  assert.equal(texte(false,"non_confirmee"),"Connectez-vous à votre compte.");
});

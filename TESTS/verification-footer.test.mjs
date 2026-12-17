import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';

const source = readFileSync(new URL('../OBJET/JSBASE/02-footer.js',import.meta.url),'utf8');
const debut = source.indexOf('  function obtenirIdentiteNavigateur()');
const fin = source.indexOf("  document.addEventListener('click',async event => {",debut);
assert.ok(debut >= 0 && fin > debut);
const fonctions = source.slice(debut,fin);

// Un DOM minimal isole le parcours du footer, sans réseau ni dépendance externe.
function simuler({cookieInitial = '', cookiesAutorises = true, status = 200, resultat = {ok:true,message:'E-mail envoyé.'}} = {}) {
  const champs = [], requetes = [], alertes = [], attributsCookie = [];
  let cookie = cookieInitial, reset = 0, retrait = 0;
  let etat;
  class Noeud {
    constructor(tag = '') {this.tag = tag; this.children = []; this.events = {}; this.dataset = {}; this.isConnected = true; this.value = ''; this.disabled = false; this.hidden = false;}
    append(...elements) {this.children.push(...elements);}
    querySelector(selecteur) {return this.selecteurs?.[selecteur];}
    addEventListener(nom,fn) {this.events[nom] = fn;}
    setAttribute(nom,valeur) {this[nom] = valeur;}
    setCustomValidity(message) {this.validation = message;}
    focus() {}
    remove() {this.isConnected = false;}
  }
  const $ = new Map();
  for (const nom of ['box-dialogue-champ','dialogue-champ-title','dialogue-champ-content','dialogue-champ-form','dialogue-champ-error','dialogue-champ-close','dialogue-champ-cancel','dialogue-champ-submit']) $.set('[data-lcdp-'+nom+']',new Noeud());
  const boite = $.get('[data-lcdp-box-dialogue-champ]');
  boite.selecteurs = Object.fromEntries($);
  const form = $.get('[data-lcdp-dialogue-champ-form]');
  form.reportValidity = () => champs.every(c => !c.validation);
  const dialogue = {cloneNode:() => ({querySelector:() => boite})};
  const modeleChamp = {cloneNode:() => {
    const groupe = new Noeud();
    groupe.selecteurs = {'[data-lcdp-champ-label-zone]':new Noeud(),'[data-lcdp-champ-control]':new Noeud()};
    return {querySelector:() => groupe};
  }};
  const wrapper = new Noeud();
  const bouton = new Noeud();
  bouton.closest = () => wrapper;
  const document = {
    createElement(tag) {const c = new Noeud(tag); if (tag === 'input') champs.push(c); return c;},
    get cookie() {return cookie;},
    set cookie(v) {attributsCookie.push(v); if (cookiesAutorises) cookie = v.split(';')[0];}
  };
  const window = {
    location:{hostname:'lacleduparc.fr',protocol:'https:'},
    LCDP_chargement:{afficher:()=>({}),masquer:()=>{}},
    turnstile:{remove:()=>{retrait++;},reset:()=>{reset++;}}
  };
  const contexte = {
    document,window,crypto:webcrypto,AbortSignal,clearTimeout,
    chargerFragmentsVerification:async () => [dialogue,modeleChamp],
    API_VERIFICATION:'https://lacleduparc.fr/api/verification',
    actif:null,afficherAlerte:async (...args)=>alertes.push(args),
    fetch:async (url,options) => {requetes.push({url,options,body:JSON.parse(options.body)}); return {ok:status>=200 && status<300,status,json:async()=>resultat};}
  };
  const api = runInNewContext(fonctions+'\n({creerFormulaire,obtenirIdentiteNavigateur,messageDelaiReessai})',contexte);
  return {
    api,champs,requetes,alertes,attributsCookie,
    get reset(){return reset;},get retrait(){return retrait;},
    async ouvrir() {etat=await api.creerFormulaire(bouton); contexte.actif=etat; etat.surveillerProtection=()=>{}; return etat;},
    saisir({historique=' Ancien@EXAMPLE.COM ',nouveau='NOUVEAU@EXAMPLE.COM',mots=['abcd','efgh','ijkl','mnop']}={}) {
      champs[0].value=historique; champs[1].value=nouveau;
      mots.forEach((v,i)=>{champs[2+i].value=v;champs[2+i].events.input();});
    },
    soumettre:()=>etat.form.events.submit({preventDefault(){}})
  };
}

test('deux e-mails, quatre mots masqués, jeton obligatoire et corps exact du worker',async () => {
  const identite='a'.repeat(64);
  const t=simuler({cookieInitial:'lcdp_navigateur_proprietaire='+identite});
  const etat=await t.ouvrir();
  assert.equal(t.champs.filter(c=>c.type==='email').length,2);
  assert.equal(t.champs.filter(c=>c.type==='password').length,4);
  assert.equal(etat.envoyer.disabled,true);
  t.saisir();
  await t.soumettre();
  assert.equal(t.requetes.length,0);
  etat.token='jeton-test'; etat.widget=1;
  await t.soumettre();
  assert.equal(t.requetes.length,1);
  const {url,options,body}=t.requetes[0];
  assert.equal(url,'https://lacleduparc.fr/api/verification');
  assert.equal(options.method,'POST');
  assert.equal(options.credentials,'omit');
  assert.deepEqual(body,{historique:'ancien@example.com',nouveau:'nouveau@example.com',mots:['ABCD','EFGH','IJKL','MNOP'],navigateur:identite,token:'jeton-test'});
  assert.equal(t.attributsCookie.length,0);
  assert.equal(t.alertes[0][0],'E-mail envoyé.');
  assert.equal(etat.boite.isConnected,false);
  assert.equal(t.retrait,1);
  assert.ok(t.champs.slice(2,6).every(c=>c.value===''));
});

test('saisie invalide : pas de requête et pas de création de cookie',async () => {
  const t=simuler(); const etat=await t.ouvrir();
  etat.token='jeton-test';
  t.saisir({historique:'incorrect',mots:['abcd','éfgH','1234','xyz']});
  await t.soumettre();
  assert.equal(t.requetes.length,0);
  assert.equal(t.attributsCookie.length,0);
  assert.ok(t.champs[0].validation);
  assert.ok(t.champs.slice(3,6).every(c=>c.validation));
  t.saisir(); await t.soumettre();
  assert.equal(t.requetes.length,1);
  assert.match(t.requetes[0].body.navigateur,/^[a-f0-9]{64}$/);
  assert.match(t.attributsCookie[0],/; Path=\/; Max-Age=34560000; SameSite=Lax; Domain=\.lacleduparc\.fr; Secure$/);
});

test('cookies bloqués : aucune demande transmise au worker',async () => {
  const t=simuler({cookiesAutorises:false}); const etat=await t.ouvrir();
  t.saisir(); etat.token='jeton-test';
  await t.soumettre();
  assert.equal(t.requetes.length,0);
  assert.match(etat.erreur.textContent,/Autorisez les cookies/);
});

test('refus serveur : message générique conservé, code effacé, nouveau Turnstile requis',async () => {
  const message='Votre saisie est incorrecte ou la fonction est momentanément indisponible.';
  const t=simuler({status:429,resultat:{ok:false,message,retryAt:'2026-12-17T19:02:00Z',serverNow:'2026-12-17T19:00:00Z'}});
  const etat=await t.ouvrir();
  t.saisir(); etat.token='jeton-test'; etat.widget=1;
  t.champs[6].checked=true; t.champs[6].events.change();
  assert.ok(t.champs.slice(2,6).every(c=>c.type==='text'));
  await t.soumettre();
  assert.equal(t.alertes[0][0],message+' Réessayez dans 2 minutes.');
  assert.equal(etat.boite.hidden,false);
  assert.equal(etat.envoyer.disabled,true);
  assert.equal(etat.token,'');
  assert.equal(t.reset,1);
  assert.ok(t.champs.slice(2,6).every(c=>c.value==='' && c.type==='password'));
  t.saisir(); await t.soumettre();
  assert.equal(t.requetes.length,1);
});

test('aucun délai de réessai inventé si le serveur ne donne pas deux dates exploitables',() => {
  const {api}=simuler();
  assert.equal(api.messageDelaiReessai({retryAt:null,serverNow:null}),'');
  assert.equal(api.messageDelaiReessai({retryAt:'invalide',serverNow:'2026-12-17T19:00:00Z'}),'');
  assert.equal(api.messageDelaiReessai({retryAt:'2026-12-17T19:00:00Z',serverNow:'2026-12-17T19:01:00Z'}),'');
});

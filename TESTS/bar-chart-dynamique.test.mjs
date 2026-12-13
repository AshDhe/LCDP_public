import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

class Node {
  constructor(tag){this.tag=tag;this.attrs={};this.children=[];this.events={};}
  setAttribute(k,v){this.attrs[k]=String(v);}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  addEventListener(k,f){this.events[k]=f;}
}
const code=readFileSync(new URL("../OBJET/CSSBASE/bar-chart-dynamique/bar-chart-dynamique.js",import.meta.url),"utf8");
const ctx={window:{},document:{createElementNS:(_ns,tag)=>new Node(tag)}};
vm.runInNewContext(code,ctx);
const render=ctx.window.LCDP_BarChart.rendre;
const values=Array.from({length:31},(_,i)=>({cle:String(i+1),jour:i+1,libelle:"Jour "+(i+1),nombre:i===5?5:0}));

test("Graphique : tous les jours sont présents, zéro et maximum exacts",()=>{
  const h=new Node("div");h.clientWidth=320;
  render(h,{valeurs:values,selection:"6",choisir:()=>{},unite:"plages"});
  const svg=h.children[0], columns=svg.children.filter(n=>n.tag==="g");
  assert.equal(columns.length,31);
  assert.equal(columns[0].children[1].attrs.height,"0");
  assert.equal(columns[5].children[1].attrs.height,"141");
  assert.equal(columns[5].attrs["aria-pressed"],"true");
  assert.equal(columns[30].children.find(n=>n.tag==="text").textContent,31);
  assert.ok(svg.children.some(n=>n.tag==="text"&&n.textContent===5));
});
test("Graphique : une journée sans accès reste sélectionnable au clavier",()=>{
  const h=new Node("div");let selected;
  render(h,{valeurs:values,selection:"6",choisir:cle=>{selected=cle;}});
  const first=h.children[0].children.find(n=>n.tag==="g");
  first.events.keydown({key:"Enter",preventDefault(){}});
  assert.equal(selected,"1");
});
test("Graphique : les données négatives ou absentes sont refusées",()=>{
  const h=new Node("div");
  assert.throws(()=>render(h,{valeurs:[]}),/non conformes/);
  assert.throws(()=>render(h,{valeurs:[{nombre:-1}]}),/non conformes/);
});

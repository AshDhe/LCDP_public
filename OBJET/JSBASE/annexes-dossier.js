(() => {
  "use strict";
  if(window.LCDP_ANNEXES_DOSSIER)return;
  const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  const sha=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
  const formats=["application/pdf","image/jpeg","image/png","image/webp"];
  const elem=(tag,texte,classe)=>{const n=document.createElement(tag);if(texte!==undefined)n.textContent=texte;if(classe)n.className=classe;return n;};
  const bouton=(texte,fn,primaire=false)=>{const b=elem("button",texte,"lcdp-button "+(primaire?"lcdp-button-primary":"lcdp-button-secondary"));b.type="button";b.addEventListener("click",fn);return b;};
  const actions=()=>elem("div",undefined,"lcdp-box-formulaire__actions");
  const urls=new Set();
  window.addEventListener("pagehide",e=>{if(!e.persisted){for(const u of urls)URL.revokeObjectURL(u);urls.clear();}});
  function verifierPiece(p){return p&&uuid(p.id)&&typeof p.nom==="string"&&formats.includes(p.mime)&&Number.isSafeInteger(p.taille)&&p.taille>0&&p.taille<=8388608&&sha(p.empreinte);}
  async function appel(endpoint,body,credentials="include"){
    if(!endpoint)throw Error("Service documentaire indisponible.");
    const r=await fetch(endpoint+"/parc/conventions/annexes",{method:"POST",credentials,cache:"no-store",referrerPolicy:"no-referrer",headers:{Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(60000)});
    const d=await r.json().catch(()=>null);
    if(!r.ok||d?.success!==true)throw Error(d?.message||"Dossier documentaire indisponible.");
    return d;
  }
  async function encoder(fichier){
    if(!formats.includes(fichier.type)||!fichier.size||fichier.size>8388608)throw Error("PDF, JPEG, PNG ou WebP, 8 Mio maximum par pièce.");
    const bytes=new Uint8Array(await fichier.arrayBuffer());
    let texte="";for(let i=0;i<bytes.length;i+=32768)texte+=String.fromCharCode(...bytes.subarray(i,i+32768));
    return btoa(texte);
  }
  function contenuSecurise(html){
    const t=document.createElement("template");t.innerHTML=String(html||"");
    t.content.querySelectorAll("script,style,iframe,object,embed,svg,math,form,input,button,textarea,select,template").forEach(n=>n.remove());
    const permis=new Set(["P","BR","B","STRONG","EM","I","UL","OL","LI"]);
    for(const n of [...t.content.querySelectorAll("*")].reverse()){
      if(!permis.has(n.tagName)){n.replaceWith(...n.childNodes);continue;}
      for(const a of [...n.attributes])n.removeAttribute(a.name);
    }
    return t.content;
  }
  function listePieces(zone,pieces,charger,{retirer=null}={}){
    if(!Array.isArray(pieces)||pieces.some(p=>!verifierPiece(p)))throw Error("Inventaire documentaire inexploitable.");
    if(!pieces.length){zone.append(elem("p","Aucune pièce associée."));return;}
    const liste=elem("ul");
    for(const p of pieces){
      const li=elem("li"),ligne=elem("div"),etat=elem("p");
      etat.setAttribute("role","status");
      const ouvrir=bouton("Consulter",async()=>{
        ouvrir.disabled=true;etat.textContent="Lecture de la pièce…";
        try{
          const d=await charger(p);
          if(!verifierPiece(d)||d.id!==p.id||d.empreinte!==p.empreinte||d.nom!==p.nom||d.mime!==p.mime||d.taille!==p.taille||typeof d.base64!=="string")throw Error("Révision de la pièce non confirmée.");
          const bytes=Uint8Array.from(atob(d.base64),c=>c.charCodeAt(0));
          const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
          if(bytes.length!==p.taille||hash!==p.empreinte)throw Error("Intégrité de la pièce non confirmée.");
          const u=URL.createObjectURL(new Blob([bytes],{type:p.mime}));urls.add(u);
          const voir=elem("a","Ouvrir la pièce","lcdp-link-secondary");voir.href=u;voir.target="_blank";voir.rel="noopener noreferrer";
          const telecharger=elem("a","Télécharger","lcdp-link-secondary");telecharger.href=u;telecharger.download=p.nom;
          etat.replaceChildren(voir,document.createTextNode(" — "),telecharger);
        }catch(e){etat.textContent=e.message||"Pièce indisponible.";}finally{ouvrir.disabled=false;}
      });
      ligne.append(elem("span",p.nom+" — "+Math.ceil(p.taille/1024)+" Kio "),ouvrir);
      if(retirer&&p.retirable===true)ligne.append(bouton("Retirer du brouillon",()=>retirer(p)));
      li.append(ligne,etat);liste.append(li);
    }
    zone.append(liste);
  }
  async function monter({zone,requete,admin=false}){
    if(!zone||typeof requete!=="function")throw Error("Dossier incomplet.");
    let d=null,occupe=false,ouverte="identite-contractuelle";
    const etat=elem("p");etat.setAttribute("role","status");etat.setAttribute("aria-live","polite");
    const contenu=elem("div",undefined,"lcdp-stack-large");
    const rafraichir=bouton("Actualiser le dossier",()=>operation({action:"lire"}));
    zone.replaceChildren(rafraichir,etat,contenu);
    function verifier(v){
      if(v?.success!==true||v.admin!==admin||!uuid(v.idparc)||!Array.isArray(v.rubriques)||v.rubriques.length<2||v.rubriques.length>40||v.rubriques[0]?.id!=="identite-contractuelle"||new Set(v.rubriques.map(r=>r.id)).size!==v.rubriques.length||v.rubriques.some(r=>typeof r.titre!=="string"||typeof r.html!=="string"||!sha(r.empreinte_rubrique)||typeof r.controle!=="boolean"||!Array.isArray(r.pieces)||r.pieces.some(p=>!verifierPiece(p))))throw Error("Les rubriques du dossier ne sont pas confirmées.");
      if(d&&d.idparc!==v.idparc)throw Error("Périmètre Parc modifié.");
    }
    async function operation(body){
      if(occupe)return;occupe=true;const controles=[...zone.querySelectorAll("button,input,textarea")];controles.forEach(n=>n.disabled=true);etat.textContent="Lecture du dossier…";
      try{const v=await requete(body);verifier(v);d=v;afficher();etat.textContent=d.rubriques.filter(r=>r.controle).length+" / "+d.rubriques.length+" rubriques contrôlées par ADMIN.";}
      catch(e){etat.textContent=e.message||"Action non confirmée.";}
      finally{occupe=false;controles.forEach(n=>n.disabled=false);}
    }
    function afficher(){
      contenu.replaceChildren();
      for(const r of d.rubriques){
        const boite=elem("details",undefined,"lcdp-component lcdp-boxtext");
        boite.open=r.id===ouverte;
        const titre=elem("summary",r.titre+" — "+(r.controle?"Contrôlée":r.demande?"Complément demandé":"À contrôler"));
        boite.append(titre);
        boite.addEventListener("toggle",()=>{if(boite.open)ouverte=r.id;});
        const corps=elem("div",undefined,"lcdp-boxtext__content");
        corps.append(contenuSecurise(r.html));
        if(r.demande)corps.append(elem("p","Demande ADMIN : "+r.demande));
        const nav=actions();
        if(r.id!=="identite-contractuelle"){
          corps.append(elem("h3","Pièces associées"));
          listePieces(corps,r.pieces,p=>requete({action:"piece",piece:p.id}),{retirer:p=>{const confirmation=elem("p","Retirer cette pièce du brouillon ? Les archives existantes restent intactes.");confirmation.append(bouton("Confirmer le retrait",()=>{confirmation.remove();void operation({action:"retirer",rubrique:r.id,piece:p.id});}),bouton("Annuler",()=>confirmation.remove()));corps.append(confirmation);}});
          const f=elem("input");f.type="file";f.accept=formats.join(",");f.setAttribute("aria-label","Ajouter une pièce — "+r.titre);
          nav.append(f,bouton("Ajouter la pièce",async()=>{if(!f.files?.[0]){etat.textContent="Choisissez un fichier.";return;}try{const fichier=f.files[0];const base64=await encoder(fichier);await operation({action:"ajouter",rubrique:r.id,nom:fichier.name,mime:fichier.type,base64});}catch(e){etat.textContent=e.message;}}));
          if(!admin){
            const champ=elem("textarea");champ.maxLength=10000;champ.rows=4;champ.value=r.complement||"";champ.setAttribute("aria-label","Complément du responsable — "+r.titre);
            corps.append(elem("p","Votre complément"),champ,bouton("Enregistrer le complément",()=>operation({action:"complement",rubrique:r.id,texte:champ.value})));
          }
        }else corps.append(elem("p","Identité gérée dans la fiche signataire."));
        if(admin){
          const demande=elem("textarea");demande.maxLength=2000;demande.rows=2;demande.setAttribute("aria-label","Demande de complément — "+r.titre);
          corps.append(demande,bouton("Demander un complément",()=>operation({action:"demander",rubrique:r.id,texte:demande.value})));
          nav.append(bouton(r.controle?"Confirmer le contrôle":"Contrôler la rubrique",()=>operation({action:"controler",rubrique:r.id,empreinte:r.empreinte_rubrique}),!r.controle));
        }
        corps.append(nav);boite.append(corps);contenu.append(boite);
      }
    }
    await operation({action:"lire"});
  }
  window.LCDP_ANNEXES_DOSSIER=Object.freeze({monter,listePieces,appel});
})();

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
      const li=elem("li"),ligne=actions(),etat=elem("p");
      ligne.classList.add("lcdp-box-formulaire__actions--horizontales");
      etat.setAttribute("role","status");
      const ouvrir=bouton("Voir",async()=>{
        ouvrir.disabled=true;etat.textContent="Lecture de la pièce…";
        let fenetre=null,u=null;
        try{
          fenetre=window.open("about:blank","_blank");
          if(!fenetre)throw Error("Ouverture bloquée par le navigateur. Autorisez les fenêtres de ce site puis réessayez.");
          fenetre.opener=null;
          fenetre.document.title=p.nom;
          fenetre.document.body.textContent="Chargement de la pièce…";
          const d=await charger(p);
          if(!verifierPiece(d)||d.id!==p.id||d.empreinte!==p.empreinte||d.nom!==p.nom||d.mime!==p.mime||d.taille!==p.taille||typeof d.base64!=="string")throw Error("Révision de la pièce non confirmée.");
          const bytes=Uint8Array.from(atob(d.base64),c=>c.charCodeAt(0));
          const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
          if(bytes.length!==p.taille||hash!==p.empreinte)throw Error("Intégrité de la pièce non confirmée.");
          if(fenetre.closed){etat.textContent="";return;}
          u=URL.createObjectURL(new Blob([bytes],{type:p.mime}));urls.add(u);
          fenetre.location.replace(u);
          etat.textContent="";
        }catch(e){if(u){URL.revokeObjectURL(u);urls.delete(u);}if(fenetre&&!fenetre.closed)fenetre.close();etat.textContent=e.message||"Pièce indisponible.";}finally{ouvrir.disabled=false;}
      });
      li.append(elem("p",p.nom+" — "+Math.ceil(p.taille/1024)+" Kio"));
      ligne.append(ouvrir);
      if(retirer&&p.retirable===true)ligne.append(bouton("Retirer du brouillon",()=>retirer(p)));
      li.append(ligne,etat);liste.append(li);
    }
    zone.append(liste);
  }
  async function monter({zone,requete,admin=false,ouvrirSignataire=null}){
    if(!zone||typeof requete!=="function")throw Error("Dossier incomplet.");
    if(typeof window.LCDP_creerFormulaire!=="function")throw Error("Formulaire commun indisponible.");
    let d=null,occupe=false,ouverte="identite-contractuelle";
    const textes=new Map(),basesAdmin=new Map();
    const cleAdmin=id=>"texte-admin:"+id;
    const etat=elem("p",undefined,"lcdp-note");etat.setAttribute("role","status");etat.setAttribute("aria-live","polite");
    const contenu=elem("div");
    const rafraichir=bouton(admin?"Réessayer":"Actualiser le dossier",()=>operation({action:"lire"}));
    const commandes=actions();commandes.classList.add("lcdp-box-formulaire__actions--horizontales");commandes.append(rafraichir);
    function afficherRelance(visible){if(admin){commandes.hidden=!visible;commandes.classList.toggle("lcdp-hidden",!visible);}}
    afficherRelance(false);
    zone.replaceChildren(commandes,etat,contenu);
    function verifier(v){
      if(v?.success!==true||v.admin!==admin||!uuid(v.idparc)||!Array.isArray(v.rubriques)||v.rubriques.length<2||v.rubriques.length>40||v.rubriques[0]?.id!=="identite-contractuelle"||new Set(v.rubriques.map(r=>r.id)).size!==v.rubriques.length||v.rubriques.some(r=>typeof r.titre!=="string"||typeof r.html!=="string"||!sha(r.empreinte_rubrique)||typeof r.controle!=="boolean"||!Array.isArray(r.pieces)||r.pieces.some(p=>!verifierPiece(p))))throw Error("Les rubriques du dossier ne sont pas confirmées.");
      if(d&&d.idparc!==v.idparc)throw Error("Périmètre Parc modifié.");
      if(admin&&v.rubriques.some(r=>r.id!=="identite-contractuelle"&&typeof r.complement_admin!=="string"))throw Error("Enregistrement du texte LCDP indisponible : service documentaire non confirmé.");
    }
    function bilan(){return d.rubriques.length+" rubriques dans le dossier.";}
    function statut(r){return r.demande?"Complément demandé":"";}
    function choixFichier(){
      const f=contenu.querySelector('input[type="file"]');
      return Boolean(f?.files?.length);
    }
    function fichierEnAttente(){
      if(!choixFichier())return false;
      etat.textContent="Ajoutez le fichier sélectionné ou annulez sa sélection avant de changer de rubrique.";
      return true;
    }
    async function avecVerrou(fn){
      if(occupe)return;
      occupe=true;
      const controles=[...zone.querySelectorAll("button,input,textarea,select")].map(n=>[n,n.disabled]);
      controles.forEach(([n])=>n.disabled=true);
      try{await fn();}catch(e){etat.textContent=e.message||"Action non confirmée.";if(!d||!contenu.childNodes.length)afficherRelance(true);}
      finally{occupe=false;controles.forEach(([n,avant])=>{if(n.isConnected)n.disabled=avant;});}
    }
    async function executerDemande(demande){
      const v=await requete(demande);verifier(v);
      if(admin&&demande.action==="complement"){
        const confirme=v.rubriques.find(r=>r.id===demande.rubrique);
        if(confirme?.complement_admin!==demande.texte)throw Error("Enregistrement du texte LCDP non confirmé. La saisie est conservée.");
        textes.delete(cleAdmin(demande.rubrique));basesAdmin.delete(demande.rubrique);
      }else if(["complement","demander"].includes(demande.action))textes.delete(demande.rubrique);
      d=v;
    }
    async function sauvegarderTexteAdmin(id){
      if(!admin||!textes.has(cleAdmin(id)))return;
      const r=d.rubriques.find(r=>r.id===id);
      if(!r||r.complement_admin!==basesAdmin.get(id))throw Error("Le texte LCDP de cette rubrique a été modifié. Copiez votre saisie avant de la réconcilier.");
      await executerDemande({action:"complement",rubrique:id,texte:textes.get(cleAdmin(id)),empreinte:r.empreinte_rubrique});
    }
    async function operation(body,preparer=null){
      if(occupe||(!preparer&&fichierEnAttente()))return;
      await avecVerrou(async()=>{
        etat.textContent="Traitement du dossier…";
        let demande=preparer?await preparer():body;
        if(admin&&demande.action==="complement")await sauvegarderTexteAdmin(demande.rubrique);
        else await executerDemande(demande);
        if(demande.action==="ajouter"){const f=contenu.querySelector('input[type="file"]');if(f)f.value="";}
        try{await afficher();}
        catch(e){afficherRelance(true);throw Error("Dossier reçu, mais affichage impossible : "+(e.message||"composant indisponible")+". Réessayez.");}
        afficherRelance(false);etat.textContent=bilan();
      });
    }
    async function aller(id){
      if(occupe||fichierEnAttente())return;
      await avecVerrou(async()=>{
        if(ouverte!==null)await sauvegarderTexteAdmin(ouverte);
        const avant=ouverte;ouverte=id;
        try{await afficher();}catch(e){ouverte=avant;throw e;}
        contenu.querySelector("h2")?.focus({preventScroll:true});
        etat.textContent=bilan();
      });
    }
    function titrePage(texte){const h=elem("h2",texte,"lcdp-boxtext__title");h.tabIndex=-1;return h;}
    // Structure de lecture identique aux CGV de l’espace membre (01-text).
    function rubriqueLecture(titre,corps){
      const section=elem("section",undefined,"lcdp-component lcdp-boxtext lcdp-box-formulaire--lecture-compacte");
      section.setAttribute("data-lcdp-boxtext","");
      const h=titrePage(titre);h.setAttribute("data-lcdp-boxtext-title","");
      corps.setAttribute("data-lcdp-boxtext-content","");
      section.append(h,corps);return section;
    }
    async function afficher(){
      const zoneNouvelle=elem("div");
      if(ouverte===null){
        const index=admin?elem("section",undefined,"lcdp-component lcdp-boxtext"):null;
        const liste=elem("ol");
        for(const r of d.rubriques){
          const li=elem("li");
          li.append(bouton(r.titre,()=>aller(r.id)));
          const indications=[statut(r),textes.has(r.id)||textes.has(cleAdmin(r.id))?"Saisie non enregistrée":""].filter(Boolean).join(" — ");
          if(indications)li.append(elem("p",indications,"lcdp-note"));
          liste.append(li);
        }
        const corps=elem("div",undefined,"lcdp-boxtext__content");corps.append(liste);
        if(admin){index.append(titrePage("Index des annexes"),corps);zoneNouvelle.append(index);}
        else zoneNouvelle.append(rubriqueLecture("Index des annexes",corps));
      }else{
        let i=d.rubriques.findIndex(r=>r.id===ouverte);
        if(i<0){i=0;ouverte=d.rubriques[0].id;}
        const r=d.rubriques[i],identite=r.id==="identite-contractuelle";
        const champs=[];
        if(!identite)champs.push({id:"lcdp-annexes-fichier",name:"piece",type:"file",label:"Ajouter un document",description:"PDF, JPEG, PNG ou WebP — 8 Mio maximum."});
        if(admin&&!identite)champs.push({id:"lcdp-annexes-texte-admin",name:"texteAdmin",type:"textarea",label:"Texte LCDP de la rubrique",description:"Enregistré automatiquement lors du passage à une autre rubrique ou de la publication.",maxlength:10000,value:textes.has(cleAdmin(r.id))?textes.get(cleAdmin(r.id)):r.complement_admin});
        if(!admin&&!identite)champs.push({id:"lcdp-annexes-texte",name:"texte",type:"textarea",label:"Votre complément",maxlength:10000,value:textes.has(r.id)?textes.get(r.id):r.complement||""});
        const form=await window.LCDP_creerFormulaire(zoneNouvelle,{
          id:"lcdp-annexes-formulaire",ariaLabel:r.titre,mode:"saisie",validationNative:true,reutiliserModeleChamp:true,champs
        });
        if(!form)throw Error("Formulaire commun indisponible.");
        form.addEventListener("submit",e=>e.preventDefault());
        const fields=form.querySelector("[data-lcdp-formulaire-fields]");
        const commandesForm=form.querySelector("[data-lcdp-formulaire-actions]");
        if(!fields||!commandesForm)throw Error("Structure du formulaire commun incomplète.");
        const entete=elem("div",undefined,"lcdp-boxtext__content");
        if(admin)entete.append(elem("p","Rubrique "+(i+1)+" / "+d.rubriques.length,"lcdp-note"),titrePage(r.titre));
        entete.append(contenuSecurise(r.html));
        if(r.demande)entete.append(elem("p","Demande ADMIN : "+r.demande));
        if(identite){
          if(admin&&typeof ouvrirSignataire==="function")entete.append(bouton("Modifier la fiche signataire",()=>ouvrirSignataire()));
          else entete.append(elem("p","Identité gérée dans la fiche signataire."));
        }else{
          entete.append(elem("h3","Pièces associées",admin?"lcdp-boxtext__title lcdp-boxtext__title--compact":"lcdp-box-champ-formulaire__heading"));
          listePieces(entete,r.pieces,p=>requete({action:"piece",piece:p.id}),{retirer:p=>{
            const confirmation=elem("div",undefined,"lcdp-boxtext__content");
            const nav=actions();nav.classList.add("lcdp-box-formulaire__actions--horizontales");
            nav.append(bouton("Confirmer le retrait",()=>{confirmation.remove();void operation({action:"retirer",rubrique:r.id,piece:p.id});},true),bouton("Annuler",()=>confirmation.remove()));
            confirmation.append(elem("p","Retirer cette pièce du brouillon ? Les archives existantes restent intactes."),nav);entete.append(confirmation);
          }});
          const f=form.elements.namedItem("piece");
          if(!f)throw Error("Champ documentaire indisponible.");
          f.accept=formats.join(",");
          f.classList.add("lcdp-box-dialogue-upload-img__input-file");
          const nav=actions();nav.classList.add("lcdp-box-formulaire__actions--horizontales");
          nav.append(bouton("Ajouter la pièce",()=>{
            if(!f.files?.[0]){etat.textContent="Choisissez un fichier.";return;}
            const fichier=f.files[0];
            return operation(null,async()=>({action:"ajouter",rubrique:r.id,nom:fichier.name,mime:fichier.type,base64:await encoder(fichier)}));
          },true),bouton("Annuler la sélection",()=>{f.value="";etat.textContent=bilan();}));
          f.closest("[data-lcdp-box-champ-formulaire]").append(nav);
        }
        const champAdmin=form.elements.namedItem("texteAdmin");
        if(champAdmin){
          champAdmin.rows=4;
          const initial=r.complement_admin,cle=cleAdmin(r.id);
          champAdmin.addEventListener("input",()=>{
            if(champAdmin.value===initial){textes.delete(cle);basesAdmin.delete(r.id);}
            else{if(!basesAdmin.has(r.id))basesAdmin.set(r.id,initial);textes.set(cle,champAdmin.value);}
          });
          const nav=actions();nav.classList.add("lcdp-box-formulaire__actions--horizontales");
          nav.append(bouton("Enregistrer le texte LCDP",()=>operation({action:"complement",rubrique:r.id}),true),bouton("Annuler la saisie",()=>{champAdmin.value=initial;textes.delete(cle);basesAdmin.delete(r.id);etat.textContent=bilan();}));
          champAdmin.closest("[data-lcdp-box-champ-formulaire]").append(nav);
        }
        const champ=form.elements.namedItem("texte");
        if(champ){
          champ.rows=4;
          const initial=r.complement||"";
          champ.addEventListener("input",()=>{if(champ.value===initial)textes.delete(r.id);else textes.set(r.id,champ.value);});
          const nav=actions();nav.classList.add("lcdp-box-formulaire__actions--horizontales");
          nav.append(bouton("Enregistrer le complément",()=>operation({action:"complement",rubrique:r.id,texte:champ.value}),true),bouton("Annuler la saisie",()=>{champ.value=initial;textes.delete(r.id);etat.textContent=bilan();}));
          champ.closest("[data-lcdp-box-champ-formulaire]").append(nav);
        }
        commandesForm.remove();
        if(admin)form.insertBefore(entete,fields);
        else{
          const lecture=rubriqueLecture(r.titre,entete);
          const repere=elem("p","Rubrique "+(i+1)+" / "+d.rubriques.length,"lcdp-text-muted");
          if(identite){zoneNouvelle.replaceChildren(repere,lecture);}
          else{zoneNouvelle.prepend(repere,lecture);}
        }
        const navigation=actions();navigation.classList.add("lcdp-box-formulaire__actions--horizontales");
        const precedent=bouton("Précédent",()=>aller(d.rubriques[i-1].id));precedent.disabled=i===0;
        navigation.append(precedent,bouton("Index",()=>aller(null)),bouton(i===d.rubriques.length-1?"Terminer la consultation":"Suivant",()=>aller(i===d.rubriques.length-1?null:d.rubriques[i+1].id),true));
        zoneNouvelle.append(navigation);
      }
      contenu.replaceChildren(...zoneNouvelle.childNodes);
    }
    await operation({action:"lire"});
    return Object.freeze({async preparerPublication(){
      if(!admin||!d||occupe||fichierEnAttente())return false;
      let ok=false;
      await avecVerrou(async()=>{
        for(const id of [...basesAdmin.keys()])await sauvegarderTexteAdmin(id);
        if(textes.size)throw Error("Certaines saisies ne sont pas enregistrées.");
        await afficher();etat.textContent=bilan();ok=true;
      });
      return ok;
    },peutQuitter(){
      if(occupe){etat.textContent="Une opération documentaire est en cours.";return false;}
      if(fichierEnAttente())return false;
      if(textes.size){etat.textContent="Enregistrez ou annulez les saisies non enregistrées avant de quitter le dossier. Retrouvez-les dans l’index.";return false;}
      return true;
    }});
  }
  window.LCDP_ANNEXES_DOSSIER=Object.freeze({monter,listePieces,appel});
})();

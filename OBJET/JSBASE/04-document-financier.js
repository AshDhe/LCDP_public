(() => {
  "use strict";
  // Comme pour DFA : l'archive est l'unique source de données.
  // Aucun HTML ni CSS de l'archive n'est injecté dans la page.
  const blocs=new Set(["H1","H2","H3","P","DIV","SECTION","ARTICLE","HEADER","FOOTER","MAIN","ASIDE","LI","DT","DD","ADDRESS"]);
  const nettoyer=x=>String(x??"").replace(/\s+/g," ").trim();
  const normaliser=x=>nettoyer(x).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  function lireLignes(racine) {
    const lignes=[];let courant="";
    const finir=()=>{const t=nettoyer(courant);if(t)lignes.push(t);courant="";};
    function visiter(n){
      if(n.nodeType===3){courant+=n.nodeValue;return;}
      if(n.nodeType!==1&&n.nodeType!==11)return;
      if(n.tagName==="BR"){finir();return;}
      const bloc=blocs.has(n.tagName);
      if(bloc)finir();
      for(const enfant of n.childNodes)visiter(enfant);
      if(bloc)finir();
    }
    visiter(racine);finir();return lignes;
  }
  function apresTitre(titre){
    const contenu=document.createDocumentFragment();
    for(let n=titre.nextSibling;n;n=n.nextSibling){
      if(n.nodeType===1&&/^H[1-6]$/.test(n.tagName))break;
      contenu.append(n.cloneNode(true));
    }
    return lireLignes(contenu);
  }
  function ligneTexte(texte){
    const m=nettoyer(texte).match(/^([^:]{1,90}):\s*(.+)$/);
    return m?{label:m[1],valeur:m[2]}:{texte:nettoyer(texte)};
  }
  function lireSection(racine){
    const lignes=[];
    function ajouter(t){if(nettoyer(t))lignes.push(ligneTexte(t));}
    function parcourir(n){
      if(n.nodeType===3){ajouter(n.nodeValue);return;}
      if(n.nodeType!==1)return;
      if(/^H[1-6]$/.test(n.tagName))return;
      if(n.matches(".ligne")&&n.children.length===2){
        lignes.push({label:nettoyer(n.children[0].textContent),valeur:nettoyer(n.children[1].textContent)});return;
      }
      if(n.tagName==="TABLE"){
        const enTetes=[...n.querySelectorAll("thead tr:last-child th")].map(x=>nettoyer(x.textContent));
        for(const row of n.querySelectorAll("tr")){
          if(row.closest("thead"))continue;
          const c=[...row.cells].map(x=>nettoyer(x.textContent));
          if(c.length<2){c.forEach(ajouter);continue;}
          const valeur=c.slice(1).map((v,i)=>c.length>2&&enTetes[i+1]?enTetes[i+1]+" : "+v:v).join(" · ");
          lignes.push({label:c[0],valeur});
        }
        return;
      }
      if(["P","LI","ADDRESS"].includes(n.tagName)){lireLignes(n).forEach(ajouter);return;}
      for(const e of n.childNodes)parcourir(e);
    }
    parcourir(racine);return lignes.filter(x=>x.texte||x.label);
  }
  function lireArchive(html,type){
    const doc=new DOMParser().parseFromString(html,"text/html");
    doc.querySelectorAll("script,style,template,noscript,iframe,object,embed,svg,link,meta,form").forEach(n=>n.remove());
    const titre=doc.querySelector("h1");
    if(!titre||!normaliser(titre.textContent).includes(type))throw Error("Archive du document incohérente.");
    const headings=[...doc.querySelectorAll("h2")];
    const emetteur=headings.find(h=>normaliser(h.textContent)==="emetteur");
    const destinataire=headings.find(h=>normaliser(h.textContent)==="destinataire");
    if(!emetteur||!destinataire)throw Error("Coordonnées archivées indisponibles.");
    const meta=doc.querySelector(".meta");
    let references=meta?[...meta.children].map(d=>{
      const c=[...d.children];return c.length>=2?{label:nettoyer(c[0].textContent),valeur:nettoyer(c[1].textContent)}:ligneTexte(d.textContent);
    }):[];
    if(!meta){
      const p=titre.nextElementSibling;
      if(p?.tagName==="P")references=lireLignes(p).map(ligneTexte);
    }
    const warnings=[...doc.querySelectorAll(".warn")].map(n=>nettoyer(n.textContent));
    if(/test|non emis/i.test(normaliser(titre.textContent)))warnings.unshift(nettoyer(titre.textContent));
    const ref=references.find(x=>normaliser(x.label).startsWith("reference "+type))?.valeur||
      references.find(x=>/^(?:n°|numero) (?:de )?(?:facture|avoir)$/.test(normaliser(x.label)))?.valeur||"";
    const sections=[];
    const root=doc.querySelector("main")||doc.body;
    for(const n of root.children){
      if(n.tagName==="SECTION"){
        const h=n.querySelector("h2");
        if(!h||n.contains(emetteur)||n.contains(destinataire))continue;
        sections.push({titre:nettoyer(h.textContent),lignes:lireSection(n)});
      }else if(n.tagName==="FOOTER"){
        sections.push({titre:"Mentions",lignes:lireSection(n)});
      }else if(n.tagName==="TABLE"){
        sections.push({titre:"Montants",lignes:lireSection(n)});
      }else if(n.tagName==="P"&&n!==titre.nextElementSibling&&!n.matches(".warn")){
        const lignes=lireSection(n);if(lignes.length)sections.push({titre:"Informations",lignes});
      }
    }
    if(!sections.length)throw Error("Détail du document archivé indisponible.");
    return {ref,references,warnings:[...new Set(warnings)],emetteur:apresTitre(emetteur),destinataire:apresTitre(destinataire),sections};
  }
  const champ=(racine,selecteur,valeur)=>{
    const n=racine.querySelector(selecteur);
    if(!n)throw Error("Objet incomplet : "+selecteur);
    n.textContent=valeur;return n;
  };
  function lignesDans(n,lignes){
    n.replaceChildren();
    lignes.forEach((l,i)=>{if(i)n.append(document.createElement("br"));n.append(document.createTextNode(l));});
  }
  function champLecture(modele,lignes){
    const field=modele.querySelector("[data-lcdp-box-champ-formulaire]").cloneNode(true);
    field.querySelector("[data-lcdp-champ-label-zone]").remove();
    const contenu=document.createElement("div");
    contenu.className="lcdp-box-champ-formulaire__lecture";
    for(const l of lignes){
      const ligne=document.createElement("div");
      if(l.label){
        const libelle=document.createElement("strong");libelle.textContent=l.label+" : ";
        ligne.append(libelle);
      }
      const texte=document.createElement("span");
      texte.className="lcdp-box-champ-formulaire__texte-courant";
      texte.textContent=l.label?l.valeur:l.texte;
      ligne.append(texte);contenu.append(ligne);
    }
    field.querySelector("[data-lcdp-champ-control]").append(contenu);
    return field;
  }
  function titreRubrique(titre){
    const h=document.createElement("h3");
    h.className="lcdp-box-card-consultation__titre-rubrique";h.textContent=titre;return h;
  }
  function identite(lignes){
    const [premiere="",...reste]=lignes;
    const parties=premiere.split(" — ");
    return {nom:parties.shift()||"—",lignes:[...parties,...reste].filter(Boolean)};
  }
  function cardAsso(modele,lignes){
    const a=modele.querySelector("[data-lcdp-card-asso]").cloneNode(true);
    const i=identite(lignes);
    champ(a,"[data-lcdp-card-asso-nom]",i.nom);
    const siret=i.lignes.find(l=>/^SIRET\s*:/i.test(l));
    champ(a,"[data-lcdp-card-asso-siret]",siret?siret.replace(/^SIRET\s*:\s*/i,""):"—");
    const extras=i.lignes.filter(l=>l!==siret&&/^(?:TVA|RNA|SIREN|Contact)\s*:/i.test(l));
    lignesDans(a.querySelector("[data-lcdp-card-asso-siege]"),i.lignes.filter(l=>l!==siret&&!extras.includes(l)));
    for(const l of extras){
      const {label,valeur}=ligneTexte(l);
      const ligne=a.querySelector("[data-lcdp-card-asso-siret]").parentElement.cloneNode(true);
      ligne.querySelector(".lcdp-box-card-produit__label").textContent=label+" :";
      const v=ligne.querySelector(".lcdp-box-card-produit__valeur");v.removeAttribute("data-lcdp-card-asso-siret");v.textContent=valeur;
      a.append(ligne);
    }
    return a;
  }
  function cardDestinataire(modele,lignes){
    const a=modele.querySelector("[data-lcdp-card-donateur]").cloneNode(true);
    const i=identite(lignes);
    champ(a,"[data-lcdp-card-donateur-identite]",i.nom);
    a.querySelector("[data-lcdp-card-donateur-adresse-ligne]").hidden=!i.lignes.length;
    lignesDans(a.querySelector("[data-lcdp-card-donateur-adresse]"),i.lignes);
    return a;
  }
  function cardMontants(modele,lignes){
    const ttc=lignes.find(l=>/^(?:total(?: avoir)?|montant) ttc$/.test(normaliser(l.label)));
    const ht=lignes.find(l=>/^(?:total|montant|base) ht$/.test(normaliser(l.label)));
    const tva=lignes.find(l=>/^tva(?: totale| \(.+\))?$/.test(normaliser(l.label)));
    if(!ttc||!ht||!tva)return null;
    const prix=modele.querySelector("[data-lcdp-box-card-prix]").cloneNode(true);
    for(const [cle,l] of [["ttc",ttc],["ht",ht],["tva",tva]]){
      champ(prix,"[data-lcdp-card-prix-"+cle+"-label]",l.label);
      champ(prix,"[data-lcdp-card-prix-"+cle+"]",l.valeur);
    }
    return {prix,reste:lignes.filter(l=>![ttc,ht,tva].includes(l))};
  }

  // Facture : les données proviennent exclusivement de la pièce archivée.
  const valeurFacture=v=>{
    const t=nettoyer(v);
    return !t||/^(?:—|-|non attribu[eé]e?|non renseign[eé]e?|non disponible|n\/a|à venir|à compléter|pas encore prépar[eé]e?)$/i.test(t)
      ||/\bDEMO\b|\bDÉMO\b|À COMPLÉTER|A-COMPLETER/i.test(t)? "—":t;
  };
  function lireFacture(html){
    const base=lireArchive(html,"facture");
    const doc=new DOMParser().parseFromString(html,"text/html");
    const sections=[...doc.querySelectorAll("section")];
    const section=nom=>sections.find(n=>normaliser(n.querySelector("h2")?.textContent)===nom);
    const ref=(...labels)=>valeurFacture(base.references.find(r=>labels.includes(normaliser(r.label)))?.valeur);
    const reference=ref("reference facture");
    const numero=ref("numero de facture","n° facture","n° de facture");
    const commande=ref("bon de commande","commande","numero de commande");
    const dateBrute=ref("date facture","date de facture","date commande","date de commande");
    const date=dateBrute.match(/^\d{2}\/\d{2}\/\d{4}/)?.[0]||dateBrute;
    // La référence commerciale et le numéro comptable, lorsqu'il existe, restent distincts.
    const numeroVisible=reference==="—"?numero:numero!=="—"&&numero!==reference?reference+" ("+numero+")":reference;
    const prestation=section("prestations");
    const periode=valeurFacture(prestation?.querySelector("p")?.textContent);
    const produits=[...(prestation?.querySelectorAll("tbody tr")||[])].map(tr=>[...tr.cells].map(td=>valeurFacture(td.textContent))).filter(x=>x.length>=2);
    const montants=section("montants")||section("totaux");
    const lignes=lireSection(montants||doc.createElement("div"));
    const montant=(...labels)=>valeurFacture(lignes.find(r=>labels.includes(normaliser(r.label)))?.valeur);
    const ventilation=[...(montants?.querySelectorAll("table tbody tr")||[])].map(tr=>[...tr.cells].map(td=>valeurFacture(td.textContent))).filter(x=>x.length===3&&/%$/.test(x[0]));
    const paiement=section("conditions de reglement");
    const echeances=[...(paiement?.querySelectorAll("tbody tr")||[])].map(tr=>[...tr.cells].map(td=>valeurFacture(td.textContent))).filter(x=>x.length>=3);
    return {...base,numeroVisible,commande,date,periode,produits,ventilation,echeances,
      ttc:montant("total ttc"),ht:montant("total ht","base ht"),tva:montant("tva totale","tva")};
  }
  function cardAssoFacture(modele,lignes){
    const a=modele.querySelector("[data-lcdp-card-asso]").cloneNode(true);
    const [nom,...reste]=lignes;
    champ(a,"[data-lcdp-card-asso-nom]","Association La Clé du Parc");
    const siret=reste.find(l=>/^SIRET\s*:/i.test(l));
    const tva=reste.find(l=>/^TVA\s*:/i.test(l));
    const valeur=l=>valeurFacture(l?.replace(/^[^:]+:\s*/,""));
    champ(a,"[data-lcdp-card-asso-siret]",valeur(siret));
    const adresse=reste.filter(l=>!/^(?:SIRET|TVA|RNA|SIREN|Contact)\s*:/i.test(l)&&!/@/.test(l)&&!/^https?:/i.test(l));
    const adresseNet=adresse.map(valeurFacture).filter(l=>l!=="—");
    lignesDans(a.querySelector("[data-lcdp-card-asso-siege]"),adresseNet.length?adresseNet:["—"]);
    const ligne=a.querySelector("[data-lcdp-card-asso-siret]").parentElement.cloneNode(true);
    ligne.querySelector(".lcdp-box-card-produit__label").textContent="N° TVA :";
    const v=ligne.querySelector(".lcdp-box-card-produit__valeur");v.removeAttribute("data-lcdp-card-asso-siret");v.textContent=valeur(tva);
    a.append(ligne);return a;
  }
  function cardDestinataireFacture(modele,lignes){
    const a=modele.querySelector("[data-lcdp-card-donateur]").cloneNode(true);
    const [nom,...reste]=lignes;
    champ(a,"[data-lcdp-card-donateur-identite]",valeurFacture(nom));
    const adresse=reste.filter(l=>!/@/.test(l)).map(valeurFacture).filter(l=>l!=="—");
    lignesDans(a.querySelector("[data-lcdp-card-donateur-adresse]"),adresse.length?adresse:["—"]);
    return a;
  }
  function prixTotalFacture(modele,d){
    const a=modele.querySelector("[data-lcdp-box-card-prix]").cloneNode(true);
    a.classList.add("lcdp-box-card-prix--total");
    const total=champ(a,"[data-lcdp-card-prix-ttc]",d.ttc);
    const fort=document.createElement("strong");fort.textContent=d.ttc;total.replaceChildren(fort);
    champ(a,"[data-lcdp-card-prix-ttc-label]","Montant TTC");
    champ(a,"[data-lcdp-card-prix-ht-label]","Montant HT");
    champ(a,"[data-lcdp-card-prix-ht]",d.ht);
    champ(a,"[data-lcdp-card-prix-tva-label]",d.ventilation.length===1?"TVA "+d.ventilation[0][0]:"TVA");
    champ(a,"[data-lcdp-card-prix-tva]",d.tva);
    if(d.ventilation.length>1){
      const modeleLigne=a.querySelector("[data-lcdp-card-prix-tva]").closest(".lcdp-box-card-prix__row");
      const ht=a.querySelector("[data-lcdp-card-prix-ht]").closest(".lcdp-box-card-prix__row");
      for(const [taux,base,tva] of d.ventilation){
        const l=modeleLigne.cloneNode(true);
        const dt=l.querySelector("dt"),dd=l.querySelector("dd");
        dt.removeAttribute("data-lcdp-card-prix-tva-label");dd.removeAttribute("data-lcdp-card-prix-tva");
        dt.textContent="TVA "+taux+" (HT "+base+")";dd.textContent=tva;ht.before(l);
      }
    }
    return a;
  }
  function prestationsFacture(modele,d){
    const f=document.createDocumentFragment();
    for(const [index,p] of d.produits.entries()){
      const a=modele.querySelector("[data-lcdp-box-card-abo-souscrit]").cloneNode(true);
      champ(a,"[data-lcdp-card-abonnement-type]",p[0]);
      a.querySelector("[data-lcdp-card-abonnement-detail]").remove();
      const l=a.querySelector("[data-lcdp-card-abonnement-periode]");
      if(index===0)l.textContent=d.periode;
      else{l.parentElement.querySelector(".lcdp-box-card-produit__label").textContent="Quantité";l.textContent=p[1];}
      f.append(a);
    }
    if(!d.produits.length){const p=document.createElement("p");p.textContent="—";f.append(p);}
    return f;
  }
  function paiementFacture(modele,d){
    const a=modele.querySelector("[data-lcdp-box-card-paiement]").cloneNode(true);
    a.querySelector(".lcdp-box-card-paiement__titre")?.remove();
    const liste=a.querySelector("[data-lcdp-card-paiement-echeances]");
    const l=liste.querySelector("[data-lcdp-card-paiement-echeance]");
    const textes=d.echeances.length?d.echeances.map(([nom,date,montant])=>nom+" : "+date+" – "+montant):["—"];
    liste.replaceChildren(...textes.map(texte=>{const n=l.cloneNode(true);n.textContent=texte;return n;}));
    return a;
  }
  function remplirFacture(box,html,cards,orderid){
    const d=lireFacture(html);
    const inserer=(cle,noeud)=>box.querySelector("[data-lcdp-financier-"+cle+"]").replaceChildren(noeud);
    inserer("references",champLecture(cards.champ,[
      {label:"N° facture",valeur:d.numeroVisible},
      {label:"N° commande",valeur:d.commande},
      {label:"Date de facture",valeur:d.date}
    ]));
    inserer("prix",prixTotalFacture(cards.prix,d));
    inserer("emetteur",cardAssoFacture(cards.asso,d.emetteur));
    inserer("destinataire",cardDestinataireFacture(cards.destinataire,d.destinataire));
    inserer("prestations",prestationsFacture(cards.prestations,d));
    inserer("paiement",paiementFacture(cards.paiement,d));
    const cgv=box.querySelector("[data-lcdp-financier-cgv]");
    if(cgv){
      const id=String(orderid||"").trim();
      if(id){
        const page=typeof window.LCDP_urlMembre==="function"
          ? window.LCDP_urlMembre("/ESPACE-MEMBRE/cgv-facture.html")
          : "./cgv-facture.html";
        cgv.href=page+"?orderid="+encodeURIComponent(id);
        cgv.hidden=false;
      }else{
        cgv.parentElement.textContent="CGV de cette commande : référence indisponible.";
      }
    }
  }

  function remplir(box,donnees,cards){
    champ(box,"[data-lcdp-financier-numero]",donnees.ref);
    const inserer=(cle,noeud)=>box.querySelector("[data-lcdp-financier-"+cle+"]").replaceChildren(noeud);
    inserer("references",champLecture(cards.champ,[...donnees.warnings.map(texte=>({texte})),...donnees.references]));
    inserer("emetteur",cardAsso(cards.asso,donnees.emetteur));
    inserer("destinataire",cardDestinataire(cards.destinataire,donnees.destinataire));
    const noeuds=[];
    for(const s of donnees.sections){
      if(!s.lignes.length)continue;
      noeuds.push(titreRubrique(s.titre));
      const m=cardMontants(cards.prix,s.lignes);
      if(m){
        if(m.reste.length)noeuds.push(champLecture(cards.champ,m.reste));
        noeuds.push(m.prix);
      }else noeuds.push(champLecture(cards.champ,s.lignes));
    }
    box.querySelector("[data-lcdp-financier-sections]").replaceWith(...noeuds);
  }
  async function imprimerDocument(box,bandeau) {
    await document.fonts.ready;
    const iframe=document.createElement("iframe");
    iframe.title=box.dataset.lcdpDocumentType==="avoir"?"Avoir":"Facture";
    iframe.className="lcdp-document-impression-frame";
    document.body.append(iframe);
    const doc=iframe.contentDocument;
    const fenetre=iframe.contentWindow;
    if(!doc||!fenetre){iframe.remove();throw Error("Impression indisponible.");}
    try {
      doc.open();doc.write("<!doctype html><html><head><meta charset='utf-8'></head><body></body></html>");doc.close();
      for(const attr of document.documentElement.attributes)doc.documentElement.setAttribute(attr.name,attr.value);
      doc.body.className=document.body.className;
      doc.body.classList.add("lcdp-document-impression");
      doc.title=iframe.title+" La Clé du Parc";
      const base=doc.createElement("base");base.href=document.baseURI;doc.head.append(base);
      const chargements=[];
      for(const source of document.querySelectorAll('link[rel="stylesheet"]')){
        const copie=doc.importNode(source,true);
        copie.href=source.href;
        chargements.push(new Promise((resolve,reject)=>{
          copie.addEventListener("load",resolve,{once:true});
          copie.addEventListener("error",()=>reject(Error("Styles d’impression indisponibles.")),{once:true});
        }));
        doc.head.append(copie);
      }
      const support=doc.createElement("div");
      support.className="lcdp-document-impression__support lcdp-app-wrapper lcdp-app-wrapper--a4";
      doc.body.append(support);
      function reproduire(source) {
        const copie=doc.importNode(source,true);
        for(const n of [copie,...copie.querySelectorAll("[style]")])n.removeAttribute("style");
        const originaux=source.querySelectorAll("img");
        copie.querySelectorAll("img").forEach((img,i)=>{
          if(originaux[i].currentSrc)img.src=originaux[i].currentSrc;
          img.removeAttribute("srcset");
        });
        return copie;
      }
      const slot=doc.createElement("div");slot.id="lcdp-bandeau-slot";
      slot.append(reproduire(bandeau));support.append(slot,reproduire(box));
      await Promise.all(chargements);
      await Promise.all([...doc.images].map(img=>img.decode()));
      await doc.fonts.ready;
      await new Promise(resolve=>fenetre.requestAnimationFrame(()=>fenetre.requestAnimationFrame(resolve)));
      fenetre.addEventListener("afterprint",()=>iframe.remove(),{once:true});
      fenetre.focus();
      fenetre.print();
    } catch(e) {iframe.remove();throw e;}
  }

  async function ouvrir({html,type,orderid,fragment,cards,parcours,afficherErreur}){
    if(!["facture","avoir"].includes(type))throw Error("Type de document inconnu.");
    const box=fragment.querySelector("[data-lcdp-document-financier]");
    if(!box||!parcours?.contenu)throw Error("Conteneur du document indisponible.");
    if(type==="facture")remplirFacture(box,html,cards,orderid);
    else remplir(box,lireArchive(html,type),cards);
    const original=document.getElementById("lcdp-bandeau-slot")?.querySelector(".lcdp-box-bandeau-nav");
    const lien=original?.querySelector(".lcdp-box-bandeau-nav__logo-link");
    if(!lien)throw Error("Bandeau standard indisponible.");
    const fixe=document.createElement("div");fixe.className=lien.className;fixe.append(...lien.childNodes);lien.replaceWith(fixe);
    const menu=original.querySelector(".lcdp-box-bandeau-nav__burger-slot");
    const menuHidden=menu?.hidden;const menuInert=menu?.hasAttribute("inert");
    if(menu){menu.hidden=true;menu.setAttribute("inert","");}
    const pied=document.getElementById("lcdp-footer-slot");const etatPied=pied?.hidden;if(pied)pied.hidden=true;
    let ferme=false;
    const clore=()=>{
      if(ferme)return;ferme=true;document.removeEventListener("keydown",clavier);
      lien.append(...fixe.childNodes);fixe.replaceWith(lien);
      if(menu){menu.hidden=menuHidden;if(!menuInert)menu.removeAttribute("inert");}
      if(pied)pied.hidden=etatPied;parcours.fermer();
    };
    const clavier=e=>{if(e.key==="Escape"){e.preventDefault();clore();}};
    const fermer=box.querySelector("[data-lcdp-financier-close]");
    const imprimer=box.querySelector("[data-lcdp-financier-print]");
    fermer.addEventListener("click",clore);
    imprimer.addEventListener("click",async()=>{
      if(imprimer.disabled)return;
      imprimer.disabled=true;imprimer.setAttribute("aria-busy","true");
      try{await imprimerDocument(box,original);}
      catch(e){console.error("PDF document financier :",e);if(!ferme)afficherErreur("Impossible de générer le PDF.");}
      finally{imprimer.disabled=false;imprimer.removeAttribute("aria-busy");}
    });
    parcours.contenu.replaceChildren(box);
    document.addEventListener("keydown",clavier);
    const titreFocus=box.querySelector('h1,h2,h3')||box;titreFocus.tabIndex=-1;titreFocus.focus({preventScroll:true});
  }
  // Lecture de la référence archivée sans montage ni injection de HTML.
  function lireReferenceArchive(html, type) {
    const { references } = lireArchive(html, type);
    const prefixe = type === "avoir" ? /^A[-\w]/i : /^F[-\w]/i;
    const reference = references.find(x => normaliser(x.label).startsWith("reference " + type))?.valeur;
    const numero = references.find(x => /^(?:n°|numero) (?:de )?(?:facture|avoir)$/.test(normaliser(x.label)))?.valeur;
    return [reference, numero].map(nettoyer).find(v => prefixe.test(v)) || "";
  }
  // Le résumé de la pièce reprend exactement les données lues par sa consultation.
  function lireResumeFacture(html) {
    const d=lireFacture(html);
    return {libelle: d.produits[0]?.[0] || "", periode: d.periode === "—" ? "" : d.periode};
  }
  window.LCDP_DOCUMENT_FINANCIER=Object.freeze({ouvrir,lireReferenceArchive,lireResumeFacture});
})();

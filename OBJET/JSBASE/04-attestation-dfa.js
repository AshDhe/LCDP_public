(() => {
  "use strict";

  // Le reçu archivé reste la source de vérité. Aucun HTML du serveur n'est injecté.
  const blocs = new Set(["H1","H2","H3","P","DIV","SECTION","ARTICLE","HEADER","FOOTER","MAIN","ASIDE","LI","DT","DD","TR","ADDRESS"]);
  function lireLignes(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    doc.querySelectorAll("script,style,template,noscript,iframe,object,svg,link,meta").forEach(n => n.remove());
    const lignes = [];
    let courant = "";
    const terminer = () => {
      const t = courant.replace(/\s+/g," ").trim();
      if (t) lignes.push(t);
      courant = "";
    };
    function visiter(n) {
      if (n.nodeType === 3) { courant += n.nodeValue; return; }
      if (n.nodeType !== 1) return;
      if (n.tagName === "BR") { terminer(); return; }
      const bloc = blocs.has(n.tagName);
      if (bloc) terminer();
      for (const enfant of n.childNodes) visiter(enfant);
      if (bloc) terminer();
    }
    visiter(doc.body);
    terminer();
    return lignes;
  }

  function lireRecu(html, dfa) {
    const lignes=lireLignes(html);
    const titre=lignes.find(x=>/^Reçu des dons et versements/i.test(x));
    const ordre=lignes.find(x=>/^Numéro d[’']ordre\s*:/i.test(x));
    const b=lignes.findIndex(x=>/^Organisme bénéficiaire$/i.test(x));
    const d=lignes.findIndex(x=>/^Donateur$/i.test(x));
    const m=lignes.findIndex(x=>/^(?:Le bénéficiaire reconnaît avoir reçu|Montant du versement simulé\s*:)/i.test(x));
    if(!titre||!ordre||b<0||d<=b||m<=d)throw Error("Le reçu archivé ne présente pas la structure attendue.");
    const valeur=l=>String(l||"").replace(/^[^:]+:\s*/,"").trim();
    const disponible=l=>!!l&&!/^(?:non renseign[ée]e?|—|-|n\/a|à compléter)$/i.test(valeur(l))&&!/:\s*$/.test(l);
    const numero=valeur(ordre);
    if(!numero)throw Error("Numéro d’attestation absent du reçu.");
    const infos=lignes.slice(b+1,d);
    const autres=infos.slice(1).filter(disponible);
    const siret=valeur(autres.find(x=>/^SIRET\s*:/i.test(x)))||"—";
    const adresseAsso=autres.filter(x=>!/^(?:SIREN|SIRET|RNA|Objet\s*:|Catégorie\s*:)/i.test(x)&&!/^Association$/i.test(x)&&!/(?:ADRESSE À COMPLÉTER|VILLE À COMPLÉTER)/i.test(x)).map(x=>x.replace(/^Siège social\s*:\s*/i,"")).filter(Boolean);
    const donateur=lignes.slice(d+1,m).filter(disponible);
    const suite=lignes.slice(m+1);
    const date=valeur(suite.find(x=>/^Date du versement\s*:/i.test(x)))||"—";
    const estMetadonnee=l=>/^(?:Date(?: du versement| d[’']émission(?: de l[’']attestation)?)?|Mode de versement|Forme du don|Nature|Signature|Qualité|Représentant légal|Signataire)\s*:/i.test(l);
    const certification=[...lignes.slice(0,b).filter(l=>l!==titre&&l!==ordre),...suite]
      .filter(l=>!estMetadonnee(l)&&!/^Attestation à conserver\.?$/i.test(l));
    const nature=suite.find(l=>/^Nature\s*:/i.test(l))||"Nature : numéraire";
    const emission=Number.isFinite(Date.parse(dfa.dateConfirmation))
      ? new Intl.DateTimeFormat("fr-FR",{timeZone:"Europe/Paris",day:"2-digit",month:"2-digit",year:"numeric"}).format(new Date(dfa.dateConfirmation))
      : "—";
    certification.push(nature,"Attestation à conserver.","Date d’émission : "+emission,"Signataire : Président de l’association");
    const montant=Number.isSafeInteger(dfa.montantCentimes)?new Intl.NumberFormat("fr-FR",{style:"currency",currency:"EUR"}).format(dfa.montantCentimes/100):"—";
    return {titre:"Attestation DFA",numero,nomAsso:"Association La Clé du Parc",adresseAsso,siret,date,montant,sections:[
      ["Donateur",donateur,"donateur"],
      ["Bénéficiaire",["Association La Clé du Parc","Siège social : "+(adresseAsso.join(", ")||"—"),"SIRET : "+siret],"beneficiaire"],
      ["Versement",["DFA personnelle","Date : "+date,"Forme du don : versement par carte bancaire en ligne"],"produit"],
      ["Montant du versement",[montant],"prix"],
      ["Certification",certification,"certification"]
    ]};
  }

  function remplir(box,donnees,dfa,cards) {
    const champ=(racine,selecteur,valeur)=>{
      const n=racine.querySelector(selecteur);
      if(!n)throw Error("Objet incomplet : "+selecteur);
      n.textContent=valeur;
      return n;
    };
    const inserer=(cle,noeud)=>{
      if(!noeud)throw Error("Card indisponible : "+cle);
      box.querySelector("[data-lcdp-attestation-"+cle+"]").replaceChildren(noeud);
    };
    const valeur=l=>String(l||"").replace(/^[^:]+:\s*/,"").trim();
    const lignesDans=(noeud,lignes)=>{
      noeud.replaceChildren();
      for(const [i,l] of lignes.entries()){if(i)noeud.append(document.createElement("br"));noeud.append(document.createTextNode(l));}
    };
    champ(box,"[data-lcdp-attestation-numero]","N° "+donnees.numero);
    const sections=Object.fromEntries(donnees.sections.map(([,lignes,cle])=>[cle,lignes]));

    const donateur=cards.donateur.querySelector("[data-lcdp-card-donateur]");
    const nom=sections.donateur.find(l=>/^Nom\s*:/i.test(l));
    const prenom=sections.donateur.find(l=>/^Prénoms?\s*:/i.test(l));
    champ(donateur,"[data-lcdp-card-donateur-identite]",[valeur(nom).toLocaleUpperCase("fr-FR"),valeur(prenom)].filter(Boolean).join(" ")||"—");
    const adresse=sections.donateur.filter(l=>l!==nom&&l!==prenom).map(l=>l.replace(/^Adresse\s*:\s*/i,"")).filter(Boolean);
    donateur.querySelector("[data-lcdp-card-donateur-adresse-ligne]").hidden=!adresse.length;
    lignesDans(donateur.querySelector("[data-lcdp-card-donateur-adresse]"),adresse);
    inserer("donateur",donateur);

    const asso=cards.asso.querySelector("[data-lcdp-card-asso]");
    champ(asso,"[data-lcdp-card-asso-nom]",donnees.nomAsso);
    lignesDans(asso.querySelector("[data-lcdp-card-asso-siege]"),donnees.adresseAsso.length?donnees.adresseAsso:["—"]);
    champ(asso,"[data-lcdp-card-asso-siret]",donnees.siret);
    inserer("beneficiaire",asso);

    const modele=cards.dfa.querySelector("template[data-lcdp-card-dfa-produit]");
    const produit=modele?.content.firstElementChild?.cloneNode(true);
    if(!produit)throw Error("Card DFA indisponible.");
    const montant=donnees.montant;
    champ(produit,"[data-lcdp-card-dfa-montant]","");
    const attribution=produit.querySelector("[data-lcdp-card-dfa-attribution]");
    const ligneModele=attribution.closest(".lcdp-box-card-produit__ligne");
    ligneModele.querySelector(".lcdp-box-card-produit__label").textContent="Date";
    attribution.textContent=donnees.date;
    inserer("produit",produit);

    const prix=cards.prix.querySelector("[data-lcdp-box-card-prix]");
    prix.setAttribute("aria-label","Montant du versement");
    champ(prix,"[data-lcdp-card-prix-ttc-label]","Montant versé");
    champ(prix,"[data-lcdp-card-prix-ttc]",montant);
    champ(prix,"[data-lcdp-card-prix-tva-label]","Forme du don");
    champ(prix,"[data-lcdp-card-prix-tva]","Versement par carte bancaire en ligne");
    prix.querySelector("[data-lcdp-card-prix-ht]").closest(".lcdp-box-card-prix__row").remove();
    inserer("prix",prix);

    const field=cards.champ.querySelector("[data-lcdp-box-champ-formulaire]").cloneNode(true);
    field.querySelector("[data-lcdp-champ-label-zone]").remove();
    const contenu=document.createElement("div");
    contenu.className="lcdp-box-champ-formulaire__lecture";
    const mentions=sections.certification;
    const texte=document.createElement("div");
    texte.textContent=mentions.slice(0,-2).join(" ");
    texte.style.fontWeight="400";
    contenu.append(texte);
    for(const mention of mentions.slice(-2)){
      const ligne=document.createElement("div");
      const separation=mention.indexOf(":");
      const libelle=document.createElement("strong");
      libelle.textContent=mention.slice(0,separation+1);
      const valeur=document.createElement("span");
      valeur.textContent=mention.slice(separation+1);
      valeur.style.fontWeight="400";
      ligne.append(libelle,valeur);
      contenu.append(ligne);
    }
    field.querySelector("[data-lcdp-champ-control]").append(contenu);
    inserer("certification",field);
  }

  // Impression du DOM affiché : mêmes nœuds, textes et styles calculés.
  // Aucun gabarit PDF indépendant ni recomposition des mentions.
  async function imprimerDocument(box,bandeau) {
    await document.fonts.ready;
    const iframe=document.createElement("iframe");
    iframe.title="Attestation DFA";
    Object.assign(iframe.style,{position:"fixed",left:"-100000px",top:"0",width:"194mm",height:"281mm",border:"0"});
    document.body.append(iframe);
    const doc=iframe.contentDocument;
    const fenetre=iframe.contentWindow;
    if(!doc||!fenetre){iframe.remove();throw Error("Impression indisponible.");}
    try {
      doc.open();doc.write("<!doctype html><html><head><meta charset='utf-8'></head><body></body></html>");doc.close();
      for(const attr of document.documentElement.attributes)doc.documentElement.setAttribute(attr.name,attr.value);
      doc.body.className=document.body.className;
      doc.title="Attestation DFA La Clé du Parc";
      const base=doc.createElement("base");base.href=document.baseURI;doc.head.append(base);
      const chargements=[];
      for(const source of document.querySelectorAll('link[rel="stylesheet"],style')){
        const copie=doc.importNode(source,true);
        if(copie.tagName==="LINK")chargements.push(new Promise((resolve,reject)=>{
          copie.addEventListener("load",resolve,{once:true});
          copie.addEventListener("error",()=>reject(Error("Styles d’impression indisponibles.")),{once:true});
        }));
        doc.head.append(copie);
      }
      const style=doc.createElement("style");
      style.textContent=`
        @page {size:A4 portrait;margin:8mm}
        html,body {width:auto!important;height:auto!important;min-height:0!important;max-height:none!important;margin:0!important;padding:0!important;overflow:visible!important;background:#fff!important;display:block!important}
        * {-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
        #dfa-papier {box-sizing:border-box!important;width:194mm!important;max-width:100%!important;min-height:280mm!important;height:auto!important;display:flex!important;flex-direction:column!important;justify-content:center!important;margin:0 auto!important;overflow:visible!important;gap:12px}
        #dfa-papier > #lcdp-bandeau-slot, #dfa-papier > [data-lcdp-attestation-dfa] {width:100%!important;max-width:none!important;height:auto!important;max-height:none!important;min-height:0!important;flex:0 0 auto!important;margin:0!important;overflow:visible!important}
        #dfa-papier .lcdp-box-bandeau-nav {position:relative!important;inset:auto!important;width:100%!important;max-width:none!important;height:auto!important;min-height:68px!important;overflow:visible!important}
        #dfa-papier .lcdp-box-bandeau-nav__inner {width:100%!important;max-width:none!important;height:auto!important;min-height:68px!important;margin:0!important;display:flex!important;align-items:center!important}
        #dfa-papier .lcdp-box-bandeau-nav__logo-link {display:flex!important;align-items:center!important;gap:12px!important;width:auto!important;max-width:none!important}
        #dfa-papier .lcdp-bandeau-restreint-title,#dfa-papier .lcdp-bandeau-restreint-subtitle {white-space:nowrap!important;width:auto!important;max-width:none!important}
        #dfa-papier .lcdp-box-formulaire,#dfa-papier .lcdp-box-formulaire__fields {width:100%!important;max-width:none!important;height:auto!important;max-height:none!important;overflow:visible!important}
        #dfa-papier .lcdp-box-formulaire {padding:20px!important}
        #dfa-papier .lcdp-box-formulaire__fields {gap:8px!important}
        #dfa-papier .lcdp-box-formulaire__fields > div,#dfa-papier .lcdp-box-formulaire__fields article,#dfa-papier .lcdp-box-champ-formulaire,#dfa-papier .lcdp-box-champ-formulaire__control,#dfa-papier .lcdp-box-champ-formulaire__lecture {height:auto!important;max-height:none!important;overflow:visible!important;min-width:0!important}
        #dfa-papier .lcdp-box-card-dfa--produit {grid-template-rows:auto auto!important}
        #dfa-papier .lcdp-box-formulaire__fields article,#dfa-papier .lcdp-box-champ-formulaire {break-inside:avoid}
        #dfa-papier .lcdp-no-print,#dfa-papier .lcdp-box-bandeau-nav__burger-slot {display:none!important}
      `;
      doc.head.append(style);
      const support=doc.createElement("div");support.id="dfa-papier";
      doc.body.append(support);
      // Conserver les couleurs et la typographie du bandeau et du document,
      // mais laisser le navigateur recalculer la géométrie à la largeur A4.
      function reproduire(source) {
        const copie=doc.importNode(source,true);
        const originaux=[source,...source.querySelectorAll("*")];
        const copies=[copie,...copie.querySelectorAll("*")];
        const visuels=["font-family","font-size","font-weight","font-style","line-height","letter-spacing","text-transform","text-align","color","background-color","background-image","border-top-color","border-right-color","border-bottom-color","border-left-color","border-radius","box-shadow"];
        originaux.forEach((n,i)=>{
          const c=copies[i];
          if(!c.style)return;
          const calc=getComputedStyle(n);
          for(const propriete of visuels)c.style.setProperty(propriete,calc.getPropertyValue(propriete),"important");
          if(n.tagName==="IMG"){
            if(n.currentSrc)c.setAttribute("src",n.currentSrc);
            c.removeAttribute("srcset");
            c.style.setProperty("width",calc.width,"important");
            c.style.setProperty("height",calc.height,"important");
          }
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

  async function ouvrir({html,dfa,fragment,cards,parcours,urlObjet,afficherErreur}) {
    const donnees=lireRecu(html,dfa);
    const box=fragment.querySelector("[data-lcdp-attestation-dfa]");
    if(!box||!parcours?.contenu)throw Error("Conteneur attestation indisponible.");
    remplir(box,donnees,dfa,cards);
    const fermer=box.querySelector("[data-lcdp-attestation-close]");
    const imprimer=box.querySelector("[data-lcdp-attestation-print]");
    const bandeau=document.getElementById("lcdp-bandeau-slot");
    const original=bandeau?.querySelector(".lcdp-box-bandeau-nav");
    if(!original)throw Error("Bandeau standard indisponible.");
    // Le bandeau membre déjà initialisé possède les bonnes ressources et la bonne typographie.
    const lien=original.querySelector(".lcdp-box-bandeau-nav__logo-link");
    if(!lien)throw Error("Identité du bandeau membre indisponible.");
    const fixe=document.createElement("div");
    fixe.className=lien.className;
    fixe.append(...lien.childNodes);
    lien.replaceWith(fixe);
    const menu=original.querySelector(".lcdp-box-bandeau-nav__burger-slot");
    const menuHidden=menu?.hidden;
    if(menu){menu.hidden=true;menu.setAttribute("inert","");}
    const pied=document.getElementById("lcdp-footer-slot");
    const etatPied=pied?.hidden;
    if(pied)pied.hidden=true;
    let ferme=false;
    const clore=()=>{
      if(ferme)return;
      ferme=true;
      document.removeEventListener("keydown",clavier);
      lien.append(...fixe.childNodes);
      fixe.replaceWith(lien);
      if(menu){menu.hidden=menuHidden;menu.removeAttribute("inert");}
      if(pied)pied.hidden=etatPied;
      parcours.fermer();
    };
    const clavier=e=>{if(e.key==="Escape"){e.preventDefault();clore();}};
    fermer.addEventListener("click",clore);
    imprimer.addEventListener("click",async()=>{
      if(imprimer.disabled)return;
      imprimer.disabled=true;
      imprimer.setAttribute("aria-busy","true");
      try{await imprimerDocument(box,original);}
      catch(e){console.error("PDF DFA :",e);if(!ferme)afficherErreur("Impossible de générer le PDF de cette attestation.");}
      finally{imprimer.disabled=false;imprimer.removeAttribute("aria-busy");}
    });
    parcours.contenu.replaceChildren(box);
    document.addEventListener("keydown",clavier);
    imprimer.focus({preventScroll:true});
  }
  window.LCDP_ATTESTATION_DFA=Object.freeze({ouvrir});
})();

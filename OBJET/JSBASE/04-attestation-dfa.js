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
    const lignes = lireLignes(html);
    const titre = lignes.find(x => /^Reçu des dons et versements/i.test(x));
    const ordre = lignes.find(x => /^Numéro d[’']ordre\s*:/i.test(x));
    const b = lignes.findIndex(x => /^Organisme bénéficiaire$/i.test(x));
    const d = lignes.findIndex(x => /^Donateur$/i.test(x));
    const m = lignes.findIndex(x => /^Le bénéficiaire reconnaît avoir reçu/i.test(x));
    if (!titre || !ordre || b < 0 || d <= b || m <= d) {
      throw new Error("Le reçu archivé ne présente pas la structure attendue.");
    }
    const numero = ordre.replace(/^Numéro d[’']ordre\s*:\s*/i,"").trim();
    if (!numero) throw new Error("Numéro d’attestation absent du reçu.");
    const infosBeneficiaire = lignes.slice(b+1,d);
    const nomAsso = infosBeneficiaire[0] || "";
    const mentionsAsso = infosBeneficiaire.slice(1).filter(x => /^(?:SIREN|SIRET|RNA|Objet\s*:|Catégorie\s*:)/i.test(x));
    const adresseAsso = infosBeneficiaire.slice(1).filter(x => !mentionsAsso.includes(x) && !/^Association$/i.test(x));
    const beneficiaire = [nomAsso, ...adresseAsso];
    const donateur = lignes.slice(d+1,m);
    const produit = ["Produit : DFA personnelle", "Référence du versement : "+String(dfa.iddfa)];
    const prix = [lignes[m]];
    // La card asso courte ne contient que le nom et le siège. Les autres mentions archivées restent lisibles.
    const certification = [...mentionsAsso];
    for (const ligne of lignes.slice(m+1)) {
      if (/^Date du versement\s*:|^Forme du don\s*:|^Nature\s*:/i.test(ligne)) produit.push(ligne);
      else if (/^Mode de versement\s*:/i.test(ligne)) prix.push(ligne);
      else certification.push(ligne);
    }
    if (!beneficiaire.length || !donateur.length || !produit.some(x => /^Date du versement\s*:/i.test(x))) {
      throw new Error("Coordonnées ou date manquantes dans le reçu archivé.");
    }
    const test = dfa.modeTest === true || /^TEST(?:[-_ ]|$)/i.test(numero);
    const avertissement = test ? "DOCUMENT DE TEST — non valable comme justificatif fiscal." : "";
    // Toute mention additionnelle du reçu est conservée.
    for (const ligne of lignes.slice(0,b)) {
      if (ligne !== titre && ligne !== ordre) certification.unshift(ligne);
    }
    return {titre,numero,avertissement,nomAsso,adresseAsso,sections:[
      ["Donateur",donateur,"donateur"],
      ["Bénéficiaire",beneficiaire,"beneficiaire"],
      ["Produit / Versement",produit,"produit"],
      ["Prix / Montant du versement",prix,"prix"],
      ["Mentions et certification du reçu",certification,"certification"]
    ]};
  }

  function remplir(box, donnees, dfa, cards) {
    const champ = (racine, selecteur, valeur) => {
      const n = racine.querySelector(selecteur);
      if (!n) throw Error("Objet incomplet : "+selecteur);
      n.textContent = valeur;
      return n;
    };
    const inserer = (cle, noeud) => {
      if(!noeud) throw Error("Card indisponible : "+cle);
      box.querySelector("[data-lcdp-attestation-"+cle+"]").replaceChildren(noeud);
    };
    const lignesDans = (noeud,lignes) => {
      noeud.replaceChildren(...lignes.map(l=>{const span=document.createElement("span");span.textContent=l;return span;}));
    };
    champ(box,"[data-lcdp-attestation-numero]","N° d’attestation : "+donnees.numero);
    const test=champ(box,"[data-lcdp-attestation-test]",donnees.avertissement);
    test.hidden=!donnees.avertissement;
    const sections=Object.fromEntries(donnees.sections.map(([,lignes,cle])=>[cle,lignes]));

    // Identité : CARD MEMBRE propriétaire, même variante que les consultations.
    const donateur=cards.donateur.querySelector("[data-lcdp-card-membre]");
    donateur.classList.add("lcdp-box-card-membre--identite");
    const nom=sections.donateur.find(l=>/^Nom\s*:/i.test(l));
    const prenom=sections.donateur.find(l=>/^Prénoms?\s*:/i.test(l));
    champ(donateur,"[data-lcdp-card-membre-nom]",nom?.replace(/^[^:]+:\s*/,"")||"Non renseigné");
    champ(donateur,"[data-lcdp-card-membre-prenom]",prenom?.replace(/^[^:]+:\s*/,"")||"");
    inserer("donateur",donateur);

    // Les coordonnées et mentions reprennent le champ formulaire en lecture, sans style historique.
    function champLecture(titre,lignes) {
      const field=cards.champ.querySelector("[data-lcdp-box-champ-formulaire]").cloneNode(true);
      const label=document.createElement("span");
      label.className="lcdp-box-champ-formulaire__label";
      label.textContent=titre;
      field.querySelector("[data-lcdp-champ-label-zone]").append(label);
      const valeur=document.createElement("div");
      valeur.className="lcdp-box-champ-formulaire__lecture";
      for(const [i,l] of lignes.entries()){
        if(i)valeur.append(document.createElement("br"));
        valeur.append(document.createTextNode(l));
      }
      field.querySelector("[data-lcdp-champ-control]").append(valeur);
      return field;
    }
    const adresse=sections.donateur.filter(l=>l!==nom&&l!==prenom);
    if(adresse.length){
      const slot=box.querySelector("[data-lcdp-attestation-donateur]");
      slot.after(champLecture("Adresse du donateur",adresse));
    }

    const asso=cards.asso.querySelector("[data-lcdp-card-asso]");
    champ(asso,"[data-lcdp-card-asso-titre]","Bénéficiaire");
    champ(asso,"[data-lcdp-card-asso-nom]",donnees.nomAsso);
    lignesDans(asso.querySelector("[data-lcdp-card-asso-siege]"),donnees.adresseAsso.map((l,i)=>i===0&&!/^Siège social\s*:/i.test(l)?"Siège social : "+l:l));
    inserer("beneficiaire",asso);

    // CARD DFA : modèle produit officiel déjà employé dans MON COMPTE.
    const modele=cards.dfa.querySelector("template[data-lcdp-card-dfa-produit]");
    const produit=modele?.content.firstElementChild?.cloneNode(true);
    if(!produit)throw Error("Card DFA indisponible.");
    const attribution=produit.querySelector("[data-lcdp-card-dfa-attribution]");
    const ligneModele=attribution.closest(".lcdp-box-card-produit__ligne");
    const date=sections.produit.find(l=>/^Date du versement\s*:/i.test(l));
    ligneModele.querySelector(".lcdp-box-card-produit__label").textContent="Versement";
    attribution.textContent=date?.replace(/^[^:]+:\s*/,"")||"Non renseigné";
    for(const l of sections.produit.filter(x=>x!==date&&!/^Produit\s*:/i.test(x))){
      const ligne=ligneModele.cloneNode(true);
      const idx=l.indexOf(":");
      ligne.querySelector(".lcdp-box-card-produit__label").textContent=l.slice(0,idx);
      const v=ligne.querySelector(".lcdp-box-card-produit__valeur");
      v.removeAttribute("data-lcdp-card-dfa-attribution");
      v.textContent=l.slice(idx+1).trim();
      produit.append(ligne);
    }
    inserer("produit",produit);

    // CARD PRIX : variante sans ventilation HT/TVA, non applicable à ce don.
    const prix=cards.prix.querySelector("[data-lcdp-box-card-prix]");
    prix.setAttribute("aria-label","Montant du versement");
    champ(prix,"[data-lcdp-card-prix-ttc-label]","Montant versé");
    champ(prix,"[data-lcdp-card-prix-ttc]",new Intl.NumberFormat("fr-FR",{style:"currency",currency:"EUR"}).format(dfa.montantCentimes/100));
    prix.querySelector("[data-lcdp-card-prix-tva]").closest(".lcdp-box-card-prix__row").remove();
    prix.querySelector("[data-lcdp-card-prix-ht]").closest(".lcdp-box-card-prix__row").remove();
    const mode=sections.prix.find(l=>/^Mode de versement\s*:/i.test(l));
    if(mode){
      const ligne=prix.querySelector(".lcdp-box-card-prix__row").cloneNode(true);
      ligne.querySelector("dt").replaceChildren("Mode de versement");
      const dd=ligne.querySelector("dd");dd.removeAttribute("data-lcdp-card-prix-ttc");dd.textContent=mode.replace(/^[^:]+:\s*/,"").replace(/\.$/,"");
      prix.querySelector("dl").append(ligne);
    }
    inserer("prix",prix);

    const contenu=[...sections.prix.filter(l=>l!==mode),...sections.certification];
    inserer("certification",champLecture("Mentions et certification",contenu));
  }

  // PDF A4 autonome, généré localement à partir des mêmes données.
  // Les pages raster haute résolution préservent les caractères Unicode des noms.
  function creerPages(donnees) {
    const W=595.28,H=841.89,M=35,S=3;
    let canvas,ctx,y;
    const pages=[];
    function police(taille,gras=false) {
      ctx.font=(gras?"600 ":"400 ")+taille+"px Arial, sans-serif";
    }
    function lignesTexte(texte,largeur) {
      const lignes=[];
      let ligne="";
      for (const mot of String(texte).split(/\s+/)) {
        const essai=ligne?ligne+" "+mot:mot;
        if (ctx.measureText(essai).width<=largeur) { ligne=essai; continue; }
        if(ligne){lignes.push(ligne);ligne="";}
        if(ctx.measureText(mot).width<=largeur){ligne=mot;continue;}
        for(const c of mot){
          if(ligne && ctx.measureText(ligne+c).width>largeur){lignes.push(ligne);ligne="";}
          ligne+=c;
        }
      }
      if(ligne)lignes.push(ligne);
      return lignes;
    }
    function texte(lignes,x,depart,interligne,couleur) {
      ctx.fillStyle=couleur;
      for(const ligne of lignes){ctx.fillText(ligne,x,depart);depart+=interligne;}
      return depart;
    }
    function page() {
      if(canvas)pages.push(canvas);
      canvas=document.createElement("canvas");
      canvas.width=Math.round(W*S);canvas.height=Math.round(H*S);
      ctx=canvas.getContext("2d");
      if(!ctx)throw new Error("Génération PDF indisponible.");
      ctx.scale(S,S);ctx.fillStyle="#fff";ctx.fillRect(0,0,W,H);ctx.textBaseline="top";
      police(19,true);texte(["La Clé du Parc"],M,M,24,"#4e6838");
      police(15,true);texte(["Attestation de versement DFA"],M,M+28,20,"#1f2c24");
      police(10);y=texte(lignesTexte(donnees.titre,W-2*M),M,M+52,14,"#334155");
      y=texte(lignesTexte("N° d’attestation : "+donnees.numero,W-2*M),M,y+3,14,"#334155");
      if(donnees.avertissement){police(10,true);y=texte(lignesTexte(donnees.avertissement,W-2*M),M,y+4,14,"#9f1239");}
      y+=10;ctx.strokeStyle="#cbd5c0";ctx.beginPath();ctx.moveTo(M,y);ctx.lineTo(W-M,y);ctx.stroke();y+=13;
    }
    page();
    for(const [titre,lignes] of donnees.sections){
      police(10);
      let reste=lignes.flatMap(l=>lignesTexte(l,W-2*M-24));
      if(!reste.length)continue;
      let suite=false;
      while(reste.length){
        if(H-M-y<65)page();
        const max=Math.floor((H-M-y-38)/14);
        const segment=reste.splice(0,Math.max(1,max));
        const hauteur=38+segment.length*14;
        ctx.strokeStyle="#d6ddd4";ctx.lineWidth=.8;
        ctx.strokeRect(M,y,W-2*M,hauteur);
        police(12,true);texte([titre+(suite?" (suite)":"")],M+12,y+9,16,"#4e6838");
        police(10);texte(segment,M+12,y+28,14,"#1f2c24");
        y+=hauteur+10;
        if(reste.length){suite=true;page();}
      }
    }
    pages.push(canvas);
    return pages;
  }

  async function pdfDepuisPages(pages) {
    const enc=new TextEncoder(), morceaux=[], offsets=[0];
    let position=0;
    function ajouter(v){const octets=typeof v==="string"?enc.encode(v):v;morceaux.push(octets);position+=octets.length;}
    function objet(n,contenu){offsets[n]=position;ajouter(n+" 0 obj\n");ajouter(contenu);ajouter("\nendobj\n");}
    function flux(n,dico,octets){
      offsets[n]=position;ajouter(n+" 0 obj\n<< "+dico+" /Length "+octets.length+" >>\nstream\n");
      ajouter(octets);ajouter("\nendstream\nendobj\n");
    }
    ajouter("%PDF-1.4\n");
    objet(1,"<< /Type /Catalog /Pages 2 0 R >>");
    objet(2,"<< /Type /Pages /Count "+pages.length+" /Kids ["+pages.map((_,i)=>(3+3*i)+" 0 R").join(" ")+"] >>");
    for(let i=0;i<pages.length;i++){
      const c=pages[i],n=3+3*i;
      const jpeg=await new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(new Error("Image PDF indisponible.")),"image/jpeg",.95));
      const image=new Uint8Array(await jpeg.arrayBuffer());
      objet(n,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 "+(n+1)+" 0 R >> >> /Contents "+(n+2)+" 0 R >>");
      flux(n+1,"/Type /XObject /Subtype /Image /Width "+c.width+" /Height "+c.height+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode",image);
      flux(n+2,"",enc.encode("q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n"));
    }
    const xref=position;
    ajouter("xref\n0 "+offsets.length+"\n0000000000 65535 f \n");
    for(let n=1;n<offsets.length;n++)ajouter(String(offsets[n]).padStart(10,"0")+" 00000 n \n");
    ajouter("trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");
    return new Blob(morceaux,{type:"application/pdf"});
  }

  async function telecharger(donnees) {
    const pdf=await pdfDepuisPages(creerPages(donnees));
    const url=URL.createObjectURL(pdf);
    const a=document.createElement("a");
    a.href=url;
    a.download="Attestation-DFA-"+donnees.numero.replace(/[^a-zA-Z0-9_-]/g,"_")+".pdf";
    document.body.append(a);a.click();a.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),60000);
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
    // Même bandeau et même wrapper ; version non cliquable uniquement durant la consultation.
    const lecture=cards.bandeau.querySelector("[data-lcdp-box-bandeau-nav]");
    if(!lecture)throw Error("Objet bandeau commun indisponible.");
    lecture.querySelectorAll("[data-site-src]").forEach(img=>{
      img.src=urlObjet(img.dataset.siteSrc.replace(/^\/?OBJET\/?/,"/"));
    });
    const lien=lecture.querySelector(".lcdp-box-bandeau-nav__logo-link");
    const fixe=document.createElement("div");
    fixe.className=lien.className;
    fixe.append(...lien.childNodes);
    lien.replaceWith(fixe);
    lecture.querySelector(".lcdp-box-bandeau-nav__burger-slot")?.remove();
    const label=lecture.querySelector("[data-lcdp-bandeau-nav-label]");
    if(label)label.textContent="La Clé du Parc";
    const pied=document.getElementById("lcdp-footer-slot");
    const etatPied=pied?.hidden;
    original.replaceWith(lecture);
    if(pied)pied.hidden=true;
    let ferme=false;
    const clore=()=>{
      if(ferme)return;
      ferme=true;
      document.removeEventListener("keydown",clavier);
      lecture.replaceWith(original);
      if(pied)pied.hidden=etatPied;
      parcours.fermer();
    };
    const clavier=e=>{if(e.key==="Escape"){e.preventDefault();clore();}};
    fermer.addEventListener("click",clore);
    imprimer.addEventListener("click",async()=>{
      if(imprimer.disabled)return;
      imprimer.disabled=true;
      imprimer.setAttribute("aria-busy","true");
      try{await telecharger(donnees);}
      catch(e){console.error("PDF DFA :",e);if(!ferme)afficherErreur("Impossible de générer le PDF de cette attestation.");}
      finally{imprimer.disabled=false;imprimer.removeAttribute("aria-busy");}
    });
    parcours.contenu.replaceChildren(box);
    document.addEventListener("keydown",clavier);
    imprimer.focus({preventScroll:true});
  }
  window.LCDP_ATTESTATION_DFA=Object.freeze({ouvrir});
})();

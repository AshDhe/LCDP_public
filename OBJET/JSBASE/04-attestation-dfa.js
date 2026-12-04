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

  function remplir(box, donnees) {
    box.querySelector("[data-lcdp-attestation-subtitle]").textContent = donnees.titre;
    box.querySelector("[data-lcdp-attestation-numero]").textContent = "N° d’attestation : "+donnees.numero;
    const test = box.querySelector("[data-lcdp-attestation-test]");
    test.hidden = !donnees.avertissement;
    test.textContent = donnees.avertissement;
    for (const [,lignes,cle] of donnees.sections) {
      const slot = box.querySelector("[data-lcdp-attestation-"+cle+"]");
      if(cle === "beneficiaire") {
        slot.querySelector("[data-lcdp-card-asso-titre]").textContent="Bénéficiaire";
        slot.querySelector("[data-lcdp-card-asso-nom]").textContent=donnees.nomAsso;
        const siege=slot.querySelector("[data-lcdp-card-asso-siege]");
        for(const [i,ligne] of donnees.adresseAsso.entries()) {
          const span=document.createElement("span");
          span.textContent=i===0 && !/^Siège social\s*:/i.test(ligne) ? "Siège social : "+ligne : ligne;
          siege.append(span);
        }
        continue;
      }
      for (const ligne of lignes) {
        const span = document.createElement("span");
        span.textContent = ligne;
        slot.append(span);
      }
    }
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

  async function ouvrir({html,dfa,fragment,cardAsso,slot,urlObjet,afficherErreur}) {
    const donnees=lireRecu(html,dfa);
    const box=fragment.querySelector("[data-lcdp-attestation-dfa]");
    if(!box||!slot)throw new Error("Conteneur attestation indisponible.");
    const asso=cardAsso.querySelector("[data-lcdp-card-asso]");
    if(!asso)throw new Error("Card asso indisponible.");
    box.querySelector("[data-lcdp-attestation-beneficiaire]").replaceChildren(asso);
    remplir(box,donnees);
    const logo=box.querySelector("[data-site-src]");
    logo.src=urlObjet(logo.dataset.siteSrc);
    const fermer=box.querySelector("[data-lcdp-attestation-close]");
    const imprimer=box.querySelector("[data-lcdp-attestation-print]");
    const focusInitial=document.activeElement;
    const zones=[...slot.parentElement.children].filter(n=>n!==slot&&!n.inert);
    let ferme=false;
    const clore=()=>{
      if(ferme)return;
      ferme=true;
      document.removeEventListener("keydown",clavier);
      box.remove();zones.forEach(n=>n.inert=false);
      if(focusInitial?.isConnected)focusInitial.focus();
    };
    const clavier=e=>{
      if(e.key==="Escape"){e.preventDefault();clore();}
      else if(e.key==="Tab"){
        const choix=[fermer,imprimer].filter(n=>!n.disabled);
        const premier=choix[0],dernier=choix[choix.length-1];
        if(e.shiftKey&&document.activeElement===premier){e.preventDefault();dernier.focus();}
        else if(!e.shiftKey&&document.activeElement===dernier){e.preventDefault();premier.focus();}
      }
    };
    fermer.addEventListener("click",clore);
    box.addEventListener("click",e=>{if(e.target===box)clore();});
    imprimer.addEventListener("click",async()=>{
      if(imprimer.disabled)return;
      imprimer.disabled=true;
      imprimer.setAttribute("aria-busy","true");
      try{await telecharger(donnees);}
      catch(e){console.error("PDF DFA :",e);if(!ferme){clore();afficherErreur("Impossible de générer le PDF de cette attestation.");}}
      finally{imprimer.disabled=false;imprimer.removeAttribute("aria-busy");}
    });
    slot.replaceChildren(box);
    zones.forEach(n=>n.inert=true);
    document.addEventListener("keydown",clavier);
    fermer.focus();
  }
  window.LCDP_ATTESTATION_DFA=Object.freeze({ouvrir});
})();

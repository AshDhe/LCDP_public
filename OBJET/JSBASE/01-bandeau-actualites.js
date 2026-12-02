(() => {
  'use strict';
  if(window.LCDP_BANDEAU_ACTUALITES)return;
  const cfg=window.SITE_CONFIG||{};
  const base=String(cfg.publicBaseUrl||window.SITE_BASE||'').replace(/\/$/,'');
  const url=p=>typeof cfg.publicUrl==='function'?cfg.publicUrl(p):base+p;
  const articleUrl=id=>url('/ESPACE-PUBLIC/actualite.html?id='+encodeURIComponent(id));
  function node(t,text,cls){const e=document.createElement(t);if(text)e.textContent=text;if(cls)e.className=cls;return e;}
  let gabaritsEnCours;
  function preparer(){
    if(!gabaritsEnCours)gabaritsEnCours=(async()=>{
      const chemin='/HTMLBASE/01-box-bandeau-actualites.html?v=20261202-bandeau-actualites-v1';
      const r=await fetch(typeof cfg.objetUrl==='function'?cfg.objetUrl(chemin):url('/OBJET'+chemin),{cache:'no-cache'});
      if(!r.ok)throw Error('Gabarit du bandeau actualités indisponible');
      const modele=document.createElement('template');modele.innerHTML=await r.text();
      const phrases=modele.content.querySelector('template[data-lcdp-actualites-gabarit="phrases"]');
      const lien=modele.content.querySelector('template[data-lcdp-actualites-gabarit="lien"]');
      if(!phrases||!lien||!phrases.content.querySelector('button.public-home__phrase')||!phrases.content.querySelector('p.public-home__phrase')||!lien.content.querySelector('.lcdp-actu-bandeau-titre')||!lien.content.querySelector('.lcdp-actu-bandeau-etiquette')||!lien.content.querySelector('.lcdp-actu-bandeau-texte'))throw Error('Gabarit actualités incomplet');
      return {phrases,lien};
    })().catch(e=>{gabaritsEnCours=null;throw e;});
    return gabaritsEnCours;
  }
  function construireDiffusion(titresAPropos,articles){
    const actualites=articles.filter(a=>a.bandeau===true).slice().sort((a,b)=>(Date.parse(b.datepublication)||0)-(Date.parse(a.datepublication)||0));
    if(!titresAPropos.length)return actualites;
    if(!actualites.length)return titresAPropos.slice();
    // Boucle complète : chaque rubrique conserve son ordre, même si leurs tailles diffèrent.
    const pgcd=(a,b)=>b?pgcd(b,a%b):a;
    const tours=titresAPropos.length*actualites.length/pgcd(titresAPropos.length,actualites.length);
    const diffusion=[];
    for(let i=0;i<tours;i++)diffusion.push(titresAPropos[i%titresAPropos.length],actualites[i%actualites.length]);
    return diffusion;
  }
  // Une seule phrase visible ; le clic sur le texte permet de suspendre le défilement.
  function phrasesVerticales(slot,articles,gabarit){
    slot.replaceChildren();
    slot.hidden=!articles.length;
    if(!articles.length)return;
    const fragment=gabarit.content.cloneNode(true);
    const plusieurs=articles.length>1;
    const phrase=fragment.querySelector(plusieurs?'button':'p');
    fragment.querySelector(plusieurs?'p':'button').remove();
    slot.append(fragment);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const lecture=4000,transition=875;
    let index=0,timer,paused=reduced.matches,stopped=false;
    function afficher(){
      const article=articles[index];
      phrase.textContent=String(article.titre);
      phrase.dataset.type=article.type==='a-propos'?'apropos':'actualite';
    }
    afficher();
    if(!plusieurs)return;
    function label(){
      phrase.setAttribute('aria-pressed',String(paused));
      phrase.title=paused?'Reprendre le défilement des phrases':'Mettre les phrases en pause';
    }
    function reset(){
      clearTimeout(timer);
      phrase.classList.remove('is-entering','is-leaving');
    }
    function disponible(){return !paused&&!stopped&&!document.hidden;}
    function planifier(){
      reset();
      if(disponible())timer=setTimeout(suivant,lecture);
    }
    function suivant(){
      if(!disponible())return;
      if(reduced.matches){index=(index+1)%articles.length;afficher();planifier();return;}
      phrase.classList.add('is-leaving');
      timer=setTimeout(()=>{
        if(!disponible()){reset();return;}
        index=(index+1)%articles.length;afficher();
        phrase.classList.remove('is-leaving');phrase.classList.add('is-entering');
        timer=setTimeout(planifier,transition);
      },transition);
    }
    phrase.addEventListener('click',()=>{paused=!paused;label();planifier();});
    document.addEventListener('visibilitychange',planifier);
    window.addEventListener('pagehide',()=>{stopped=true;reset();});
    window.addEventListener('pageshow',e=>{if(e.persisted){stopped=false;planifier();}});
    reduced.addEventListener?.('change',e=>{if(e.matches){paused=true;label();planifier();}});
    label();planifier();
  }
  async function bandeau(slot,articles){
    if(!slot)return;
    if(!articles.length){slot.hidden=true;slot.replaceChildren();return;}
    const gabarits=await preparer();
    slot.hidden=false;
    if(slot.hasAttribute('data-lcdp-phrases-verticales')){phrasesVerticales(slot,articles,gabarits.phrases);return;}
    const fragment=gabarits.lien.content.cloneNode(true);
    const a=fragment.querySelector('.lcdp-actu-bandeau-titre');
    const badge=fragment.querySelector('.lcdp-actu-bandeau-etiquette');
    const visible=fragment.querySelector('.lcdp-actu-bandeau-texte');
    const destination=article=>document.body.classList.contains('lcdp-page-accueil-public')?'#le-club':article.type==='a-propos'?url('/ESPACE-PUBLIC/le-club.html'):articleUrl(article.id);
    a.href=destination(articles[0]);
    slot.replaceChildren(fragment);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let index=0,position=0,holding=false,timer,stopped=false;
    const lettres=text=>typeof Intl.Segmenter==='function'?[...new Intl.Segmenter('fr',{granularity:'grapheme'}).segment(text)].map(x=>x.segment):Array.from(text);
    let caracteres=[],glyphes=[],texteAnime;
    function start(){
      const article=articles[index];caracteres=lettres(String(article.titre));position=0;holding=false;
      const apropos=article.type==='a-propos';
      visible.dataset.type=apropos?'apropos':'actualite';
      const etiquette=apropos?node('span','EN SAVOIR PLUS','lcdp-actualite-groupe'):window.LCDP_ACTUALITE_GROUPES.cartouche(article.groupe);
      if(apropos)etiquette.dataset.groupe='APROPOS';
      badge.replaceChildren(etiquette);
      a.href=destination(article);a.setAttribute('aria-label',etiquette.textContent+' '+article.titre);
      texteAnime=node('span',null,'lcdp-actu-texte-anime');
      glyphes=caracteres.map(lettre=>node('span',lettre,'lcdp-actu-lettre'));
      texteAnime.append(...glyphes);visible.replaceChildren(texteAnime);
      texteAnime.style.transition='none';texteAnime.style.transform=reduced.matches?'none':'translateX(12px)';
      // Fixer la position initiale avant la transition, sans modifier la largeur du titre.
      void texteAnime.offsetWidth;
      texteAnime.style.transition='';
    }
    function tick(){
      if(stopped)return;
      if(document.hidden){timer=setTimeout(tick,100);return;}
      if(holding){index=(index+1)%articles.length;start();}
      if(reduced.matches){glyphes.forEach(g=>g.classList.add('is-visible'));position=caracteres.length;texteAnime.style.transform='none';}
      else {
        glyphes[position]?.classList.add('is-visible');position++;
        texteAnime.style.transform='translateX('+(12*(1-Math.min(position/Math.max(caracteres.length,1),1)))+'px)';
      }
      holding=position>=caracteres.length;
      timer=setTimeout(tick,holding?1000:100);
    }
    start();tick();
    window.addEventListener('pagehide',()=>{stopped=true;clearTimeout(timer);},{once:true});
    window.addEventListener('pageshow',e=>{if(e.persisted){stopped=false;tick();}});
  }
  window.LCDP_BANDEAU_ACTUALITES=Object.freeze({preparer,construireDiffusion,rendre:bandeau});
})();

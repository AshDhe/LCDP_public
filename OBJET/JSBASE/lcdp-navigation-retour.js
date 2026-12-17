(() => {
  "use strict";
  if(window.LCDP_NAVIGATION_RETOUR)return;
  // Le navigateur reste maître de son historique. Pas d'interception de popstate,
  // pas de redirection automatique au chargement, pas de stockage de données métier.
  const origine=window.location.origin;
  const espace=()=>{
    const m=window.location.pathname.match(/\/ESPACE-(ADMIN|MEMBRE|PARC|COACH|PUBLIC)\//);
    return m?m[1]:"";
  };
  function interne(value){
    try{
      const u=new URL(String(value||""),window.location.href);
      const actuel=new URL(window.location.href);
      const role=espace();
      const m=u.pathname.match(/^(.*?)\/ESPACE-(ADMIN|MEMBRE|PARC|COACH|PUBLIC)\/(.+)$/);
      const a=actuel.pathname.match(/^(.*?)\/ESPACE-(ADMIN|MEMBRE|PARC|COACH|PUBLIC)\//);
      if(!value||!role||!m||!a||u.origin!==origine||u.username||u.password||m[1]!==a[1]||m[2]!==role||!m[3].endsWith(".html"))return null;
      if(/^(?:connexion|activation|mdp(?:-perdu)?|recuperation|compte-bloque|compte-en-recuperation)(?:-|\.html)/i.test(m[3].split("/").pop()))return null;
      if([...u.searchParams.keys()].some(k=>/token|secret|password|signature|session|codea|coder/i.test(k))||/(?:^|[&#])(?:token|secret|password|session)=/i.test(u.hash))return null;
      return u;
    }catch{return null;}
  }
  function precedente(){
    // Navigation API : entrée réellement précédente, pas un ancien référent.
    const n=window.navigation;
    if(n&&typeof n.entries==="function"&&n.currentEntry){
      const entree=n.entries().find(x=>x.index===n.currentEntry.index-1);
      const u=interne(entree?.url);
      if(entree&&u&&entree.key!==n.currentEntry.key)return {url:u.href,cle:entree.key};
      return null;
    }
    // Navigateurs plus anciens : le référent interne est une destination,
    // mais n'est pas une preuve de l'existence d'une entrée d'historique.
    if(window.history.state?.lcdpRetourVue===true)return {url:window.location.href,interne:true};
    const u=interne(document.referrer);
    return u&&u.href!==window.location.href?{url:u.href,cle:null}:null;
  }
  function retourner(fallback=null){
    const p=precedente();
    if(p){
      if(p.interne){window.history.back();return true;}
      if(p.cle&&typeof window.navigation?.traverseTo==="function"){
        try{
          const navigation=window.navigation.traverseTo(p.cle);
          navigation.finished.catch(()=>window.location.replace(p.url));
        }catch{window.location.replace(p.url);}
      }else window.location.replace(p.url);
      return true;
    }
    const u=interne(fallback);
    if(u&&u.href!==window.location.href){window.location.replace(u.href);return true;}
    return false;
  }
  // Les liens explicitement marqués sont des retours, jamais des entrées de menu.
  document.addEventListener("click",event=>{
    if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    const lien=event.target?.closest?.("a[data-lcdp-retour]");
    if(!lien||lien.target==="_blank"||lien.hasAttribute("download"))return;
    if(!precedente())return; // Le lien de repli conserve son comportement.
    event.preventDefault();
    retourner(lien.href);
  });
  function connexionAvecRetour(destination){
    const cible=new URL(destination,window.location.href);
    const retour=interne(window.location.href);
    if(retour){retour.hash="";cible.searchParams.set("retour",retour.href);}
    return cible.href;
  }
  function destinationConnexion(role,defaut){
    try{
      const base=new URL(defaut,window.location.href);
      const params=new URLSearchParams(window.location.search);
      const valeur=params.get("retour");
      if(!valeur)return base.href;
      const u=new URL(valeur,base.href);
      const marqueur="/ESPACE-"+role.toUpperCase()+"/";
      const i=base.pathname.indexOf(marqueur);
      if(i<0||u.origin!==base.origin||u.username||u.password||!u.pathname.startsWith(base.pathname.slice(0,i)+marqueur)||!u.pathname.endsWith(".html"))return base.href;
      if(/^(?:connexion|activation|mdp(?:-perdu)?|recuperation|compte-bloque|compte-en-recuperation)(?:-|\.html)/i.test(u.pathname.split("/").pop()))return base.href;
      if([...u.searchParams.keys()].some(k=>/token|secret|password|signature|session|codea|coder/i.test(k)))return base.href;
      u.hash="";
      return u.href;
    }catch{return defaut;}
  }
  window.LCDP_NAVIGATION_RETOUR=Object.freeze({precedente,retourner,connexionAvecRetour,destinationConnexion});
})();
(() => {
  "use strict";
  const ns = "http://www.w3.org/2000/svg";
  const labels = {"oui":"Association présente","en cours":"En cours de développement","":"Présence non renseignée"};
  const projectUrl = "https://wlhxmlsbezlxmqwykjrr.supabase.co";
  const publishableKey = "sb_publishable_9LLDVcohdp9KYkcdjcjVkw_N3lk4M7q";
  function projeter(lon,lat) {
    const sinus = Math.sin(Math.max(-85.05112878,Math.min(85.05112878,lat))*Math.PI/180);
    return [(lon+180)/360*1000,(0.5-Math.log((1+sinus)/(1-sinus))/(4*Math.PI))*1000];
  }
  async function initialiser(zone) {
    const status = zone.querySelector("[data-lcdp-presence-status]");
    const svg = zone.querySelector("svg");
    try {
      const geoUrl = window.SITE_CONFIG.objetUrl("/DATA/04-carte-dynamique.geojson");
      const [geo,rows] = await Promise.all([
        fetch(geoUrl).then(r=>{if(!r.ok)throw Error("Fond cartographique indisponible");return r.json();}),
        fetch(projectUrl+"/rest/v1/dptmt?select=code,presence&order=code",{headers:{apikey:publishableKey,Accept:"application/json"},cache:"no-store",credentials:"omit"}).then(r=>{if(!r.ok)throw Error("Statuts indisponibles");return r.json();})
      ]);
      if(!Array.isArray(rows)||!Array.isArray(geo.features)||rows.length!==96||geo.features.length!==96)throw Error("Référentiel incomplet");
      const etats = new Map(rows.map(r=>[String(r.code),r.presence??""]));
      if(etats.size!==96||geo.features.some(f=>!etats.has(String(f.properties.code))))throw Error("Codes départementaux incohérents");
      let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
      const fragment=document.createDocumentFragment();
      for(const f of geo.features){
        const code=String(f.properties.code),etat=etats.get(code);
        if(!Object.hasOwn(labels,etat))throw Error("Statut inconnu");
        const polygons=f.geometry.type==="Polygon"?[f.geometry.coordinates]:f.geometry.type==="MultiPolygon"?f.geometry.coordinates:[];
        const d=polygons.flatMap(p=>p.map(ring=>ring.map((coord,i)=>{
          const [x,y]=projeter(coord[0],coord[1]);
          minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
          return (i===0?"M":"L")+x.toFixed(5)+" "+y.toFixed(5);
        }).join(" ")+" Z")).join(" ");
        if(!d)throw Error("Géométrie manquante");
        const p=document.createElementNS(ns,"path");
        p.setAttribute("d",d);
        p.setAttribute("data-presence",etat);
        const title=document.createElementNS(ns,"title");
        title.textContent=code+" – "+f.properties.nom+" : "+labels[etat];
        p.append(title);fragment.append(p);
      }
      const marge=Math.max(maxX-minX,maxY-minY)*0.025;
      svg.setAttribute("viewBox",[minX-marge,minY-marge,maxX-minX+2*marge,maxY-minY+2*marge].join(" "));
      svg.replaceChildren(fragment);
      svg.removeAttribute("hidden");
      status.textContent="";
      status.hidden=true;
    } catch(error) {
      console.error("Carte de présence :",error);
      status.textContent="La carte est momentanément indisponible.";
    }
  }
  document.querySelectorAll("[data-lcdp-carte-presence]").forEach(initialiser);
})();

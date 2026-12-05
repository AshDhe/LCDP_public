(() => {
  "use strict";
  // Compatibilité des anciens appels : le seul moteur est 01-carte-nationale.js.
  if (document.querySelector('script[src*="/01-carte-nationale.js"]')) return;
  const script = document.createElement("script");
  script.src = new URL("01-carte-nationale.js", document.currentScript.src).href;
  document.head.appendChild(script);
})();

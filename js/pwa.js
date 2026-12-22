// Installierbar machen und Updates melden.
// Aus index.html ausgelagert — kein Build-Schritt, Reihenfolge siehe dort.
//
// Alles hier ist optional: per file:// (Doppelklick auf index.html) gibt es
// keinen Service Worker, und dann bleibt die App exakt so, wie sie vorher war.

let _swWaiting = null;
function swUpdateReady(){ return !!_swWaiting; }

function registerServiceWorker(){
  if(typeof location==='undefined'||location.protocol==='file:')return false;
  if(typeof navigator==='undefined'||!navigator.serviceWorker)return false;

  navigator.serviceWorker.register('sw.js').then(reg=>{
    if(reg.waiting&&navigator.serviceWorker.controller)markUpdateReady(reg.waiting);
    reg.addEventListener('updatefound',()=>{
      const fresh=reg.installing;
      if(!fresh)return;
      fresh.addEventListener('statechange',()=>{
        // controller vorhanden = es lief schon eine Fassung. Beim allerersten
        // Besuch waere das Banner nur Rauschen.
        if(fresh.state==='installed'&&navigator.serviceWorker.controller)markUpdateReady(fresh);
      });
    });
  }).catch(e=>console.warn('[pwa] Service Worker nicht registriert:',e));

  // Der neue Worker uebernimmt — genau einmal neu laden.
  let reloading=false;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if(reloading)return;
    reloading=true;
    location.reload();
  });
  return true;
}

function markUpdateReady(worker){
  _swWaiting=worker;
  showUpdateBanner('','Neue Version bereit');
}

function applySwUpdate(){
  if(!_swWaiting){location.reload();return;}
  _swWaiting.postMessage('skipWaiting');   // controllerchange laedt dann neu
}

// Der Service Worker ist die richtige Stelle fuer "neue Version da":
// kein API-Aufruf, kein Rate-Limit, kein CDN-Purge. Nur wo es ihn nicht
// gibt (file://, alter Browser), bleibt die alte Abfrage bei GitHub.
function startUpdateWatch(){
  if(!registerServiceWorker())checkForUpdate();
}

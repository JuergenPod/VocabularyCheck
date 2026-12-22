// Start: erst aus localStorage rendern, dann im Hintergrund synchronisieren.
// Aus index.html ausgelagert — kein Build-Schritt, Reihenfolge siehe dort.

// ═══════════════════════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════════════════════
// Close dropdown when clicking outside
document.addEventListener('click',e=>{
  if(!e.target.closest('.menu-wrap'))closeMenu();
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape')onEscape();
  // Enter gehalten: Antwort und „Weiter“ in einem Zug, die Lösung bliebe ungelesen.
  if(e.key==='Enter'&&e.repeat)e.preventDefault();
});
trackViewport();

loadDarkMode();
loadProfiles();
_fixMirroredMigration();   // one-time cleanup of falsely mirrored direction data

// GitHub sync: load token and boot sync flow
ghToken=localStorage.getItem('sq_gh_token')||'';
remoteFileSha=localStorage.getItem('sq_gh_file_sha')||'';
updateSyncStatus(ghToken?'ok':'none');
startUpdateWatch(); // Service Worker registrieren, sonst bei GitHub nachfragen

// Zuerst rendern, dann synchronisieren. Vorher hing der Start am Netz —
// bei schlechtem Empfang stand das Handy vor einer leeren Seite.
function renderFromLocal(){
  if(!activeProfile){
    showProfileOverlay();
  }else{
    load();renderAll();
  }
  updateTodayChip();
}

renderFromLocal();

// Zuletzt benutztes Set und Profilliste können vom anderen Gerät kommen.
// Set und Fortschritt müssen dabei zusammen wechseln, sonst schreibt die
// nächste Antwort Spanisch nach Latein. Mitten in einer Runde gar nicht.
function afterPull(){
  if(activeProfile&&phase!=='start')return;
  loadProfiles();
  renderFromLocal();
}

if(ghToken){
  (async()=>{
    await pullFromGitHub();
    afterPull();
  })();
}

// Pause session timer when tab hidden, resume on visible
document.addEventListener('visibilitychange',onVisibility);
function onVisibility(){
  if(document.hidden){
    if(sesStart&&sesVisibleSince){sesElapsedMs+=Date.now()-sesVisibleSince;sesVisibleSince=0;}
    // Das ist der verlässliche Moment zum Sichern: 'hidden' feuert auf dem
    // Handy beim Wegwischen, und hier darf noch awaited und bei Konflikt
    // neu gemergt werden — anders als in beforeunload/pagehide.
    flushPending('hidden');
  }else{
    if(sesStart&&!sesVisibleSince)sesVisibleSince=Date.now();
    // Beim Verstecken wurde die Zeit verbucht. Läuft noch eine Runde, zählt sie neu weiter.
    if(!sesStart&&phase!=='start')sesTimerStart();
    if(lap&&lap.since>sesTimerSnapshot())lap.since=0;
    _exitFlushed=false;   // App ist zurück: nächstes Verstecken darf wieder sichern
  }
}

// Keep "Heute"-Chip live while the app is open
if(window.todayChipTimer)clearInterval(window.todayChipTimer);
window.todayChipTimer=setInterval(updateTodayChip,30000);

// Sichern beim Verlassen. Zwei Wege, absichtlich unterschiedlich:
//   'hidden'  → regulärer Push mit Konflikt-Merge und Retry (verlässlich)
//   unload    → nur noch Notnagel, falls 'hidden' nie gefeuert hat
let _exitFlushed=false;

function flushPending(reason){
  if(!_exitFlushed){
    _exitFlushed=true;
    saveStreakEntry();saveSessionTime();
  }
  if(!ghToken)return;
  if(reason==='hidden'){
    clearTimeout(pushTimer);pushTimer=null;
    pushToGitHub();          // darf awaiten, mergt bei 409, versucht erneut
    return;
  }
  // Beim echten Entladen: nur nötig, wenn der 'hidden'-Push noch nicht durch
  // ist. Ein doppelter Schreibvorgang schadet nicht — gemergt wird per Key.
  if(!pushInFlight&&!pushPending&&!pushTimer)return;
  clearTimeout(pushTimer);pushTimer=null;
  // Letzter Ausweg: keepalive-PUT ohne Antwortauswertung. Kann an einem
  // veralteten SHA scheitern — deshalb ist 'hidden' der eigentliche Weg.
  try{
    const body={message:'sync on unload',content:b64encUtf8(JSON.stringify(buildLocalSnapshot(),null,2))};
    if(remoteFileSha)body.sha=remoteFileSha;
    fetch(`https://api.github.com/repos/${SAVES_REPO}/contents/${SAVES_FILE}`,{
      method:'PUT',keepalive:true,
      headers:{'Accept':'application/vnd.github+json','Authorization':`Bearer ${ghToken}`,'Content-Type':'application/json'},
      body:JSON.stringify(body)
    }).catch(()=>{});
  }catch(x){}
}

function flushOnExit(){flushPending('unload');}
window.addEventListener('beforeunload',flushOnExit);
window.addEventListener('pagehide',flushOnExit);

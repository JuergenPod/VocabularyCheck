// GitHub-Sync (Pull/Push/Merge) und Update-Banner.
// Aus index.html ausgelagert — kein Build-Schritt, Reihenfolge siehe dort.

// ═══════════════════════════════════════════════════════════
// GITHUB SYNC & AUTO-UPDATE
// ═══════════════════════════════════════════════════════════
const APP_REPO      = 'JuergenPod/VocabularyCheck';
const SAVES_REPO    = 'JuergenPod/VocabularyCheck-Saves';
const SAVES_FILE    = 'savestates.json';
const SETS_DIR      = 'sets';               // private Sets, siehe js/store.js

let ghToken='';
let remoteFileSha='';
let pushTimer=null;
let pushInFlight=false;
let pushPending=false;
let syncError='';        // letzter Fehlschlag, leer = zuletzt geklappt

// ── Base64 UTF-8 (handles umlauts) ────────────────
function b64encUtf8(s){return btoa(unescape(encodeURIComponent(s)));}
function b64decUtf8(s){return decodeURIComponent(escape(atob(s.replace(/\s/g,''))));}

// ── GitHub API helpers ────────────────────────────
async function ghFetchFile(){
  const r=await fetch(`https://api.github.com/repos/${SAVES_REPO}/contents/${SAVES_FILE}`,{
    headers:{'Accept':'application/vnd.github+json','Authorization':`Bearer ${ghToken}`},
    cache:'no-store'
  });
  if(r.status===404)return{data:{lastUpdated:'',profiles:{}},sha:null,exists:false};
  if(!r.ok)throw new Error('GET '+r.status);
  const j=await r.json();
  let data;try{data=JSON.parse(b64decUtf8(j.content));}catch(e){data={lastUpdated:'',profiles:{}};}
  return{data,sha:j.sha,exists:true};
}

async function ghPutFile(data,sha){
  const body={message:`sync ${activeProfile||'save'} @ ${new Date().toISOString().slice(0,16)}Z`,content:b64encUtf8(JSON.stringify(data,null,2))};
  if(sha)body.sha=sha;
  return fetch(`https://api.github.com/repos/${SAVES_REPO}/contents/${SAVES_FILE}`,{
    method:'PUT',
    headers:{'Accept':'application/vnd.github+json','Authorization':`Bearer ${ghToken}`,'Content-Type':'application/json'},
    body:JSON.stringify(body)
  });
}

// ── Private Sets ──────────────────────────────────
// Erst die Liste, dann nur, was neu oder geändert ist. Fehlt der Ordner oder
// geht etwas schief, bleibt der Abgleich der Spielstände davon unberührt.
async function pullPrivateSets(){
  const get=(path,accept)=>fetch(`https://api.github.com/repos/${SAVES_REPO}/contents/${path}`,{
    headers:{'Accept':accept,'Authorization':`Bearer ${ghToken}`},cache:'no-store'});
  try{
    const r=await get(SETS_DIR,'application/vnd.github+json');
    if(!r.ok)return;
    for(const f of await r.json()){
      const id=(/^([a-z0-9-]+)\.json$/.exec(f.name)||[])[1];
      if(f.type!=='file'||!id||(getBuiltinSet(id)&&localStorage.getItem(`sq_setsha:${id}`)===f.sha))continue;
      const c=await get(`${SETS_DIR}/${f.name}`,'application/vnd.github.raw+json');
      const set=c.ok?await c.json():null;
      if(validSet(set)&&set.id===id)storePrivateSet(set,f.sha);
    }
  }catch(e){console.warn('[sets]',e);}
}

// ── Snapshot build & merge ────────────────────────
function buildLocalSnapshot(){
  let profs=[];try{profs=JSON.parse(localStorage.getItem('sq_profiles')||'[]');}catch(x){}
  const out={lastUpdated:new Date().toISOString(),profiles:{}};
  const byProfile={};
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);if(!k)continue;
    const idx=k.indexOf(':');if(idx<1)continue;
    const p=k.slice(0,idx);if(!profs.includes(p))continue;
    (byProfile[p]=byProfile[p]||{})[k]=localStorage.getItem(k);
  }
  const device=localStorage.getItem('sq_gh_device')||'';
  profs.forEach(p=>{
    const state=byProfile[p]||{};
    const mtime=localStorage.getItem(`${p}:mtime`)||'';
    out.profiles[p]={lastModified:mtime,device,state};
  });
  return out;
}

function mergeRemoteIntoLocal(remote){
  if(!remote||!remote.profiles)return;
  let localProfs=[];try{localProfs=JSON.parse(localStorage.getItem('sq_profiles')||'[]');}catch(x){}
  Object.entries(remote.profiles).forEach(([p,rec])=>{
    // Lokalen State des Profils einsammeln (nur lesen — nichts löschen).
    const local={};
    for(let i=0;i<localStorage.length;i++){
      const k=localStorage.key(i);
      if(k&&k.startsWith(`${p}:`))local[k]=localStorage.getItem(k);
    }
    const rem=Object.assign({},rec.state||{});
    delete rem['sq_profiles'];
    if(rec.lastModified)rem[`${p}:mtime`]=rec.lastModified;

    // Pro Key zusammenführen: Fortschritt vereinigt sich, nur Einstellungen
    // entscheidet der Zeitstempel. Kein Key wird mehr entfernt.
    const merged=SyncMerge.mergeProfileState(p,local,rem);
    Object.entries(merged).forEach(([k,v])=>{
      if(v!==undefined&&v!==local[k])localStorage.setItem(k,v);
    });
    // Fehlt danach etwas, war es ein ausdrücklicher Reset auf einem anderen Gerät.
    Object.keys(local).forEach(k=>{if(!(k in merged))localStorage.removeItem(k);});
    if(!localProfs.includes(p))localProfs.push(p);
  });
  localStorage.setItem('sq_profiles',JSON.stringify(localProfs));
  refreshFromStorage();
}

// ── Sync operations ───────────────────────────────
async function pullFromGitHub(){
  if(!ghToken)return;
  try{
    updateSyncStatus('sync');
    const{data,sha,exists}=await ghFetchFile();
    remoteFileSha=sha||'';
    localStorage.setItem('sq_gh_file_sha',remoteFileSha);
    if(exists)mergeRemoteIntoLocal(data);
    await pullPrivateSets();
    localStorage.setItem('sq_gh_last_sync',new Date().toISOString());
    updateSyncStatus('ok');
  }catch(e){
    updateSyncStatus('err',e.message);
  }
}

const PUSH_TRIES=4;
let sleep=ms=>new Promise(r=>setTimeout(r,ms));

// Push mit echtem Retry. Vorher wurde bei einem zweiten Konflikt einfach
// aufgegeben und die Session war weg — jetzt wird bei Konflikt neu gemergt
// und bei Netz-/Serverfehlern mit wachsendem Abstand erneut versucht.
async function pushToGitHub(){
  if(!ghToken)return;
  if(pushInFlight){pushPending=true;return;}
  pushInFlight=true;
  let lastErr='',retryable=true;
  try{
    updateSyncStatus('sync');
    for(let attempt=0;attempt<PUSH_TRIES;attempt++){
      if(attempt)await sleep(Math.min(500*Math.pow(2,attempt-1),4000));
      try{
        const r=await ghPutFile(buildLocalSnapshot(),remoteFileSha);
        if(r.ok){
          const j=await r.json();
          if(j&&j.content&&j.content.sha)remoteFileSha=j.content.sha;
          localStorage.setItem('sq_gh_file_sha',remoteFileSha);
          localStorage.setItem('sq_gh_last_sync',new Date().toISOString());
          updateSyncStatus('ok');
          return;
        }
        lastErr='HTTP '+r.status;
        if(r.status===409||r.status===422){
          // Jemand anders war schneller: frisch holen, mergen, nochmal.
          const fresh=await ghFetchFile();
          mergeRemoteIntoLocal(fresh.data);
          remoteFileSha=fresh.sha||'';
          continue;
        }
        // 401/403/404: Token falsch, abgelaufen oder Repo weg. Erneutes
        // Senden ändert daran nichts — sonst hämmern wir alle 5 s weiter.
        if(r.status>=400&&r.status<500&&r.status!==429){retryable=false;break;}
      }catch(e){
        lastErr=e.message;      // Netzfehler: weiter versuchen
      }
    }
    updateSyncStatus('err',lastErr||'Push fehlgeschlagen');
    // Nur wiederholen, wenn Wiederholen überhaupt helfen kann.
    if(retryable&&!pushPending)schedulePush();
  }finally{
    pushInFlight=false;
    if(pushPending){pushPending=false;schedulePush();}
  }
}

function schedulePush(){
  if(!ghToken)return;
  clearTimeout(pushTimer);
  pushTimer=setTimeout(pushToGitHub,5000);
}

function markProfileMtime(){
  if(activeProfile)localStorage.setItem(`${activeProfile}:mtime`,new Date().toISOString());
}

// ── Auto-update check (localStorage-based: no manual SHA bump needed) ─
async function checkForUpdate(){
  try{
    const r=await fetch(`https://api.github.com/repos/${APP_REPO}/commits/main`,{
      headers:{'Accept':'application/vnd.github+json'},
      cache:'no-store'
    });
    if(!r.ok)return;
    const c=await r.json();
    const remote=(c.sha||'').slice(0,7);
    if(!remote)return;
    const seen=localStorage.getItem('sq_seen_sha')||'';
    if(!seen){
      // First ever check: silently record current remote version, no banner
      localStorage.setItem('sq_seen_sha',remote);
      return;
    }
    if(remote===seen)return;
    const msg=(c.commit&&c.commit.message?c.commit.message.split('\n')[0]:'').slice(0,80);
    showUpdateBanner(remote,msg);
  }catch(e){}
}

function showUpdateBanner(sha,msg){
  let b=document.getElementById('updateBanner');
  if(!b){
    b=document.createElement('div');
    b.id='updateBanner';b.className='update-banner';
    b.setAttribute('role','region');b.setAttribute('aria-label','Update');
    document.body.insertBefore(b,document.body.firstChild);
  }
  b.dataset.sha=sha;
  const isFile=location.protocol==='file:';
  // Liegt die neue Fassung schon im Service Worker, ist nichts mehr zu holen
  // — ein Neuladen reicht. Der Umweg ueber GitHub entfaellt.
  const action=(typeof swUpdateReady==='function'&&swUpdateReady())
    ?`<button class="update-btn" onclick="applySwUpdate()">Neu laden</button>`
    :isFile
      ?`<a href="https://raw.githubusercontent.com/${APP_REPO}/main/index.html" target="_blank">index.html neu laden</a>`
      :`<button class="update-btn" onclick="applyUpdate('${sha}')">Aktualisieren</button>`;
  b.innerHTML=`<span>Neue Version: <b>${esc(msg||sha)}</b></span> ${action} <button type="button" class="icon-btn" onclick="dismissUpdate()" aria-label="Hinweis schließen">${icon('x')}</button>`;
  document.body.classList.add('has-banner');
}

function applyUpdate(sha){
  localStorage.setItem('sq_seen_sha',sha);
  // Best-effort jsDelivr cache purge (fire-and-forget, no-cors)
  try{fetch(`https://purge.jsdelivr.net/gh/${APP_REPO}@main/index.html`,{mode:'no-cors'}).catch(()=>{});}catch(e){}
  // Small delay to let purge propagate, then reload with cache-bust
  setTimeout(()=>{location.href=location.pathname+'?v='+sha;},700);
}

function dismissUpdate(){
  const b=document.getElementById('updateBanner');
  if(b){
    if(b.dataset.sha)localStorage.setItem('sq_seen_sha',b.dataset.sha);
    b.remove();
  }
  document.body.classList.remove('has-banner');
}

// ── Status indicator ──────────────────────────────
function updateSyncStatus(state,err){
  if(state!=='sync')syncError=state==='err'?err||'unbekannt':'';
  const el=document.getElementById('syncStatus');
  if(!el)return;
  const m={
    none:{icon:'cloud-off',title:'GitHub-Sync: nicht eingerichtet'},
    ok:{icon:'cloud',title:'GitHub-Sync: abgeglichen'},
    sync:{icon:'refresh-cw',title:'GitHub-Sync: gleicht gerade ab'},
    err:{icon:'triangle-alert',title:'GitHub-Sync: Fehler, '+(err||'unbekannt')}
  }[state];
  el.innerHTML=icon(m.icon);
  el.title=m.title;
  el.setAttribute('aria-label',m.title);
  el.className='icon-btn sync-status s-'+state;
}

// ── Sync settings overlay ─────────────────────────
function showSyncSettings(){
  closeMenu();hideSettings();
  const last=localStorage.getItem('sq_gh_last_sync');
  document.getElementById('syncToken').value=ghToken||'';
  document.getElementById('syncDevice').value=localStorage.getItem('sq_gh_device')||'';
  document.getElementById('syncLast').textContent=last?new Date(last).toLocaleString('de-DE'):'noch keiner';
  document.getElementById('syncMessage').textContent='';
  openSheet('syncSettingsOverlay');
}

function hideSyncSettings(){
  closeSheet('syncSettingsOverlay');
}

function saveSyncSettings(){
  const t=document.getElementById('syncToken').value.trim();
  const d=document.getElementById('syncDevice').value.trim();
  ghToken=t;
  if(t)localStorage.setItem('sq_gh_token',t);else localStorage.removeItem('sq_gh_token');
  if(d)localStorage.setItem('sq_gh_device',d);else localStorage.removeItem('sq_gh_device');
  updateSyncStatus(t?'ok':'none');
  setSyncMessage('Gespeichert.');
}

async function testSyncConnection(){
  const t=document.getElementById('syncToken').value.trim();
  if(!t){setSyncMessage('Bitte zuerst einen Token eingeben.');return;}
  setSyncMessage('Prüfe…');
  try{
    const r=await fetch(`https://api.github.com/repos/${SAVES_REPO}`,{
      headers:{'Accept':'application/vnd.github+json','Authorization':`Bearer ${t}`}
    });
    if(r.ok)setSyncMessage('Verbindung steht, Repo gefunden.');
    else if(r.status===401)setSyncMessage('Token ungültig oder abgelaufen (401).');
    else if(r.status===404)setSyncMessage('Repo nicht gefunden (404). Hat der Token Zugriff darauf?');
    else setSyncMessage('GitHub meldet Fehler '+r.status+'.');
  }catch(e){setSyncMessage('Keine Verbindung: '+e.message);}
}

async function manualSync(){
  const t=document.getElementById('syncToken').value.trim();
  if(!t){setSyncMessage('Bitte zuerst einen Token eingeben.');return;}
  saveSyncSettings();
  setSyncMessage('Gleiche ab…');
  await pullFromGitHub();
  await pushToGitHub();
  const last=localStorage.getItem('sq_gh_last_sync');
  document.getElementById('syncLast').textContent=last?new Date(last).toLocaleString('de-DE'):'noch keiner';
  setSyncMessage(syncError?'Abgleich fehlgeschlagen: '+syncError:'Fertig.');
  afterPull();
}

function clearSyncToken(){
  if(!confirm('Token wirklich löschen? Sync wird dann nicht mehr laufen.'))return;
  localStorage.removeItem('sq_gh_token');
  ghToken='';
  const i=document.getElementById('syncToken');if(i)i.value='';
  updateSyncStatus('none');
  setSyncMessage('Token gelöscht.');
}

function setSyncMessage(m){
  const el=document.getElementById('syncMessage');
  if(el)el.textContent=m;
}


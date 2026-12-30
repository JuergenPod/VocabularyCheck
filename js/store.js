// Profile, Sets, Quiz-State und alle localStorage-Zugriffe.
// Aus index.html ausgelagert — kein Build-Schritt, Reihenfolge siehe dort.

// ═══════════════════════════════════════════════════════════
// BUILT-IN VOCABULARY SETS
// Each vocab/<id>.js file registers itself in window.VOCAB_REGISTRY.
// Extension files may set extendsSetId to append entries to an existing set.
// ═══════════════════════════════════════════════════════════
const BUILTIN_SETS = (function buildBuiltinSets(){
  const reg = window.VOCAB_REGISTRY || [];
  const map = {};
  for (const s of reg){
    if (s.extendsSetId && map[s.extendsSetId]){
      map[s.extendsSetId].vocab = [...map[s.extendsSetId].vocab, ...s.vocab];
    } else {
      map[s.id] = {...s, vocab: [...s.vocab]};
    }
  }
  return Object.values(map);
})();
function getBuiltinSet(id){ return BUILTIN_SETS.find(s=>s.id===id); }

// ── Private Sets ──────────────────────────────────────────
// Manches darf nicht ins öffentliche Repo, etwa die Wortliste eines Schulbuchs.
// Solche Sets holt js/sync.js mit dem Token aus dem privaten Repo. Hier liegen
// sie unter sq_set:<id>, damit sie auch offline da sind.
function validSet(s){
  return!!s&&/^[a-z0-9-]+$/.test(s.id||'')&&typeof s.name==='string'&&Array.isArray(s.vocab)&&s.vocab.length>0
    &&s.vocab.every(v=>v&&Number.isInteger(v.id)&&[v.a,v.b,v.u].every(x=>typeof x==='string'));
}
// Mitgelieferte Sets gehen vor: am Entwicklungsrechner gilt die Datei im Ordner.
function installPrivateSet(set){
  const i=BUILTIN_SETS.findIndex(s=>s.id===set.id),own={...set,fromPrivate:true};
  if(i<0)BUILTIN_SETS.unshift(own);
  else if(BUILTIN_SETS[i].fromPrivate)BUILTIN_SETS[i]=own;
}
function storePrivateSet(set,sha){
  installPrivateSet(set);
  try{
    localStorage.setItem(`sq_set:${set.id}`,JSON.stringify(set));
    localStorage.setItem(`sq_setsha:${set.id}`,sha);
  }catch(e){console.warn('[sets] kein Platz zum Speichern:',set.id,e);}
}
(function loadPrivateSets(){
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    if(!k||!k.startsWith('sq_set:'))continue;
    try{const s=JSON.parse(localStorage.getItem(k));if(validSet(s))installPrivateSet(s);}catch(e){}
  }
})();
if (!BUILTIN_SETS.length){
  document.body.innerHTML = '<div style="padding:40px;font:16px system-ui;color:#b00;text-align:center">Vokabeldateien konnten nicht geladen werden.<br>Bitte den vocab/-Ordner prüfen (z.B. vocab/es-de.js).</div>';
  throw new Error('No vocab sets registered');
}

// ═══════════════════════════════════════════════════════════
// PROFILE & SET STATE
// ═══════════════════════════════════════════════════════════
let activeProfile='';
let profiles=[];
let activeSetId='es-de';
let customSets=[];
let setExtensions={};   // {setId: [{id,a,b,u}, ...]}  — per-profile vocab extensions

function loadSetExtensions(){
  setExtensions={};
  getAllSets().forEach(s=>{
    try{const e=JSON.parse(localStorage.getItem(pfxP(`${s.id}:ext`))||'[]');if(e.length)setExtensions[s.id]=e;}catch(x){}
  });
}
// Set samt importierten Erweiterungen. Unbekannte ID → erstes Set.
function getSet(id){
  const base=getBuiltinSet(id)||customSets.find(s=>s.id===id)||BUILTIN_SETS[0];
  const ext=setExtensions[id]||[];
  return ext.length?{...base,vocab:[...base.vocab,...ext]}:base;
}
function getActiveSet(){return getSet(activeSetId);}

// Zuletzt benutztes Set. „lang“ ist der alte Schlüssel, den auch ältere
// App-Fassungen lesen. Stünde dort ein Set, das sie nicht kennen, zeigten sie
// Spanisch 1. Klasse und speicherten den Fortschritt unter dem fremden Namen.
const OLD_SETS=['es-de','la-de','la3-de'];
function savedSetId(){
  return[localStorage.getItem(pfxP('set')),localStorage.getItem(pfxP('lang'))]
    .find(id=>id&&getAllSets().some(s=>s.id===id))||'es-de';
}
function rememberSet(id){
  localStorage.setItem(pfxP('set'),id);
  if(OLD_SETS.includes(id)||customSets.some(s=>s.id===id))localStorage.setItem(pfxP('lang'),id);
}
function getAllSets(){return[...BUILTIN_SETS,...customSets];}
function getAllUnits(){const k=u=>{const n=+u;return isNaN(n)?1e9:n;};return[...new Set(getActiveSet().vocab.map(v=>v.u))].sort((a,b)=>k(a)-k(b)||String(a).localeCompare(String(b)));}
// Das Buch wiederholt manche Wörter in einer späteren Einheit (Feld also).
// Sie stehen nur einmal im Set, gehören aber zu beiden.
function unitsOf(v){return[v.u,...(v.also||[])];}
// Alle Einheiten; im Training nur der gewählte Bereich.
function areaWords(){
  const all=!isTraining()||area==='all';
  return getActiveSet().vocab.filter(v=>all||v.t===area);
}
function activeWords(){return areaWords().filter(v=>unitsOf(v).some(u=>activeUnits.has(u)));}
function unitLabel(u){return`${getActiveSet().unitName||'Einheit'} ${u}`;}

// ═══════════════════════════════════════════════════════════
// QUIZ STATE
// ═══════════════════════════════════════════════════════════
let mode='a-b';
let pool=[],cur=null;               // Warteschlange der Runde; cur = gerade gefragt
let counts={},doneSet=new Set();
let sched={};           // Lernplan: {id: [Stufe, Zeitpunkt]}, siehe js/plan.js
let sesCorrect=0,streak=0,sesMaxStreak=0;
let phase='start';      // start → question → (proposals) → ok → … → complete
let proposals=[];
let result=null;        // was die Auflösung zeigt
let typed='',tries=0;   // zweiter Versuch: erste Eingabe bleibt im Feld stehen
let askNote='';         // Hinweis unter der laufenden Frage („stimmt auch …“)
let lap=null;           // Bilanz der laufenden Runde
let reviewing=false;    // Wiederholungsrunde über alle Einheiten, siehe startReview()
let activeUnits=new Set();
let area='all';         // Bereich im Training, siehe js/train.js
let streakHistory=[];
let unitCompletions={};  // {unitId: "DD.MM.YY"}
// Session timer (idle-aware via visibilitychange)
let sesStart=0;          // 0 = no active session
let sesElapsedMs=0;      // accumulated active time from earlier visible phases
let sesVisibleSince=0;   // timestamp when current visible phase began; 0 = paused

// ═══════════════════════════════════════════════════════════
// STORAGE  (all keys namespaced by profile + set [+ direction])
// ═══════════════════════════════════════════════════════════
// pfx  → progress keys   (profile : set : direction : key)  e.g. Kind1:es-de:a-b:d
// pfxS → set-level keys  (profile : set : key)              e.g. Kind1:es-de:m
// pfxP → profile keys    (profile : key)                    e.g. Kind1:lang
function pfx(k){return`${activeProfile}:${activeSetId}:${mode}:${k}`;}
function pfxS(k){return`${activeProfile}:${activeSetId}:${k}`;}
function pfxP(k){return`${activeProfile}:${k}`;}

function save(){
  localStorage.setItem(pfx('d'),JSON.stringify([...doneSet]));
  localStorage.setItem(pfx('c'),JSON.stringify(counts));
  localStorage.setItem(pfx('s'),JSON.stringify(sched));
  localStorage.setItem(pfx('uc'),JSON.stringify(unitCompletions));
  localStorage.setItem(pfxS('m'),mode);
  localStorage.setItem(pfxS('u'),JSON.stringify([...activeUnits]));
  if(isTraining())localStorage.setItem(pfxS('k'),area);
  rememberSet(activeSetId);
  markProfileMtime();
  schedulePush();
  updateTodayChip();
}

function _migrateOldKeys(){
  // Old format had no direction: Kind1:es-de:d → Kind1:es-de:a-b:d
  // Copy only to the direction last used in that set. All sets at once,
  // because the start screen shows progress of sets that are not open.
  getAllSets().forEach(set=>{
    const base=`${activeProfile}:${set.id}`,dir=localStorage.getItem(`${base}:m`)||'a-b';
    ['d','c','uc'].forEach(k=>{
      const val=localStorage.getItem(`${base}:${k}`);
      if(val===null)return;
      if(!localStorage.getItem(`${base}:${dir}:${k}`))localStorage.setItem(`${base}:${dir}:${k}`,val);
      localStorage.removeItem(`${base}:${k}`);
    });
  });
}

function _fixMirroredMigration(){
  // One-time fix: previous code incorrectly copied old data to BOTH directions.
  // If a-b:d and b-a:d are identical for a profile+set, one was falsely mirrored.
  // Keep only the direction matching the stored mode; clear the other.
  if(localStorage.getItem('sq_mig_v2'))return;
  try{
    const profs=JSON.parse(localStorage.getItem('sq_profiles')||'[]');
    const allSets=new Set(['es-de']);
    profs.forEach(p=>{
      try{JSON.parse(localStorage.getItem(`${p}:sets`)||'[]').forEach(s=>allSets.add(s.id));}catch(x){}
    });
    profs.forEach(p=>{
      allSets.forEach(sid=>{
        const realDir=localStorage.getItem(`${p}:${sid}:m`)||'a-b';
        const wrongDir=realDir==='a-b'?'b-a':'a-b';
        const realD=localStorage.getItem(`${p}:${sid}:${realDir}:d`);
        const wrongD=localStorage.getItem(`${p}:${sid}:${wrongDir}:d`);
        if(realD!==null&&wrongD!==null&&realD===wrongD){
          // identical content → wrongDir was a false mirror, delete it
          ['d','c','uc'].forEach(k=>localStorage.removeItem(`${p}:${sid}:${wrongDir}:${k}`));
        }
      });
    });
  }catch(x){}
  localStorage.setItem('sq_mig_v2','1');
}

function _loadDirectional(){
  try{
    doneSet=new Set(JSON.parse(localStorage.getItem(pfx('d'))||'[]'));
    counts=JSON.parse(localStorage.getItem(pfx('c'))||'{}');
    sched=JSON.parse(localStorage.getItem(pfx('s'))||'{}');
    unitCompletions=JSON.parse(localStorage.getItem(pfx('uc'))||'{}');
  }catch(e){doneSet=new Set();counts={};sched={};unitCompletions={};}
  // mark already-completed units (migration / initial detection)
  completedUnits(getActiveSet(),doneSet).forEach(u=>{if(!unitCompletions[u])unitCompletions[u]='—';});
}

function completedUnits(set,done){
  const open=new Set(),all=new Set();
  set.vocab.forEach(v=>unitsOf(v).forEach(u=>{all.add(u);if(!done.has(v.id))open.add(u);}));
  return[...all].filter(u=>!open.has(u));
}

function load(){
  mode=localStorage.getItem(pfxS('m'))||'a-b';        // must come before pfx() calls
  area=AREAS[localStorage.getItem(pfxS('k'))]?localStorage.getItem(pfxS('k')):'all';
  _migrateOldKeys();
  loadSetExtensions();                                // Einheiten hängen daran
  _loadDirectional();
  try{
    const su=localStorage.getItem(pfxS('u'));
    activeUnits=su?new Set(JSON.parse(su)):new Set(getAllUnits());
    streakHistory=JSON.parse(localStorage.getItem(pfxP('h'))||'[]');
  }catch(e){activeUnits=new Set(getAllUnits());streakHistory=[];}
  if(!activeWords().length)activeUnits=new Set(getAllUnits());
}

// Nach einem Sync steht im localStorage mehr als im Speicher. Ohne Nachladen
// schriebe die nächste Antwort den alten Stand zurück. Richtung, Einheiten
// und die laufende Runde bleiben unberührt.
function refreshFromStorage(){
  try{profiles=JSON.parse(localStorage.getItem('sq_profiles')||'[]');}catch(e){}
  if(!activeProfile)return;
  try{
    streakHistory=JSON.parse(localStorage.getItem(pfxP('h'))||'[]');
    customSets=JSON.parse(localStorage.getItem(pfxP('sets'))||'[]');
  }catch(e){}
  loadSetExtensions();
  _loadDirectional();
}

// Stand eines Sets für die Startseite, in der zuletzt geübten Richtung.
function setSummary(id){
  const vocab=getSet(id).vocab,now=Plan.nowMin();
  if(id===activeSetId)return Plan.summary({vocab,done:doneSet,sched,now});
  const dir=localStorage.getItem(`${activeProfile}:${id}:m`)||'a-b';
  const read=(k,empty)=>{try{return JSON.parse(localStorage.getItem(`${activeProfile}:${id}:${dir}:${k}`)||empty);}catch(e){return JSON.parse(empty);}};
  return Plan.summary({vocab,done:new Set(read('d','[]')),sched:read('s','{}'),now});
}

// Jeder Log-Eintrag braucht eine eigene Identität: zwei echte Sessions am
// selben Tag mit demselben Set sind sonst nicht unterscheidbar, und der
// Sync-Merge müsste raten. crypto.randomUUID fehlt auf file:// — daher Fallback.
function logId(){
  try{if(self.crypto&&self.crypto.randomUUID)return self.crypto.randomUUID();}catch(e){}
  return Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
}

function saveStreakEntry(){
  if(sesMaxStreak===0)return;
  const d=new Date();
  const date=String(d.getDate()).padStart(2,'0')+'.'+String(d.getMonth()+1).padStart(2,'0')+'.'+String(d.getFullYear()).slice(2);
  streakHistory.push({id:logId(),max:sesMaxStreak,date,mode,set:activeSetId,setName:getActiveSet().name});
  if(streakHistory.length>20)streakHistory=streakHistory.slice(-20);
  localStorage.setItem(pfxP('h'),JSON.stringify(streakHistory));
  sesMaxStreak=0;
  markProfileMtime();
  schedulePush();
}

// ─── Session timer helpers (idle-aware) ────────────────────
function sesTimerStart(){
  sesStart=Date.now();
  sesElapsedMs=0;
  sesVisibleSince=document.hidden?0:Date.now();
}
function sesTimerSnapshot(){
  if(!sesStart)return 0;
  let ms=sesElapsedMs;
  if(sesVisibleSince)ms+=Date.now()-sesVisibleSince;
  return ms;
}
function fmtDur(sec){
  sec=Math.max(0,Math.round(+sec||0));
  if(sec<60)return sec+' s';
  const m=Math.floor(sec/60);
  if(m<60)return m+' min';
  const h=Math.floor(m/60),mr=m%60;
  return mr?`${h}h ${mr}m`:`${h}h`;
}
function saveSessionTime(){
  if(!sesStart||!activeProfile)return;
  const sec=Math.round(sesTimerSnapshot()/1000);
  sesStart=0;sesVisibleSince=0;sesElapsedMs=0;
  if(sec<5)return;           // ignore accidental openings
  const d=new Date();
  const date=String(d.getDate()).padStart(2,'0')+'.'+String(d.getMonth()+1).padStart(2,'0')+'.'+String(d.getFullYear()).slice(2);
  const iso=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  let hist=[];try{hist=JSON.parse(localStorage.getItem(pfxP('t'))||'[]');}catch(x){}
  hist.push({id:logId(),sec,date,iso,mode,set:activeSetId,setName:getActiveSet().name});
  if(hist.length>50)hist=hist.slice(-50);
  localStorage.setItem(pfxP('t'),JSON.stringify(hist));
  markProfileMtime();
  schedulePush();
  updateTodayChip();
}
// Session = alles zwischen „Runde starten“ und „Fertig“, auch über mehrere
// Runden. Vor jedem Wechsel von Profil, Set oder Richtung abschließen, sonst
// landet der Eintrag beim falschen.
function endSession(){
  saveStreakEntry();saveSessionTime();
  sesCorrect=0;streak=0;sesMaxStreak=0;
  phase='start';pool=[];cur=null;result=null;askNote='';typed='';tries=0;lap=null;reviewing=false;
}

function updateTodayChip(){
  const el=document.getElementById('todayChip');
  if(!el)return;
  if(!activeProfile){el.style.display='none';return;}
  el.style.display='';
  const today=`${new Date().getFullYear()}-${String(new Date().getMonth()+1).padStart(2,'0')}-${String(new Date().getDate()).padStart(2,'0')}`;
  let sec=0;
  try{JSON.parse(localStorage.getItem(pfxP('t'))||'[]').forEach(e=>{if(e.iso===today)sec+=(+e.sec||0);});}catch(x){}
  sec+=Math.round(sesTimerSnapshot()/1000);
  el.innerHTML=`${icon('clock')}Heute ${sec>0?fmtDur(sec):'0 min'}`;
}

// ═══════════════════════════════════════════════════════════
// PROFILE MANAGEMENT
// ═══════════════════════════════════════════════════════════
function loadProfiles(){
  try{
    profiles=JSON.parse(localStorage.getItem('sq_profiles')||'[]');
    activeProfile=localStorage.getItem('sq_active')||'';
    if(activeProfile){
      customSets=JSON.parse(localStorage.getItem(pfxP('sets'))||'[]');
      activeSetId=savedSetId();
    }
  }catch(e){profiles=[];activeProfile='';}
}

function saveProfiles(){
  localStorage.setItem('sq_profiles',JSON.stringify(profiles));
  if(activeProfile){
    localStorage.setItem('sq_active',activeProfile);
    localStorage.setItem(pfxP('sets'),JSON.stringify(customSets));
  }
}

function switchProfile(name){
  if(name===activeProfile){closeMenu();return;}
  endSession();
  openProfile(name);
}

// Profil aus dem localStorage in den Speicher holen, auch wenn es schon
// aktiv ist (nach dem Laden eines Spielstands).
function openProfile(name){
  activeProfile=name;
  localStorage.setItem('sq_active',name);
  customSets=JSON.parse(localStorage.getItem(pfxP('sets'))||'[]');
  activeSetId=savedSetId();
  load();
  renderAll();
  closeMenu();
}

function createProfile(name){
  name=name.trim();
  if(!name)return;
  if(!profiles.includes(name))profiles.push(name);
  localStorage.setItem('sq_profiles',JSON.stringify(profiles));
  switchProfile(name);
  hideProfileOverlay();
}

function submitNewProfile(){
  const sel=document.getElementById('profileSelect');
  if(sel&&sel.value&&sel.value!=='__new__'){createProfile(sel.value);return;}
  const inp=document.getElementById('newProfileInput');
  if(inp)createProfile(inp.value);
}

function onProfileSelectChange(){
  const sel=document.getElementById('profileSelect');
  const wrap=document.getElementById('newNameWrap');
  if(!sel||!wrap)return;
  const isNew=sel.value==='__new__';
  wrap.style.display=isNew?'block':'none';
  const btn=document.querySelector('#profileOverlay .btn-primary');
  if(btn)btn.textContent=isNew?'Profil anlegen':'Weiter';
  if(isNew){const inp=document.getElementById('newProfileInput');if(inp){inp.value='';inp.focus();}}
}

function toggleProfileMenu(){
  const m=document.getElementById('profileMenu');
  if(!m)return;
  const open=m.style.display==='none'||!m.style.display;
  m.style.display=open?'block':'none';
  document.getElementById('profileBtn').setAttribute('aria-expanded',String(open));
  if(open)renderProfileMenu();
}

function closeMenu(){
  const m=document.getElementById('profileMenu');
  if(!m||m.style.display==='none')return;
  m.style.display='none';
  document.getElementById('profileBtn').setAttribute('aria-expanded','false');
}

function renderProfileMenu(){
  const m=document.getElementById('profileMenu');
  if(!m)return;
  m.innerHTML=profiles.map((p,i)=>`<button type="button" class="menu-item${p===activeProfile?' active':''}"${p===activeProfile?' aria-current="true"':''} onclick="switchProfile(profiles[${i}])">${esc(p)}${p===activeProfile?icon('check'):''}</button>`).join('')
    +`<form class="menu-new" onsubmit="event.preventDefault();submitMenuProfile()">
    <input type="text" id="menuNewName" aria-label="Name für ein neues Profil" placeholder="Neues Profil" maxlength="30" autocomplete="off">
    <button type="submit" class="icon-btn" aria-label="Profil anlegen">${icon('plus')}</button>
  </form>
  <div class="menu-rule"></div>
  <button type="button" class="menu-item" onclick="showLeaderboard()">${icon('trophy')}Bestenliste</button>`;
}

function submitMenuProfile(){
  const inp=document.getElementById('menuNewName');
  if(inp&&inp.value.trim())createProfile(inp.value);
}

// ─── Save / Load profile state ─────────────────────────────
function saveProfileToFile(){
  if(!activeProfile){alert('Kein aktives Profil.');return;}
  save();
  const state={};
  const prefix=activeProfile+':';
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    if(k&&k.startsWith(prefix))state[k]=localStorage.getItem(k);
  }
  // include global profile list so the name is preserved on import
  state['sq_profiles']=localStorage.getItem('sq_profiles')||'[]';
  const d=new Date();
  const dateStr=String(d.getDate()).padStart(2,'0')+'.'+String(d.getMonth()+1).padStart(2,'0')+'.'+String(d.getFullYear()).slice(2);
  const payload=JSON.stringify({version:1,profile:activeProfile,exported:dateStr,state},null,2);
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([payload],{type:'application/json'}));
  a.download=`${activeProfile}_spielstand.json`;
  a.click();
}

function loadProfileFromFile(){
  const inp=document.getElementById('profileLoadInput');
  if(inp)inp.click();
}

// Gesicherten Stand zurückschreiben. Drei Dinge werden nicht blind kopiert:
//   Reset-Marken  werden nie älter, sonst hielte der Sync den geladenen
//                 Stand für einen von vor dem Reset.
//   Profilliste   wird ergänzt, sonst verschwinden die anderen Profile.
//   Altes Format  (ohne Richtung) kommt gleich in die richtige Richtung. Die
//                 Migration in load() überspringt es, wenn dort schon etwas steht.
function restoreState(state){
  Object.entries(state).forEach(([k,v])=>{
    if(k==='sq_profiles'){
      const list=raw=>{try{return JSON.parse(raw||'[]');}catch(x){return[];}};
      v=JSON.stringify([...new Set([...list(localStorage.getItem(k)),...list(v)])]);
    }
    if(/:(r|reset)$/.test(k)&&(localStorage.getItem(k)||'')>v)return;
    const old=/^([^:]+:[^:]+):(d|c|uc)$/.exec(k);
    if(old){
      k=`${old[1]}:${state[old[1]+':m']||'a-b'}:${old[2]}`;
      if(k in state)return;
    }
    localStorage.setItem(k,v);
  });
}

function openSavedProfile(data){
  endSession();                             // laufende Session gehört zum Stand davor
  restoreState(data.state);
  // make sure profile appears in global list
  let profs=[];
  try{profs=JSON.parse(localStorage.getItem('sq_profiles')||'[]');}catch(x){}
  if(!profs.includes(data.profile)){profs.push(data.profile);localStorage.setItem('sq_profiles',JSON.stringify(profs));}
  loadProfiles();
  hideProfileOverlay();hideSettings();
  openProfile(data.profile);
}

function handleProfileLoad(input){
  const file=input.files[0];
  if(!file)return;
  const reader=new FileReader();
  reader.onload=e=>{
    try{
      const data=JSON.parse(e.target.result);
      if(!data.state||!data.profile)throw new Error('Ungültiges Format');
      openSavedProfile(data);
    }catch(err){alert('Fehler beim Laden: '+err.message);}
  };
  reader.readAsText(file,'UTF-8');
  input.value='';
}

function resetAllProgress(){
  if(!confirm(`Gesamten Fortschritt von „${activeProfile}“ auf allen Geräten löschen?\nImportierte Vokabeln bleiben. Das kann nicht rückgängig gemacht werden.`))return;
  endSession();
  // Alles vom Profil weg, außer importierten Vokabeln: die sind kein Fortschritt.
  const prefix=activeProfile+':';
  const stamp=SyncMerge.nextReset(localStorage.getItem(pfxP('reset')),new Date().toISOString());
  const toRemove=[];
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    if(k&&k.startsWith(prefix)&&SyncMerge.keyKind(activeProfile,k)!=='byId')toRemove.push(k);
  }
  toRemove.forEach(k=>localStorage.removeItem(k));
  localStorage.setItem(pfxP('reset'),stamp);
  markProfileMtime();schedulePush();
  doneSet=new Set();counts={};sched={};unitCompletions={};streakHistory=[];
  mode='a-b';activeSetId='es-de';
  activeUnits=new Set(getAllUnits());
  hideSettings();renderAll();
}

function showProfileOverlay(){
  const o=document.getElementById('profileOverlay');
  const inner=document.getElementById('profileOverlayInner');
  if(!o||!inner)return;
  const load=`<button type="button" class="link-btn" onclick="loadProfileFromFile()">Gespeicherten Spielstand laden</button>`;
  if(profiles.length){
    // existing profiles → show dropdown + option to add new
    inner.innerHTML=`
<h2 id="profileTitle">Wer lernt heute?</h2>
<label class="field-label" for="profileSelect">Profil</label>
<select class="field" id="profileSelect" onchange="onProfileSelectChange()">
  ${profiles.map(p=>`<option value="${esc(p)}">${esc(p)}</option>`).join('')}
  <option value="__new__">Neues Profil anlegen</option>
</select>
<div id="newNameWrap" style="display:none">
  <label class="field-label" for="newProfileInput">Name</label>
  <input class="field" id="newProfileInput" type="text" maxlength="30" autocomplete="off"
    onkeydown="if(event.key==='Enter')submitNewProfile()">
</div>
<button class="btn btn-primary btn-wide" onclick="submitNewProfile()">Weiter</button>
${load}`;
  }else{
    // no profiles yet → simple create form
    inner.innerHTML=`
<h2 id="profileTitle">Willkommen!</h2>
<p>Lege dein Profil an. Darin merkt sich die App, welche Wörter du schon kannst.</p>
<label class="field-label" for="newProfileInput">Dein Name</label>
<input class="field" id="newProfileInput" type="text" maxlength="30" autocomplete="off"
  onkeydown="if(event.key==='Enter')submitNewProfile()">
<button class="btn btn-primary btn-wide" onclick="submitNewProfile()">Loslegen</button>
${load}`;
  }
  openSheet('profileOverlay',profiles.length?'profileSelect':'newProfileInput');
}

function hideProfileOverlay(){
  closeSheet('profileOverlay');
}

// ═══════════════════════════════════════════════════════════
// SET / LANGUAGE MANAGEMENT
// ═══════════════════════════════════════════════════════════
function switchSet(id){
  if(id===activeSetId)return;
  endSession();
  activeSetId=id;
  if(activeProfile){rememberSet(id);markProfileMtime();schedulePush();}
  load();
  renderAll();
}

// ─── CSV Import ────────────────────────────────────────────
function openImport(){
  hideSettings();
  document.getElementById('importPreview').style.display='none';
  const fi=document.getElementById('csvFileInput');if(fi)fi.value='';
  // reset merge toggle
  const mc=document.getElementById('importMergeCheck');if(mc)mc.checked=false;
  toggleMergeTarget();
  openSheet('importOverlay','csvFileInput');
}
function closeImport(){closeSheet('importOverlay');}

function toggleMergeTarget(){
  const checked=document.getElementById('importMergeCheck').checked;
  document.getElementById('importMergeTarget').style.display=checked?'block':'none';
  document.getElementById('importNewSetFields').style.display=checked?'none':'block';
  if(checked)document.getElementById('importMergeSet').innerHTML=
    getAllSets().filter(s=>!isTraining(s)).map(s=>`<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
}

function previewCSV(input){
  const file=input.files[0];if(!file)return;
  const reader=new FileReader();
  reader.onload=e=>{
    const text=e.target.result;
    const lines=text.trim().split(/\r?\n/);
    if(lines.length<2){alert('Datei enthält zu wenig Zeilen.');return;}
    const headers=parseCSVLine(lines[0]);
    const langA=headers[0]||'Sprache A',langB=headers[1]||'Sprache B';
    const count=lines.length-1;
    document.getElementById('importName').value=langA;
    document.getElementById('importStats').textContent=`${count} Einträge gefunden. Spalten: „${langA}“ und „${langB}“.`;
    document.getElementById('importPreview').style.display='block';
    document.getElementById('csvFileInput').dataset.text=text;
  };
  reader.readAsText(file,'UTF-8');
}

function _parseVocabLines(text,startId){
  const lines=text.trim().split(/\r?\n/);
  const vocab=[];
  for(let i=1;i<lines.length;i++){
    if(!lines[i].trim())continue;
    const cols=parseCSVLine(lines[i]);
    if(cols.length<2||(!cols[0]&&!cols[1]))continue;
    vocab.push({id:startId+vocab.length,a:cols[0]||'',b:cols[1]||'',u:(cols[2]||'10').trim()});
  }
  return vocab;
}

function doImport(){
  const text=document.getElementById('csvFileInput').dataset.text||'';
  if(!text){alert('Bitte zuerst eine Datei auswählen.');return;}

  if(document.getElementById('importMergeCheck')?.checked){
    // ── MERGE into existing set ──────────────────────────────
    const targetId=document.getElementById('importMergeSet').value;
    const targetSet=getAllSets().find(s=>s.id===targetId)||getActiveSet();
    const existingExt=setExtensions[targetId]||[];
    const maxId=Math.max(0,...targetSet.vocab.map(v=>v.id),...existingExt.map(v=>v.id));
    const newVocab=_parseVocabLines(text,maxId+1);
    if(!newVocab.length){alert('Keine gültigen Einträge gefunden.');return;}
    const merged=[...existingExt,...newVocab];
    setExtensions[targetId]=merged;
    localStorage.setItem(pfxP(`${targetId}:ext`),JSON.stringify(merged));
    closeImport();
    switchSet(targetId);
    newVocab.forEach(v=>activeUnits.add(v.u));    // sonst wären neue Einheiten unsichtbar
    save();renderAll();
    return;
  }

  // ── NEW set ──────────────────────────────────────────────
  const name=document.getElementById('importName').value.trim()||'Importiert';
  const stripB=document.getElementById('importStripB').checked;
  const lines=text.trim().split(/\r?\n/);
  const headers=parseCSVLine(lines[0]);
  const langA=headers[0]||name,langB=headers[1]||'B';
  const vocab=_parseVocabLines(text,1);
  if(!vocab.length){alert('Keine gültigen Einträge gefunden.');return;}
  const id='custom_'+Date.now();
  customSets.push({id,name,langA,langB,flagA:'',flagB:'',stripArticlesOnB:stripB,stripArticlesOnA:false,vocab});
  saveProfiles();
  closeImport();
  switchSet(id);
}

function parseCSVLine(line){
  const res=[];let cur='';let inQ=false;
  for(let i=0;i<line.length;i++){
    const c=line[i];
    if(c==='"'){inQ=!inQ;}
    else if(c===','&&!inQ){res.push(cur.trim());cur='';}
    else{cur+=c;}
  }
  res.push(cur.trim());
  return res.map(s=>s.replace(/^"|"$/g,'').trim());
}


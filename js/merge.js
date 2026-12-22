// ═══════════════════════════════════════════════════════════
// SYNC-MERGE — reine Logik, kein DOM, kein localStorage
// ═══════════════════════════════════════════════════════════
// Ersetzt das alte "neuerer Zeitstempel gewinnt, alles andere löschen".
// Fortschritt wird pro Key zusammengeführt, damit paralleles Lernen auf
// zwei Geräten nichts mehr verwirft. Nur echte Einstellungen (Richtung,
// aktive Kapitel, aktives Set) entscheidet weiterhin die Uhr.
(function(root){
'use strict';

const LOG_CAP={h:20,t:50};

// ── Key-Klassifizierung ───────────────────────────────────
// Keys sehen so aus (Profil-Präfix ist hier schon entfernt):
//   <set>:<dir>:d|c|uc      Fortschritt pro Richtung
//   <set>:<dir>:s           Lernplan: wann kommt welches Wort wieder
//   <set>:<dir>:r           Zeitpunkt des letzten Resets dieser Richtung
//   <set>:m|u|ext           Set-Ebene
//   h | t | lang | sets     Profil-Ebene
//   reset                   Zeitpunkt von „Alles zurücksetzen“
//   learn:<mod>:fc|q|t|oq:<id> Lern-Module
function classify(rest){
  if(rest==='h'||rest==='t')return'log';
  if(rest==='sets')return'byId';
  if(rest==='mtime')return'mtime';
  if(rest==='reset')return'reset';
  const p=rest.split(':');
  if(p[0]==='learn')return p.length>=4?'flag':'pref';
  if(p.length===3&&(p[1]==='a-b'||p[1]==='b-a')){
    if(p[2]==='d')return'idset';
    if(p[2]==='c')return'maxmap';
    if(p[2]==='uc')return'earliest';
    if(p[2]==='s')return'sched';
    if(p[2]==='r')return'reset';
  }
  if(p.length===2&&p[1]==='ext')return'byId';
  return'pref';                      // lang, m, u und alles Unbekannte
}

function keyKind(profile,key){
  if(key===profile+':mtime')return'mtime';
  if(!key.startsWith(profile+':'))return null;
  return classify(key.slice(profile.length+1));
}

// ── Parse-Helfer (defensiv: kaputtes JSON darf nichts löschen) ──
function parse(raw,fallback){
  if(raw===undefined||raw===null)return fallback;
  try{const v=JSON.parse(raw);return v===null?fallback:v;}catch(e){return fallback;}
}

// "DD.MM.YY" → sortierbares "YYYYMMDD". Unlesbares wandert ans Ende.
function dateRank(s){
  const m=/^(\d{2})\.(\d{2})\.(\d{2})$/.exec(String(s||''));
  return m?`20${m[3]}${m[2]}${m[1]}`:'99999999';
}

// ── Log-Einträge (h/t) brauchen eine Identität ────────────
// Zwei echte Sessions am selben Tag mit demselben Set sind byte-gleich.
// Ohne id lässt sich "schon gesehen" nicht von "zweimal gelernt"
// unterscheiden — deshalb bekommt jeder Eintrag beim Schreiben eine id.
// Altbestand ohne id bekommt hier eine aus Inhalt + Position abgeleitete.
function legacyId(entry,i){
  const e=entry||{};
  return`l:${i}:${e.date||''}:${e.iso||''}:${e.set||''}:${e.mode||''}:${e.max||e.sec||0}`;
}

function withIds(list){
  return (Array.isArray(list)?list:[]).map((e,i)=>{
    if(!e||typeof e!=='object')return null;
    return e.id?e:Object.assign({},e,{id:legacyId(e,i)});
  }).filter(Boolean);
}

function counterOf(raw){
  const v=parse(raw,null);
  return v&&typeof v==='object'&&!Array.isArray(v)?v:null;
}

// ── Zurücksetzen ──────────────────────────────────────────
// Vereinigen heißt: nichts geht verloren — auch nicht das, was jemand mit
// Absicht gelöscht hat. Deshalb hinterlässt ein Reset einen Zeitstempel.
// Kennt eine Seite den jüngeren Reset, gilt für diesen Bereich nur ihr
// Stand. Kennen ihn beide, wird wieder ganz normal vereinigt.
const EMPTY={d:'[]',c:'{}',uc:'{}',s:'{}'};

function resetKeyFor(profile,key){
  const p=key.slice(profile.length+1).split(':');
  return p.length===3&&(p[1]==='a-b'||p[1]==='b-a')&&p[2] in EMPTY
    ?`${profile}:${p[0]}:${p[1]}:r`:null;
}

// Der neue Zeitstempel muss den bekannten schlagen, auch wenn die Uhr nachgeht.
function nextReset(prev,now){
  if(!prev||now>prev)return now;
  return new Date(Date.parse(prev)+1).toISOString();
}

// ── Merge-Regeln ──────────────────────────────────────────
const RULES={
  // Erledigte Vokabeln: Vereinigung. Auf einem Gerät gelernt bleibt gelernt.
  idset(a,b){
    const out=new Set();
    for(const v of parse(a,[]))out.add(v);
    for(const v of parse(b,[]))out.add(v);
    return JSON.stringify([...out]);
  },
  // Richtig-Zähler pro Wort: der höhere gewinnt (2 = erledigt).
  maxmap(a,b){
    const l=parse(a,{}),r=parse(b,{}),out=Object.assign({},l);
    for(const k of Object.keys(r)){
      const rv=+r[k]||0,lv=+out[k]||0;
      if(rv>lv)out[k]=rv;
    }
    return JSON.stringify(out);
  },
  // Kapitel-Abschlüsse {unit:"DD.MM.YY"}: das frühere Datum zählt.
  earliest(a,b){
    const l=parse(a,{}),r=parse(b,{}),out=Object.assign({},l);
    for(const k of Object.keys(r)){
      if(!(k in out)||dateRank(r[k])<dateRank(out[k]))out[k]=r[k];
    }
    return JSON.stringify(out);
  },
  // Lernplan: pro Wort zählt die spätere Antwort, auch wenn sie falsch war.
  sched(a,b){
    const out=counterOf(a)||{};
    for(const[id,e]of Object.entries(counterOf(b)||{})){
      const m=out[id];
      if(!m||e[1]>m[1]||(e[1]===m[1]&&e[0]>m[0]))out[id]=e;
    }
    return JSON.stringify(out);
  },
  // Lern-Fortschritt: Zähler wie {correct,wrong} oder {seen,streak,lastOk}.
  // Pro Feld gewinnt der höhere Wert. Ja/Nein-Felder kommen vom Gerät, das
  // die Karte öfter gesehen hat. Altbestand kann noch ein "1"-Flag sein.
  flag(a,b){
    const x=counterOf(a),y=counterOf(b);
    if(!x&&!y)return(a==='1'||b==='1')?'1':(a!==undefined?a:b);
    if(!x)return b;
    if(!y)return a;
    const lead=(+y.seen||0)>(+x.seen||0)?y:x,out=Object.assign({},x,y);
    for(const k of Object.keys(out)){
      if(typeof x[k]==='number'&&typeof y[k]==='number')out[k]=Math.max(x[k],y[k]);
      else if(k in lead)out[k]=lead[k];
    }
    return JSON.stringify(out);
  },
  // Streak-/Zeit-Log: Vereinigung über id, chronologisch gekappt.
  log(a,b,ctx){
    const merged=new Map();
    for(const e of withIds(parse(a,[])))merged.set(e.id,e);
    for(const e of withIds(parse(b,[])))if(!merged.has(e.id))merged.set(e.id,e);
    const list=[...merged.values()].sort((x,y)=>{
      const d=dateRank(x.date).localeCompare(dateRank(y.date));
      return d!==0?d:String(x.id).localeCompare(String(y.id));
    });
    const cap=LOG_CAP[ctx&&ctx.logKind]||50;
    return JSON.stringify(list.length>cap?list.slice(-cap):list);
  },
  // Eigene Sets / CSV-Erweiterungen: Vereinigung über id, lokal gewinnt.
  byId(a,b){
    const out=[],seen=new Set();
    for(const e of parse(a,[]).concat(parse(b,[]))){
      if(!e||typeof e!=='object')continue;
      const id=String(e.id);
      if(seen.has(id))continue;
      seen.add(id);out.push(e);
    }
    return JSON.stringify(out);
  },
  // Reine Einstellung — hier darf die Uhr entscheiden.
  pref(a,b,ctx){return(ctx&&ctx.remoteNewer&&b!==undefined)?b:(a!==undefined?a:b);},
  mtime(a,b){return(String(b||'')>String(a||''))?b:a;},
  reset(a,b){return(String(b||'')>String(a||''))?b:a;}
};

/**
 * Führt einen einzelnen Key zusammen.
 * @param {string} kind    Ergebnis von keyKind()
 * @param {string|undefined} local
 * @param {string|undefined} remote
 * @param {{remoteNewer?:boolean, logKind?:'h'|'t'}} [ctx]
 * @returns {string|undefined}
 */
function mergeValue(kind,local,remote,ctx){
  if(local===undefined)return remote;
  if(remote===undefined)return local;
  if(local===remote)return local;
  const fn=RULES[kind]||RULES.pref;
  return fn(local,remote,ctx||{});
}

/**
 * Führt den kompletten State eines Profils zusammen.
 * Löscht niemals einen Key — das war die Datenverlust-Quelle. Einzige
 * Ausnahme ist ein ausdrücklicher Reset, siehe oben.
 * @param {string} profile
 * @param {Object<string,string>} local
 * @param {Object<string,string>} remote
 * @returns {Object<string,string>}
 */
function mergeProfileState(profile,local,remote){
  local=local||{};remote=remote||{};
  // „Alles zurücksetzen“: der Verlierer behält nur importierte Vokabeln.
  const lr=local[profile+':reset']||'',rr=remote[profile+':reset']||'';
  if(lr!==rr){
    const onlyImports=s=>Object.fromEntries(Object.entries(s).filter(([k])=>keyKind(profile,k)==='byId'));
    if(lr<rr)local=onlyImports(local);else remote=onlyImports(remote);
  }
  const lm=local[profile+':mtime']||'';
  const rm=remote[profile+':mtime']||'';
  const ctxBase={remoteNewer:rm>lm};
  const out=Object.assign({},local);
  for(const key of new Set(Object.keys(local).concat(Object.keys(remote)))){
    const kind=keyKind(profile,key);
    if(kind===null){out[key]=local[key]!==undefined?local[key]:remote[key];continue;}
    const rk=resetKeyFor(profile,key);
    if(rk&&(local[rk]||'')!==(remote[rk]||'')){
      const winner=(local[rk]||'')>(remote[rk]||'')?local:remote;
      out[key]=winner[key]!==undefined?winner[key]:EMPTY[key.split(':').pop()];
      continue;
    }
    const ctx=Object.assign({},ctxBase);
    if(kind==='log')ctx.logKind=key.endsWith(':h')?'h':'t';
    const v=mergeValue(kind,local[key],remote[key],ctx);
    if(v!==undefined)out[key]=v;
  }
  return out;
}

const API={classify,keyKind,mergeValue,mergeProfileState,nextReset,withIds,legacyId,dateRank,LOG_CAP};
if(typeof module!=='undefined'&&module.exports)module.exports=API;
root.SyncMerge=API;
})(typeof globalThis!=='undefined'?globalThis:this);

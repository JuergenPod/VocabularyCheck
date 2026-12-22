const test=require('node:test');
const assert=require('node:assert');
const M=require('./merge.js');

const P='Kind1';
const j=v=>JSON.stringify(v);
const p=v=>JSON.parse(v);

// ── Key-Klassifizierung ───────────────────────────────────
test('classify erkennt alle Key-Formen',()=>{
  assert.equal(M.keyKind(P,'Kind1:es-de:a-b:d'),'idset');
  assert.equal(M.keyKind(P,'Kind1:es-de:b-a:c'),'maxmap');
  assert.equal(M.keyKind(P,'Kind1:la-de:a-b:uc'),'earliest');
  assert.equal(M.keyKind(P,'Kind1:h'),'log');
  assert.equal(M.keyKind(P,'Kind1:t'),'log');
  assert.equal(M.keyKind(P,'Kind1:sets'),'byId');
  assert.equal(M.keyKind(P,'Kind1:es-de:ext'),'byId');
  assert.equal(M.keyKind(P,'Kind1:es-de:m'),'pref');
  assert.equal(M.keyKind(P,'Kind1:es-de:u'),'pref');
  assert.equal(M.keyKind(P,'Kind1:lang'),'pref');
  assert.equal(M.keyKind(P,'Kind1:mtime'),'mtime');
  assert.equal(M.keyKind(P,'Kind1:learn:bio5-de:fc:3'),'flag');
  assert.equal(M.keyKind(P,'Kind1:learn:epik-de:q:12'),'flag');
  assert.equal(M.keyKind(P,'Kind3:es-de:a-b:d'),null,'fremdes Profil wird nicht beansprucht');
});

// ── Erledigte Vokabeln: Vereinigung ───────────────────────
test('done-IDs werden vereinigt statt überschrieben',()=>{
  const out=M.mergeValue('idset',j([1,2,3]),j([3,4,5]));
  assert.deepEqual(p(out).sort((a,b)=>a-b),[1,2,3,4,5]);
});

test('done-IDs überleben leere Gegenseite',()=>{
  assert.deepEqual(p(M.mergeValue('idset',j([7,8]),j([]))).sort(),[7,8]);
  assert.deepEqual(p(M.mergeValue('idset',j([]),j([7,8]))).sort(),[7,8]);
});

test('kaputtes JSON löscht keinen Fortschritt',()=>{
  assert.deepEqual(p(M.mergeValue('idset','{kaputt',j([1,2]))),[1,2]);
});

// ── Richtig-Zähler: Maximum ───────────────────────────────
test('counts nehmen pro Wort das Maximum',()=>{
  const out=p(M.mergeValue('maxmap',j({1:1,2:2}),j({1:2,3:1})));
  assert.deepEqual(out,{1:2,2:2,3:1});
});

// ── Kapitel-Abschluss: frühestes Datum ────────────────────
test('uc behält das frühere Abschlussdatum',()=>{
  const out=p(M.mergeValue('earliest',j({'1':'18.04.26'}),j({'1':'02.04.26','2':'20.04.26'})));
  assert.deepEqual(out,{'1':'02.04.26','2':'20.04.26'});
});

// ── Lern-Flags: logisches ODER ────────────────────────────
test('learn-Flags sind ein ODER',()=>{
  assert.equal(M.mergeValue('flag','1','0'),'1');
  assert.equal(M.mergeValue('flag','0','1'),'1');
  assert.equal(M.mergeValue('flag','0','0'),'0');
});

// ── Logs: Identität statt Rätselraten ─────────────────────
test('identische Sessions am selben Tag bleiben zwei Sessions',()=>{
  // Zwei echte 300s-Sessions, gleicher Tag, gleiches Set — byte-gleich
  // bis auf die id. Ohne id würde hier Lernzeit verschwinden.
  const a=j([{id:'a1',sec:300,date:'18.04.26',iso:'2026-04-18',set:'es-de'},
             {id:'a2',sec:300,date:'18.04.26',iso:'2026-04-18',set:'es-de'}]);
  const b=j([{id:'a1',sec:300,date:'18.04.26',iso:'2026-04-18',set:'es-de'}]);
  const out=p(M.mergeValue('log',a,b,{logKind:'t'}));
  assert.equal(out.length,2);
  assert.equal(out.reduce((s,e)=>s+e.sec,0),600);
});

test('Logs vereinigen sich über beide Geräte',()=>{
  const a=j([{id:'x',max:7,date:'18.04.26'}]);
  const b=j([{id:'y',max:9,date:'19.04.26'}]);
  const out=p(M.mergeValue('log',a,b,{logKind:'h'}));
  assert.deepEqual(out.map(e=>e.id),['x','y']);
});

test('Logs bleiben chronologisch und gekappt',()=>{
  const mk=n=>Array.from({length:n},(_,i)=>({id:'i'+i,max:i,
    date:String((i%28)+1).padStart(2,'0')+'.01.26'}));
  const out=p(M.mergeValue('log',j(mk(15)),j(mk(15).map(e=>({...e,id:'r'+e.id}))),{logKind:'h'}));
  assert.equal(out.length,M.LOG_CAP.h,'auf 20 gekappt');
  const ranks=out.map(e=>M.dateRank(e.date));
  assert.deepEqual(ranks,[...ranks].sort(),'aufsteigend sortiert');
});

test('Altbestand ohne id bekommt eine stabile id',()=>{
  const legacy=[{max:7,date:'18.04.26',set:'es-de',mode:'a-b'},
                {max:7,date:'18.04.26',set:'es-de',mode:'a-b'}];
  const ids=M.withIds(legacy).map(e=>e.id);
  assert.equal(new Set(ids).size,2,'Positionsindex trennt identische Einträge');
  assert.deepEqual(M.withIds(legacy).map(e=>e.id),ids,'deterministisch');
});

// ── Sets / Extensions: Vereinigung über id ────────────────
test('eigene Sets vereinigen sich über id, lokal gewinnt',()=>{
  const a=j([{id:'s1',name:'lokal'}]);
  const b=j([{id:'s1',name:'remote'},{id:'s2',name:'neu'}]);
  const out=p(M.mergeValue('byId',a,b));
  assert.deepEqual(out.map(e=>e.id),['s1','s2']);
  assert.equal(out[0].name,'lokal');
});

// ── Einstellungen: hier zählt die Uhr ─────────────────────
test('Einstellungen folgen dem neueren mtime',()=>{
  assert.equal(M.mergeValue('pref','a-b','b-a',{remoteNewer:true}),'b-a');
  assert.equal(M.mergeValue('pref','a-b','b-a',{remoteNewer:false}),'a-b');
});

// ── Der Fall, der heute Daten verliert ────────────────────
test('paralleles Lernen im selben Profil verliert nichts',()=>{
  // Tablet: Kapitel 1 gelernt, älterer mtime.
  const tablet={
    'Kind1:mtime':'2026-04-18T10:00:00.000Z',
    'Kind1:es-de:a-b:d':j([1,2,3]),
    'Kind1:es-de:a-b:c':j({1:2,2:2,3:2}),
    'Kind1:h':j([{id:'t1',max:5,date:'18.04.26'}]),
    'Kind1:t':j([{id:'t1',sec:400,date:'18.04.26',iso:'2026-04-18'}]),
    'Kind1:learn:bio5-de:fc:1':'1'
  };
  // Handy: andere Wörter, neuerer mtime. Heute würde das Tablet gelöscht.
  const handy={
    'Kind1:mtime':'2026-04-18T11:00:00.000Z',
    'Kind1:es-de:a-b:d':j([4,5]),
    'Kind1:es-de:a-b:c':j({4:2,5:2}),
    'Kind1:h':j([{id:'h1',max:9,date:'18.04.26'}]),
    'Kind1:t':j([{id:'h1',sec:250,date:'18.04.26',iso:'2026-04-18'}]),
    'Kind1:learn:bio5-de:fc:2':'1'
  };
  const out=M.mergeProfileState(P,tablet,handy);

  assert.deepEqual(p(out['Kind1:es-de:a-b:d']).sort((a,b)=>a-b),[1,2,3,4,5]);
  assert.deepEqual(p(out['Kind1:es-de:a-b:c']),{1:2,2:2,3:2,4:2,5:2});
  assert.equal(p(out['Kind1:h']).length,2);
  assert.equal(p(out['Kind1:t']).reduce((s,e)=>s+e.sec,0),650,'Lernzeit beider Geräte');
  assert.equal(out['Kind1:learn:bio5-de:fc:1'],'1');
  assert.equal(out['Kind1:learn:bio5-de:fc:2'],'1');
  assert.equal(out['Kind1:mtime'],'2026-04-18T11:00:00.000Z');
});

test('Merge ist symmetrisch für Fortschritt',()=>{
  const a={'Kind1:mtime':'2026-01-01T00:00:00.000Z','Kind1:es-de:a-b:d':j([1,2])};
  const b={'Kind1:mtime':'2026-02-01T00:00:00.000Z','Kind1:es-de:a-b:d':j([2,3])};
  const ab=p(M.mergeProfileState(P,a,b)['Kind1:es-de:a-b:d']).sort();
  const ba=p(M.mergeProfileState(P,b,a)['Kind1:es-de:a-b:d']).sort();
  assert.deepEqual(ab,ba);
});

test('falsch gehende Uhr kann Fortschritt nicht mehr löschen',()=>{
  // Remote-Gerät mit Uhr aus 2020 — darf Erledigtes nicht zurückdrehen.
  const local={'Kind1:mtime':'2026-04-18T10:00:00.000Z','Kind1:es-de:a-b:d':j([1,2,3])};
  const remote={'Kind1:mtime':'2020-01-01T00:00:00.000Z','Kind1:es-de:a-b:d':j([9])};
  const out=M.mergeProfileState(P,local,remote);
  assert.deepEqual(p(out['Kind1:es-de:a-b:d']).sort((a,b)=>a-b),[1,2,3,9]);
});

test('neues Profil wird komplett übernommen',()=>{
  const out=M.mergeProfileState('Kind2',{},{'Kind2:es-de:a-b:d':j([1]),'Kind2:mtime':'2026-04-18T10:00:00.000Z'});
  assert.deepEqual(p(out['Kind2:es-de:a-b:d']),[1]);
});

test('kein Key geht beim Merge verloren',()=>{
  const local={'Kind1:es-de:a-b:d':j([1]),'Kind1:lang':'es-de'};
  const remote={'Kind1:la-de:b-a:d':j([5]),'Kind1:sets':j([{id:'s1'}])};
  const out=M.mergeProfileState(P,local,remote);
  for(const k of [...Object.keys(local),...Object.keys(remote)])assert.ok(k in out,k+' fehlt');
});

// ── Lern-Module: Zähler statt Flags ───────────────────────
test('Lernmodul-Zähler nehmen den höheren Wert statt „lokal gewinnt“',()=>{
  const k='Kind1:learn:epik-de:q:q1';
  const a={[k]:j({correct:0,wrong:3})},b={[k]:j({correct:5,wrong:1})};
  assert.deepEqual(p(M.mergeProfileState(P,a,b)[k]),{correct:5,wrong:3});
  assert.deepEqual(p(M.mergeProfileState(P,b,a)[k]),{correct:5,wrong:3});
});

test('Karteikarten: lastOk kommt vom Gerät, das die Karte öfter gesehen hat',()=>{
  const a=j({seen:2,streak:2,lastOk:true}),b=j({seen:6,streak:0,lastOk:false});
  assert.deepEqual(p(M.mergeValue('flag',a,b)),{seen:6,streak:2,lastOk:false});
  assert.deepEqual(p(M.mergeValue('flag',b,a)),{seen:6,streak:2,lastOk:false});
});

test('Zähler schlagen ein altes „1“-Flag und kaputtes JSON',()=>{
  const s=j({correct:2,wrong:0});
  assert.equal(M.mergeValue('flag','1',s),s);
  assert.equal(M.mergeValue('flag',s,'1'),s);
  assert.equal(M.mergeValue('flag','{kaputt',s),s);
});

// ── Zurücksetzen: der einzige Fall, in dem etwas verschwindet ──
const T1='2026-12-01T10:00:00.000Z',T2='2026-12-20T10:00:00.000Z';

test('Reset gewinnt gegen den alten Stand eines anderen Geräts',()=>{
  const fresh={'Kind1:es-de:a-b:r':T2,'Kind1:es-de:a-b:d':'[]','Kind1:es-de:a-b:c':'{}','Kind1:es-de:a-b:uc':'{}'};
  const old={'Kind1:es-de:a-b:d':j([1,2,3]),'Kind1:es-de:a-b:c':j({1:2}),'Kind1:es-de:a-b:uc':j({'1':'18.04.26'})};
  for(const out of [M.mergeProfileState(P,fresh,old),M.mergeProfileState(P,old,fresh)]){
    assert.deepEqual(p(out['Kind1:es-de:a-b:d']),[]);
    assert.deepEqual(p(out['Kind1:es-de:a-b:c']),{});
    assert.deepEqual(p(out['Kind1:es-de:a-b:uc']),{});
    assert.equal(out['Kind1:es-de:a-b:r'],T2);
  }
});

test('nach dem Reset Gelerntes bleibt und vereinigt sich wieder',()=>{
  const a={'Kind1:es-de:a-b:r':T2,'Kind1:es-de:a-b:d':j([7])};
  const b={'Kind1:es-de:a-b:r':T2,'Kind1:es-de:a-b:d':j([8])};
  assert.deepEqual(p(M.mergeProfileState(P,a,b)['Kind1:es-de:a-b:d']).sort(),[7,8]);
});

test('Reset betrifft nur dieses Set und diese Richtung',()=>{
  const fresh={'Kind1:es-de:a-b:r':T2,'Kind1:es-de:a-b:d':'[]'};
  const old={'Kind1:es-de:a-b:d':j([1]),'Kind1:es-de:b-a:d':j([2]),'Kind1:la-de:a-b:d':j([3]),
             'Kind1:h':j([{id:'x',max:5,date:'18.04.26'}])};
  const out=M.mergeProfileState(P,fresh,old);
  assert.deepEqual(p(out['Kind1:es-de:b-a:d']),[2]);
  assert.deepEqual(p(out['Kind1:la-de:a-b:d']),[3]);
  assert.equal(p(out['Kind1:h']).length,1);
});

test('Reset: fehlt der Schlüssel beim Gewinner, wird geleert statt übernommen',()=>{
  const out=M.mergeProfileState(P,{'Kind1:es-de:a-b:d':j([1])},{'Kind1:es-de:a-b:r':T2});
  assert.deepEqual(p(out['Kind1:es-de:a-b:d']),[]);
});

test('der jüngere von zwei Resets gilt',()=>{
  const a={'Kind1:es-de:a-b:r':T1,'Kind1:es-de:a-b:d':j([1])};
  const b={'Kind1:es-de:a-b:r':T2,'Kind1:es-de:a-b:d':j([2])};
  assert.deepEqual(p(M.mergeProfileState(P,a,b)['Kind1:es-de:a-b:d']),[2]);
});

test('„Alles zurücksetzen“ löscht Fortschritt, aber keine importierten Vokabeln',()=>{
  const fresh={'Kind1:reset':T2,'Kind1:mtime':T2};
  const old={'Kind1:es-de:a-b:d':j([1]),'Kind1:h':j([{id:'x',max:5}]),'Kind1:learn:bio5-de:q:qb1':j({correct:1}),
             'Kind1:sets':j([{id:'custom_1'}]),'Kind1:es-de:ext':j([{id:900}])};
  for(const out of [M.mergeProfileState(P,fresh,old),M.mergeProfileState(P,old,fresh)]){
    for(const k of ['Kind1:es-de:a-b:d','Kind1:h','Kind1:learn:bio5-de:q:qb1'])assert.ok(!(k in out),k+' ist zurück');
    assert.equal(p(out['Kind1:sets']).length,1);
    assert.equal(p(out['Kind1:es-de:ext']).length,1);
    assert.equal(out['Kind1:reset'],T2);
  }
});

test('nextReset liegt immer nach dem letzten bekannten Reset',()=>{
  assert.equal(M.nextReset('',T1),T1);
  assert.ok(M.nextReset(T2,T1)>T2,'Uhr geht nach: trotzdem jünger');
});

// ── Lernplan (Wiederholung in Abständen) ──────────────────
test('Lernplan: pro Wort gilt die spätere Antwort',()=>{
  assert.equal(M.keyKind('T','T:es1-de:a-b:s'),'sched');
  const m=M.mergeProfileState('T',
    {'T:x:a-b:s':'{"1":[3,500],"2":[0,900],"4":[1,100]}'},
    {'T:x:a-b:s':'{"1":[1,400],"2":[4,800],"3":[2,700],"4":[2,100]}'});
  assert.deepEqual(JSON.parse(m['T:x:a-b:s']),{1:[3,500],2:[0,900],3:[2,700],4:[2,100]});
});

test('Lernplan: ein Reset leert ihn auch auf dem anderen Gerät',()=>{
  const m=M.mergeProfileState('T',
    {'T:x:a-b:s':'{"1":[3,500]}','T:x:a-b:d':'[1]'},
    {'T:x:a-b:d':'[]','T:x:a-b:r':'2026-12-02T00:00:00.000Z'});
  assert.equal(m['T:x:a-b:s'],'{}');
});

test('Lernplan: kaputte Werte bringen den Abgleich nicht zu Fall',()=>{
  assert.equal(M.mergeProfileState('T',{'T:x:a-b:s':'kaputt'},{'T:x:a-b:s':'{"1":[1,5]}'})['T:x:a-b:s'],'{"1":[1,5]}');
});

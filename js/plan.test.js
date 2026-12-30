// ═══════════════════════════════════════════════════════════
// TESTS für js/plan.js — Aufruf: node --test js/*.test.js
// ═══════════════════════════════════════════════════════════
const test=require('node:test');
const assert=require('node:assert');
const P=require('./plan.js');

// Mittags, damit kein Test an der Mitternacht der Zeitzone hängt.
const DAY=24*60,at=(d,h=12)=>Math.floor(new Date(2026,11,1+d,h).getTime()/60000);
const NOW=at(0);
const words=n=>Array.from({length:n},(_,i)=>({id:i+1,a:'a'+(i+1),b:'b'+(i+1),u:'1'}));
const same=x=>x.slice();                       // „Mischen“ ohne Zufall

test('ein frisch gelerntes Wort ist morgen fällig, nicht heute',()=>{
  const s=P.learned(NOW);
  assert.ok(!P.isDue(s,NOW));
  assert.ok(P.isDue(s,at(1)));
});

test('fällig wird nach Kalendertagen, nicht nach 24 Stunden',()=>{
  // Abends um 21 Uhr gelernt, am nächsten Tag um 7 Uhr früh geübt.
  assert.ok(P.isDue(P.learned(at(0,21)),at(1,7)));
});

test('die Abstände wachsen: 1, 3, 7, 14, 30, 30 Tage',()=>{
  let s=P.learned(NOW),d=0;
  for(const gap of [1,3,7,14,30,30]){
    assert.ok(!P.isDue(s,at(d+gap-1)),`zu früh fällig nach ${gap-1} Tagen`);
    d+=gap;
    assert.ok(P.isDue(s,at(d)),`nicht fällig nach ${gap} Tagen`);
    s=P.after(s,true,at(d));
  }
});

test('ein Fehler macht das Wort sofort wieder fällig und beginnt von vorn',()=>{
  const s=P.after([4,at(-20)],false,NOW);
  assert.ok(P.isDue(s,NOW));
  const again=P.after(s,true,NOW);
  assert.ok(!P.isDue(again,NOW));
  assert.ok(P.isDue(again,at(1)));
});

test('richtig vor der Zeit verschiebt nichts',()=>{
  const s=[3,at(-2)];
  assert.deepEqual(P.after(s,true,NOW),s);
});

test('früher Gelerntes ohne Lernplan ist fällig und danach in 3 Tagen',()=>{
  assert.ok(P.isDue(undefined,NOW));
  const s=P.after(undefined,true,NOW);
  assert.ok(!P.isDue(s,at(2)));
  assert.ok(P.isDue(s,at(3)));
});

test('eine vorgestellte Uhr sperrt kein Wort für immer',()=>{
  assert.ok(P.isDue([1,at(400)],NOW));
});

test('Runde: fällige und neue Wörter gemischt, höchstens 20',()=>{
  const v=words(100),done=new Set(v.slice(0,50).map(x=>x.id));
  const r=P.round({vocab:v,done,sched:{},counts:{},now:NOW,shuffle:same});
  assert.equal(r.length,20);
  assert.equal(r.filter(x=>done.has(x.id)).length,12);
  // Neue kommen in der Reihenfolge des Buchs.
  assert.deepEqual(r.filter(x=>!done.has(x.id)).map(x=>x.id),[51,52,53,54,55,56,57,58]);
});

test('Runde: am längsten Überfälliges zuerst',()=>{
  const v=words(30),done=new Set(v.map(x=>x.id)),sched={};
  v.forEach(x=>{sched[x.id]=[1,at(-x.id)];});    // 30 ist am ältesten
  const r=P.round({vocab:v,done,sched,counts:{},now:NOW,shuffle:same});
  assert.equal(r.length,20);
  assert.ok(r.every(x=>x.id>10));
});

test('Runde: angefangene Wörter kommen vor ganz neuen',()=>{
  const r=P.round({vocab:words(40),done:new Set(),sched:{},counts:{33:1},now:NOW,shuffle:same});
  assert.equal(r.length,8,'nur wenige neue Wörter auf einmal');
  assert.equal(r[0].id,33);
});

test('Runde: ohne Fälliges und Neues ist sie leer',()=>{
  const v=words(3);
  assert.deepEqual(P.round({vocab:v,done:new Set([1,2,3]),sched:{1:[1,NOW],2:[1,NOW],3:[2,NOW]},counts:{},now:NOW,shuffle:same}),[]);
});

test('Überblick: fällig, neu, gelernt und wann es weitergeht',()=>{
  const v=words(5),done=new Set([1,2,3,4]);
  const sched={1:[1,at(-1)],2:[2,NOW],3:[2,NOW],4:[3,NOW]};
  assert.deepEqual(P.summary({vocab:v,done,sched,now:NOW}),{total:5,learned:4,due:1,fresh:1,nextIn:3,nextCount:2});
  assert.equal(P.summary({vocab:words(2),done:new Set(),sched:{},now:NOW}).nextIn,null);
});

test('ein Wort kommt frühestens nach ein paar anderen wieder',()=>{
  const q=words(10),w={id:99};
  assert.equal(P.requeue(q,w,4).findIndex(x=>x.id===99),4);
  assert.equal(P.requeue(words(2),w,4).findIndex(x=>x.id===99),2);
  assert.equal(q.length,10,'die übergebene Liste wird nicht verändert');
});

// ── Fälliges in nicht gewählten Einheiten ─────────────────
const unitsOf=v=>[v.u,...(v.also||[])];
// {'8':3} heißt: drei gelernte, fällige Wörter in Einheit 8.
function dueIn(perUnit){
  const vocab=[];
  for(const u of Object.keys(perUnit))for(let i=0;i<perUnit[u];i++)vocab.push({id:vocab.length+1,a:'a',b:'b',u});
  return vocab;
}
const hidden=(vocab,active,more)=>P.hiddenDueUnit({vocab,unitsOf,active:new Set(active),units:['1','7','8','9'],
  done:new Set(vocab.map(v=>v.id)),sched:{},now:NOW,...more});

test('ausgeblendet: genannt wird die Einheit mit den meisten fälligen Wörtern',()=>{
  assert.equal(hidden(dueIn({1:2,8:5,9:3}),['7']),'8');
});

test('ausgeblendet: gewählte Einheiten werden nie genannt',()=>{
  assert.equal(hidden(dueIn({1:2,7:9,9:3}),['7']),'9');
  assert.equal(hidden(dueIn({7:9}),['7']),null);
});

test('ausgeblendet: nicht Fälliges und nie Gelerntes zählen nicht',()=>{
  const v=dueIn({1:1,8:3,9:2});                    // ids: 1 | 2 3 4 | 5 6
  const sched={2:[1,NOW],3:[1,NOW],4:[1,NOW]};
  assert.equal(hidden(v,['7'],{sched}),'9');
  assert.equal(hidden(v,['7'],{sched,done:new Set([1,2,3,4])}),'1');
  assert.equal(hidden(v,['7'],{done:new Set()}),null);
});

test('ausgeblendet: bei Gleichstand gilt die Reihenfolge der Einheiten',()=>{
  assert.equal(hidden(dueIn({9:2,8:2}),['7']),'8');
});

test('ausgeblendet: ein Wort aus zwei Einheiten fehlt nur, wenn keine davon gewählt ist',()=>{
  const both={id:1,a:'a',b:'b',u:'8',also:['7']};
  assert.equal(hidden([both],['7']),null,'kommt schon in der Runde vor');
  // In 9 zählt es wie dort eigene Wörter: Wer 9 wählt, bekommt es auch.
  const v=[...dueIn({1:2,9:2}),{id:99,a:'a',b:'b',u:'8',also:['9']}];
  assert.equal(hidden(v,['7']),'9');
});

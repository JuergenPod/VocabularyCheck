// ═══════════════════════════════════════════════════════════
// LERNPLAN — wann kommt ein Wort wieder?
// ═══════════════════════════════════════════════════════════
// Früher war ein Wort nach zwei richtigen Antworten für immer weg, und
// beide konnten direkt hintereinander kommen. Behalten wird man es so
// kaum. Jetzt kommt es in wachsenden Abständen wieder, und ein Fehler
// setzt den Abstand zurück.
//
// Ein Eintrag im Lernplan ist [Stufe, Zeitpunkt der letzten Antwort in
// Minuten seit 1970]. Klein, weil er für jedes Wort im Spielstand steht.
//
// Kein DOM, kein localStorage: js/plan.test.js kann das direkt laden.
// Tests: node --test js/*.test.js
(function(root){
'use strict';

// Tage bis zur nächsten Wiederholung, je Stufe. Stufe 0 = gerade falsch.
const GAPS=[0,1,3,7,14,30];
const ROUND_SIZE=20;
const FRESH_PER_ROUND=8;

const nowMin=()=>Math.floor(Date.now()/60000);

// Kalendertag in Ortszeit: abends gelernt heißt morgen früh fällig.
function dayOf(min){
  const d=new Date(min*60000);
  return Math.floor((d.getTime()-d.getTimezoneOffset()*60000)/86400000);
}

const learned=now=>[1,now];

// Tage bis zur Fälligkeit; 0 oder weniger = jetzt dran. Früher Gelerntes
// hat noch keinen Eintrag und wurde nie wiederholt, ist also dran.
function daysLeft(entry,now){
  if(!entry)return -Infinity;
  const ago=dayOf(now)-dayOf(entry[1]);
  if(ago<-1)return 0;                      // Uhr war vorgestellt
  return GAPS[Math.min(entry[0],GAPS.length-1)]-ago;
}
const isDue=(entry,now)=>daysLeft(entry,now)<=0;

// Nächster Stand nach einer Antwort auf ein schon gelerntes Wort.
// Richtig vor der Zeit ist freies Üben und verschiebt nichts.
function after(entry,ok,now){
  if(!ok)return[0,now];
  if(!isDue(entry,now))return entry;
  return[Math.min((entry?entry[0]:1)+1,GAPS.length-1),now];
}

/**
 * Wörter für eine Runde: Fälliges (Überfälligstes zuerst) und ein paar neue
 * in Buchreihenfolge. Neue bekommen immer Platz, sonst käme jemand mit viel
 * Rückstand nie weiter.
 */
function round(o){
  const due=o.vocab.filter(v=>o.done.has(v.id)&&isDue(o.sched[v.id],o.now))
    .sort((x,y)=>daysLeft(o.sched[x.id],o.now)-daysLeft(o.sched[y.id],o.now)||0);
  const open=o.vocab.filter(v=>!o.done.has(v.id));
  const fresh=open.filter(v=>o.counts[v.id]).concat(open.filter(v=>!o.counts[v.id])).slice(0,FRESH_PER_ROUND);
  return o.shuffle(due.slice(0,ROUND_SIZE-fresh.length)).concat(fresh);
}

function summary(o){
  const out={total:o.vocab.length,learned:0,due:0,fresh:0,nextIn:null,nextCount:0};
  for(const v of o.vocab){
    if(!o.done.has(v.id)){out.fresh++;continue;}
    out.learned++;
    const left=daysLeft(o.sched[v.id],o.now);
    if(left<=0){out.due++;continue;}
    if(out.nextIn===null||left<out.nextIn){out.nextIn=left;out.nextCount=0;}
    if(left===out.nextIn)out.nextCount++;
  }
  return out;
}

/**
 * Einheit, in der außerhalb der Auswahl am meisten fällig ist, sonst null.
 * Ein Wort zählt für jede seiner Einheiten (Feld also), aber nur, wenn keine
 * davon gewählt ist: Sonst kommt es ohnehin in der Runde vor. Bei Gleichstand
 * gilt die Reihenfolge in o.units.
 */
function hiddenDueUnit(o){
  const n=new Map(o.units.map(u=>[u,0]));
  for(const v of o.vocab){
    const us=o.unitsOf(v);
    if(us.some(u=>o.active.has(u))||!o.done.has(v.id)||!isDue(o.sched[v.id],o.now))continue;
    for(const u of us)if(n.has(u))n.set(u,n.get(u)+1);
  }
  let best=null;
  for(const[u,c] of n)if(c>(best===null?0:n.get(best)))best=u;
  return best;
}

// Wort nach hinten legen, aber nicht direkt als nächstes.
function requeue(queue,item,gap){
  const q=queue.slice();
  q.splice(Math.min(gap,q.length),0,item);
  return q;
}

const API={GAPS,ROUND_SIZE,FRESH_PER_ROUND,nowMin,learned,isDue,after,round,summary,hiddenDueUnit,requeue};
if(typeof module!=='undefined'&&module.exports)module.exports=API;
root.Plan=API;
})(typeof globalThis!=='undefined'?globalThis:this);

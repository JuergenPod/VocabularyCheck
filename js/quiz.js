// Fragen-Ablauf: Runde, Antwort-Pruefung, Streak, Einheiten-Filter.
// Aus index.html ausgelagert — kein Build-Schritt, Reihenfolge siehe dort.

// ═══════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════
function shuffle(a){
  a=[...a];
  for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
  return a;
}
// Die Regeln selbst stehen in js/answer.js und sind dort getestet.
// Hier wird nur nachgeschlagen, welche Seite gerade abgefragt wird.
const norm=Answer.norm;
function stripsArticles(side){
  const set=getActiveSet();
  return !!(side==='b'?set.stripArticlesOnB:set.stripArticlesOnA);
}
function getCorrect(entry){return mode==='a-b'?entry.b:entry.a;}
function getPrompt(entry){return mode==='a-b'?entry.a:entry.b;}
function getAnswerSide(){return mode==='a-b'?'b':'a';}

// entry.ok sind weitere richtige Antworten, die nicht mit angezeigt werden:
// „der Stuhl“ steht im Buch, „der Sessel“ sagt man in Österreich.
function check(input,entry){
  if(entry.t)return checkTask(input,entry);
  const side=getAnswerSide(),strip=stripsArticles(side);
  if(Answer.matches(input,getCorrect(entry),strip,side==='a'&&!!getActiveSet().grammarOnA))return true;
  return side==='b'&&(entry.ok||[]).some(o=>Answer.matches(input,o,strip));
}

// Passt die gestellte Frage auch auf dieses andere Wort? „lernen“ heißt
// estudiar und aprender, „el tiempo“ ist die Zeit und das Wetter.
function sameQuestion(v,entry){
  if(v.id===entry.id||entry.t)return false;
  if(mode==='a-b')return Answer.fitsQuestion(entry.a,v.a,!!getActiveSet().grammarOnA);
  return[v.b,...(v.ok||[])].some(b=>Answer.fitsQuestion(entry.b,b));
}
// Wer dann das andere tippt, hat nichts falsch gemacht.
function isOtherAnswer(input,entry){
  return getActiveSet().vocab.some(v=>sameQuestion(v,entry)&&check(input,v));
}
function isAmbiguous(entry){return getActiveSet().vocab.some(v=>sameQuestion(v,entry));}

// Fast richtig? Nicht, wenn es ein anderes Wort aus dem Set ist: „casado“
// ist kein vertipptes „cansado“.
function almost(input,entry){
  if(entry.t)return almostTask(input,entry);
  const side=getAnswerSide(),strip=stripsArticles(side),grammar=side==='a'&&!!getActiveSet().grammarOnA;
  const targets=[getCorrect(entry),...(side==='b'?entry.ok||[]:[])];
  const why=targets.map(t=>Answer.nearMiss(input,t,strip,grammar)).find(Boolean);
  if(!why||getActiveSet().vocab.some(v=>v.id!==entry.id&&check(input,v)))return'';
  if(why==='article')return'Fast richtig: Achte auf den Artikel.';
  if(why==='accent')return side==='a'?'Fast richtig: Achte auf Akzente und ñ.':'Fast richtig: Achte auf Umlaute und ß.';
  return'Fast richtig: Noch ein Tippfehler.';
}

// Fortschritt innerhalb der gewählten Einheiten. doneSet kennt das ganze
// Set — ungefiltert käme „106 von 39 gelernt“ heraus.
function unitProgress(){
  const words=activeWords(),done=words.filter(v=>doneSet.has(v.id)).length;
  return{done,total:words.length,open:words.length-done};
}

// Drei falsche Antworten, möglichst von derselben Wortart und aus derselben
// Einheit: Zwischen einem Verb und drei Hauptwörtern wählt man ohne zu lernen.
function makeProposals(entry){
  const c=getCorrect(entry),kind=Answer.wordKind(entry.b),units=unitsOf(entry);
  const far=v=>(Answer.wordKind(v.b)===kind?0:2)+(unitsOf(v).some(u=>units.includes(u))?0:1);
  const others=shuffle(getActiveSet().vocab.filter(v=>v.id!==entry.id))
    .map(v=>[far(v),v]).sort((x,y)=>x[0]-y[0]);
  const decoys=[];
  for(const[,v] of others){
    if(decoys.length===3)break;
    const d=getCorrect(v);
    // Kein Vorschlag, der auch stimmen würde.
    if(decoys.includes(d)||check(d,entry)||Answer.sharesMeaning(v.b,entry.b)||sameQuestion(v,entry))continue;
    decoys.push(d);
  }
  return shuffle([c,...decoys]);
}

// Nächstes Wort aus der Warteschlange, oder Rundenende.
function pick(){
  askNote='';typed='';tries=0;result=null;
  if(!pool.length){phase='complete';return;}
  cur=pool[0];
  options=cur.t==='quiz'?shuffle([cur.b,...cur.opts]):[];
  phase='question';
}

function esc(s){
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ═══════════════════════════════════════════════════════════
// EINE RUNDE
// Höchstens 20 Wörter: erst Fälliges, dazu ein paar neue. Welche, steht in
// js/plan.js. Falsches kommt noch in derselben Runde wieder.
// ═══════════════════════════════════════════════════════════
const HITS=2;            // so oft richtig, bis ein neues Wort als gelernt gilt

// Wie oft muss das Wort in dieser Runde noch richtig sein?
function hitsLeft(v){return doneSet.has(v.id)?1:Math.max(1,HITS-(counts[v.id]||0));}
function lapProgress(){
  if(!lap||!lap.steps)return 0;
  return Math.max(0,1-pool.reduce((n,v)=>n+hitsLeft(v),0)/lap.steps);
}
// Woraus die Runde schöpft: die gewählten Einheiten oder, beim Wiederholen,
// alles schon Gelernte.
function roundWords(){return reviewing?areaWords().filter(v=>doneSet.has(v.id)):activeWords();}
function lapSize(){
  const s=Plan.summary({vocab:roundWords(),done:doneSet,sched,now:Plan.nowMin()});
  const fresh=Math.min(s.fresh,Plan.FRESH_PER_ROUND);
  return{...s,size:Math.min(s.due,Plan.ROUND_SIZE-fresh)+fresh};
}

// Die Runde kennt nur die gewählten Einheiten. Was anderswo fällig ist, bliebe
// sonst unbemerkt liegen. Liest nur, der Filter bleibt, wie er ist.
function dueElsewhere(){
  return Plan.hiddenDueUnit({vocab:areaWords(),unitsOf,active:activeUnits,units:getAllUnits(),done:doneSet,sched,now:Plan.nowMin()});
}

// In den gewählten Einheiten ist nichts zu tun, in anderen schon.
function onlyReviewLeft(){return!lapSize().size&&dueElsewhere()!==null;}

// Nur Fälliges, aus allen Einheiten. Der Einheiten-Filter bleibt unberührt, er
// würde sonst auf andere Geräte übertragen. Gilt bis endSession().
function startReview(){reviewing=true;startQuiz();}

function startQuiz(){
  const words=roundWords(),now=Plan.nowMin();
  if(!sesStart){sesCorrect=0;streak=0;sesMaxStreak=0;sesTimerStart();}
  pool=Plan.round({vocab:words,done:doneSet,sched,counts,now,shuffle});
  // Nichts fällig, nichts neu: freies Üben. Richtiges verschiebt dann nichts.
  if(!pool.length)pool=shuffle(words).slice(0,Plan.ROUND_SIZE);
  lap={steps:0,right:0,asked:0,learned:0,reviewed:0,hard:[],units:[],since:sesTimerSnapshot()};
  lap.steps=pool.reduce((n,v)=>n+hitsLeft(v),0);
  pick();render();
}
function nextWord(){pick();render();}
function quitQuiz(){endSession();renderAll();}

function doSubmit(){
  const inp=document.getElementById('ai');
  const text=inp?inp.value.trim():'';
  if(!text)return;
  askNote='';
  if(check(text,cur)){tries?markSecondTry():markCorrect();return;}
  if(isOtherAnswer(text,cur)){
    askNote=`„${text}“ stimmt auch. Gesucht ist hier ${mode==='a-b'?'eine andere Bedeutung':'ein anderes Wort'}.`;
    render();return;
  }
  const hint=tries?'':almost(text,cur);
  if(hint){tries=1;typed=text;askNote=hint;render();return;}
  markWrong(text);
}
function giveUp(){markWrong('');}

// Das Wort noch einmal in dieser Runde, aber nicht gleich als nächstes.
function askAgain(gap){pool=Plan.requeue(pool.filter(v=>v.id!==cur.id),cur,gap);}
function reveal(r){result=r;askNote='';phase='ok';render();}

function markCorrect(){
  const id=cur.id,now=Plan.nowMin();
  let kind='again';
  sesCorrect++;streak++;
  if(streak>sesMaxStreak)sesMaxStreak=streak;
  if(lap)lap.right++;
  pool=pool.filter(v=>v.id!==id);
  if(doneSet.has(id)){
    sched[id]=Plan.after(sched[id],true,now);
    kind='reviewed';
  }else{
    counts[id]=(counts[id]||0)+1;
    if(counts[id]>=HITS){doneSet.add(id);sched[id]=Plan.learned(now);kind='learned';}
    // Zweimal direkt hintereinander zeigt nur, dass man es gerade gelesen hat.
    else if(pool.length)askAgain(5);
  }
  if(lap&&kind!=='again')lap[kind]++;
  save();
  checkUnitCompletion(cur);
  reveal({ok:true,kind});
  checkStreakMilestone(streak);
}

function markSecondTry(){
  askAgain(4);
  reveal({ok:true,kind:'second',given:typed});
}

function markWrong(text){
  streak=0;
  if(lap&&!lap.hard.includes(cur))lap.hard.push(cur);
  if(doneSet.has(cur.id)){sched[cur.id]=Plan.after(sched[cur.id],false,Plan.nowMin());save();}
  askAgain(4);
  // Bei einer Aufgabe hilft die Erklärung mehr als noch eine Auswahl.
  if(cur.t){reveal({ok:false,kind:'wrong',given:text});return;}
  result={ok:false,given:text};
  proposals=makeProposals(cur);
  askNote='';phase='proposals';render();
}

function pickProposal(idx){
  const p=proposals[idx];
  reveal({...result,ok:false,kind:'wrong',found:norm(p)===norm(getCorrect(cur)),chosen:p});
}

function setMode(m){
  if(m===mode)return;
  endSession();
  save();              // persist current direction before switching
  mode=m;
  _loadDirectional();  // load the other direction's progress
  save();              // persist new mode preference (pfxS('m'))
  renderAll();
}

function resetProgress(){
  const dirs=['a-b','b-a'],key=(dir,k)=>`${activeProfile}:${activeSetId}:${dir}:${k}`;
  const n=dirs.reduce((sum,dir)=>{
    try{return sum+JSON.parse(localStorage.getItem(key(dir,'d'))||'[]').length;}catch(e){return sum;}
  },0);
  if(!confirm(`Fortschritt in „${getActiveSet().name}“ löschen?\n${isTraining()?`${n} gelernte Aufgaben`:`${n} gelernte Wörter, beide Richtungen`}, auf allen Geräten.`))return;
  endSession();
  const now=new Date().toISOString();
  dirs.forEach(dir=>{
    // Leeren statt entfernen, und den Zeitpunkt festhalten: nur daran
    // erkennt der Sync, dass das Fehlen Absicht ist (siehe js/merge.js).
    localStorage.setItem(key(dir,'d'),'[]');
    localStorage.setItem(key(dir,'c'),'{}');
    localStorage.setItem(key(dir,'s'),'{}');
    localStorage.setItem(key(dir,'uc'),'{}');
    localStorage.setItem(key(dir,'r'),SyncMerge.nextReset(localStorage.getItem(key(dir,'r')),now));
  });
  markProfileMtime();schedulePush();
  doneSet=new Set();counts={};sched={};unitCompletions={};
  hideSettings();renderAll();
}

function exportDone(){
  const rows=getActiveSet().vocab.filter(v=>doneSet.has(v.id));
  if(!rows.length){alert('Noch keine gelernten Wörter.');return;}
  const set=getActiveSet();
  let csv=`${set.langA},${set.langB},unit\n`+rows.map(v=>`"${v.a.replace(/"/g,'""')}","${v.b.replace(/"/g,'""')}","${v.u}"`).join('\n');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8;'}));
  a.download=`${activeProfile}_${set.name}_gelernt.csv`;a.click();
}

// ═══════════════════════════════════════════════════════════
// UNIT FILTER
// ═══════════════════════════════════════════════════════════
let unitPanelOpen=false;
function toggleUnitPanel(){unitPanelOpen=!unitPanelOpen;keepFocus(renderToday);}

// Aus „Alle“ heraus wählt ein Tipp genau diese Einheit: „ich will Unidad 3
// üben“ ist der häufige Fall, nicht „alles außer Unidad 3“.
function toggleUnit(u){
  const all=getAllUnits();
  if(all.every(x=>activeUnits.has(x)))activeUnits=new Set([u]);
  else if(activeUnits.has(u))activeUnits.delete(u);
  else activeUnits.add(u);
  if(!activeUnits.size)activeUnits=new Set(all);
  save();renderAll();
}
function selectAllUnits(){activeUnits=new Set(getAllUnits());save();renderAll();}

// ═══════════════════════════════════════════════════════════
// STREAK HISTORY
// ═══════════════════════════════════════════════════════════
function updateHistoryDisplay(){
  const list=document.getElementById('historyList');
  const bestEl=document.getElementById('historyBest');
  if(!list)return;
  if(!streakHistory.length){
    list.innerHTML='<li class="empty">Hier steht nach jeder Runde, wie viele Antworten hintereinander richtig waren.</li>';
    if(bestEl)bestEl.textContent='';return;
  }
  const best=Math.max(...streakHistory.map(h=>h.max));
  if(bestEl)bestEl.textContent=`Bester: ${best}`;
  list.innerHTML=[...streakHistory].reverse().slice(0,8).map(h=>`<li class="streak-badge${h.max===best?' best':''}">
<span class="streak-num">${esc(h.max)}</span>
<span class="streak-set">${esc(h.setName||h.set||'')}</span>
<span class="streak-date">${esc(h.date)}</span>
</li>`).join('');
}

// ═══════════════════════════════════════════════════════════
// SPECIAL CHARACTER PICKER
// ═══════════════════════════════════════════════════════════
// Nur Buchstaben der Fremdsprache. Satzzeichen zählen bei der Antwort nicht,
// und ä ö ü ß stehen auf der deutschen Tastatur.
function getSpecialChars(){
  const set=getActiveSet();
  if(/^deutsch/i.test(mode==='a-b'?set.langB:set.langA))return[];
  const seen=new Set();
  set.vocab.forEach(v=>{for(const c of getCorrect(v).toLowerCase())if(c.charCodeAt(0)>127&&/\p{L}/u.test(c))seen.add(c);});
  return[...seen].sort((a,b)=>a.localeCompare(b,'es'));
}

function insertChar(c){
  const inp=document.getElementById('ai');
  if(!inp)return;
  const s=inp.selectionStart,e=inp.selectionEnd,v=inp.value;
  inp.value=v.slice(0,s)+c+v.slice(e);
  inp.selectionStart=inp.selectionEnd=s+c.length;
  inp.focus();
}


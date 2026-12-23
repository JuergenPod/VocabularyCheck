// Training: Lückensätze, Verbformen und Grammatikfragen.
// Ein Set mit kind:'training' läuft durch dieselbe Runde und denselben
// Lernplan wie Vokabeln (js/quiz.js, js/plan.js), immer in Richtung a-b.
// Hier steht nur, was anders ist: Frage, Prüfung, Auflösung.
//
// Aufgabe: {id, u, t, a, b, …}
//   gap   a Satz mit ___, b fehlendes Wort, h Hinweis, v Verb für die Tabelle,
//         de Übersetzung, src Quelle
//   verb  a Grundform, b Form, p Person 0–5; alle Formen stehen in set.verbs
//   quiz  a Satz mit ___ oder Frage, b richtig, opts falsch, de Übersetzung
//   x     Erklärung, ok weitere richtige Antworten

const AREAS={all:'Alles',gap:'Lücken',verb:'Verben',quiz:'Grammatik'};
const TASK_KIND={gap:'Lückensatz',verb:'Verb',quiz:'Grammatik'};
const PERSONS=[['yo'],['tú'],['él','ella','usted'],['nosotros','nosotras'],['vosotros','vosotras'],['ellos','ellas','ustedes']];
let options=[];         // Auswahl der laufenden Grammatikfrage

function isTraining(set=getActiveSet()){return!!set&&set.kind==='training';}

function setArea(k){
  if(k===area||!AREAS[k])return;
  endSession();
  area=k;save();renderAll();
}
function areaButtons(){
  return`<div class="seg seg-4" role="group" aria-label="Bereich">${Object.entries(AREAS).map(([k,name])=>
    `<button type="button" class="seg-btn" aria-pressed="${k===area}" onclick="setArea('${k}')">${name}</button>`).join('')}</div>`;
}

// ── Prüfung ───────────────────────────────────────────────
// Wer beim Lückensatz Nachbarwörter mittippt („me levanto“) oder beim Verb das
// Pronomen („nosotros tenemos“), hat dieselbe Antwort gegeben.
function taskAnswers(v){
  const right=[v.b,...(v.ok||[])].map(norm);
  if(v.t==='verb')return right.flatMap(b=>[b,...PERSONS[v.p].map(p=>`${p} ${b}`)]);
  const[left,after]=v.a.split('___').map(s=>norm(s||'').split(' ').filter(Boolean));
  const out=[];
  for(let i=0;i<=left.length;i++)for(let j=0;j<=(after||[]).length;j++)
    for(const b of right)out.push([...left.slice(i),b,...(after||[]).slice(0,j)].join(' '));
  return out;
}
function checkTask(input,v){return taskAnswers(v).includes(norm(input));}

// Zweiter Versuch nur bei Akzenten. Bei Verben ist ein falscher Buchstabe
// schnell eine andere Person, das ist kein Tippfehler.
function almostTask(input,v){
  const all=taskAnswers(v);
  if(all.some(x=>Answer.nearMiss(input,x,false)==='accent'))return'Fast richtig: Achte auf Akzente und ñ.';
  if(v.t==='verb'&&all.some(x=>x.replace(/(^| )(me|te|se|nos|os) /,'$1')===norm(input)))
    return'Fast richtig: Es fehlt noch me, te, se, nos oder os.';
  return'';
}

function pickOption(i){
  const o=options[i];
  if(phase!=='question'||o===undefined)return;
  if(o===cur.b)markCorrect();else markWrong(o);
}

// ── Anzeige ───────────────────────────────────────────────
const GAP='<span class="gap" role="img" aria-label="Lücke"></span>';
function fillGap(text,html){return text.split('___').map(esc).join(html);}
// Verben haben keinen Satz: gefragt wird mit dem Pronomen.
function taskText(v){return v.t==='verb'?`${PERSONS[v.p].join(', ')} ___`:v.a;}
function taskHasGap(v){return taskText(v).includes('___');}
function taskLine(v,html){
  const s=taskText(v);
  return`<div class="q-word is-task${s.length>40?' is-xs':' is-s'}"${taskHasGap(v)?langAttr('a'):''}>${fillGap(s,html)}</div>`;
}
function verbMeaning(v){
  const f=(getActiveSet().verbs||{})[v.a];
  return`<span${langAttr('a')}><b>${esc(v.a)}</b></span>${f&&f.de?`: ${esc(f.de)}`:''}`;
}

function taskMeta(){
  const need=!doneSet.has(cur.id),got=counts[cur.id]||0;
  return`<div class="q-meta"><span>${esc(unitLabel(cur.u))}</span><span>${TASK_KIND[cur.t]}</span>
<span class="q-state">${need?(got?'Neu, einmal gewusst':'Neu'):'Wiederholung'}</span></div>`;
}

function renderTask(){
  const ask=cur.t==='verb'?'Welche Form passt?'
    :cur.t==='quiz'?(taskHasGap(cur)?'Was passt in die Lücke?':'Tippe auf die richtige Antwort.')
    :cur.h?`Setze richtig ein: <b${langAttr('a')}>${esc(cur.h)}</b>`:'Welches Wort fehlt?';
  return taskMeta()+taskLine(cur,GAP)
    +(cur.t==='verb'?`<p class="q-help">${verbMeaning(cur)}</p>`:cur.de?`<p class="q-help">${esc(cur.de)}</p>`:'')
    +(askNote?`<div class="note" id="askNote" role="status">${esc(askNote)}</div>`:'')
    +`<div class="q-foot"><p>${askNote?'':ask}</p><button type="button" class="link-btn" onclick="giveUp()">Weiß ich nicht</button></div>`;
}

function renderTaskReveal(){
  const r=result,title={learned:'Richtig, gelernt!',again:'Richtig!',reviewed:'Richtig!',second:'Richtig im zweiten Versuch'}[r.kind]||'Leider falsch';
  const solved=`<b>${esc(cur.b)}</b>`;
  return`<div class="verdict">${icon(r.ok?'check':'x')}${title}</div>
${taskLine(cur,solved)}${taskHasGap(cur)?'':`<p class="q-sol is-s"${langAttr('b')}>${esc(cur.b)}</p>`}
<p class="q-help">${cur.t==='verb'?verbMeaning(cur):esc(cur.de||'')}</p>
${r.given?`<p class="said">Du: <span>${esc(r.given)}</span></p>`:''}
${cur.x?`<p class="q-why">${esc(cur.x)}</p>`:''}
${verbTable(cur)}
<p class="q-sub">${nextTime(r)}</p>
${cur.src?`<p class="q-src">Satz: Tatoeba ${esc(cur.src)}, CC BY 2.0 FR</p>`:''}`;
}

// Alle sechs Formen, die gefragte hervorgehoben.
function verbTable(v){
  const inf=v.t==='verb'?v.a:v.v,verb=(getActiveSet().verbs||{})[inf];
  if(!verb)return'';
  // Im Satz steht das Pronomen vor der Lücke („me ___“), in der Tabelle dabei.
  const it=v.t==='verb'?v.p:verb.f.findIndex(f=>f.split(' ').pop()===v.b.toLowerCase());
  // „me levanto“ zeigt die Person selbst, „yo“ davor wäre zu viel.
  const self=/se$/.test(inf);
  const row=i=>`<li${i===it?' class="is-it"':''}>${self?'':`<span>${PERSONS[i][0]}</span> `}<b>${esc(verb.f[i])}</b></li>`;
  return`<ul class="forms${self?' is-self':''}" aria-label="${esc(inf)}, Gegenwart"${langAttr('a')}>${[0,3,1,4,2,5].filter(i=>verb.f[i]).map(row).join('')}</ul>`;
}

// Fürs Rundenende: Aufgabe und Lösung nebeneinander.
function taskPair(v){
  return v.t==='verb'?[`${v.a}, ${PERSONS[v.p][0]}`,v.b]:[v.a.replace('___','…'),v.b];
}

function optionButtons(){
  const longest=Math.max(...options.map(o=>o.length));
  const cls=longest>20?' is-1':options.length===3&&longest<=9?' is-3':'';
  return`<div class="p-grid${cls}"${langAttr('b')}>${options.map((o,i)=>`<button type="button" class="p-btn" onclick="pickOption(${i})">${esc(o)}</button>`).join('')}</div>`;
}

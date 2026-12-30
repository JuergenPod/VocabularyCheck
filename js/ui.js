// Rendern: Startseite, Runde, Übersicht, Einstellungen, Dark Mode, Konfetti.
// Aus index.html ausgelagert — kein Build-Schritt, Reihenfolge siehe dort.

// Icons liegen als <symbol> in index.html (Lucide, ISC-Lizenz).
function icon(name){return`<svg class="icon" aria-hidden="true"><use href="#i-${name}"></use></svg>`;}
const words=(n,set)=>`${n} ${isTraining(set)?(n===1?'Aufgabe':'Aufgaben'):n===1?'Wort':'Wörter'}`;
const newWords=n=>`${n} ${isTraining()?(n===1?'neue Aufgabe':'neue Aufgaben'):n===1?'neues Wort':'neue Wörter'}`;
const inDays=n=>n<=1?'morgen':`in ${n} Tagen`;

// ═══════════════════════════════════════════════════════════
// RENDER
// Zwei Ansichten, body[data-view]: „home“ zum Auswählen, „quiz“ zum Üben.
// Während einer Runde steht nichts anderes auf dem Schirm.
// ═══════════════════════════════════════════════════════════
function render(){
  const home=phase==='start',was=document.body.dataset.view;
  document.body.dataset.view=home?'home':'quiz';
  applySubject(getActiveSet());
  document.getElementById('pbName').textContent=activeProfile||'Profil';
  if(home)renderHome();else renderQuizView();
  renderActionBar();
  if(was&&was!==document.body.dataset.view&&typeof scrollTo==='function')scrollTo(0,0);
  // Enter führt immer weiter: Feld bei der Frage, „Weiter“ bei der Auflösung.
  const target=document.getElementById(phase==='question'?'ai':phase==='proposals'?'quizCard':home?'':'nextBtn');
  if(target&&!openSheets.length){
    target.focus({preventScroll:true});
    if(phase==='question'&&typed&&target.setSelectionRange)target.setSelectionRange(typed.length,typed.length);
  }
}

function renderAll(){render();updateTodayChip();}

// ═══════════════════════════════════════════════════════════
// FACH-AKZENT
// Die Akzentfarbe kommt vom Fach, nicht von der App. Abgeleitet wird
// sie aus langA bzw. dem subject des Lern-Moduls; alles Unbekannte
// (z.B. ein per CSV importiertes Set) bleibt auf dem neutralen Default.
// ═══════════════════════════════════════════════════════════
const SUBJECT_KEYS=['spanisch','latein','deutsch','biologie'];
const SUBJECT_SIGN={spanisch:'ñ',latein:'æ',deutsch:'ß'};
const LANG_CODE={spanisch:'es',latein:'la',deutsch:'de',englisch:'en',französisch:'fr',italienisch:'it'};
function subjectKey(name){
  const k=String(name||'').trim().toLowerCase();
  return SUBJECT_KEYS.includes(k)?k:'';
}
function applySubject(set){
  const s=subjectKey(set&&set.langA);
  if(s)document.body.dataset.subject=s;
  else delete document.body.dataset.subject;
}
function subjectAttr(name){return` data-subject="${subjectKey(name)||'neutral'}"`;}
function emblem(subject,name){
  const s=subjectKey(subject);
  return`<span class="emblem" aria-hidden="true">${s==='biologie'?icon('leaf'):SUBJECT_SIGN[s]||esc(String(name).trim().charAt(0).toUpperCase())}</span>`;
}
// lang="es" lässt Vorlesen und Silbentrennung die richtige Sprache nehmen.
function langAttr(side){
  const set=getActiveSet(),code=LANG_CODE[String(side==='a'?set.langA:set.langB).toLowerCase()];
  return code?` lang="${code}"`:'';
}
function dirLabel(set,dir){return dir==='a-b'?`${set.langA} → ${set.langB}`:`${set.langB} → ${set.langA}`;}

// ═══════════════════════════════════════════════════════════
// STARTSEITE
// ═══════════════════════════════════════════════════════════
function renderHome(){keepFocus(()=>{renderToday();renderTiles();updateHistoryDisplay();renderUnitOverview();});}

// Neu gezeichnet heißt: der gerade benutzte Knopf ist weg. Ohne das finge
// die Bedienung per Tastatur nach jedem Druck wieder ganz oben an.
function keepFocus(draw){
  const a=document.activeElement,fn=a&&a.getAttribute&&a.getAttribute('onclick');
  draw();
  if(!fn||a.isConnected)return;
  const same=[...document.querySelectorAll('button')].find(b=>b.getAttribute('onclick')===fn);
  if(same)same.focus({preventScroll:true});
}

function dirButtons(set,active,fn){
  return`<div class="seg" role="group" aria-label="Richtung">${['a-b','b-a'].map(d=>
    `<button type="button" class="seg-btn" aria-pressed="${d===active}" onclick="${fn}('${d}')">${esc(dirLabel(set,d))}</button>`).join('')}</div>`;
}

// „Für heute fertig“ stimmt nicht, solange anderswo etwas fällig ist. Dann gilt
// der Satz nur für die gewählten Einheiten.
function readyText(){
  if(dueElsewhere()===null)return'Für heute fertig.';
  const on=getAllUnits().filter(u=>activeUnits.has(u));
  return on.length===1?`${esc(unitLabel(on[0]))} ist für heute fertig.`:'Die gewählten Einheiten sind für heute fertig.';
}

// Ohne Anzahl: „271 fällig“ schreckt ab, eine Runde ist zu schaffen. Ohne
// Einheit: Die Runde mischt alle.
const REVIEW_LABEL='<span>1 Runde wiederholen <small>Fälliges aus allen Einheiten</small></span>';

// Steht das Wiederholen schon auf dem großen Knopf, bleibt hier nur das freie Üben.
function secondStart(){
  if(onlyReviewLeft())return'<button type="button" class="link-btn anyway" onclick="startQuiz()">Trotzdem üben</button>';
  return dueElsewhere()===null?'':`<button type="button" class="elsewhere" onclick="startReview()">${icon('refresh-cw')}${REVIEW_LABEL}</button>`;
}

function renderToday(){
  const el=document.getElementById('todayCard');
  if(!el)return;
  const set=getActiveSet(),s=lapSize(),units=getAllUnits(),all=units.every(u=>activeUnits.has(u));
  const on=units.filter(u=>activeUnits.has(u));
  const plan=s.due&&s.fresh?`<strong>${words(s.due)} zum Wiederholen</strong>, ${s.fresh} neue`
    :s.due?`<strong>${words(s.due)} zum Wiederholen</strong>`
    :s.fresh?`<strong>${newWords(s.fresh)}</strong>`
    :s.total?`<strong>${readyText()}</strong> ${words(s.nextCount)} zum Wiederholen ${inDays(s.nextIn)}.`:'';
  const name=set.unitName||'Einheit';
  const chosen=all?'alle':on.join(', ');
  el.innerHTML=`<div class="today-head">${emblem(set.langA,set.name)}
<div><h1>${esc(set.name)}</h1><p class="muted">${s.learned} von ${s.total} ${isTraining(set)?'Aufgaben':'Wörtern'} gelernt</p></div></div>
<div class="prog-bg"><div class="prog-fill" style="width:${s.total?s.learned/s.total*100:0}%"></div></div>
<p class="plan">${plan}</p>
${secondStart()}
${isTraining(set)?areaButtons():dirButtons(set,mode,'setMode')}
<button type="button" class="fold" aria-expanded="${unitPanelOpen}" onclick="toggleUnitPanel()"><span>${esc(name)}: ${esc(chosen)}</span>${icon('chevron-down')}</button>
${unitPanelOpen?`<div class="unit-chips" role="group" aria-label="${esc(name)} auswählen">
<button type="button" class="uchip" aria-pressed="${all}" onclick="selectAllUnits()">Alle</button>${units.map((u,i)=>
  `<button type="button" class="uchip" aria-pressed="${!all&&activeUnits.has(u)}" aria-label="${esc(name)} ${esc(u)}" onclick="toggleUnit(getAllUnits()[${i}])">${esc(u)}</button>`).join('')}
</div>`:''}`;
}

// Vokabelsets und Lernmodule nebeneinander: ein Set auswählen lädt es oben,
// ein Modul öffnet sich gleich.
function renderTiles(){
  const el=document.getElementById('tiles');
  if(!el)return;
  const tile=(subject,name,sub,attrs,old)=>`<li><button type="button" class="tile${old?' is-old':''}"${subjectAttr(subject)} ${attrs}>${emblem(subject,name)}<span class="tile-name">${esc(name)}</span><span class="tile-sub">${sub}</span></button></li>`;
  const sets=getAllSets().map((set,i)=>{
    const s=setSummary(set.id);
    const sub=!s.learned?`${words(s.total,set)}, noch neu`:s.due?'Wiederholung offen':`${s.learned} von ${s.total} gelernt`;
    return tile(set.langA,set.name,set.old?`Alte Liste, ${sub}`:sub,`aria-pressed="${set.id===activeSetId}" onclick="chooseSet(getAllSets()[${i}].id)"`,set.old);
  });
  const mods=getAllLearnModules().map((m,i)=>tile(m.subject,m.name,`${m.flashcards.length} Karten, ${m.quiz.length} Fragen`,`onclick="showLearn(getAllLearnModules()[${i}].id)"`));
  el.innerHTML=[...sets,...mods].join('');
}
function chooseSet(id){
  switchSet(id);
  if(typeof scrollTo==='function')scrollTo(0,0);
}

// ═══════════════════════════════════════════════════════════
// RUNDE
// ═══════════════════════════════════════════════════════════
function renderQuizView(){
  const pct=phase==='complete'?100:Math.round(lapProgress()*100);
  document.getElementById('qFill').style.width=pct+'%';
  document.getElementById('qBar').setAttribute('aria-valuenow',String(pct));
  document.getElementById('qStreak').textContent=streak;
  const card=document.getElementById('quizCard');
  card.dataset.result=phase==='ok'?(result.ok||result.found?'ok':'no'):phase==='proposals'?'no':'';
  card.innerHTML=phase==='question'?renderQ():phase==='proposals'?renderProps():phase==='ok'?renderReveal():renderComplete();
  card.scrollTop=0;
}

// „interesse / interest“: umbrechen darf es nur nach dem Schrägstrich.
function wordHtml(s){return esc(s).replace(/ \//g,'\u00a0/');}

// „die Naturwissenschaften“ in 44 px sprengt ein Telefon.
function wordSize(s){
  const longest=Math.max(...s.split(/\s+/).map(w=>w.length));
  return s.length>40||longest>17?' is-xs':s.length>20||longest>11?' is-s':'';
}

function qHead(){
  const need=doneSet.has(cur.id)?0:HITS,got=counts[cur.id]||0,p=getPrompt(cur);
  const kind={'adj.':'Adjektiv','adv.':'Adverb'}[cur.g];
  return`<div class="q-meta"><span>${esc(unitLabel(cur.u))}</span>${kind?`<span>${kind}</span>`:''}
<span class="q-state">${need?(got?'Neu, einmal gewusst':'Neu'):'Wiederholung'}</span></div>
<div class="q-word${wordSize(p)}"${langAttr(mode==='a-b'?'a':'b')}>${wordHtml(p)}</div>`;
}

function renderQ(){
  if(cur.t)return renderTask();
  const set=getActiveSet(),ab=mode==='a-b';
  const free=ab?set.stripArticlesOnB:set.stripArticlesOnA;
  const noun=Answer.wordKind(cur.b)==='noun',into=`Auf ${esc(ab?set.langB:set.langA)}`;
  const hint=!ab&&set.grammarOnA?`${into}. Grundform genügt.`:!noun?`${into}.`:free?`${into}. Artikel darf fehlen.`:`${into}, mit Artikel.`;
  // Nur in dieser Richtung: der Satz ist in der Fremdsprache und verriete sonst die Lösung.
  const help=ab&&cur.ex&&isAmbiguous(cur)?`<p class="q-ex"${langAttr('a')}>${esc(cur.ex)}</p>`:'';
  return qHead()+help
    +(askNote?`<div class="note" id="askNote" role="status">${esc(askNote)}</div>`:'')
    +`<div class="q-foot"><p>${askNote?'':hint}</p><button type="button" class="link-btn" onclick="giveUp()">Weiß ich nicht</button></div>`;
}

function renderProps(){
  return qHead()+`<p class="q-sub">${result.given?`„${esc(result.given)}“ stimmt nicht. `:''}Welche Antwort ist richtig?</p>`;
}

// Auflösung: Frage und Lösung stehen zusammen, darunter alles, was beim
// Merken hilft. Sie bleibt stehen, bis jemand auf „Weiter“ tippt.
function renderReveal(){
  if(cur.t)return renderTaskReveal();
  const r=result,c=getCorrect(cur),p=getPrompt(cur),ab=mode==='a-b';
  const title={learned:'Richtig, gelernt!',again:'Richtig!',reviewed:'Richtig!',second:'Richtig im zweiten Versuch'}[r.kind]
    ||(r.found?'Richtig gewählt':'Leider falsch');
  const said=[r.given,r.kind==='wrong'&&!r.found?r.chosen:''].filter(Boolean);
  return`<div class="verdict">${icon(r.ok||r.found?'check':'x')}${title}</div>
<div class="q-word${wordSize(p)}"${langAttr(ab?'a':'b')}>${wordHtml(p)}</div>
<div class="q-sol${wordSize(c)}"${langAttr(ab?'b':'a')}>${wordHtml(c)}</div>
${said.length?`<p class="said">Du: <span>${said.map(esc).join('</span>, dann <span>')}</span></p>`:''}
<p class="q-sub">${nextTime(r)}</p>
${renderExtraInfo(cur)}`;
}

function nextTime(r){
  const it=cur.t?'Die Aufgabe':'Das Wort';
  if(r.kind==='second')return`Zählt noch nicht. ${it} kommt in dieser Runde noch einmal.`;
  if(r.kind==='wrong')return`${it} kommt in dieser Runde noch einmal.`;
  if(r.kind==='again')return`Noch einmal richtig, dann ist ${cur.t?'sie':'es'} gelernt.`;
  const s=Plan.summary({vocab:[cur],done:doneSet,sched,now:Plan.nowMin()});
  return`Kommt ${inDays(s.nextIn)} wieder.`;
}

// Zusatzinfos aus dem Buch. Sie werden nicht abgefragt.
const G_LABEL={'adj.':'Adjektiv','adv.':'Adverb','irr.':'unregelmäßig'};
const REF_LABEL={'→':'Siehe','≠':'Gegenteil','=':'Gleich','engl.':'Englisch'};
function renderExtraInfo(v){
  const lang=langAttr('a'),rows=[];
  const add=(label,text,attr='')=>{if(text)rows.push(`<div><dt>${label}</dt><dd${attr}>${esc(text)}</dd></div>`);};
  add('Beispiel',v.ex,lang);
  add('Formen',v.forms,lang);
  if(v.g)add('Grammatik',G_LABEL[v.g]||`Vokalwechsel ${v.g}`);
  (v.ref?v.ref.split(/, (?=[→≠=]|engl\.)/):[]).forEach(r=>{
    const m=/^(→|≠|=|engl\.)\s*(.+)$/.exec(r);
    if(m)add(REF_LABEL[m[1]],m[2],m[1]==='engl.'?' lang="en"':lang);
  });
  add('Verwandt',v.rel,lang);
  add('Fremdwörter',v.loan);
  add('Hinweis',v.note);
  return rows.length?`<dl class="info">${rows.join('')}</dl>`:'';
}

function renderComplete(){
  const l=lap||{right:0,learned:0,reviewed:0,hard:[],units:[],since:0};
  const done=[l.learned?`${newWords(l.learned)} gelernt`:'',l.reviewed?`${l.reviewed} wiederholt`:''].filter(Boolean).join(', ');
  const s=lapSize(),sec=Math.round((sesTimerSnapshot()-l.since)/1000);
  const more=reviewing&&s.due?'Es ist noch etwas zu wiederholen.':s.due||s.fresh?`Noch ${[s.due?`${s.due} zum Wiederholen`:'',s.fresh?`${s.fresh} neue`:''].filter(Boolean).join(' und ')}.`
    :s.nextIn?`${reviewing?'Mehr ist heute nicht fällig.':readyText()} ${words(s.nextCount)} zum Wiederholen ${inDays(s.nextIn)}.`:'';
  return`<h2 class="end-title">${l.hard.length||!l.right?'Runde geschafft':'Runde ohne Fehler!'}</h2>
${l.units.length?`<p class="end-unit">${icon('check')}${esc(l.units.map(unitLabel).join(', '))} komplett gelernt</p>`:''}
<p>${done||'Bis zum nächsten Mal!'}${done?'.':''} ${more}</p>
<dl class="end-stats"><div><dt>Richtig</dt><dd>${l.right}</dd></div><div><dt>Streak</dt><dd>${streak}</dd></div><div><dt>Zeit</dt><dd>${fmtDur(sec)}</dd></div></dl>
${l.hard.length?`<h3>Schau sie dir noch einmal an</h3>
<ul class="hard">${l.hard.map(v=>v.t?taskPair(v):[v.a,v.b]).map(([a,b])=>`<li><span${langAttr('a')}>${esc(a)}</span><span${langAttr('b')}>${esc(b)}</span></li>`).join('')}</ul>`:''}`;
}

// ═══════════════════════════════════════════════════════════
// AKTIONSLEISTE
// Auf einem iPhone erreicht der Daumen die Bildschirmmitte nicht.
// Deshalb liegt jede Eingabe hier unten.
// ═══════════════════════════════════════════════════════════
function renderActionBar(){
  const bar=document.getElementById('actionBar');
  bar.innerHTML=`<div class="action-inner">${actionBarContent()}</div>`;
  // Auf der Startseite schwebt die Leiste, der Inhalt braucht unten Platz.
  document.documentElement.style.setProperty('--bar-h',(bar.offsetHeight||0)+'px');
}

function actionBarContent(){
  const main=(label,fn,id='')=>`<button type="button" class="btn btn-primary btn-wide"${id?` id="${id}"`:''} onclick="${fn}()">${label}</button>`;
  if(phase==='start'){
    if(onlyReviewLeft())return main(REVIEW_LABEL,'startReview');
    const s=lapSize();
    return main(s.size?`Runde starten: ${words(s.size)}`:'Trotzdem üben','startQuiz');
  }
  if(phase==='complete'){
    const s=lapSize();
    return s.size?`<div class="action-row"><button type="button" class="btn btn-outline" onclick="quitQuiz()">Fertig</button><button type="button" class="btn btn-primary" id="nextBtn" onclick="startQuiz()">Nächste Runde</button></div>`
      :main('Fertig','quitQuiz','nextBtn');
  }
  if(phase==='ok')return main('Weiter','nextWord','nextBtn');
  if(phase==='proposals'){
    const lang=langAttr(getAnswerSide());
    return`<div class="p-grid"${lang}>${proposals.map((p,i)=>`<button type="button" class="p-btn" onclick="pickProposal(${i})">${esc(p)}</button>`).join('')}</div>`;
  }
  if(cur.t==='quiz')return optionButtons();
  const set=getActiveSet(),specials=getSpecialChars();
  // Ein Tipp auf ein Sonderzeichen darf die Tastatur nicht zuklappen.
  const keys=specials.length?`<div class="keys" role="group" aria-label="Sonderzeichen" onmousedown="event.preventDefault()">${
    specials.map(c=>`<button type="button" class="key" onclick="insertChar('${c}')">${c}</button>`).join('')}</div>`:'';
  return keys+`<form class="ans-form" onsubmit="event.preventDefault();doSubmit()">
<input id="ai" class="field" type="text" aria-label="Antwort auf ${esc(mode==='a-b'?set.langB:set.langA)}"${askNote?' aria-describedby="askNote"':''}${langAttr(getAnswerSide())} value="${esc(typed)}"
  placeholder="Deine Antwort" enterkeyhint="go" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false">
<button type="submit" class="btn btn-primary">Prüfen</button>
</form>`;
}

// iOS schiebt die Tastatur über die Seite, ohne sie zu verkleinern. Die Runde
// richtet sich deshalb nach dem sichtbaren Ausschnitt, sonst liegt das
// gefragte Wort oder das Eingabefeld hinter der Tastatur.
function trackViewport(){
  const vv=window.visualViewport;
  if(!vv)return;
  const set=()=>{
    if(vv.scale>1.01)return;                 // herangezoomt: nichts verschieben
    const st=document.documentElement.style;
    st.setProperty('--vvh',vv.height+'px');
    st.setProperty('--vv-top',vv.offsetTop+'px');
    document.body.classList.toggle('kb',innerHeight-vv.height>120);
  };
  vv.addEventListener('resize',set);vv.addEventListener('scroll',set);
  set();
}

// ═══════════════════════════════════════════════════════════
// SHEETS  (Einstellungen, Bestenliste, Lernmodul …)
// Hintergrund wird stillgelegt, Escape schließt, der Fokus kehrt zurück.
// ═══════════════════════════════════════════════════════════
const openSheets=[];
function openSheet(id,focusId){
  const o=document.getElementById(id);
  if(!openSheets.some(x=>x.id===id))openSheets.push({id,back:document.activeElement});
  o.style.display='flex';
  setBackground(true);
  const f=(focusId&&document.getElementById(focusId))||o.querySelector('.overlay-inner');
  if(f)f.focus({preventScroll:true});
}
function closeSheet(id){
  const i=openSheets.findIndex(x=>x.id===id);
  document.getElementById(id).style.display='none';
  if(i<0)return;
  const[{back}]=openSheets.splice(i,1);
  if(openSheets.length)return;
  setBackground(false);
  if(back&&back.isConnected&&back.focus)back.focus({preventScroll:true});
}
function setBackground(off){['pBar','app'].forEach(id=>{document.getElementById(id).inert=off;});}

function onEscape(){
  const top=openSheets[openSheets.length-1];
  if(!top){closeMenu();return;}
  const close={settingsOverlay:hideSettings,importOverlay:closeImport,leaderboardOverlay:hideLeaderboard,learnOverlay:hideLearn,syncSettingsOverlay:hideSyncSettings}[top.id];
  if(close)close();                          // die Profilwahl hat kein Zurück
}

// ═══════════════════════════════════════════════════════════
// EINSTELLUNGEN
// ═══════════════════════════════════════════════════════════
function showSettings(){
  closeMenu();
  renderSettings();
  openSheet('settingsOverlay');
}
function hideSettings(){closeSheet('settingsOverlay');}
function renderSettings(){
  const dark=document.body.classList.contains('dark'),set=getActiveSet();
  const row=(ic,label,fn,sub='',cls='')=>`<li><button type="button" class="row${cls}" onclick="${fn}()">${icon(ic)}<span>${label}${sub?`<small>${sub}</small>`:''}</span></button></li>`;
  document.getElementById('settingsList').innerHTML=`
<ul class="rows">
<li><button type="button" class="row" role="switch" aria-checked="${dark}" onclick="toggleDarkMode()">${icon(dark?'moon':'sun')}<span>Dunkles Design</span><i class="switch" aria-hidden="true"></i></button></li>
${row(ghToken?'cloud':'cloud-off','GitHub-Sync','showSyncSettings',ghToken?'eingerichtet':'nicht eingerichtet: Spielstand bleibt auf diesem Gerät')}
</ul>
<h3>Vokabeln</h3>
<ul class="rows">
${row('plus','Eigene Vokabeln laden','openImport','aus einer CSV-Datei')}
${isTraining(set)?'':row('download','Gelernte Wörter exportieren','exportDone',`aus „${esc(set.name)}“, als CSV-Datei`)}
</ul>
<h3>Spielstand von ${esc(activeProfile)}</h3>
<ul class="rows">
${row('save','In Datei sichern','saveProfileToFile')}
${row('folder-open','Aus Datei laden','loadProfileFromFile')}
${row('rotate-ccw','Dieses Set zurücksetzen','resetProgress',`löscht den Fortschritt in „${esc(set.name)}“`,' danger')}
${row('trash-2','Alles zurücksetzen','resetAllProgress','löscht den Fortschritt in allen Sets',' danger')}
</ul>`;
}

// ═══════════════════════════════════════════════════════════
// ÜBERSICHT: alle Profile, alle Einheiten
// ═══════════════════════════════════════════════════════════
function checkUnitCompletion(entry){
  const complete=completedUnits(getActiveSet(),doneSet),d=new Date();
  const fresh=unitsOf(entry).filter(u=>!unitCompletions[u]&&complete.includes(u));
  if(!fresh.length)return;
  fresh.forEach(u=>{unitCompletions[u]=String(d.getDate()).padStart(2,'0')+'.'+String(d.getMonth()+1).padStart(2,'0')+'.'+String(d.getFullYear()).slice(2);});
  if(lap)lap.units.push(...fresh);
  save();
}

let overviewOpen=false;
let overviewDir='a-b';

function toggleOverview(){
  overviewOpen=!overviewOpen;
  overviewDir=mode;
  document.getElementById('overviewPanel').style.display=overviewOpen?'block':'none';
  document.getElementById('overviewBtn').setAttribute('aria-expanded',String(overviewOpen));
  renderUnitOverview();
}
function setOverviewDir(dir){overviewDir=dir;keepFocus(renderUnitOverview);}

function renderUnitOverview(){
  const panel=document.getElementById('overviewPanel');
  if(!panel||!overviewOpen)return;
  const set=getActiveSet(),units=getAllUnits();
  const pData=profiles.filter(Boolean).map(name=>{
    let done=new Set(),uc={};
    try{
      done=new Set(JSON.parse(localStorage.getItem(`${name}:${activeSetId}:${overviewDir}:d`)||'[]'));
      uc=JSON.parse(localStorage.getItem(`${name}:${activeSetId}:${overviewDir}:uc`)||'{}');
      completedUnits(set,done).forEach(u=>{if(!uc[u])uc[u]='—';});
    }catch(e){}
    return{name,done,uc};
  });
  const count=(list,done)=>list.filter(v=>done.has(v.id)).length;
  const me=p=>p.name===activeProfile?' class="me"':'';
  const cell=(p,u,list)=>{
    const n=count(list,p.done),date=p.uc[u];
    if(date)return`<td class="ov-done">${icon('check')}<small>${date==='—'?'gelernt':esc(date)}</small></td>`;
    if(!n)return'<td class="ov-none">0</td>';
    return`<td><div class="prog-bg"><div class="prog-fill" style="width:${n/list.length*100}%"></div></div><small>${n} von ${list.length}</small></td>`;
  };
  panel.innerHTML=(isTraining(set)?'':dirButtons(set,overviewDir,'setOverviewDir'))+(pData.length?`<div class="ov-wrap" tabindex="0" role="region" aria-label="Übersicht">
<table class="ov"><thead><tr><th scope="col">${esc(set.unitName||'Einheit')}</th>${pData.map(p=>`<th scope="col"${me(p)}>${esc(p.name)}</th>`).join('')}</tr></thead>
<tbody>${units.map(u=>{
    const list=set.vocab.filter(v=>unitsOf(v).includes(u));
    return`<tr><th scope="row">${esc(u)}<small>${words(list.length)}</small></th>${pData.map(p=>cell(p,u,list)).join('')}</tr>`;
  }).join('')}</tbody>
<tfoot><tr><th scope="row">Gesamt</th>${pData.map(p=>`<td>${count(set.vocab,p.done)} von ${set.vocab.length}</td>`).join('')}</tr></tfoot></table></div>`
    :'<p class="empty">Noch keine Profile vorhanden.</p>');
}

// ═══════════════════════════════════════════════════════════
// DARK MODE
// ═══════════════════════════════════════════════════════════
function toggleDarkMode(){
  const dark=!document.body.classList.contains('dark');
  applyDarkMode(dark);
  localStorage.setItem('sq_darkmode',dark?'1':'0');
  const sw=document.querySelector('#settingsList [role=switch]');
  if(sw){sw.setAttribute('aria-checked',String(dark));sw.querySelector('use').setAttribute('href',dark?'#i-moon':'#i-sun');}
}
function applyDarkMode(dark){
  document.body.classList.toggle('dark',dark);
  // Statusleiste des Telefons: die Wahl in der App geht vor der des Geräts.
  document.querySelectorAll('meta[name="theme-color"]').forEach(m=>m.setAttribute('content',dark?'#101625':'#F2F4F8'));
}
function loadDarkMode(){
  const saved=localStorage.getItem('sq_darkmode');
  if(saved==='1'||saved==='0'){applyDarkMode(saved==='1');return;}
  // Noch nie umgeschaltet: dem Geraet folgen. Abends am iPhone ist das
  // fast immer Dark, und die erste Antwort der App soll nicht blenden.
  let prefersDark=false;
  try{prefersDark=typeof matchMedia==='function'&&matchMedia('(prefers-color-scheme: dark)').matches;}catch(e){}
  applyDarkMode(prefersDark);
}

// ═══════════════════════════════════════════════════════════
// STREAK MILESTONE ANIMATION
// ═══════════════════════════════════════════════════════════
const MILESTONES=[
  [10, '🔥',  'Streak!',           'Heiß! Weiter so!'],
  [15, '🔥🔥', '15er Streak!',     'Richtig in Fahrt!'],
  [20, '⚡',   '20er Streak!',     'Unaufhaltbar!'],
  [25, '🌟',   '25er Streak!',     'Absolute Legende!'],
  [30, '🏆',   '30er Streak!',     'STREAKMONSTER!'],
  [40, '💎',   '40er Streak!',     'Überirdisch! 🛸'],
  [50, '🚀',   '50er MEGA-Streak!','Bist du ein Bot?! 🤖'],
];

function getMilestoneData(n){
  const entry=[...MILESTONES].reverse().find(([t])=>n>=t);
  if(!entry)return null;
  const[,fire,label,sub]=entry;
  return{fire, label: n===entry[0]?label:`${n}er ${label.replace(/^\d+er /,'')}`, sub};
}

function checkStreakMilestone(s){
  if(s>=10&&s%5===0)triggerMilestone(s);
}

let _msTimer=null;
let _confettiRaf=null;

function triggerMilestone(n){
  const data=getMilestoneData(n);
  if(!data)return;
  document.getElementById('msFire').textContent=data.fire;
  document.getElementById('msNum').textContent=n;
  document.getElementById('msLabel').textContent=data.label;
  document.getElementById('msSub').textContent=data.sub;
  const banner=document.getElementById('milestoneBanner');
  banner.classList.remove('ms-hide');
  // force reflow so transition fires
  void banner.offsetWidth;
  banner.classList.add('ms-show');
  if(_msTimer)clearTimeout(_msTimer);
  _msTimer=setTimeout(()=>{
    banner.classList.remove('ms-show');
    banner.classList.add('ms-hide');
  },2600);
  // Konfetti ist reine Bewegung: wer sie abgeschaltet hat, sieht nur das Banner.
  let calm=false;
  try{calm=matchMedia('(prefers-reduced-motion: reduce)').matches;}catch(e){}
  if(!calm)launchConfetti(n);
}

function launchConfetti(intensity){
  const canvas=document.getElementById('confettiCanvas');
  const ctx=canvas.getContext('2d');
  canvas.width=window.innerWidth;
  canvas.height=window.innerHeight;
  canvas.classList.add('active');
  const count=Math.min(70+intensity*2,200);
  const colors=['#ffd700','#ff6b6b','#4ecdc4','#45b7d1','#a29bfe','#fd79a8','#ff8c00','#55efc4'];
  const particles=Array.from({length:count},()=>({
    x:Math.random()*canvas.width,
    y:Math.random()*canvas.height*0.4-20,
    r:Math.random()*5+2.5,
    c:colors[Math.floor(Math.random()*colors.length)],
    vx:(Math.random()-0.5)*5,
    vy:Math.random()*3+1.5,
    va:(Math.random()-0.5)*.18,
    angle:Math.random()*Math.PI*2,
    shape:Math.random()<.55?'rect':'circle',
    w:Math.random()*8+4,
    h:Math.random()*4+2
  }));
  let frame=0;const maxFrames=110;
  function draw(){
    ctx.clearRect(0,0,canvas.width,canvas.height);
    particles.forEach(p=>{
      p.x+=p.vx;p.y+=p.vy;p.angle+=p.va;p.vy+=0.12;
      const alpha=Math.max(0,1-frame/maxFrames*1.1);
      ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.angle);
      ctx.fillStyle=p.c;ctx.globalAlpha=alpha;
      if(p.shape==='rect'){ctx.fillRect(-p.w/2,-p.h/2,p.w,p.h);}
      else{ctx.beginPath();ctx.arc(0,0,p.r,0,Math.PI*2);ctx.fill();}
      ctx.restore();
    });
    frame++;
    if(frame<maxFrames){_confettiRaf=requestAnimationFrame(draw);}
    else{canvas.classList.remove('active');ctx.clearRect(0,0,canvas.width,canvas.height);}
  }
  if(_confettiRaf)cancelAnimationFrame(_confettiRaf);
  draw();
}


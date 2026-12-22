// Lern-Module: Karteikarten, Quiz, Textanalyse, offene Fragen.
// Aus index.html ausgelagert — kein Build-Schritt, Reihenfolge siehe dort.

// ═══════════════════════════════════════════════════════════
// LEARN MODULE  (flashcards + quiz + text analysis)
// ═══════════════════════════════════════════════════════════
function getAllLearnModules(){return window.LEARN_REGISTRY||[];}

function learnKey(moduleId,kind,itemId){
  // {profile}:learn:{moduleId}:{fc|q|t}:{itemId}
  return `${activeProfile}:learn:${moduleId}:${kind}:${itemId}`;
}

function getLearnStat(moduleId,kind,itemId){
  try{return JSON.parse(localStorage.getItem(learnKey(moduleId,kind,itemId))||'{}');}
  catch(e){return{};}
}

function setLearnStat(moduleId,kind,itemId,stat){
  localStorage.setItem(learnKey(moduleId,kind,itemId),JSON.stringify(stat));
  localStorage.setItem(`${activeProfile}:mtime`,new Date().toISOString());
  if(typeof schedulePush==='function')schedulePush();
}

let learnState=null;

function showLearn(moduleId){
  closeMenu&&closeMenu();
  const mod=getAllLearnModules().find(m=>m.id===moduleId);
  if(!mod){alert('Lernmodul nicht gefunden: '+moduleId);return;}
  learnState={moduleId,mod,tab:'fc'};
  document.getElementById('learnTitle').textContent=mod.name;
  const tabT=document.getElementById('tabT');
  if(tabT)tabT.style.display=(mod.texts&&mod.texts.length)?'':'none';
  const tabOQ=document.getElementById('tabOQ');
  if(tabOQ)tabOQ.style.display=(mod.openQuestions&&mod.openQuestions.length)?'':'none';
  const ov=document.getElementById('learnOverlay');
  // Das Overlay traegt sein eigenes Fach, ohne die App darunter umzufaerben.
  const subj=typeof subjectKey==='function'?subjectKey(mod.subject):'';
  if(subj)ov.setAttribute('data-subject',subj);else ov.removeAttribute('data-subject');
  switchLearnTab('fc');
  openSheet('learnOverlay');
}

function hideLearn(){
  closeSheet('learnOverlay');
  learnState=null;
}

function switchLearnTab(tab){
  if(!learnState)return;
  learnState.tab=tab;
  document.querySelectorAll('.learn-tab').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===tab)));
  if(tab==='fc')renderFlashcardStart();
  else if(tab==='q')renderQuizStart();
  else if(tab==='t')renderTextStart();
  else if(tab==='oq')renderOpenQStart();
}

// ── Flashcards ────────────────────────────────────────────
function renderFlashcardStart(){
  const mod=learnState.mod;
  // Sort: cards with fewer correct-in-a-row first, shuffled within
  const cards=mod.flashcards.map(c=>{
    const s=getLearnStat(mod.id,'fc',c.id);
    return{card:c,streak:s.streak||0,seen:s.seen||0};
  });
  cards.sort((a,b)=>a.streak-b.streak||Math.random()-.5);
  learnState.fc={queue:cards.map(x=>x.card.id),byId:Object.fromEntries(mod.flashcards.map(c=>[c.id,c])),idx:0,flipped:false,sessionOk:0,sessionTotal:0};
  renderFlashcard();
}

function renderFlashcard(){
  const st=learnState.fc;
  const el=document.getElementById('learnContent');
  if(st.idx>=st.queue.length){
    el.innerHTML=`<div class="learn-done"><h3>Alle Karten durch</h3><p>${st.sessionOk} von ${st.sessionTotal} gewusst.</p><button class="qnext" onclick="renderFlashcardStart()">Noch eine Runde</button></div>`;
    return;
  }
  const c=st.byId[st.queue[st.idx]];
  const stat=getLearnStat(learnState.moduleId,'fc',c.id);
  const progressPct=Math.round(st.idx/st.queue.length*100);
  if(!st.flipped){
    el.innerHTML=`
      <div class="learn-stats"><span>Karte ${st.idx+1} von ${st.queue.length}</span><span>${stat.seen?`${stat.seen}-mal gesehen`:'Neu'}</span></div>
      <div class="learn-bar"><div class="learn-bar-fill" style="width:${progressPct}%"></div></div>
      <button type="button" class="fcard" onclick="flipFlashcard()">
        <span class="fcard-front">${esc(c.term)}</span>
        <span class="fcard-hint">Antippen zum Umdrehen</span>
      </button>`;
  }else{
    el.innerHTML=`
      <div class="learn-stats"><span>Karte ${st.idx+1} von ${st.queue.length}</span><span>${stat.seen?`${stat.seen}-mal gesehen`:'Neu'}</span></div>
      <div class="learn-bar"><div class="learn-bar-fill" style="width:${progressPct}%"></div></div>
      <div class="fcard">
        <div class="fcard-back-term">${esc(c.term)}</div>
        <div class="fcard-def">${esc(c.def)}</div>
        ${c.ex?`<div class="fcard-ex">Beispiel: ${esc(c.ex)}</div>`:''}
      </div>
      <div class="learn-btns">
        <button class="learn-btn no" onclick="markFlashcard(false)">${icon('x')}Nicht gewusst</button>
        <button class="learn-btn ok" onclick="markFlashcard(true)">${icon('check')}Gewusst</button>
      </div>`;
  }
}

function flipFlashcard(){
  if(!learnState||!learnState.fc)return;
  learnState.fc.flipped=true;
  renderFlashcard();
}

function markFlashcard(ok){
  const st=learnState.fc;
  const cid=st.queue[st.idx];
  const stat=getLearnStat(learnState.moduleId,'fc',cid);
  stat.seen=(stat.seen||0)+1;
  stat.streak=ok?(stat.streak||0)+1:0;
  stat.lastOk=ok;
  setLearnStat(learnState.moduleId,'fc',cid,stat);
  st.sessionTotal++; if(ok)st.sessionOk++;
  // If wrong: requeue ~4 cards later
  if(!ok){
    const reinsert=Math.min(st.idx+4,st.queue.length);
    st.queue.splice(reinsert,0,cid);
  }
  st.idx++;
  st.flipped=false;
  renderFlashcard();
}

// ── Quiz ──────────────────────────────────────────────────
function renderQuizStart(){
  const mod=learnState.mod;
  // Build queue: items that still have wrong>0 first, then by lowest correct count
  const items=mod.quiz.map(q=>{
    const s=getLearnStat(mod.id,'q',q.id);
    return{item:q,correct:s.correct||0,wrong:s.wrong||0};
  });
  items.sort((a,b)=>(b.wrong-a.wrong)||(a.correct-b.correct)||Math.random()-.5);
  learnState.q={queue:items.map(x=>x.item.id),byId:Object.fromEntries(mod.quiz.map(q=>[q.id,q])),idx:0,sessionOk:0,sessionWrong:0,picked:null,order:null};
  renderQuiz();
}

function renderQuiz(){
  const st=learnState.q;
  const el=document.getElementById('learnContent');
  if(st.idx>=st.queue.length){
    el.innerHTML=`<div class="learn-done"><h3>Quiz geschafft</h3><p>${st.sessionOk} richtig, ${st.sessionWrong} falsch.</p><button class="qnext" onclick="renderQuizStart()">Noch eine Runde</button></div>`;
    return;
  }
  const q=st.byId[st.queue[st.idx]];
  const stat=getLearnStat(learnState.moduleId,'q',q.id);
  const progressPct=Math.round(st.idx/st.queue.length*100);
  if(!st.order||st.order.qid!==q.id){
    // Shuffle options and remember mapping
    const idxs=shuffle(q.opts.map((_,i)=>i));
    st.order={qid:q.id,idxs};
  }
  const picked=st.picked;
  let html=`
    <div class="learn-stats"><span>Frage ${st.idx+1} von ${st.queue.length}</span><span>${stat.correct||0} richtig, ${stat.wrong||0} falsch</span></div>
    <div class="learn-bar"><div class="learn-bar-fill" style="width:${progressPct}%"></div></div>
    <div class="tquestion">${esc(q.q)}</div>`;
  st.order.idxs.forEach((origIdx,displayIdx)=>{
    let cls='qopt';
    let disabled='';
    if(picked!==null){
      disabled='disabled';
      if(origIdx===q.correct)cls+=' '+(picked===origIdx?'sel-ok':'reveal-ok');
      else if(origIdx===picked)cls+=' sel-no';
    }
    html+=`<button class="${cls}" ${disabled} onclick="pickQuiz(${origIdx})">${esc(q.opts[origIdx])}</button>`;
  });
  if(picked!==null){
    const ok=picked===q.correct;
    html+=`<div class="qexpl ${ok?'ok':'no'}"><b>${icon(ok?'check':'x')}${ok?'Richtig!':'Leider falsch'}</b>${esc(q.expl)}</div>`;
    html+=`<button class="qnext" onclick="nextQuiz()">${st.idx+1>=st.queue.length?'Abschließen':'Weiter'}</button>`;
  }
  el.innerHTML=html;
}

function pickQuiz(origIdx){
  const st=learnState.q;
  if(st.picked!==null)return;
  st.picked=origIdx;
  const q=st.byId[st.queue[st.idx]];
  const stat=getLearnStat(learnState.moduleId,'q',q.id);
  if(origIdx===q.correct){stat.correct=(stat.correct||0)+1;st.sessionOk++;}
  else{stat.wrong=(stat.wrong||0)+1;st.sessionWrong++;
    // Requeue ~3 places later
    const reinsert=Math.min(st.idx+3,st.queue.length);
    st.queue.splice(reinsert,0,q.id);
  }
  setLearnStat(learnState.moduleId,'q',q.id,stat);
  renderQuiz();
}

function nextQuiz(){
  const st=learnState.q;
  st.idx++;
  st.picked=null;
  st.order=null;
  renderQuiz();
}

// ── Text analysis ─────────────────────────────────────────
function renderTextStart(){
  const mod=learnState.mod;
  const items=mod.texts.map(t=>{
    const s=getLearnStat(mod.id,'t',t.id);
    return{item:t,correct:s.correct||0,wrong:s.wrong||0};
  });
  items.sort((a,b)=>(b.wrong-a.wrong)||(a.correct-b.correct)||Math.random()-.5);
  learnState.t={queue:items.map(x=>x.item.id),byId:Object.fromEntries(mod.texts.map(t=>[t.id,t])),idx:0,sessionOk:0,sessionWrong:0,picked:null,order:null};
  renderTextEx();
}

function renderTextEx(){
  const st=learnState.t;
  const el=document.getElementById('learnContent');
  if(st.idx>=st.queue.length){
    el.innerHTML=`<div class="learn-done"><h3>Alle Texte geschafft</h3><p>${st.sessionOk} richtig, ${st.sessionWrong} falsch.</p><button class="qnext" onclick="renderTextStart()">Noch eine Runde</button></div>`;
    return;
  }
  const t=st.byId[st.queue[st.idx]];
  const stat=getLearnStat(learnState.moduleId,'t',t.id);
  const progressPct=Math.round(st.idx/st.queue.length*100);
  if(!st.order||st.order.tid!==t.id){
    const idxs=shuffle(t.choices.map((_,i)=>i));
    st.order={tid:t.id,idxs};
  }
  const picked=st.picked;
  const question=t.kind==='perspektive'?'Welche Erzählperspektive liegt vor?':'Welche Form der Personenrede liegt vor?';
  let html=`
    <div class="learn-stats"><span>Text ${st.idx+1} von ${st.queue.length}</span><span>${stat.correct||0} richtig, ${stat.wrong||0} falsch</span></div>
    <div class="learn-bar"><div class="learn-bar-fill" style="width:${progressPct}%"></div></div>
    <div class="tmeta">${esc(t.author)} · ${t.year}</div>
    <div class="twork">${esc(t.work)}</div>
    <div class="ttext" tabindex="0" role="region" aria-label="Textausschnitt">${esc(t.text)}</div>
    <div class="tquestion">${question}</div>`;
  st.order.idxs.forEach(origIdx=>{
    let cls='qopt';let disabled='';
    if(picked!==null){
      disabled='disabled';
      if(origIdx===t.correct)cls+=' '+(picked===origIdx?'sel-ok':'reveal-ok');
      else if(origIdx===picked)cls+=' sel-no';
    }
    html+=`<button class="${cls}" ${disabled} onclick="pickText(${origIdx})">${esc(t.choices[origIdx])}</button>`;
  });
  if(picked!==null){
    const ok=picked===t.correct;
    html+=`<div class="qexpl ${ok?'ok':'no'}"><b>${icon(ok?'check':'x')}${ok?'Richtig!':'Leider falsch'}</b>${esc(t.expl)}</div>`;
    html+=`<button class="qnext" onclick="nextText()">${st.idx+1>=st.queue.length?'Abschließen':'Weiter'}</button>`;
  }
  el.innerHTML=html;
}

function pickText(origIdx){
  const st=learnState.t;
  if(st.picked!==null)return;
  st.picked=origIdx;
  const t=st.byId[st.queue[st.idx]];
  const stat=getLearnStat(learnState.moduleId,'t',t.id);
  if(origIdx===t.correct){stat.correct=(stat.correct||0)+1;st.sessionOk++;}
  else{stat.wrong=(stat.wrong||0)+1;st.sessionWrong++;
    const reinsert=Math.min(st.idx+3,st.queue.length);
    st.queue.splice(reinsert,0,t.id);
  }
  setLearnStat(learnState.moduleId,'t',t.id,stat);
  renderTextEx();
}

function nextText(){
  const st=learnState.t;
  st.idx++;
  st.picked=null;
  st.order=null;
  renderTextEx();
}

// ── Offene Fragen (Selbstbewertung) ───────────────────────
function renderOpenQStart(){
  const mod=learnState.mod;
  if(!mod.openQuestions||!mod.openQuestions.length){
    document.getElementById('learnContent').innerHTML='<div class="learn-done"><p>Hier gibt es keine offenen Fragen.</p></div>';
    return;
  }
  const items=mod.openQuestions.map(q=>{
    const s=getLearnStat(mod.id,'oq',q.id);
    return{item:q,correct:s.correct||0,wrong:s.wrong||0};
  });
  items.sort((a,b)=>(b.wrong-a.wrong)||(a.correct-b.correct)||Math.random()-.5);
  learnState.oq={queue:items.map(x=>x.item.id),byId:Object.fromEntries(mod.openQuestions.map(q=>[q.id,q])),idx:0,sessionOk:0,sessionWrong:0};
  renderOpenQ();
}

function renderOpenQ(){
  const st=learnState.oq;
  const el=document.getElementById('learnContent');
  if(st.idx>=st.queue.length){
    el.innerHTML=`<div class="learn-done"><h3>Alle Fragen bearbeitet</h3><p>${st.sessionOk} gewusst, ${st.sessionWrong} noch nicht sicher.</p><button class="qnext" onclick="renderOpenQStart()">Noch eine Runde</button></div>`;
    return;
  }
  const q=st.byId[st.queue[st.idx]];
  const stat=getLearnStat(learnState.moduleId,'oq',q.id);
  const progressPct=Math.round(st.idx/st.queue.length*100);
  el.innerHTML=`
    <div class="learn-stats"><span>Frage ${st.idx+1} von ${st.queue.length}</span><span>${stat.correct||0} richtig, ${stat.wrong||0} falsch</span></div>
    <div class="learn-bar"><div class="learn-bar-fill" style="width:${progressPct}%"></div></div>
    <div class="oq-question">${esc(q.q)}</div>
    <textarea class="oq-textarea" id="oqAnswer" aria-label="Deine Antwort" placeholder="Deine Antwort"></textarea>
    <button class="qnext" onclick="revealOpenQ()">Mit Musterlösung vergleichen</button>`;
}

function revealOpenQ(){
  const st=learnState.oq;
  const q=st.byId[st.queue[st.idx]];
  const answerEl=document.getElementById('oqAnswer');
  const userAnswer=(answerEl?answerEl.value:'').trim();
  if(!userAnswer){if(answerEl)answerEl.focus();return;}
  const kpHtml=q.keyPoints.map(p=>`<li>${esc(p)}</li>`).join('');
  const stat=getLearnStat(learnState.moduleId,'oq',q.id);
  const progressPct=Math.round(st.idx/st.queue.length*100);
  document.getElementById('learnContent').innerHTML=`
    <div class="learn-stats"><span>Frage ${st.idx+1} von ${st.queue.length}</span><span>${stat.correct||0} richtig, ${stat.wrong||0} falsch</span></div>
    <div class="learn-bar"><div class="learn-bar-fill" style="width:${progressPct}%"></div></div>
    <div class="oq-question">${esc(q.q)}</div>
    <div class="learn-answer">${esc(userAnswer)}</div>
    <div class="oq-reveal"><div class="oq-reveal-label">Musterlösung</div><div class="oq-reveal-text">${esc(q.modelAnswer)}</div></div>
    <div class="oq-keypoints"><div class="oq-keypoints-label">Kernpunkte</div><ul>${kpHtml}</ul></div>
    <div class="oq-self-rate-label">Wie schätzt du deine Antwort ein?</div>
    <div class="learn-btns">
      <button class="learn-btn no" onclick="rateOpenQ(false)">${icon('x')}Noch nicht sicher</button>
      <button class="learn-btn ok" onclick="rateOpenQ(true)">${icon('check')}Hatte ich</button>
    </div>`;
}

function rateOpenQ(isOk){
  const st=learnState.oq;
  const qid=st.queue[st.idx];
  const stat=getLearnStat(learnState.moduleId,'oq',qid);
  if(isOk){stat.correct=(stat.correct||0)+1;st.sessionOk++;}
  else{stat.wrong=(stat.wrong||0)+1;st.sessionWrong++;
    const reinsert=Math.min(st.idx+3,st.queue.length);
    st.queue.splice(reinsert,0,qid);
  }
  setLearnStat(learnState.moduleId,'oq',qid,stat);
  st.idx++;
  renderOpenQ();
}


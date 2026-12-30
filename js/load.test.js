// ═══════════════════════════════════════════════════════════
// LADE-TEST — laufen alle Dateien zusammen noch?
// ═══════════════════════════════════════════════════════════
// Seit index.html aufgeteilt ist, kann eine Funktion in einer Datei
// stehen und in einer anderen aufgerufen werden. Ein Tippfehler oder
// eine falsche Reihenfolge fällt dann erst im Browser auf.
//
// Dieser Test lädt dieselben Dateien in derselben Reihenfolge wie
// index.html in einen minimalen Fake-Browser und spielt eine kurze
// Quiz-Runde durch. Er ersetzt nicht den Blick in den echten Browser,
// aber er fängt „X is not defined" ab, bevor ein Kind darüber stolpert.
const test=require('node:test');
const assert=require('node:assert');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const ROOT=path.join(__dirname,'..');

// Dieselbe Reihenfolge wie die <script src>-Tags in index.html.
// Das Schulbuch-Set liegt nicht im öffentlichen Repo. Fehlt es, werden die
// Tests übersprungen, die seine Wörter brauchen.
const BOOK='vocab/es1-de.js',HAS_BOOK=fs.existsSync(path.join(ROOT,BOOK));
const bookTest=(name,fn)=>test(name,{skip:!HAS_BOOK},fn);
const FILES=[
  'js/merge.js','js/answer.js','js/plan.js',
  ...(HAS_BOOK?[BOOK]:[]),'vocab/es-training.js','vocab/es-de.js','vocab/la-de.js','vocab/la3-de.js',
  'learn/epik-de.js','learn/bio5-de.js',
  'js/store.js','js/quiz.js','js/train.js','js/ui.js','js/sync.js',
  'js/leaderboard.js','js/learn.js','js/pwa.js','js/app.js'
];

// ── Minimaler Fake-Browser ────────────────────────────────
function makeEl(id){
  const cl=new Set();
  const props={};
  const style={setProperty(k,v){props[k]=String(v);},getPropertyValue:k=>props[k]||'',removeProperty(k){delete props[k];}};
  return {
    id,style,dataset:{},value:'',innerHTML:'',textContent:'',checked:false,
    files:[],children:[],width:0,height:0,offsetWidth:0,scrollTop:0,
    classList:{
      add(...c){c.forEach(x=>cl.add(x));},remove(...c){c.forEach(x=>cl.delete(x));},
      toggle(c,f){const on=f===undefined?!cl.has(c):!!f;on?cl.add(c):cl.delete(c);return on;},
      contains(c){return cl.has(c);}
    },
    appendChild(c){this.children.push(c);return c;},
    insertBefore(c){this.children.unshift(c);return c;},
    removeChild(){},remove(){},setAttribute(){},removeAttribute(){},getAttribute(){return null;},
    addEventListener(){},removeEventListener(){},focus(){},blur(){},click(){},
    scrollIntoView(){},querySelector(){return null;},querySelectorAll(){return[];},
    getBoundingClientRect(){return{top:0,left:0,width:0,height:0};},
    getContext(){return new Proxy({},{get:()=>()=>{}});}
  };
}

function makeStore(){
  const m=new Map();
  return {
    getItem:k=>m.has(String(k))?m.get(String(k)):null,
    setItem:(k,v)=>{m.set(String(k),String(v));},
    removeItem:k=>{m.delete(String(k));},
    clear:()=>m.clear(),
    key:i=>[...m.keys()][i]??null,
    get length(){return m.size;}
  };
}

function boot(seed){
  const els={};
  const calls={alert:[],confirm:[],fetch:[]};
  const ctx={
    console,JSON,Math,Date,Promise,Error,Set,Map,Array,Object,String,Number,Boolean,RegExp,
    localStorage:makeStore(),
    // Timer werden nicht wirklich gestellt: der Test soll nicht 5s auf
    // den debounced Push warten und Node nicht offen halten.
    setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},
    requestAnimationFrame:()=>1,cancelAnimationFrame(){},
    alert:m=>calls.alert.push(String(m)),
    confirm:m=>{calls.confirm.push(String(m));return false;},
    prompt:()=>null,
    // Kein Netz im Test. Die App muss das aushalten.
    fetch:u=>{calls.fetch.push(String(u));return Promise.reject(new Error('offline im Test'));},
    crypto:{randomUUID:()=>'uuid-'+Math.random().toString(36).slice(2)},
    innerWidth:390,innerHeight:844,
    // Kein serviceWorker im navigator: so laeuft der Test denselben Pfad
    // wie ein alter Browser oder ein Doppelklick auf index.html.
    location:{protocol:'https:',hostname:'test',pathname:'/index.html',href:'https://test/index.html',reload(){}},
    navigator:{onLine:true,userAgent:'node-test'},
    document:{
      hidden:false,
      body:makeEl('body'),
      documentElement:makeEl('html'),
      getElementById(id){return els[id]||(els[id]=makeEl(id));},
      createElement(tag){return makeEl('<'+tag+'>');},
      querySelector(){return null;},querySelectorAll(){return[];},
      addEventListener(){},removeEventListener(){}
    },
    addEventListener(){},removeEventListener(){},
    _calls:calls,_els:els
  };
  ctx.window=ctx;ctx.self=ctx;ctx.globalThis=ctx;
  Object.entries(seed||{}).forEach(([k,v])=>ctx.localStorage.setItem(k,v));
  vm.createContext(ctx);
  for(const f of FILES){
    const code=fs.readFileSync(path.join(ROOT,f),'utf8');
    vm.runInContext(code,ctx,{filename:f});
  }
  // Die App deklariert ihre Variablen mit let/const. Die landen nicht am
  // globalen Objekt, sondern im Lexical Scope — genau wie im Browser.
  // Deshalb wird hier im Kontext ausgewertet statt ctx.x gelesen.
  ctx.$=expr=>vm.runInContext(expr,ctx,{filename:'<test>'});
  return ctx;
}

// ── Die drei Listen muessen zusammenpassen ────────────────
// index.html, dieser Test und sw.js zaehlen dieselben Dateien auf.
// Wer eine neue vocab/-Datei nur in index.html eintraegt, hat eine App,
// die online geht und offline die Haelfte vermisst.
function scriptsInIndex(){
  const html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
  return [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m=>m[1]);
}

test('die Ladereihenfolge im Test entspricht index.html',()=>{
  assert.deepEqual(FILES,scriptsInIndex());
});

test('der Service Worker cacht jede Datei, die index.html laedt',()=>{
  const sw=fs.readFileSync(path.join(ROOT,'sw.js'),'utf8');
  const assets=new Set([...sw.matchAll(/^\s*'([^']+)',?$/gm)].map(m=>m[1]));
  for(const f of [...scriptsInIndex(),'css/app.css','index.html','manifest.webmanifest'])
    assert.ok(assets.has(f),f+' fehlt in ASSETS von sw.js — offline nicht verfügbar');
});

// ── Der eigentliche Test ──────────────────────────────────
test('alle Dateien laden in der Reihenfolge aus index.html',()=>{
  const app=boot();
  assert.ok(app.SyncMerge,'js/merge.js hat sich nicht registriert');
  assert.ok(app.Answer,'js/answer.js hat sich nicht registriert');
});

test('die Vokabelsets und Lern-Module sind angekommen',()=>{
  const {$}=boot();
  const ids=$('BUILTIN_SETS.map(s=>s.id)');
  for(const id of [...(HAS_BOOK?['es1-de']:[]),'es-de','la-de','la3-de'])assert.ok(ids.includes(id),id+' fehlt');
  assert.deepEqual($('BUILTIN_SETS.filter(s=>!s.vocab.length).map(s=>s.id)'),[],'Set ohne Vokabeln');
  const mods=$('getAllLearnModules().map(m=>m.id)');
  for(const id of ['epik-de','bio5-de'])assert.ok(mods.includes(id),id+' fehlt');
});

test('Vokabel-IDs sind pro Set eindeutig',()=>{
  // An der id hängt der Fortschritt. Doppelte ids heißen: ein Wort als
  // gelernt markiert, ein anderes verschwindet stillschweigend mit.
  const dupes=boot().$(`BUILTIN_SETS.filter(s=>
    new Set(s.vocab.map(v=>v.id)).size!==s.vocab.length).map(s=>s.id)`);
  assert.deepEqual(dupes,[]);
});

test('eine Antwort wird gespeichert und steht im localStorage',()=>{
  const app=boot(),$=app.$;
  $(`createProfile('Testkind')`);
  assert.equal($('activeProfile'),'Testkind');
  assert.equal($('mode'),'a-b');
  assert.equal($('activeSetId'),'es-de');

  const word=$('getActiveSet().vocab[0]');
  assert.ok($(`check(${JSON.stringify(String(word.b).split(',')[0])},getActiveSet().vocab[0])`),
    'richtige Antwort wurde nicht als richtig erkannt');

  $('cur=getActiveSet().vocab[0];phase="question";markCorrect();markCorrect();');
  assert.ok($('doneSet.has(cur.id)'),'nach zwei Treffern nicht erledigt');

  const raw=app.localStorage.getItem('Testkind:es-de:a-b:d');
  assert.ok(raw&&JSON.parse(raw).includes(word.id),'Fortschritt steht nicht im localStorage');
});

test('eine falsche Antwort bleibt falsch',()=>{
  const $=boot().$;
  $(`createProfile('Testkind')`);
  assert.ok(!$('check("völliger unsinn",getActiveSet().vocab[0])'));
});

test('der Start kommt ohne Netz und ohne Token durch',()=>{
  const app=boot();
  // boot() hat app.js schon ausgeführt — wenn der Init geknallt hätte,
  // wären wir hier nicht. Und ohne Token darf nichts geschrieben werden.
  assert.equal(app._calls.fetch.filter(u=>u.includes('contents/')).length,0,
    'ohne Token wurde trotzdem zu GitHub geschrieben');
});

test('jede Quiz-Phase füllt Karte und Aktionsleiste',()=>{
  // Die Bedienelemente liegen nicht in der Karte, sondern in der Leiste am
  // unteren Rand. Bleibt die in einer Phase leer, kommt das Kind nicht weiter.
  const app=boot(),$=app.$;
  $(`createProfile('Testkind')`);
  const card=()=>app._els.quizCard.innerHTML;
  const bar =()=>app._els.actionBar.innerHTML;
  const view=()=>app.document.body.dataset.view;

  assert.equal(view(),'home');
  assert.match(bar(),/startQuiz\(\)/);

  $('startQuiz()');
  assert.equal(view(),'quiz');
  assert.match(card(),/q-word/,'Frage ohne Wort');
  assert.match(bar(),/id="ai"/,'Eingabefeld fehlt in der Leiste');

  $('giveUp()');
  assert.equal((bar().match(/class="p-btn"/g)||[]).length,4);

  $('pickProposal(0)');
  assert.match(bar(),/Weiter/);
  assert.ok(!/id="ai"/.test(bar()),'Auflösung zeigt ein bedienbares Eingabefeld');

  $('pool=[];nextWord()');
  assert.equal($('phase'),'complete');
  assert.match(bar(),/quitQuiz\(\)/);

  $('quitQuiz()');
  assert.equal(view(),'home');
});

test('der Fach-Akzent folgt dem aktiven Set',()=>{
  const app=boot(),$=app.$;
  $(`createProfile('Testkind')`);
  $('phase="start";activeSetId="la-de";render()');
  assert.equal(app.document.body.dataset.subject,'latein');
  $('activeSetId="es-de";render()');
  assert.equal(app.document.body.dataset.subject,'spanisch');
  // Ein importiertes Set mit unbekannter Sprache bleibt neutral.
  assert.equal($(`subjectKey('Französisch')`),'');
});

test('Leaderboard läuft auch mit leerem localStorage',()=>{
  const d=boot().$('computeLeaderboardData()');
  assert.ok(d&&typeof d==='object');
});

// ── Antworten aus den echten Sets ─────────────────────────
test('Latein 3, Deutsch → Latein: das nackte Wort reicht bei jedem Eintrag',()=>{
  const $=boot().$;
  $(`createProfile('Testkind');switchSet('la3-de');setMode('b-a')`);
  const rejected=$(`getActiveSet().vocab
    .filter(v=>!check(v.a.match(/^\\p{L}+/u)[0],v)).map(v=>v.a)`);
  assert.equal(rejected.length,0,'abgelehnt: '+[...rejected].join(' | '));
});

test('Latein → Deutsch: gängige Antworten auf Einträge mit Zusätzen',()=>{
  const $=boot().$;
  $(`createProfile('Testkind')`);
  const cases={
    'la-de':[[14,'Freund'],[75,'die Göttin'],[109,'die Grenze'],[109,'das Gebiet'],[206,'Fragepartikel'],
             [218,'etwa'],[238,'Volk'],[258,'fragen'],[262,'ein bestimmter'],[262,'einige'],[265,'wer'],
             [275,'der Staat'],[326,'wo'],[326,'sobald'],[331,'leb wohl'],[44,'um herum'],[147,'er']],
    'la3-de':[[4,'er sagt'],[4,'sie sagen'],[10,'Wächter'],[29,'einige'],[30,'heiraten'],[41,'nicht einmal'],
              [44,'alter Mann'],[44,'alt'],[108,'und'],[108,'wie'],[139,'treiben'],[150,'nachfolgen']]
  };
  for(const [set,list] of Object.entries(cases)){
    $(`switchSet('${set}')`);
    for(const [id,ans] of list)
      assert.ok($(`check(${JSON.stringify(ans)},getActiveSet().vocab.find(v=>v.id===${id}))`),
        `${set} #${id}: „${ans}“ abgelehnt`);
  }
});

test('Latein, Deutsch → Latein: kein Hinweis auf Artikel, die es nicht gibt',()=>{
  const app=boot(),$=app.$;
  $(`createProfile('Testkind');switchSet('la-de');setMode('b-a')`);
  $('cur=getActiveSet().vocab[0];phase="question";render()');
  assert.doesNotMatch(app._els.quizCard.innerHTML,/Artikel/);
});

// ── Mehrdeutige Fragen ────────────────────────────────────
function askLernen(app){
  // „lernen“ → gesucht ist estudiar (98), aprender (99) stimmt aber auch.
  ask(app,98,'b-a');
  app.$('streak=4');
}
function answer(app,text){app._els.ai={...makeEl('ai'),value:text};app.$('doSubmit()');}
// Runde starten und genau dieses Wort als Nächstes fragen.
function ask(app,id,dir='a-b',set='es-de'){
  app.$(`if(!activeProfile)createProfile('Testkind');switchSet('${set}');setMode('${dir}');startQuiz();
    pool=[getActiveSet().vocab.find(v=>v.id===${id}),...pool.filter(v=>v.id!==${id})];pick();render()`);
}

test('eine andere richtige Übersetzung kostet weder Streak noch Versuch',()=>{
  const app=boot(),$=app.$;
  askLernen(app);
  answer(app,'aprender');
  assert.equal($('phase'),'question');
  assert.equal($('streak'),4);
  assert.equal($('counts[98]||0'),0);
  assert.equal($('counts[99]||0'),0,'nicht gefragt, also auch nicht gutgeschrieben');
  assert.match(app._els.quizCard.innerHTML,/aprender.*stimmt auch/s);
});

test('der Hinweis verschwindet mit der nächsten Antwort',()=>{
  const app=boot(),$=app.$;
  askLernen(app);
  answer(app,'aprender');
  assert.match(app._els.quizCard.innerHTML,/stimmt auch/);
  answer(app,'estudiar');
  assert.equal($('phase'),'ok');
  assert.equal($('counts[98]'),1);
  $('nextWord()');
  assert.doesNotMatch(app._els.quizCard.innerHTML,/stimmt auch/);
});

test('eine wirklich falsche Antwort bleibt auch bei mehrdeutigen Fragen falsch',()=>{
  const app=boot(),$=app.$;
  askLernen(app);
  answer(app,'comer');
  assert.equal($('phase'),'proposals');
  assert.equal($('streak'),0);
});

test('unter den Vorschlägen steht keine zweite richtige Antwort',()=>{
  const $=boot().$;
  $(`createProfile('Testkind');
     customSets=[{id:'mini',name:'Mini',langA:'X',langB:'Deutsch',flagA:'',flagB:'',vocab:[
       {id:1,a:'at',b:'aber',u:'1'},{id:2,a:'sed',b:'aber, sondern',u:'1'},{id:3,a:'et',b:'und',u:'1'},
       {id:4,a:'non',b:'nicht',u:'1'}]}];switchSet('mini')`);
  assert.deepEqual([...$('makeProposals(getActiveSet().vocab[0])')].sort(),['aber','nicht','und']);
  $(`setMode('b-a')`);
  assert.deepEqual([...$('makeProposals(getActiveSet().vocab[0])')].sort(),['at','et','non']);
});

// ── Fortschrittsanzeige ───────────────────────────────────
test('Fortschritt zählt nur die gewählten Einheiten',()=>{
  const app=boot(),$=app.$;
  $(`createProfile('Testkind');
     getActiveSet().vocab.filter(v=>['0','1','2'].includes(v.u)).forEach(v=>{doneSet.add(v.id);counts[v.id]=2;});
     doneSet.add(getActiveSet().vocab.find(v=>v.u==='3').id);
     activeUnits=new Set(['3']);save();renderAll()`);
  assert.deepEqual({...$('unitProgress()')},{done:1,total:39,open:38});
  assert.match(app._els.todayCard.innerHTML,/1 von 39 Wörtern gelernt/);
  assert.ok(parseFloat(/width:([\d.]+)%/.exec(app._els.todayCard.innerHTML)[1])<=100);
});

// ── Fälliges in nicht gewählten Einheiten ─────────────────
// Ohne Eintrag im Lernplan ist Gelerntes sofort fällig.
const learnUnits=(...us)=>`getActiveSet().vocab.filter(v=>${JSON.stringify(us)}.includes(v.u)).forEach(v=>doneSet.add(v.id));`;
// Nennt keine einzelne Einheit: Die Runde beginnt mit dem Überfälligsten von überall.
const HINT='1 Runde wiederholen Fälliges aus allen Einheiten';
const hintIn=app=>(/<button[^>]*class="elsewhere".*?<\/button>/s.exec(app._els.todayCard.innerHTML)||[''])[0].replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();

test('Hinweis: Fälliges in einer nicht gewählten Einheit steht auf der Heute-Karte',()=>{
  const app=boot(),$=app.$;
  $(`createProfile('Kind1');${learnUnits('2')}activeUnits=new Set(['3']);save();renderAll()`);
  assert.equal(hintIn(app),HINT);
  $(`toggleUnit('2')`);
  assert.equal(hintIn(app),'','die Einheit ist jetzt gewählt');
  $('selectAllUnits()');
  assert.equal(hintIn(app),'','bei „Alle“ ist nichts ausgeblendet');
});

test('Hinweis: zählt nur in der aktuellen Richtung',()=>{
  const app=boot(),$=app.$;
  $(`createProfile('Kind1');${learnUnits('2')}activeUnits=new Set(['3']);save();setMode('b-a')`);
  assert.equal(hintIn(app),'');
  $(`setMode('a-b')`);
  assert.equal(hintIn(app),HINT);
});

test('Hinweis: ändert weder Einheiten-Filter noch Lernstand',()=>{
  const app=boot(),$=app.$;
  $(`createProfile('Kind1');${learnUnits('2')}activeUnits=new Set(['3']);save()`);
  const all=()=>JSON.stringify(Array.from({length:app.localStorage.length},(_,i)=>app.localStorage.key(i)).sort().map(k=>[k,app.localStorage.getItem(k)]));
  const before=all();
  $('renderAll()');
  assert.equal(hintIn(app),HINT);
  assert.equal(all(),before);
  assert.deepEqual([...$('[...activeUnits]')],['3']);
});

test('Hinweis: im Training nur für den gewählten Bereich',()=>{
  const app=boot(),$=app.$;
  $(`createProfile('Kind1');switchSet('es-training');
     getActiveSet().vocab.filter(v=>v.u==='4'&&v.t==='gap').forEach(v=>doneSet.add(v.id));
     activeUnits=new Set(['3']);save();renderAll()`);
  assert.equal(hintIn(app),HINT);
  $(`setArea('verb')`);
  assert.equal(hintIn(app),'','in Unidad 4 wäre bei den Verben nichts fällig');
  $(`setArea('gap')`);
  assert.equal(hintIn(app),HINT);
});

// Drei Fälle für den großen Knopf. Einheit 3 ist gewählt, Fälliges liegt in 2.
const finish=u=>`getActiveSet().vocab.filter(v=>v.u==='${u}').forEach(v=>{doneSet.add(v.id);sched[v.id]=Plan.learned(Plan.nowMin());});`;
const buttons=html=>[...html.matchAll(/<button[^>]*onclick="(\w+)\([^"]*"[^>]*>(.*?)<\/button>/gs)].map(m=>({fn:m[1],text:m[2].replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim()}));
const mainBtn=app=>buttons(app._els.actionBar.innerHTML);
const cardStart=app=>buttons(app._els.todayCard.innerHTML).filter(b=>['startQuiz','startReview'].includes(b.fn));

test('Großer Knopf: gewählte Einheit fertig, anderswo Fälliges: wiederholen',()=>{
  const app=boot(),$=app.$;
  $(`createProfile('Kind1');${finish('3')}${learnUnits('2')}activeUnits=new Set(['3']);save();renderAll()`);
  assert.deepEqual(mainBtn(app),[{fn:'startReview',text:HINT}]);
  assert.deepEqual(cardStart(app),[{fn:'startQuiz',text:'Trotzdem üben'}],'klein in der Karte, der Hinweis entfällt');
  $('startReview()');
  assert.ok($(`pool.length&&pool.every(v=>v.u==='2')`),'der große Knopf wiederholt Fälliges');
  $('quitQuiz()');
  assert.deepEqual(mainBtn(app),[{fn:'startReview',text:HINT}],'nach dem Abbruch wieder da');
  $('startQuiz()');
  assert.ok($(`pool.length&&pool.every(v=>v.u==='3')`),'„Trotzdem üben“ bleibt in der gewählten Einheit');
});

test('Großer Knopf: in der gewählten Einheit ist noch etwas zu tun: Runde starten, Hinweis in der Karte',()=>{
  const app=boot(),$=app.$;
  $(`createProfile('Kind1');${learnUnits('2')}activeUnits=new Set(['3']);save();renderAll()`);
  assert.deepEqual(mainBtn(app),[{fn:'startQuiz',text:'Runde starten: 8 Wörter'}]);
  assert.deepEqual(cardStart(app),[{fn:'startReview',text:HINT}]);
});

test('Großer Knopf: nirgends etwas fällig: Trotzdem üben',()=>{
  const app=boot(),$=app.$;
  $(`createProfile('Kind1');${finish('3')}activeUnits=new Set(['3']);save();renderAll()`);
  assert.deepEqual(mainBtn(app),[{fn:'startQuiz',text:'Trotzdem üben'}]);
  assert.deepEqual(cardStart(app),[]);
});

test('Wiederholungsrunde: nur Fälliges aus allen Einheiten, der Filter bleibt',()=>{
  const app=boot(),$=app.$;
  $(`createProfile('Kind1');${learnUnits('1','2')}activeUnits=new Set(['3']);save();renderAll()`);
  const units=app.localStorage.getItem('Kind1:es-de:u');
  $('startReview()');
  assert.equal($('phase'),'question');
  assert.equal($('pool.length'),20);
  assert.ok($(`pool.every(v=>doneSet.has(v.id)&&['1','2'].includes(v.u))`),'nichts Neues, nichts aus Einheit 3');
  const id=$('cur.id');
  correct(app);
  assert.ok($(`sched[${id}]`),'die Wiederholung zählt für den Lernplan');
  assert.equal(app.localStorage.getItem('Kind1:es-de:u'),units);
  assert.deepEqual([...$('[...activeUnits]')],['3']);
});

test('Wiederholungsrunde: „Nächste Runde“ wiederholt weiter, danach gilt wieder der Filter',()=>{
  const app=boot(),$=app.$;
  $(`createProfile('Kind1');${learnUnits('1','2')}activeUnits=new Set(['3']);save();startReview()`);
  while($('phase')!=='complete'){correct(app);next(app);}
  assert.match(app._els.quizCard.innerHTML,/Es ist noch etwas zu wiederholen\./);
  assert.doesNotMatch(app._els.quizCard.innerHTML,/Noch \d+/,'keine Rückstandszahl');
  assert.match(app._els.actionBar.innerHTML,/Nächste Runde/);
  $('startQuiz()');
  assert.ok($(`pool.every(v=>doneSet.has(v.id))`),'die nächste Runde ist wieder eine Wiederholung');
  $('quitQuiz();startQuiz()');
  assert.ok($(`pool.every(v=>v.u==='3')`),'nach „Fertig“ gilt wieder die Auswahl');
});

test('Wiederholungsrunde: ist alles wiederholt, geht es nicht mit Neuem weiter',()=>{
  const app=boot(),$=app.$;
  $(`createProfile('Kind1');getActiveSet().vocab.filter(v=>v.u==='2').slice(0,3).forEach(v=>doneSet.add(v.id));activeUnits=new Set(['3']);save();startReview()`);
  while($('phase')!=='complete'){correct(app);next(app);}
  assert.match(app._els.quizCard.innerHTML,/Mehr ist heute nicht fällig\. 3 Wörter zum Wiederholen in 3 Tagen\./);
  assert.doesNotMatch(app._els.quizCard.innerHTML,/fertig/,'in Einheit 3 wartet noch Neues');
  assert.doesNotMatch(app._els.actionBar.innerHTML,/Nächste Runde/);
  $('quitQuiz()');
  assert.equal(hintIn(app),'');
});

test('Wiederholungsrunde: höchstens 20, das am längsten Überfällige kommt dran',()=>{
  const app=boot(),$=app.$;
  $(`createProfile('Kind1');${learnUnits('1','2')}
     [...doneSet].forEach((id,i)=>{sched[id]=[1,Plan.nowMin()-1440*(i+2)];});activeUnits=new Set(['3']);save();startReview()`);
  assert.ok($('doneSet.size')>20);
  assert.deepEqual([...$('pool.map(v=>v.id)')].sort((a,b)=>a-b),[...$('[...doneSet].slice(-20)')].sort((a,b)=>a-b));
});

test('Wiederholungsrunde: Einheiten, Richtung und Bereich bleiben nach Ende und Abbruch, auch gespeichert',()=>{
  const app=boot(),$=app.$;
  $(`createProfile('Kind1');switchSet('es-training');setArea('gap');
     getActiveSet().vocab.filter(v=>v.u==='4').slice(0,60).forEach(v=>doneSet.add(v.id));
     activeUnits=new Set(['3']);save();renderAll()`);
  const now=()=>({units:[...$('[...activeUnits]')],mode:$('mode'),area:$('area'),
    stored:['u','m','k'].map(k=>app.localStorage.getItem(`Kind1:es-training:${k}`))});
  const before=now();
  assert.ok(before.stored.every(v=>v!==null),'ohne gespeicherte Werte prüft der Test nichts');
  assert.deepEqual([before.units,before.area],[['3'],'gap']);
  $('startReview()');
  assert.ok($(`pool.every(v=>v.t==='gap'&&v.u==='4')`),'nur der gewählte Bereich');
  correct(app);
  assert.deepEqual(now(),before,'während der Runde');
  $('quitQuiz()');
  assert.deepEqual(now(),before,'nach dem Abbruch');
  $('startReview()');
  while($('phase')!=='complete'){correct(app);next(app);}
  $('quitQuiz()');
  assert.deepEqual(now(),before,'nach dem Ende');
});

test('Rundenende: „fertig“ gilt nur für die gewählte Einheit, solange anderswo etwas fällig ist',()=>{
  const app=boot(),$=app.$;
  const end=more=>{
    $(`createProfile('Kind${more?1:2}');${more?learnUnits('2'):''}
       getActiveSet().vocab.filter(v=>v.u==='3').forEach((v,i)=>{doneSet.add(v.id);if(i>2)sched[v.id]=Plan.learned(Plan.nowMin());});
       activeUnits=new Set(['3']);save();renderAll();startQuiz()`);
    while($('phase')!=='complete'){correct(app);next(app);}
    return app._els.quizCard.innerHTML;
  };
  assert.match(end(true),/Einheit 3 ist für heute fertig\./);
  assert.match(end(false),/Für heute fertig\./);
});

test('„fertig“ nennt die Einheit, wenn anderswo noch etwas fällig ist',()=>{
  const app=boot(),$=app.$,today=(...us)=>`getActiveSet().vocab.filter(v=>${JSON.stringify(us)}.includes(v.u)).forEach(v=>{doneSet.add(v.id);sched[v.id]=Plan.learned(Plan.nowMin());});`;
  $(`createProfile('Kind1');${today('3','4')}activeUnits=new Set(['3']);save();renderAll()`);
  assert.match(app._els.todayCard.innerHTML,/<strong>Für heute fertig\.<\/strong>/);
  $(`${learnUnits('2')}renderAll()`);
  assert.match(app._els.todayCard.innerHTML,/<strong>Einheit 3 ist für heute fertig\.<\/strong>/);
  $(`toggleUnit('4')`);
  assert.match(app._els.todayCard.innerHTML,/<strong>Die gewählten Einheiten sind für heute fertig\.<\/strong>/);
});

test('Kacheln nennen keine Rückstandszahl',()=>{
  const app=boot(),$=app.$;
  $(`createProfile('Kind1');${learnUnits('1','2')}save();renderAll()`);
  assert.match(app._els.tiles.innerHTML,/Wiederholung offen/);
  assert.doesNotMatch(app._els.tiles.innerHTML,/\d+ zum Wiederholen/);
});

// ── Spielstände: zwei Geräte, ein Profil ──────────────────
// Der Austausch läuft über dieselben Funktionen wie der GitHub-Sync,
// nur ohne Netz dazwischen.
const saved=()=>({
  sq_profiles:'["T"]',sq_active:'T',sq_mig_v2:'1','T:mtime':'2026-12-01T10:00:00.000Z',
  'T:es-de:a-b:d':'[1,2,3]','T:es-de:a-b:c':'{"1":2,"2":2,"3":2,"4":1}','T:es-de:b-a:d':'[9]','T:la-de:a-b:d':'[5]',
  'T:h':'[{"id":"h1","max":12,"date":"01.12.26"}]',
  'T:sets':'[{"id":"custom_1","name":"Import","langA":"X","langB":"Y","flagA":"","flagB":"","vocab":[{"id":1,"a":"a","b":"b","u":"1"}]}]'
});
const send=(from,to)=>{to._in=JSON.stringify(from.$('buildLocalSnapshot()'));to.$('mergeRemoteIntoLocal(JSON.parse(_in))');};
const stored=(app,k)=>JSON.parse(app.localStorage.getItem(k)||'null');

test('Reset hält, auch wenn ein anderes Gerät noch den alten Stand hat',()=>{
  const a=boot(saved()),b=boot(saved());
  a.confirm=()=>true;
  a.$('resetProgress()');
  send(b,a);
  assert.deepEqual(stored(a,'T:es-de:a-b:d'),[],'alter Stand ist zurück');
  assert.equal(a.$('doneSet.size'),0);
  send(a,b);
  assert.deepEqual(stored(b,'T:es-de:a-b:d'),[],'Reset kam nicht an');
  assert.equal(b.$('doneSet.size'),0);
  assert.deepEqual(stored(b,'T:la-de:a-b:d'),[5],'anderes Set betroffen');
});

test('Reset wird sofort zum Senden vorgemerkt',()=>{
  const a=boot({...saved(),sq_gh_token:'x'});
  a.confirm=()=>true;
  a.$('clearTimeout(pushTimer);pushTimer=null;resetProgress()');
  assert.ok(a.$('pushTimer'),'kein Push geplant — beim nächsten Start wäre der alte Stand zurück');
});

test('nach dem Reset Gelerntes überlebt den nächsten Abgleich',()=>{
  const a=boot(saved()),b=boot(saved());
  a.confirm=()=>true;
  a.$('resetProgress();cur=getActiveSet().vocab[6];markCorrect();markCorrect()');
  send(b,a);send(a,b);
  assert.deepEqual(stored(a,'T:es-de:a-b:d'),[7]);
  assert.deepEqual(stored(b,'T:es-de:a-b:d'),[7]);
});

test('„Alles zurücksetzen“ hält und lässt importierte Sets stehen',()=>{
  const a=boot(saved()),b=boot(saved());
  a.confirm=()=>true;
  a.$('resetAllProgress()');
  assert.equal(stored(a,'T:sets').length,1,'importiertes Set gelöscht');
  send(b,a);send(a,b);
  for(const app of [a,b]){
    assert.equal(stored(app,'T:es-de:a-b:d')?.length||0,0);
    assert.equal(stored(app,'T:la-de:a-b:d')?.length||0,0);
    assert.equal(stored(app,'T:h')?.length||0,0);
    assert.equal(stored(app,'T:sets').length,1);
  }
});

test('Sync während des Quiz: die nächste Antwort überschreibt nichts',()=>{
  const a=boot(saved()),b=boot(saved());
  b.$('cur=getActiveSet().vocab[9];markCorrect();markCorrect()');      // b lernt Wort 10
  a.$('startQuiz();cur=getActiveSet().vocab[10];phase="question"');    // a steckt mitten in einer Frage
  send(b,a);
  assert.equal(a.$('phase'),'question','laufende Frage wurde abgebrochen');
  a.$('markCorrect();markCorrect()');
  assert.deepEqual(stored(a,'T:es-de:a-b:d').sort((x,y)=>x-y),[1,2,3,10,11]);
});

test('gesicherter Spielstand lässt sich nach einem Reset wieder laden',()=>{
  const a=boot(saved()),b=boot(saved());
  a.confirm=()=>true;
  a.$('resetProgress()');
  const mark=a.localStorage.getItem('T:es-de:a-b:r');
  const backup={...saved(),'T:es-de:a-b:r':'2026-01-01T00:00:00.000Z'};
  a.$(`restoreState(${JSON.stringify(backup)})`);
  assert.equal(a.localStorage.getItem('T:es-de:a-b:r'),mark,'Reset-Marke darf nicht älter werden');
  send(a,b);send(b,a);
  assert.deepEqual(stored(a,'T:es-de:a-b:d'),[1,2,3]);
});

test('Spielstand im alten Format ohne Richtung bleibt vollständig',()=>{
  const app=boot({sq_profiles:'["T"]',sq_active:'T','T:lang':'es-de','T:es-de:m':'a-b',
    'T:es-de:d':'[1,2,120]','T:es-de:c':'{"1":2,"2":2,"120":2,"4":1}'});
  assert.deepEqual([...app.$('[...doneSet]')],[1,2,120]);
  assert.equal(app.$('counts[4]'),1);
});

test('gesicherter Spielstand im alten Format lässt sich auch nach einem Reset laden',()=>{
  const old={'T:lang':'es-de','T:es-de:m':'b-a','T:es-de:d':'[1,2,120]','T:es-de:c':'{"1":2,"2":2,"120":2}'};
  for(const reset of ['resetProgress()','resetAllProgress()']){
    const app=boot(saved());
    app.confirm=()=>true;
    app.$(reset);
    app.$(`openSavedProfile(${JSON.stringify({profile:'T',state:old})})`);
    assert.deepEqual(stored(app,'T:es-de:b-a:d'),[1,2,120],reset);
    assert.deepEqual([...app.$('[...doneSet]')],[1,2,120],reset);
  }
});

test('eigenen Spielstand mitten im Quiz laden: die nächste Antwort überschreibt ihn nicht',()=>{
  const app=boot({...saved(),'T:es-de:a-b:d':'[]','T:es-de:a-b:c':'{}','T:h':'[]'});
  app.$('startQuiz();cur=getActiveSet().vocab[9];markCorrect()');
  app.$(`openSavedProfile(${JSON.stringify({profile:'T',state:saved()})})`);
  assert.equal(app.$('phase'),'start');
  app.$('startQuiz();cur=getActiveSet().vocab[10];markCorrect();markCorrect()');
  assert.deepEqual(stored(app,'T:es-de:a-b:d'),[1,2,3,11]);
  assert.ok(stored(app,'T:h').some(e=>e.id==='h1'),'geladener Streak-Verlauf ist weg');
});

test('Spielstand laden lässt andere Profile in der Liste stehen',()=>{
  const app=boot({...saved(),sq_profiles:'["T","Schwester"]'});
  app.$(`restoreState(${JSON.stringify(saved())})`);
  assert.deepEqual(stored(app,'sq_profiles'),['T','Schwester']);
});

// Liegt nur auf dem Familien-Rechner (.gitignore), sonst übersprungen.
const SAVES=path.join(ROOT,'Spielstände');
const REAL=fs.existsSync(SAVES)&&fs.readdirSync(SAVES).filter(f=>f.endsWith('_spielstand.json')).map(f=>path.join(SAVES,f))[0];
test('ein echter gesicherter Spielstand kommt unverändert an',{skip:!REAL},()=>{
  const file=JSON.parse(fs.readFileSync(REAL,'utf8'));
  const app=boot();
  app.$(`openSavedProfile(${JSON.stringify(file)})`);
  const p=file.profile+':es-de:';
  assert.deepEqual([...app.$('[...doneSet]')],JSON.parse(file.state[p+'d']||file.state[p+'a-b:d']));
  assert.deepEqual({...app.$('counts')},JSON.parse(file.state[p+'c']||file.state[p+'a-b:c']));
  assert.equal(app.$('streakHistory.length'),JSON.parse(file.state[file.profile+':h']).length);
});

// ── Spanisch nach dem Schulbuch ───────────────────────────
const es1=()=>{const app=boot();app.$(`createProfile('Testkind');switchSet('es1-de')`);return app;};
const word=(app,a,u)=>app.$(`getActiveSet().vocab.find(v=>v.a===${JSON.stringify(a)}&&(!${JSON.stringify(u||'')}||v.u===${JSON.stringify(u||'')})).id`);

bookTest('Spanisch Schulbuch: Umfang und Felder stimmen',()=>{
  const v=es1().$('getActiveSet().vocab');
  assert.equal(v.length,1040);
  const per={};for(const x of v)per[x.u]=(per[x.u]||0)+1;
  assert.deepEqual(per,{1:128,2:127,3:128,4:136,5:96,6:99,7:118,8:110,9:98});
  v.forEach((x,i)=>{
    assert.equal(x.id,i+1,'IDs sind fortlaufend in Buchreihenfolge');
    assert.ok(x.a&&x.b,'leerer Eintrag '+x.id);
    for(const t of [x.a,x.ex||''])for(const [open,close] of ['¿?','¡!'])
      assert.equal(t.split(open).length,t.split(close).length,`${open}${close} fehlt: ${t}`);
    for(const u of x.also||[])assert.ok(per[u]&&u>x.u,'also '+x.id);
  });
});

bookTest('Spanisch Schulbuch: jede einzelne Form und jede Zusatzantwort zählt',()=>{
  const app=es1(),bad=[];
  const each=(dir,forms)=>{
    app.$(`setMode('${dir}')`);
    for(const v of app.$('getActiveSet().vocab'))for(const f of forms(v))
      if(!app.$(`check(${JSON.stringify(f)},getActiveSet().vocab[${v.id-1}])`))bad.push(`${dir} #${v.id}: ${f}`);
  };
  each('a-b',v=>[...(v.b.includes('(')?[]:v.b.split(/, | \/ |\? /)),...(v.ok||[])]);
  each('b-a',v=>[v.a,...v.a.split(' / ')]);
  assert.deepEqual(bad,[]);
});

bookTest('Spanisch Schulbuch: Fehler aus dem Buch sind berichtigt',()=>{
  const app=es1(),$=app.$;
  const ok=(a,ans,u)=>$(`check(${JSON.stringify(ans)},getActiveSet().vocab[${word(app,a,u)-1}])`);
  assert.ok(ok('¡En absoluto!','überhaupt nicht'));
  assert.ok(!ok('¡En absoluto!','absolut'));
  assert.ok(ok('el living','das Wohnzimmer')&&!ok('el living','das Esszimmer'));
  assert.ok(ok('el sillón','der Fauteuil')&&!ok('el sillón','der Stuhl'));
  assert.ok(ok('la silla','der Stuhl')&&ok('la silla','der Sessel'));
  assert.ok(ok('claro que','klar'));
  assert.ok(!ok('claro que','dass'));
});

// ── Eine Runde ────────────────────────────────────────────
const correct=app=>answer(app,app.$('getCorrect(cur)').split(/, | \/ /)[0]);
const next=app=>app.$('nextWord()');

bookTest('eine Runde ist überschaubar und fragt kein Wort zweimal hintereinander',()=>{
  const app=es1(),$=app.$,seen=[];
  $('startQuiz()');
  assert.equal($('pool.length'),8,'acht neue Wörter');
  while($('phase')!=='complete'){
    assert.ok(seen.length<40,'Runde endet nicht');
    seen.push($('cur.id'));
    correct(app);next(app);
  }
  for(let i=1;i<seen.length;i++)assert.notEqual(seen[i],seen[i-1],'zweimal hintereinander: '+seen);
  assert.equal($('doneSet.size'),8);
  assert.equal(Object.keys(stored(app,'Testkind:es1-de:a-b:s')).length,8,'Lernplan nicht gespeichert');
  assert.match(app._els.quizCard.innerHTML,/8 neue Wörter gelernt/);
});

test('die Auflösung bleibt stehen, bis jemand weitergeht',()=>{
  const app=boot(),timers=[];
  app.setTimeout=(f,ms)=>{timers.push([f,ms]);return 1;};
  ask(app,98,'b-a');
  answer(app,'estudiar');
  assert.equal(app.$('phase'),'ok');
  timers.forEach(([f])=>f());
  assert.equal(app.$('phase'),'ok','die App blättert von allein weiter');
  next(app);
  assert.equal(app.$('phase'),'question');
  assert.notEqual(app.$('cur.id'),98);
});

bookTest('die Auflösung zeigt Frage, Lösung und die eigene Antwort',()=>{
  const app=es1(),id=word(app,'levantarse');
  ask(app,id,'b-a','es1-de');
  answer(app,'comer');
  app.$('pickProposal(0)');
  const html=app._els.quizCard.innerHTML;
  assert.match(html,/aufstehen/);
  assert.match(html,/levantarse/);
  assert.match(html,/Du[^<]*<[^>]*>[^<]*comer/s);
  assert.match(html,/Durante la semana me levanto a las 7\./,'Beispielsatz fehlt');
});

test('ein gelerntes Wort: falsch heißt wieder von vorn, noch in dieser Runde',()=>{
  const app=boot({sq_profiles:'["T"]',sq_active:'T','T:es-de:a-b:d':'[1,2,3,4,5]','T:es-de:a-b:c':'{"1":2,"2":2,"3":2,"4":2,"5":2}'}),$=app.$;
  assert.equal($('Plan.summary({vocab:getActiveSet().vocab,done:doneSet,sched,now:Plan.nowMin()}).due'),5,'früher Gelerntes ist zur Wiederholung dran');
  ask(app,1);
  answer(app,'völliger unsinn');
  assert.deepEqual([...$('sched[1]')].slice(0,1),[0]);
  $('pickProposal(0)');
  assert.ok($('doneSet.has(1)'),'gelernt bleibt gelernt');
  assert.ok($('pool.some(v=>v.id===1)')&&$('pool[0].id')!==1,'kommt nicht wieder oder sofort');
  $('pool=[getActiveSet().vocab[0]];nextWord()');
  answer(app,'hallo');
  assert.equal($('sched[1][0]'),1);
  assert.ok(!$('Plan.isDue(sched[1],Plan.nowMin())'),'heute nicht noch einmal');
  assert.match(app._els.quizCard.innerHTML,/[Mm]orgen/);
});

test('Tippfehler: ein zweiter Versuch, die Eingabe bleibt stehen',()=>{
  const app=boot(),$=app.$;
  ask(app,98,'b-a');
  $('streak=4');
  answer(app,'estudair');
  assert.equal($('phase'),'question');
  assert.match(app._els.quizCard.innerHTML,/Fast richtig/);
  assert.match(app._els.actionBar.innerHTML,/value="estudair"/);
  answer(app,'estudiar');
  assert.equal($('phase'),'ok');
  assert.equal($('counts[98]||0'),0,'zweiter Versuch zählt nicht als gewusst');
  assert.equal($('streak'),4,'kostet den Streak aber auch nicht');
  assert.ok($('pool.some(v=>v.id===98)'),'das Wort kommt noch einmal');
});

test('zweimal vertippt ist falsch',()=>{
  const app=boot(),$=app.$;
  ask(app,98,'b-a');
  answer(app,'estudair');answer(app,'estuidar');
  assert.equal($('phase'),'proposals');
  assert.equal($('streak'),0);
});

bookTest('ein anderes Wort aus dem Set ist kein Tippfehler',()=>{
  const app=es1(),$=app.$;
  ask(app,word(app,'el té'),'b-a','es1-de');            // „der Tee“
  answer(app,'el tío');
  assert.equal($('phase'),'proposals');
  ask(app,word(app,'cansado/-a'),'b-a','es1-de');      // „müde“ — casado ist verheiratet
  answer(app,'casado');
  assert.equal($('phase'),'proposals');
});

bookTest('fehlender Artikel und fehlender Akzent werden beim Namen genannt',()=>{
  const app=es1();
  ask(app,word(app,'el árbol'),'b-a','es1-de');
  answer(app,'árbol');
  assert.match(app._els.quizCard.innerHTML,/Artikel/);
  ask(app,word(app,'el árbol'),'b-a','es1-de');
  answer(app,'el arbol');
  assert.match(app._els.quizCard.innerHTML,/Akzent/);
});

bookTest('dasselbe Wort mit zwei Bedeutungen: die andere kostet nichts',()=>{
  const app=es1(),$=app.$;
  ask(app,word(app,'el tiempo','6'),'a-b','es1-de');
  answer(app,'das Wetter');
  assert.equal($('phase'),'question');
  assert.match(app._els.quizCard.innerHTML,/Wetter.*stimmt auch.*andere Bedeutung/s);
});

bookTest('bei mehrdeutigen Wörtern hilft der Beispielsatz schon in der Frage',()=>{
  const app=es1();
  ask(app,word(app,'la cuenta','6'),'a-b','es1-de');
  assert.match(app._els.quizCard.innerHTML,/la cuenta de Twitter/);
  ask(app,word(app,'el queso'),'a-b','es1-de');
  assert.doesNotMatch(app._els.quizCard.innerHTML,/q-ex/);
  ask(app,word(app,'la cuenta','6'),'b-a','es1-de');
  assert.doesNotMatch(app._els.quizCard.innerHTML,/Twitter/,'verrät die Lösung');
});

bookTest('Auswahlantworten sind von derselben Wortart und nie auch richtig',()=>{
  const app=es1(),$=app.$;
  for(const [a,u,kind] of [['aprender','3','verb'],['la silla','3','noun'],['bonito/-a','7','other']]){
    const list=$(`makeProposals(getActiveSet().vocab[${word(app,a,u)-1}])`);
    assert.equal(list.length,4);
    for(const p of list)assert.equal(app.Answer.wordKind(p),kind,`${p} neben ${a}`);
  }
  // „guapo/-a“ heißt hübsch, aber auch schön: nicht neben „bonito/-a“ anbieten.
  $(`setMode('b-a')`);
  for(let i=0;i<40;i++)
    assert.ok(!$(`makeProposals(getActiveSet().vocab[${word(app,'bonito/-a')-1}])`).some(p=>/guapo|hermoso/.test(p)));
});

bookTest('am Ende der Runde stehen die schwierigen Wörter',()=>{
  const app=es1(),$=app.$;
  $('startQuiz()');
  const a=$('cur.a');
  $('giveUp();pickProposal(0);nextWord()');
  for(let n=0;$('phase')!=='complete'&&n<60;n++){correct(app);next(app);}
  assert.equal($('phase'),'complete');
  assert.ok(app._els.quizCard.innerHTML.includes($(`esc(${JSON.stringify(a)})`)),'schwieriges Wort fehlt');
  assert.match(app._els.actionBar.innerHTML,/startQuiz\(\)/,'nächste Runde fehlt');
});

bookTest('der Streak läuft über Runden weiter und wird erst am Schluss eingetragen',()=>{
  const app=es1(),$=app.$;
  for(let r=0;r<2;r++){$('startQuiz()');while($('phase')!=='complete'){correct(app);next(app);}}
  assert.ok($('streak')>=30);
  assert.equal($('streakHistory.length'),0);
  $('quitQuiz()');
  assert.equal($('streakHistory.length'),1);
  assert.equal(stored(app,'Testkind:h').length,1);
});

test('ist nichts fällig und nichts neu, geht freies Üben',()=>{
  const app=boot(),$=app.$;
  $(`createProfile('Testkind');activeUnits=new Set(['3']);
     getActiveSet().vocab.filter(v=>v.u==='3').forEach(v=>{doneSet.add(v.id);counts[v.id]=2;sched[v.id]=Plan.learned(Plan.nowMin());});save();renderAll()`);
  assert.match(app._els.todayCard.innerHTML,/morgen/);
  $('startQuiz()');
  assert.equal($('phase'),'question');
  const id=$('cur.id'),before=JSON.stringify($(`sched[${id}]`));
  correct(app);
  assert.equal(JSON.stringify($(`sched[${id}]`)),before,'freies Üben verschiebt den Plan nicht');
});

bookTest('Wörter mit „also“ zählen in jeder Einheit mit',()=>{
  const app=es1(),$=app.$,id=word(app,'entre');            // Unidad 5 und 7
  $(`activeUnits=new Set(['7'])`);
  assert.equal($('unitProgress().total'),$(`getActiveSet().vocab.filter(v=>v.u==='7').length`)+3);
  $(`doneSet.add(${id})`);
  assert.equal($('unitProgress().done'),1);
});

test('Sync mitten in der Runde lässt die Runde in Ruhe',()=>{
  const a=boot(saved()),b=boot(saved());
  b.$('cur=getActiveSet().vocab[9];markCorrect();markCorrect()');
  a.$('startQuiz()');
  const before=a.$('pool.map(v=>v.id).join()'),cur=a.$('cur.id');
  send(b,a);
  assert.equal(a.$('pool.map(v=>v.id).join()'),before);
  assert.equal(a.$('cur.id'),cur);
  assert.ok(a.$('sched[10]'),'Lernplan des anderen Geräts fehlt');
});

test('Reset leert auch den Lernplan, auf beiden Geräten',()=>{
  const seed={...saved(),'T:es-de:a-b:s':'{"1":[3,29000000]}','T:es-de:b-a:s':'{"9":[2,29000000]}'};
  const a=boot(seed),b=boot(seed);
  a.confirm=()=>true;
  a.$('resetProgress()');
  send(b,a);send(a,b);
  for(const app of [a,b])for(const dir of ['a-b','b-a'])assert.deepEqual(stored(app,`T:es-de:${dir}:s`),{});
  assert.equal(b.$('Object.keys(sched).length'),0);
});

test('Set wechseln beendet die Runde und sichert Zeit und Streak',()=>{
  const app=boot(),$=app.$;
  $(`createProfile('Testkind');startQuiz()`);
  correct(app);
  $(`sesElapsedMs=60000;switchSet('la-de')`);
  assert.equal($('phase'),'start');
  assert.equal($('pool.length'),0);
  assert.equal(stored(app,'Testkind:h')[0].set,'es-de');
  assert.equal(stored(app,'Testkind:t')[0].set,'es-de');
});

test('nach dem Zurückkommen läuft die Lernzeit weiter',()=>{
  const app=boot(),$=app.$;
  $(`createProfile('Testkind');startQuiz();sesElapsedMs=60000`);
  app.document.hidden=true;$('onVisibility()');
  assert.equal(stored(app,'Testkind:t').length,1);
  app.document.hidden=false;$('onVisibility()');
  assert.ok($('sesStart')>0,'Zeit nach dem Zurückkommen zählt nicht');
});

// ── Startseite ────────────────────────────────────────────
test('die Startseite zeigt alle Sets und Lernmodule als Kacheln',()=>{
  const app=boot(),html=()=>app._els.tiles.innerHTML;
  app.$(`createProfile('Testkind')`);
  for(const n of [...(HAS_BOOK?['Spanisch Schulbuch']:[]),'Spanisch 1. Klasse','Latein 3. Klasse',...app.$('getAllLearnModules().map(m=>m.name)')])
    assert.ok(html().includes(app.$(`esc(${JSON.stringify(n)})`)),n+' fehlt');
  assert.equal((html().match(/aria-pressed="true"/g)||[]).length,1);
  assert.match(app._els.todayCard.innerHTML,/Spanisch → Deutsch/);
  assert.match(app._els.todayCard.innerHTML,/Deutsch → Spanisch/);
});

test('die alte Spanisch-Liste ist als einzige Kachel grau und so benannt, bleibt aber wählbar',()=>{
  const app=boot();app.$(`createProfile('Testkind')`);
  const tiles=app._els.tiles.innerHTML.split('<li>').filter(x=>/tile is-old/.test(x));
  assert.equal(tiles.length,1);
  assert.match(tiles[0],/Spanisch 1\. Klasse/);
  assert.match(tiles[0],/Alte Liste, 378 Wörter/);
  assert.match(tiles[0],/onclick="chooseSet/);
  assert.doesNotMatch(tiles[0],/disabled/);
});

test('Einheiten: aus „Alle“ heraus wählt ein Tipp genau eine',()=>{
  const $=boot().$,on=()=>[...$('[...activeUnits]')];
  $(`createProfile('Testkind');toggleUnit('3')`);
  assert.deepEqual(on(),['3']);
  $(`toggleUnit('5')`);
  assert.deepEqual(on(),['3','5']);
  $(`toggleUnit('3');toggleUnit('5')`);
  assert.equal(on().length,$('getAllUnits().length'),'leere Auswahl heißt wieder alle');
});

bookTest('Bedienelemente sind echte Knöpfe mit Namen, ohne Emojis',()=>{
  const app=es1(),$=app.$,html=[fs.readFileSync(path.join(ROOT,'index.html'),'utf8')];
  const grab=()=>html.push(...['todayCard','tiles','quizCard','actionBar','profileMenu','settingsList','learnContent','lbStreaks','historyList','overviewPanel']
    .map(id=>app._els[id]?app._els[id].innerHTML:''));
  $(`toggleProfileMenu();showSettings();toggleOverview();renderLeaderboard()`);grab();
  $('startQuiz()');grab();$('giveUp()');grab();$('pickProposal(0)');grab();$('pool=[];nextWord()');grab();$('quitQuiz()');grab();
  $(`showLearn('epik-de')`);grab();$('flipFlashcard()');grab();$(`switchLearnTab('q')`);grab();$('pickQuiz(0)');grab();
  $(`switchLearnTab('oq')`);grab();
  const all=html.join('\n').replace(/<!--[\s\S]*?-->/g,'').replace(/<div id="milestoneBanner">[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/,'');
  assert.deepEqual(all.match(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]/gu)||[],[]);
  assert.deepEqual(all.match(/<(?:div|span)[^>]*onclick[^>]*>/g)||[],[],'klickbar, aber kein Knopf');
  for(const m of all.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g))
    assert.ok(/aria-label="[^"]+"/.test(m[1])||m[2].replace(/<[^>]*>/g,'').trim(),'Knopf ohne Namen: '+m[0].slice(0,120));
  const ids=new Set([...html[0].matchAll(/<symbol id="i-([^"]+)"/g)].map(m=>m[1]));
  for(const m of all.matchAll(/href="#i-([^"]+)"/g))assert.ok(ids.has(m[1]),'Icon fehlt: '+m[1]);
});

// ── Abgleich darf das Set nicht unter dem Kind austauschen ─
// Das andere Gerät hat zuletzt Latein geübt, hier läuft Spanisch.
const latinElsewhere=()=>({...saved(),'T:mtime':'2027-01-01T10:00:00.000Z','T:lang':'la-de'});

test('Abgleich mitten in der Runde: Set bleibt, nichts landet im falschen Set',()=>{
  const a=boot({...saved(),'T:lang':'es-de'}),b=boot(latinElsewhere());
  a.$('startQuiz()');
  send(b,a);
  a.$('afterPull();markCorrect();markCorrect()');
  assert.equal(a.$('activeSetId'),'es-de');
  assert.deepEqual(stored(a,'T:la-de:a-b:d'),[5],'spanischer Fortschritt steht bei Latein');
});

test('Bestenliste holt Stände, ohne Set und Fortschritt zu vermischen',async()=>{
  const a=boot({...saved(),'T:lang':'es-de',sq_gh_token:'x'}),b=boot(latinElsewhere());
  await new Promise(r=>setImmediate(r));        // Abgleich beim Start abwarten
  for(const open of ['showLeaderboard()','refreshLeaderboard()']){
    send(b,a);
    await a.$(open);
    a.$('save()');
    assert.deepEqual(stored(a,'T:la-de:a-b:d'),[5],open);
    assert.deepEqual(stored(a,'T:es-de:a-b:d'),[1,2,3],open);
  }
});

test('ein neues Profil vom anderen Gerät steht nach dem Abgleich zur Wahl',()=>{
  const a=boot(),b=boot(saved());
  send(b,a);
  assert.deepEqual([...a.$('profiles')],['T']);
});

test('„Jetzt abgleichen“ meldet einen Fehlschlag, statt „Fertig“ zu sagen',async()=>{
  const a=boot({...saved(),sq_gh_token:'x'});
  a._els.syncToken={...makeEl('syncToken'),value:'x'};
  a.$('sleep=()=>Promise.resolve()');
  await a.$('manualSync()');
  assert.match(a._els.syncMessage.textContent,/fehlgeschlagen/);
});

bookTest('der Artikel wird nur bei Hauptwörtern erwähnt',()=>{
  const app=es1();
  ask(app,word(app,'levantarse'),'b-a','es1-de');
  assert.doesNotMatch(app._els.quizCard.innerHTML,/Artikel/);
  ask(app,word(app,'el queso'),'b-a','es1-de');
  assert.match(app._els.quizCard.innerHTML,/mit Artikel/);
  ask(app,word(app,'el queso'),'a-b','es1-de');
  assert.match(app._els.quizCard.innerHTML,/Artikel darf fehlen/);
});

bookTest('richtig gewählt sieht nicht nach Fehler aus',()=>{
  const app=es1(),$=app.$;
  ask(app,word(app,'levantarse'),'b-a','es1-de');
  $('giveUp();pickProposal(proposals.indexOf(getCorrect(cur)))');
  assert.equal(app._els.quizCard.dataset.result,'ok');
  $('nextWord();giveUp();pickProposal(proposals.findIndex(p=>p!==getCorrect(cur)))');
  assert.equal(app._els.quizCard.dataset.result,'no');
});

bookTest('die Bedeutung eines anderen Deponens ist falsch, nicht „stimmt auch“',()=>{
  const app=es1();
  app.$(`switchSet('la3-de')`);
  ask(app,word(app,'comitari 1, Dep.'),'a-b','la3-de');
  answer(app,'vergessen');
  assert.equal(app.$('phase'),'proposals');
});

bookTest('„sie (Einzahl)“: ellas ist falsch, ella richtig',()=>{
  const app=es1();
  ask(app,word(app,'ella'),'b-a','es1-de');
  answer(app,'ellas');
  assert.equal(app.$('phase'),'proposals');
});

bookTest('der Schrägstrich bleibt beim Wort davor, statt in die nächste Zeile zu rutschen',()=>{
  const app=es1(),card=()=>app._els.quizCard.innerHTML;
  const v=app.$(`getActiveSet().vocab.find(v=>v.a.includes(' / ')&&v.b.includes(' / '))`);
  ask(app,v.id,'a-b','es1-de');
  assert.ok(card().includes(v.a.replace(' / ','\u00a0/ ')),'Frage');
  answer(app,'völliger unsinn');
  app.$('pickProposal(proposals.indexOf(getCorrect(cur)))');
  assert.ok(card().includes(v.b.replace(' / ','\u00a0/ ')),'Lösung');
});

// ── Private Sets aus dem Saves-Repo ───────────────────────
// Das Schulbuch-Set darf nicht öffentlich sein. Es liegt im privaten Repo
// und kommt mit dem Abgleich aufs Gerät.
const PRIV={id:'privat-x',name:'Privates Set',langA:'Spanisch',langB:'Deutsch',unitName:'Unidad',stripArticlesOnB:true,
  vocab:[{id:1,a:'el gato',b:'die Katze',u:'1'},{id:2,a:'la mesa',b:'der Tisch',u:'2'}]};
function serve(app,sets,sha='s1'){
  const hits=[];
  const ok=body=>Promise.resolve({ok:true,status:200,json:()=>Promise.resolve(body)});
  app.fetch=(u,o)=>{
    u=String(u);hits.push(u);
    if(/contents\/sets$/.test(u))return sets===null?Promise.resolve({ok:false,status:404})
      :ok(Object.keys(sets).map(n=>({type:'file',name:n,sha})));
    const f=/contents\/sets\/(.+)$/.exec(u);
    if(f)return ok(sets[f[1]]);
    return Promise.resolve({ok:false,status:404});     // noch keine Spielstände
  };
  return hits;
}
const dump=app=>{const o={};for(let i=0;i<app.localStorage.length;i++){const k=app.localStorage.key(i);o[k]=app.localStorage.getItem(k);}return o;};
const withToken=()=>boot({...saved(),sq_gh_token:'x'});

test('ein privates Set kommt mit dem Abgleich und bleibt offline da',async()=>{
  const a=withToken();
  await new Promise(r=>setImmediate(r));
  let hits=serve(a,{'privat-x.json':PRIV});
  await a.$('pullFromGitHub()');
  a.$('afterPull()');
  assert.match(a._els.tiles.innerHTML,/Privates Set/);
  a.$(`switchSet('privat-x');cur=getActiveSet().vocab[0];phase='question';markCorrect();markCorrect()`);
  assert.deepEqual(stored(a,'T:privat-x:a-b:d'),[1]);
  // Unverändert heißt: nicht noch einmal laden.
  hits=serve(a,{'privat-x.json':PRIV});
  await a.$('pullFromGitHub()');
  assert.equal(hits.filter(u=>u.includes('privat-x')).length,0);
  // Neustart ohne Netz
  const b=boot(dump(a));
  assert.equal(b.$('getActiveSet().name'),'Privates Set');
  assert.deepEqual([...b.$('[...doneSet]')],[1]);
});

test('eine neue Fassung des privaten Sets ersetzt die alte',async()=>{
  const a=withToken();
  await new Promise(r=>setImmediate(r));
  serve(a,{'privat-x.json':PRIV});await a.$('pullFromGitHub()');
  serve(a,{'privat-x.json':{...PRIV,vocab:[...PRIV.vocab,{id:3,a:'el sol',b:'die Sonne',u:'2'}]}},'s2');
  await a.$('pullFromGitHub()');
  assert.equal(a.$(`getSet('privat-x').vocab.length`),3);
  assert.equal(a.$(`getAllSets().filter(s=>s.id==='privat-x').length`),1);
});

test('kaputte oder fehlende private Sets stören den Abgleich nicht',async()=>{
  for(const sets of [null,{'privat-x.json':{id:'privat-x',name:'x',vocab:[]}},{'privat-x.json':'Unsinn'},{'anders.json':PRIV},{'es-de.json':{...PRIV,id:'es-de'}}]){
    const a=withToken();
    await new Promise(r=>setImmediate(r));
    serve(a,sets);
    await a.$('pullFromGitHub()');
    assert.equal(a.$('syncError'),'',JSON.stringify(sets).slice(0,40));
    assert.ok(!a.$(`getAllSets().some(s=>s.id==='privat-x')`));
    assert.equal(a.$(`getSet('es-de').name`),'Spanisch 1. Klasse','mitgeliefertes Set wurde ersetzt');
  }
});

test('private Sets stehen nicht im gemeinsamen Spielstand',async()=>{
  const a=withToken();
  await new Promise(r=>setImmediate(r));
  serve(a,{'privat-x.json':PRIV});await a.$('pullFromGitHub()');
  assert.doesNotMatch(JSON.stringify(a.$('buildLocalSnapshot()')),/Privates Set|sq_set/);
});

test('ein Gerät ohne das Set schreibt keinen Fortschritt unter dessen Namen',async()=>{
  const a=withToken();
  await new Promise(r=>setImmediate(r));
  serve(a,{'privat-x.json':PRIV});await a.$('pullFromGitHub()');
  a.$(`switchSet('la-de');switchSet('privat-x');save()`);
  // Ältere Fassungen lesen nur „lang“ und kennen das Set nicht.
  assert.equal(a.localStorage.getItem('T:lang'),'la-de');
  // Neue Fassung ohne Token: Spielstand ja, Set nein.
  const o=dump(a);delete o['sq_set:privat-x'];
  const b=boot(o);
  assert.equal(b.$('activeSetId'),'la-de');
  b.$('save()');
  assert.equal(b.localStorage.getItem('T:privat-x:a-b:d')||'[]','[]');
  assert.equal(b.localStorage.getItem('T:lang'),'la-de');
});

// ── Training: Lückensätze, Verben, Grammatik ──────────────
const TR={id:'tr-x',name:'Training X',kind:'training',langA:'Spanisch',langB:'Spanisch',unitName:'Unidad',
  verbs:{tener:{de:'haben',f:['tengo','tienes','tiene','tenemos','tenéis','tienen']}},
  vocab:[
    {id:1,t:'gap',u:'1',a:'Normalmente me ___ tarde.',b:'levanto',h:'levantarse',v:'levantarse',de:'Ich stehe gewöhnlich spät auf.',src:'Nr. 11 (ana), Nr. 12 (bob)'},
    {id:2,t:'verb',u:'1',a:'tener',b:'tenemos',p:3},
    {id:3,t:'quiz',u:'1',a:'Madrid ___ en España.',b:'está',opts:['es','hay'],de:'Madrid liegt in Spanien.',x:'Wo etwas ist: estar.'},
    {id:4,t:'gap',u:'2',a:'Ella ___ cansada.',b:'está',h:'estar',de:'Sie ist müde.'},
    {id:5,t:'verb',u:'2',a:'tener',b:'tiene',p:2}]};
const training=()=>{const app=boot();app.$(`installPrivateSet(${JSON.stringify(TR)});createProfile('Testkind');switchSet('tr-x')`);return app;};
const task=(app,id)=>app.$(`startQuiz();pool=[getActiveSet().vocab.find(v=>v.id===${id}),...pool.filter(v=>v.id!==${id})];pick();render()`);
const card=app=>app._els.quizCard.innerHTML,bar=app=>app._els.actionBar.innerHTML;

test('Lückensatz: Satz, deutsche Hilfe und Grundform, danach der ganze Satz',()=>{
  const app=training();task(app,1);
  assert.match(card(app),/Normalmente me <span class="gap"[^>]*>[^<]*<\/span> tarde\./);
  assert.match(card(app),/Ich stehe gewöhnlich spät auf\./);
  assert.match(card(app),/levantarse/);
  assert.doesNotMatch(card(app),/levanto|___/);
  answer(app,'levanto');
  assert.equal(app.$('result.ok'),true);
  assert.match(card(app),/Normalmente me <b>levanto<\/b> tarde\./);
  assert.match(card(app),/Tatoeba Nr\. 11 \(ana\), Nr\. 12 \(bob\)/);
});

test('Lückensatz: das Wort vor der Lücke darf mitgetippt sein',()=>{
  const app=training();task(app,1);
  answer(app,'me levanto');
  assert.equal(app.$('result.ok'),true);
});

test('Verben: Person und Grundform, das Pronomen darf dabeistehen',()=>{
  const app=training();
  for(const a of ['tenemos','nosotros tenemos','Nosotras tenemos']){
    task(app,2);
    assert.match(card(app),/tener/);assert.match(card(app),/nosotros/);assert.match(card(app),/haben/);
    answer(app,a);
    assert.equal(app.$('result.ok'),true,a);
  }
  assert.match(card(app),/tengo/);assert.match(card(app),/tenéis/);
});

test('Verben: die falsche Person ist ein Fehler, kein Tippfehler',()=>{
  const app=training();
  for(const a of ['tienes','tene','tiener']){
    task(app,5);answer(app,a);
    assert.equal(app.$('phase'),'ok',a);
    assert.equal(app.$('result.ok'),false,a);
    assert.match(card(app),/Leider falsch/);
    assert.match(card(app),new RegExp(a));
  }
  assert.ok(app.$('pool.some(v=>v.id===5)'),'kommt in der Runde nicht wieder');
});

test('Training: ein fehlender Akzent gibt einen zweiten Versuch, auch wenn „esta“ ein Wort ist',()=>{
  const app=training();task(app,4);
  answer(app,'esta');
  assert.equal(app.$('phase'),'question');
  assert.match(card(app),/Akzente/);
  answer(app,'está');
  assert.equal(app.$('result.kind'),'second');
});

test('Grammatik-Quiz: antippen statt tippen, mit Erklärung',()=>{
  const app=training();task(app,3);
  assert.doesNotMatch(bar(app),/id="ai"/);
  assert.equal((bar(app).match(/class="p-btn"/g)||[]).length,3);
  app.$('pickOption(options.indexOf("es"))');
  assert.equal(app.$('result.ok'),false);
  assert.match(card(app),/Wo etwas ist: estar\./);
  task(app,3);
  app.$('pickOption(options.indexOf("está"));');
  assert.equal(app.$('result.ok'),true);
  assert.equal(app.$('counts[3]'),1);
  assert.match(card(app),/Wo etwas ist: estar\./);
});

test('Training: Bereich wählen statt Richtung, die Wahl bleibt gespeichert',()=>{
  const app=training(),home=()=>app._els.todayCard.innerHTML;
  assert.doesNotMatch(home(),/→/);
  for(const n of ['Alles','Lücken','Verben','Grammatik'])assert.match(home(),new RegExp(n));
  assert.match(home(),/0 von 5 Aufgaben/);
  app.$(`setArea('verb')`);
  assert.match(home(),/0 von 2 Aufgaben/);
  assert.match(bar(app),/2 Aufgaben/);
  app.$('startQuiz()');
  assert.deepEqual([...app.$('pool.map(v=>v.t)')],['verb','verb']);
  app.$(`quitQuiz();switchSet('es-de')`);
  assert.match(home(),/Spanisch → Deutsch/);assert.match(home(),/Wörtern gelernt/);
  app.$(`switchSet('tr-x')`);
  assert.equal(app.$('area'),'verb');
});

test('Training: eine ganze Runde mit Fehlern läuft durch und zählt nicht als Wörter',()=>{
  const app=training();
  app.$(`startQuiz();
    markWrong('x');nextWord();
    for(let i=0;i<99&&phase!=='complete';i++){markCorrect();nextWord();}`);
  assert.equal(app.$('phase'),'complete');
  assert.match(card(app),/5 neue Aufgaben gelernt/);
  assert.equal(stored(app,'Testkind:tr-x:a-b:d').length,5);
  assert.equal(app.$(`computeLeaderboardData().find(x=>x.name==='Testkind').doneCount`),0);
  app.$('quitQuiz();setMode("a-b");toggleOverview()');
  assert.doesNotMatch(app._els.overviewPanel.innerHTML,/→/);
  assert.match(app._els.overviewPanel.innerHTML,/3 Aufgaben/);
});

test('Verben: fehlt nur me, te, se …, gibt es einen zweiten Versuch',()=>{
  const app=training();
  app.$(`BUILTIN_SETS.find(s=>s.id==='tr-x').vocab.push({id:6,t:'verb',u:'1',a:'levantarse',b:'me levanto',p:0})`);
  for(const a of ['levanto','yo levanto']){
    task(app,6);answer(app,a);
    assert.equal(app.$('phase'),'question',a);
    assert.match(card(app),/fehlt noch me, te, se/);
  }
  task(app,6);answer(app,'yo me levanto');
  assert.equal(app.$('result.ok'),true);
});

test('Eigene Vokabeln lassen sich nicht ins Training mischen',()=>{
  const app=training();
  app.document.getElementById('importMergeCheck').checked=true;
  app.$('toggleMergeTarget()');
  assert.match(app._els.importMergeSet.innerHTML,/es-de/);
  assert.doesNotMatch(app._els.importMergeSet.innerHTML,/tr-x/);
});

// ── Inhalt des Spanisch-Trainings ─────────────────────────
const taskSet=app=>JSON.parse(app.$(`JSON.stringify(getBuiltinSet('es-training'))`));

test('Spanisch-Training: jede Aufgabe ist vollständig, IDs sind eindeutig',()=>{
  const s=taskSet(boot()),ids=new Set();
  assert.ok(s.vocab.length>800);
  for(const v of s.vocab){
    const at=`${v.id} ${v.a}`;
    assert.ok(!ids.has(v.id),at);ids.add(v.id);
    assert.equal(Math.floor(v.id%10000/1000),+v.u,at+': ID passt nicht zur Unidad');
    assert.ok(v.b&&v.b.trim()===v.b,at);
    if(v.t==='gap'){assert.equal(v.a.split('___').length,2,at);assert.ok(v.de,at);}
    else if(v.t==='verb')assert.equal(s.verbs[v.a].f[v.p],v.b,at);
    else if(v.t==='quiz'){
      assert.ok(v.x,at);assert.ok(v.de||!v.a.includes('___'),at);
      assert.equal(new Set([v.b,...v.opts]).size,v.opts.length+1,at);
    }else assert.fail(at);
    if(v.v)assert.ok(s.verbs[v.v].f.some(f=>f.split(' ').pop()===v.b.toLowerCase()),at+': Form fehlt in der Tabelle');
  }
  for(let u=1;u<=9;u++)for(const t of ['gap','verb','quiz'])
    assert.ok(s.vocab.filter(v=>v.u===String(u)&&v.t===t).length>=10,`Unidad ${u}: zu wenig ${t}`);
});

test('Spanisch-Training: jede richtige Antwort zählt, keine Frage verrät die Lösung',()=>{
  const app=training();app.$(`switchSet('es-training');startQuiz()`);
  const bad=JSON.parse(app.$(`JSON.stringify(getActiveSet().vocab.filter(v=>{
    cur=v;options=v.t==='quiz'?[v.b,...v.opts]:[];
    const shown=renderTask().replace(/<[^>]*>/g,' ').toLowerCase(),b=v.b.toLowerCase();
    const leak=v.t!=='quiz'&&v.b.length>3&&!(v.h||'').toLowerCase().includes(b)&&(' '+shown.replace(/[^\\p{L}]+/gu,' ')+' ').includes(' '+b+' ');
    return !checkTask(v.b,v)||leak||(v.t==='quiz'&&v.opts.some(o=>o===v.b));
  }).map(v=>v.id+' '+v.a))`));
  assert.deepEqual(bad,[]);
});

test('Spanisch-Training: jede Runde mischt alle drei Bereiche',()=>{
  const app=training();app.$(`switchSet('es-training');startQuiz()`);
  assert.deepEqual([...new Set(JSON.parse(app.$('JSON.stringify(pool.map(v=>v.t))')))].sort(),['gap','quiz','verb']);
  assert.match(card(app),/./);
});

test('Lückensatz: die Formentabelle hebt die gefragte Form hervor',()=>{
  const app=training();app.$(`switchSet('es-training')`);
  const id=app.$(`getActiveSet().vocab.find(v=>v.t==='gap'&&v.v==='llamarse'&&v.b==='llamas').id`);
  app.$(`startQuiz();pool=[getActiveSet().vocab.find(v=>v.id===${id})];pick();render();markWrong('llamo')`);
  assert.match(card(app),/class="is-it"><b>te llamas<\/b>/);
  assert.equal((card(app).match(/is-it/g)||[]).length,1);
});

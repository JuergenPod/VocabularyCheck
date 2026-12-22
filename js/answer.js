// ═══════════════════════════════════════════════════════════
// ANTWORT-PRÜFUNG — reine Logik, kein DOM, kein State
// ═══════════════════════════════════════════════════════════
// Hier entscheidet sich, ob ein Kind „richtig" oder „falsch" zu sehen
// bekommt. Ein Fehler an dieser Stelle stürzt nicht ab, er lügt nur —
// deshalb liegt die Regel getrennt und getestet (js/answer.test.js).
(function(root){
'use strict';

// Deutsche Artikel am Wortanfang. Nur relevant, wenn das Set für diese
// Seite stripArticles gesetzt hat — im Lateinischen gibt es keine.
const ARTICLES=/^(der|die|das|ein|eine|einen|dem|den|des)\s+/i;

// Kleinschreibung, Satzzeichen weg, Mehrfach-Leerzeichen zu einem.
// Umlaute und Akzente bleiben: "für" ist nicht "fur", und ein Kind,
// das "el árbol" schreibt, hat etwas anderes gelernt als "el arbol".
// "um ... herum" und "um...herum" sind dasselbe: Auslassungspunkte trennen.
// Das iPhone macht aus "geht's" ein "geht’s": Apostrophe zählen nicht.
function norm(s){
  return String(s).normalize('NFC').toLowerCase().replace(/\.{2,}|…/g,' ').replace(/[.,;:!?¡¿'’‘`´]/g,'')
    .replace(/\s*\/\s*/g,'/').replace(/\s+/g,' ').trim();
}

function prepare(s,stripArticles){
  const n=norm(s);
  return stripArticles?n.replace(ARTICLES,''):n;
}

// ── Vom gedruckten Eintrag zu den gültigen Antworten ──────
// Die Sets übernehmen die Schreibweise des Schulbuchs, samt Zusätzen, die
// niemand tippt: "addere 3", "(einfaches) Volk", "und; bei Vergleichen: wie".
// Statt die Daten umzuschreiben, wird hier zerlegt. So bleibt die Anzeige
// wie im Buch, und die Zusätze dürfen dastehen oder fehlen.

// Trennzeichen zählen nur außerhalb von Klammern.
const OUTSIDE='(?![^(]*\\))';
const SEP_MEANING=new RegExp('[,;]'+OUTSIDE+'|\\?\\s+(?=\\S)'+OUTSIDE);
const SEP_SEGMENT=new RegExp(';'+OUTSIDE);
const SEP_SLASH=new RegExp('\\s\\/\\s'+OUTSIDE);

// "der / die Schüler": das "der" davor ist keine eigene Bedeutung.
const BARE_ARTICLE=/^(der|die|das|ein|eine|el|la|los|las)$/i;

function pieces(correct,grammar){
  let s=String(correct);
  const out=[];
  if(grammar){
    // Vor dem Trennen weg, sonst wird "Dep." aus "comitari 1, Dep." zur Antwort.
    const bare=s.replace(/,?\s*\(?\b(?:Semidep|Dep)\.\)?/g,'');
    if(bare!==s){out.push(s);s=bare;}
  }
  if(!s.includes(','))out.push(s);          // "sobald; wo" komplett abgetippt
  for(const segment of s.split(SEP_SEGMENT)){
    // "er, sie, es sagt" sind drei Formen eines Verbs, keine Liste.
    const verb=/^\s*er, sie, es (\S.*)$/.exec(segment);
    if(verb){for(const p of ['er','sie','es'])out.push(p+' '+verb[1]);continue;}
    for(const meaning of segment.split(SEP_MEANING)){
      out.push(meaning);
      const parts=meaning.split(SEP_SLASH).map(x=>x.trim());
      if(parts.length>1)out.push(parts.join(' '),...parts.filter(x=>!BARE_ARTICLE.test(x)));
    }
  }
  return out;
}

// "bonito/-a" meint bonito und bonita, "nosotros/-as" auch nosotras.
const ENDING=/(\p{L}+)\/-(as?)(?!\p{L})/u;
function bothForms(s){
  const m=ENDING.exec(s);
  if(!m)return[];
  const put=x=>s.replace(ENDING,()=>x),fem=m[1].replace(/os?$/,'')+m[2];
  return[put(m[1]),put(fem),put(m[1]+'/'+m[2]),put(m[1]+'/'+fem),put(m[1]+' '+fem)];
}

// Jede Regel liefert Kurzformen zusätzlich, sie ersetzt nie das Original.
const SHORTEN=[
  s=>[s.replace(/\((\p{L}+)-\)\s*(\p{L})/gu,'$1$2')],               // das (Geburts-)Datum
  s=>[s.replace(/\s*\([^)]*\)\s*/g,' '),s.replace(/[()]/g,'')],      // (einfaches) Volk
  s=>[s.replace(/^\s*(?:Pl|jmd|jmdn|jmdm|etw)\.\s+/i,'')],          // Pl. das Gebiet
  s=>[s.replace(/^[^:]+:\s+(?=\S)/,'')],                             // bei Vergleichen: wie
  s=>[s.replace(/(\p{L})-\s*$/u,'$1')],                              // Lieblings-
  s=>[s.replace(/(\p{L}+)\/(\p{L}+)/gu,'$1'),s.replace(/(\p{L}+)\/(\p{L}+)/gu,'$2')], // leb/lebt wohl
  bothForms                                                          // zuletzt: "bonito/a" nicht weiter zerlegen
];
const SHORTEN_GRAMMAR=[
  s=>[s.replace(/\s+\+\s.*$/,'')],                                  // praeter + Akk.
  s=>[s.replace(/\s+\d[A-Z]?\s*$/,'')],                             // addere 3, deficere 3M
  s=>[s.replace(/\s+[mfn]\.(?:\/[mfn]\.)*\s*$/,'')],              // aetas f., custos m./f.
  s=>[s.replace(/^\s*-/,'')]                                         // -ne
];

/**
 * Alle Antworten, die für einen gedruckten Eintrag als richtig zählen.
 * "das Haus, die Wohnung" sind zwei gültige Antworten, nicht eine lange.
 * @param {string} correct
 * @param {boolean} stripArticles
 * @param {boolean} [grammar]  Seite führt Grammatik-Zusätze (Set-Metadatum)
 */
function alternatives(correct,stripArticles,grammar){
  // Für Auswahlantworten und Hinweise wird das ganze Set durchsucht, also
  // jeder Eintrag nur einmal zerlegen.
  const key=(stripArticles?1:0)+(grammar?2:0)+'|'+correct;
  let out=cache.get(key);
  if(!out){
    let forms=[...new Set(pieces(correct,!!grammar))];
    for(const rule of grammar?SHORTEN.concat(SHORTEN_GRAMMAR):SHORTEN)
      forms=[...new Set(forms.concat(...forms.map(rule)))];
    out=[...new Set(forms.map(s=>prepare(s,stripArticles)).filter(Boolean))];
    cache.set(key,out);
  }
  return out.slice();
}
const cache=new Map();

// Haben zwei deutsche Einträge eine Bedeutung gemeinsam? Dann ist die Frage
// danach mehrdeutig. Artikel zählen mit: "der Morgen" ist nicht "morgen".
function sharesMeaning(x,y){
  const a=new Set(alternatives(x,false));
  return alternatives(y,false).some(m=>a.has(m));
}

/**
 * Passt die angezeigte Frage auch auf einen anderen Eintrag? Dann ist dessen
 * Lösung nicht falsch. Ein Zusatz am Ende grenzt ein und zählt mit: Auf
 * „sie (Einzahl)“ ist ellas falsch, auf ein bloßes „Hallo!“ stimmt auch ¡Diga!.
 */
function fitsQuestion(question,other,grammar){
  const known=new Set(alternatives(other,false,grammar));
  return String(question).split(SEP_MEANING).some(q=>
    (/\)\s*$/.test(q)?[norm(q)]:alternatives(q,false,grammar)).some(x=>known.has(x)));
}

/**
 * @param {string} input           was das Kind getippt hat
 * @param {string} correct         Lösung, ggf. mit Komma-Alternativen
 * @param {boolean} stripArticles  darf der Artikel fehlen?
 * @param {boolean} [grammar]      dürfen Zusätze wie "3" oder "f." fehlen?
 * @returns {boolean}
 */
function matches(input,correct,stripArticles,grammar){
  if(!String(input).trim())return false;
  return alternatives(correct,!!stripArticles,grammar).includes(prepare(input,!!stripArticles));
}

// ── Fast richtig ──────────────────────────────────────────
const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ß/g,'ss');
const ANY_ARTICLE=/^(der|die|das|ein|eine|el|la|los|las|un|una)\s+/;
const bare=s=>s.replace(ANY_ARTICLE,'');

// Tippfehler zählen: fehlender, falscher, zusätzlicher oder vertauschter Buchstabe.
function distance(a,b){
  const d=Array.from({length:a.length+1},(_,i)=>[i]);
  for(let j=1;j<=b.length;j++)d[0][j]=j;
  for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++){
    d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
    if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1);
  }
  return d[a.length][b.length];
}

/**
 * Was fehlt der Antwort noch? Gibt den Grund zurück, damit die App gezielt
 * auf einen zweiten Versuch hinweisen kann, statt nur „falsch“ zu sagen.
 * @returns {'article'|'accent'|'typo'|null}
 */
function nearMiss(input,correct,stripArticles,grammar){
  const x=prepare(input,!!stripArticles),forms=alternatives(correct,!!stripArticles,grammar);
  if(!x||forms.includes(x))return null;
  if(!stripArticles&&bare(x)&&forms.some(f=>bare(f)===bare(x)))return'article';
  if(forms.some(f=>fold(f)===fold(x)))return'accent';
  const close=forms.some(f=>{
    const p=fold(bare(x)),q=fold(bare(f));
    return q.length>=4&&distance(p,q)<=(q.length>=8?2:1);
  });
  return close?'typo':null;
}

// ── Wortart ───────────────────────────────────────────────
// Grob aus der deutschen Seite gelesen. Dient nur dazu, passende falsche
// Antworten zur Auswahl zu stellen: zu einem Verb andere Verben.
const NOT_VERBS=/^(gegen|neben|zwischen|wegen|morgen|gestern|sieben|offen|sondern|gern|modern|zusammen|hinten|oben|unten|außen|innen|draußen|drinnen|trocken|zufrieden|verschieden|selten|golden)$/;
function wordKind(b){
  const first=String(b).split(/[,;]|\s\/\s/)[0].replace(/\([^)]*\)/g,'').trim();
  if(/^(der|die|das)\s/i.test(first))return'noun';
  if(/[!?…]/.test(first))return'phrase';
  const last=first.split(/\s+/).pop();
  if(/^(sein|tun)$/.test(last))return/^sein, ihr/.test(b)?'other':'verb';      // „suus“: Pronomen
  if(/^[a-zäöüß]+(en|ern|eln)$/.test(last)&&!NOT_VERBS.test(last))return'verb';
  return'other';
}

const API={norm,prepare,alternatives,matches,sharesMeaning,fitsQuestion,nearMiss,wordKind,ARTICLES};
if(typeof module!=='undefined'&&module.exports)module.exports=API;
root.Answer=API;
})(typeof globalThis!=='undefined'?globalThis:this);

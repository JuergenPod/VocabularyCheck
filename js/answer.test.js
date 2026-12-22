const test=require('node:test');
const assert=require('node:assert');
const A=require('./answer.js');

const STRIP=true, KEEP=false;

// ── Normalisierung ────────────────────────────────────────
test('Groß-/Kleinschreibung und Leerzeichen sind egal',()=>{
  assert.equal(A.norm('  Das   HAUS '),'das haus');
});

test('Satzzeichen werden ignoriert',()=>{
  assert.equal(A.norm('¿Qué?'),'qué');
  assert.equal(A.norm('ja, gut!'),'ja gut');
});

test('Umlaute und Akzente bleiben erhalten',()=>{
  // "fur" ist nicht "für", und "arbol" ist nicht "árbol" — wer das
  // wegnormalisiert, lobt das Kind für einen Fehler.
  assert.equal(A.norm('Für'),'für');
  assert.notEqual(A.norm('árbol'),A.norm('arbol'));
  assert.ok(A.matches('für','für',KEEP));
  assert.ok(!A.matches('fur','für',KEEP));
  assert.ok(!A.matches('el arbol','el árbol',KEEP));
});

// ── Artikel ───────────────────────────────────────────────
test('Artikel optional: mit und ohne wird akzeptiert',()=>{
  assert.ok(A.matches('das Haus','das Haus',STRIP));
  assert.ok(A.matches('Haus','das Haus',STRIP));
  assert.ok(A.matches('das Haus','Haus',STRIP));
});

test('Artikel erforderlich: ohne Artikel ist falsch',()=>{
  assert.ok(A.matches('das Haus','das Haus',KEEP));
  assert.ok(!A.matches('Haus','das Haus',KEEP));
});

test('alle deutschen Artikelformen werden erkannt',()=>{
  for(const art of ['der','die','das','ein','eine','einen','dem','den','des']){
    assert.ok(A.matches(`${art} Haus`,'Haus',STRIP),art+' fehlt');
  }
});

test('nur der führende Artikel fällt weg',()=>{
  // "Haus der Sonne" darf nicht zu "Haus Sonne" werden.
  assert.equal(A.prepare('das Haus der Sonne',STRIP),'haus der sonne');
});

test('artikelähnlicher Wortanfang bleibt stehen',()=>{
  // "Diener" fängt mit "die" an, ist aber kein Artikel — das \s+ schützt.
  assert.equal(A.prepare('Diener',STRIP),'diener');
  assert.ok(A.matches('Diener','Diener',STRIP));
});

// ── Komma-Alternativen (Commit d36ba98) ───────────────────
test('jede Komma-Alternative zählt einzeln als richtig',()=>{
  const sol='das Haus, die Wohnung, das Gebäude';
  assert.ok(A.matches('das Haus',sol,STRIP));
  assert.ok(A.matches('die Wohnung',sol,STRIP));
  assert.ok(A.matches('Gebäude',sol,STRIP));
});

test('Komma-Alternativen funktionieren auch ohne Artikel-Strippen',()=>{
  assert.ok(A.matches('venire','venire, kommen',KEEP));
  assert.ok(A.matches('kommen','venire, kommen',KEEP));
});

test('ein Eintrag ohne Komma darf auch komplett abgetippt werden',()=>{
  for(const s of ['sobald; wo','wer? was?','und; bei Vergleichen: wie'])assert.ok(A.matches(s,s,STRIP),s);
});

test('die ganze Liste auf einmal ist nicht die Antwort',()=>{
  // Wer alles abschreibt, hat nicht eine Vokabel gewusst.
  assert.ok(!A.matches('das Haus, die Wohnung','das Haus, die Wohnung',STRIP));
});

test('Leerlauf zwischen Kommas erzeugt keine leere Alternative',()=>{
  assert.deepEqual(A.alternatives('Haus, ,Wohnung',KEEP),['haus','wohnung']);
  assert.ok(!A.matches('','Haus, ,Wohnung',KEEP));
});

// ── Leere und kaputte Eingaben ────────────────────────────
test('leere Eingabe ist nie richtig',()=>{
  assert.ok(!A.matches('','Haus',STRIP));
  assert.ok(!A.matches('   ','Haus',STRIP));
  assert.ok(!A.matches('','',STRIP));
});

test('nur Satzzeichen ist nicht richtig',()=>{
  // norm() macht daraus "", was sonst versehentlich auf eine leere
  // Alternative passen könnte.
  assert.ok(!A.matches('...','Haus',STRIP));
});

test('Zahlen und Nicht-Strings stürzen nicht ab',()=>{
  assert.ok(A.matches('42',42,KEEP));
  assert.ok(!A.matches('x',null,KEEP));
});

// ── Beide Richtungen ──────────────────────────────────────
test('Richtung bestimmt, ob Artikel optional sind',()=>{
  // Spanisch→Deutsch: Artikel im Deutschen optional.
  assert.ok(A.matches('Haus','das Haus',STRIP));
  // Deutsch→Spanisch: "la casa" ohne Artikel bleibt falsch, weil die
  // Regel nur deutsche Artikel kennt und für diese Seite aus ist.
  assert.ok(!A.matches('casa','la casa',KEEP));
  assert.ok(A.matches('la casa','la casa',KEEP));
});

// ── Schreibweisen aus dem Schulbuch ───────────────────────
// Das Buch druckt Zusätze mit ab, die niemand tippt. Sie dürfen in der
// Antwort stehen, aber ihr Fehlen ist kein Fehler.
const GRAMMAR=true;

test('Grammatik-Zusätze dürfen fehlen, wenn das Set sie führt',()=>{
  for(const [input,sol] of [
    ['addere','addere 3'],['deficere','deficere 3M'],['aetas','aetas f.'],
    ['custos','custos m./f.'],['comitari','comitari 1, Dep.'],
    ['reverti','reverti 3, Semidep.'],['proficisci','proficisci (Dep.)'],
    ['praeter','praeter + Akk.'],['ne','-ne / nonne']
  ])assert.ok(A.matches(input,sol,KEEP,GRAMMAR),`„${input}“ für „${sol}“ abgelehnt`);
});

test('Grammatik-Zusätze dürfen weiterhin mitgetippt werden',()=>{
  assert.ok(A.matches('addere 3','addere 3',KEEP,GRAMMAR));
  assert.ok(A.matches('aetas f.','aetas f.',KEEP,GRAMMAR));
  assert.ok(A.matches('comitari 1, Dep.','comitari 1, Dep.',KEEP,GRAMMAR));
});

test('der Grammatik-Zusatz allein ist keine Antwort',()=>{
  assert.ok(!A.matches('Dep.','comitari 1, Dep.',KEEP,GRAMMAR));
  assert.ok(!A.matches('3','addere 3',KEEP,GRAMMAR));
});

test('ohne Grammatik-Angabe im Set bleibt eine Zahl Teil der Antwort',()=>{
  assert.ok(!A.matches('Kapitel','Kapitel 3',KEEP));
});

test('Strichpunkt und Schrägstrich trennen Bedeutungen wie ein Komma',()=>{
  assert.ok(A.matches('und','und; bei Vergleichen: wie',STRIP));
  assert.ok(A.matches('wo','sobald; wo',STRIP));
  assert.ok(A.matches('Freund','der Freund / die Freundin',STRIP));
  assert.ok(A.matches('die Freundin','der Freund / die Freundin',STRIP));
  assert.ok(A.matches('der Freund / die Freundin','der Freund / die Freundin',STRIP));
});

test('ein Artikel vor dem Schrägstrich ist keine eigene Bedeutung',()=>{
  assert.ok(!A.matches('der','der / die Schüler',KEEP));
  assert.ok(A.matches('die Schüler','der / die Schüler',KEEP));
});

test('Schrägstrich im Wort bietet beide Formen an',()=>{
  assert.ok(A.matches('leb wohl','leb/lebt wohl',STRIP));
  assert.ok(A.matches('lebt wohl','leb/lebt wohl',STRIP));
});

test('Eingeklammertes darf fehlen oder dastehen',()=>{
  assert.ok(A.matches('Volk','(einfaches) Volk',STRIP));
  assert.ok(A.matches('einfaches Volk','(einfaches) Volk',STRIP));
  assert.ok(A.matches('cum','cum (+ Ablativ)',KEEP));
  assert.ok(A.matches('Fragepartikel','Fragepartikel (unübersetzt / nicht)',STRIP));
});

test('Vorspann wie „Pl.“, „jmdn.“ oder „bei Vergleichen:“ darf fehlen',()=>{
  assert.ok(A.matches('das Gebiet','das Ende, die Grenze; Pl. das Gebiet',STRIP));
  assert.ok(A.matches('fragen','suchen, jmdn. fragen',STRIP));
  assert.ok(A.matches('wie','und; bei Vergleichen: wie',STRIP));
});

test('zwei Fragewörter hintereinander zählen einzeln',()=>{
  assert.ok(A.matches('wer','wer? was?',STRIP));
  assert.ok(A.matches('Was?','wer? was?',STRIP));
});

test('„er, sie, es sagt“ meint drei Formen, nicht drei Pronomen',()=>{
  const sol='er, sie, es sagt; sie sagen';
  for(const s of ['er sagt','sie sagt','es sagt','sie sagen'])assert.ok(A.matches(s,sol,STRIP),s);
  assert.ok(!A.matches('er',sol,STRIP),'das Pronomen allein ist nicht die Vokabel');
  assert.ok(A.matches('er','dieser; er, sie, es',STRIP),'als eigene Bedeutung schon');
});

test('Auslassungspunkte trennen Wörter, auch ohne Leerzeichen',()=>{
  assert.ok(A.matches('um...herum','um ... herum',STRIP));
  assert.ok(A.matches('um herum','um ... herum',STRIP));
});

// ── Schreibweisen aus dem Spanischbuch ────────────────────
test('beide Formen eines Adjektivs zählen, auch so wie gedruckt',()=>{
  for(const s of ['bonito','bonita','bonito/-a','bonito/a','bonito / bonita','bonito, bonita'])
    assert.ok(A.matches(s,'bonito/-a',KEEP),s);
  for(const s of ['famoso por','famosa por'])assert.ok(A.matches(s,'famoso/-a (por)',KEEP),s);
  for(const s of ['nosotros','nosotras'])assert.ok(A.matches(s,'nosotros/-as',KEEP),s);
  assert.ok(A.matches('estar contenta','estar contento/-a',KEEP));
  assert.ok(!A.matches('bonit','bonito/-a',KEEP));
  assert.ok(!A.matches('bonitoa','bonito/-a',KEEP));
  assert.ok(!A.matches('a','bonito/-a',KEEP));
});

test('bei Personen reicht eine Form, beide zusammen gehen auch',()=>{
  const sol='el amigo / la amiga';
  for(const s of ['el amigo','la amiga','el amigo / la amiga','el amigo/la amiga','el amigo, la amiga'])
    assert.ok(A.matches(s,sol,KEEP),s);
  assert.ok(!A.matches('el amiga',sol,KEEP));
  assert.equal(A.nearMiss('amigo',sol,KEEP),'article');
});

test('der Apostroph der Handytastatur ist kein Fehler',()=>{
  for(const s of ["Wie geht's?",'Wie geht’s?','wie gehts'])for(const sol of ['Wie geht’s?',"wie geht's?"])
    assert.ok(A.matches(s,sol,STRIP),s+' für '+sol);
});

test('Umlaut aus zwei Zeichen ist derselbe Umlaut',()=>{
  assert.ok(A.matches('ma\u0308rz','März',STRIP));
  assert.ok(A.matches('man\u0303ana','mañana',KEEP));
});

test('Wortteil in Klammern darf weg, getrennt oder angehängt sein',()=>{
  for(const s of ['das Datum','das Geburtsdatum','Geburts-Datum'])assert.ok(A.matches(s,'das (Geburts-)Datum',STRIP),s);
});

test('der Bindestrich am Ende eines Wortteils darf fehlen',()=>{
  assert.ok(A.matches('Lieblings','Lieblings-',STRIP));
  assert.ok(A.matches('Lieblings-','Lieblings-',STRIP));
});

// ── Mehrdeutige Fragen ────────────────────────────────────
test('sharesMeaning erkennt gemeinsame Bedeutungen',()=>{
  assert.ok(A.sharesMeaning('lernen','lernen'));
  assert.ok(A.sharesMeaning('aber','aber, sondern'));
  assert.ok(!A.sharesMeaning('kommen','gehen'));
});

test('sharesMeaning hält Hauptwort und Zeitwort auseinander',()=>{
  // „der Morgen“ ist la mañana, „morgen“ ist mañana.
  assert.ok(!A.sharesMeaning('der Morgen','morgen'));
  assert.ok(!A.sharesMeaning('das Schwimmen','schwimmen'));
});

// ── Fast richtig ──────────────────────────────────────────
test('fehlender Akzent ist fast richtig, aber nicht richtig',()=>{
  assert.ok(!A.matches('el arbol','el árbol',false));
  assert.equal(A.nearMiss('el arbol','el árbol',false),'accent');
  assert.equal(A.nearMiss('manana','mañana',false),'accent');
  assert.equal(A.nearMiss('Madchen','das Mädchen',true),'accent');
});

test('falscher oder fehlender Artikel wird als solcher erkannt',()=>{
  assert.equal(A.nearMiss('la día','el día',false),'article');
  assert.equal(A.nearMiss('día','el día',false),'article');
});

test('ein Tippfehler ist fast richtig, ein anderes Wort nicht',()=>{
  assert.equal(A.nearMiss('estudair','estudiar',false),'typo');
  assert.equal(A.nearMiss('Geschihcte','die Geschichte',true),'typo');
  assert.equal(A.nearMiss('la arbol','el árbol',false),'typo');
  assert.equal(A.nearMiss('comer','estudiar',false),null);
  // Bei kurzen Wörtern ist ein Buchstabe schon ein anderes Wort.
  assert.equal(A.nearMiss('ser','ver',false),null);
  assert.equal(A.nearMiss('el','la',false),null);
});

test('fast richtig gilt auch gegen einzelne Bedeutungen',()=>{
  assert.equal(A.nearMiss('Wohnug','das Haus, die Wohnung',true),'typo');
});

test('eine richtige Antwort ist kein Beinahe-Treffer',()=>{
  assert.equal(A.nearMiss('estudiar','estudiar',false),null);
});

// ── Wortarten für die Auswahlantworten ────────────────────
test('die Wortart steckt in der deutschen Seite',()=>{
  const k=A.wordKind;
  assert.equal(k('das Haus, die Wohnung'),'noun');
  assert.equal(k('der Schüler / die Schülerin'),'noun');
  assert.equal(k('zu Mittag essen'),'verb');
  assert.equal(k('sich hinlegen, schlafen gehen'),'verb');
  assert.equal(k('lernen'),'verb');
  assert.equal(k('Wie geht’s?'),'phrase');
  assert.equal(k('langweilig'),'other');
  assert.equal(k('gegen'),'other');
});

test('Wortart: „dazwischen sein“ und „tun“ sind Verben, das Pronomen „sein, ihr“ nicht',()=>{
  const wordKind=A.wordKind;
  assert.equal(wordKind('sein, sich befinden'),'verb');
  assert.equal(wordKind('dazwischen sein, teilnehmen'),'verb');
  assert.equal(wordKind('weh tun'),'verb');
  assert.equal(wordKind('tun, machen'),'verb');
  assert.equal(wordKind('sein, ihr'),'other');
});

// ── Passt die gestellte Frage auch auf ein anderes Wort? ──
test('Zusatz in Klammern gehört zur Frage: „sie (Einzahl)“ ist nicht ellas',()=>{
  const f=A.fitsQuestion;
  assert.ok(!f('sie (Einzahl)','sie (Mehrzahl)'));
  assert.ok(!f('Sie (Höflichkeitsform)','sie (Einzahl)'));
  assert.ok(!f('Hallo! (am Telefon)','Hallo!'));
  assert.ok(!f('Guten Morgen! / Guten Tag! (bis ca. 14 Uhr)','Guten Tag! / Guten Abend! (bis ca. 21 Uhr)'));
  assert.ok(!f('in (+ Akkusativ)','in (+ Ablativ)',true));
  assert.ok(!f('la carta (comida)','la carta (papel)'));
});

test('ohne Zusatz ist die Frage offen: dann stimmt auch das andere Wort',()=>{
  const f=A.fitsQuestion;
  assert.ok(f('Hallo!','Hallo! (am Telefon)'));
  assert.ok(f('lernen','studieren, lernen'));
  assert.ok(f('studieren, lernen','lernen'));
  assert.ok(f('el tiempo','el tiempo'));
  assert.ok(f('encontrarse','encontrarse (a uno mismo)'));
  assert.ok(f('(zufällig) treffen','treffen'));
});

test('zwei Deponentien sind nicht dieselbe Frage, nur weil beide „Dep.“ dabeistehen haben',()=>{
  assert.ok(!A.fitsQuestion('comitari 1, Dep.','converti 3, Dep.',true));
  assert.ok(!A.fitsQuestion('audere 2, Semidep.','reverti 3, Semidep.',true));
});

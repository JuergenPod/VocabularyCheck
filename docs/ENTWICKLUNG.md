# Entwickler-Doku

Kurze Orientierung für Änderungen am Code. **Kein Build-Schritt, keine Dependencies** — jede Datei wird so ausgeliefert, wie sie im Repo liegt.

## Architektur auf einen Blick

```
index.html                  ← nur Markup, Icons und <script src>/<link> (~250 Zeilen)
manifest.webmanifest        ← PWA: Name, Icons, Startseite
sw.js                       ← Service Worker (Offline-Cache + Update)
css/
  app.css                   ← Design-System + das komplette Styling
fonts/                      ← Literata (nur für fremdsprachige Wörter), OFL-Lizenz dabei
icons/                      ← App-Icons für Homescreen, Favicon; LUCIDE.txt = Lizenz der Bedien-Icons
js/
  merge.js                  ← Sync-Merge-Regeln        ┐ reine Logik: kein DOM,
  answer.js                 ← Antwort-Prüfung          │ kein State, direkt testbar
  plan.js                   ← Lernplan: Wiederholungen ┘
  store.js                  ← Profile, Sets, Quiz-State, localStorage
  quiz.js                   ← Runde, Antworten, Auswahlantworten, Einheiten-Filter
  train.js                  ← Training: Lückensätze, Verbformen, Grammatikfragen
  ui.js                     ← Startseite, Runde, Sheets, Einstellungen, Fach-Akzent, Dark Mode
  sync.js                   ← GitHub-Sync, Update-Banner
  leaderboard.js            ← Bestenliste über alle Profile
  learn.js                  ← Lern-Module (Karteikarten/Quiz/Textanalyse)
  pwa.js                    ← Service Worker registrieren, Update anbieten
  app.js                    ← Init, startet die App
  *.test.js                 ← node --test js/*.test.js
vocab/
  es-de.js                  ← Spanisch 1. Klasse; registriert sich in window.VOCAB_REGISTRY
  es-training.js            ← Spanisch-Training (kind:'training'); TATOEBA.txt = Quelle und Lizenz
  la-de.js
  la3-de.js
learn/
  epik-de.js                ← registriert sich in window.LEARN_REGISTRY
  bio5-de.js
```

**Die Reihenfolge der `<script src>`-Tags ist Teil der Architektur.** Es sind
klassische Scripts, keine Module: `store.js` muss vor allem anderen laufen,
`app.js` zuletzt, weil es die App startet. Vokabel- und Lern-Dateien müssen vor
`store.js` stehen, weil sie sich in die Registries eintragen. Beim Einfügen
einer neuen Datei also in `index.html` an die passende Stelle — nicht ans Ende.

**Jede neue Script-Datei steht an drei Stellen**, sonst geht sie irgendwo
verloren:

| Liste | Wofür | Was passiert, wenn sie fehlt |
|---|---|---|
| `index.html` | Laden im Browser | nichts lädt |
| `FILES` in `js/load.test.js` | Testlauf | Test prüft die Datei nie |
| `ASSETS` in `sw.js` | Offline-Cache | App startet online, fehlt offline |

Die Listen prüfen sich gegenseitig: `load.test.js` vergleicht `FILES` mit den
`<script src>`-Tags aus `index.html` und `ASSETS` aus `sw.js`. Wer nur eine
Stelle pflegt, bekommt einen roten Test statt einer stillen Lücke.

## Tests

```
node --test js/*.test.js
```

Keine Dependencies, kein `package.json`.

- `merge.test.js` — jede Merge-Regel einzeln plus der Fall, der früher Daten
  verloren hat (Tablet und Handy im selben Profil).
- `answer.test.js` — Artikel in beide Richtungen, Komma-Alternativen, Umlaute
  und Akzente, leere Eingaben. Ein Fehler hier stürzt nicht ab, er lügt nur:
  falsch als richtig durchgehen zu lassen ist schlimmer als ein Absturz.
- `plan.test.js` — wann ein Wort wieder dran ist, und was in eine Runde kommt.
- `load.test.js` — lädt **alle** Dateien in der Reihenfolge aus `index.html` in
  einen Fake-Browser und spielt eine kurze Quiz-Runde durch. Fängt ab, dass
  eine Funktion beim Verschieben zwischen Dateien verloren geht. Ersetzt nicht
  den Blick in den echten Browser, aber `X is not defined` fällt hier auf.

Wenn eine Funktion reine Logik ist, gehört sie nach `merge.js`, `answer.js` oder
`plan.js` und bekommt einen Test. Alles mit DOM bleibt in den anderen Dateien.

## Wie gelernt wird

### Runde und Lernplan (`js/plan.js`)

- Eine Runde hat höchstens **20 Wörter**: fällige zuerst (das überfälligste
  vorn), dazu bis zu **8 neue** in der Reihenfolge des Buchs. Neue bekommen
  immer Platz, sonst käme jemand mit viel Rückstand nie weiter.
- Ein neues Wort gilt nach **zwei** richtigen Antworten als gelernt. Zwischen
  den beiden liegen andere Wörter.
- Danach kommt es nach **1, 3, 7, 14 und 30 Tagen** wieder, dann alle 30 Tage.
  Gezählt werden Kalendertage: abends gelernt heißt morgen früh fällig.
- Falsch bei einer Wiederholung heißt: zurück auf Stufe 0, noch in derselben
  Runde wieder. Aus `:d` verschwindet das Wort nicht, „gelernt“ sinkt also nie.
- Früher Gelerntes ohne Eintrag im Lernplan ist sofort einmal fällig.
- Die Runde kennt nur die gewählten Einheiten. Ist in anderen etwas fällig,
  bietet die Heute-Karte „1 Runde wiederholen“ an. Es zählen nur das aktive Set,
  die aktuelle Richtung und im Training der gewählte Bereich. Der Hinweis nennt
  weder eine Anzahl noch eine Einheit, weil die Runde alle Einheiten mischt.
- `Plan.hiddenDueUnit` liefert dafür die Einheit mit den meisten fälligen
  Wörtern, bei Gleichstand die erste in der Reihenfolge, sonst `null`. Die App
  prüft nur auf `null`. Ein Wort mit `also` zählt für alle seine Einheiten, aber
  gar nicht, wenn eine davon gewählt ist.
- Solange der Hinweis erscheint, heißt es statt „Für heute fertig.“ zum Beispiel
  „Unidad 7 ist für heute fertig.“, auch am Rundenende (`readyText()`).
- Ein Tipp auf den Hinweis startet eine **Wiederholungsrunde** (`startReview()`):
  nur Fälliges, aus allen Einheiten, nichts Neues. „Nächste Runde“ wiederholt
  weiter, bis nichts mehr fällig ist, dann steht dort „Mehr ist heute nicht fällig.“ und nur
  noch „Fertig“. Am Einheiten-Filter ändert das nichts, denn er würde auf andere
  Geräte übertragen.
- Ist in den gewählten Einheiten nichts fällig und nichts neu, in anderen aber
  schon (`onlyReviewLeft()`), startet der große Knopf unten diese
  Wiederholungsrunde. Der Hinweis in der Karte entfällt dann, an seiner Stelle
  steht klein „Trotzdem üben“ für die gewählten Einheiten.
- Ist nirgends etwas fällig und in der Auswahl nichts neu, heißt der große Knopf
  „Trotzdem üben“. Bei diesem freien Üben verschieben richtige Antworten
  nichts, falsche setzen zurück wie immer.

Ablauf in `js/quiz.js`: `phase` ist `start` → `question` → (`proposals`) → `ok` →
… → `complete`. Die Auflösung bleibt stehen, bis jemand auf „Weiter“ tippt.
Eine **Session** (Streak, Lernzeit) reicht von „Runde starten“ bis „Fertig“, auch
über mehrere Runden. Wer Set, Richtung oder Profil wechselt, muss vorher
`endSession()` aufrufen, sonst landet der Eintrag beim falschen.

### Was als richtig zählt (`js/answer.js`)

| Fall | Was passiert |
|---|---|
| Komma, Semikolon, ` / ` im Eintrag | jede Bedeutung einzeln genügt |
| `bonito/-a`, `nosotros/-as` | beide Formen genügen |
| `(einfaches) Volk`, `addere 3`, `aetas f.` | Zusätze dürfen fehlen, die Grammatik-Zusätze nur mit `grammarOnA` |
| Groß/klein, Satzzeichen, `¿ ¡`, Apostrophe | egal |
| Umlaute, Akzente, `ñ` | zählen |
| `ok:[…]` am Wort | wird angenommen, aber nicht angezeigt |
| Lösung eines anderen Worts, auf das die Frage auch passt | „stimmt auch“, kein Fehler, noch einmal (`fitsQuestion`) |
| Artikel, Akzent oder Tippfehler | ein zweiter Versuch, die Eingabe bleibt stehen (`nearMiss`) |

Ein zweiter Versuch bricht den Streak nicht, zählt aber auch nicht als gewusst.
Er entfällt, wenn das Getippte ein **anderes Wort aus dem Set** ist: „casado“ ist
kein vertipptes „cansado“. Ein Zusatz am Ende der Frage grenzt ein: auf „sie
(Einzahl)“ ist *ellas* falsch.

Auswahlantworten (`makeProposals`) kommen bevorzugt von derselben Wortart
(`wordKind`, grob aus der deutschen Seite gelesen), dann aus derselben Einheit,
und nie von einem Wort, das auch richtig wäre.

## Warum kein Build-Schritt

`fetch()` ist bei `file://`-Origins blockiert. Alles, was Dateien nachlädt —
ES-Module, Bundler-Chunks, JSON per `fetch` — funktioniert deshalb per
Doppelklick nicht mehr. Klassische `<script src>`-Tags funktionieren überall:
GitHub Pages, `file://`, lokaler Server.

Das ist der Grund, warum die App keine Imports benutzt und alle Funktionen
global sind. Wer daran etwas ändert, nimmt der Familie die Offline-Variante.

## Content-Security-Policy

`index.html` hat ganz oben ein CSP-`<meta>`. Das `file:`-Schema steht überall
mit drin, sonst läuft die heruntergeladene Version nicht mehr.
`'unsafe-inline'` ist nötig, solange die Buttons `onclick=` benutzen und im
Markup Inline-Styles stehen — der eigentliche Schutz ist `connect-src`: solange
dort nur `api.github.com` steht, kann ein eingeschleustes Script den PAT
nirgendwo hinschicken.

**Wenn eine neue fremde Adresse dazukommt**, muss sie in `connect-src`
eingetragen werden — sonst blockt der Browser den Request kommentarlos.

Ein eigenes Backend gibt es bewusst nicht. Die Alternative wäre ein kleiner
Dienst auf einem VPS gewesen, der neue Vokabelsets aus Fotos erzeugt; dafür
bräuchte es einen API-Key, der nicht in den Browser darf. Neue Sets entstehen
stattdessen hier am Rechner (siehe „Neue Sets aus Screenshots"), und damit
bleibt die App das, was sie ist: statische Dateien, die überall laufen.

## Design-System

`css/app.css` hat oben einen Block Custom Properties. **Farben gehören dort hin
und nirgendwo sonst** — kein Hex-Wert direkt in einer Regel, kein Hex-Wert in
einem Inline-Style. Wer das einhält, bekommt Dark Mode und Fach-Akzent gratis.

Leitsatz: **Glas ist die Bedienung, Papier ist der Inhalt.** `backdrop-filter`
steht nur auf Dingen, die über dem Inhalt schweben — Kopfleiste, Aktionsleiste,
Sheets. Was gelesen wird, sitzt auf `--card` und ist deckend.

Die wichtigsten Tokens:

| Token | Bedeutung |
|---|---|
| `--ground` / `--card` / `--card-2` / `--raise` | Hintergrund, deckende Karte, eingelassene Fläche, gewählter Knopf darauf |
| `--glass` / `--glass-edge` | nur für schwebende Bedienelemente |
| `--ink` / `--muted` / `--on-accent` | Textfarben |
| `--accent` / `--accent-soft` / `--accent-line` | Fach-Akzent, siehe unten |
| `--ok` / `--no` / `--warn` (+ `-soft`, `-line`) | richtig / falsch / Hinweis |
| `--r-*`, `--tap`, `--shadow-*`, `--t-*` | Radien, 44px Mindest-Tapfläche, Schatten, Typo-Skala |
| `--z-*` | Ebenen: Leisten, Menü, Sheet, Update-Hinweis, Feiern. Keine freien Zahlen |
| `--bar-h` | Höhe der Aktionsleiste, wird beim Rendern gemessen |
| `--vvh` / `--vv-top` | sichtbarer Ausschnitt über der Tastatur, aus `trackViewport()` |

**Dark Mode ist ein Token-Tausch**, kein zweites Stylesheet: `body.dark` setzt
dieselben Namen neu. Ohne gespeicherte Wahl folgt die App dem System
(`prefers-color-scheme`).

**Der Akzent kommt vom Fach**, nicht von einer Marke. Das Attribut
`data-subject="latein|spanisch|deutsch|biologie|neutral"` setzt `--accent` um und
darf an **jedem** Element stehen: an `body` (aktives Set, `applySubject()`), an
einer Kachel (`subjectAttr()`), am Lernmodul-Sheet. Abgeleitet wird es aus
`langA` des Sets bzw. `subject` des Lern-Moduls; ein importiertes Set mit
unbekannter Sprache bleibt neutral. Neues Fach = ein Zeilenpaar in `app.css`
(hell + dunkel), ein Eintrag in `SUBJECT_KEYS` und ein Zeichen in `SUBJECT_SIGN`.
Rot ist als Akzent tabu, es heißt überall „falsch“. Deshalb ist Latein Purpur.

Ein Fallstrick: `--alias: var(--other)` löst sich am **deklarierenden** Element
auf. Ein Alias auf `:root` bekommt deshalb nie mit, dass `[data-subject]`
den Akzent umgesetzt hat. Deshalb gibt es keine Alias-Namen — überall steht der
echte Token.

**Zwei Ansichten**, `body[data-view]`: `home` scrollt normal (Heute-Karte,
Kacheln für Sets und Lernmodule, Verlauf, Übersicht). `quiz` füllt genau den
sichtbaren Ausschnitt, auch bei offener Tastatur, und zeigt nur, was zur Frage
gehört. Beides zeichnet `render()` in `js/ui.js`.

**Die Bedienung liegt unten.** Alles, was während des Quiz angefasst wird,
rendert `renderActionBar()` in die feste Leiste am unteren Rand (Daumenzone auf
dem iPhone). Enter führt immer weiter: Feld bei der Frage, „Weiter“ bei der
Auflösung.

**Alles andere liegt in Sheets**: Einstellungen, Sync, CSV-Import, Bestenliste,
Lernmodul. `openSheet()`/`closeSheet()` legen den Hintergrund still (`inert`),
Escape schließt, der Fokus kehrt zurück. Ein neues Sheet braucht `role="dialog"`,
ein Label und einen Eintrag in `onEscape()`.

**Icons statt Emojis.** Emojis sehen auf jedem Gerät anders aus; sie stehen nur
noch im Meilenstein-Banner. Die Icons sind von Lucide und liegen als
`<symbol id="i-…">` in `index.html`, damit sie auch per `file://` und offline da
sind. Neues Icon = `<symbol>` ergänzen, dann `icon('name')`. Die Lizenz steht in
`icons/LUCIDE.txt` und muss dabeibleiben.

**Wer neu zeichnet, verliert den Fokus**, weil der gedrückte Knopf ersetzt wird.
Alles, was auf der Startseite neu rendert, läuft deshalb durch `keepFocus()`.

## PWA und Offline

- `manifest.webmanifest` macht die App auf dem iPhone installierbar.
  `start_url`, `scope` und `id` sind alle `"./"` — damit funktioniert sie auch
  unter einem GitHub-Pages-Unterpfad.
- `sw.js` cacht die komplette App. Cache-first gegen einen **versionierten**
  Cache-Namen: jede Version ist ein geschlossener Stand, nie neues
  `index.html` mit altem `ui.js`.

  > **Beim Deploy `SW_VERSION` in `sw.js` hochzählen.** Ohne Bump sehen
  > installierte Geräte weiter den alten Stand.

- `js/pwa.js` registriert den Service Worker und zeigt über `updatefound` das
  Update-Banner. Kein API-Aufruf, kein Rate-Limit, kein CDN-Purge.
- **`file://` bleibt wie es war.** Service Worker brauchen einen sicheren
  Origin; `registerServiceWorker()` steigt dort sofort aus, und die alte
  GitHub-Abfrage nach Updates übernimmt.

## Vokabel-Set hinzufügen

1. Neue Datei `vocab/<id>.js` anlegen (z.B. `vocab/fr-de.js`):

   ```js
   (window.VOCAB_REGISTRY=window.VOCAB_REGISTRY||[]).push({
     id:"fr-de",
     name:"Französisch 1. Klasse",
     langA:"Französisch",
     langB:"Deutsch",
     unitName:"Kapitel",        // so heißen die Einheiten in der App
     stripArticlesOnB:true,     // "das Haus" → "Haus" beim Matching
     stripArticlesOnA:false,    // "le jardin" bleibt wie es ist
     vocab:[
       {id:1, a:"bonjour",     b:"hallo",     u:"1"},
       {id:2, a:"la maison",   b:"das Haus",  u:"1", ex:"La maison est grande."},
       // ...
     ]
   });
   ```

2. In `index.html` zu den anderen vocab-Scripts einbinden — **vor** `js/store.js`,
   das die Registry beim Laden ausliest:

   ```html
   <script src="vocab/fr-de.js"></script>
   ```

3. In `js/load.test.js` in die Liste `FILES` aufnehmen, damit das neue Set
   mitgeprüft wird (eindeutige IDs, nicht leer).

4. In `sw.js` in die Liste `ASSETS` aufnehmen, sonst fehlt das Set offline.

5. Fertig — die App findet das Set automatisch über `window.VOCAB_REGISTRY`.

### Feldliste pro Vokabel-Eintrag

| Feld | Pflicht | Zweck |
|---|---|---|
| `id` | ja | **Niemals** nachträglich ändern — User-Fortschritt hängt daran |
| `a` | ja | Wort in Sprache A (Fremdsprache) |
| `b` | ja | Wort in Sprache B (Deutsch), Komma = weitere Bedeutung |
| `u` | ja | Einheit/Kapitel/Modul — z.B. `"1"`, `"2"`, `"X"` |
| `also` | optional | Liste weiterer Einheiten, in denen das Wort auch vorkommt: `["3","5"]` |
| `ok` | optional | Weitere richtige deutsche Antworten. Werden **angenommen**, aber nicht angezeigt |
| `g` | optional | Grammatik-Angabe. `adj.`, `adv.`, `irr.` oder ein Vokalwechsel wie `o → ue`. Steht in der Auflösung, Adjektiv/Adverb auch schon bei der Frage |
| `ex` | optional | Beispielsatz. Steht in der Auflösung; bei mehrdeutigen Wörtern schon bei der Frage (nur A → B) |
| `ref` | optional | Querverweis aus dem Buch: `→ ser`, `≠ falso/-a`, `= la lengua`, `engl. history`. Mehrere mit Komma trennen |
| `note` | optional | Hinweis in der Auflösung |
| `forms` | optional | Spezialformen (Stammformen, Präsens) |
| `rel` | optional | Verwandte Wörter |
| `loan` | optional | Fremd- und Lehnwörter |

Abgefragt werden nur `a`, `b` und `ok`. Alles andere erscheint in der Auflösung,
egal ob die Antwort richtig oder falsch war.

### Set-Metadaten

| Feld | Zweck |
|---|---|
| `stripArticlesOnA/B` | Deutsche Artikel (`der/die/das/ein/eine …`) dürfen auf dieser Seite fehlen. Fremdsprachige zählen immer: `el`/`la` gehört zum Wort |
| `grammarOnA` | Seite A führt Zusätze wie `addere 3`, `aetas f.`, `praeter + Akk.`, die niemand tippen muss (Latein) |
| `unitName` | Name der Einheiten: „Unidad“, „Modul“. Ohne Angabe „Einheit“ |
| `old` | `true` = abgelöstes Set. Die Kachel ist grau und heißt „Alte Liste“, das Set bleibt benutzbar |
| `flagA/B` | Altbestand, wird nicht mehr angezeigt |

**Set-IDs sind so endgültig wie Wort-IDs.** `es-de` (Spanisch 1. Klasse) und
`es1-de` (Spanisch Schulbuch) sind zwei getrennte Sets mit eigenem Fortschritt.
Druckfehler und abweichende Übersetzungen des Schulbuchs stehen im Kopf von
`vocab/es1-de.js`. Diese Datei stammt aus dem Buch und liegt deshalb **nicht** im
öffentlichen Repo. Fehlt sie, überspringt `load.test.js` die Tests dazu.

### Private Sets

Was nicht öffentlich werden darf, liegt im privaten Save-Repo unter
`sets/<id>.json`: dasselbe Objekt, das eine `vocab/`-Datei registriert, nur als
JSON. So entsteht die Datei aus der lokalen Fassung:

```
node -e "global.window={};require('./vocab/es1-de.js');require('fs').writeFileSync('es1-de.json',JSON.stringify(window.VOCAB_REGISTRY[0]))"
```

- `pullPrivateSets()` in `js/sync.js` holt beim Abgleich die Liste und lädt nur
  neue oder geänderte Dateien. Ein Fehler dabei stört den Spielstand nicht.
- Auf dem Gerät liegt das Set unter `sq_set:<id>`, die Fassung unter
  `sq_setsha:<id>`. Beides gehört nicht zum Spielstand und wird nicht abgeglichen.
- Ein mitgeliefertes Set mit derselben ID geht vor: Am Entwicklungsrechner gilt
  die Datei im Ordner.
- Welches Set zuletzt offen war, steht unter `<Profil>:set`. Der alte Schlüssel
  `<Profil>:lang` bekommt nur Sets, die auch alte App-Fassungen kennen. Sonst
  speicherten sie Fortschritt unter einer fremden ID.

## Training (`js/train.js`)

Ein Set mit `kind:'training'` enthält Aufgaben statt Wörter. Runde, Lernplan,
Speicherung und Abgleich sind dieselben wie bei Vokabeln, immer in Richtung `a-b`.
Statt der Richtung wählt man den Bereich, gespeichert unter `<Profil>:<Set>:k`.

| Feld | Zweck |
|---|---|
| `id`, `u` | wie bei Vokabeln. **IDs nie ändern.** Lücken ab 1001, Verben ab 11001, Grammatik ab 21001, die Tausenderstelle ist die Unidad |
| `t` | `gap` Lückensatz, `verb` Verbform, `quiz` Grammatikfrage zum Antippen |
| `a`, `b` | Frage mit `___` für die Lücke (bei `verb` die Grundform) und richtige Antwort |
| `h`, `v` | Hinweis im Lückensatz; Verb, dessen Formen die Auflösung zeigt |
| `p` | Person 0–5 bei `verb`: yo, tú, él, nosotros, vosotros, ellos |
| `opts` | falsche Antworten bei `quiz` |
| `de`, `x` | deutsche Übersetzung, Erklärung |
| `ok` | weitere richtige Antworten |
| `src` | Satznummern und Autoren bei Tatoeba. Pflicht für übernommene Sätze (CC BY) |

Die Formen stehen einmal pro Verb in `verbs:{tener:{de:'haben',f:[…]}}`.

- Mitgetippte Nachbarwörter („me levanto“) und Pronomen („nosotros tenemos“)
  sind erlaubt.
- Einen zweiten Versuch gibt es nur bei Akzenten und wenn *me, te, se …* fehlt.
  Ein anderer Buchstabe ist bei Verben schnell eine andere Person.
- Nach einem Fehler kommt gleich die Auflösung, keine Auswahlrunde.
- Aufgaben zählen in der Bestenliste nicht als Wörter.
- Neue Runden nehmen Aufgaben in der Reihenfolge der Datei. Darum sind die drei
  Bereiche dort gemischt.
- Neue Sätze: Die Lücke muss mit Satz, Hinweis und Übersetzung eindeutig sein.
  Gibt es eine zweite richtige Antwort, gehört sie in `ok`.

## Lern-Modul hinzufügen

Lern-Module sind themenbasiert (nicht vokabelbasiert) und haben vier Modi: Karteikarten, Quiz, Textanalyse, offene Fragen. Jeder Modus ist optional — leeres Array = Tab wird versteckt.

1. Neue Datei `learn/<id>.js` anlegen:

   ```js
   (window.LEARN_REGISTRY=window.LEARN_REGISTRY||[]).push({
     id:"epik-de",
     name:"Epik – Deutsch 3. Klasse",
     subject:"Deutsch",
     flashcards:[
       {id:1, term:"Epik", def:"Erzählende Literatur in Prosa oder Versen.", ex:"Roman, Novelle, Kurzgeschichte"},
       // ...
     ],
     quiz:[
       {id:1, q:"Was ist ein Ich-Erzähler?", opts:["A","B","C","D"], correct:0, expl:"Erzählt aus der Ich-Perspektive, ist selbst Figur."},
       // ...
     ],
     texts:[
       {id:1, author:"E.T.A. Hoffmann", work:"Der Sandmann", year:1816,
        kind:"Erzählperspektive",
        choices:["Ich-Erzähler","Auktorial","Personal","Neutral"],
        correct:0,
        text:"„Gewiß werdet Ihr alle voll Unruhe sein ...",
        expl:"Die Ich-Form + direkte Ansprache des Lesers kennzeichnen den Ich-Erzähler."},
       // ...
     ]
   });
   ```

2. In `index.html` zu den anderen learn-Scripts einbinden — **vor** `js/store.js`:

   ```html
   <script src="learn/epik-de.js"></script>
   ```

3. In `js/load.test.js` in die Liste `FILES` aufnehmen.

4. In `sw.js` in die Liste `ASSETS` aufnehmen, sonst fehlt das Modul offline.

5. Fertig — das Modul erscheint automatisch als Kachel auf der Startseite.

Das Feld `subject` ("Deutsch", "Biologie") steuert nebenbei den Fach-Akzent von
Kachel und Sheet — siehe Design-System. `icon` in älteren Dateien ist ungenutzt.

### Feldlisten

**flashcards**: `id` (Pflicht, stabil), `term`, `def`, `ex` (optional).

**quiz**: `id`, `q` (Frage), `opts` (Array mit 2+ Antworten), `correct` (Index in `opts`), `expl` (Erklärung für Richtig + Falsch). Optionen werden zur Laufzeit gemischt; `correct` wird intern umgerechnet.

**texts**: `id`, `author`, `work`, `year`, `kind` (was zu bestimmen ist, z.B. „Erzählperspektive"), `choices`, `correct`, `text` (der Textausschnitt selbst), `expl`.

**openQuestions**: `id`, `q`, `modelAnswer` (Musterantwort), `keyPoints` (Stichpunkte zum Vergleichen). Das Kind bewertet sich selbst.

Falsche Antworten in Quiz/Textanalyse werden zurück in die Queue gestellt (idx+3/+4) und kommen später nochmal.

### Fortschritts-Keys (pro Profil)

- `<profil>:learn:<moduleId>:fc:<itemId>` — Karteikarte: `{seen,streak,lastOk}`
- `<profil>:learn:<moduleId>:q:<itemId>` — Quiz-Frage: `{correct,wrong}`
- `<profil>:learn:<moduleId>:t:<itemId>` — Textanalyse: `{correct,wrong}`
- `<profil>:learn:<moduleId>:oq:<itemId>` — offene Frage, selbst bewertet: `{correct,wrong}`

Das sind JSON-Zähler. Ganz alter Bestand kann noch ein bloßes `"1"` enthalten.
Werden automatisch vom GitHub-Sync mit erfasst (scannt alle `<profil>:*`).

## Wo finde ich was

| Datei | Was drin steht |
|---|---|
| `js/store.js` | `BUILTIN_SETS`, `getActiveSet()`, `getSet()`, `activeWords()`, `setSummary()`, `save()`, `load()`, `endSession()`, `pfx/pfxS/pfxP`, Profile, Datei-Sicherung, CSV-Import, Migrationen |
| `js/quiz.js` | `startQuiz()`, `doSubmit()`, `check()`, `almost()`, `makeProposals()`, `markCorrect/SecondTry/Wrong()`, `resetProgress()`, Einheiten-Filter, Sonderzeichen |
| `js/ui.js` | `render()`, `renderAll()`, Startseite, Runde, `renderActionBar()`, Sheets, Einstellungen, Übersicht, `applySubject()`, Dark Mode, Konfetti |
| `js/sync.js` | `pullFromGitHub()`, `mergeRemoteIntoLocal()`, `pushToGitHub()`, `schedulePush()`, `checkForUpdate()`, Sync-Einstellungen |
| `js/leaderboard.js` | `computeLeaderboardData()` — Streaks (`<p>:h`), Wörter (`<p>:<set>:<dir>:d`), Lernzeit (`<p>:t`) |
| `js/learn.js` | `showLearn()` und die Renderer für Karteikarten, Quiz, Textanalyse, offene Fragen |
| `js/app.js` | `renderFromLocal()`, `afterPull()`, `flushPending()` beim Verlassen |
| `js/answer.js` | die Regel, was als richtig zählt |
| `js/plan.js` | wann ein Wort wieder dran ist, und was in eine Runde kommt |
| `js/merge.js` | die Sync-Merge-Regeln |

## localStorage-Keys

- `sq_profiles` — JSON-Array der Profilnamen
- `sq_active` — Aktives Profil
- `<profil>:<setId>:<dir>:d` — IDs gelernter Wörter (Array), `dir` ∈ `a-b` / `b-a`
- `<profil>:<setId>:<dir>:c` — wie oft richtig, bis ein Wort gelernt ist: `{id: 1|2}`
- `<profil>:<setId>:<dir>:s` — Lernplan: `{id: [Stufe, letzte Antwort in Minuten seit 1970]}`
- `<profil>:<setId>:<dir>:uc` — wann eine Einheit fertig wurde: `{einheit: "TT.MM.JJ"}`
- `<profil>:<setId>:<dir>:r` — Zeitpunkt des letzten Resets dieser Richtung
- `<profil>:<setId>:m` / `:u` — zuletzt geübte Richtung / ausgewählte Einheiten
- `<profil>:<setId>:ext` — per CSV zu diesem Set ergänzte Wörter
- `<profil>:sets` — per CSV angelegte Sets
- `<profil>:lang` — zuletzt benutztes Set
- `<profil>:reset` — Zeitpunkt von „Alles zurücksetzen“
- `<profil>:h` — Streak-History (Array von `{id, date, max, mode, set, setName}`, max. 20)
- `<profil>:t` — Session-Zeiten (Array von `{id, sec, date, iso, mode, set, setName}`, max. 50) — kumuliert im Leaderboard als „Lernzeit"
  - `id` ist beim Sync die Identität des Eintrags (siehe Merge-Regeln). Neue Einträge bekommen sie beim Schreiben; Altbestand ohne `id` funktioniert weiter.
- `<profil>:learn:<modId>:{fc|q|t|oq}:<itemId>` — Lern-Fortschritt pro Modul/Modus/Item
- `<profil>:mtime` — ISO-Timestamp letzter Änderung (für Sync-Merge)
- `sq_gh_token` — GitHub PAT (pro Gerät)
- `sq_gh_device` — frei wählbarer Gerätename
- `sq_gh_last_sync` — Letzter erfolgreicher Sync
- `sq_gh_file_sha` — Letzter bekannter SHA von `savestates.json` (Konflikt-Check)
- `sq_seen_sha` — Letzter als „gesehen" markierter Repo-SHA (Update-Banner)
- `sq_darkmode` — `1` / `0`; fehlt der Key, gilt die Systemeinstellung
- `sq_mig_v2` — Merker, dass eine alte Datenkorrektur gelaufen ist

## Sync-Protokoll

- **Pull beim Start**: `GET /repos/.../contents/savestates.json` → Merge **pro Key** (siehe unten). Der Start wartet nicht mehr darauf — erst wird aus localStorage gerendert, der Pull läuft nebenher. Danach wechseln Set und Fortschritt nur **gemeinsam** und nie mitten in einer Runde (`afterPull()`). Sonst schriebe die nächste Antwort den Fortschritt eines Sets unter ein anderes.
- **Push nach `save()`**: Debounced 5s → `PUT` mit letztem bekanntem File-SHA. Bei `409/422` frisch holen, mergen, erneut; bei Netz-/Serverfehlern bis zu 4 Versuche mit wachsendem Abstand. Bei `401/403/404` wird **nicht** wiederholt (Token oder Repo falsch — erneutes Senden ändert daran nichts).
- **Pusht immer alle Profile**, damit keine Profile verloren gehen, wenn ein Gerät zwischen Profilen wechselt.
- **Sichern beim Verlassen**: `visibilitychange → hidden` ist der verlässliche Weg (darf awaiten, mergt bei Konflikt). `beforeunload`/`pagehide` feuern nur noch einen `keepalive`-PUT als Notnagel, falls der reguläre Push noch offen ist.

### Merge-Regeln (`js/merge.js`)

Früher galt „neuerer `lastModified` gewinnt, alle `<profil>:*`-Keys des
Verlierers löschen". Das hat bei parallelem Lernen im selben Profil (Tablet +
Handy) eine komplette Session verworfen. Jetzt wird **pro Key** zusammengeführt
und **kein Key mehr gelöscht**, außer jemand setzt ausdrücklich zurück:

| Key | Regel |
|---|---|
| `<p>:<set>:<dir>:d` | Vereinigung der IDs — auf einem Gerät gelernt bleibt gelernt |
| `<p>:<set>:<dir>:c` | pro Wort das Maximum |
| `<p>:<set>:<dir>:uc` | frühestes Abschlussdatum gewinnt |
| `<p>:<set>:<dir>:s` | pro Wort die spätere Antwort, auch wenn sie falsch war |
| `<p>:<set>:<dir>:r`, `<p>:reset` | der jüngere Reset gewinnt, siehe unten |
| `<p>:h`, `<p>:t` | Vereinigung über `id`, chronologisch sortiert, gekappt (20 / 50) |
| `<p>:learn:<mod>:…` | pro Zähler das Maximum; Ja/Nein-Felder vom Gerät mit mehr `seen` |
| `<p>:sets`, `<p>:<set>:ext` | Vereinigung über `id`, lokal gewinnt |
| `<p>:lang`, `:m`, `:u` | neuerer `mtime` gewinnt (reine Einstellungen) |

Eine falsch gestellte Uhr löscht damit keine gelernten Wörter. Sie kann höchstens
die falsche Einstellung auswählen oder ein Wort früher oder später fällig machen.

**Zurücksetzen** ist die eine Ausnahme. Vereinigen hieße sonst, dass der Reset
vom nächsten Gerät rückgängig gemacht wird. Deshalb hinterlässt er einen
Zeitstempel: Unterscheiden sich die `:r` beider Seiten, gilt für `d`, `c`, `uc`
und `s` dieser Richtung nur der Stand mit dem jüngeren Reset. Bei `<p>:reset`
behält die andere Seite nur importierte Vokabeln (`sets`, `ext`).

Zwei bekannte Grenzen: Lernt ein zweites Gerät nach dem Reset weiter, **bevor**
es gesynct hat, gehen diese Wörter verloren. Und ein Gerät mit einer alten
App-Fassung kennt weder `:r` noch `:s` und kann beides überschreiben. Nach einem
Update also alle Geräte einmal öffnen.

**Log-Einträge brauchen eine `id`.** Zwei echte Sessions am selben Tag mit
demselben Set sind ansonsten byte-gleich, und „schon gesynct" ließe sich nicht
von „zweimal gelernt" unterscheiden. `saveStreakEntry()` und
`saveSessionTime()` vergeben sie beim Schreiben (`logId()`); Altbestand ohne
`id` bekommt in `js/merge.js` eine aus Inhalt + Position abgeleitete.

Datenformat in `savestates.json`:

```json
{
  "lastUpdated": "2026-04-18T14:30:00.000Z",
  "profiles": {
    "Kind1": {
      "lastModified": "2026-04-18T14:29:55.000Z",
      "device": "Papa-PC",
      "state": { "Kind1:es-de:a-b:d": "[1,2,3]", "...": "..." }
    }
  }
}
```

## Auto-Update-Banner

Zwei Wege, je nachdem, wo die App läuft:

- **Normalfall (https).** Der Service Worker meldet über `updatefound`, dass eine
  neue Fassung fertig heruntergeladen ist. Banner → „Neu laden" →
  `applySwUpdate()` schickt `skipWaiting`, `controllerchange` lädt genau einmal
  neu. Kein API-Aufruf, kein Rate-Limit, kein Cache-Bust-Parameter.
- **Ohne Service Worker (`file://`, alte Browser).** Der alte Weg übernimmt:
  `GET /repos/JuergenPod/VocabularyCheck/commits/main` → 7-Zeichen-SHA, Vergleich
  mit `sq_seen_sha` in localStorage. **Kein** `APP_BUILD_SHA` in der Datei — die
  App merkt sich, was zuletzt „gesehen" wurde.

Umgeschaltet wird in `startUpdateWatch()` (`js/pwa.js`): gelingt die Registrierung,
fragt niemand mehr bei GitHub nach.

## Neue Sets aus Screenshots

Das ist der Weg, auf dem neue Vokabelsets und Lern-Module entstehen — hier am
Rechner, nicht in der App. Bewusst so: ein Foto-Upload in der App bräuchte einen
API-Key auf einem Server, und dafür ist die Sache zu klein.

Screenshots liegen in `screenshots/` (per `.gitignore` ausgeschlossen).

1. Screenshots pro Klasse/Jahr in `screenshots/<Klasse>/`
2. Wenn Bilder zu hoch sind (>760px), mit Python/PIL splitten:
   ```python
   from PIL import Image
   img = Image.open("bild.png"); w, h = img.size
   mid = h // 2 + 20
   img.crop((0, 0, w, mid)).save("bild_a.png")
   img.crop((0, mid - 40, w, h)).save("bild_b.png")
   ```
3. Per Vision-Modell (oder manuell) transkribieren → `vocab/<id>.js` bzw.
   `learn/<id>.js`. Aufbau siehe „Vokabel-Set hinzufügen".
4. Bei Deduplikation über Module: **erste Nennung gewinnt**, damit jede ID nur
   einmal existiert. Bereits vergebene IDs nie neu vergeben — daran hängt der
   Fortschritt der Kinder.
5. Die neue Datei in **alle drei Listen** eintragen (`index.html`, `FILES`,
   `ASSETS`) und `SW_VERSION` in `sw.js` hochzählen.
6. `node --test js/*.test.js` — der Lade-Test prüft die Listen gegeneinander,
   kontrolliert die IDs auf Eindeutigkeit und merkt, wenn ein Set leer ist.

## Keine Build-Pipeline

Änderung → Browser neu laden (bei `file://`) bzw. Git push → Banner triggert Reload (bei Pages). Punkt.

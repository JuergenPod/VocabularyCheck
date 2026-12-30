# VocabularyCheck

Vokabel-Quiz für die Familie — läuft komplett im Browser (PC, Handy, Tablet). Kein Login, kein Server, Fortschritte bleiben lokal und werden optional per GitHub zwischen allen Geräten der Familie synchronisiert.

## Was die App kann

- **Vokabelsets**: Spanisch 1. Klasse, Latein 1. Klasse, Latein 3. Klasse (vorinstalliert). Eigene Sets per CSV-Import möglich.
- **Spanisch-Training**: 888 Aufgaben zu Unidad 1–9 in drei Bereichen: **Lückensätze** aus echten Sätzen, **Verben** in der Gegenwart und **Grammatik** mit Erklärung. Fehlt nur ein Akzent, gibt es einen zweiten Versuch. Nach der Antwort stehen alle Formen des Verbs da.
- **Kurze Runden, Wiederholen in Abständen**: höchstens 20 Wörter, davon bis zu 8 neue. Nach zwei richtigen Antworten gilt ein Wort als gelernt und kommt dann nach 1, 3, 7, 14 und 30 Tagen wieder. Die Startseite zeigt, was heute dran ist, und bietet eine Wiederholungsrunde an, wenn in nicht gewählten Einheiten etwas fällig ist.
- **Zweiter Versuch bei „fast richtig“**: fehlt nur der Artikel, ein Akzent oder ein Buchstabe, sagt die App das und lässt noch einmal probieren.
- **Lern-Module**: Themen mit bis zu vier Modi — **Karteikarten** zum Einprägen, **Quiz** mit Multiple-Choice + Erklärung (falsche Fragen kommen wieder), **Textanalyse** (z.B. Erzählperspektive bestimmen) und **offene Fragen** mit Musterlösung. Vorinstalliert: „Epik – Deutsch 3. Klasse“ und „Biologie 5. Klasse“.
- **Profile**: Jedes Familienmitglied hat sein eigenes Profil mit eigenem Fortschritt.
- **Richtungs-getrennter Fortschritt**: De → Fremdsprache und Fremdsprache → De werden getrennt gezählt.
- **Pro Einheit**: Unidad, Modul oder Kapitel einzeln auswählbar; Fortschrittsanzeige pro Einheit.
- **Streaks + Leaderboard**: Meilenstein-Animationen, Bestenliste über alle Profile (Streaks + erledigte Wörter).
- **Hilfen in der Auflösung**: eigene Antwort und Lösung untereinander, dazu Beispielsatz, Formen, verwandte Wörter, Fremdwörter (nicht Teil der Prüfung). Sie bleibt stehen, bis man auf „Weiter“ tippt.
- **GitHub-Sync**: Spielstand (Vokabeln + Lern-Module) synct automatisch zwischen allen Geräten der Familie.
- **Auto-Update**: Banner informiert, wenn eine neue Version bereitliegt — ein Tipp auf „Neu laden“, fertig.
- **Als App installierbar**: auf dem iPhone über Teilen → „Zum Home-Bildschirm“. Startet dann ohne Safari-Leiste, im Vollbild.
- **Wirklich offline**: die komplette App liegt nach dem ersten Start auf dem Gerät. Im Bus ohne Empfang läuft alles außer Sync.
- **Dark Mode**: folgt der Systemeinstellung, lässt sich in den Einstellungen (Zahnrad) umschalten.

## Benutzung

### Variante A — GitHub Pages (empfohlen)

Direkt im Browser öffnen: https://juergenpod.github.io/VocabularyCheck/  
(Pages muss in den Repo-Settings aktiviert sein → Settings → Pages → Source: `main` / `/ (root)`)

### Variante B — Lokal

Den **ganzen Ordner** herunterladen (Code → Download ZIP) und `index.html` per Doppelklick öffnen. Die Unterordner `css/`, `js/`, `vocab/`, `learn/`, `fonts/` und `icons/` müssen daneben liegen — nur `index.html` allein reicht nicht. Funktioniert über `file://`, nur:
- Kein Service Worker (Browser erlauben den nur auf `https://`) — das Update-Banner verlinkt dann auf die Raw-Datei statt neu zu laden.
- Sonst identisch.

### Profil anlegen

Beim ersten Start erscheint die Profil-Auswahl. Neues Profil → Name eingeben → los.

## GitHub-Sync für die Familie einrichten

Damit Papa-PC, Mama-Handy und Kinder-Tablet denselben Fortschritt sehen.

### Einmalig (vom Repo-Owner):

1. **Privates Save-Repo anlegen**: `JuergenPod/VocabularyCheck-Saves` (private)
   - Initialdatei `savestates.json` mit Inhalt: `{"lastUpdated":"","profiles":{}}`
2. **Fine-grained Personal Access Token erstellen**:
   - github.com → Settings → Developer Settings → Personal access tokens → Fine-grained
   - Repository access: **Only select repositories** → `VocabularyCheck-Saves`
   - Permissions: `Contents: Read and write`, `Metadata: Read`
   - Ablauf: z.B. 1 Jahr
3. **Token an die Familie weitergeben** (Passwort-Manager oder Signal, nicht per E-Mail)

### Pro Gerät:

1. App öffnen → Profil auswählen oder anlegen
2. Einstellungen (Zahnrad) → GitHub-Sync
3. Token einfügen und die Verbindung testen
4. Fertig. Synct automatisch nach jeder Änderung (Debounce 5 Sekunden).

### Nach einem Update

Alle Geräte einmal öffnen und „Neu laden“ antippen. Ein Gerät mit der alten Fassung kennt den Lernplan und das Zurücksetzen nicht und kann beides beim Abgleich überschreiben. Gelernte Wörter gehen dabei nicht verloren.

### Spielstand sichern

Einstellungen (Zahnrad) → „In Datei sichern“ legt den Stand des aktiven Profils als Datei ab, „Aus Datei laden“ holt ihn zurück.

### Private Vokabelsets

Sets, die nicht öffentlich werden dürfen, etwa die Wortliste eines Schulbuchs, liegen im Save-Repo unter `sets/<id>.json`. Jedes Gerät mit Token lädt sie beim Abgleich und hat sie danach auch offline. Wie die Datei entsteht: [docs/ENTWICKLUNG.md](docs/ENTWICKLUNG.md).

### Token-Leak?

Token widerrufen → github.com → PAT-Liste → Revoke. Neuen Token erzeugen. Familie informieren.

## Eigene Vokabeln hinzufügen

Es gibt zwei Wege:

- **Einstellungen (Zahnrad) → „Eigene Vokabeln laden“**: spontane Zusatzwörter aus einer CSV-Datei, bleibt im Profil.
- **Festes Set erweitern**: siehe [docs/ENTWICKLUNG.md](docs/ENTWICKLUNG.md).

## Dateien im Repo

| Pfad | Zweck |
|---|---|
| `index.html` | Markup und Script-Tags — hier steht die Ladereihenfolge |
| `css/app.css` | Design-System und Styling |
| `manifest.webmanifest` | Macht die App installierbar (Name, Icons) |
| `sw.js` | Service Worker — Offline-Cache und Update |
| `fonts/`, `icons/` | Schrift für fremdsprachige Wörter, App-Icons, Lizenzen |
| `js/` | Die App (`answer`, `plan`, `merge`, `store`, `quiz`, `train`, `ui`, `sync`, `leaderboard`, `learn`, `pwa`, `app`) plus Tests |
| `vocab/es-training.js` | Spanisch-Training; Quelle und Lizenz der Sätze in `vocab/TATOEBA.txt` |
| `vocab/es-de.js` | Spanisch 1. Klasse |
| `vocab/la-de.js` | Latein 1. Klasse |
| `vocab/la3-de.js` | Latein 3. Klasse |
| `learn/epik-de.js` | Lern-Modul „Epik – Deutsch 3. Klasse“ (Karteikarten + Quiz + Textanalyse) |
| `learn/bio5-de.js` | Lern-Modul „Biologie 5. Klasse“ |
| `screenshots/` | Quellmaterial für Vokabel-/Lern-Extraktion (nicht im Repo) |
| `docs/ENTWICKLUNG.md` | Entwickler-Doku |

## Fehler / Wünsche

Issue im Repo anlegen oder direkt Juergen fragen.

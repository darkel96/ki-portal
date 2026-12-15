# KI-Hub

Internes KI-Portal: Applikationen als Kacheln, nach Bereichen gefiltert, und ein Baukasten, in dem Fachanwender eigene KI-Applikationen ohne Programmierung zusammenstellen. Die KI läuft zentral über Microsoft 365 Copilot (Microsoft Graph); Applikationen enthalten keine Verbindungsdaten.

Fachliches Konzept und Datenmodell: [KI-Baukasten-Konzept.md](KI-Baukasten-Konzept.md). Der frühere Einzeldatei-Prototyp liegt unter [prototyp/](prototyp/).

## Technik

React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/ui, React Router, Zod (App-Schema), dnd-kit (Ziehen und Ablegen, auch per Touch und Tastatur), Motion (Animationen), DOMPurify (Bereinigung von KI-Ausgaben), MSAL (Anmeldung), Anthropic-SDK (Testmodus mit eigenem Schlüssel), mammoth / read-excel-file / pdf.js (Datei-Uploads lesen), JSZip (Dateipakete), pdfmake / docx / write-excel-file / pptxgenjs (Ergebnisse als PDF, Word, Excel, PowerPoint).

## Starten

```bash
npm install
npm run dev
```

Ohne Konfiguration läuft der Hub im **Simulationsmodus**: Apps zeigen die Anfrage, die an die KI ginge, und speichern im Browser.

## Konfiguration

Werte in `.env.local` eintragen (Vorlage: [.env.example](.env.example)):

| Variable | Bedeutung |
|---|---|
| `VITE_ENTRA_CLIENT_ID` | Client-ID der zentralen Azure-Anwendung (App-Registrierung) |
| `VITE_ENTRA_TENANT_ID` | Tenant-ID |
| `VITE_GRAPH_SCOPES` | Delegierte Graph-Berechtigungen, durch Leerzeichen getrennt; leer = die sieben der Copilot-Chat-API (siehe unten) |
| `VITE_SP_ORDNER_URL` | Gemeinsamer Speicher: Adresse eines SharePoint-Ordners (leer = Browser bzw. `public/hub-config.json`) |
| `VITE_ADMINS` | Feste Verwaltung, E-Mails mit Komma (Standard `dario.keller@koerber.com`) |
| `VITE_DIENST_URL` | Adresse des Hub-Dienstes, wenn er den Hub nicht selbst ausliefert (sonst `public/hub-config.json` → `dienst.url`) |

In der App-Registrierung als Redirect-URI (Typ „Single-page application“) `https://<host>/auth-redirect.html` eintragen.

## Hub-Dienst: Läufe ohne offenen Tab

Mit dem Hub-Dienst (`server/`) laufen Läufe und Aufträge auf dem eigenen Linux-Server weiter, auch wenn der Tab
geschlossen oder der PC aus ist; Aufträge laufen nach Zeitplan und gehen auf Wunsch per E-Mail oder Teams raus. Einrichtung,
Azure-Schritte und Betrieb: [SERVER.md](SERVER.md). Ohne Dienst läuft alles wie bisher im Browser.

## Aufträge mit Zustellung per E-Mail oder Teams

Jede Applikation lässt sich als Auftrag planen („Voreinstellungen“ → „Regelmäßig ausführen“): feste Eingaben als
Voreinstellung, Zeitplan (täglich, werktags, wöchentlich, monatlich) und ein Ziel für das Ergebnis:

- **Nur im Verlauf von Mein Hub**: wie bisher.
- **Per E-Mail**: an die eigene Adresse (Feld leer), an eine andere (etwa ein Team-Postfach) oder an mehrere,
  getrennt mit Komma oder Semikolon; „ich“ steht für die eigene Adresse („ich, anna.berger@koerber.com“). Alle stehen
  gemeinsam im An-Feld, höchstens 50. Microsoft Graph `Mail.Send`.
- **Als Teams-Nachricht**: in den Chat mit sich selbst (Feld leer), an eine Person (ihre E-Mail-Adresse, Einzelchat)
  oder in einen Chat oder Kanal über eine Webhook-Adresse (`https://…`; in Teams: Chat oder Kanal → Workflows → „Beim
  Empfang einer Webhook-Anforderung posten“). Graph `Chat.ReadWrite` und `ChatMessage.Send`; der Webhook braucht keine
  Berechtigung. Nachrichten in den eigenen Chat gehen im eigenen Namen raus, Teams zeigt dafür weder Hinweisfenster
  noch Zähler; wer benachrichtigt werden will, nimmt den Webhook (dann schreibt der Workflows-Bot) oder die E-Mail.

Mermaid-Ablaufdiagramme zeichnet der Hub mit weichen S-Kurven (`curve: "bumpY"` in `src/lib/diagramm.ts`) statt mit Treppenlinien; das macht Abzweigungen an Entscheidungen ruhiger. Endet eine Linie an der Seitenwand eines Kastens (Rückkanten, Zusammenführungen), läuft sie dort waagerecht ein, damit die Pfeilspitze in die Wand zeigt und nicht schräg nach unten (`pfeileAnsetzen`). Jedes gezeichnete Diagramm hat „Öffnen“ (auch per Klick auf das Bild): ein Fenster mit Zoom (Mausrad, Knöpfe, Tasten +/−/0), Verschieben durch Ziehen, Einpassen und 100 % (`src/lib/diagrammAnsicht.ts`); Escape oder Klick daneben schließt. Die globale Regel verlangt höchstens etwa 15 Kästen je Diagramm und höchstens 5 nebeneinander, größere Themen als mehrere Diagramme. Entscheidungsrauten sind hell orange (Körber-Orange, `ROLLEN` in `src/lib/diagramm.ts`); die globale Diagramm-Regel (`DIAGRAMM_HINWEIS`) verlangt höchstens eine kurze Erläuterungszeile je Kasten.
Diagramme im Ergebnis (Mermaid, SVG) kommen in Mail und Teams-Chat als eingebettetes Bild an, so wie der Hub sie
zeichnet; im Hub-Dienst übernimmt das ein Headless-Chromium im Container (`HUB_CHROMIUM`, siehe `SERVER.md`). Lehnt
Microsoft die Bilder ab, geht die Nachricht mit dem Quelltext raus. Webhook-Karten zeigen statt des Diagramms einen
Hinweis auf den Verlauf.

„Zustellung testen“ im Dialog schickt sofort eine Testnachricht auf dem gewählten Weg. Die Zustellung übernimmt der
Hub-Dienst (auch bei geschlossenem Hub) oder, ohne Dienst, der Browser mit der Copilot-Anmeldung, sobald der Auftrag
dort gelaufen ist; im Verlauf steht zu jedem Lauf, wohin das Ergebnis ging oder woran die Zustellung scheiterte. Die
Graph-Berechtigungen müssen in der Azure-App-Registrierung als delegierte Berechtigungen eingetragen und freigegeben sein;
der Browser fragt beim ersten Mal nach der Zustimmung. Markdown wird für Mail und Teams in schlichtes HTML übersetzt
(Überschriften, Listen, Tabellen, Links); Kanäle bekommen eine Adaptive Card.

Zwei Vorlagen zeigen das Muster: **Wochen-Briefing** (Termine der kommenden Woche, E-Mails und Teams-Nachrichten der
letzten Tage → Prioritäten, offene Zusagen, Risiken, Fragen fürs Team; Empfehlung montags 07:00 per E-Mail) und
**Wochenrückblick** (E-Mails, Teams-Nachrichten und Termine der Woche zu einem Projekt → Statusbericht und
Teams-Nachricht; Empfehlung freitags 16:00 als Teams-Nachricht). Eine Vorlage kann eine solche Empfehlung tragen
(`auftrag` in der App); der Dialog übernimmt sie als Vorschlag.

### Eigene E-Mails, Teams und Kalender als Wissensquellen

Neben SharePoint, Dateien und Webseiten kennt der Hub drei Quellen aus Microsoft 365 der angemeldeten Person, ohne
Adresse, dafür mit Zeitraum und Filter: **Meine E-Mails** (Posteingang, Unterordner und Gesendete der letzten N Tage;
ohne Gelöschte, Junk, Entwürfe), **Meine Teams-Chats und -Kanäle** (Chats mit neuen Nachrichten im Zeitraum, dazu die
Kanäle der eigenen Teams) und **Mein Kalender** (Termine N Tage zurück und voraus). Der Filter nennt Wörter mit Komma
(„KTE, Nordhafen“); nur Nachrichten, in denen eines vorkommt, gehen mit. Platzhalter wie `{{thema}}` im Filter füllt der
Hub aus den Eingaben, so bestimmt die Person beim Start das Projekt. Jede Nachricht geht mit Absender, Datum und Link
an die KI, damit sie als Quelle verlinkt werden kann („Was die KI bekommen hat“ zeigt, wie viele Nachrichten gelesen
wurden). Ohne Copilot-Anmeldung liefern die Quellen Beispiele, damit sich eine App im Baukasten prüfen lässt.

Graph-Berechtigungen (delegiert, in der Azure-App einzutragen): `Mail.Read` (in den Copilot-Berechtigungen enthalten),
`Chat.Read`, `ChannelMessage.Read.All`, `Team.ReadBasic.All`, `Channel.ReadBasic.All` für Teams, `Calendars.Read` für
den Kalender. Der Hub-Dienst braucht sie in `HUB_GRAPH_SCOPES` (Standard enthält sie).

## Lernschicht für Fachexperten-Chats

Ein Chat-Experte lernt nicht im Modell, sondern über das System drumherum: Die Rolle (Tonfall, Belegregel) bleibt
fest; dazu kommt je KI-Schritt ein Block **Hausregeln**, der nur durch Freigabe wächst. Unter jeder Antwort gibt es
Daumen hoch/runter mit Kommentar, Antworten ohne Fundstelle werden vermerkt. Im Baukasten (Reiter „Lernen“) wertet
die KI die Rückmeldungen aus und macht Vorschläge (Begriffe, häufige Fragen, Hausregeln); eine Person nimmt an, ändert
oder verwirft. Jede Übernahme ist eine Fassung mit Datum und Grund und lässt sich zurückdrehen. Mit Hub-Dienst liegen
Rückmeldungen zentral und die Auswertung läuft von selbst, sobald genug neue da sind.

Die Hausregeln sind Kontext, kein Wissen: Sie stehen in der Anfrage nach der Wissensgrenze und sagen der KI
ausdrücklich, dass die Antwort weiterhin aus den Auszügen der Quellen kommt und ein Begriff aus den Hausregeln die
Suche in den Unterlagen nie ersetzt. Sagt eine Antwort „nichts gefunden“, steht der Grund sichtbar darunter: Quelle
ohne Adresse, Quelle nicht lesbar, keine Treffer zur Suche oder gelesen, aber ohne Beleg; „Was die KI bekommen hat“
zeigt die Einzelheiten. Eine Quelle ohne Adresse zählt nicht als fehlende Unterlage.

**Häufige Fragen:** Freigegebene Frage-Antwort-Paare (aus der Auswertung, aus dem Chat per „Als häufige Frage
vorschlagen“ oder von Hand) beantwortet der Experte sofort, ohne KI, mit Hinweis „Gespeicherte Antwort“; ein Klick
fragt trotzdem die KI. Das spart Wartezeit bei wiederkehrenden Fragen.

## Anmeldung (Betrieb mit Copilot)

Ist die Copilot-Anbindung eingerichtet (Build-Umgebung), ist der Hub erst nach der Anmeldung mit dem Firmenkonto nutzbar. Der Ablauf ist auf „kein Klick“ ausgelegt:

1. **Still**: zuerst der Zwischenspeicher (angemeldet bleiben über Tabs und Neustarts), sonst Single Sign-on über die bestehende Microsoft-Sitzung des Browsers (höchstens 3 s).
2. **Automatische Weiterleitung**: klappt das nicht, leitet der Hub einmal je Browsersitzung zu Microsoft weiter (kein Pop-up, auch auf dem Handy). Mit angemeldetem Windows-/Microsoft-Konto geht das ohne Eingabe durch; zurück geht es auf dieselbe Seite.
3. **Anmeldemaske**: nur wenn die Weiterleitung mit einem Fehler zurückkommt oder abgebrochen wurde, erscheint eine Maske mit „Mit Firmenkonto anmelden“ und einem verständlichen Hinweis (technische Details für die IT kopierbar).

Die Weiterleitung nutzt die registrierte Seite `auth-redirect.html`; in der App-Registrierung ist nichts weiter nötig. „Abmelden“ im KI-Menü vergisst das Konto nur im Hub (die Microsoft-Sitzung bleibt). Eine im KI-Menü eingetragene Testverbindung leitet nie von selbst weiter, sondern zeigt die Maske.

## Copilot testen

Ohne Build-Konfiguration lässt sich Copilot direkt im Browser testen, z. B. am Firmenrechner auf der Testseite oder mit `npm run dev`:

1. **App-Registrierung** in Microsoft Entra ID (bestehende oder neue):
   - „Authentifizierung“ → Plattform **„Single-page application“** mit der Weiterleitungsadresse, die das KI-Menü anzeigt (z. B. `https://darkel96.github.io/ki-portal/auth-redirect.html` oder `http://localhost:5173/auth-redirect.html`). Als „Web“ eingetragen klappt die Anmeldung aus dem Browser nicht.
   - „API-Berechtigungen“ → Microsoft Graph, **delegiert**, alle sieben, die die Copilot-Chat-API verlangt: `Sites.Read.All`, `Mail.Read`, `People.Read.All`, `OnlineMeetingTranscript.Read.All`, `Chat.Read`, `ChannelMessage.Read.All`, `ExternalItem.Read.All`, jeweils mit **Administratorzustimmung**. Für Bilder im Fachexperten-Chat dazu `Files.ReadWrite.AppFolder` (delegiert, nur der App-eigene OneDrive-Ordner), ebenfalls mit Administratorzustimmung; ohne sie funktionieren Chat und Dokument-Anhänge trotzdem.
   - Automatisch: [scripts/entra-einrichten.ps1](scripts/entra-einrichten.ps1) (PowerShell mit Azure CLI) legt die Registrierung „KI-Hub“ an oder erweitert eine bestehende (`-ClientId …`), trägt Weiterleitungsadressen und Berechtigungen ein und versucht die Administratorzustimmung. Mit `-Dienst` richtet es auch alles für den Hub-Dienst ein (siehe `SERVER.md`).
2. Nutzer mit **Microsoft-365-Copilot-Lizenz**.
3. Im Hub oben rechts das KI-Menü öffnen → „Mit Copilot testen“ → Client-ID und Tenant-ID eintragen (bleiben im Browser) → „Verbindung testen“. Fehler werden mit Hinweis angezeigt, was in der Registrierung fehlt (z. B. AADSTS50011 = Weiterleitungsadresse fehlt, Graph 403 = Lizenz oder Berechtigung fehlt).

Die Copilot-Chat-API ist Beta (`/beta/copilot/conversations`); Microsoft unterstützt sie nicht für den Produktivbetrieb.

## Prüfseite und Dateipakete

Eine Applikation kann die Person prüfen und korrigieren lassen, was die KI gelesen hat (Vorbild: die
Serviceangebote-App auf CHARLESTOWN):

- Ein KI-Schritt mit Ausgabeformat „JSON-Daten“ liest z. B. eine hochgeladene Checkliste.
- Eingabefelder auf einer späteren Seite bekommen im Baukasten unter „Vorbelegen aus KI-Ergebnis“ den Pfad
  `schritt.feld` (etwa `lesen.produkte.wartungsvertrag.status`). Sobald der Schritt fertig ist, stehen die Werte in
  den Feldern; Auswahllisten werden auf ihre Optionen abgebildet. Was die Person von Hand ändert, bleibt
  bei einem erneuten Lauf erhalten. „Weiter“ auf eine solche Seite startet den Lese-Schritt von selbst, wenn er
  noch nicht gelaufen ist; ein Hinweis auf der Seite zeigt Laufen, Fehler und „Erneut versuchen“.
- Liefert die KI für ein Feld ein Objekt `{"wert", "hinweis", "klaeren"}`, steht der Hinweis unter dem Feld
  (z. B. Fundstelle) und `klaeren: true` markiert es gelb mit „Zu klären“, bis die Person es setzt.
- Schritte, deren Ergebnis nur Felder vorbelegt, erscheinen nicht als Kachel in der Ergebnisübersicht.

### Tabelle

Der Baustein **Tabelle** (Palette, Gruppe „Eingaben“) ist für Listen mit wechselnder Zeilenzahl, etwa die Positionen
einer Kalkulation, und daneben Spalten zum Eintragen, etwa Stunden je Gewerk.

- **Spalten** legt man im Baukasten an: Titel, Typ (Text, Zahl, Datum), Werte „Aus dem KI-Ergebnis“ oder „Trägt die
  Person ein“, bei Zahlen optional eine Summenzeile. Der Schlüssel jeder Spalte folgt ihrem Titel.
- **Zeilen** kommen aus einer Liste im JSON-Ergebnis eines Lese-Schritts: „Vorbelegen aus“ `lesen.positionen`, jedes
  Objekt eine Zeile. Den Aufbau der Liste mit den Schlüsseln der KI-Spalten bekommt der Lese-Schritt automatisch
  in seine Aufgabe. Schreibweise der Schlüssel ist egal, leere Zeilen fallen weg.
- Werte aus dem KI-Ergebnis sind nur lesbar, außer „dürfen korrigiert werden“ ist gesetzt. Zeilen lassen sich von
  Hand ergänzen und löschen. Mit „weitere Zahlenspalten anlegen“ fügt die Person beim Ausfüllen eigene Spalten
  hinzu, z. B. je Mitarbeiter, jeweils mit Summe.
- Enter springt in dieselbe Spalte der nächsten Zeile. Zahlen dürfen deutsch („1.234,5“) oder mit Punkt geschrieben
  werden. Kopf- und Summenzeile bleiben stehen, nur die Zeilen scrollen. Steht die Tabelle allein auf ihrer Seite,
  nutzt sie die volle Höhe.
- Spätere Schritte bekommen die Tabelle über `{{key}}` als Markdown-Tabelle samt Summenzeile. Pflicht heißt:
  mindestens eine Zeile.

### Terminplan für MS Project

Enthält ein Ergebnis eine Vorgangstabelle, steht neben „Kopieren“ ein eigener Knopf **MS Project** (.xml). Die Datei
erzeugt der Hub selbst im Microsoft-Project-XML-Format (MSPDI), die KI schreibt kein XML. MS Project öffnet sie über
Datei → Öffnen → Dateityp „XML-Format“.

- Erkannt wird die erste Markdown-Tabelle mit einer Namensspalte (Vorgangsname, Vorgang, Aufgabe, Name) und Dauer,
  Anfang oder Ende. Dazu optional: Nr, Vorgänger (`2`, `2;3`, `2EA+1`, `3AA`, auch FS/SS/FF/SF) und Gewerk bzw. Phase.
- Je Gewerk entsteht ein Sammelvorgang. Ein Anfang wird zur Einschränkung „Anfang nicht früher als“, Dauer 0 zum
  Meilenstein, Summenzeilen fallen weg. Daten als `2027-03-15` oder `15.03.2027`, Dauer in Arbeitstagen.
- Die Vorgänge sind automatisch geplant: MS Project rechnet die Termine mit seinem Standardkalender (Mo–Fr, 8 h)
  und den Vorgängern nach.

## Retrofit-Terminplan aus der GU-Kalkulation

Vorlage „Retrofit-Terminplan (GU-Kalkulation)“ (`src/lib/seedRetrofit.ts`, Adresse `/app/retrofit-gu`); gerechnet wird ohne KI, Copilot prüft nur:

- Hochladen der GU-Kalkulation (`.xlsm` oder `.xlsx`, ab Version 38.0; Makros laufen nicht). `src/lib/gukalk.ts`
  erkennt sie an den Reitern und liest die Eingaben aus „PM - BL“, „Automatisierung“, „Software“, „Visualisierung“
  und „GU-Zukauf“ über Beschriftungen und Spaltenköpfe, nicht über feste Zellen. Preise und Kostensätze liest er
  nicht. Wochenendarbeit vor Ort (Installation, Inbetriebnahme) wird ein eigener Vorgang „… – Wochenende“; Nachtarbeit
  und Wochenendarbeit im Haus stehen als Hinweis im Kasten „Bitte prüfen“, nicht im Plan. Projektposten (Projektmanagement,
  CAD, SYSE, SIM, Baustellenleitung, Schulungen) kommen aus der Spalte „Stunden“ in „Angebotskalk“, ohne sie aus den
  Eingabefeldern und Abschnittssummen von „PM - BL“.
- Stundenabgleich: Jeder Posten in „Angebotskalk“ wird gegen die gelesenen Stunden geprüft, dazu die Summe der
  Eigenleistung. Die Werkstatt weicht ab, weil die Kalkulation Ausbildungsstunden mit dem Azubi-Faktor umrechnet; alles
  andere ist „bitte prüfen“. Kurzfassung unter der Tabelle auf der Prüfseite, die Tabelle unter dem internen Plan.
- Keine stillen Nullen: Ohne Stunden und Zeiten bricht das Lesen mit einer Meldung ab; Pakete ohne Stunden und Tage
  stehen als Hinweis unter dem Plan.
- Abgestimmt mit der Fachseite (07.12.2026): Lieferzeiten im GU-Zukauf sind Kalendertage (die Lieferung läuft auch am
  Wochenende und in den Betriebsferien), Montagezeiten Arbeitstage; steht „Wochen“ in der Zelle, zählt eine Woche 7
  bzw. 5 Tage. Installation und „Werkstatt inkl. Ausbildung IBN-Unterstützung auf Baustelle“ (Reiter „Automatisierung“)
  sind mit 2 Personen vorbelegt, sonst 1 Person. Eine feste Reihenfolge gibt es nicht: Die Regel unten
  ist ein Vorschlag: Die Spalte „Beginnt nach“ ist damit vorbelegt und lässt sich je Paket ändern – Klick in die Zelle
  öffnet eine Liste der Vorgänge zum Ankreuzen (Tabellenspalte vom Typ „zeilen“) (Start = ab Projektstart, sonst die
  Zeilen, die vorher fertig sein müssen; ein Kreis wird gemeldet).
- Prüfseite: Seite „Projekt“ mit Terminierung (vorwärts ab Projektstart oder rückwärts vom Liefertermin), Projektstart,
  Liefertermin, Arbeitstag im Haus und vor Ort, einfache Fahrzeit, Betriebsferien, Einsatzort und weitere freie Tage; Seite „Arbeitspakete“ mit Zeile, Gewerk, Phase, Vorgang, Stunden,
  Tage, Personen und „Beginnt nach“. Rückwärts sucht der Hub den spätesten Start, bei dem die Übergabe am Liefertermin
  (bzw. am Werktag davor) liegt, und meldet, wenn dieser Start schon vorbei ist. Ohne Wahl rechnet er rückwärts, wenn
  nur ein Liefertermin und kein Projektstart angegeben ist, sonst vorwärts; vorwärts mit Liefertermin steht unter dem
  Plan, ob die Übergabe ihn hält. Der externe Plan übernimmt die Reihenfolge aus dem internen, überlappende Phasen
  als Anfang-Anfang („3AA“).
- Live läuft eine übernommene Kopie der Vorlage aus `public/hub-daten/apps.json` (`retrofit-gu`, Adresse
  `/retrofit-terminplan-gu-kalkulation`). Ändert sich die Vorlage, die Kopie im selben Pull Request nachziehen –
  sonst bleibt live der alte Aufbau. Ältere Tabellen mit der Spalte „Wochen“ rechnet die Funktion in Tage um.
- `src/lib/guterminplan.ts` rechnet den internen Plan (je Gewerk und Tätigkeit) und den externen (je Phase) auf
  Werktage; beide mit Gantt und Vorgangstabelle für den MS-Project-Export. Die Annahmen stehen unter jedem Plan.
  Projektleitung läuft über das ganze Projekt, die Baustellenleitung von der ersten Arbeit vor Ort bis zur Übergabe;
  weicht diese Zeit um eine Woche oder mehr von den Wochen vor Ort der Kalkulation ab, steht es unter dem Plan.
- Kalender: Montag bis Freitag ohne Feiertage und ohne die Betriebsferien von der Seite „Projekt“, in zwei Kalendern.
  Büro und Werkstatt: Feiertage in Baden-Württemberg. Vor Ort (Lieferung, Montage, Installation, Inbetriebnahme,
  Baustellenleitung, Übergabe): Feiertage des Einsatzorts (`src/lib/feiertage.ts` – Bundesländer, Nachbarländer,
  Großbritannien, USA, mit Ostern und Ersatztagen gerechnet) und die „Weiteren freien Tage vor Ort“. MS Project rechnet
  mit seinem eigenen Kalender nach – der Hinweis steht unter dem Plan.
- Arbeitstag nach den Sonderregeln der Kalkulation (Fachseite, 15.12.2026): Die Felder sind die Tagesdauer mit Pause,
  im Haus (leer = 7 h 48 min) und auf der Baustelle (leer = 10 h), höchstens 10 – mehr wird begrenzt und gemeldet.
  Gerechnet wird mit der Arbeitszeit: Tagesdauer minus Pause (45 min ab 9 h, 30 min ab 6 h), also 7 h 18 min bzw.
  9 h 15 min.
- Sonderaufwände (`src/lib/sonderaufwand.ts`, Seite „Sonderaufwände“, nur intern): Installation und Inbetriebnahme mit
  Stunden legt der Hub je Person auf Tage. Fahrzeit laut Kalkulation (Zeile „Fahrzeit …“ des Gewerks, Spalte
  „Fahrzeit (h)“ der Arbeitspakete, alle Personen zusammen) geht vor: je Person Fahrzeit ÷ Personen, verteilt auf die
  Hin- und Rückfahrten des Einsatzes – passt sie nicht zur Entfernung, steht ein Hinweis da. Ohne sie: einfache
  Fahrzeit = Anreise in km („PM - BL“) ÷ km/h („GD“), auf der Seite „Projekt“ vorbelegt. Bis 30 Minuten wird täglich
  gependelt (ohne Spesen und Übernachtung); das Fahren ist Arbeitszeit, das Team arbeitet gemeinsam. Darüber gilt im
  Inland die Woche: Anreise am ersten, Abreise am letzten Arbeitstag, keine Anreise für einen einzelnen Tag vor dem
  Wochenende. An Reisetagen und beim Pendeln Fahrt und Arbeit zusammen höchstens 10 h, für alle (Sonderregeln); die
  Pause kommt dazu und richtet sich nach beidem. Im Ausland gilt die 10/4-Regel: 10 Arbeitstage am Stück,
  dazwischen über das Wochenende vor Ort, danach 4 Tage frei. Übernachtung und Spesen kommen aus „GD“ (Satz für den Ort der
  Baustelle; ohne Satz die Sonderregeln: 120 €, 43 €, An- und Abreisetag 22 €). Ergebnis je Vorgang: Fahrzeit in
  Stunden und Auslösung in Euro, dazu die Zellen der Kalkulation (Reiter „Automatisierung“: „Fahrzeit …“ in Spalte I,
  „Sonderaufwand (Auslösung Install./IBN)“ in Spalte N) und die Reise je Vorgang. Der Terminplan rechnet mit denselben
  Einsatztagen. Baustellenleitung und SIM rechnet die Kalkulation in „PM - BL“ selbst.
- Folgt ein Einsatz vor Ort am nächsten Arbeitstag auf einen anderen desselben Teams (je Bereich AUT, IT-Software,
  Visualisierung: Installation und Werkstatt bzw. IBN-Unterstützung ein Team, Inbetriebnahme eines), bleiben die Leute
  dort – nur bei gleicher Personenzahl, sonst wird getrennt mit Heimfahrt gerechnet und das steht auf der Seite.
  Im Ausland auch über das Wochenende, solange die 10/4-Regel keine Pause verlangt.
- Wochenendarbeit vor Ort (Nutzer, 15.12.2026): Der Vorgang „… – Wochenende“ läuft im eigenen Kalender nur Samstag und
  Sonntag (ohne Feiertage und freie Tage vor Ort), je Tag wie werktags vor Ort; die Dauer zählt die Wochenendtage. Die
  Fahrzeit des Gewerks gehört zur passenden Zeile (Werktag/Wochenende); fehlt der andere Vorgang, bekommt dieser sie mit.
  Über alle Einsätze gilt: Reist ein Team an dem Tag ab, bevor es für einen anderen Einsatz wieder anreist (Freitag →
  Samstag, Sonntag → Montag), bleibt es im Hotel – gleiche Personenzahl vorausgesetzt (`verbinden()` in
  `sonderaufwand.ts`); der Rest des zweiten Einsatzes wird dann ohne Anreise neu gerechnet, der erste Tag zählt voll.
  Oben im Plan steht der Vorgang mit den meisten Wochenenden, die übrigen als Spanne.
- Darstellung: Daten in Tabellen und Texten deutsch (29.07.2027), im Gantt intern ISO. Oben steht eine Zeile mit den
  Eckdaten (Projektstart · Übergabe · Wochen bzw. Fahrzeit · Auslösung), darunter der Kasten „Bitte prüfen“ mit
  allem, was der Planer entscheiden oder von Hand eintragen muss; die übrigen Annahmen und „So ist gerechnet“ stehen
  am Ende, kurz gefasst. Namen nur zur Anzeige gekürzt (`kurzname.ts`): „Installation (durch KSCA Leingarten
  Mitarbeiter)“ → „Installation“, Gewerk „AUT 148- FT- Sonderanlagen (Fördertechnik) – Stationär“ → „AUT 148 ·
  Stationär“ – auch in der MS-Project-Datei. Sonderaufwände: eine Tabelle je Vorgang mit der Reise in Kurzform
  („21 × Sa–So“, „bleibt für Nr 9“, „schon vor Ort (Nr 8)“), kein Einsatz je Woche mehr. Der Stundenabgleich zeigt nur
  Abweichungen, die Annahmen sind auf wenige Zeilen gekürzt, Feiertage nur gezählt (im Gantt grau). Der externe Plan
  hat keine Annahmen – Fahrzeiten, Personen und Regeln gehen nicht an den Kunden. Gantt ohne eigenen Titel, mit größerer
  Schrift und Balken (13 px, 24 px); rot die Kette, die die Übergabe bestimmt (`bestimmendeKette()`, Mermaid `crit`). In
  der Tabelle stehen Anfang und Ende mit Wochentag („Sa 06.02.2027“) – der MS-Project-Leser liest das Datum darin.
- Einsatzort: aus „Ort der Baustelle“ der Kalkulation vorbelegt, wenn das Land in der Liste steht. Für Deutschland bleibt
  das Feld leer, weil die Kalkulation kein Bundesland nennt.
- Auswahllisten (`select`) haben bis zu 40 Optionen, Auswahlknöpfe (`radio`) bis zu 20.
- Regel für die Abhängigkeiten: Geräte (Regalbediengerät, Shuttle, Fördertechnik, EBB, Sorter) werden nach Regal und Stahlbau
  montiert; eine Installation wartet auf Elektrokonstruktion, Werkstatt und die Zukauf-Montagen ihres Gewerks (erkannt
  am Abschnittsnamen, nicht am Lieferanten), nicht auf die Software; die Inbetriebnahme wartet auf beides.
- Durchlaufzeit: Ist der interne Plan länger als „Projektdurchlaufzeit“, steht darunter die Kette von Vorgängen, die
  die Übergabe bestimmt.
- Planprüfung: Ein KI-Schritt (Copilot) bewertet den internen Plan – Befunde, Vorschläge für die Tabelle
  „Arbeitspakete“, Rückfragen. Er rechnet keine Termine. Die Weitergabe der Projektdaten ist intern freigegeben.
- Die Rechnung läuft über die Schrittart `funktion` (`src/lib/funktionen.ts`): eingebaute Funktionen, die im Browser und im
  Dienst ohne KI laufen. Der Baukasten zeigt sie an, bietet sie aber nicht zum Anlegen an.
- Test: `e2e/retrofit.spec.ts` mit einer nachgebauten Kalkulation. Die echte Vorlage enthält Kostensätze und gehört
  nicht ins Repository.

## Fachexperten-Chat

Der Baustein „Chat“ (Gruppe KI) macht einen KI-Schritt zum Gesprächspartner: Rolle, Wissen, Quellen und Wissensmodus
stehen am Schritt, die erste Frage geht mit Rolle, Wissen und Auszügen aus den Quellen an die KI, die Antwort wächst
sichtbar mit. Bei Copilot wird dasselbe Gespräch weitergeführt, Folgefragen bleiben kurz. Weil Copilot die Rolle nur von der ersten Nachricht kennt, hängt der Chat bei jeder Folgefrage und jeder Nachschlage-Runde im laufenden Gespräch die Feinjustierung des Bibliotheksagenten noch einmal an (der Chat nimmt dafür beim Öffnen die aktuelle Fassung des verknüpften Agenten aus der Bibliothek, nicht die in der App gespeicherte Kopie der Rolle) („Diese Regeln gelten für jede Antwort weiter“, `feinjustierungErinnerung` in `src/lib/agentenlogik.ts`); ohne Bibliotheksagent und ohne Gespräch entfällt das. Quellen nennt der Experte als
Link, der in einem neuen Tab öffnet. Im Chat lassen sich Dateien und Bilder anhängen (Büroklammer, Einfügen aus der
Zwischenablage oder Ablegen im Chat): Word, Excel, PDF und Text gehen als Text mit, Bilder beim eigenen Schlüssel direkt
als Bild, bei Copilot als Datei über den App-Ordner in OneDrive (braucht die zusätzliche delegierte Berechtigung `Files.ReadWrite.AppFolder` mit Administratorzustimmung). Mit dem Mikrofon
lässt sich eine Frage diktieren (Spracherkennung des Browsers, Chrome und Edge). Steht in einer Frage ein SharePoint-Link
auf eine Datei, liest der Experte diese Datei direkt, auch Office-Links aus der Adressleiste (`Doc.aspx?…&file=…`).
Verweisen die gefundenen Stellen auf ein anderes Dokument, schlägt der Experte dort nach (bis zu zwei weitere
Suchdurchläufe je Frage) und antwortet erst dann. Der Schritt läuft nie im Durchlauf, nur auf Frage. Mit „Experte eröffnet das Gespräch selbst“ am Baustein schickt der Chat beim Öffnen und bei „Neu beginnen“ einen versteckten Auftrag, und der Experte führt den Abschnitt START seiner Rolle aus (statt der festen Begrüßung), kurz und ohne Wissensquellen der App und des Schritts, damit Vorlagen aus den Unterlagen ihn nicht überstimmen und er schnell da ist; das kostet je Öffnen eine KI-Anfrage und ist standardmäßig aus. Schlägt die Eröffnung fehl, bleibt die feste Begrüßung. Mit „Folgefragen als Karten“ (bei jedem neuen Chat-Baustein und in den Vorlagen an, `makeBlock` in `src/lib/model.ts`; gespeicherte Bausteine ohne Angabe bleiben aus) holt der Chat nach jeder fertigen Antwort die Folgefragen in einer eigenen, kurzen Anfrage (`folgefragenAnfrage` in `src/lib/folgefragen.ts`: ein frisches Copilot-Gespräch mit nur der Frage, der Antwort bis 3.500 Zeichen und den bisherigen Vorschlägen, ohne Rolle, Auszüge und Verlauf, mit dem Auftrag, nichts nachzuschlagen) und zeigt sie als Karten unter der letzten Antwort, ein Klick stellt die Frage. Die Antwort selbst enthält keine Zeile mehr, sie ist sofort fertig, und der Chat ist gleich wieder bedienbar; bis die Karten da sind, steht „Vorschläge werden vorbereitet …“ unter ihr. Eine neue Frage, „Neu beginnen“ oder das Verlassen der Seite verwerfen die Anfrage, ein Fehler lässt die Karten still weg (`folgenHolen`, `folgenStopp` in `ChatView.tsx`). Die Folgefragen sind drei sehr kurze Karten (höchstens acht Wörter je Frage). Die Anfrage verlangt vier Fragen und endet früh, sobald drei verwendbare vollständig da sind (jede endet mit „?“, keine schon gezeigte, keine doppelte) und sich diese drei 0,8 s nicht mehr ändern; eine noch wachsende vierte Frage setzt die Ruhe nicht zurück und wird nicht gezeigt (`folgenAnfrageFertig`, `folgefragenKarten` in `src/lib/folgefragen.ts`, `vergleich` in `FertigPruefung`). Grund: Copilot hält das letzte Stück eines Texts zurück, gemessen in der Antwort 3,1 bis 9,0 s vor den letzten 26 bis 46 Zeichen und in der Karten-Anfrage 3,8 bis 4,5 s vor der dritten Frage; die Pause soll auf die vierte fallen. Schon gezeigte Vorschläge kommen nicht noch einmal, hält sich die KI nicht an die Zeile, zählen Zeilen, die mit „?“ enden. Nur die Eröffnung bekommt weiter eine letzte Zeile `FOLGEFRAGEN: Frage 1 | … | Frage 5` in ihrem Text (die Einstiegsfragen stehen in der Rolle; verlangt werden „deine vier Einstiegsfragen, danach eine weitere“, gezeigt die ersten vier als 2×2-Raster); der Chat blendet sie aus, sobald sie beginnt, stoppt der pulsierende Punkt und „Vorschläge werden vorbereitet …“ steht unter dem Text, und sind die ersten vier Fragen vollständig und ändern sie sich (samt Text davor) 0,8 s nicht, zeigt der Chat die Karten sofort, auch wenn die fünfte noch wächst, und die Eingabe ist frei (ohne eigene Statuszeile, nur der kleine Knopf „Antwort nicht weiter abwarten“ zeigt, dass Copilot noch abschließt; ein Klick auf eine Karte oder Senden merkt die Frage vor wie bei der frühen Freigabe unten). Das gilt ebenso, wenn Copilot die Zeile im Gespräch trotzdem anhängt (drei fertige Fragen, 1,5 s Ruhe). Den Strom liest der Chat dabei bis zum Ende (`kartenFruehPruefen` in `ChatView.tsx`, `folgenZeileFertig` in `src/lib/folgefragen.ts`, `FOLGEN_START_FERTIG`, `FOLGEN_FERTIG`; in der Zeile „Zeiten“ „Vorschläge gezeigt nach x s, y s vor dem Ende“, im Protokoll `kartenFrei`, `kartenFreiVorsprung`). Grund: gemessen wartete die Eröffnung bis zu 11,1 s, in zwei Fällen waren drei Fragen sofort da und die Pause lag auf der vierten. Bis #215 beendete der Chat dann das Lesen selbst; der Vortest auf `/pruefung/abbruch` zeigte, dass Copilot einen so beendeten Zug nicht zählt und Frage und Antwort vergisst (8 von 10 Läufen, turnCount bleibt stehen), nach der Eröffnung also Rolle und Regeln, die der Chat danach nicht mehr mitschickt. Im Gespräch beendet der Chat den Strom deshalb nie selbst; nur die Karten-Anfrage in ihrem eigenen Einweg-Gespräch endet weiter früh. Hält die Person eine Antwort an („Stoppen“, „Antwort nicht weiter abwarten“) oder endet der Strom an einem Fehler (Netz, Proxy, Server), geht die nächste Frage aus demselben Grund mit vollem Kontext in ein neues Gespräch. Damit jeder Chat die frühe Freigabe bekommt, verlangt eine globale Regel (`QUELLEN_REGEL` in `src/lib/folgefragen.ts`, an die Rolle angehängt wie die Regel zum Nachschlagen) den Quellenblock „Quellen:“ mit Links am Ende jeder Antwort, die sich auf Unterlagen, E-Mails, Chats oder Webseiten stützt; vorher kam er nur, wenn der Prompt des Experten ihn verlangte. Der letzte turnCount steht im Protokoll als `sseTurn`, dazu die Zeitpunkte (ms seit dem Absenden) seines letzten Wechsels, des Titelwechsels und des letzten Ereignisses überhaupt (`sseTurnZeit`, `sseNameZeit`, `sseLetztesEreignis`; in „Zeiten“: „turnCount zuletzt n, gewechselt bei x s, Titel bei y s, letztes Ereignis bei z s“). Sie klären, ob Copilot den Zug schon vor einer langen Stille am Ende meldet; dann ließe sich die nächste Frage früher senden, ohne den Strom zu schließen. Braucht der Experte erst Angaben („Produkt oder Kundenprojekt?“), schreibt er nur einen kurzen Satz und stattdessen Zeilen `RÜCKFRAGE: Frage :: Option 1 | Option 2` (nur wenn die Antwort davon abhängt, nichts, was in den Unterlagen steht oder schon beantwortet ist; alles Nötige in einer Runde, höchstens vier Fragen mit je höchstens vier Optionen, je Frage genau eine Sache, kein „Falls …“; zu einer Antwort mit Rückfragen holt der Chat keine Folgefragen). Pflicht ist nur, was der Experte nicht mit `RÜCKFRAGE (optional): …` kennzeichnet; optionale Fragen dürfen offen bleiben und gehen als „keine Angabe“ zurück, „Antworten“ ist aktiv, sobald alle Pflichtfragen beantwortet sind. Gilt eine Frage nur bei einer bestimmten früheren Antwort, schreibt der Experte `RÜCKFRAGE (wenn 1 = Kundenprojekt): …` (1 = Nummer der früheren Frage mit Optionen; auch `(optional, wenn 1 = …)`): Die Karte zeigt sie erst, wenn die Antwort passt, vorher zählt sie weder als Pflicht noch in „n von m“, und nicht gestellte Fragen gehen nicht zurück. Die Karte hat Kopfzeile mit „n von m beantwortet“, nummerierte Fragen, ein Häkchen an der gewählten Option (nochmal klicken nimmt sie zurück) und einen Hinweis „Noch n Pflichtangaben offen“; sobald die erste Zeile ankommt, steht unter der Antwort „Rückfragen werden vorbereitet …“, und eine Antwort mit offener Karte hat weder Daumen noch „Kürzer“ und Download: der Chat blendet sie aus und zeigt unter der Antwort eine Karte mit Auswahl je Frage, „Eigene Antwort …“ (Textfeld; Angaben, die nur die Person kennt, wie Projekt- oder Kundennamen, fragt der Experte laut Regel ohne Optionen, und eine einzelne „Option“, die nur zur Eingabe auffordert, etwa „Projektname angeben“, macht der Chat zur freien Frage), „Abbrechen“ (schließt die Karte, Eingabe bekommt den Fokus, nichts wird gesendet) und „Antworten“ (erst aktiv, wenn alle Fragen beantwortet sind; schickt die Antworten gebündelt als eine Nachricht; `src/lib/rueckfragen.ts`, `RueckfrageKarte.tsx`). Das ist ein eigener Schalter am Chat-Baustein („Rückfragen des Experten als Karte mit Auswahl anbieten“, standardmäßig an, unabhängig von den Folgefragen); die Regel dazu (`rueckfragenRegel` in `src/lib/rueckfragen.ts`) gilt für jeden Chat und enthält auch „nichts fragen, was im Gespräch schon beantwortet wurde“. Auch nach einer gespeicherten Antwort (ohne KI, deshalb ohne Zeile) gibt es Karten: noch nicht gestellte Vorschläge von vorher, dann passende andere häufige Fragen des Schritts (`faqFolgefragen` in `src/lib/faq.ts`), höchstens drei, nichts doppelt. Die Folgefragen sind Vertiefungen oder nächste Schritte, nie etwas, das die Antwort schon beantwortet hat. Dass sie eine eigene Anfrage sind, hat einen Grund: Als die Zeile noch am Ende der Antwort stand, wartete der Chat nach dem fertigen Text gemessen 2 bis 28 s auf sie, fast ganz in einer Pause mitten in der Zeile (Karten-Nachlauf ≈ längste Pause + 2 s), unabhängig von der Länge der Antwort; Regeln wie „nichts nachschlagen“ hielt Copilot nicht verlässlich ein. Jetzt steht die Antwort ohne diese Wartezeit da, und die Karten kommen nach. Hat Copilot die Zeile in der Eröffnung gelernt, hängt es sie im selben Gespräch oft weiter an; deshalb erinnert der Chat dort „keine Zeile mehr“ (`FOLGEFRAGEN_ENTFALLEN`), blendet eine trotzdem geschriebene Zeile immer aus und nimmt in diesem Fall deren Fragen (die eigene Anfrage entfällt dann). Unter der letzten fertigen Antwort stehen die Knöpfe „Neu schreiben“ (dieselbe Frage noch einmal, die alte Antwort wird ersetzt), „Kürzer“ und „Ausführlicher“. Beim Mitschreiben gibt der Chat den Text gleichmäßig wortweise frei (etwa 25-mal pro Sekunde, bei Rückstand schneller, der Rest nach dem Ende in höchstens 0,4 s; `src/lib/glaetter.ts`), teilt die wachsende Antwort in Abschnitte (vor Überschriften und Trennlinien, `src/lib/abschnitte.ts`), damit pro Takt nur der letzte Abschnitt neu berechnet wird und lange Antworten nicht zäher werden, zeigt beim Warten drei springende Punkte und beim Schreiben einen pulsierenden Punkt unter dem Text zeigt für Diagramme (Mermaid, SVG, draw.io) beim Schreiben einen Platzhalter „Diagramm wird gezeichnet“ statt des Quelltexts, gezeichnet wird, sobald die Antwort fertig ist, und folgt dem Text weich (eine gedämpfte Feder zieht die Ansicht zum Ende, ohne Ruck beim Start einer neuen Zeile), aber nur, solange man unten liest; Mausrad, Tippen oder Taste halten das Mitfahren an. Antworten des Experten stehen ohne Blase in der vollen Breite des Chats mit rundem „KI“-Zeichen, eigene Fragen als Blase; die Vorschläge der Eröffnung erscheinen als 2×2-Raster, später als kleine Karten; unter 560 px Breite einspaltig. Für alle Applikationen gilt ein schmaler Rand um die App-Fläche (Seitenrand oben 12 px, Innenabstand 18/16 px statt 28/24 px; `.page:has(> .app-bar-lauf)`, `.app-inner`), damit die Anwendung mehr vom Bild bekommt; die stufenweise Verdichtung langer Seiten und die Schätzung im Baukasten (`LAUF_RAHMEN`) sind darauf abgestimmt. Auf Seiten mit Chat sind Rand und Rahmen noch schmaler (ein Rahmen statt zwei), damit der Verlauf mehr Höhe bekommt. Unter jeder Antwort steht bei „Was die KI bekommen hat“ eine Zeile „Zeiten“: bis zum ersten Wort, Vorbereitung (Quellen lesen; mit Wissensquellen in Klammern die Phasen: Suchbegriffe von der KI beim Netzlaufwerk, Quellen lesen, davon Graph-Anmeldung, die langsamste Quelle und Zahl der Quellen und Fehler, `vorbereitungSuchbegriffe`, `vorbereitungQuellen`, `vorbereitungToken`, `vorbereitungQuelleMax`, `vorbereitungAnzahl`, `vorbereitungFehler` im Protokoll), bei Copilot Gespräch, erstes Zeichen und Schreiben, gesamt, Länge von Antwort und Auszügen, Zahl der Nachschlage-Runden, längste Pause beim Schreiben (unterscheidet gleichmäßig langsam von zwischendurch hängen; ab 3 s mit der Stelle: „nach x von y Zeichen“, `pauseBei` im Protokoll – mitten im Text hängt Copilot, am Ende sind es Quellen oder eine angehängte Zweitfassung). Dazu die Strom-Diagnose (`SseMessung`, nur Zeitpunkte und Zähler, nie Inhalte): „Strom: Text zuletzt bei …, Quellenblock ab … bis …, längste Pause … (nach x von y Zeichen Rohtext, `ssePauseBei`, `sseZeichen`: Stelle im ungekürzten Text mit Rück- und Folgefragen-Zeilen) bei n Textänderungen[, vom Chat beendet], Quellen-Angaben ab … bis …, Ende bei … (n von m Ereignissen nach dem letzten Text; Wechsel: turnCount, Titel, state)“ – sie zeigt, ob Copilot schon vor dem Stream-Ende etwas Verwertbares liefert (Protokollfelder `sse…`, neu `sseQuelleTextErste`, `ssePause`, `sseAenderungen`, `sseAbbruchEigen`). Gemessen am 11.12.2026: Copilot liefert vor dem Ende kein Signal (`state` bleibt gleich, keine `attributions`, turnCount und Titel ändern sich erst in den letzten Ereignissen), und die lange Pause am Ende liegt kurz vor der letzten Änderung des Quellenblocks; deshalb wird der Strom nicht früher abgebrochen. Die Karten-Anfrage steht mit „Karten-Anfrage gesamt x s (Gespräch, erstes Zeichen, Schreiben; Fragen fertig bei a / b / c, längste Pause, n Textänderungen, Strom-Ende bei …[, nach der Ruhezeit vom Chat beendet])“ – „Fragen fertig“ zählt die verwendbaren Karten, nicht die vierte Frage – in der Anzeige und als eigene Protokollzeile mit `art: "karten"` (`folgenGesamt`, `folgenNach`, `folgenErstes`, `folgenSchreiben`, `folgenGespraech`, `folgenFrueh`, `folgenFrage1`–`folgenFrage3`, `folgenPause`, `folgenAenderungen`, `folgenEnde`, `folgenEigenesEnde`). Entdoppeln und das Verstecken einer Zweitfassung greifen nur, wenn die spätere Fassung der ersten wirklich ähnelt (gemeinsame Wortvierergruppen ab 50 %); zwei Abschnitte, die zufällig gleich beginnen, bleiben beide stehen. Ein Fehler beim Streaming (400, 404 bei fortgeführtem Gespräch) lässt nur diese Anfrage über `/chat` laufen, dauerhaft nur bei 405/501 oder 404 am frischen Gespräch. Das vorab angelegte Gespräch wird vor dem ersten `await` entnommen und Karten-Nachlauf (Zeit, in der der Text schon fertig aussah und nur noch die Zeile mit Rückfragen oder, bei der Eröffnung, mit Folgefragen geschrieben wurde; in Klammern: bis alle Fragen da waren und danach noch bis zum Stream-Ende; `nachlauf` und `kartenZeile` im Protokoll). Dahinter steht, wie viele Karten-Zeilen Copilot geschrieben hat (Rückfrage-Zeilen bzw. Fragen der Folgefragen-Zeile, ohne die Grenze der Anzeige), wie viele davon fertig sind (Rückfrage-Zeile mit Zeilenumbruch danach, Folgefrage mit „?“), die längste Pause innerhalb der Zeilen mit der Zahl der fertigen an ihrem Beginn und wann sich ihr Inhalt zuletzt änderte (`kartenAnzahl`, `kartenFertig`, `kartenPause`, `kartenBeiPause`, `kartenSteht`; `rueckfragenStand`, `folgefragenStand`). Damit lässt sich sagen, ob die lange Pause vor einer Zeile liegt oder nach der letzten, und wann eine Rückfragen-Runde inhaltlich fertig war – reine Diagnose, der Chat ändert dadurch nichts. Bei Folgefragen als eigener Anfrage steht „Vorschläge nach dem Ende der Antwort x s“ (`folgenNach`, nur in der Anzeige): die Zeit, die die Karten nach dem Ende der Antwort brauchten, ohne dass die Person warten musste. Die Anfrage startet schon in der Endpause der Antwort (gemessen 3 bis 9 s, Copilot schließt am Ende die Quellenzeilen ab), sobald am Ende des Texts ein Quellenblock beginnt – eine Zeile „Quelle:“ oder „Quellen:“ (auch fett, als Überschrift oder mit Zusatz in Klammern wie „Quellen (Dokumentenstand):“), danach nur Listeneinträge oder Links, auch noch keine – und sich der Text davor 2 s nicht mehr ändert (`quellenBlock` in `src/lib/folgefragen.ts`); wachsende Quellenzeilen setzen die Ruhezeit nicht zurück, mitten im Text nie. Die Anfrage bekommt die Antwort ohne den Quellenblock (`ohneQuellenblock`), auch die normale Anfrage nach dem Ende. Ist der fertige Haupttext derselbe wie der, den die Anfrage bekommen hat (gleich bis auf Leerraum oder zu mindestens 95 % ähnlich), gelten ihre Karten und sind mit dem Ende der Antwort oft sofort da, sonst entfällt sie und die normale Anfrage folgt. Die Zeile nennt das: „schon vor dem Ende der Antwort gestartet“ (`folgenFrueh`). Mit demselben Signal gibt der Chat die Eingabe früh frei, unabhängig vom Schalter für Folgefragen, nicht bei der Eröffnung, nicht bei kommenden Rück- oder Folgefragen-Zeilen und nicht, wenn die „Quellen“-Zeile in einem offenen Codeblock steht (`antwortStand` in `src/lib/folgefragen.ts`, `freiPruefen` in `ChatView.tsx`). Grund: gemessen hielt Copilot am Ende 3 bis 39 s die letzten 40 bis 115 Zeichen zurück, bei einer Fachantwort 33 s im Quellenblock, und bis dahin war nur „Stoppen“ möglich. Der Strom wird dabei nicht abgebrochen: Die Antwort schreibt sich weiter, statt des pulsierenden Punkts steht „Quellen werden vervollständigt …“ (ändert sich der Hauptteil danach noch: „Antwort wird noch ergänzt …“), und statt „Stoppen“ steht „Senden“, daneben ein kleiner Knopf „Antwort nicht weiter abwarten“, falls Copilot hängt. Eine dann abgeschickte Frage (höchstens eine, mit ihren Anhängen) wird vorgemerkt („Deine Frage wird gesendet, sobald die Antwort fertig ist“, mit „Zurückziehen“, das sie zurück ins Eingabefeld legt) und geht nach dem echten Ende genau einmal raus; nach einem Fehler, nach „Antwort nicht weiter abwarten“ oder wenn die Antwort doch Rückfragen enthält, geht sie nicht raus und steht wieder im Eingabefeld. Sobald eine Frage vorgemerkt ist, liest der Chat ihre Wissensquellen schon, während Copilot die vorige Antwort abschließt (gemessen lag die Vorbereitung bei 2,0 bis 6,5 s, der Vorsprung der Freigabe bei 10 bis 21,6 s); die Anfrage danach nimmt das Ergebnis genau einmal, nur bei gleicher Person, App, Schritt, Quellen und Suchtext und höchstens 2 Minuten alt, sonst liest sie selbst (`wissenVorab`, `vorabNehmen` in `src/lib/runner.ts`, `vorabLesen` in `ChatView.tsx`; in „Zeiten“ „Quellen lesen x s schon vorab, während die vorige Antwort abschloss“, im Protokoll `vorbereitungVorab`). Die Zeile „Zeiten“ nennt „Eingabe frei nach x s, y s vor dem Ende (Hauptteil danach unverändert oder geändert, Quellen a → b, währenddessen getippt, Frage vorgemerkt, wartete z s oder zurückgezogen)“, im Protokoll `freiNach`, `freiVorsprung`, `freiGeaendert`, `freiDifferenz`, `freiQuellenVorher`, `freiQuellenNachher`, `freiEingabe`, `freiVorgemerkt`, `freiZurueck`, `freiWarte` (Ja/Nein als 1/0). Für die Strom-Diagnose kommen dazu die Ereignisse ohne neuen Text und die Zeichen im Strom während der längsten Pause (`ssePauseEreignisse`, `ssePauseStrom`): Sie zeigen, ob Copilot in der Pause überhaupt etwas schickt. Ob der Chat den Strom künftig selbst beenden darf, sobald eine neue Frage kommt, klärt vorher die Prüfseite `/pruefung/abbruch` (nicht verlinkt, nur mit Copilot und dem Recht „Baukasten“; `src/lib/abbruchtest.ts`, `PruefungPage.tsx`): 15 Läufe, abwechselnd Kontrolle (Ende abwarten), Abbruch mit sofortiger nächster Frage und Abbruch mit 1 s Warten; abgebrochen wird wie bei der frühen Freigabe 2 s nach stehendem Quellenblock (`ABBRUCH_FERTIG`). Je Lauf drei Anfragen in einem Gespräch mit künstlichem Inhalt: eine Prüfnummer merken und ausführlich antworten (mit selbst gewählter Antwortnummer und Quellenblock), dann nach der Prüfnummer und nach der Antwortnummer fragen. Die Seite zeigt und kopiert nur Zahlen und Ja/Nein: abgebrochen, gleiches Gespräch, Prüfnummer und Antwortnummer richtig, Text aus Antwort 1 in Antwort 2, erstes Zeichen der Folgeantworten, letzter turnCount je Antwort (`turn` in `SseMessung`), je Antwort die Zeitpunkte von letztem Text, turnCount- und Titelwechsel, letztem Ereignis und Strom-Ende (`strom1` bis `strom3`) und je Variante die Mediane „turnCount vor Ende“ und „Stille nach Text“ über alle bis zum Ende gelesenen Antworten und die Art eines Fehlers (Statuscode oder „verfallen“, nie die Meldung). Chats und Applikationen ändert das nicht. Mit Hub-Dienst schreibt der Browser dieselben Zahlen (ohne Fragen, Antworten und Namen) ins Protokoll: `docker logs ki-hub 2>&1 | grep Messung`. Vorlage: „Fachexperte Cyber Resilience Act“ mit
Belegregel (nur aus Unterlagen, Quelle nennen, Unbelegtes als solches sagen); die Unterlagen trägt man unter
App-Einstellungen → Wissen ein.

## Agentenbibliothek

Unter **Agenten** (Navigation, für alle mit Baukasten-Recht) werden Agenten einmal global angelegt: Name,
Kurzbeschreibung, Rolle und eine **Feinjustierung** (Regeln, Tonfall, Grenzen, die immer gelten). Ein Probelauf zeigt,
wie der Agent mit dem ungespeicherten Stand antwortet. Im Baukasten holt ein Agenten-Team Agenten „Aus der Bibliothek“
oder nimmt einen eigenen Teamagenten „In die Bibliothek“ auf; verknüpfte Agenten sind im Team schreibgeschützt und
bekommen beim Lauf (Browser, Mein Hub und Hub-Dienst-Start) Name und Rolle aus der Bibliothek. Eine Feinjustierung
wirkt damit sofort in allen Apps, ohne sie neu zu speichern. „Verknüpfung lösen“ macht die aktuelle Fassung zur eigenen
Kopie; wird ein Bibliotheksagent gelöscht, behalten Teams die zuletzt gespeicherte Fassung. Ablage wie die Apps:
im Browser oder im gemeinsamen SharePoint-Ordner (`agenten/`).

## Postfach (Microsoft 365)

Der Baustein **Postfach** (Palette, Gruppe „Microsoft 365“) zeigt das Postfach der angemeldeten Person wie in Outlook:
links die Ordner (bekannte zuerst, Unterordner aufklappbar), in der Mitte die Nachrichten des gewählten Ordners mit
Absender, Datum, Betreff, Anhang und Vorschau, rechts die geöffnete Nachricht (HTML bereinigt). Suche im Ordner und
„Mehr laden“ für ältere Nachrichten. Erster Schritt, nur lesen: Microsoft Graph `me/mailFolders` und `me/messages`
mit der delegierten Berechtigung Mail.Read, die die Copilot-Anbindung ohnehin verlangt. Ohne Copilot-Anbindung zeigt
der Baustein ein Beispielpostfach. Einstellbar: Titel, Nachrichten je Seite, Vorschau.

**KI zur geöffneten Mail:** Unter der Nachricht stehen „Zusammenfassen“, „Antwort entwerfen“, „Aufgaben herausziehen“,
„Übersetzen“ und eine freie Frage; die Mail (Kopf und Text) geht als Kontext mit. Ein Antwortentwurf lässt sich als
Entwurf in Outlook anlegen (Antwort an den Absender, Original darunter). **Prozeduren:** „Mails zu Thema X der letzten
N Tage in Ordner Y ablegen“, vordefiniert am Baustein oder ad hoc. Der Hub holt die Mails des Zeitraums (ohne Gelöschte,
Junk, Entwürfe, Gesendete), wählt per Wortsuche und auf Wunsch per KI thematisch aus, zeigt die Auswahl zur Bestätigung
(an- und abwählbar) und verschiebt dann; der Zielordner wird angelegt, wenn es ihn nicht gibt. Verschieben, Ordner und
Entwürfe brauchen die delegierte Berechtigung Mail.ReadWrite (Zustimmung beim ersten Mal im Anmeldefenster).

### Netzlaufwerk als Wissensquelle (über den Hub-Dienst)

Ohne Microsoft-Connector: Der Hub-Dienst bindet die Windows-Freigabe (z. B. Laufwerk Y:) schreibgeschützt ein und liest
sie selbst. Einrichtung auf dem Linux-Server (fragt UNC-Pfad, Lesekonto und Passwort; Eintrag in /etc/fstab):

```
sudo bash scripts/laufwerk-einrichten.sh
```

Danach in der **Verwaltung → Netzlaufwerk** die Ordner freigeben, die als Wissen dienen sollen, und je Freigabe
festlegen, wer sie nutzen darf (leer = alle Angemeldeten). Der Dienst liest nur freigegebene Ordner ein (Word, Excel,
PowerPoint, PDF, Text; alle 30 Minuten Neues und Geändertes) und legt einen Suchindex an. Im Baukasten unter Wissen
**+ Netzlaufwerk** einen freigegebenen Ordner (oder Unterordner) wählen; vor jedem Schritt bzw. jeder Chat-Frage gehen
die passenden Stellen mit Dateiname und UNC-Pfad an die KI.

**Kunde zuerst** (bei Ordnern mit einem Unterordner je Kunde, z. B. `_KUNDEN` mit mehreren hundert Kunden): In `.env`
`HUB_LAUFWERK_KUNDEN=_KUNDEN` setzen und den Ordner in der Verwaltung freigeben. Der Dienst liest ihn dann **nicht im
Voraus** ein. Er erkennt den Kunden in der Frage (Name des Kundenordners, Umlaute egal: „Römer“ trifft `Roemer`; bei
mehreren Nennungen im Chat gilt die jüngste), liest nur dessen Ordner (beim ersten Mal, danach alle zehn Minuten nur
Neues; höchstens zwölf Kundenordner gleichzeitig im Speicher) und sucht darin. Passen mehrere Ordner („BASF“) oder keiner,
bekommt die KI die Anweisung nachzufragen, statt zu antworten. Die Auszüge beginnen mit „Kundenordner: …“. Wer nur einen
Kunden braucht, wählt im Baukasten den Kundenordner selbst als Quelle.

**Suchindex** (Pilot, für einzelne Kundenordner): Mit `HUB_LAUFWERK_INDEX='Printus_Offenburg;AVS_Roemer_Grafenau'` liest der
Dienst diese Kunden im Hintergrund vorab ein, die neuesten Dateien zuerst, und hält sie alle 15 Minuten aktuell (nur
Neues und Geändertes, Gelöschtes fliegt raus). Der Index liegt in `HUB_DATEN/laufwerk/index.db` (SQLite mit
Volltextsuche) und übersteht Neustarts. Eine Frage wartet also nicht auf das Einlesen. Die Auszüge beginnen mit
„Kundenordner: … · Suchindex“. Alle anderen Kunden laufen weiter wie oben. Die Freigaben gelten unverändert.
Kürzel aus zwei Großbuchstaben („IT“, „SW“) zählen im Index als Suchbegriff.

Die Suche im Index arbeitet mit Dokumenten statt einzelnen Stellen: Die KI bekommt die besten acht Dokumente mit Stand
(Änderungsdatum), Ordner, Link und ihren besten Stellen, danach bis zu 15 weitere passende Dokumente als Titel zum
Nachschlagen. Aus demselben Ordner kommen höchstens zwei Dokumente mit Inhalt, die übrigen stehen in der Liste – sonst
belegt etwa ein Nachtragsordner alle Plätze. Die KI trennt Gesamtumfang (Vertrag, Angebot, Pflichtenheft) von
Nachträgen. Treffer im Dateinamen zählen vierfach, ein Dokument mit mehreren guten Stellen schlägt eines mit nur einer.
Dokumente in Ordnern wie `Archiv`, `_alt`, `Old` oder `Backup` zählen weniger, ältere Fassungen desselben Dokuments
(`…_V0.4` neben `…_V0.5`) halb, Neueres liegt leicht vorn. Die aktuelle Frage zählt voll, die Vorfragen ergänzen.
Vor der Suche macht die KI im Chat aus der Frage Suchbegriffe, wie sie in Dokumenten stehen („Was muss die Projekt-IT
liefern?“ → IT-Infrastruktur, Server, VM, Oracle, Pflichtenheft …). Das kostet einen KI-Aufruf mehr, höchstens 15 s.
Kommt keine Antwort, wird mit der Frage allein gesucht. Beim Nachschlagen entfällt der Schritt.

**Folgefragen:** Nennt eine Frage keinen Kunden („Und der IT-Anteil?“) oder nur einen mehrdeutigen („Printus“ nach
„Printus Offenburg“), gilt 30 Minuten lang der zuletzt erkannte Kunde der Person weiter. Nennt sie einen Kunden, den die
Person nicht nutzen darf, gilt er nicht. Der Kopf der Auszüge weist die KI an, direkt aus den Unterlagen zu antworten.

Wichtig: Alle lesen mit dem Lesekonto des Servers. Die Ordnerrechte von Windows gelten im Hub nicht, sondern die
Freigaben der Verwaltung; deshalb nur Ordner freigeben, die die vorgesehenen Personen auch lesen dürfen.

### Netzlaufwerk als Wissensquelle (Graph-Connector)

Dateien von einem Netzlaufwerk (z. B. Y:) nutzt der Hub über einen Microsoft-Graph-Connector „Dateifreigabe“: Die IT
richtet ihn im Microsoft 365 Admin Center ein (Copilot → Connectors → Dateifreigabe; dazu der Graph Connector Agent auf
einem Windows-Server, der die Freigabe erreicht, UNC-Pfad wie `\\server\freigabe`, Berechtigungen „nur Personen mit
Zugriff“). Im Baukasten kommt unter Wissen eine Quelle **Netzlaufwerk** dazu: Verbindungs-ID des Connectors und optional
ein Ordner. Vor jedem Schritt bzw. jeder Chat-Frage holt der Hub die passenden Stellen über die Copilot-Retrieval-API
(sonst über die Microsoft-Suche) im Namen der angemeldeten Person; Microsoft liefert nur, was sie auf dem Laufwerk lesen
darf. Berechtigung: ExternalItem.Read.All (ist bereits Teil der Copilot-Berechtigungen).

### Aufgaben (Planner und To Do)

Der Baustein **Aufgaben** (Palette „Microsoft 365“) übernimmt die offenen Punkte aus dem Ergebnis eines KI-Schritts,
z. B. aus der Tabelle „Offene Punkte und Maßnahmen“. Die KI liest Titel, Fälligkeit, Zuständig, Priorität und eine
Notiz heraus; die Person prüft und ändert alles in einer Tabelle und wählt das Ziel:

- **Team-Aufgaben (Planner):** Plan (alle Pläne, in denen die Person Mitglied ist) und Bucket; in Teams im Plan des
  Teams sichtbar. Zuständige werden über Name oder E-Mail gefunden; wer nicht eindeutig gefunden wird, steht in der
  Notiz. Die Notiz wird zur Beschreibung der Aufgabe.
- **Meine Aufgaben (To Do):** Liste (Standard „Aufgaben“); Zuständige stehen in der Notiz.

Aufgaben mit gleichem Titel, die es im Plan bzw. in der Liste schon gibt (offen), sind abgewählt. Plan, Liste und
Bucket lassen sich im Baukasten vorwählen. Berechtigungen (delegiert, ohne Administratorzustimmung): Tasks.ReadWrite,
User.ReadBasic.All; sie stehen in `scripts/entra-einrichten.ps1` oder werden beim ersten Anlegen im Anmeldefenster zugestimmt.

## Rechte und Verwaltung

**Applikationen verwalten:** In der Verwaltung stehen alle Applikationen in einer Tabelle: eigene bearbeiten, sperren,
löschen; mitgelieferte Vorlagen übernehmen (die bearbeitete Fassung ersetzt unter derselben ID das Original, Links und
Mein Hub bleiben gültig) oder aus dem Hub nehmen (und jederzeit wieder einblenden). Dieselben Aktionen bietet die
App-Seite: „Im Baukasten bearbeiten“ bzw. für die Verwaltung „Vorlage übernehmen und bearbeiten“, „Sperren“ und
„Löschen“. Eine gesperrte Applikation (Status „Gesperrt“) können nur noch Personen mit Bearbeiten-Recht öffnen; alle
anderen sehen einen Hinweis. „Entsperren“ setzt sie auf „Freigegeben“. Gelöschte Applikationen landen im
**Papierkorb** (Browser bzw. SharePoint-Ordner `papierkorb/`), bleiben dort 30 Tage und lassen sich in der Verwaltung
wiederherstellen; direkt nach dem Löschen bietet der Hinweis „Rückgängig“ an.

- **Personen:** Wer sich mit dem Firmenkonto anmeldet, erscheint in der Verwaltung (Menüpunkt „Verwaltung“, nur für
  die Verwaltung sichtbar). Feste Verwaltung ist die Pilotleitung (`VITE_ADMINS`, Standard `dario.keller@koerber.com`);
  sie hat alle Rechte und kann sie nicht verlieren.
- **Globale Rechte:** „Verwaltung“ (alles), „Baukasten“ (Applikationen bauen und bearbeiten), „KI-Assistent“
  (Applikationen per Beschreibung bauen lassen), „Freigeben“ (Status „Freigegeben“ setzen). Ohne Baukasten-Recht gibt es
  keinen Baukasten-Menüpunkt, kein „Als Kopie im Baukasten öffnen“ und keine „Neue Applikation“. Personen lassen sich
  per E-Mail vormerken, bevor sie sich zum ersten Mal anmelden.
- **Feste Rechte ohne gemeinsamen Speicher:** `public/hub-config.json` → `"rechte": {"e-mail": ["bauen", "assistent", "freigeben", "admin"]}`
  gilt in jedem Browser (die Datei wird mit der Seite veröffentlicht). In der Verwaltung sind diese Rechte nicht
  abwählbar. Übergangslösung, bis der SharePoint-Ordner eingerichtet ist; Apps bleiben bis dahin im jeweiligen Browser.
- **Rechte je Applikation** (Baukasten → App-Einstellungen → Freigabe): „Bearbeiten dürfen“ und „Nutzen dürfen“ als
  Personenliste. Wer eine App anlegt, darf sie immer bearbeiten; leere Nutzen-Liste heißt alle; die Verwaltung darf immer.
  Wer nicht nutzen darf, sieht die App nicht in der Übersicht.
- **Speicher:** wie die Applikationen im gemeinsamen SharePoint-Ordner (siehe unten), sonst im Browser. Ohne Anmeldung
  (Simulation, eigener Schlüssel) gelten keine Einschränkungen; zum Testen setzt
  `localStorage.kihub-testnutzer = {"id","name","email"}` eine Testperson.

## Git-Speicher (Repository des Hubs)

Neben Browser und SharePoint gibt es einen dritten gemeinsamen Speicher: JSON-Dateien im Repository unter
`public/hub-daten/` (`apps.json`, `agenten.json`, `papierkorb.json`, `rechte.json`, je Sammlung eine Datei mit
id → Inhalt). Sie werden mit der Seite veröffentlicht; **lesen** kann sie damit jedes Gerät ohne Anmeldung.
**Schreiben** geht über die GitHub-Contents-API mit einem persönlichen Token (fein abgestuft, nur dieses Repository,
„Contents: Read and write“), den eine Person in der Verwaltung hinterlegt; er bleibt in ihrem Browser. Jedes Speichern
ist ein Commit auf den Branch, danach veröffentlicht GitHub Pages die Seite neu (etwa eine Minute); andere Geräte sehen
den Stand nach dem nächsten Laden. Ohne Token bleiben eigene Änderungen im Browser, gemeinsame Daten werden gelesen;
„In den Git-Speicher übernehmen“ bringt Apps, Agenten und Rechte aus dem Browser ins Repository. Konfiguration für
alle in `public/hub-config.json` unter `speicher.git` (`repo`, `branch`, `pfad`), zum Testen je Browser in der
Verwaltung. Anmeldungen bleiben im Git-Speicher im Browser (jede Anmeldung wäre sonst ein Commit).

**Mit Hub-Dienst braucht niemand einen Token:** Bekommt der Dienst einen eigenen Token (`HUB_GIT_TOKEN` in
`server/.env`, siehe `SERVER.md`), speichert der Hub darüber. Der Dienst prüft Anmeldung und Rechte (Baukasten-Recht;
fremde Apps nur mit Bearbeiten-Recht; Rechte nur die Verwaltung), schreibt den Commit mit der E-Mail der Person in der
Nachricht und liefert die Hub-Daten frisch aus dem Repository aus. Apps, die vorher nur im Browser lagen, zeigt die
Übersicht mit „Für alle speichern“ an; beim nächsten Speichern wandern sie ohnehin in den gemeinsamen Speicher.

## Gemeinsamer Speicher (SharePoint)

Ohne Einrichtung liegen Applikationen und Rechte nur im Browser. Für den gemeinsamen Betrieb:

1. Einen Ordner in einer SharePoint-Bibliothek anlegen, z. B. `…/Freigegebene Dokumente/KI-Hub`.
2. In der App-Registrierung die delegierte Berechtigung `Sites.ReadWrite.All` ergänzen und die Administratorzustimmung
   erteilen (Lesen braucht nur das vorhandene `Sites.Read.All`).
3. In SharePoint die Rechte setzen: alle lesen; Schreiben in `apps/` nur, wer bauen darf; `rechte.json` nur die
   Verwaltung; in `anmeldungen/` alle. So setzt SharePoint die Rechte des Hubs auch technisch durch.
4. Verwaltung → „Gemeinsamer Speicher“: Ordneradresse eintragen, „Verbindung prüfen“, „In diesem Browser verwenden“,
   dann „In den SharePoint-Ordner übernehmen“ (bringt Apps und Rechte aus dem Browser mit).
5. Für alle einschalten: die Ordneradresse in `public/hub-config.json` unter `speicher.ordner` eintragen (oder Build-
   Variable `VITE_SP_ORDNER_URL`) und veröffentlichen.

Aufbau des Ordners: `apps/<id>.json` je App, `rechte.json`, `anmeldungen/<email>.json` je Person. Jede Anmeldung schreibt
nur ihre eigene Datei, gleichzeitige Anmeldungen überschreiben also nie die Rechte. Ohne Schreibrecht bleibt die Anmeldung
still unvermerkt, es öffnet sich kein Fenster.

## Wissen steuern

- **App-Einstellungen → Wissen:** Modus für alle Schritte („Nur Eingaben und hinterlegte Quellen“, „Zusätzlich Wissen
  aus Microsoft 365“, „Zusätzlich Websuche“), Hintergrundwissen als Text und Wissensquellen (SharePoint-Bereich,
  einzelne Datei, Webseite). Einzelne KI-Schritte können im Reiter „Wissen“ davon abweichen und eigene Quellen ergänzen.
- **Quellen wirken:** Vor jedem Schritt holt der Hub passende Auszüge aus SharePoint-Bereichen (Copilot Retrieval API)
  und den Inhalt einzelner Dateien und hängt sie der Anfrage an (`src/lib/ki/wissen.ts`). Webseiten bleiben ein Hinweis.
  Damit keine Datei unsichtbar bleibt, gilt für jeden Agenten: Der Hub listet die Dateien eines Bereichs (Inventar über
  die SharePoint-Suche mit `path:`, jede Tiefe, höchstens 400; Text- und Excel-Dateien eigens abgefragt; geht die Suche
  nicht, durch die Ordner bis drei Ebenen) und gibt die Liste der KI mit, damit sie Dateien nennen oder nachschlagen kann.
  Textdateien (.md, .txt, .csv, .json …) und **Excel** (.xlsx) wertet die Retrieval API nicht aus; der Hub liest sie
  selbst (höchstens 40, passende Dateinamen zuerst, je bis 5 MB), Excel Zeile für Zeile als „Spalte: Wert“ (Kopfzeile =
  Zeile mit den meisten Werten, Titelzeilen darüber gehen mit). Word und PDF, deren Dateiname zur Frage
  passt, liest er zusätzlich ganz (höchstens drei). Retrieval-Stellen (Suche nach Bedeutung) und die selbst gelesenen
  Dateien (Wortsuche, findet auch Namen, Kürzel und Tabellenzeilen) werden gleichzeitig geholt und zusammengelegt:
  kleine Bestände ganz, große als die passenden Abschnitte mit Überschrift als Fundstelle; seltene Suchwörter zählen
  mehr als häufige, Wörter werden auf ihren Stamm gekürzt (namen → name); Tabellen zählen Zeile für Zeile, damit alle
  passenden Zeilen mitkommen, und 40 % des Platzes sind für sie reserviert (sonst verdrängen lange Abschnitte sie, wenn
  mehrere Fragen auf einmal kommen). Die selbst gelesenen Stellen stehen vor den Retrieval-Stellen (gekürzt wird hinten). Bei
  Fragen nach Personen nennt jeder Agent die Namen aus Tabellen und Listen vollständig, bei Zuständigkeit auch Leitung
  und Verantwortliche (`PERSONEN_REGEL`), auch in anderer Schreibweise wie „Software R&D“ (`VARIANTEN_REGEL`);
  mehrdeutige Begriffe benennt er mit seiner Lesart (`MEHRDEUTIG_REGEL`); falsche Annahmen in der Frage stellt er mit
  Beleg richtig (`ANNAHMEN_REGEL`); Empfehlungen und Zusammenfassungen leitet er aus Belegtem ab und kennzeichnet sie
  (`ABLEITUNG_REGEL`); Quellen
  verlinkt er auf das Dokument, nie auf die Bibliothek, jede einmal (`QUELLEN_REGEL`). Diese Regeln gelten für jeden
  Agenten mit Wissensquellen, unabhängig von seiner Rolle. Je SharePoint-Bereich gehen höchstens 24.000 Zeichen und
  12 Retrieval-Stellen an Copilot (`MAX_BEREICH`, auch nach dem Nachschlagen; einzelne Dateien bis 40.000): mehr Text
  lässt Copilot spürbar später anfangen. Beim Öffnen
  einer App lädt der Hub Inventar und Dateien vor (nur mit stiller Anmeldung), die Konsole zeigt je Frage die Zeiten
  (`[Wissen] … Inventar · Dateien · Bedeutungssuche`). **Sammelfragen:** Stehen mehrere nummerierte Fragen in einer
  Nachricht („1. … 2. …“, `teilfragen`), sucht der Hub je Frage getrennt und gleichzeitig; Tabellenzeilen bekommen einen
  gemeinsamen Teil (30 %), der Rest wird gleichmäßig auf die Fragen verteilt. Die Zerlegung läuft lokal, ohne KI.
  Alles läuft mit der Anmeldung der fragenden Person, SharePoint prüft die Rechte. Inventar und gelesene Dateien
  bleiben zehn Minuten im Speicher, **je Person getrennt** (`nutzerKennung`, im Hub-Dienst die Person des Laufs; ohne
  bekannte Person wird nichts gespeichert). Ebenso der Vorrat an Copilot-Gesprächen.
  Adressen aus der Bibliotheksansicht (`…/Forms/…aspx?id=/sites/…`)
  werden in die direkte Ordner- bzw. Dateiadresse umgewandelt, auch wenn sie in einer Chat-Frage stehen.
- **Wissensbibliothek:** Mit dem Lesezeichen an einer Quelle landet sie in der Bibliothek (`src/lib/wissensbibliothek.ts`,
  im Browser) und ist in jeder App über „Aus der Wissensbibliothek …“ wählbar.
- Der Modus ist eine Anweisung an Copilot; technisch abschaltbar ist nur die Websuche.
- Ein Ergebnis-Element kann mit „Nur diesen Teil zeigen“ einen Teil des JSON als Text, Liste oder Tabelle zeigen.
- Buttons starten einzelne Schritte („Nur: …“), mehrere Schritte oder „Ab: …“ bis zum Ende; die Ergebnisübersicht
  startet dann nur die Schritte ihrer Kacheln, nicht den Lese-Schritt.
- Ausgabeformat „Dateipaket (ZIP)“ erzeugt eine Ordnerstruktur zum Herunterladen; Dateien mit Endung .docx,
  .xlsx, .pdf oder .pptx werden aus Markdown erzeugt.
- **Vorlage für Aufbau und Design** (KI-Schritt → Feineinstellungen): Beispieldatei hochladen (Word, PDF, Markdown,
  Text) oder Gerüst selbst schreiben. Die KI übernimmt Gliederung, Tabellen und Tonfall, nicht die Beispielinhalte.
  Mit einer Word-Vorlage (.docx/.dotx bis 1 MB) bekommt die erzeugte Word-Datei deren Design: Seitenformat, Kopf-
  und Fußzeile mit Logo, und für den Inhalt klont der Hub echte Beispielabsätze der Vorlage (Titelzeile, jede
  Kapitelebene, Fließtext, Aufzählung, Nummerierung, Tabelle mit Kopfzeile und abwechselnden Zeilenfarben). Das gilt
  auch für eigene Stilnamen und von Hand formatierten Text. Ein Absatz `{{inhalt}}` in der Vorlage bestimmt, wo das
  Ergebnis hinkommt (Deckblatt, Briefkopf und Unterschriften bleiben); `{{titel}}` und `{{datum}}` werden ersetzt.
- **Ampel (globale Regel):** Auswahlwerte wie „Widersprüchlich“, „Abweichend“, „Fehlt“ werden rot, „Unsicher“, „Offen“,
  „Zu klären“ gelb, „Sicher“, „Bestätigt“ dezent grün markiert; im Text lösen Marken wie „[offen]“ Gelb aus. Ein
  Inhaltsfeld übernimmt die Farbe seines Felds „Status <Feldname>“. Ja/Nein und Prioritäten bleiben neutral
  (`src/lib/ampel.ts`).
  Unter jedem rot oder gelb markierten Feld steht in kleiner Schrift, warum: Lese-Schritte von Prüfseiten bekommen
  automatisch die Anweisung, zu unsicheren und widersprüchlichen Werten {"wert", "hinweis"} mit einem Satz und Fundstelle
  zu liefern (auch als eigener Schlüssel „<feld>_hinweis“, ausdrücklich je Status-Feld am Ende der Aufgabe verlangt);
  fehlt der Satz, steht ein kurzer Standardhinweis da. Inhaltsfeld und Status-Feld werden als Paar erkannt, auch bei
  abweichenden Namen („Lagerplätze und Kapazitäten“ ↔ „Status Lagerplätze“) oder wenn das Status-Feld direkt dahinter
  steht; die Begründung steht genau einmal, unter dem Status-Feld. Oben auf der Seite fasst „Bitte prüfen“ alle
  Widersprüche und unsicheren Punkte zusammen, ein Klick führt zum Feld.
- **Mitwachsende Textfelder:** Textfelder in Apps und lange Texte im Baukasten wachsen mit dem Inhalt (bis etwa zum halben
  Bildschirm), statt intern zu scrollen.
- **Ein Startweg:** Neue Apps haben keinen eigenen „Ausführen“-Knopf mehr, „Ergebnisse erstellen“ im Blättern startet.
  Ein gesperrtes „Weiter“ springt beim Klick zum ersten fehlenden Pflichtfeld und markiert es.
- **Neu aus Grundgerüst:** „Neue Applikation“ bietet sieben fertig verdrahtete Gerüste (Formular → Word, Datei lesen →
  prüfen → Bericht, Fachexperten-Chat, Lagebild mit Websuche, Trainings-Chat mit Rollenspiel, Dateipaket, Agenten-Team);
  neue Apps zeigen im Baukasten einen geführten Start. „Lagebild mit Websuche“ beobachtet Themen (etwa Rohstoffpreise und
  Lieferrisiken) im Internet und in den eigenen E-Mails, mit Ampel, Quelle und Datum je Aussage, gedacht als wöchentlicher
  Auftrag per E-Mail; „Trainings-Chat mit Rollenspiel“ ist ein Coach mit den Modi Vorbereiten, Rollenspiel und Auswertung
  und eröffnet das Gespräch selbst (Abschnitt START). Der KI-Assistent kennt beide als Muster (`src/lib/assistant.ts`).
- **KI-Assistent schnell auch bei großen Apps:** Die KI schreibt nur geänderte oder neue Seiten und Schritte vollständig
  zurück; unveränderte kommen als `{"id", "unveraendert": true}`, unverändertes Wissen und Design als „unveraendert“, und der
  Baukasten setzt die bisherigen wieder ein (`ergaenzen` in `src/lib/assistant.ts`). Der Kontext lässt Standardwerte weg.
  Während des Umbaus zeigt der Assistent Wartezeit und empfangene Zeichen.
- **Zeitlimit:** Copilot-Antworten kommen immer als Strom; abgebrochen wird nur, wenn 3 Minuten lang nichts mehr
  ankommt (`KI_CONFIG.timeoutMs`), nie eine Antwort, die noch entsteht. Kommt nach 90 Sekunden noch gar kein erstes
  Zeichen (`KI_CONFIG.ersteZeichenMs`), hängt Copilot: der Hub fragt einmal in einem frischen Gespräch neu, im Chat mit
  vollem Verlauf. Ohne Streaming (Tenant ohne `chatOverStream`) gilt für die Antwort am Stück 8 Minuten.
- Word-Dateien werden mit Kästchen gelesen: angekreuzt ☒, leer ☐ (Inhaltssteuerelemente, alte Formularfelder,
  Wingdings-Symbole und gezeichnete Kästchen, also kleine Textfelder mit „x“ wie in der Service-Checkliste),
  Tabellen zeilenweise mit „|“.

Die Vorlage „Serviceangebot vorbereiten“ zeigt den ganzen Ablauf: Checkliste hochladen, lesen, prüfen und
korrigieren, Hinweise von Copilot (plausibilisieren, unklare Kästchen, Rückfrage), Zusammenfassung als Word
und Angebotsstruktur als ZIP. Die Produktliste steht in `src/lib/seedServiceangebot.ts` (`SA_PRODUKTE`).

## Prüfen

```bash
npm run typecheck
npm run build
npx playwright install chromium
npm run test:e2e
```

Die Playwright-Tests prüfen Startseite, App-Ansicht und Baukasten (inklusive Ziehen und Ablegen) in 1440 px und 390 px Breite und legen Screenshots in `screenshots/` ab.
Für eine Sichtprüfung aller Seiten und Zustände (Hub, Apps, Ergebnisse, Mein Hub, Baukasten mit Panels und Dialogen, 404) in beiden Breiten gibt es ein Screenshot-Audit: `AUDIT=1 npx playwright test e2e/audit.spec.ts` legt rund 100 Bilder in `screenshots/audit/` ab (auch Chat, Agenten, Verwaltung, Postfach, Lernen). `AUDIT=1 npx playwright test e2e/axe.spec.ts` prüft die Kernseiten mit axe-core nach WCAG 2.1 A/AA und schreibt die Verstöße nach `screenshots/audit/axe-<projekt>.json`. Ergebnisse der letzten Oberflächenprüfung: `pruefung/oberflaeche-2026-10-18.md`.

### Prüf-Skills für Claude Code

Im Ordner `.claude/skills` liegen Leitfäden, die Claude Code bei einer umfangreichen Prüfung des Hubs nutzt (Aufruf per `/name` oder von selbst, wenn die Aufgabe passt): `design-critique` (Oberfläche und Abläufe), `accessibility-review` (Barrierefreiheit nach WCAG 2.1 AA), `ux-copy` (Beschriftungen, Meldungen, Leerzustände), `web-design-guidelines` (Web-Interface-Regeln), `frontend-design` (Gestaltung), `user-research` und `research-synthesis` (Nutzertests planen und auswerten), `review-pr` und `code-review` (Code-Prüfung mit Spezialagenten aus `.claude/agents`) sowie `sicherheitspruefung` (Sicherheitsbericht mit Bedrohungsmodell, Suche und unabhängiger Prüfung jedes Befunds; verändert keinen Code). Die Design- und Review-Leitfäden stammen aus den öffentlichen Anthropic-Plugins (knowledge-work-plugins, claude-plugins-official). Für Barrierefreiheitsprüfungen in Playwright ist `@axe-core/playwright` installiert.

## Betrieb

`npm run build` erzeugt `dist/`. Für Azure Static Web Apps liegt die Konfiguration (SPA-Weiterleitung, Sicherheits-Header, CSP) in [public/staticwebapp.config.json](public/staticwebapp.config.json).

## Web-App auf GitHub Pages

Jeder Push auf `main` baut den Hub und veröffentlicht ihn über GitHub Actions (`.github/workflows/pages.yml`, Build-Modus `pages`: relative Pfade, Adressen über `#/…`, weil Pages keine SPA-Weiterleitung kennt). Adresse: https://darkel96.github.io/ki-portal/

- Die Seite ist öffentlich erreichbar, auch wenn das Repository privat ist (Zugriffsschutz für Pages gibt es nur mit GitHub Enterprise). Für den Betrieb im Unternehmen ist Azure Static Web Apps mit Entra-ID-Anmeldung vorgesehen.
- Ohne KI-Konfiguration läuft die Seite im Simulationsmodus. Zum Testen mit echter KI trägt jede Person oben rechts im KI-Menü ihren eigenen Anthropic-API-Schlüssel ein (bleibt im Browser, Kosten über das eigene Konto); dann antwortet Claude Opus 5.5. Eigene Apps und Mein Hub liegen im Browser der jeweiligen Nutzer.
- Lokal prüfen: `npm run build:pages` und `npx vite preview --mode pages`.

## Offen (mit der IT zu klären)

- App-Registrierung: bestehende Registrierung der EPLAN/Visio-Anbindung weiterverwenden oder eigene für den Hub
- Graph-Aufruf direkt aus dem Browser oder über einen Backend-Dienst (für Protokollierung und Mengenbegrenzung)
- Speicherort der Apps in SharePoint und Schreibrechte
- Microsoft-365-Copilot-Lizenzen für alle Nutzer
- Lizenzierte Hausschrift (`fontKoerber`); Farben mit `vorlagen/koerber.potx` abgleichen (Logo ist eingebunden)
- Copilot-Endpunkte (teils Beta) vor Inbetriebnahme mit der aktuellen Graph-Dokumentation abgleichen
- Mein Hub im Betrieb: Speicher je Nutzer, Hintergrunddienst für regelmäßige Aufträge (z. B. Azure Function), Refresh-Token (`offline_access`) in Key Vault, Ziel SharePoint-Ordner (E-Mail und Teams gibt es; siehe Konzept Abschnitt 24.4)

## Testfassung mit Claude

`npm run build:artifact` erzeugt eine Fassung für claude.ai (`dist-artifact/hub.html` samt `assets/`). Dort beantwortet Claude die KI-Anfragen statt Copilot (Testmodus). PDF-Lesen ist in dieser Fassung nicht verfügbar.

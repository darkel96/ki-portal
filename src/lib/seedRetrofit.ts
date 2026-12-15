/**
 * Vorlage „Retrofit-Terminplan (GU-Kalkulation)“: GU-Kalkulation hochladen → der Hub liest die Eingaben der Reiter
 * PM - BL, Automatisierung, Software, Visualisierung und GU-Zukauf ohne KI (gukalk.ts) → Seite „Projekt“ mit den
 * Kopfdaten, vorwärts ab Projektstart oder rückwärts vom Liefertermin → Seite „Arbeitspakete“ (Stunden, Liefer- und
 * Montagezeiten in Tagen, Personen, Reihenfolge je Paket über „Beginnt nach“, vorbelegt nach der Regel) →
 * interner Terminplan je Gewerk und Tätigkeit und externer je Phase, gerechnet (guterminplan.ts), beide mit Export
 * für MS Project.
 * Die Tabelle steht allein auf ihrer Seite: Der Hub gibt ihr dann die volle Höhe (Füll-Modus). Kopffelder oder ein
 * Textfeld daneben drücken sie auf wenige Zeilen zusammen – Hinweise stehen deshalb unter den Terminplänen.
 * Installation und Inbetriebnahme legt der Hub nach den Sonderregeln der Kalkulation auf Tage (An- und Abreise, Pausen,
 * 10/4-Regel; sonderaufwand.ts) – die Seite „Sonderaufwände“ zeigt Fahrzeit, Spesen und Übernachtung und die Zellen der
 * Kalkulation, in die sie gehören.
 * Gerechnet wird ohne KI. Danach prüft Copilot den internen Plan („Planprüfung“): Befunde, Vorschläge für die
 * Tabelle, Rückfragen – er rechnet keine Termine. An ihn gehen Kopfdaten, Arbeitspakete und der Plan, keine Preise
 * (die liest gukalk.ts gar nicht); die Weitergabe an Copilot ist intern freigegeben (01.12.2026).
 */
import { AppSchema, type App, type Block } from "./schema";
import { PHASEN } from "./gukalk";
import { EINSATZORTE } from "./feiertage";

let n = 0;
const id = () => `rt-b${++n}`;
const feld = (type: Block["type"], props: Record<string, unknown>): Block => ({ id: id(), type, props: { keyAuto: false, ...props } } as unknown as Block);
const block = (type: Block["type"], props: Record<string, unknown>, children?: Block[]): Block => ({ id: id(), type, props, ...(children ? { children } : {}) } as unknown as Block);
const seite = (titel: string, children: Block[]): Block => ({ id: id(), type: "seite", props: { titel }, children } as Block);

const PRUEFER_ROLLE = "Du bist erfahrener Projektleiter für Retrofit-Projekte in der Intralogistik (Regalanlagen, Regalbediengeräte, Shuttle, Fördertechnik, Automatisierung, IT). Du prüfst Terminpläne kritisch, konkret und knapp. Termine rechnest du nicht neu – das macht der Hub; du bewertest sie. Du erfindest keine Zahlen: Was weder in den Arbeitspaketen noch im Plan steht, nennst du als offen.";

const PRUEFER_PROMPT = `Prüfe den internen Terminplan.

Kunde: {{kunde}}
Projekt: {{projekt}}
Angebotsnummer: {{angebotsnummer}}
Projektdurchlaufzeit laut Kalkulation: {{durchlauf_wochen}} Wochen
Terminierung: {{terminierung}} (leer: siehe Annahmen im Plan – rückwärts, wenn nur ein Liefertermin angegeben ist, sonst vorwärts)
Projektstart: {{projektstart}}
Liefertermin: {{liefertermin}}
Betriebsferien: {{betriebsferien}}

Arbeitspakete (so wie auf der Prüfseite bestätigt, mit Personen):
{{arbeitspakete}}

Terminplan mit Annahmen und Stundenabgleich:
{{intern}}

Aufbau der Antwort:
## Gesamturteil
Zwei bis drei Sätze: Ist der Plan realistisch, hält er die Durchlaufzeit, was ist das größte Risiko?
## Auffälligkeiten
Tabelle: Nr | Vorgang | Befund | Auswirkung | Vorschlag. Achte besonders auf unrealistische Dauern (z. B. Installation oder Inbetriebnahme mit nur einer Person), fehlende oder unnötige Abhängigkeiten, gleichzeitige Arbeiten verschiedener Gewerke am selben Ort, die Baustellenleitung im Verhältnis zu den kalkulierten Wochen vor Ort, und fehlende Vorgänge wie Probebetrieb, Abnahme, Schulung oder Dokumentation.
## Vorschläge für die Tabelle „Arbeitspakete“
Tabelle: Zeile | Vorgang | Spalte | heute | Vorschlag | Begründung. Nur Personen, Stunden, Tage, Phase oder „Beginnt nach“ (Zeilen, die vorher fertig sein müssen; „Start“ = ab Projektstart) – das lässt sich dort ändern. „Beginnt nach“ ist nach der Regel vorbelegt: nur vorschlagen, wenn sich die Vorgänger damit ändern.
## Rückfragen an Vertrieb und Projektleitung
Höchstens fünf, jeweils mit dem Grund.

Beziehe dich auf Vorgänge mit ihrer Nr aus dem Plan.`;

export function retrofitApp(): App {
  n = 0;
  const blocks: Block[] = [
    seite("Kalkulation", [
      block("heading", { text: "Retrofit-Terminplan aus der GU-Kalkulation", level: 1 }),
      block("text", { text: "Lade die GU-Kalkulation (Excel, ab Version 38.0) hoch. Der Hub liest Stunden, Liefer- und Montagezeiten aus den Reitern „PM - BL“ bis „GU-Zukauf“ – ohne KI; Preise und Kostensätze verlassen die Datei nicht." }),
      block("section", { pad: "m", border: true }, [
        feld("file", { label: "GU-Kalkulation", key: "kalkulation", pflicht: true, hilfe: "Die ausgefüllte GU-Kalkulation als .xlsm oder .xlsx. Makros laufen dabei nicht." }),
      ]),
    ]),
    seite("Projekt", [
      block("heading", { text: "Gelesene Werte prüfen", level: 2 }),
      block("text", { text: "Kopfdaten aus der Kalkulation. Wähle, ob vorwärts ab dem Projektstart oder rückwärts vom Liefertermin geplant wird; auf der nächsten Seite folgen die Arbeitspakete.", size: "s" }),
      block("section", { pad: "s", border: true }, [
        feld("input", { label: "Kunde", key: "kunde", aus: "lesen.kunde" }),
        feld("input", { label: "Projekt / Angebotsvariante", key: "projekt", aus: "lesen.projekt" }),
        feld("input", { label: "Angebotsnummer", key: "angebotsnummer", aus: "lesen.angebotsnummer" }),
        feld("number", { label: "Projektdurchlaufzeit laut Kalkulation (Wochen)", key: "durchlauf_wochen", aus: "lesen.durchlauf_wochen", hilfe: "Aus „PM - BL“. Zum Vergleich mit dem gerechneten Plan." }),
        feld("select", { label: "Terminierung", key: "terminierung", optionen: ["Vorwärts ab Projektstart", "Rückwärts vom Liefertermin"], hilfe: "Vorwärts: Der Plan beginnt am Projektstart. Rückwärts: Die Übergabe liegt am Liefertermin, der Hub rechnet den spätesten Projektstart. Leer = rückwärts, wenn nur ein Liefertermin und kein Projektstart angegeben ist, sonst vorwärts." }),
        feld("date", { label: "Projektstart", key: "projektstart", hilfe: "Für „Vorwärts“: Ab diesem Tag wird geplant (Montag bis Freitag). Leer = eine Woche nach heute." }),
        feld("date", { label: "Liefertermin", key: "liefertermin", pflichtWenn: "terminierung=Rückwärts vom Liefertermin", hilfe: "Für „Rückwärts“: An diesem Tag (oder dem Werktag davor) ist die Übergabe. Bei „Vorwärts“ zeigt der Plan, ob die Übergabe ihn hält." }),
        feld("number", { label: "Arbeitstag im Haus (Stunden mit Pause)", key: "stunden_pro_tag", placeholder: "7,8", hilfe: "Büro und Werkstatt, je Person, höchstens 10. Die Pause geht ab: 30 Minuten ab 6 Stunden, 45 ab 9. Leer = 7 h 48 min laut Sonderregeln, also 7 h 18 min Arbeit." }),
        feld("number", { label: "Arbeitstag auf der Baustelle (Stunden mit Pause)", key: "stunden_vor_ort", placeholder: "10", hilfe: "Montage, Installation, Inbetriebnahme, Baustellenleitung, je Person, höchstens 10. Die Pause geht ab: 30 Minuten ab 6 Stunden, 45 ab 9. Leer = 10 h laut Sonderregeln, also 9 h 15 min Arbeit." }),
        feld("number", { label: "Einfache Fahrzeit ab Leingarten (Stunden)", key: "fahrzeit", aus: "lesen.fahrzeit", hilfe: "Aus der Kalkulation: Anreise in km („PM - BL“) ÷ km/h („GD“). Bis 0,5 h wird täglich gependelt, darüber übernachtet. Daraus rechnet der Hub An- und Abreise, Fahrzeit, Spesen und Übernachtung." }),
        feld("input", { label: "Betriebsferien", key: "betriebsferien", placeholder: "24.12.2026–06.01.2027; 02.08.2027–13.08.2027", hilfe: "Zeiträume, in denen KSCA nicht arbeitet – im Büro und vor Ort. Durch Semikolon getrennt. Feiertage rechnet der Hub selbst heraus." }),
        feld("select", { label: "Einsatzort", key: "einsatzort", aus: "lesen.einsatzort", optionen: EINSATZORTE, hilfe: "Land bzw. Bundesland der Baustelle, vorbelegt aus „Ort der Baustelle“ der Kalkulation. Vor Ort – Lieferung, Montage, Installation, Inbetriebnahme, Baustellenleitung, Übergabe – gelten seine Feiertage, im Büro und in der Werkstatt die in Baden-Württemberg. Leer = Baden-Württemberg." }),
        feld("input", { label: "Weitere freie Tage vor Ort", key: "frei_vor_ort", placeholder: "15.08.2027; 24.12.2027–31.12.2027", hilfe: "Tage, an denen beim Kunden nicht gearbeitet werden kann: regionale oder kantonale Feiertage, die die Liste nicht kennt, Werksferien oder Stillstände des Kunden. Durch Semikolon getrennt." }),
      ]),
    ]),
    // Eigene Seite: Die Tabelle bekommt die volle Höhe (Füll-Modus), nur ihre Zeilen scrollen
    seite("Arbeitspakete", [
      block("heading", { text: "Arbeitspakete prüfen", level: 2 }),
      block("text", { text: "„Beginnt nach“ zeigt, auf welche Vorgänge ein Vorgang wartet. Vorbelegt – zum Ändern in die Zelle klicken.", size: "s" }),
      feld("tabelle", {
        label: "Arbeitspakete", key: "arbeitspakete", aus: "lesen.arbeitspakete", kiBearbeitbar: true, zeilenHinzufuegen: true,
        hilfe: `Phase steuert die Regel für die Reihenfolge: ${PHASEN.join(", ")}. Tage: Lieferung in Kalendertagen, Montage in Arbeitstagen, sonst Stunden ÷ (Stunden je Tag × Personen). Fahrzeit: laut Kalkulation, alle Personen zusammen – der Plan legt sie je Person auf die Reisetage. „Beginnt nach“: Vorgänge ankreuzen, die vorher fertig sein müssen; „Start“ = ab Projektstart; leer = Regel.`,
        spalten: [
          { key: "zeile", titel: "Zeile", typ: "text", art: "ki", summe: false },
          { key: "gewerk", titel: "Gewerk", typ: "text", art: "ki", summe: false },
          { key: "phase", titel: "Phase", typ: "text", art: "ki", summe: false },
          { key: "vorgang", titel: "Vorgang", typ: "text", art: "ki", summe: false },
          { key: "stunden", titel: "Stunden", typ: "zahl", art: "ki", summe: true },
          { key: "tage", titel: "Tage", typ: "zahl", art: "ki", summe: false },
          { key: "personen", titel: "Personen", typ: "zahl", art: "ki", summe: false },
          { key: "fahrzeit", titel: "Fahrzeit (h)", typ: "zahl", art: "ki", summe: true },
          { key: "nach", titel: "Beginnt nach", typ: "zeilen", art: "ki", summe: false, optionen: ["Start", "begleitend"], ohne: ["begleitend"], zeilenNr: "zeile", zeilenText: "vorgang" },
          { key: "quelle", titel: "Fundstelle", typ: "text", art: "ki", summe: false },
        ],
      }),
    ]),
    seite("Terminplan intern", [block("output", { titel: "Terminplan intern (je Gewerk und Tätigkeit)", quelle: "rt-intern", stil: "card" })]),
    seite("Terminplan extern", [block("output", { titel: "Terminplan extern (je Phase)", quelle: "rt-extern", stil: "card" })]),
    seite("Sonderaufwände", [block("output", { titel: "Sonderaufwände vor Ort (Fahrzeit, Spesen, Übernachtung)", quelle: "rt-sonder", stil: "card" })]),
    seite("Planprüfung", [block("output", { titel: "Planprüfung (Copilot)", quelle: "rt-pruefen", stil: "card" })]),
  ];
  const funktion = (sid: string, name: string, key: string, f: string, format: "json" | "markdown", eingaben: string) =>
    ({ id: sid, name, key, art: "funktion", funktion: f, format, prompt: `Eingebaute Funktion, ohne KI. Eingaben: ${eingaben}` });
  return AppSchema.parse({
    id: "retrofit-gu", name: "Retrofit-Terminplan (GU-Kalkulation)", bereich: "Retrofit",
    beschreibung: "Liest die GU-Kalkulation ohne KI, du prüfst Stunden, Liefer- und Montagezeiten und die Reihenfolge; daraus entstehen vorwärts oder rückwärts ein interner und ein externer Terminplan mit Export für MS Project; Copilot prüft den Plan.",
    theme: { accent: "#0060ff" }, status: "freigegeben", version: 1,
    wissen: { modus: "eingaben", text: "", quellen: [] },
    blocks,
    steps: [
      funktion("rt-lesen", "GU-Kalkulation lesen", "lesen", "gu-kalk-lesen", "json", "{{kalkulation}}"),
      funktion("rt-intern", "Terminplan intern", "intern", "gu-terminplan-intern", "markdown", "{{arbeitspakete}} {{terminierung}} {{projektstart}} {{liefertermin}} {{stunden_pro_tag}} {{stunden_vor_ort}} {{betriebsferien}} {{einsatzort}} {{frei_vor_ort}} {{fahrzeit}} {{durchlauf_wochen}}"),
      funktion("rt-extern", "Terminplan extern", "extern", "gu-terminplan-extern", "markdown", "{{arbeitspakete}} {{terminierung}} {{projektstart}} {{liefertermin}} {{stunden_pro_tag}} {{stunden_vor_ort}} {{betriebsferien}} {{einsatzort}} {{frei_vor_ort}} {{fahrzeit}}"),
      funktion("rt-sonder", "Sonderaufwände", "sonder", "gu-sonderaufwand", "markdown", "{{arbeitspakete}} {{terminierung}} {{projektstart}} {{liefertermin}} {{stunden_pro_tag}} {{stunden_vor_ort}} {{betriebsferien}} {{einsatzort}} {{frei_vor_ort}} {{fahrzeit}}"),
      { id: "rt-pruefen", name: "Planprüfung", key: "pruefung", modell: "complex", format: "markdown", rolle: PRUEFER_ROLLE, prompt: PRUEFER_PROMPT },
    ],
  });
}

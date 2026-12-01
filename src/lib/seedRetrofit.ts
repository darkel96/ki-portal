/**
 * Vorlage „Retrofit-Terminplan (GU-Kalkulation)“: GU-Kalkulation hochladen → der Hub liest die Eingaben der Reiter
 * PM - BL, Automatisierung, Software, Visualisierung und GU-Zukauf ohne KI (gukalk.ts) → Seite „Projekt“ mit den
 * Kopfdaten und dem Projektstart → Seite „Arbeitspakete“ (Stunden, Liefer- und Montagezeiten, Personen je Paket) →
 * interner Terminplan je Gewerk und Tätigkeit und externer je Phase, gerechnet (guterminplan.ts), beide mit Export
 * für MS Project.
 * Die Tabelle steht allein auf ihrer Seite: Der Hub gibt ihr dann die volle Höhe (Füll-Modus). Kopffelder oder ein
 * Textfeld daneben drücken sie auf wenige Zeilen zusammen – Hinweise stehen deshalb unter den Terminplänen.
 * Keine KI-Schritte: Die Kalkulation enthält Preise und Kostensätze; sie bleiben im Browser bzw. im Dienst.
 */
import { AppSchema, type App, type Block } from "./schema";
import { PHASEN } from "./gukalk";

let n = 0;
const id = () => `rt-b${++n}`;
const feld = (type: Block["type"], props: Record<string, unknown>): Block => ({ id: id(), type, props: { keyAuto: false, ...props } } as unknown as Block);
const block = (type: Block["type"], props: Record<string, unknown>, children?: Block[]): Block => ({ id: id(), type, props, ...(children ? { children } : {}) } as unknown as Block);
const seite = (titel: string, children: Block[]): Block => ({ id: id(), type: "seite", props: { titel }, children } as Block);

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
      block("text", { text: "Kopfdaten aus der Kalkulation. Trage den Projektstart ein; auf der nächsten Seite folgen die Arbeitspakete.", size: "s" }),
      block("section", { pad: "s", border: true }, [
        feld("input", { label: "Kunde", key: "kunde", aus: "lesen.kunde" }),
        feld("input", { label: "Projekt / Angebotsvariante", key: "projekt", aus: "lesen.projekt" }),
        feld("input", { label: "Angebotsnummer", key: "angebotsnummer", aus: "lesen.angebotsnummer" }),
        feld("number", { label: "Projektdurchlaufzeit laut Kalkulation (Wochen)", key: "durchlauf_wochen", aus: "lesen.durchlauf_wochen", hilfe: "Aus „PM - BL“. Zum Vergleich mit dem gerechneten Plan." }),
        feld("date", { label: "Projektstart", key: "projektstart", pflicht: true, hilfe: "Ab diesem Tag wird vorwärts geplant (Montag bis Freitag)." }),
        feld("number", { label: "Stunden je Arbeitstag", key: "stunden_pro_tag", placeholder: "8", hilfe: "Leer = 8 Stunden." }),
      ]),
    ]),
    // Eigene Seite: Die Tabelle bekommt die volle Höhe (Füll-Modus), nur ihre Zeilen scrollen
    seite("Arbeitspakete", [
      block("heading", { text: "Arbeitspakete prüfen", level: 2 }),
      block("text", { text: "Korrigiere Stunden und Wochen bei Bedarf und trage ein, wie viele Personen an einem Paket gleichzeitig arbeiten. „Weiter“ rechnet die Terminpläne.", size: "s" }),
      feld("tabelle", {
        label: "Arbeitspakete", key: "arbeitspakete", aus: "lesen.arbeitspakete", kiBearbeitbar: true, zeilenHinzufuegen: true,
        hilfe: `Phase steuert die Reihenfolge im Plan: ${PHASEN.join(", ")}. Wochen gelten für Liefer- und Montagezeiten, sonst Stunden. Pakete ohne Stunden und Wochen stehen als Hinweis unter dem Plan.`,
        spalten: [
          { key: "gewerk", titel: "Gewerk", typ: "text", art: "ki", summe: false },
          { key: "phase", titel: "Phase", typ: "text", art: "ki", summe: false },
          { key: "vorgang", titel: "Vorgang", typ: "text", art: "ki", summe: false },
          { key: "stunden", titel: "Stunden", typ: "zahl", art: "ki", summe: true },
          { key: "wochen", titel: "Wochen", typ: "zahl", art: "ki", summe: false },
          { key: "personen", titel: "Personen", typ: "zahl", art: "eingabe", summe: false },
          { key: "quelle", titel: "Fundstelle", typ: "text", art: "ki", summe: false },
        ],
      }),
    ]),
    seite("Terminplan intern", [block("output", { titel: "Terminplan intern (je Gewerk und Tätigkeit)", quelle: "rt-intern", stil: "card" })]),
    seite("Terminplan extern", [block("output", { titel: "Terminplan extern (je Phase)", quelle: "rt-extern", stil: "card" })]),
  ];
  const funktion = (sid: string, name: string, key: string, f: string, format: "json" | "markdown", eingaben: string) =>
    ({ id: sid, name, key, art: "funktion", funktion: f, format, prompt: `Eingebaute Funktion, ohne KI. Eingaben: ${eingaben}` });
  return AppSchema.parse({
    id: "retrofit-gu", name: "Retrofit-Terminplan (GU-Kalkulation)", bereich: "Retrofit",
    beschreibung: "Liest die GU-Kalkulation ohne KI, du prüfst Stunden sowie Liefer- und Montagezeiten, daraus entstehen ein interner und ein externer Terminplan mit Export für MS Project.",
    theme: { accent: "#0060ff" }, status: "freigegeben", version: 1,
    wissen: { modus: "eingaben", text: "", quellen: [] },
    blocks,
    steps: [
      funktion("rt-lesen", "GU-Kalkulation lesen", "lesen", "gu-kalk-lesen", "json", "{{kalkulation}}"),
      funktion("rt-intern", "Terminplan intern", "intern", "gu-terminplan-intern", "markdown", "{{arbeitspakete}} {{projektstart}} {{stunden_pro_tag}}"),
      funktion("rt-extern", "Terminplan extern", "extern", "gu-terminplan-extern", "markdown", "{{arbeitspakete}} {{projektstart}} {{stunden_pro_tag}}"),
    ],
  });
}

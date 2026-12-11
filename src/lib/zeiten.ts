/**
 * Zeiten einer Chat-Antwort nach Phasen (Millisekunden). Sie zeigen, wo die Wartezeit entsteht: beim Lesen der
 * Wissensquellen (Vorbereitung), bei Copilot (Gespräch, erste Zeichen, Schreiben) oder beim Nachschlagen.
 * Enthält nur Zahlen, keine Fragen, Antworten oder Namen.
 */
export type Zeiten = {
  /** voll = Anfrage mit Rolle und Auszügen, kurz = Folgefrage im laufenden Copilot-Gespräch */
  art: "voll" | "kurz";
  eroeffnung: boolean;
  /** Klick auf Senden bis zum ersten sichtbaren Wort der Antwort */
  bisErstes: number | null;
  /** Wissensquellen lesen und Anfrage bauen (alle Durchläufe zusammen) */
  vorbereitung: number;
  anmeldung: number | null;
  gespraech: number | null;
  /** bei Copilot: vom Absenden bis zum ersten Zeichen */
  ersteCopilot: number | null;
  /** bei Copilot: vom ersten Zeichen bis zum Ende */
  schreiben: number | null;
  vorrat: boolean;
  /** Anfragen an die KI für diese Frage (1 + Nachschlagen) */
  durchlaeufe: number;
  gesamt: number;
  zeichenAntwort: number;
  zeichenAuszuege: number;
  zeichenAnweisung: number;
  /** längster Abstand zwischen zwei Textstücken beim Schreiben: unterscheidet gleichmäßig langsam von zwischendurch hängen */
  laengstePause?: number | null;
  /** Zeichen der Antwort, die beim Beginn der längsten Pause schon da waren: mitten im Text (Copilot hängt) oder am Ende (Quellen, Zweitfassung) */
  pauseBei?: number | null;
  /** Zeit, in der der Text schon fertig aussah und nur noch die Karten-Zeile (Folge- oder Rückfragen) geschrieben wurde */
  nachlauf?: number | null;
  /** davon: von der Marke bis alle Karten-Fragen vollständig da waren (der Rest ist das Warten auf das Stream-Ende) */
  kartenZeile?: number | null;
  /** Folgefragen als eigene Anfrage: Zeit vom Ende der Antwort bis die Karten da waren (die Person konnte schon weiterarbeiten) */
  folgenNach?: number | null;
  /** die Folgefragen-Anfrage lief schon in der Endpause der Antwort (Quellenblock stand, Copilot schloss noch ab) */
  folgenFrueh?: boolean;
};

const sek = (ms: number | null) => (ms == null ? "–" : `${(ms / 1000).toFixed(1).replace(".", ",")} s`);
const zahl = (n: number) => n.toLocaleString("de-DE");

/** Eine lesbare Zeile für die Diagnose unter der Antwort */
export function zeitenText(z: Zeiten): string {
  return [
    `bis zum ersten Wort ${sek(z.bisErstes)}`,
    `Vorbereitung ${sek(z.vorbereitung)}`,
    z.gespraech != null ? `Copilot: Gespräch ${sek(z.gespraech)}${z.vorrat ? " (vorbereitet)" : ""}, erstes Zeichen nach ${sek(z.ersteCopilot)}, Schreiben ${sek(z.schreiben)}` : "",
    `gesamt ${sek(z.gesamt)}`,
    z.laengstePause != null ? `längste Pause beim Schreiben ${sek(z.laengstePause)}${z.pauseBei != null && z.laengstePause > 3000 ? ` (nach ${zahl(z.pauseBei)} von ${zahl(z.zeichenAntwort)} Zeichen)` : ""}` : "",
    z.nachlauf != null ? `Karten-Nachlauf ${sek(z.nachlauf)}${z.kartenZeile != null ? ` (Fragen nach ${sek(z.kartenZeile)}, danach noch ${sek(z.nachlauf - z.kartenZeile)} bis zum Ende)` : ""}` : "",
    z.folgenNach != null ? `Vorschläge nach dem Ende der Antwort ${sek(z.folgenNach)} (eigene Anfrage${z.folgenFrueh ? ", schon vor dem Ende der Antwort gestartet" : ""}, ohne Wartezeit für die Person)` : "",
    `${zahl(z.zeichenAntwort)} Zeichen Antwort`,
    `${zahl(z.zeichenAuszuege)} Zeichen Auszüge`,
    z.durchlaeufe > 1 ? `${z.durchlaeufe - 1}× nachgeschlagen` : "",
  ].filter(Boolean).join(" · ");
}

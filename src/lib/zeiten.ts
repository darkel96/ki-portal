import type { SseMessung } from "./ki/copilot";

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
  /** Karten-Zeilen, wie Copilot sie geschrieben hat: Rückfrage-Zeilen bzw. Fragen der Folgefragen-Zeile (ohne die Grenze der Anzeige), davon fertig */
  kartenAnzahl?: number | null;
  kartenFertig?: number | null;
  /** längste Pause zwischen zwei Textstücken innerhalb der Karten-Zeilen, und wie viele davon an ihrem Beginn schon fertig waren */
  kartenPause?: number | null;
  kartenBeiPause?: number | null;
  /** von der Marke bis zur letzten inhaltlichen Änderung der Karten-Zeilen (danach nur noch Warten auf das Stream-Ende) */
  kartenSteht?: number | null;
  /** Karten der Zeile schon gezeigt und Eingabe frei (Fragen standen die Ruhezeit lang), ms ab dem Klick, und Vorsprung bis zum Strom-Ende; der Strom wird dabei nie beendet */
  kartenFrei?: number | null;
  kartenFreiVorsprung?: number | null;
  /** Phasen der Vorbereitung (alle Durchläufe): Suchbegriffe von der KI, Quellen lesen, davon Graph-Anmeldung und langsamste Quelle, Zahl der Quellen und Fehler */
  vorbereitungSuchbegriffe?: number | null;
  vorbereitungQuellen?: number | null;
  vorbereitungToken?: number | null;
  vorbereitungQuelleMax?: number | null;
  vorbereitungAnzahl?: number | null;
  vorbereitungFehler?: number | null;
  /** 1: die Quellen wurden schon gelesen, während die vorige Antwort abschloss (vorgemerkte Frage); vorbereitungQuellen ist dann die Lesezeit von damals */
  vorbereitungVorab?: number | null;
  /**
   * Frühe Freigabe der Eingabe (Quellenblock begonnen, Hauptteil 2 s unverändert): ms ab dem Klick, Vorsprung bis zum echten Strom-Ende,
   * ob sich der Hauptteil danach noch änderte (und um wie viele Zeichen), Quelleneinträge bei der Freigabe und am Ende, ob die Person
   * währenddessen getippt, eine Frage vorgemerkt oder zurückgezogen hat und wie lange die vorgemerkte Frage wartete
   */
  freiNach?: number | null;
  freiVorsprung?: number | null;
  freiGeaendert?: boolean;
  freiDifferenz?: number | null;
  freiQuellenVorher?: number | null;
  freiQuellenNachher?: number | null;
  freiEingabe?: boolean;
  freiVorgemerkt?: boolean;
  freiZurueck?: boolean;
  freiWarte?: number | null;
  /** Folgefragen als eigene Anfrage: Zeit vom Ende der Antwort bis die Karten da waren (die Person konnte schon weiterarbeiten) */
  folgenNach?: number | null;
  /** die Folgefragen-Anfrage lief schon in der Endpause der Antwort (Quellenblock stand, Copilot schloss noch ab) */
  folgenFrueh?: boolean;
  /** die Karten-Anfrage selbst, von ihrem Start bis zu den Karten, mit ihren Phasen (Gespräch, erstes Zeichen, Schreiben) */
  folgenAnfrage?: KartenAnfrage | null;
  /** Diagnose des Copilot-Stroms der Hauptantwort (ms seit dem Absenden); Zahlen, keine Inhalte */
  sse?: SseMessung | null;
};

/**
 * Die Karten-Anfrage (Folgefragen) in ms seit ihrem Start: Phasen von Copilot, wann die erste, zweite und dritte Frage vollständig
 * da war, längste Pause und Zahl der Textänderungen im Strom, Strom-Ende und ob der Chat den Strom nach der Ruhezeit selbst beendet hat.
 * Unterscheidet „Fragen schnell da, danach Warten“ von „Fragen kommen langsam“.
 */
export type KartenAnfrage = {
  gesamt: number; gespraech: number | null; ersteZeichen: number | null; schreiben: number | null; vorrat: boolean;
  fragenBei: number[]; pause: number | null; aenderungen: number | null; ende: number | null; eigenesEnde: boolean;
};

/** Die Strom-Diagnose als flache Zahlen für das Dienst-Protokoll (nur Zeitpunkte und Zähler) */
export const sseFlach = (s?: SseMessung | null): Record<string, number | null> => s ? {
  sseEreignisse: s.ereignisse, sseTextLetzte: s.textLetzte, sseQuelleTextErste: s.quelleTextErste, sseQuelleTextLetzte: s.quelleTextLetzte, sseQuelleLetzte: s.quelleLetzte,
  sseQuellenErste: s.quellenErste, sseEnde: s.ende, sseNachText: s.nachText, sseTurnWechsel: s.turnWechsel, sseNameWechsel: s.nameWechsel, sseZustandWechsel: s.zustandWechsel,
  ssePause: s.pause, ssePauseBei: s.pauseBei, sseZeichen: s.zeichen, ssePauseEreignisse: s.pauseEreignisse, ssePauseStrom: s.pauseStrom, sseAenderungen: s.aenderungen, sseAbbruchEigen: s.abbruchEigen ? 1 : 0, sseTurn: s.turn ?? null, sseTurnZeit: s.turnZeit ?? null, sseNameZeit: s.nameZeit ?? null, sseLetztesEreignis: s.letztesEreignis ?? null,
} : {};

/** Die frühe Freigabe als Zahlen für das Dienst-Protokoll (Ja/Nein als 1/0); ohne Freigabe nichts */
export const freiFlach = (z: Zeiten): Record<string, number | null> => z.freiNach == null ? {} : {
  freiNach: z.freiNach, freiVorsprung: z.freiVorsprung ?? null, freiGeaendert: z.freiGeaendert ? 1 : 0, freiDifferenz: z.freiDifferenz ?? null,
  freiQuellenVorher: z.freiQuellenVorher ?? null, freiQuellenNachher: z.freiQuellenNachher ?? null, freiEingabe: z.freiEingabe ? 1 : 0,
  freiVorgemerkt: z.freiVorgemerkt ? 1 : 0, freiZurueck: z.freiZurueck ? 1 : 0, freiWarte: z.freiWarte ?? null,
};

/** Die Karten-Anfrage als flache Zahlen für das Dienst-Protokoll */
export const kartenFlach = (k: KartenAnfrage): Record<string, number | null> => ({
  folgenGesamt: k.gesamt, folgenGespraech: k.gespraech, folgenErstes: k.ersteZeichen, folgenSchreiben: k.schreiben,
  folgenFrage1: k.fragenBei[0] ?? null, folgenFrage2: k.fragenBei[1] ?? null, folgenFrage3: k.fragenBei[2] ?? null,
  folgenPause: k.pause, folgenAenderungen: k.aenderungen, folgenEnde: k.ende, folgenEigenesEnde: k.eigenesEnde ? 1 : 0,
});

const sek = (ms: number | null) => (ms == null ? "–" : `${(ms / 1000).toFixed(1).replace(".", ",")} s`);
const zahl = (n: number) => n.toLocaleString("de-DE");

/** Eine lesbare Zeile für die Diagnose unter der Antwort */
export function zeitenText(z: Zeiten): string {
  return [
    `bis zum ersten Wort ${sek(z.bisErstes)}`,
    `Vorbereitung ${sek(z.vorbereitung)}${z.vorbereitungQuellen != null ? ` (${z.vorbereitungSuchbegriffe ? `Suchbegriffe ${sek(z.vorbereitungSuchbegriffe)}, ` : ""}Quellen lesen ${sek(z.vorbereitungQuellen)}${z.vorbereitungVorab ? " schon vorab, während die vorige Antwort abschloss" : ""}${z.vorbereitungToken ? `, davon Anmeldung ${sek(z.vorbereitungToken)}` : ""}, langsamste von ${z.vorbereitungAnzahl ?? 0} Quellen ${sek(z.vorbereitungQuelleMax ?? null)}${z.vorbereitungFehler ? `, ${z.vorbereitungFehler} mit Fehler` : ""})` : ""}`,
    z.gespraech != null ? `Copilot: Gespräch ${sek(z.gespraech)}${z.vorrat ? " (vorbereitet)" : ""}, erstes Zeichen nach ${sek(z.ersteCopilot)}, Schreiben ${sek(z.schreiben)}` : "",
    `gesamt ${sek(z.gesamt)}`,
    z.laengstePause != null ? `längste Pause beim Schreiben ${sek(z.laengstePause)}${z.pauseBei != null && z.laengstePause > 3000 ? ` (nach ${zahl(z.pauseBei)} von ${zahl(z.zeichenAntwort)} Zeichen)` : ""}` : "",
    z.nachlauf != null ? `Karten-Nachlauf ${sek(z.nachlauf)}${z.kartenZeile != null ? ` (Fragen nach ${sek(z.kartenZeile)}, danach noch ${sek(z.nachlauf - z.kartenZeile)} bis zum Ende)` : ""}${z.kartenAnzahl != null ? `; ${z.kartenAnzahl} Karten-Zeilen geschrieben, ${z.kartenFertig ?? 0} fertig, längste Pause darin ${sek(z.kartenPause ?? null)}${z.kartenBeiPause != null ? ` bei ${z.kartenBeiPause} fertigen` : ""}, Inhalt stand nach ${sek(z.kartenSteht ?? null)}` : ""}${z.kartenFrei != null ? `; Vorschläge gezeigt nach ${sek(z.kartenFrei)}, ${sek(z.kartenFreiVorsprung ?? null)} vor dem Ende` : ""}` : "",
    z.freiNach != null ? `Eingabe frei nach ${sek(z.freiNach)}, ${sek(z.freiVorsprung ?? null)} vor dem Ende (Hauptteil danach ${z.freiGeaendert ? `geändert, ${zahl(z.freiDifferenz ?? 0)} Zeichen Unterschied` : "unverändert"}, Quellen ${z.freiQuellenVorher ?? 0} → ${z.freiQuellenNachher ?? 0}${z.freiEingabe ? ", währenddessen getippt" : ""}${z.freiVorgemerkt ? `, Frage vorgemerkt${z.freiZurueck ? " und zurückgezogen" : z.freiWarte != null ? `, wartete ${sek(z.freiWarte)}` : ""}` : ""})` : "",
    z.folgenNach != null ? `Vorschläge nach dem Ende der Antwort ${sek(z.folgenNach)} (eigene Anfrage${z.folgenFrueh ? ", schon vor dem Ende der Antwort gestartet" : ""}, ohne Wartezeit für die Person)` : "",
    z.folgenAnfrage ? `Karten-Anfrage gesamt ${sek(z.folgenAnfrage.gesamt)} (Gespräch ${sek(z.folgenAnfrage.gespraech)}${z.folgenAnfrage.vorrat ? " vorbereitet" : ""}, erstes Zeichen nach ${sek(z.folgenAnfrage.ersteZeichen)}, Schreiben ${sek(z.folgenAnfrage.schreiben)}; Fragen fertig bei ${z.folgenAnfrage.fragenBei.length ? z.folgenAnfrage.fragenBei.map(sek).join(" / ") : "–"}, längste Pause ${sek(z.folgenAnfrage.pause)}, ${z.folgenAnfrage.aenderungen ?? "–"} Textänderungen, Strom-Ende bei ${sek(z.folgenAnfrage.ende)}${z.folgenAnfrage.eigenesEnde ? ", nach der Ruhezeit vom Chat beendet" : ""})` : "",
    z.sse ? `Strom: Text zuletzt bei ${sek(z.sse.textLetzte)}, Quellenblock ab ${sek(z.sse.quelleTextErste)} bis ${sek(z.sse.quelleTextLetzte)}, längste Pause ${sek(z.sse.pause)} (nach ${zahl(z.sse.pauseBei)} von ${zahl(z.sse.zeichen)} Zeichen Rohtext; darin ${z.sse.pauseEreignisse ?? 0} Ereignisse ohne neuen Text, ${zahl(z.sse.pauseStrom ?? 0)} Zeichen im Strom) bei ${z.sse.aenderungen} Textänderungen${z.sse.abbruchEigen ? ", vom Chat beendet" : ""}, Quellen-Angaben ${z.sse.quellenErste != null ? `ab ${sek(z.sse.quellenErste)} bis ${sek(z.sse.quelleLetzte)}` : "keine"}, Ende bei ${sek(z.sse.ende)} (${z.sse.nachText} von ${z.sse.ereignisse} Ereignissen nach dem letzten Text; Wechsel: turnCount ${z.sse.turnWechsel}×, Titel ${z.sse.nameWechsel}×, state ${z.sse.zustandWechsel}×${z.sse.turn != null ? `, turnCount zuletzt ${z.sse.turn}` : ""}${z.sse.turnZeit != null ? `, gewechselt bei ${sek(z.sse.turnZeit)}` : ""}${z.sse.nameZeit != null ? `, Titel bei ${sek(z.sse.nameZeit)}` : ""}${z.sse.letztesEreignis != null ? `, letztes Ereignis bei ${sek(z.sse.letztesEreignis)}` : ""})` : "",
    `${zahl(z.zeichenAntwort)} Zeichen Antwort`,
    `${zahl(z.zeichenAuszuege)} Zeichen Auszüge`,
    z.durchlaeufe > 1 ? `${z.durchlaeufe - 1}× nachgeschlagen` : "",
  ].filter(Boolean).join(" · ");
}

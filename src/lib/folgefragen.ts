/**
 * Folgefragen im Fachexperten-Chat: Der Experte hängt an seine Antwort eine Zeile „FOLGEFRAGEN: Frage 1 | Frage 2 | Frage 3“.
 * Der Chat schneidet sie aus dem Text und zeigt sie als Karten; ein Klick stellt die Frage. Fehlt die Zeile, gibt es keine Karten.
 */
const MARKE = "FOLGEFRAGEN:";
const MAX_FRAGEN = 4;
const MAX_LAENGE = 200;

/** Regel für den Experten (wird an die Rolle gehängt, wenn der Chat Folgefragen anbietet) */
export const FOLGEFRAGEN_REGEL = `Folgefragen: Beende jede Antwort mit genau einer letzten Zeile ${MARKE} <Frage 1> | <Frage 2> | <Frage 3>. Es sind drei sehr kurze Fragen (höchstens acht Wörter je Frage, jedes Wort kostet Wartezeit), die die Person als Nächstes stellen könnte, so formuliert, wie sie sie selbst stellen würde (Ich-Form oder neutral), passend zu deiner Antwort und im Rahmen deiner Rolle. Frage nichts, was deine Antwort schon beantwortet hat, sondern eine Vertiefung oder den nächsten Schritt. Denke sie dir nur aus dem eben Geschriebenen aus, ohne dafür noch einmal in den Unterlagen zu suchen oder lange abzuwägen: Die Zeile soll sofort kommen. Keine Aufzählung, keine Anführungszeichen, nichts nach dieser Zeile.`;

/** Auftrag-Zusatz bei der Eröffnung: Die Einstiegsfragen kommen als Karten, nicht als Liste im Text */
export const FOLGEFRAGEN_START = `Gib die Einstiegsfragen nicht im Text aus, sondern nur in der letzten Zeile ${MARKE} <Frage 1> | <Frage 2> | <Frage 3> | <Frage 4>.`;

/** Erinnerung für Folgefragen im laufenden Gespräch, wo die Rolle nicht noch einmal mitgeht */
export const FOLGEFRAGEN_ERINNERUNG = `(Beende die Antwort wie vereinbart mit der Zeile ${MARKE} <Frage 1> | <Frage 2> | <Frage 3>.)`;

const ZEILE = /(?:^|\n)[ \t]*(?:[*_#>-]+[ \t]*)?(?:\*\*|__)?FOLGEFRAGEN:?(?:\*\*|__)?:?[ \t]*([^\n]*)[ \t\n]*$/i;

/** Antwort ohne Folgefragen-Zeile und die Fragen daraus; ist die Zeile nicht da, bleibt der Text unverändert */
export function folgefragenAus(text: string): { text: string; fragen: string[] } {
  const m = ZEILE.exec(text);
  if (!m) return { text, fragen: [] };
  const fragen = m[1].split("|")
    .map((f) => f.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").replace(/^[„"“'»«\s]+|[“"'»«\s*_]+$/g, "").trim())
    .filter((f) => f.length >= 3)
    .map((f) => f.slice(0, MAX_LAENGE))
    .slice(0, MAX_FRAGEN);
  return { text: text.slice(0, m.index).trimEnd(), fragen };
}

/** Während die Antwort noch wächst: Zeile und angefangene Marke am Ende nicht anzeigen */
export function ohneFolgefragenZeile(text: string): string {
  const i = text.search(/(?:^|\n)[ \t]*(?:[*_#>-]+[ \t]*)?(?:\*\*|__)?FOLGEFRAGEN/i);
  if (i >= 0) return text.slice(0, i).trimEnd();
  // angefangene Marke („FOLG“) am Zeilenende
  const letzte = text.slice(text.lastIndexOf("\n") + 1).replace(/^[ \t*_#>-]+/, "").toUpperCase();
  if (letzte.length >= 3 && MARKE.startsWith(letzte)) return text.slice(0, text.lastIndexOf("\n") + 1).trimEnd();
  return text;
}

/** Kommt in der wachsenden Antwort gerade die Folgefragen-Zeile (oder ihre angefangene Marke)? Dann zeigt der Chat einen Platzhalter */
export const folgefragenKommen = (text: string): boolean => ohneFolgefragenZeile(text).length < text.trimEnd().length;

/**
 * Rückfragen im Fachexperten-Chat: Braucht der Experte Angaben, hängt er an seine Antwort je Frage eine Zeile
 * „RÜCKFRAGE: Frage :: Option 1 | Option 2“ (ohne „::“ eine freie Frage ohne Vorschläge). Der Chat schneidet die Zeilen aus dem
 * Text und zeigt sie als Karte mit Auswahl, eigener Antwort und Abbrechen; die Antworten gehen gebündelt als nächste Frage raus.
 * Fehlt die Zeile oder hält sich die KI nicht an das Format, bleiben die Fragen einfach im Text stehen.
 */
const MARKE = "RÜCKFRAGE:";
export const MAX_RUECKFRAGEN = 3;
export const MAX_OPTIONEN = 4;
const MAX_LAENGE = 200;
const MAX_OPTION = 80;

export type Rueckfrage = { frage: string; optionen: string[] };

/** Regel für den Experten (gilt für jeden Chat mit „Rückfragen als Karten“; mitFolgen: der Chat bietet auch Folgefragen an) */
export const rueckfragenRegel = (mitFolgen: boolean) => `Rückfragen: Brauchst du Angaben, bevor du sinnvoll antworten kannst, schreibe NUR einen kurzen Satz (höchstens 15 Wörter, keine Erklärung, keine Quellen, noch keine fachliche Antwort) und danach pro Frage eine eigene Zeile: ${MARKE} <Frage> :: <Option 1> | <Option 2> | <Option 3>. Jede Frage fragt genau eine Sache: keine zwei Fragen in einer, kein „Falls …“ oder „Wenn …“; hängt eine Frage von einer Antwort ab, stellst du sie erst in der nächsten Runde. Frage nie nach etwas, das im Gespräch schon beantwortet wurde oder sich aus dem Verlauf ergibt. Gib Optionen vor, wann immer es sinnvolle Auswahlmöglichkeiten gibt (2 bis ${MAX_OPTIONEN}, kurz, ohne „Sonstiges“, eigene Antworten bietet der Chat selbst an); nur bei echten Freitext-Angaben wie Namen schreibe ${MARKE} <Frage> ohne „::“. Höchstens ${MAX_RUECKFRAGEN} Rückfragen.${mitFolgen ? " Mit Rückfragen schreibst du keine FOLGEFRAGEN-Zeile." : ""} Die Person beantwortet sie über Karten, du bekommst die Antworten als nächste Nachricht.`;

/** Erinnerung für Folgefragen im laufenden Gespräch, wo die Rolle nicht noch einmal mitgeht */
export const RUECKFRAGEN_ERINNERUNG = `(Rückfragen wie vereinbart als Zeilen ${MARKE} <Frage> :: <Option 1> | <Option 2>, je Frage eine Sache, nichts fragen, was schon beantwortet ist.)`;

const ZEILE = /^[ \t]*(?:[*_#>-]+[ \t]*)?(?:\*\*|__)?R(?:Ü|UE)CKFRAGE:?(?:\*\*|__)?:?[ \t]*(.*)$/i;
const sauber = (s: string) => s.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").replace(/^[„"“'»«\s]+|[“"'»«\s*_]+$/g, "").trim();

/** Antwort ohne Rückfrage-Zeilen und die Rückfragen daraus; ohne Zeilen bleibt der Text unverändert */
export function rueckfragenAus(text: string): { text: string; fragen: Rueckfrage[] } {
  const fragen: Rueckfrage[] = [];
  const rest: string[] = [];
  for (const zeile of text.split("\n")) {
    const m = ZEILE.exec(zeile);
    if (!m) { rest.push(zeile); continue; }
    const roh = m[1], i = roh.indexOf("::");
    const frage = sauber(i < 0 ? roh : roh.slice(0, i)).slice(0, MAX_LAENGE);
    if (frage.length < 3) continue;
    const optionen = (i < 0 ? [] : roh.slice(i + 2).split("|")).map((o) => sauber(o).slice(0, MAX_OPTION)).filter(Boolean)
      .filter((o, k, a) => a.indexOf(o) === k).slice(0, MAX_OPTIONEN);
    if (fragen.length < MAX_RUECKFRAGEN) fragen.push({ frage, optionen });
  }
  return fragen.length ? { text: rest.join("\n").trimEnd(), fragen } : { text, fragen: [] };
}

/** Während die Antwort noch wächst: Rückfrage-Zeilen und angefangene Marke am Ende nicht anzeigen */
export function ohneRueckfragenZeilen(text: string): string {
  const i = text.search(/(?:^|\n)[ \t]*(?:[*_#>-]+[ \t]*)?(?:\*\*|__)?R(?:Ü|UE)CKFRAGE/i);
  if (i >= 0) return text.slice(0, i).trimEnd();
  const letzte = text.slice(text.lastIndexOf("\n") + 1).replace(/^[ \t*_#>-]+/, "").toUpperCase();
  if (letzte.length >= 3 && (MARKE.startsWith(letzte) || "RUECKFRAGE:".startsWith(letzte))) return text.slice(0, text.lastIndexOf("\n") + 1).trimEnd();
  return text;
}

/** Kommen in der wachsenden Antwort gerade Rückfragen (Zeile oder angefangene Marke)? Dann zeigt der Chat schon einen Platzhalter */
export const rueckfragenKommen = (text: string): boolean => ohneRueckfragenZeilen(text).length < text.trimEnd().length;

/** Nachricht der Person aus den Antworten auf die Rückfragen */
export function rueckfragenAntwort(fragen: Rueckfrage[], antworten: string[]): string {
  return ["Meine Antworten auf deine Rückfragen:", ...fragen.map((f, i) => `- ${f.frage} → ${antworten[i]}`)].join("\n");
}

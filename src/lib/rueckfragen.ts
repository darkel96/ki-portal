/**
 * Rückfragen im Fachexperten-Chat: Braucht der Experte Angaben, hängt er an seine Antwort je Frage eine Zeile
 * „RÜCKFRAGE: Frage :: Option 1 | Option 2“ (ohne „::“ eine freie Frage ohne Vorschläge). Pflicht ist jede Frage, die nicht als
 * „RÜCKFRAGE (optional): …“ gekennzeichnet ist; „RÜCKFRAGE (wenn 1 = Kundenprojekt): …“ stellt die Frage nur, wenn die Antwort auf Frage 1
 * „Kundenprojekt“ ist (beides zusammen: „(optional, wenn 1 = …)“). Der Chat schneidet die Zeilen aus dem Text und zeigt sie als Karte mit Auswahl,
 * eigener Antwort und Abbrechen; die Antworten gehen gebündelt als nächste Frage raus, offen gelassene optionale Fragen als „keine Angabe“.
 * Fehlt die Zeile oder hält sich die KI nicht an das Format, bleiben die Fragen einfach im Text stehen.
 */
const MARKE = "RÜCKFRAGE:";
export const MAX_RUECKFRAGEN = 4;
export const MAX_OPTIONEN = 4;
const MAX_LAENGE = 200;
const MAX_OPTION = 80;

/** wenn: Die Frage gilt nur, wenn die Antwort auf die frühere Frage (Nummer ab 0) diesem Wert entspricht */
export type Rueckfrage = { frage: string; optionen: string[]; optional: boolean; wenn?: { frage: number; wert: string } };

/** Regel für den Experten (gilt für jeden Chat mit „Rückfragen als Karten“; mitFolgen: der Chat bietet auch Folgefragen an) */
export const rueckfragenRegel = (mitFolgen: boolean) => `Rückfragen: Stelle sie nur, wenn deine Antwort davon abhängt, also ohne die Angabe falsch, zu allgemein oder geraten wäre. Frage nichts, was in den Unterlagen steht, im Gespräch schon beantwortet wurde oder sich aus dem Verlauf ergibt. Dann schreibe NUR einen kurzen Satz (höchstens 15 Wörter, keine Erklärung, keine Quellen, noch keine fachliche Antwort, keine Anzahl der Fragen: nicht „drei Angaben“, sondern „ein paar Angaben“, denn je nach Antwort entfallen Fragen) und danach pro Frage eine eigene Zeile: ${MARKE} <Frage> :: <Option 1> | <Option 2> | <Option 3>. Frage alles Nötige in einer Runde, geordnet vom Allgemeinen zum Konkreten, höchstens ${MAX_RUECKFRAGEN} Fragen, kein Nachfragen in Etappen. Jede Frage fragt genau eine Sache, keine zwei Fragen in einer, und jede Frage muss für die Person sinnvoll sein: Gilt sie nur bei einer bestimmten Antwort auf eine frühere Frage mit Optionen, schreibe RÜCKFRAGE (wenn 1 = Kundenprojekt): <Frage> (1 ist die Nummer der früheren Frage, danach genau eine ihrer Optionen; beides zusammen: RÜCKFRAGE (optional, wenn 1 = Kundenprojekt): …), statt sie allen zu stellen. Pflicht sind nur Angaben, ohne die du nicht antworten kannst. Was die Antwort nur genauer macht, etwa Kontext wie Land, Standort oder Zeitrahmen, kennzeichnest du so: RÜCKFRAGE (optional): <Frage> :: <Option 1> | <Option 2>; bleibt sie offen, antwortest du ohne diese Angabe und sagst kurz, was du allgemein gehalten hast. Optionen: knapp, sich gegenseitig ausschließend und die üblichen Fälle abdeckend (2 bis ${MAX_OPTIONEN}, ohne „Sonstiges“, eigene Antworten bietet der Chat selbst an). Jede Option beantwortet die Frage selbst; eine Aufforderung, etwas einzutragen, ist keine Option. Angaben, die nur die Person kennt (Projekt-, Kunden- oder Personennamen, Nummern), fragst du immer ohne „::“: richtig ${MARKE} Wie heißt das Projekt?, falsch ${MARKE} Wie heißt das Projekt? :: Projektname angeben.${mitFolgen ? " Mit Rückfragen schreibst du keine FOLGEFRAGEN-Zeile." : ""} Die Person beantwortet sie über Karten, du bekommst die Antworten als nächste Nachricht.`;

/** Erinnerung für Folgefragen im laufenden Gespräch, wo die Rolle nicht noch einmal mitgeht */
export const RUECKFRAGEN_ERINNERUNG = `(Rückfragen nur, wenn die Antwort davon abhängt, wie vereinbart als Zeilen ${MARKE} <Frage> :: <Option 1> | <Option 2>, Nebensächliches als RÜCKFRAGE (optional): …, Namen und Nummern ohne „::“, je Frage eine Sache, nichts fragen, was schon beantwortet ist.)`;

/** Eine einzelne „Option“, die nur zur Eingabe auffordert („Projektname angeben“): Die Frage wird zur freien Frage */
const EINGABE_AUFFORDERUNG = /\b(?:angeben|eingeben|eintragen|nennen)\s*$/i;

const ZEILE = /^[ \t]*(?:[*_#>-]+[ \t]*)?(?:\*\*|__)?R(?:Ü|UE)CKFRAGE(?:[ \t]*\(([^)]*)\))?:?(?:\*\*|__)?:?[ \t]*(.*)$/i;
const sauber = (s: string) => s.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").replace(/^[„"“'»«\s]+|[“"'»«\s*_]+$/g, "").trim();

/** Antwort ohne Rückfrage-Zeilen und die Rückfragen daraus; ohne Zeilen bleibt der Text unverändert */
export function rueckfragenAus(text: string): { text: string; fragen: Rueckfrage[] } {
  const fragen: Rueckfrage[] = [];
  const rest: string[] = [];
  for (const zeile of text.split("\n")) {
    const m = ZEILE.exec(zeile);
    if (!m) { rest.push(zeile); continue; }
    const roh = m[2], zusatz = m[1] ?? "", optional = /optional|freiwillig/i.test(zusatz), i = roh.indexOf("::");
    const w = /(?:wenn|falls)\s*(\d+)\s*(?:=|:)\s*([^,;)]+)/i.exec(zusatz);
    const wenn = w && Number(w[1]) >= 1 && Number(w[1]) <= fragen.length ? { frage: Number(w[1]) - 1, wert: sauber(w[2]) } : undefined;
    const frage = sauber(i < 0 ? roh : roh.slice(0, i)).slice(0, MAX_LAENGE);
    if (frage.length < 3) continue;
    let optionen = (i < 0 ? [] : roh.slice(i + 2).split("|")).map((o) => sauber(o).slice(0, MAX_OPTION)).filter(Boolean)
      .filter((o, k, a) => a.indexOf(o) === k).slice(0, MAX_OPTIONEN);
    if (optionen.length === 1 && EINGABE_AUFFORDERUNG.test(optionen[0])) optionen = [];
    if (fragen.length < MAX_RUECKFRAGEN) fragen.push({ frage, optionen, optional, ...(wenn && wenn.wert ? { wenn } : {}) });
  }
  return fragen.length ? { text: rest.join("\n").trimEnd(), fragen } : { text, fragen: [] };
}

/**
 * Diagnose der Rückfrage-Zeilen, nur Zahlen nach außen: wie viele Zeilen Copilot geschrieben hat, wie viele davon abgeschlossen sind
 * (ein Zeilenumbruch folgt) und ein Vergleichswert, um die letzte inhaltliche Änderung zu erkennen.
 */
export function rueckfragenStand(text: string): { anzahl: number; fertig: number; inhalt: string } {
  const zeilen = text.split("\n");
  const treffer = zeilen.map((z, k) => ({ z, k })).filter(({ z }) => ZEILE.test(z));
  return { anzahl: treffer.length, fertig: treffer.filter(({ k }) => k < zeilen.length - 1).length, inhalt: treffer.map(({ z }) => z.trimEnd()).join("\n") };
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

/** Nachricht der Person aus den Antworten auf die Rückfragen (offen gelassene optionale Fragen als „keine Angabe“) */
export function rueckfragenAntwort(fragen: Rueckfrage[], antworten: string[]): string {
  return ["Meine Antworten auf deine Rückfragen:", ...fragen.map((f, i) => `- ${f.frage} → ${antworten[i]?.trim() || "keine Angabe"}`)].join("\n");
}

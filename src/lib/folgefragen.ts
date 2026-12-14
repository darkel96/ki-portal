/**
 * Folgefragen im Fachexperten-Chat, angezeigt als Karten unter der letzten Antwort; ein Klick stellt die Frage.
 * Normale Antworten bleiben frei davon: Ist die Antwort fertig, holt der Chat die Fragen in einer eigenen, kurzen Anfrage
 * (`folgefragenAnfrage`), ohne dass die Person darauf warten muss. Nur die Eröffnung hängt die Zeile
 * „FOLGEFRAGEN: Frage 1 | … | Frage 5“ an ihren Text (die Einstiegsfragen stehen in der Rolle); der Chat schneidet sie heraus und zeigt vier.
 * Fehlen die Fragen, gibt es keine Karten.
 */
const MARKE = "FOLGEFRAGEN:";
const MAX_FRAGEN = 4;
const MAX_LAENGE = 200;

/** Regel für die Eröffnung (wird an die Rolle gehängt, wenn der Chat Folgefragen anbietet; spätere Antworten holen die Fragen in einer eigenen Anfrage) */
export const FOLGEFRAGEN_REGEL = `Folgefragen: Beende jede Antwort mit genau einer letzten Zeile ${MARKE} <Frage 1> | <Frage 2> | <Frage 3>. Es sind drei sehr kurze Fragen (höchstens acht Wörter je Frage, jedes Wort kostet Wartezeit), die die Person als Nächstes stellen könnte, so formuliert, wie sie sie selbst stellen würde (Ich-Form oder neutral), passend zu deiner Antwort und im Rahmen deiner Rolle. Frage nichts, was deine Antwort schon beantwortet hat, sondern eine Vertiefung oder den nächsten Schritt. Denke sie dir nur aus dem eben Geschriebenen aus, ohne dafür noch einmal in den Unterlagen zu suchen oder lange abzuwägen: Die Zeile soll sofort kommen. Keine Aufzählung, keine Anführungszeichen, nichts nach dieser Zeile.`;
/**
 * Globale Regel für jeden Chat: Quellen als eigener Block am Ende. Daran erkennt der Chat, dass der Hauptteil fertig ist
 * (`quellenBlock`), und gibt die Eingabe früh frei; eine vorgemerkte Frage liest dann schon vorab. Ohne diese Regel kam
 * der Block nur, wenn der Prompt eines Experten ihn verlangte.
 */
export const QUELLEN_REGEL = "Quellen: Stützt sich deine Antwort auf Unterlagen, E-Mails, Chats oder Webseiten, schließe sie mit einer eigenen Zeile „Quellen:“ und darunter je Quelle einem Listenpunkt mit Markdown-Link [Dokument oder Seite, Abschnitt oder Datum](Adresse), jede Quelle nur einmal. Keine Quellenangaben mitten im Text. Ohne Quelle (Rückfrage, Begrüßung, Rollenspiel) entfällt der Block.";

/**
 * Auftrag-Zusatz bei der Eröffnung: Die Einstiegsfragen kommen als Karten, nicht als Liste im Text. Verlangt werden fünf, gezeigt
 * vier (2×2): Copilot hält das letzte Stück eines Texts zurück (gemessen bis 9,6 s), die Pause soll auf die fünfte fallen.
 * „vier Einstiegsfragen, danach eine weitere“, weil Rollen im Abschnitt START oft „bis zu vier Einstiegsfragen“ verlangen.
 */
export const FOLGEFRAGEN_START = `Gib die Einstiegsfragen nicht im Text aus, sondern nur in der letzten Zeile ${MARKE} <Frage 1> | <Frage 2> | <Frage 3> | <Frage 4> | <Frage 5> (deine vier Einstiegsfragen, danach eine weitere).`;

/** So viele Einstiegsfragen zeigt die Eröffnung (2×2) */
export const START_KARTEN = 4;

/** Im weitergeführten Gespräch: Die Eröffnung hat die Zeile eingeführt, danach kommen die Vorschläge getrennt */
export const FOLGEFRAGEN_ENTFALLEN = `(Schreibe keine Zeile ${MARKE} mehr: Die Vorschläge für die nächste Frage kommen getrennt.)`;

const ZEILE =/(?:^|\n)[ \t]*(?:[*_#>-]+[ \t]*)?(?:\*\*|__)?FOLGEFRAGEN:?(?:\*\*|__)?:?[ \t]*([^\n]*)[ \t\n]*$/i;

/** Antwort ohne Folgefragen-Zeile und die Fragen daraus; ist die Zeile nicht da, bleibt der Text unverändert */
export function folgefragenAus(text: string): { text: string; fragen: string[] } {
  const m = ZEILE.exec(text);
  if (!m) return { text, fragen: [] };
  return { text: text.slice(0, m.index).trimEnd(), fragen: zeileFragen(m[1]).slice(0, MAX_FRAGEN) };
}

const zeileFragen = (zeile: string) => zeile.split("|")
  .map((f) => f.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").replace(/^[„"“'»«\s]+|[“"'»«\s*_]+$/g, "").trim())
  .filter((f) => f.length >= 3)
  .map((f) => f.slice(0, MAX_LAENGE));

/**
 * Diagnose der Folgefragen-Zeile, nur Zahlen nach außen: wie viele Fragen Copilot geschrieben hat (ohne die Grenze der Anzeige),
 * wie viele davon vollständig sind (mit „?“), und ein Vergleichswert, um die letzte inhaltliche Änderung zu erkennen.
 */
export function folgefragenStand(text: string): { anzahl: number; fertig: number; inhalt: string } {
  const m = ZEILE.exec(text);
  const f = m ? zeileFragen(m[1]) : [];
  return { anzahl: f.length, fertig: f.filter((q) => q.endsWith("?")).length, inhalt: f.join("|") };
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

/**
 * Zeile, mit der der Quellenblock beginnt: „Quellen:“, „**Quellen**“, „### Quellen“ oder „Quelle: [Dokument](…)“ in einer Zeile,
 * auch mit Zusatz in Klammern („Quellen (Dokumentenstand):“, gemessen live; auch noch ohne schließende Klammer, während sie wächst)
 */
const QUELLEN_ZEILE = /^[\s*_#>]*Quellen?(?:\s*\([^()\n]{0,60}\)?)?[\s*_]*(?::.*)?$/i;
/** Zeile im Quellenblock: Aufzählungspunkt (auch erst angefangen, „-“) oder ein Link am Zeilenanfang */
const QUELLEN_EINTRAG = /^(?:(?:[-*•]|\d+[.)])(?:\s+\S.*)?|\[.*)$/;

/**
 * Teilt den Text in Hauptteil und Quellenblock am Ende. Gemessen (#208): Copilot macht die lange Pause am Ende kurz vor der letzten
 * Änderung des Quellenblocks, der Antworttext steht da schon. Deshalb zählt schon der Beginn des Blocks, auch wenn der letzte Link
 * noch fehlt. Ein Block ist es nur, wenn er unter den letzten 15 Zeilen beginnt und danach nur Einträge kommen: Steht danach wieder
 * Fließtext, ist es keiner (dann null). Ohne Hauptteil auch null.
 */
export function quellenBlock(text: string): { haupt: string; quellen: string } | null {
  const zeilen = text.split(/\r?\n/);
  for (let i = zeilen.length - 1; i >= 0 && i >= zeilen.length - 15; i--) {
    if (!QUELLEN_ZEILE.test(zeilen[i].trim())) continue;
    if (!zeilen.slice(i + 1).map((z) => z.trim()).filter(Boolean).every((z) => QUELLEN_EINTRAG.test(z))) return null;
    const haupt = zeilen.slice(0, i).join("\n").trimEnd();
    return haupt.trim() ? { haupt, quellen: zeilen.slice(i).join("\n") } : null;
  }
  return null;
}
/**
 * Für die frühe Freigabe der Eingabe: Hauptteil und Zahl der Quelleneinträge, wenn am Ende ein Quellenblock steht. Strenger als
 * der Frühstart der Folgefragen: Eine „Quellen“-Zeile in einem offenen Codeblock zählt nicht.
 */
export function antwortStand(text: string): { haupt: string; quellen: number } | null {
  const b = quellenBlock(text);
  if (!b || (b.haupt.match(/^[ \t]*(?:```|~~~)/gm)?.length ?? 0) % 2 === 1) return null;
  return { haupt: b.haupt, quellen: b.quellen.split(/\r?\n/).slice(1).filter((z) => z.trim()).length };
}
/** Endet der Text mit einem (auch erst begonnenen) Quellenblock? Dann können die Folgefragen schon geholt werden */
export const endetMitQuellen = (text: string): boolean => !!quellenBlock(text);
/** Der Text ohne Quellenblock am Ende: Für die Folgefragen zählt nur der Inhalt, Links und Adressen machen die Anfrage nur länger */
export const ohneQuellenblock = (text: string): string => quellenBlock(text)?.haupt ?? text;

/** Höchstens so viel von der Antwort geht in die Folgefragen-Anfrage */
const MAX_ANTWORT = 3500;

/**
 * Eigene, kurze Anfrage für die Folgefragen nach einer fertigen Antwort: nur die Frage und die Antwort, ohne Rolle und Auszüge.
 * So hängt die Wartezeit nicht von der Antwort ab, der Chat ist gleich wieder frei, und Copilot muss nichts nachschlagen.
 * vorher: die bisherigen Vorschläge, damit nichts doppelt kommt.
 */
export function folgefragenAnfrage(opts: { chat: string; frage: string; antwort: string; vorher?: string[] }): string {
  const antwort = opts.antwort.trim();
  const kurz = antwort.length > MAX_ANTWORT ? `${antwort.slice(0, MAX_ANTWORT)} …` : antwort;
  const vorher = (opts.vorher ?? []).filter(Boolean).slice(0, 8);
  return [
    `Du schlägst Anschlussfragen für den Chat „${opts.chat}“ vor. Schlage nichts nach und suche nicht in Unterlagen: Denke dir die Fragen nur aus dem Text unten aus.`,
    `Frage der Person:\n${opts.frage.trim().slice(0, 600)}`,
    `Antwort des Experten:\n${kurz}`,
    vorher.length ? `Schon vorgeschlagen, nicht wiederholen:\n${vorher.map((v) => `- ${v}`).join("\n")}` : "",
    `Schreibe genau eine Zeile und sonst nichts: ${MARKE} <Frage 1> | <Frage 2> | <Frage 3> | <Frage 4>. Es sind vier sehr kurze Fragen (höchstens acht Wörter je Frage), die die Person als Nächstes stellen könnte, so formuliert, wie sie sie selbst stellen würde. Keine Frage, die die Antwort schon beantwortet hat, sondern Vertiefungen oder der nächste Schritt. Keine Aufzählung, keine Anführungszeichen, keine Erklärung.`,
  ].filter(Boolean).join("\n\n");
}

/** So viele Karten zeigt der Chat; die Anfrage verlangt eine Frage mehr (Copilot hält das letzte Stück eines Texts gemessen 4 bis 9 s zurück) */
export const KARTEN = 3;

const normal = (f: string) => f.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Die Karten aus der Antwort auf `folgefragenAnfrage`: ohne schon gezeigte und doppelte Fragen, höchstens KARTEN.
 * abgeschnitten: Der Strom wurde vorzeitig beendet oder wächst noch – eine letzte Frage ohne „?“ ist dann erst angefangen und zählt nicht.
 */
export function folgefragenKarten(text: string, vorher: string[] = [], abgeschnitten = false): string[] {
  const alle = folgefragenAusAntwort(text);
  if (abgeschnitten && alle.length && !alle[alle.length - 1].endsWith("?")) alle.pop();
  const gesehen = new Set(vorher.map(normal));
  const karten: string[] = [];
  for (const f of alle) {
    if (gesehen.has(normal(f))) continue;
    gesehen.add(normal(f));
    karten.push(f);
    if (karten.length === KARTEN) break;
  }
  return karten;
}

/**
 * Wann die Karten-Anfrage fertig ist: drei verwendbare, vollständige Fragen (mit „?“), danach 0,8 s Ruhe. Die Ruhe läuft weiter,
 * solange sich diese drei nicht ändern; eine wachsende vierte Frage setzt sie nicht zurück (`vergleich` in `streamLesen`).
 */
export function folgenAnfrageFertig(vorher: string[] = []): { pruefen: (t: string) => boolean; vergleich: (t: string) => string; ruheMs: number } {
  const karten = (t: string) => folgefragenKarten(t, vorher, true);
  return {
    pruefen: (t) => { const k = karten(t); return k.length === KARTEN && k.every((q) => q.endsWith("?")); },
    vergleich: (t) => JSON.stringify(karten(t)),
    ruheMs: 800,
  };
}

/**
 * Wann die Eröffnung fertig ist: die ersten `anzahl` Fragen der Zeile vollständig (mit „?“), danach `ruheMs` Ruhe. Die Ruhe läuft
 * weiter, solange sich Text und diese Fragen nicht ändern; eine wachsende weitere Frage setzt sie nicht zurück.
 */
export function folgenZeileFertig(anzahl: number, ruheMs: number): { pruefen: (t: string) => boolean; vergleich: (t: string) => string; ruheMs: number } {
  const teile = (t: string) => { const a = folgefragenAus(t); return { text: a.text, fragen: a.fragen.slice(0, anzahl) }; };
  return {
    pruefen: (t) => { const f = teile(t).fragen; return f.length === anzahl && f.every((q) => q.endsWith("?")); },
    vergleich: (t) => JSON.stringify(teile(t)),
    ruheMs,
  };
}

/** Fragen aus der Antwort auf `folgefragenAnfrage`; hält sich die KI nicht an die Zeile, zählen Zeilen, die mit „?“ enden */
export function folgefragenAusAntwort(text: string): string[] {
  const m = folgefragenAus(text).fragen;
  if (m.length) return m;
  return text.split("\n")
    .map((z) => z.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").replace(/^[„"“'»«\s*_]+|[“"'»«\s*_]+$/g, "").trim())
    .filter((z) => z.length >= 3 && z.length <= MAX_LAENGE && z.endsWith("?"))
    .slice(0, MAX_FRAGEN);
}

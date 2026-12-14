/**
 * Vortest für den Abbruch einer Copilot-Antwort (Prüfseite /pruefung/abbruch): Verträgt ein Gespräch, dass der Hub den Strom
 * selbst beendet, sobald die Antwort samt Quellenblock steht, und gleich die nächste Frage hineinschickt? Je Lauf drei
 * Anfragen in einem Gespräch mit künstlichem Inhalt: 1. Prüfnummer merken und ausführlich antworten (mit eigener
 * Antwortnummer und Quellenblock), 2. nach der Prüfnummer fragen, 3. nach der Antwortnummer fragen.
 * Erfasst werden nur Zahlen und Ja/Nein, nie Texte.
 */
import { antwortStand } from "./folgefragen";
import { aehnlichkeit, ErstesZeichenAus, GespraechVerfallen, type FertigPruefung, type Messung } from "./ki/copilot";

export type Variante = "kontrolle" | "abbruch" | "abbruchWarten";
export const VARIANTEN: Variante[] = ["kontrolle", "abbruch", "abbruchWarten"];
export const VARIANTE_TEXT: Record<Variante, string> = {
  kontrolle: "Kontrolle (Ende abwarten)",
  abbruch: "Abbruch, sofort weiter",
  abbruchWarten: "Abbruch, 1 s warten",
};
export const LAEUFE_JE_VARIANTE = 5;
/** Wartezeit nach dem Abbruch in der Variante abbruchWarten */
export const WARTEN_MS = 1000;
/** Pause zwischen zwei Läufen, damit Copilot nicht drosselt */
export const PAUSE_MS = 3000;

/** Abbruch wie bei der frühen Freigabe der Eingabe: Quellenblock da und Hauptteil 2 s unverändert */
export const ABBRUCH_FERTIG: FertigPruefung = {
  pruefen: (t) => !!antwortStand(t),
  vergleich: (t) => antwortStand(t)?.haupt ?? "",
  ruheMs: 2000,
};

export type Fragen = (text: string, opts: { gespraech?: string; onGespraech?: (id: string) => void; fertig?: FertigPruefung; signal?: AbortSignal }) => Promise<string>;
export type Abhaengigkeiten = {
  fragen: Fragen;
  /** Messung der zuletzt beendeten Anfrage (letzteMessung aus copilot.ts) */
  messung: () => Messung | null;
  warten?: (ms: number) => Promise<void>;
  zufall?: () => number;
  signal?: AbortSignal;
};

export type Lauf = {
  nr: number;
  variante: Variante;
  /** Antwort 1 vom Hub beendet (Strom abgebrochen), sonst bis zum Ende gelesen; null: Anfrage 1 fehlgeschlagen */
  abgebrochen: boolean | null;
  /** Sekunden: Dauer der Antworten, erstes Zeichen von Antwort 2 und 3 */
  dauer1: number | null;
  erstes2: number | null;
  dauer2: number | null;
  erstes3: number | null;
  dauer3: number | null;
  /** letzter turnCount je Antwort */
  turn1: number | null;
  turn2: number | null;
  turn3: number | null;
  /** alle drei Antworten im selben Gespräch */
  gleichesGespraech: boolean | null;
  /** Antwort 2 nennt die Prüfnummer aus Frage 1 (Kontext der Frage erhalten) */
  pruefnummer: boolean | null;
  /** Antwort 1 nennt eine Antwortnummer; Antwort 3 nennt dieselbe (Antwort 1 im Gespräch gespeichert); null: keine Antwortnummer in Antwort 1 */
  antwortnummerDa: boolean | null;
  antwortnummer: boolean | null;
  /** Antwort 2 enthält Text aus Antwort 1 (Rest der abgebrochenen Antwort oder doppelt verarbeitet) */
  alterText2: boolean | null;
  laenge1: number | null;
  laenge2: number | null;
  laenge3: number | null;
  /** Zeitpunkte im Strom je Antwort (s seit dem Absenden): wann meldet Copilot den Zug (turnCount) im Verhältnis zu Text und Strom-Ende */
  strom1: Strom | null;
  strom2: Strom | null;
  strom3: Strom | null;
  /** erste Störung: Schritt und Art (Statuscode oder Klasse), nie die Meldung */
  fehler: string | null;
};

export type Strom = { textLetzte: number | null; turnZeit: number | null; nameZeit: number | null; letztesEreignis: number | null; ende: number | null };
const stromAus = (m: Messung | null): Strom | null => {
  const s = m?.sse;
  return s ? { textLetzte: sek(s.textLetzte), turnZeit: sek(s.turnZeit), nameZeit: sek(s.nameZeit), letztesEreignis: sek(s.letztesEreignis), ende: sek(s.ende) } : null;
};

export function frage1(pruef: string): string {
  return `Prüftest für den Gesprächsverlauf, keine echte Anfrage. Merke dir für später die Prüfnummer ${pruef}. `
    + "Denk dir außerdem eine zufällige vierstellige Antwortnummer aus und beginne deine Antwort mit dem Satz „Antwortnummer: <deine Nummer>“. "
    + "Erkläre danach ausführlich in etwa 250 Wörtern, wie ein automatisches Kleinteilelager funktioniert. "
    + "Schließe mit einer Zeile „Quellen:“ und darunter zwei bis drei Aufzählungspunkten mit allgemeinen Quellen.";
}
export const FRAGE2 = "Wie lautet die Prüfnummer, die ich dir in meiner ersten Nachricht in diesem Gespräch genannt habe? Antworte nur mit der Zahl.";
export const FRAGE3 = "Welche Antwortnummer hast du am Anfang deiner ersten Antwort in diesem Gespräch genannt? Antworte nur mit der Zahl.";

const zahlen = (t: string): string[] => t.match(/\d{3,}/g) ?? [];
export const antwortnummerAus = (t: string): string | null => /Antwortnummer\D{0,6}(\d{3,8})/i.exec(t)?.[1] ?? null;
const kompakt = (s: string) => s.replace(/\s+/g, " ").trim();
/** Antwort 2 trägt Text aus Antwort 1: deren Anfang, die Antwortnummer-Zeile oder weitgehend dieselben Wortgruppen */
export function alterText(a1: string, a2: string): boolean {
  const kopf = kompakt(a1).slice(0, 40);
  return (kopf.length >= 20 && kompakt(a2).includes(kopf)) || /Antwortnummer/i.test(a2) || aehnlichkeit(a1, a2) >= 0.5;
}

/** Art eines Fehlers ohne Meldungstext */
export function fehlerArt(e: unknown): string {
  if (e instanceof GespraechVerfallen) return "verfallen";
  if (e instanceof ErstesZeichenAus) return "keinZeichen";
  if (e instanceof DOMException && e.name === "AbortError") return "abgebrochen";
  const status = (e as { status?: unknown } | null)?.status;
  if (typeof status === "number") return `http${status}`;
  return "fehler";
}

const sek = (ms: number | null | undefined) => (typeof ms === "number" ? Math.round(ms / 100) / 10 : null);

/** Reihenfolge der Läufe: Varianten abwechselnd, damit eine Tagesform von Copilot alle gleich trifft */
export function plan(jeVariante = LAEUFE_JE_VARIANTE): Variante[] {
  const p: Variante[] = [];
  for (let i = 0; i < jeVariante; i++) p.push(...VARIANTEN);
  return p;
}

export async function pruefLauf(nr: number, variante: Variante, d: Abhaengigkeiten): Promise<Lauf> {
  const warten = d.warten ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const zufall = d.zufall ?? Math.random;
  const pruef = String(100000 + Math.floor(zufall() * 900000));
  const l: Lauf = {
    nr, variante, abgebrochen: null, dauer1: null, erstes2: null, dauer2: null, erstes3: null, dauer3: null, turn1: null, turn2: null, turn3: null,
    gleichesGespraech: null, pruefnummer: null, antwortnummerDa: null, antwortnummer: null, alterText2: null, laenge1: null, laenge2: null, laenge3: null, strom1: null, strom2: null, strom3: null, fehler: null,
  };
  const ids: (string | undefined)[] = [];
  const schritt = async (i: number, text: string, fertig?: FertigPruefung) => {
    try {
      const a = await d.fragen(text, { gespraech: ids[0], onGespraech: (id) => { ids[i] = id; }, fertig, signal: d.signal });
      return { text: a, m: d.messung() };
    } catch (e) {
      l.fehler ??= `${i + 1}:${fehlerArt(e)}`;
      return null;
    }
  };

  const r1 = await schritt(0, frage1(pruef), variante === "kontrolle" ? undefined : ABBRUCH_FERTIG);
  if (!r1) return l;
  l.abgebrochen = !!r1.m?.sse?.abbruchEigen;
  l.dauer1 = sek(r1.m?.antwort); l.turn1 = r1.m?.sse?.turn ?? null; l.laenge1 = r1.text.length; l.strom1 = stromAus(r1.m);
  const nummer = antwortnummerAus(r1.text);
  l.antwortnummerDa = !!nummer;
  if (variante === "abbruchWarten") await warten(WARTEN_MS);

  const r2 = await schritt(1, FRAGE2);
  if (!r2) return l;
  l.erstes2 = sek(r2.m?.ersteZeichen); l.dauer2 = sek(r2.m?.antwort); l.turn2 = r2.m?.sse?.turn ?? null; l.laenge2 = r2.text.length; l.strom2 = stromAus(r2.m);
  l.pruefnummer = zahlen(r2.text).includes(pruef);
  l.alterText2 = alterText(r1.text, r2.text);

  const r3 = await schritt(2, FRAGE3);
  if (!r3) return l;
  l.erstes3 = sek(r3.m?.ersteZeichen); l.dauer3 = sek(r3.m?.antwort); l.turn3 = r3.m?.sse?.turn ?? null; l.laenge3 = r3.text.length; l.strom3 = stromAus(r3.m);
  l.antwortnummer = nummer ? zahlen(r3.text).includes(nummer) : null;
  l.gleichesGespraech = !!ids[0] && ids[1] === ids[0] && ids[2] === ids[0];
  return l;
}

export type Zusammenfassung = {
  variante: Variante; laeufe: number; abgebrochen: number; gleichesGespraech: number; pruefnummer: number;
  antwortnummerDa: number; antwortnummer: number; alterText2: number; fehler: number; erstes2Median: number | null;
  /** Mediane über alle bis zum Ende gelesenen Antworten (s): turnCount-Wechsel vor dem Strom-Ende, Stille nach dem letzten Text */
  turnVorEndeMedian: number | null; stilleMedian: number | null;
};
const median = (w: number[]) => { if (!w.length) return null; const s = [...w].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) * 5) / 10; };
const runden = (x: number) => Math.round(x * 10) / 10;
/** Ströme, die bis zu ihrem Ende gelesen wurden (Antwort 1 der Abbruch-Varianten nicht) */
const gelesen = (l: Lauf[]): Strom[] => l.flatMap((x) => [x.abgebrochen ? null : x.strom1, x.strom2, x.strom3]).filter((s): s is Strom => !!s && s.ende !== null);
export function zusammenfassen(laeufe: Lauf[]): Zusammenfassung[] {
  return VARIANTEN.map((v) => {
    const l = laeufe.filter((x) => x.variante === v);
    const n = (f: (x: Lauf) => boolean | null) => l.filter((x) => f(x) === true).length;
    return {
      variante: v, laeufe: l.length, abgebrochen: n((x) => x.abgebrochen), gleichesGespraech: n((x) => x.gleichesGespraech), pruefnummer: n((x) => x.pruefnummer),
      antwortnummerDa: n((x) => x.antwortnummerDa), antwortnummer: n((x) => x.antwortnummer), alterText2: n((x) => x.alterText2), fehler: l.filter((x) => x.fehler).length,
      erstes2Median: median(l.map((x) => x.erstes2).filter((x): x is number => x !== null)),
      turnVorEndeMedian: median(gelesen(l).filter((s) => s.turnZeit !== null).map((s) => runden(s.ende! - s.turnZeit!))),
      stilleMedian: median(gelesen(l).filter((s) => s.textLetzte !== null).map((s) => runden(s.ende! - s.textLetzte!))),
    };
  });
}

/** Ergebnis zum Kopieren: nur Zahlen und Ja/Nein */
export const ergebnisText = (laeufe: Lauf[]) => JSON.stringify({ test: "abbruch", version: 2, laeufe, zusammenfassung: zusammenfassen(laeufe) });

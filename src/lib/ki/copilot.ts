/**
 * Versand an Microsoft 365 Copilot über Microsoft Graph.
 * Ablauf wie in der bestehenden Copilot-Verbindung (EPLAN/Visio):
 *   1. POST /beta/copilot/conversations
 *   2. POST /beta/copilot/conversations/{id}/chatOverStream (Antwort wächst sichtbar mit)
 *      bzw. /chat, wenn niemand mitliest oder der Tenant kein Streaming anbietet
 *   Antwort = letzter Text in "messages", der nicht die eigene Frage ist.
 * Für Tempo liegt nach jedem Aufruf schon das nächste Gespräch bereit, sodass Schritt 1 meist entfällt.
 * TODO: Endpunkte vor Inbetriebnahme mit der aktuellen Graph-Dokumentation abgleichen (Beta-API).
 */
import { KI_CONFIG } from "./config";
import { graphToken, graphTokenStill, nutzerKennung } from "./auth";
import { quellenBlock } from "../folgefragen";

const GRAPH = `${KI_CONFIG.graph}/beta/copilot/conversations`;
/** So lange gilt ein vorab angelegtes Gespräch als frisch. */
const VORRAT_MS = 5 * 60_000;

/** Dauer der einzelnen Phasen des letzten Aufrufs (für „Verbindung testen“ und die Fehlersuche). */
/**
 * Copilot lässt den Stream nach der letzten Textänderung oft noch Sekunden offen. Ist die Antwort laut pruefen vollständig und
 * ändert sich ruheMs lang nichts mehr, gilt sie als fertig: Der Stream wird beendet, statt auf sein Ende zu warten.
 * vergleich: Nur wenn sich dieser Wert ändert, beginnt die Ruhe neu; ohne ihn setzt jede Textänderung sie zurück.
 */
export type FertigPruefung = { pruefen: (text: string) => boolean; ruheMs: number; vergleich?: (text: string) => string };
/**
 * Diagnose des Streams, nur Zahlen (ms seit dem Absenden der Anfrage), nie Inhalte: wann sich Text, Quellen und Metadaten zuletzt
 * änderten und wann der Strom endete. Zeigt, ob Copilot schon vor dem Stream-Ende ein Abschlusssignal liefert.
 */
export type SseMessung = {
  ereignisse: number;
  /** letzte tatsächliche Änderung des Antworttexts */
  textLetzte: number | null;
  /** erstes Auftreten und letzte Änderung des Quellenblocks im Text (ab „Quellen:“, wie ihn der Frühstart der Folgefragen erkennt) */
  quelleTextErste: number | null;
  quelleTextLetzte: number | null;
  /** längster Abstand zwischen zwei Textänderungen und Zahl der Textänderungen */
  pause: number;
  aenderungen: number;
  /** Zeichen des Rohtexts (mit Karten-Zeilen) beim Beginn der längsten Pause und am Ende: zeigt, wie viel Copilot zurückhielt */
  pauseBei: number;
  zeichen: number;
  /** während der längsten Pause: angekommene Ereignisse ohne neuen Text und gelesene Zeichen im Strom (kommt da überhaupt etwas an?) */
  pauseEreignisse: number;
  pauseStrom: number;
  /** der Chat hat den Strom selbst beendet (Antwort vollständig und Ruhezeit abgelaufen), statt auf sein Ende zu warten */
  abbruchEigen: boolean;
  /** letzte Änderung der Quellen-Angaben (attributions) und erstes Auftreten */
  quelleLetzte: number | null;
  quellenErste: number | null;
  /** Ende des Stroms (auch wenn der Chat ihn früh beendet hat) */
  ende: number | null;
  /** Ereignisse, die nach der letzten Textänderung noch kamen */
  nachText: number;
  /** wie oft sich turnCount, displayName und state im Strom änderten */
  turnWechsel: number;
  nameWechsel: number;
  zustandWechsel: number;
  /** letzter turnCount im Strom (Zahl, sonst null): zeigt, ob Copilot einen abgebrochenen Zug mitzählt */
  turn: number | null;
  /** Zeitpunkte (ms seit dem Absenden): letzter Wechsel von turnCount und Titel, letztes Ereignis überhaupt. Zeigt, ob Copilot den Zug vor dem Strom-Ende als abgeschlossen meldet */
  turnZeit: number | null;
  nameZeit: number | null;
  letztesEreignis: number | null;
};
export type Messung = { anmeldung: number; gespraech: number; ersteZeichen: number | null; antwort: number; gestreamt: boolean; ausVorrat: boolean; sse?: SseMessung };
export let letzteMessung: Messung | null = null;
/** Letzte Rohantwort von Graph, zum Prüfen der Antwortqualität (KI-Menü → Technische Angaben). */
export let letzteRohantwort = "";

class GraphFehler extends Error {
  constructor(public status: number, text: string) { super(graphMeldung(status, text)); }
}

/** Graph-Fehler mit dem Hinweis, woran es meist liegt; die Meldung von Graph hängt zur Fehlersuche an. */
function graphMeldung(status: number, text: string): string {
  let meldung = text.slice(0, 300);
  try { meldung = (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? meldung; } catch { /* kein JSON */ }
  const hinweis =
    status === 401 ? "Die Anmeldung wurde nicht akzeptiert. Abmelden und neu anmelden."
    : status === 403 ? "Kein Zugriff auf Copilot. Meist fehlt die Microsoft-365-Copilot-Lizenz oder eine der Graph-Berechtigungen (Sites.Read.All, Mail.Read, People.Read.All, OnlineMeetingTranscript.Read.All, Chat.Read, ChannelMessage.Read.All, ExternalItem.Read.All) samt Administratorzustimmung."
    : status === 404 ? "Die Copilot-Schnittstelle wurde nicht gefunden. Sie ist in diesem Tenant evtl. nicht verfügbar oder hat sich geändert (Beta)."
    : status === 429 ? "Zu viele Anfragen an Copilot. Kurz warten und erneut versuchen."
    : `Copilot antwortet mit Fehler ${status}.`;
  return `${hinweis} Meldung von Graph: ${meldung}`;
}

/** Copilot hat innerhalb der Frist kein erstes Zeichen geliefert (hängt); der Aufrufer fragt einmal in einem frischen Gespräch neu */
export class ErstesZeichenAus extends Error {
  constructor() { super(`Copilot hat nach ${Math.round(KI_CONFIG.ersteZeichenMs / 1000)} Sekunden noch nicht angefangen zu antworten, auch nicht beim zweiten Versuch. Versuch es gleich noch einmal.`); }
}

/**
 * fetch mit Ruhe-Limit: Abgebrochen wird erst, wenn so lange gar nichts mehr kommt (limitMs). Beim Streaming meldet
 * der Leser jedes Stück über wach(); eine lange Antwort, die noch wächst, läuft also durch. Mit ersteFrist bricht der
 * Aufruf zusätzlich ab, wenn bis dahin kein erstes Zeichen da ist (da() = false): dann ErstesZeichenAus.
 */
async function anfrage<T>(url: string, body: unknown, token: string, signal: AbortSignal | undefined, lesen: (res: Response, wach: () => void) => Promise<T>, accept = "application/json", limitMs = KI_CONFIG.timeoutMs, ersteFrist?: { ms: number; da: () => boolean }): Promise<T> {
  // Schon gestoppt (z. B. während die Wissensquellen gelesen wurden): gar nicht erst anfragen. Ein Listener auf
  // „abort“ käme sonst nie an, und die Anfrage liefe bis zum Ende durch.
  if (signal?.aborted) throw new DOMException("Abgebrochen.", "AbortError");
  const ctl = new AbortController();
  let ersteAus = false;
  const erst = ersteFrist ? setTimeout(() => { if (!ersteFrist.da()) { ersteAus = true; ctl.abort(); } }, ersteFrist.ms) : undefined;
  let timer = setTimeout(() => ctl.abort(), limitMs);
  const wach = () => { clearTimeout(timer); timer = setTimeout(() => ctl.abort(), limitMs); };
  const weiter = () => ctl.abort();
  signal?.addEventListener("abort", weiter, { once: true });
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: accept, Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    if (!res.ok) throw new GraphFehler(res.status, await res.text());
    wach();
    return await lesen(res, wach);
  } catch (e) {
    if (ersteAus && !signal?.aborted) throw new ErstesZeichenAus();
    if (e instanceof DOMException && e.name === "AbortError" && !signal?.aborted) throw new Error(`Copilot hat ${Math.round(limitMs / 60000)} Minuten lang nichts mehr geliefert und wurde abgebrochen. Versuch es noch einmal.`);
    if (e instanceof TypeError) throw new Error("Keine Verbindung zu Microsoft Graph. Netzwerk oder Proxy prüfen.");
    throw e;
  } finally {
    clearTimeout(timer);
    clearTimeout(erst);
    signal?.removeEventListener("abort", weiter);
  }
}

const json = async (res: Response) => { const t = await res.text(); return t ? JSON.parse(t) as unknown : {}; };

function letzterText(antwort: unknown, frage: string): string {
  const msgs = (antwort as { messages?: { text?: string }[] })?.messages ?? [];
  let text = "";
  for (const m of msgs) if (m?.text && m.text.trim() && m.text.trim() !== frage.trim()) text = m.text;
  return text;
}

/**
 * Alle Texte einer Antwort außer der Frage, unverändert und in ihrer Reihenfolge. Für Antworten, die JSON sein sollen:
 * Teilt Copilot die Antwort auf mehrere Nachrichten auf, ginge mit nur der letzten der Anfang verloren.
 */
export function alleTexte(antwort: unknown, frage: string): string {
  const msgs = (antwort as { messages?: { text?: string }[] })?.messages ?? [];
  return msgs.map((m) => m?.text ?? "").filter((t) => t.trim() && t.trim() !== frage.trim()).join("\n\n");
}

/**
 * Letztes Sicherheitsnetz: direkt hintereinander wiederholte Absätze oder Absatzfolgen (ab 30 Zeichen) einmal
 * behalten. In einer echten Antwort kommt derselbe Absatz nie zweimal unmittelbar nacheinander vor; bei einer
 * Copilot-Panne (Antwort doppelt angehängt, egal in welcher Form) räumt das die Anzeige auf.
 */
export function wiederholungenEntfernen(text: string): string {
  const teile = text.split(/\n{2,}/);
  if (teile.length < 2) return text;
  const norm = teile.map((t) => t.trim().replace(/\s+/g, " "));
  const aus: string[] = [], ausN: string[] = [];
  let entfernt = false;
  for (let i = 0; i < teile.length;) {
    let sprung = 0;
    for (let k = Math.min(ausN.length, teile.length - i); k >= 1; k--) {
      const block = ausN.slice(-k).join("\n");
      if (block.length >= 30 && norm.slice(i, i + k).join("\n") === block) { sprung = k; break; }
    }
    if (sprung) { i += sprung; entfernt = true; continue; }
    aus.push(teile[i]); ausN.push(norm[i]); i++;
  }
  return entfernt ? aus.join("\n\n") : text;
}

/** Länge des gemeinsamen Endes zweier Texte */
function gemeinsamesEnde(a: string, b: string): number {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a.charCodeAt(a.length - 1 - i) === b.charCodeAt(b.length - 1 - i)) i++;
  return i;
}
/**
 * Zwei Texte sind (fast) gleich: gemeinsamer Anfang plus gemeinsames Ende decken mindestens 90 % der Länge ab,
 * die Längen liegen höchstens 12 Zeichen auseinander. So zählt auch eine Abweichung mitten im Text (z. B. eine
 * korrigierte Adresse in der ersten von zwei Quellenzeilen) noch als Doppel.
 */
export function fastGleich(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 12) return false;
  const n = Math.min(a.length, b.length);
  if (!n) return false;
  const vorn = gemeinsamerAnfang(a, b);
  const hinten = Math.min(gemeinsamesEnde(a, b), n - vorn);
  return vorn + hinten >= n * 0.9;
}
const kompakt = (s: string) => s.replace(/\s+/g, " ").trim();
/** Wortvierergruppen eines Textes (klein, ohne Satzzeichen) für den Vergleich zweier Fassungen */
function vierer(text: string): Set<string> {
  const w = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean);
  const s = new Set<string>();
  for (let i = 0; i + 4 <= w.length; i++) s.add(w.slice(i, i + 4).join(" "));
  return s;
}
/** Anteil der Wortgruppen des kleineren Texts, die auch im größeren stehen (0 bis 1); zwei Fassungen derselben Antwort liegen weit darüber */
export function aehnlichkeit(a: string, b: string): number {
  const x = vierer(a), y = vierer(b);
  const [klein, gross] = x.size <= y.size ? [x, y] : [y, x];
  if (!klein.size) return 0;
  let n = 0;
  for (const g of klein) if (gross.has(g)) n++;
  return n / klein.size;
}
/** Ab dieser Ähnlichkeit gilt ein später wiederkehrender Anfang als Zweitfassung, sonst als neuer Abschnitt, der zufällig gleich beginnt */
const ZWEITFASSUNG_AB = 0.5;
/**
 * Ist „rest“ der (noch wachsende) Anfang einer Zweitfassung von „text“? Entweder (fast) gleich oder ein Neubeginn:
 * Der angehängte Text beginnt mit denselben ersten 40 Zeichen wie die Antwort. Eine echte Fortsetzung wiederholt nie
 * wörtlich den Anfang; eine Zweitfassung tut es, auch wenn sie danach abweicht (z. B. längere Quellenlinks).
 */
function zweitfassung(text: string, rest: string): boolean {
  const kopf = kompakt(text).slice(0, 40), r = kompakt(rest);
  // Beginnt der Rest wie die Antwort, wird er zunächst nicht gezeigt; ist genug da, um ihn zu vergleichen, muss er dem Text ähneln,
  // sonst ist es ein neuer Abschnitt mit gleichem Anfang und er gehört zur Antwort
  if (kopf.length >= 30 && r.length >= 20 && (r.startsWith(kopf) || kopf.startsWith(r))) return r.length < 160 || aehnlichkeit(r, text) >= ZWEITFASSUNG_AB;
  for (let d = -12; d <= 12; d++) {
    const z = text.slice(0, rest.length + d);
    if (z.length >= 20 && fastGleich(rest, z)) return true;
  }
  return false;
}

/**
 * Copilot liefert manche Antworten zweimal hintereinander (A + A); dann nur einmal übernehmen. Die Zweitfassung kann
 * sich am Ende leicht unterscheiden (z. B. eine korrigierte Adresse), deshalb gilt sie als Doppel, wenn sie fast gleich
 * ist, und die spätere Fassung bleibt stehen.
 */
export function entdoppeln(text: string): string {
  const t = text.trim();
  // Neubeginn: Der Anfang der Antwort (40 Zeichen) steht später noch einmal, und der Teil ab dort ist eine ganze Antwort
  // (halb bis doppelt so lang wie der Teil davor): Copilot hat eine überarbeitete Fassung angehängt, sie gilt
  const kopf = t.slice(0, 40);
  if (kopf.length === 40) {
    const p = t.indexOf(kopf, Math.max(40, Math.floor(t.length * 0.25)));
    if (p > 0) {
      const a = t.slice(0, p).trim().replace(/(?:\n\s*[-*_]{3,}\s*)+$/, ""), b = t.slice(p).trim();
      // Zwei verschiedene Abschnitte können gleich beginnen: Nur eine Fassung, die dem ersten Teil auch sonst ähnelt, ersetzt ihn
      if (b.length >= a.length * 0.5 && b.length <= a.length * 2 && aehnlichkeit(a, b) >= ZWEITFASSUNG_AB) return b;
    }
  }
  const mitte = Math.floor(t.length / 2);
  for (let k = mitte - 12; k <= mitte + 12; k++) {
    if (k < 20 || k > t.length) continue;
    // Trennzeichen („---“) zwischen den Fassungen gehören zu keiner von beiden
    const a = t.slice(0, k).trim().replace(/(?:\n\s*[-*_]{3,}\s*)+$/, ""), b = t.slice(k).trim().replace(/^(?:[-*_]{3,}\s*\n\s*)+/, "");
    if (a.length >= 20 && b.length >= 20 && fastGleich(a, b)) return b;
  }
  return t;
}

// Gesprächs-Vorrat: spart den ersten Graph-Aufruf (ca. 0,3–1 s) bei jeder Anfrage. Gehört der Person, mit deren
// Anmeldung er angelegt wurde (wer): Im Hub-Dienst nutzen alle Personen einen Prozess, ein fremdes Gespräch darf
// keiner bekommen. Ohne bekannte Person gibt es keinen Vorrat.
let vorrat: { id: Promise<string | null>; zeit: number; wer: string } | null = null;
export function vorratAuffuellen(token: string, wer: string | null) {
  if (!wer) { vorrat = null; return; }
  const id = anfrage(GRAPH, {}, token, undefined, json).then((c) => (c as { id?: string }).id ?? null, () => null);
  vorrat = { id, zeit: Date.now(), wer };
}
/**
 * Nimmt das vorab angelegte Gespräch der Person, falls es frisch ist, und leert den Vorrat sofort (vor jedem await): Zwei Anfragen
 * gleichzeitig dürfen nicht dasselbe Gespräch bekommen.
 */
export function vorratEntnehmen(wer: string | null): Promise<string | null> | null {
  if (!vorrat || !wer || vorrat.wer !== wer || Date.now() - vorrat.zeit >= VORRAT_MS) return null;
  const id = vorrat.id;
  vorrat = null;
  return id;
}
/**
 * Fällt der Stream aus, gilt das nur für diese Anfrage: ein 400 liegt an der Anfrage, ein 404 an einem abgelaufenen Gespräch.
 * Dauerhaft auf /chat (ohne Live-Anzeige) geht es nur, wenn der Zugang das Streaming nicht kennt: 405/501, oder 404 schon bei einem
 * frisch angelegten Gespräch.
 */
export const streamingDauerhaftAus = (status: number, frischesGespraech: boolean): boolean => status === 405 || status === 501 || (status === 404 && frischesGespraech);
async function neuesGespraech(token: string, signal?: AbortSignal): Promise<string> {
  const c = (await anfrage(GRAPH, {}, token, signal, json)) as { id?: string };
  if (!c.id) throw new Error("Copilot hat keine Unterhaltung angelegt.");
  return c.id;
}

/** Länge des gemeinsamen Anfangs zweier Texte */
export function gemeinsamerAnfang(a: string, b: string): number {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a.charCodeAt(i) === b.charCodeAt(i)) i++;
  return i;
}

/**
 * Liest die SSE-Antwort von chatOverStream (exportiert für Tests); kommt die Antwort als Ganzes oder in Stücken, wird beides zusammengesetzt.
 * ausgabe.roh: die letzte vollständige Rohnachricht, für den Aufrufer selbst (im Hub-Dienst nie über die gemeinsame
 * Variable letzteRohantwort, die gleichzeitige Aufrufe anderer Personen überschreiben).
 */
export async function streamLesen(res: Response, frage: string, onTeil: (t: string) => void, start: number, messung: Partial<Messung>, wach: () => void = () => {}, ausgabe?: { roh: string }, fertig?: FertigPruefung): Promise<string> {
  if (!res.body || !/event-stream/i.test(res.headers.get("content-type") ?? "")) {
    const roh = await res.text();
    letzteRohantwort = roh;
    if (ausgabe) ausgabe.roh = roh;
    return letzterText(roh ? JSON.parse(roh) : {}, frage);
  }
  const leser = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let puffer = "", text = "", roh = "";
  let fertigTimer: ReturnType<typeof setTimeout> | undefined;
  let fertigWert: string | null | undefined;
  // Diagnose: nur Zeitpunkte und Zähler, nie Inhalte (die Vergleichswerte bleiben im Speicher dieser Funktion)
  const sse: SseMessung = { ereignisse: 0, textLetzte: null, quelleTextErste: null, quelleTextLetzte: null, pause: 0, aenderungen: 0, pauseBei: 0, zeichen: 0, pauseEreignisse: 0, pauseStrom: 0, abbruchEigen: false, quelleLetzte: null, quellenErste: null, ende: null, nachText: 0, turnWechsel: 0, nameWechsel: 0, zustandWechsel: 0, turn: null, turnZeit: null, nameZeit: null, letztesEreignis: null };
  messung.sse = sse;
  const sseJetzt = () => performance.now() - start;
  let vorTurn: unknown, vorName: unknown, vorZustand: unknown, ersterStand = true, vorQuellen = "0:2", vorQuellenText = "";
  const sseEreignis = (o: unknown) => {
    const c = (o && typeof o === "object" ? o : {}) as { turnCount?: unknown; displayName?: unknown; state?: unknown; attributions?: unknown; messages?: unknown };
    sse.ereignisse++; sse.nachText++;
    sse.letztesEreignis = sseJetzt();
    if (!ersterStand) { if (c.turnCount !== vorTurn) { sse.turnWechsel++; sse.turnZeit = sse.letztesEreignis; } if (c.displayName !== vorName) { sse.nameWechsel++; sse.nameZeit = sse.letztesEreignis; } if (c.state !== vorZustand) sse.zustandWechsel++; }
    ersterStand = false; vorTurn = c.turnCount; vorName = c.displayName; vorZustand = c.state;
    if (typeof c.turnCount === "number") sse.turn = c.turnCount;
    const attr: unknown[] = [...(Array.isArray(c.attributions) ? c.attributions : []), ...(Array.isArray(c.messages) ? c.messages : []).flatMap((m: { attributions?: unknown }) => (Array.isArray(m?.attributions) ? m.attributions : []))];
    const sig = `${attr.length}:${JSON.stringify(attr).length}`;
    if (sig !== vorQuellen) { vorQuellen = sig; sse.quelleLetzte = sseJetzt(); if (attr.length && sse.quellenErste === null) sse.quellenErste = sse.quelleLetzte; }
  };
  /** Erste Fassung, sobald Copilot eine Zweitfassung anhängt: weitere Momentaufnahmen enthalten beide, gezeigt wird die zweite */
  let erste = "";
  // gelesene Zeichen im Strom (gesamt, vor dem aktuellen Stück, bei der letzten Textänderung) und Ereignisse bei der letzten Textänderung
  let gelesen = 0, gelesenVor = 0, gelesenBeiText = 0, ereignisseBeiText = 0;
  const ereignis = (block: string) => {
    const daten = block.split(/\r?\n/).filter((z) => z.startsWith("data:")).map((z) => z.slice(5).trimStart()).join("\n");
    if (!daten || daten === "[DONE]") return;
    roh = daten;
    let t = "";
    try { const o = JSON.parse(daten); try { sseEreignis(o); } catch { /* die Diagnose darf die Antwort nie stören */ } t = letzterText(o, frage); } catch { return; }
    if (!t) return;
    if (erste && t.startsWith(erste)) t = t.slice(erste.length).replace(/^\s+/, "").replace(/^(?:[-*_]{3,}\s*)+/, "");
    const vorher = text;
    // Jedes Ereignis trägt den ganzen bisherigen Text der Antwort (Copilot schickt Momentaufnahmen der Nachricht,
    // nie einzelne Stücke) und ersetzt den alten Stand. Copilot schreibt den bisherigen Text dabei auch um, z. B. eine
    // Personen-Markierung „<Person>…“ zum Link oder eine Quellenzeile, sobald die Adresse vollständig ist; darum wird
    // nie angehängt, sonst verdoppelt sich die Antwort mit jedem Ereignis.
    if (!text || t.startsWith(text)) {
      // Copilot hängt manche Antworten ein zweites Mal an (A + A): Ein Rest, der mit dem Anfang des bisherigen Texts
      // übereinstimmt, wird nicht angezeigt, sonst flackert die Antwort doppelt, bis entdoppeln() am Ende greift
      let rest = t.slice(text.length).replace(/^\s+/, "");
      // Vor der Zweitfassung stehen manchmal noch Trennzeichen („---“, „***“): den Anfang des Texts darin suchen
      const anfang = text.length >= 40 ? rest.indexOf(text.slice(0, 25)) : -1;
      if (anfang > 0 && anfang <= 12) rest = rest.slice(anfang);
      if (text.length >= 40 && rest.length >= 20 && zweitfassung(text, rest)) {
        // Zweitfassung wächst noch: nichts anzeigen; ist sie (fast) vollständig, gilt die spätere Fassung
        if (rest.length >= text.length - 12) { erste = t.slice(0, t.length - rest.length); text = rest; }
      } else text = t;
    }
    else if (text.startsWith(t)) { /* kürzer als bekannt: nichts Neues */ }
    else text = t;   // umgeschriebener Gesamttext
    if (text === vorher) return;
    const jetzt = sseJetzt();
    if (sse.textLetzte !== null && jetzt - sse.textLetzte > sse.pause) {
      sse.pause = jetzt - sse.textLetzte; sse.pauseBei = vorher.length;
      sse.pauseEreignisse = Math.max(0, sse.ereignisse - 1 - ereignisseBeiText); sse.pauseStrom = Math.max(0, gelesenVor - gelesenBeiText);
    }
    sse.zeichen = text.length;
    gelesenBeiText = gelesen; ereignisseBeiText = sse.ereignisse;
    sse.textLetzte = jetzt; sse.nachText = 0; sse.aenderungen++;
    const qt = quellenBlock(text)?.quellen ?? "";
    if (qt && sse.quelleTextErste === null) sse.quelleTextErste = jetzt;
    if (qt !== vorQuellenText) { vorQuellenText = qt; sse.quelleTextLetzte = jetzt; }
    messung.ersteZeichen ??= performance.now() - start;
    const gezeigt = wiederholungenEntfernen(text);
    onTeil(gezeigt);
    if (fertig) {
      const wert = fertig.pruefen(gezeigt) ? (fertig.vergleich?.(gezeigt) ?? null) : undefined;
      // Ruhe neu beginnen, außer der Vergleichswert ist derselbe wie beim laufenden Zeitgeber
      if (wert === undefined || !fertig.vergleich || wert !== fertigWert || fertigTimer === undefined) {
        clearTimeout(fertigTimer);
        fertigWert = wert;
        fertigTimer = wert !== undefined ? setTimeout(() => { sse.abbruchEigen = true; void leser.cancel().catch(() => {}); }, fertig.ruheMs) : undefined;
      }
    }
  };
  try {
    for (;;) {
      const { done, value } = await leser.read();
      if (value) { puffer += value; gelesenVor = gelesen; gelesen += value.length; wach(); }
      const bloecke = puffer.split(/\r?\n\r?\n/);
      puffer = done ? "" : bloecke.pop() ?? "";
      bloecke.forEach(ereignis);
      if (done) break;
    }
  } finally {
    sse.ende = sseJetzt();
    clearTimeout(fertigTimer);
  }
  letzteRohantwort = roh;
  if (ausgabe) ausgabe.roh = roh;
  return text;
}

let streamingAus = false;

/** Ein weitergeführtes Gespräch ist bei Copilot verfallen: der Aufrufer muss mit vollem Kontext neu beginnen */
export class GespraechVerfallen extends Error { constructor() { super("Das Copilot-Gespräch ist abgelaufen."); } }

export async function copilotFragen(frage: string, opts: {
  web?: boolean; dateien?: string[]; signal?: AbortSignal; onTeil?: (text: string) => void;
  /** Vorhandenes Gespräch weiterführen (Chat): Copilot kennt dann den Verlauf, die Nachricht bleibt kurz */
  gespraech?: string;
  /** Meldet die ID des genutzten Gesprächs, damit ein Chat es weiterführen kann */
  onGespraech?: (id: string) => void;
  /**
   * Antwort soll JSON sein (Lernschicht): den unveränderten Text der letzten vollständigen Nachricht liefern, ohne das
   * Zusammensetzen und Entdoppeln für Fließtext. Das hielt gleich gebaute JSON-Einträge für eine Zweitfassung und
   * schnitt den Anfang ab („{“ und „[“ fehlten).
   */
  json?: boolean;
  /** Antwort früh abschließen, sobald sie vollständig ist und sich nichts mehr tut (Chat mit Karten) */
  fertig?: FertigPruefung;
} = {}): Promise<string> {
  const t0 = performance.now();
  const messung: Partial<Messung> = { ersteZeichen: null, ausVorrat: false };
  const token = await graphToken();
  const wer = await nutzerKennung();
  messung.anmeldung = performance.now() - t0;

  const t1 = performance.now();
  let id: string | null = opts.gespraech ?? null;
  // Nur den eigenen Vorrat nehmen (im Hub-Dienst kann er von einer anderen Person stammen)
  const reserviert = id ? null : vorratEntnehmen(wer);
  if (reserviert) { id = await reserviert; messung.ausVorrat = !!id; }
  if (!opts.gespraech) vorrat = null;
  id ??= await neuesGespraech(token, opts.signal);
  messung.gespraech = performance.now() - t1;
  // Nächstes Gespräch schon anlegen, während Copilot an dieser Antwort arbeitet
  if (!opts.gespraech) vorratAuffuellen(token, wer);

  const body = {
    message: { text: frage },
    locationHint: { timeZone: "Europe/Berlin" },
    contextualResources: {
      ...(opts.dateien?.length ? { files: opts.dateien.map((uri) => ({ uri })) } : {}),
      webContext: { isWebEnabled: !!opts.web },
    },
  };
  let t2 = performance.now();
  // Bleibt das erste Zeichen aus, hängt Copilot: der Aufruf bricht nach ersteZeichenMs ab (ErstesZeichenAus)
  const ersteFrist = { ms: KI_CONFIG.ersteZeichenMs, da: () => messung.ersteZeichen != null };
  const ausgabe = { roh: "" };
  const senden = async (gespraech: string): Promise<string> => {
    const url = `${GRAPH}/${encodeURIComponent(gespraech)}`;
    // Immer gestreamt, auch ohne Live-Anzeige: Dann bricht nur Stillstand ab, nie eine Antwort, die noch entsteht
    if (!streamingAus) {
      try {
        messung.gestreamt = true;
        return await anfrage(`${url}/chatOverStream`, body, token, opts.signal, (res, wach) => streamLesen(res, frage, opts.onTeil ?? (() => {}), t2, messung, wach, ausgabe, opts.fertig), "text/event-stream", KI_CONFIG.timeoutMs, ersteFrist);
      } catch (e) {
        // Diese Anfrage geht über /chat; dauerhaft nur, wenn der Zugang das Streaming nicht kennt (nicht bei abgelaufenem Gespräch oder 400)
        if (!(e instanceof GraphFehler) || ![400, 404, 405, 501].includes(e.status)) throw e;
        if (streamingDauerhaftAus(e.status, !opts.gespraech && !messung.ausVorrat)) streamingAus = true;
      }
    }
    messung.gestreamt = false;
    // Ohne Streaming kommt die Antwort am Stück: lange Antworten (Berichte, Prüfseiten) brauchen mehr Zeit
    const antwort = await anfrage(`${url}/chat`, body, token, opts.signal, json, "application/json", KI_CONFIG.timeoutMsAmStueck);
    letzteRohantwort = JSON.stringify(antwort, null, 2);
    ausgabe.roh = JSON.stringify(antwort);
    return letzterText(antwort, frage);
  };
  let text: string;
  try {
    text = await senden(id);
    opts.onGespraech?.(id);
  } catch (e) {
    // Copilot hängt (kein erstes Zeichen): einmal in einem frischen Gespräch neu fragen. Im weitergeführten Chat-Gespräch
    // geht das nur mit vollem Verlauf: das übernimmt der Chat (GespraechVerfallen), wie bei einem verfallenen Gespräch.
    const haengt = e instanceof ErstesZeichenAus;
    if (haengt) {
      console.warn(`[KI-Hub] Copilot: nach ${Math.round(KI_CONFIG.ersteZeichenMs / 1000)} s kein erstes Zeichen, neuer Versuch in einem frischen Gespräch`);
      if (opts.gespraech) throw new GespraechVerfallen();
    } else {
      // Ein weitergeführtes Gespräch ist verfallen: Der Chat muss mit vollem Verlauf neu beginnen
      if (opts.gespraech && e instanceof GraphFehler && e.status === 404) throw new GespraechVerfallen();
      // Ein vorab angelegtes Gespräch kann verfallen sein: einmal mit einem frischen wiederholen
      if (!(messung.ausVorrat && e instanceof GraphFehler && e.status === 404)) throw e;
    }
    const neu = await neuesGespraech(token, opts.signal);
    if (haengt) { messung.ausVorrat = false; messung.ersteZeichen = null; t2 = performance.now(); }
    text = await senden(neu);
    opts.onGespraech?.(neu);
  }
  messung.antwort = performance.now() - t2;
  letzteMessung = messung as Messung;
  console.info("[KI-Hub] Copilot", Object.fromEntries(Object.entries(messung).map(([k, v]) => [k, typeof v === "number" ? `${(v / 1000).toFixed(1)} s` : v])));
  if (opts.json) {
    // JSON: unverändert aus der letzten vollständigen Rohnachricht, alle Teile in ihrer Reihenfolge
    try { const roh = alleTexte(JSON.parse(ausgabe.roh), frage); if (roh.trim()) text = roh; } catch { /* keine Rohnachricht: Text wie empfangen */ }
  } else text = wiederholungenEntfernen(entdoppeln(text));
  if (!text) throw new Error("Copilot hat keinen Text geliefert.");
  return text;
}

/**
 * Beim Seitenstart im Hintergrund: still anmelden (ohne Fenster) und schon ein Gespräch anlegen,
 * damit die erste Anfrage ohne Wartezeit startet. Gibt zurück, ob die stille Anmeldung geklappt hat.
 */
export async function copilotVorwaermen(): Promise<boolean> {
  const token = await graphTokenStill();
  if (!token) return false;
  const wer = await nutzerKennung();
  if (!vorrat || vorrat.wer !== wer || Date.now() - vorrat.zeit >= VORRAT_MS) vorratAuffuellen(token, wer);
  return true;
}

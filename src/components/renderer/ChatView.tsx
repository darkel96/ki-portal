import { memo, useEffect, useMemo, useRef, useState, type ChangeEvent, type ClipboardEvent, type CSSProperties, type DragEvent, type KeyboardEvent } from "react";
import { Copy, FileText, Mic, Paperclip, RefreshCw, Send, Square, ThumbsDown, ThumbsUp, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import type { App, Block } from "@/lib/schema";
import { fill } from "@/lib/model";
import { GespraechVerfallen, KiSimulation, kiFragen, kiModus, kiSenden } from "@/lib/ki";
import type { FertigPruefung } from "@/lib/ki/copilot";
import { OHNE_ADRESSE, anfrageVorbereiten, kontext, wissenVorab } from "@/lib/runner";
import { markdown } from "@/lib/markdown";
import { linksBenennen, quellenVerlinken, verweiseAufloesen, type DokLink } from "@/lib/verweise";
import type { WissenAuszug } from "@/lib/request";
import { diagrammeZeichnen } from "@/lib/diagramm";
import { ohneQuelle, vorschlagAnlegen, type Bewertung } from "@/lib/lernen";
import { rueckmeldungSpeichern, vorschlagEinreichen } from "@/lib/lernenBrowser";
import { faqFolgefragen, faqTreffer } from "@/lib/faq";
import { DateiKnoepfe } from "./OutputView";
import { slug } from "@/lib/model";
import { FILE_ACCEPT, UnsupportedFormatError, loadImage, readFileInfo } from "@/lib/files";
import { diktatKorrigieren, fachbegriffe } from "@/lib/diktat";
import { linkQuellen } from "@/lib/links";
import { NACHSCHLAGEN, NACHSCHLAGEN_REGEL, nachschlagenAus } from "@/lib/nachschlagen";
import { aehnlichkeit, letzteMessung } from "@/lib/ki/copilot";
import { messungMelden } from "@/lib/dienst";
import { glaetterNeu } from "@/lib/glaetter";
import { diagrammTeile } from "@/lib/diagrammquelle";
import { abschnitte } from "@/lib/abschnitte";
import { RUECKFRAGEN_ERINNERUNG, rueckfragenRegel, ohneRueckfragenZeilen, rueckfragenAus, rueckfragenKommen, rueckfragenStand, type Rueckfrage } from "@/lib/rueckfragen";
import { RueckfrageKarte } from "./RueckfrageKarte";
import { feinjustierungErinnerung } from "@/lib/agentenlogik";
import { brauchtBibliothek, mitBibliotheksAgenten } from "@/lib/agenten";
import { freiFlach, kartenFlach, sseFlach, zeitenText, type Zeiten } from "@/lib/zeiten";
import { antwortStand, FOLGEFRAGEN_ENTFALLEN, FOLGEFRAGEN_REGEL, FOLGEFRAGEN_START, QUELLEN_REGEL, folgefragenAnfrage, folgefragenAus, folgefragenKarten, folgefragenKommen, folgefragenStand, folgenAnfrageFertig, folgenZeileFertig, KARTEN, START_KARTEN, ohneFolgefragenZeile, ohneQuellenblock, quellenBlock } from "@/lib/folgefragen";

import { useRun } from "./runContext";
import type { Mode } from "./BlockContent";

/** Anhang zu einer Frage: Dokument (als Text gelesen) oder Bild (Daten-URL) */
type Anhang = { id: string; name: string; art: "dokument" | "bild"; text?: string; daten?: string };
/** Frage, die während des Abschlusses einer Antwort abgeschickt wurde; sie geht nach dem echten Ende raus */
type Vorgemerkt = { text: string; anhaenge: Anhang[]; diktiert: boolean; ab: number };
type Nachricht = { von: "mensch" | "experte"; text: string; simulation?: string; fehler?: boolean; anhaenge?: Anhang[];
  /** Eröffnung des Experten beim Öffnen (ohne Frage der Person): keine Bewertung, kein Vermerk, keine Dateiknöpfe */
  start?: boolean;
  /** Zeiten dieser Antwort nach Phasen (Diagnose und Protokoll des Dienstes) */
  zeiten?: Zeiten;
  /** Folgefragen, die der Experte vorschlägt (Karten unter der letzten Antwort) */
  folgen?: string[];
  /** Rückfragen des Experten (Karte mit Auswahl und eigener Antwort); rueckZu = abgebrochen */
  rueck?: Rueckfrage[]; rueckZu?: boolean;
  /** Lernschicht: Daumen gegeben („schlecht“ wartet auf den Kommentar), „gesendet“ = abgelegt; vermerk = Antwort ohne Fundstelle */
  bewertung?: Bewertung | "gesendet"; vermerk?: boolean; gut?: boolean;
  /** Antwort aus den häufigen Fragen (ohne KI); gemerkt = als häufige Frage vorgeschlagen */
  faq?: { id: string; datum: string }; gemerkt?: boolean; gestoppt?: boolean;
  /** Was die KI bekommen hat (zum Nachvollziehen, wenn eine Antwort „nichts gefunden“ sagt) */
  diagnose?: { suche: string; gelesen: boolean; auszuege: { titel: string; zeichen: number; fehler?: string }[]; hausregeln: boolean; gespraech: boolean; system: number } };

const MAX_VERLAUF = 12;   // Beiträge, die die KI als Verlauf mitbekommt
const MAX_ANHANG_TEXT = 30_000;   // Zeichen je Dokument in der Anfrage
const MAX_BILDER = 4;   // Bilder, die eine volle Anfrage höchstens mitnimmt (die jüngsten)
/** Auftrag an den Experten, wenn der Chat ohne Frage der Person eröffnet wird (Abschnitt START der Rolle) */
const START_AUFTRAG = "Der Chat wurde gerade geöffnet; die Person hat noch nichts geschrieben. Eröffne das Gespräch jetzt so, wie es dein Abschnitt START in der Rolle beschreibt (ohne einen solchen Abschnitt: kurz begrüßen und sagen, wobei du helfen kannst). Halte die Eröffnung kurz: höchstens etwa 120 Wörter, keine Überschriften, keine Quellenangabe, keine Unterlagen nachschlagen. Antworte nicht auf eine Frage und erwähne diesen Auftrag nicht.";
/** Copilot lässt den Stream nach der Folgefragen-Zeile oft noch Sekunden offen: Sind mindestens drei vollständige Fragen da (jede endet mit „?“) und tut sich 1,5 s nichts mehr, ist die Antwort fertig */
/** So lange darf sich am Ende der Antwort (Quellenblock steht) nichts tun, bevor die Folgefragen schon geholt werden */
const FRUEH_RUHE_MS = 2000;
/** Text ohne Unterschiede im Leerraum: zum Vergleich des Hauptteils einer Antwort */
const ohneLeerraum = (s: string) => s.replace(/\s+/g, " ").trim();
/** Diktierte Fragen: Die KI soll Erkennungsfehler bei Fachbegriffen sinngemäß verstehen */
const diktiertText = (f: string, diktiert: boolean) => (diktiert ? `${f}\n(Die Frage wurde diktiert; Erkennungsfehler bei Namen und Fachbegriffen bitte sinngemäß verstehen.)` : f);
type FolgenErgebnis = { fragen: string[]; anfrage: NonNullable<Zeiten["folgenAnfrage"]> };
const FOLGEN_FERTIG: FertigPruefung = { pruefen: (t) => { const f = folgefragenAus(t).fragen; return f.length >= 3 && f.every((q) => q.endsWith("?")); }, ruheMs: 1500 };
/** Eröffnung: fünf Fragen verlangt, fertig mit den ersten vier und 0,8 s Ruhe; die wachsende fünfte setzt die Ruhe nicht zurück */
const FOLGEN_START_FERTIG: FertigPruefung = folgenZeileFertig(START_KARTEN, 800);
const MAX_NACHSCHLAGEN = 2;   // weitere Suchdurchläufe je Frage, wenn die Auszüge auf andere Dokumente verweisen

const CHAT_ACCEPT = `${FILE_ACCEPT},image/*`;
/** Fragen, bei denen die Antwort als Word-Datei angeboten wird */
const DOKUMENT_FRAGE = /\b(dokument|word|pdf|datei|checkliste|projektplan|protokoll|bericht|vorlage|konzept|leitfaden)\b/i;

/** Anhänge als Text für die Anfrage: Dokumente mit Inhalt, Bilder als Hinweis (sie liegen der Anfrage bei) */
function anhangText(a: Anhang[]): string {
  return a.map((x) => x.art === "bild"
    ? `Anhang „${x.name}“ (Bild der fragenden Person, liegt dieser Anfrage bei)`
    : `Anhang „${x.name}“ (Dokument der fragenden Person):\n${(x.text ?? "").slice(0, MAX_ANHANG_TEXT)}`).join("\n\n");
}

/** Antworttext als Markdown; unveränderte Nachrichten werden beim Mitschreiben der letzten nicht neu berechnet */
const Md = memo(function Md({ text }: { text: string }) { return <div className="o-body" dangerouslySetInnerHTML={{ __html: markdown(text) }} />; });
/**
 * Antwort, die gerade geschrieben wird: in Abschnitte geteilt, damit pro Takt nur der letzte neu berechnet wird
 * (sonst wächst die Arbeit mit der Länge der Antwort). Die Abschnitte tragen `display: contents` und verhalten sich
 * im Layout wie ein einziger Text.
 */
const Teil = memo(function Teil({ text }: { text: string }) { return <div className="o-teil" dangerouslySetInnerHTML={{ __html: markdown(text) }} />; });
const MdStrom = ({ text }: { text: string }) => <div className="o-body">{abschnitte(text).map((t, k) => <Teil key={k} text={t} />)}</div>;
/** Aufträge der Knöpfe unter der Antwort */
const KUERZER = "Bitte kürzer: nur die wichtigsten Punkte, mit Quelle.";
const AUSFUEHRLICHER = "Bitte ausführlicher: mit Hintergrund und Details, mit Quelle.";

/** Browser-Spracherkennung (Chrome, Edge), falls vorhanden */
type Erkennung = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
function erkennungAnlegen(): Erkennung | null {
  const w = window as unknown as { SpeechRecognition?: new () => Erkennung; webkitSpeechRecognition?: new () => Erkennung };
  const K = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return K ? new K() : null;
}
/** Löst beim Abbruch sofort aus, auch wenn der laufende Vorgang (Anmeldefenster, Upload) das Signal nicht kennt */
function abbrechbar<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new DOMException("abgebrochen", "AbortError"));
  return new Promise<T>((ok, nein) => {
    const stop = () => nein(new DOMException("abgebrochen", "AbortError"));
    signal.addEventListener("abort", stop, { once: true });
    p.then(ok, nein).finally(() => signal.removeEventListener("abort", stop));
  });
}
const diktatMoeglich = () => { const w = window as unknown as Record<string, unknown>; return !!(w.SpeechRecognition ?? w.webkitSpeechRecognition); };

/**
 * Interaktiver Chat mit einem KI-Schritt als Fachexperte. Die erste Frage geht mit Rolle, Wissen und Quellen-Auszügen
 * an die KI; die Antwort wächst sichtbar mit. Bei Copilot wird dasselbe Gespräch weitergeführt: Folgefragen sind dann
 * kurz (nur Frage und frische Auszüge), weil Copilot den Verlauf schon kennt. Ohne weitergeführtes Gespräch (eigener
 * Schlüssel, Simulation, verfallenes Gespräch) bekommt jede Anfrage den Verlauf als Text mit. Der Verlauf bleibt im
 * Fenster, bis die Person ihn löscht oder die App verlässt.
 */
export function ChatView({ app: appGespeichert, b, mode }: { app: App; b: Extract<Block, { type: "chat" }>; mode: Mode }) {
  const run = useRun();
  // Ist ein Agent aus der Bibliothek verknüpft, gilt seine aktuelle Rolle samt Feinjustierung, nicht die in der App gespeicherte Kopie
  const [live, setLive] = useState<{ von: App; app: App } | null>(null);
  useEffect(() => {
    let weg = false;
    void mitBibliotheksAgenten(appGespeichert).then((a) => { if (!weg) setLive({ von: appGespeichert, app: a }); });
    return () => { weg = true; };
  }, [appGespeichert]);
  const bereit = !brauchtBibliothek(appGespeichert) || live?.von === appGespeichert;
  const app = live?.von === appGespeichert ? live.app : appGespeichert;
  const step = app.steps.find((s) => s.id === b.props.quelle);
  const [verlauf, setVerlauf] = useState<Nachricht[]>([]);
  const [frage, setFrage] = useState("");
  const [anhaenge, setAnhaenge] = useState<Anhang[]>([]);   // für die nächste Frage
  const [liest, setLiest] = useState(0);   // Anhänge, die gerade gelesen werden
  const [laeuft, setLaeuft] = useState(false);
  const [stand, setStand] = useState("");
  const [kommt, setKommt] = useState<"rueck" | "folgen" | null>(null);   // der Text ist fertig, die Karten-Zeile (Rück- oder Folgefragen) wird noch geschrieben
  const [hoert, setHoert] = useState(false);
  // Frühe Freigabe: Die Antwort steht inhaltlich (Quellenblock begonnen, Hauptteil 2 s unverändert), Copilot schließt nur noch ab.
  // Die Eingabe ist dann frei; eine abgeschickte Frage wird vorgemerkt und geht erst nach dem echten Ende raus (der Strom läuft weiter).
  const [frei, setFrei] = useState<"" | "fertig" | "ergaenzt" | "karten">("");   // karten: die Vorschläge der Karten-Zeile stehen schon
  const [vorgemerkt, setVorgemerktState] = useState<Vorgemerkt | null>(null);
  const vormerk = useRef<Vorgemerkt | null>(null);
  const setVorgemerkt = (v: Vorgemerkt | null) => { vormerk.current = v; setVorgemerktState(v); };
  const nachEnde = useRef(false);   // die Antwort ist regulär fertig: die vorgemerkte Frage jetzt senden
  const freiNutzung = useRef({ eingabe: false, vorgemerkt: false, zurueck: false });   // Diagnose: nur Ja/Nein
  const ctl = useRef<AbortController | null>(null);
  const folgenCtl = useRef<AbortController | null>(null);   // eigene Anfrage für die Folgefragen nach einer fertigen Antwort
  const [folgenLaedt, setFolgenLaedt] = useState(false);
  /** Bricht die Folgefragen-Anfrage ab (neue Frage, Neu beginnen, Verlassen): zu spät kommende Karten gehören nicht mehr zur Antwort */
  const folgenStopp = () => { folgenCtl.current?.abort(); folgenCtl.current = null; setFolgenLaedt(false); };
  /** Vorgemerkte Frage zurück ins Eingabefeld (vor das, was inzwischen getippt wurde), sie geht nicht raus */
  const vorgemerktZurueck = () => {
    const v = vormerk.current;
    if (!v) return;
    setVorgemerkt(null);
    setFrage((alt) => (alt.trim() ? `${v.text}\n${alt}` : v.text));
    setAnhaenge((a) => [...v.anhaenge, ...a]);
  };
  const zurueckziehen = () => { freiNutzung.current.zurueck = true; vorgemerktZurueck(); eingabe.current?.focus(); };
  const gespraech = useRef<string | null>(null);   // weitergeführtes Copilot-Gespräch
  const linkverzeichnis = useRef<DokLink[]>([]);   // Dokumente mit Adresse aus allen Auszügen des Gesprächs (Quellennamen ohne Link verlinken)
  const gesendet = useRef<Anhang[]>([]);   // alle Anhänge des Gesprächs (für eine volle Anfrage ohne Gespräch)
  const erkennung = useRef<Erkennung | null>(null);
  const diktiert = useRef(false);   // die nächste Frage kam (auch) aus dem Diktat
  const begriffe = useMemo(() => fachbegriffe(app), [app]);
  const liste = useRef<HTMLDivElement>(null);
  const eingabe = useRef<HTMLTextAreaElement>(null);
  const dateiwahl = useRef<HTMLInputElement>(null);

  // Nach unten folgen, solange die Person unten liest; bei einer neuen Frage immer
  const unten = useRef(true);
  // Das Mitfahren ist weich: eine gedämpfte Feder zieht die Ansicht zum Ende. Anders als „jedes Bild ein Stück näher“ hat sie
  // eine stetige Geschwindigkeit – sie setzt nicht schlagartig an, wenn eine neue Zeile dazukommt, und bremst sanft ab.
  const fahrt = useRef(0);
  const tempo = useRef(0);   // aktuelle Geschwindigkeit in px/s
  const fahrtStop = () => { if (fahrt.current) { cancelAnimationFrame(fahrt.current); fahrt.current = 0; } tempo.current = 0; };
  const amEnde = () => { if (fahrt.current) return; const l = liste.current; if (l) unten.current = l.scrollHeight - l.scrollTop - l.clientHeight < 80; };
  const mitfahren = () => {
    if (fahrt.current) return;
    const kleinereBewegung = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let vorher = performance.now();
    let pos = liste.current?.scrollTop ?? 0;   // eigene Position mit Nachkommastellen (scrollTop rundet je nach Bildschirm)
    const bild = (jetzt: number) => {
      const l = liste.current;
      if (!l || !unten.current) { fahrt.current = 0; tempo.current = 0; return; }
      const dt = Math.min(0.064, (jetzt - vorher) / 1000); vorher = jetzt;
      const ziel = l.scrollHeight - l.clientHeight;
      if (kleinereBewegung) { l.scrollTop = ziel; fahrt.current = 0; return; }
      // gedämpfte Feder (kritisch gedämpft, Glättungszeit 0,45 s)
      const om = 2 / 0.45, x = om * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
      const diff = pos - ziel, tmp = (tempo.current + om * diff) * dt;
      tempo.current = (tempo.current - om * tmp) * e;
      pos = ziel + (diff + tmp) * e;
      if (Math.abs(ziel - pos) < 0.4 && Math.abs(tempo.current) < 4) { l.scrollTop = ziel; fahrt.current = 0; tempo.current = 0; return; }
      l.scrollTop = pos;
      fahrt.current = requestAnimationFrame(bild);
    };
    fahrt.current = requestAnimationFrame(bild);
  };
  useEffect(() => {
    const l = liste.current;
    if (!l || !(unten.current || verlauf[verlauf.length - 1]?.von === "mensch")) return;
    unten.current = true;
    mitfahren();
  }, [verlauf, laeuft]);
  useEffect(() => () => { fahrtStop(); ctl.current?.abort(); folgenCtl.current?.abort(); erkennung.current?.abort(); }, []);
  // Eröffnung beim Öffnen (Timer, damit der doppelte Aufruf der Entwicklungsansicht nur einmal startet)
  const eroeffnet = useRef(false);
  useEffect(() => {
    if (!b.props.autostart || mode === "edit" || !step || !run || !bereit || eroeffnet.current) return;
    const t = window.setTimeout(() => { eroeffnet.current = true; void senden({ start: true, basis: [] }); }, 0);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b.props.autostart, mode, !!step, !!run, bereit]);

  /** Dateien anhängen: Dokumente als Text, Bilder verkleinert als Daten-URL */
  const anhaengen = async (dateien: File[]) => {
    if (!dateien.length) return;
    setLiest((n) => n + dateien.length);
    for (const f of dateien) {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      try {
        const a: Anhang = f.type.startsWith("image/")
          ? { id, name: f.name || "Bild", art: "bild", daten: await loadImage(f) }
          : { id, name: f.name, art: "dokument", text: (await readFileInfo(f)).text };
        if (a.art === "dokument" && !a.text?.trim()) toast.warning(`„${f.name}“ enthält keinen lesbaren Text.`);
        setAnhaenge((v) => [...v, a]);
      } catch (e) {
        toast.error(e instanceof UnsupportedFormatError ? `„${f.name}“ kann der Hub nicht lesen. Möglich sind Word, Excel, PDF, Text und Bilder.` : `„${f.name}“ konnte nicht gelesen werden.`);
      } finally { setLiest((n) => n - 1); }
    }
    eingabe.current?.focus();
  };
  const dateienGewaehlt = (e: ChangeEvent<HTMLInputElement>) => { void anhaengen(Array.from(e.target.files ?? [])); e.target.value = ""; };
  const eingefuegt = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const dateien = Array.from(e.clipboardData.items).filter((it) => it.kind === "file").map((it) => it.getAsFile()).filter((f): f is File => !!f);
    if (dateien.length) { e.preventDefault(); void anhaengen(dateien.map((f, i) => (f.name && f.name !== "image.png") ? f : new File([f], `Zwischenablage-${i + 1}.${(f.type.split("/")[1] || "png").replace("jpeg", "jpg")}`, { type: f.type }))); }
  };
  const abgelegt = (e: DragEvent<HTMLDivElement>) => { e.preventDefault(); if (mode !== "edit" && (!laeuft || frei)) void anhaengen(Array.from(e.dataTransfer.files)); };

  /** Diktieren über die Spracherkennung des Browsers; der erkannte Text wächst im Eingabefeld mit */
  const diktieren = () => {
    if (hoert) { erkennung.current?.stop(); return; }
    const r = erkennungAnlegen();
    if (!r) { toast.error("Dieser Browser bietet keine Spracheingabe. Chrome oder Edge nutzen."); return; }
    const basis = frage.trim() ? `${frage.trim()} ` : "";
    r.lang = "de-DE"; r.interimResults = true; r.continuous = true;
    r.onresult = (e) => {
      let text = "";
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      diktiert.current = true;
      setFrage(basis + diktatKorrigieren(text, begriffe));
    };
    r.onerror = (e) => { if (e.error !== "aborted" && e.error !== "no-speech") toast.error(e.error === "not-allowed" ? "Das Mikrofon ist für diese Seite gesperrt." : `Spracheingabe: ${e.error}`); };
    r.onend = () => { setHoert(false); erkennung.current = null; eingabe.current?.focus(); };
    erkennung.current = r;
    setHoert(true);
    r.start();
  };

  /**
   * Folgefragen nach einer fertigen Antwort: eigene, kurze Anfrage in einem frischen Gespräch (nur Frage und Antwort, keine Auszüge).
   * Der Chat ist dabei schon frei; kommt eine neue Frage, „Neu beginnen“ oder fehlt die KI, entfallen die Karten still.
   */
  const folgenAnfrage = (frageText: string, antwort: string, vorher: string[], fc: AbortController): Promise<FolgenErgebnis | null> => {
    const t0 = performance.now();
    // Wann die erste, zweite und dritte Frage vollständig da war (ms seit dem Start dieser Anfrage)
    const fragenBei: number[] = [];
    // (verwendbare Karten: vollständig, nicht schon vorgeschlagen; die Anfrage verlangt eine Frage mehr, als Karten gezeigt werden)
    const mitschreiben = (t: string) => { const n = Math.min(KARTEN, folgefragenKarten(t, vorher, true).filter((q) => q.endsWith("?")).length); while (fragenBei.length < n) fragenBei.push(performance.now() - t0); };
    return kiFragen(folgefragenAnfrage({ chat: b.props.titel, frage: frageText, antwort, vorher }), fc.signal, mitschreiben, { fertig: folgenAnfrageFertig(vorher) })
      .then((roh) => {
        if (fc.signal.aborted) return null;
        // Die Messung dieser Anfrage gleich mitnehmen: Die Hauptantwort kann sie danach überschreiben
        const m = kiModus() === "copilot" ? letzteMessung : null;
        // Strom-Zeiten zählen bei Copilot ab dem Absenden: auf den Start dieser Anfrage umrechnen (Anmeldung und Gespräch davor)
        const basis = m ? (m.anmeldung ?? 0) + (m.gespraech ?? 0) : 0;
        const s = m?.sse;
        return {
          // nach dem eigenen Ende ist die letzte Frage oft erst angefangen
          fragen: folgefragenKarten(roh, vorher, !!s?.abbruchEigen),
          anfrage: {
            gesamt: performance.now() - t0, gespraech: m?.gespraech ?? null, ersteZeichen: m?.ersteZeichen ?? null, schreiben: m ? m.antwort - (m.ersteZeichen ?? 0) : null, vorrat: !!m?.ausVorrat,
            fragenBei, pause: s ? s.pause : null, aenderungen: s ? s.aenderungen : null, ende: s?.ende != null ? s.ende + basis : null, eigenesEnde: !!s?.abbruchEigen,
          },
        };
      }, () => null);   // Fehler: ohne Karten geht der Chat normal weiter
  };
  /** frueh: die Anfrage lief schon in der Endpause der Antwort (Copilot schließt dann noch die Quellen ab); die Karten sind dann oft sofort da */
  const folgenHolen = async (frageText: string, antwort: string, vorher: string[], frueh?: { fc: AbortController; p: Promise<FolgenErgebnis | null> }) => {
    const fc = frueh?.fc ?? new AbortController();
    folgenCtl.current = fc;
    setFolgenLaedt(true);
    const t = performance.now();
    try {
      const erg = await (frueh?.p ?? folgenAnfrage(frageText, antwort, vorher, fc));
      if (fc.signal.aborted || !erg) return;
      const nach = performance.now() - t;
      setVerlauf((v) => v.map((n, i) => (i === v.length - 1 && n.von === "experte" && !n.rueck ? { ...n, folgen: erg.fragen, zeiten: n.zeiten && { ...n.zeiten, folgenNach: nach, folgenFrueh: !!frueh, folgenAnfrage: erg.anfrage } } : n)));
      messungMelden({ app: app.id, art: "karten", folgenFrueh: !!frueh, folgenNach: nach, ...kartenFlach(erg.anfrage) });
    } finally { if (folgenCtl.current === fc) { folgenCtl.current = null; setFolgenLaedt(false); } }
  };
  /**
   * Vorgemerkte Frage: Wissensquellen schon lesen, während Copilot die vorige Antwort abschließt (gemessen 2 bis 6,5 s Quellen lesen,
   * bisher erst nach dem Ende). Gleiche Eingaben wie die spätere Folgefrage im Gespräch (kurz): Suchtext aus den letzten Fragen,
   * Links der Frage als Quellen. Passt am Ende etwas nicht (anderer Weg, FAQ-Treffer, Gespräch neu), liest die Anfrage wie immer selbst.
   */
  const vorabLesen = (text: string, istDiktiert: boolean) => {
    if (!step || !run || !text || !gespraech.current) return;
    const vorher = verlauf.filter((n) => n.von === "mensch").map((n) => n.text);
    const suche = [...vorher.slice(-2), text].join(" | ");
    const chatStep = { ...step, format: "markdown" as const, quellen: [...step.quellen, ...linkQuellen(text)] };
    const ctx = { ...kontext(app, run.werte, run.files), frage: diktiertText(text, istDiktiert), verlauf: "" };
    void wissenVorab(app, chatStep, ctx, run.files, suche).catch(() => { /* dann liest die Anfrage selbst */ });
  };
  /** text/basis: beim erneuten Fragen „trotzdem die KI“ nach einer gespeicherten Antwort */
  /** vorgemerkt: die Frage war während des Abschlusses der vorigen Antwort vorgemerkt (Text und Anhänge kommen mit, das Eingabefeld bleibt, wie es ist) */
  const senden = async (opts: { ohneFaq?: boolean; text?: string; basis?: Nachricht[]; start?: boolean; anhaenge?: Anhang[]; vorgemerkt?: boolean } = {}) => {
    if (hoert) erkennung.current?.stop();
    // Die Antwort schließt nur noch ab: Frage aus dem Eingabefeld vormerken statt verwerfen (höchstens eine)
    // Auch eine Karte (Vorschlag), die schon steht, während Copilot noch abschließt, wird so vorgemerkt
    if (laeuft && frei && !opts.start && !opts.basis) {
      const ausFeld = opts.text === undefined;
      const text = ausFeld ? frage.trim() : opts.text!.trim();
      const mit = ausFeld ? anhaenge : [];
      if (vormerk.current || (ausFeld && liest) || (!text && !mit.length)) return;
      setVorgemerkt({ text, anhaenge: mit, diktiert: ausFeld && diktiert.current, ab: performance.now() });
      freiNutzung.current.vorgemerkt = true;
      vorabLesen(text, ausFeld && diktiert.current);
      if (ausFeld) { diktiert.current = false; setFrage(""); setAnhaenge([]); }
      return;
    }
    const mitAnhaengen = opts.anhaenge ?? anhaenge;
    const f = opts.start ? `${START_AUFTRAG}${b.props.folgefragen ? ` ${FOLGEFRAGEN_START}` : ""}` : (opts.text ?? frage).trim() || (mitAnhaengen.length ? "Sieh dir bitte die Anhänge an." : "");
    if (!f || !step || laeuft || liest || !run || !bereit) return;
    folgenStopp();
    const neu = opts.anhaenge ?? (opts.start || opts.text !== undefined ? [] : anhaenge);
    unten.current = true;   // eine neue Frage holt die Ansicht wieder nach unten
    const bisher = opts.basis ?? verlauf;
    // Häufige Frage mit freigegebener Antwort: sofort antworten, ohne KI (die Person kann trotzdem die KI fragen)
    const treffer = !opts.ohneFaq && !opts.start && !neu.length ? faqTreffer(step, f) : null;
    if (treffer) {
      // Gespeicherte Antworten haben keine Folgefragen von der KI: Karten aus noch offenen Vorschlägen und passenden häufigen Fragen
      const folgen = b.props.folgefragen
        ? faqFolgefragen(step, treffer.eintrag, [...bisher.filter((x) => x.von === "mensch").map((x) => x.text), f], [...bisher].reverse().find((x) => x.folgen?.length)?.folgen ?? [])
        : undefined;
      setVerlauf([...bisher, { von: "mensch", text: f, anhaenge: [] }, { von: "experte", text: treffer.eintrag.antwort, faq: { id: treffer.eintrag.id, datum: treffer.eintrag.datum }, folgen }]);
      if (!opts.vorgemerkt) setFrage("");
      diktiert.current = false;
      gespraech.current = null;   // Copilot kennt diesen Austausch nicht: die nächste Frage geht mit vollem Verlauf
      return;
    }
    // Diktierte Fragen: Die KI soll Erkennungsfehler bei Fachbegriffen sinngemäß verstehen
    const frageText = diktiertText(f, diktiert.current);
    diktiert.current = false;
    setVerlauf(opts.start ? [{ von: "experte", text: "", start: true, vermerk: false }] : [...bisher, { von: "mensch", text: f, anhaenge: neu }, { von: "experte", text: "" }]);
    if (!opts.start && !opts.vorgemerkt) { setFrage(""); setAnhaenge([]); }
    setLaeuft(true);
    setFrei("");
    nachEnde.current = false;
    freiNutzung.current = { eingabe: false, vorgemerkt: false, zurueck: false };
    const c = new AbortController();
    ctl.current = c;
    // Zeitmessung: Klick bis erstes Wort, Vorbereitung (Quellen lesen), Copilot-Phasen, gesamt
    const t0 = performance.now();
    const z = { vorbereitung: 0, bisErstes: null as number | null, durchlaeufe: 0, auszuege: 0, anweisung: 0, art: "voll" as "voll" | "kurz", pause: 0, pauseBei: 0, laenge: 0, zuletzt: null as number | null, nachlaufAb: null as number | null, kartenKomplett: null as number | null,
      // Diagnose der Karten-Zeilen (Rück- oder Folgefragen): Zahl, davon fertig, längste Pause darin, fertige bei ihrem Beginn, letzte inhaltliche Änderung
      kartenAnzahl: 0, kartenFertig: 0, kartenPause: 0, kartenBeiPause: null as number | null, kartenLetzte: null as number | null, kartenInhalt: "", kartenSteht: null as number | null,
      // Phasen der Vorbereitung (alle Durchläufe): Suchbegriffe, Quellen lesen, Graph-Anmeldung, langsamste Quelle, Zahl der Quellen und Fehler
      vb: null as { suchbegriffe: number; quellenGesamt: number; token: number; quelleMax: number; quellen: number; fehler: number; vorab: boolean } | null };
    const vorbereiten = async (...a: Parameters<typeof anfrageVorbereiten>) => { const s = performance.now(); try { return await anfrageVorbereiten(...a); } finally { z.vorbereitung += performance.now() - s; } };
    let bisherText = "";   // schon gestreamter Teil der Antwort (bleibt beim Stoppen stehen)
    // Folgefragen schon in der Endpause holen: Hat der Quellenblock begonnen und ändert sich der Hauptteil FRUEH_RUHE_MS nicht mehr, ist die
    // Antwort inhaltlich fertig (gemessen #208: Copilot macht seine lange Pause kurz vor der letzten Änderung des Quellenblocks). Wachsende
    // Quellenzeilen oder Adressen setzen den Zeitgeber nicht zurück. Die Anfrage bekommt nur den Hauptteil; passt er am Ende, gilt sie.
    const frueh: { v: { antwort: string; fc: AbortController; p: Promise<FolgenErgebnis | null> } | null } = { v: null };
    let fruehTimer = 0, fruehHaupt: string | null = null;
    const vorherFolgen = [...bisher].reverse().find((x) => x.folgen?.length)?.folgen ?? [];
    const fruehPruefen = (t: string) => {
      if (!folgen || opts.start || frueh.v || c.signal.aborted) return;
      const haupt = (rueckAn && rueckfragenKommen(t)) || folgefragenKommen(t) ? null : quellenBlock(bisherText)?.haupt ?? null;
      if (haupt === null) { window.clearTimeout(fruehTimer); fruehTimer = 0; fruehHaupt = null; return; }
      if (haupt === fruehHaupt) return;   // nur die Quellen wachsen: der Zeitgeber läuft weiter
      window.clearTimeout(fruehTimer);
      fruehHaupt = haupt;
      const antwort = haupt;
      fruehTimer = window.setTimeout(() => {
        if (frueh.v || c.signal.aborted) return;
        const fc = new AbortController();
        folgenCtl.current = fc;
        setFolgenLaedt(true);
        frueh.v = { antwort, fc, p: folgenAnfrage(f, antwort, vorherFolgen, fc) };
      }, FRUEH_RUHE_MS);
    };
    // Eingabe früh freigeben: dasselbe Signal wie der Frühstart der Folgefragen (Quellenblock begonnen, Hauptteil FRUEH_RUHE_MS unverändert),
    // aber unabhängig vom Schalter für Folgefragen, nicht in einem Codeblock und nicht bei der Eröffnung. Der Strom läuft weiter bis zu
    // seinem Ende; ändert sich der Hauptteil danach noch, steht „Antwort wird noch ergänzt“ (nichts geht vorher raus).
    const fg = { ab: null as number | null, haupt: "", quellen: 0, timer: 0, kandidat: null as string | null };
    const freiZurueck = () => { window.clearTimeout(fg.timer); fg.timer = 0; fg.kandidat = null; fg.ab = null; setFrei(""); };
    const freiPruefen = (t: string) => {
      if (opts.start || c.signal.aborted) return;
      const stand = (rueckAn && rueckfragenKommen(t)) || folgefragenKommen(t) ? null : antwortStand(bisherText);
      if (fg.ab !== null) {
        // schon frei: Änderung am Hauptteil anzeigen (ein gerade nicht erkennbarer Block zählt nicht)
        if (stand && ohneLeerraum(stand.haupt) !== ohneLeerraum(fg.haupt)) setFrei("ergaenzt");
        return;
      }
      if (!stand) { window.clearTimeout(fg.timer); fg.timer = 0; fg.kandidat = null; return; }
      if (stand.haupt === fg.kandidat) return;   // nur die Quellen wachsen: der Zeitgeber läuft weiter
      window.clearTimeout(fg.timer);
      fg.kandidat = stand.haupt;
      fg.timer = window.setTimeout(() => {
        if (c.signal.aborted || fg.ab !== null) return;
        fg.ab = performance.now(); fg.haupt = stand.haupt; fg.quellen = antwortStand(bisherText)?.quellen ?? stand.quellen;
        setFrei("fertig");
      }, FRUEH_RUHE_MS);
    };
    // Karten-Zeile (Eröffnung, oder Copilot schreibt sie trotzdem): Stehen die Fragen die Ruhezeit lang, zeigt der Chat sie schon und gibt die
    // Eingabe frei. Der Strom wird nie selbst beendet: Copilot vergisst einen abgebrochenen Zug samt Frage (Vortest #215, 8 von 10 Läufen),
    // nach der Eröffnung also die Rolle. Die Prüfung ist dieselbe wie früher beim Abbruch (FOLGEN_START_FERTIG, FOLGEN_FERTIG).
    const kartenRegel = opts.start ? FOLGEN_START_FERTIG : FOLGEN_FERTIG;
    const kf = { ab: null as number | null, wert: undefined as string | null | undefined, timer: 0, roh: "" };
    const kartenZurueck = () => { window.clearTimeout(kf.timer); kf.timer = 0; kf.wert = undefined; if (kf.ab !== null) { kf.ab = null; setFrei(""); } };
    const kartenFruehPruefen = (t: string) => {
      if (!folgen || c.signal.aborted || kf.ab !== null) return;
      kf.roh = t;
      const wert = kartenRegel.pruefen(t) ? (kartenRegel.vergleich?.(t) ?? null) : undefined;
      // Ruhe neu beginnen, außer der Vergleichswert ist derselbe wie beim laufenden Zeitgeber
      if (wert !== undefined && kartenRegel.vergleich && wert === kf.wert && kf.timer) return;
      window.clearTimeout(kf.timer); kf.timer = 0; kf.wert = wert;
      if (wert === undefined) return;
      kf.timer = window.setTimeout(() => {
        kf.timer = 0;
        if (c.signal.aborted || kf.ab !== null || (rueckAn && rueckfragenKommen(kf.roh))) return;
        const { fragen } = folgefragenAus(rueckAn ? ohneRueckfragenZeilen(kf.roh) : kf.roh);
        if (!fragen.length) return;
        kf.ab = performance.now();
        setKommt(null);
        setzeAntwort({ folgen: fragen });
        setFrei("karten");
      }, kartenRegel.ruheMs);
    };
    const letzteCopilotMessung: { v: typeof letzteMessung } = { v: null };   // gleich nach dem Ende der Antwort gemerkt: die frühe Folgefragen-Anfrage überschreibt sie sonst
    const setzeAntwort = (patch: Partial<Nachricht>) => setVerlauf((v) => v.map((n, i) => (i === v.length - 1 ? { ...n, ...patch } : n)));
    // Beim Mitschreiben gleichmäßig anzeigen (Wort für Wort, ~25-mal pro Sekunde) statt in den Stößen, in denen Copilot liefert
    const glatt = glaetterNeu((sichtbar) => setzeAntwort({ text: verweiseAufloesen(sichtbar) }));
    const zeigeBald = (x: string) => glatt.ziel(x);
    const taktStop = () => glatt.stopp();
    // Suchtext für die Wissensquellen: die Frage, davor die letzten beiden Fragen der Person als Zusammenhang („was beinhaltet er“)
    const suche = opts.start ? step.name : [...bisher.filter((n) => n.von === "mensch").slice(-2).map((n) => n.text), f].join(" | ");
    const folgen = b.props.folgefragen;
    // Nur die Eröffnung bekommt die Folgefragen als Zeile im Text; bei allen anderen Antworten holt der Chat sie danach in einer eigenen Anfrage
    const inline = !!folgen && !!opts.start;
    const rueckAn = b.props.rueckfragen !== false;   // Rückfragen als Karten: eigener Schalter, unabhängig von den Folgefragen
    const mitRegel = (rolle: string) => `${rolle.trim()}\n\n${NACHSCHLAGEN_REGEL}\n\n${QUELLEN_REGEL}${inline ? `\n\n${FOLGEFRAGEN_REGEL}` : ""}${rueckAn ? `\n\n${rueckfragenRegel(inline)}` : ""}`;
    // Im weitergeführten Gespräch kennt Copilot die Rolle nur von der ersten Nachricht: Regeln der Feinjustierung bei jeder Frage wiederholen
    // und: Die Eröffnung hat Copilot die Zeile mit Folgefragen beigebracht, es hängt sie im Gespräch sonst weiter an (die Vorschläge kommen jetzt getrennt)
    const regeln = () => { const r = gespraech.current ? feinjustierungErinnerung(step.rolle) : ""; return [r, gespraech.current && folgen ? FOLGEFRAGEN_ENTFALLEN : ""].filter(Boolean).map((x) => `\n\n${x}`).join(""); };
    const mitAnhang = (prompt: string, a: Anhang[]) => (a.length ? `${prompt.trim()}\n\n${anhangText(a)}` : prompt);
    const bilderVon = (a: Anhang[]) => a.filter((x) => x.art === "bild" && x.daten).slice(-MAX_BILDER).map((x) => ({ name: x.name, daten: x.daten! }));
    // Volle Anfrage: Rolle, Wissen, Auszüge, Verlauf als Text (nur die letzten Beiträge), alle Anhänge des Gesprächs und die Frage
    const voll = async () => {
      const verlaufText = bisher.slice(-MAX_VERLAUF).filter((n) => n.text.trim()).map((n) => `${n.von === "mensch" ? "Person" : "Experte"}: ${n.text.trim()}`).join("\n\n");
      const ctx = { ...kontext(app, run.werte, run.files), frage: frageText, verlauf: verlaufText || "(noch keiner)" };
      // Der Prompt des Schritts darf {{frage}} und {{verlauf}} nutzen; fehlen sie, hängt der Chat beides an
      const hatFrage = /\{\{\s*frage\s*\}\}/i.test(step.prompt);
      const prompt = hatFrage ? step.prompt : `${step.prompt.trim()}\n\nBisheriger Verlauf:\n{{verlauf}}\n\nFrage: {{frage}}`;
      const alle = [...gesendet.current, ...neu];
      // Links aus allen Fragen des Gesprächs bleiben als Quellen dabei
      const links = opts.start ? [] : linkQuellen([...bisher.filter((n) => n.von === "mensch").map((n) => n.text), f].join("\n"));
      const chatStep = { ...step, rolle: mitRegel(step.rolle), prompt: mitAnhang(fill(prompt, ctx), alle), format: "markdown" as const, quellen: opts.start ? [] : [...step.quellen, ...links], wissen: opts.start ? "" : step.wissen };
      // Die Eröffnung kommt aus der Rolle: ohne Wissensquellen der App und des Schritts (schneller, und Vorlagen aus den Unterlagen überstimmen START nicht)
      const wApp = opts.start ? { ...app, wissen: { ...app.wissen, quellen: [], text: "" } } : app;
      const req = await vorbereiten(wApp, chatStep, ctx, run.files, c.signal, (m) => setStand(m), suche);
      return { ...req, bilder: bilderVon(alle) };
    };
    // Nachschlagen: Auszüge zu den Begriffen holen und die Frage damit noch einmal stellen (im Gespräch kurz, sonst mit Rolle)
    // Die bisherigen Auszüge bleiben beim Nachschlagen erhalten: Die zweite Suche ergänzt die erste, sie ersetzt sie nicht
    const nachschlagen = async (begriffe: string, letzter: boolean, vorher: WissenAuszug[]) => {
      setStand(`Schlägt nach: ${begriffe}\u00a0…`);
      const ctx = { ...kontext(app, run.werte, run.files), frage: frageText, verlauf: "" };
      const prompt = `Nachgeschlagen zu „${begriffe}“; die Auszüge unten enthalten die bisherigen und die neu gefundenen Stellen. Beantworte damit jetzt die Frage${letzter ? "; es wird nichts mehr nachgeschlagen, antworte endgültig mit dem, was belegt ist" : ""}.\n\nFrage: ${frageText}${regeln()}`;
      const chatStep = { ...step, rolle: mitRegel(step.rolle), prompt, format: "markdown" as const, quellen: [...step.quellen, ...linkQuellen(f)] };
      const req = await vorbereiten(app, chatStep, ctx, run.files, c.signal, (m) => setStand(m), begriffe, vorher);
      return { ...req, system: gespraech.current ? "" : req.system, bilder: [] as { name: string; daten: string }[] };
    };
    // Folgefrage im weitergeführten Gespräch: nur die Frage, neue Anhänge und passende Auszüge, keine Rolle und kein Verlauf
    const kurz = async () => {
      const ctx = { ...kontext(app, run.werte, run.files), frage: frageText, verlauf: "" };
      const chatStep = { ...step, rolle: mitRegel(step.rolle), prompt: mitAnhang(`Frage: ${frageText}${regeln()}${rueckAn ? `\n\n${RUECKFRAGEN_ERINNERUNG}` : ""}`, neu), format: "markdown" as const, quellen: [...step.quellen, ...linkQuellen(f)] };
      const req = await vorbereiten(app, chatStep, ctx, run.files, c.signal, (m) => setStand(m), suche);
      return { ...req, system: "", bilder: bilderVon(neu) };
    };
    // Diagnose: wie viele Karten-Zeilen stehen, wie viele davon fertig, wo in ihnen die längste Pause sitzt und wann sich ihr Inhalt zuletzt änderte
    const kartenMessen = (k: "rueck" | "folgen" | null, t: string) => {
      if (!k) return;
      const stand = k === "rueck" ? rueckfragenStand(t) : folgefragenStand(t);
      const jetzt = performance.now();
      if (z.kartenLetzte !== null && jetzt - z.kartenLetzte > z.kartenPause) { z.kartenPause = jetzt - z.kartenLetzte; z.kartenBeiPause = z.kartenFertig; }
      z.kartenLetzte = jetzt; z.kartenAnzahl = stand.anzahl; z.kartenFertig = stand.fertig;
      if (stand.inhalt !== z.kartenInhalt) { z.kartenInhalt = stand.inhalt; z.kartenSteht = jetzt; }
    };
    let gelesene: WissenAuszug[] = [];   // Auszüge des letzten Durchlaufs dieser Frage
    const senden = (req: Awaited<ReturnType<typeof voll>>) => {
      gelesene = req.auszuege ?? [];
      z.durchlaeufe++; z.zuletzt = null; z.nachlaufAb = null; z.kartenKomplett = null;
      freiZurueck(); kartenZurueck();   // ein weiterer Durchlauf (Nachschlagen) beginnt von vorn
      z.kartenAnzahl = 0; z.kartenFertig = 0; z.kartenPause = 0; z.kartenBeiPause = null; z.kartenLetzte = null; z.kartenInhalt = ""; z.kartenSteht = null;
      const vm = req.diagnose?.messung;
      if (vm) z.vb = { suchbegriffe: (z.vb?.suchbegriffe ?? 0) + (vm.suchbegriffe ?? 0), quellenGesamt: (z.vb?.quellenGesamt ?? 0) + vm.quellenGesamt, token: (z.vb?.token ?? 0) + (vm.token ?? 0), quelleMax: Math.max(z.vb?.quelleMax ?? 0, vm.quelleMax ?? 0), quellen: (z.vb?.quellen ?? 0) + vm.quellen, fehler: (z.vb?.fehler ?? 0) + vm.fehler, vorab: !!z.vb?.vorab || !!vm.vorab };
      z.art = req.system ? "voll" : "kurz"; z.anweisung = req.system.length; z.auszuege = (req.auszuege ?? []).reduce((s, a) => s + a.text.length, 0);
      for (const l of req.diagnose?.links ?? []) if (!linkverzeichnis.current.some((x) => x.link === l.link)) linkverzeichnis.current = [...linkverzeichnis.current, l];
      setzeAntwort({ diagnose: { suche: req.diagnose?.suche ?? "", gelesen: !!req.diagnose?.gelesen, auszuege: req.diagnose?.auszuege ?? [], hausregeln: /Hausregeln und Kontext/.test(req.system), gespraech: !!gespraech.current, system: req.system.length } });
      setStand(req.bilder?.length ? "Bilder werden übergeben\u00a0…" : "");
      // Eine „NACHSCHLAGEN:“-Zeile ist keine Antwort und wird nicht angezeigt
      return kiSenden(req, c.signal, (t) => { if (!c.signal.aborted && !NACHSCHLAGEN.test(t.trim().slice(0, 40))) { bisherText = folgen || rueckAn ? (folgen ? ohneFolgefragenZeile : (x: string) => x)(rueckAn ? ohneRueckfragenZeilen(t) : t) : t; const k = rueckAn && rueckfragenKommen(t) ? "rueck" : folgen && folgefragenKommen(t) ? "folgen" : null; setKommt(kf.ab !== null ? null : k); if (k && z.nachlaufAb === null) z.nachlaufAb = performance.now(); if (k === "folgen" && z.kartenKomplett === null && (opts.start ? FOLGEN_START_FERTIG : FOLGEN_FERTIG).pruefen(t)) z.kartenKomplett = performance.now(); kartenMessen(k, t); if (z.bisErstes === null && t.trim()) z.bisErstes = performance.now() - t0; if (t.trim()) { const jetzt = performance.now(); if (z.zuletzt !== null && jetzt - z.zuletzt > z.pause) { z.pause = jetzt - z.zuletzt; z.pauseBei = z.laenge; } z.zuletzt = jetzt; z.laenge = bisherText.length; } zeigeBald(bisherText); fruehPruefen(t); freiPruefen(t); kartenFruehPruefen(t); } }, { gespraech: gespraech.current ?? undefined, onGespraech: (id) => { gespraech.current = id; } }).then((x) => { letzteCopilotMessung.v = letzteMessung; return x; });
    };
    try {
      let text: string;
      try {
        text = await abbrechbar(senden(gespraech.current ? await abbrechbar(kurz(), c.signal) : await abbrechbar(voll(), c.signal)), c.signal);
      } catch (e) {
        // Copilot kennt das Gespräch nicht mehr: einmal mit vollem Kontext in einem neuen Gespräch wiederholen
        if (!(e instanceof GespraechVerfallen)) throw e;
        gespraech.current = null;
        text = await abbrechbar(senden(await abbrechbar(voll(), c.signal)), c.signal);
      }
      // Verweisen die Auszüge auf andere Dokumente: dort nachschlagen und erneut fragen (höchstens MAX_NACHSCHLAGEN-mal)
      for (let runde = 1; runde <= MAX_NACHSCHLAGEN; runde++) {
        const begriffe = nachschlagenAus(text);
        if (!begriffe) break;
        text = await abbrechbar(senden(await abbrechbar(nachschlagen(begriffe, runde === MAX_NACHSCHLAGEN, gelesene), c.signal)), c.signal);
      }
      if (nachschlagenAus(text)) text = "Dazu habe ich in den hinterlegten Unterlagen nichts gefunden.";
      const stromEnde = performance.now();
      window.clearTimeout(fruehTimer);
      window.clearTimeout(fg.timer);
      window.clearTimeout(kf.timer);
      await abbrechbar(glatt.ausschreiben(), c.signal);   // Rest zügig ausschreiben, dann erst die fertige Antwort mit Quellen und Karten setzen
      taktStop();
      gesendet.current = [...gesendet.current, ...neu];
      const rueck = rueckAn ? rueckfragenAus(text) : { text, fragen: [] as Rueckfrage[] };
      // Die Zeile ist immer ausgeblendet; schreibt Copilot sie trotzdem (es merkt sich die Regel der Eröffnung), gelten ihre Fragen und die eigene Anfrage entfällt
      const { text: sauber, fragen } = folgen ? folgefragenAus(rueck.text) : { text: rueck.text, fragen: [] as string[] };
      const cm = kiModus() === "copilot" ? letzteCopilotMessung.v : null;
      const zeiten: Zeiten = {
        art: z.art, eroeffnung: !!opts.start, bisErstes: z.bisErstes, vorbereitung: z.vorbereitung, anmeldung: cm?.anmeldung ?? null, gespraech: cm?.gespraech ?? null,
        ersteCopilot: cm?.ersteZeichen ?? null, schreiben: cm ? cm.antwort - (cm.ersteZeichen ?? 0) : null, vorrat: !!cm?.ausVorrat, durchlaeufe: z.durchlaeufe,
        gesamt: performance.now() - t0, zeichenAntwort: sauber.length, zeichenAuszuege: z.auszuege, zeichenAnweisung: z.anweisung, laengstePause: z.zuletzt !== null ? z.pause : null, pauseBei: z.zuletzt !== null ? z.pauseBei : null, nachlauf: z.nachlaufAb !== null ? performance.now() - z.nachlaufAb : null, kartenZeile: z.nachlaufAb !== null && z.kartenKomplett !== null ? z.kartenKomplett - z.nachlaufAb : null,
        ...(z.nachlaufAb !== null ? { kartenAnzahl: z.kartenAnzahl, kartenFertig: z.kartenFertig, kartenPause: z.kartenPause, kartenBeiPause: z.kartenBeiPause, kartenSteht: z.kartenSteht !== null ? z.kartenSteht - z.nachlaufAb : null } : {}),
        ...(z.vb ? { vorbereitungSuchbegriffe: z.vb.suchbegriffe, vorbereitungQuellen: z.vb.quellenGesamt, vorbereitungToken: z.vb.token, vorbereitungQuelleMax: z.vb.quelleMax, vorbereitungAnzahl: z.vb.quellen, vorbereitungFehler: z.vb.fehler, vorbereitungVorab: z.vb.vorab ? 1 : 0 } : {}),
        ...(fg.ab !== null ? (() => {
          const ende = antwortStand(sauber), hauptEnde = ende?.haupt ?? ohneQuellenblock(sauber), v = vormerk.current;
          return {
            freiNach: fg.ab - t0, freiVorsprung: stromEnde - fg.ab, freiGeaendert: ohneLeerraum(hauptEnde) !== ohneLeerraum(fg.haupt), freiDifferenz: Math.abs(ohneLeerraum(hauptEnde).length - ohneLeerraum(fg.haupt).length),
            freiQuellenVorher: fg.quellen, freiQuellenNachher: ende?.quellen ?? 0, freiEingabe: freiNutzung.current.eingabe, freiVorgemerkt: freiNutzung.current.vorgemerkt,
            freiZurueck: freiNutzung.current.zurueck, freiWarte: v ? stromEnde - v.ab : null,
          };
        })() : {}),
        ...(kf.ab !== null ? { kartenFrei: kf.ab - t0, kartenFreiVorsprung: stromEnde - kf.ab } : {}),
        sse: cm?.sse ?? null,
      };
      // Vorgemerkte Frage: nach dem echten Ende genau einmal senden; kamen doch Rückfragen, zurück ins Eingabefeld (die Karte hat Vorrang)
      if (vormerk.current) { if (rueck.fragen.length) vorgemerktZurueck(); else nachEnde.current = true; }
      setzeAntwort({ text: linksBenennen(quellenVerlinken(verweiseAufloesen(sauber), linkverzeichnis.current), linkverzeichnis.current), folgen: rueck.fragen.length ? [] : fragen, rueck: rueck.fragen.length ? rueck.fragen : undefined, zeiten });
      messungMelden({ app: app.id, ...zeiten, ...sseFlach(zeiten.sse), ...freiFlach(zeiten) });
      // Folgefragen: eigene kurze Anfrage, die Person kann schon weiterarbeiten (ohne Rückfragen und ohne leere Antwort)
      const folgenNoetig = folgen && !opts.start && !rueck.fragen.length && !fragen.length && !!sauber.trim();
      // Für die Karten zählt nur der Hauptteil ohne Quellenblock. Eine frühe Anfrage gilt, wenn ihr Hauptteil zum fertigen passt
      // (gleich bis auf Leerraum oder fast gleich); sonst entfällt sie und es folgt die normale
      const haupt = ohneQuellenblock(sauber);
      const fr = frueh.v;
      const passt = (a: string, b: string) => a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim() || aehnlichkeit(a, b) >= 0.95;
      if (fr && !(folgenNoetig && passt(haupt, fr.antwort))) { folgenStopp(); frueh.v = null; }
      if (folgenNoetig) void folgenHolen(f, haupt, vorherFolgen, frueh.v ?? undefined);
    } catch (e) {
      window.clearTimeout(fruehTimer);
      if (frueh.v) { folgenStopp(); frueh.v = null; }
      vorgemerktZurueck();   // Fehler oder Stopp: die vorgemerkte Frage geht nicht raus, sie steht wieder im Eingabefeld
      taktStop();
      // Ein abgebrochener Strom zählt bei Copilot nicht (Vortest #215): Es kennt diese Frage und Antwort nicht, nach der Eröffnung auch die Rolle
      // nicht. Dasselbe gilt, wenn der Strom an einem Fehler endet (Netz, Proxy, Server): Ob Copilot den Zug gezählt hat, ist dann offen.
      // Die nächste Frage geht darum mit vollem Kontext in ein neues Gespräch.
      if (z.durchlaeufe && !(e instanceof KiSimulation)) gespraech.current = null;
      if (e instanceof KiSimulation) setzeAntwort({ text: "", simulation: "nachricht" in e.req ? e.req.nachricht : "" });
      else if (c.signal.aborted) setzeAntwort({ text: bisherText ? `${bisherText}\n\n(gestoppt)` : "(gestoppt)", gestoppt: true });
      else if (opts.start) { setVerlauf([]); toast.error(`Der Experte konnte das Gespräch nicht eröffnen: ${e instanceof Error ? e.message : String(e)}`); }   // die feste Begrüßung bleibt
      else setzeAntwort({ text: e instanceof Error ? e.message : String(e), fehler: true });
    } finally {
      window.clearTimeout(fg.timer);
      window.clearTimeout(kf.timer);
      taktStop();
      setStand("");
      setKommt(null);
      setFrei("");
      setLaeuft(false);
      ctl.current = null;
      eingabe.current?.focus();
    }
  };

  // Die Antwort ist regulär fertig: die vorgemerkte Frage genau einmal senden (mit dem aktuellen Verlauf, darum hier und nicht in senden)
  useEffect(() => {
    if (laeuft || !nachEnde.current) return;
    nachEnde.current = false;
    const v = vormerk.current;
    if (!v) return;
    if (liest) { vorgemerktZurueck(); return; }   // Anhänge werden noch gelesen: nicht ungefragt ohne sie senden
    setVorgemerkt(null);
    diktiert.current = v.diktiert;
    void senden({ text: v.text, anhaenge: v.anhaenge, vorgemerkt: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [laeuft]);

  const taste = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void senden(); }
  };
  const inZwischenablage = (text: string, meldung: string) => navigator.clipboard.writeText(text)
    .then(() => toast.success(meldung), () => toast.error("Kopieren nicht möglich."));
  const kopieren = () => inZwischenablage(verlauf.map((n) => `${n.von === "mensch" ? "Ich" : b.props.titel}: ${n.text}`).join("\n\n"), "Verlauf kopiert.");

  // Diagramme (Mermaid, SVG, draw.io) in fertigen Antworten zeichnen und zum Herunterladen anbieten
  useEffect(() => { if (!laeuft) void diagrammeZeichnen(liste.current, b.props.titel); }, [verlauf, laeuft, b.props.titel]);

  // Lernschicht: Eine fertige Antwort ohne Fundstelle wird vermerkt (Hinweis, welche Unterlagen fehlen)
  const [kommentar, setKommentar] = useState("");
  useEffect(() => {
    if (laeuft) return;
    const i = verlauf.length - 1, n = verlauf[i];
    if (!n || n.von !== "experte" || !n.text.trim() || n.fehler || n.simulation !== undefined || n.vermerk !== undefined) return;
    const v = ohneQuelle(n.text);
    // Konnte der Hub gar keine Quelle lesen (keine Adresse, kein Zugriff), fehlt die Einrichtung, nicht die Unterlage: nicht als „ohne Fundstelle“ zählen
    const einrichtung = kiModus() === "copilot" && !!n.diagnose && !n.diagnose.auszuege.some((a) => a.zeichen > 0) && n.diagnose.auszuege.some((a) => a.fehler);
    setVerlauf((alt) => alt.map((x, k) => (k === i ? { ...x, vermerk: v && !einrichtung } : x)));
    if (v && !einrichtung && app.id && step) void rueckmeldungSpeichern(app.id, { stepId: step.id, bewertung: "ohneQuelle", frage: verlauf[i - 1]?.von === "mensch" ? verlauf[i - 1].text : "", antwort: n.text, kommentar: "" }).catch(() => undefined);
  }, [laeuft, verlauf, app.id, step]);
  const rueckmeldung = (i: number, bewertung: "gut" | "schlecht", text: string) => {
    const n = verlauf[i];
    if (!app.id || !step || !n) return;
    setVerlauf((alt) => alt.map((x, k) => (k === i ? { ...x, bewertung: "gesendet", gut: bewertung === "gut" } : x)));
    setKommentar("");
    void rueckmeldungSpeichern(app.id, { stepId: step.id, bewertung, frage: verlauf[i - 1]?.von === "mensch" ? verlauf[i - 1].text : "", antwort: n.text, kommentar: text })
      .then(() => toast.success("Danke. Die Rückmeldung hilft, den Experten zu verbessern."), () => toast.error("Die Rückmeldung konnte nicht gespeichert werden."));
  };
  /** Hilfreiche Antwort für alle merken: wird im Baukasten freigegeben und dann sofort beantwortet */
  const merken = (i: number) => {
    const n = verlauf[i], f = verlauf[i - 1];
    if (!app.id || !step || !n || f?.von !== "mensch") return;
    setVerlauf((alt) => alt.map((x, k) => (k === i ? { ...x, gemerkt: true } : x)));
    void vorschlagEinreichen(app.id, vorschlagAnlegen(step.id, { art: "faq", frage: f.text, antwort: n.text, begruendung: "Im Chat als häufige Frage vorgeschlagen.", belege: 1, herkunft: "chat" }))
      .then(() => toast.success("Vorgeschlagen. Freigegeben wird es im Baukasten unter „Lernen“."), () => toast.error("Der Vorschlag konnte nicht gespeichert werden."));
  };
  /** Antwort, die nur Rückfragen stellt und deren Karte noch offen ist: Daumen, Download und „Kürzer“ ergeben dort keinen Sinn */
  const offeneRueck = (n: Nachricht) => !!n.rueck?.length && !n.rueckZu;
  /** Antwort als Datei: bei einer Dokument-Anfrage Word als Hauptknopf, sonst bei längeren oder gegliederten Antworten ein Menü */
  const download = (n: Nachricht, i: number) => {
    if (offeneRueck(n) || n.start || !n.text.trim() || n.fehler || n.gestoppt || n.simulation !== undefined || (laeuft && i === verlauf.length - 1)) return null;
    const frageText = verlauf[i - 1]?.von === "mensch" ? verlauf[i - 1].text : "";
    const dokument = DOKUMENT_FRAGE.test(frageText);
    if (!dokument && n.text.length < 400 && !/^#{1,3} |^\|.*\|/m.test(n.text)) return null;
    const titel = (/^#{1,3}\s+(.+)$/m.exec(n.text)?.[1] ?? frageText.slice(0, 60) ?? b.props.titel).replace(/[*_`]/g, "").trim() || b.props.titel;
    return <div className="o-chat-download"><DateiKnoepfe app={app} text={n.text} titel={titel} haupt={dokument ? "docx" : null} roh={{ name: slug(titel) || "antwort", endung: "md" }} kompakt={titel} /></div>;
  };
  /** Aufklappbar unter der Antwort: welche Quellen gelesen wurden und was mitging */
  const diagnose = (n: Nachricht, i: number) => {
    if (!n.diagnose || !n.text.trim() || n.gestoppt || (laeuft && i === verlauf.length - 1)) return null;
    const d = n.diagnose;
    return (
      <details className="o-chat-diagnose">
        <summary>Was die KI bekommen hat</summary>
        <ul>
          {!d.gelesen && <li>Keine Wissensquellen gelesen {kiModus() === "copilot" ? (d.auszuege.length ? "(die Quelle hat keine Adresse)" : "(der Schritt hat keine SharePoint-Quelle)") : "(nur mit Copilot-Anbindung; im Testmodus antwortet die KI ohne Unterlagen)"}.</li>}
          {d.auszuege.map((a) => <li key={a.titel}>{a.titel}: {a.fehler ? <span className="o-err">konnte nicht gelesen werden ({a.fehler})</span> : a.zeichen ? `${a.zeichen.toLocaleString("de-DE")} Zeichen Auszüge` : <span className="o-err">keine passenden Inhalte gefunden</span>}</li>)}
          {d.suche && <li>Suchtext: „{d.suche.slice(0, 160)}{d.suche.length > 160 ? " …" : ""}“</li>}
          {n.zeiten && <li>Zeiten: {zeitenText(n.zeiten)}</li>}
          <li>{d.gespraech ? "Folgefrage im laufenden Copilot-Gespräch (Rolle und Verlauf kennt Copilot schon)" : `Volle Anfrage mit Rolle${d.hausregeln ? " und Hausregeln" : ""} (${d.system.toLocaleString("de-DE")} Zeichen Anweisung)`}</li>
        </ul>
      </details>
    );
  };
  /** Sagt die Antwort „nichts gefunden“, steht der Grund sichtbar darunter: Quelle ohne Adresse, nicht lesbar, ohne Treffer oder gelesen, aber ohne Beleg */
  const quellenHinweis = (n: Nachricht, i: number) => {
    const d = n.diagnose;
    if (!d || !n.text.trim() || n.gestoppt || n.fehler || (laeuft && i === verlauf.length - 1) || !ohneQuelle(n.text)) return null;
    if (kiModus() !== "copilot") return null;
    const voll = d.auszuege.filter((a) => a.zeichen > 0), kaputt = d.auszuege.filter((a) => a.fehler), leer = d.auszuege.filter((a) => !a.fehler && !a.zeichen);
    const teile: string[] = [];
    if (!d.gelesen && !d.auszuege.length) teile.push("Der Schritt hat keine Wissensquelle; die KI hat ohne Unterlagen geantwortet.");
    kaputt.forEach((a) => teile.push(a.fehler === OHNE_ADRESSE ? `Die Wissensquelle „${a.titel}“ hat keine SharePoint-Adresse; sie wurde nicht gelesen (im Baukasten unter KI-Ablauf → Wissen eintragen).` : `Die Wissensquelle „${a.titel}“ konnte nicht gelesen werden (${a.fehler}).`));
    leer.forEach((a) => teile.push(`In „${a.titel}“ wurde zur Suche „${d.suche.slice(0, 80)}${d.suche.length > 80 ? " …" : ""}“ nichts Passendes gefunden.`));
    if (voll.length && !kaputt.length && !leer.length) teile.push(`Gelesen wurden ${voll.map((a) => `„${a.titel}“ (${a.zeichen.toLocaleString("de-DE")} Zeichen)`).join(", ")}; die KI fand darin keinen Beleg zur Frage.`);
    if (!teile.length) return null;
    return <p className="o-chat-quellen" role="note">{teile.join(" ")}</p>;
  };
  /** Daumen unter einer fertigen Antwort; nach „nicht hilfreich“ ein kurzer, freiwilliger Kommentar */
  const feedback = (n: Nachricht, i: number) => {
    if (offeneRueck(n) || n.start || !app.id || !n.text.trim() || n.fehler || n.gestoppt || n.simulation !== undefined || (laeuft && i === verlauf.length - 1)) return null;
    return (
      <div className="o-chat-feedback">
        {n.faq && <span className="o-chat-faq">Gespeicherte Antwort{n.faq.datum ? ` vom ${new Date(n.faq.datum).toLocaleDateString("de-DE")}` : ""}, freigegeben.
          <button type="button" className="o-chat-link" onClick={() => void senden({ ohneFaq: true, text: verlauf[i - 1]?.text ?? "", basis: verlauf.slice(0, i - 1) })}>Trotzdem die KI fragen</button></span>}
        {n.vermerk && <span className="o-chat-vermerk" title="Diese Frage wird gezählt, damit fehlende Unterlagen ergänzt werden können">Vermerkt: keine Fundstelle</span>}
        {n.bewertung === undefined ? <>
          <button type="button" className="o-chat-daumen" aria-label="Antwort war hilfreich" title="Hilfreich" onClick={() => rueckmeldung(i, "gut", "")}><ThumbsUp size={13} aria-hidden="true" /></button>
          <button type="button" className="o-chat-daumen" aria-label="Antwort war nicht hilfreich" title="Nicht hilfreich" onClick={() => setVerlauf((alt) => alt.map((x, k) => (k === i ? { ...x, bewertung: "schlecht" } : x)))}><ThumbsDown size={13} aria-hidden="true" /></button>
        </> : n.bewertung === "schlecht" ? (
          <form className="o-chat-kommentar" onSubmit={(e) => { e.preventDefault(); rueckmeldung(i, "schlecht", kommentar.trim()); }}>
            <textarea rows={2} value={kommentar} aria-label="Was war falsch oder hat gefehlt?" placeholder="Was war falsch oder hat gefehlt? (optional)" onChange={(e) => setKommentar(e.target.value)} />
            <button type="submit" className="o-btn" style={{ "--btn": "var(--app-accent)", "--btn-ink": "var(--app-accent-ink)" } as CSSProperties}>Rückmeldung senden</button>
          </form>
        ) : <span className="o-chat-vermerk">Danke für die Rückmeldung</span>}
        {n.bewertung === "gesendet" && n.gut && !n.faq && !n.gemerkt && <button type="button" className="o-chat-link" onClick={() => merken(i)}>Als häufige Frage vorschlagen</button>}
        {n.gemerkt && <span className="o-chat-vermerk">Als häufige Frage vorgeschlagen</span>}
      </div>
    );
  };

  /** Unter der letzten fertigen Antwort: neu schreiben lassen, kürzer, ausführlicher */
  const nachbessern = (n: Nachricht, i: number) => {
    if (offeneRueck(n) || laeuft || i !== verlauf.length - 1 || n.von !== "experte" || n.start || n.faq || n.fehler || n.gestoppt || n.simulation !== undefined || !n.text.trim()) return null;
    const frageDavor = verlauf[i - 1]?.von === "mensch" ? verlauf[i - 1] : null;
    return (
      <div className="o-chat-nachbessern" role="group" aria-label="Antwort anpassen">
        {frageDavor && <button type="button" className="o-chat-knopf" onClick={() => void senden({ ohneFaq: true, text: frageDavor.text, basis: verlauf.slice(0, i - 1) })}><RefreshCw size={13} aria-hidden="true" />Neu schreiben</button>}
        <button type="button" className="o-chat-knopf" onClick={() => void senden({ ohneFaq: true, text: KUERZER })}>Kürzer</button>
        <button type="button" className="o-chat-knopf" onClick={() => void senden({ ohneFaq: true, text: AUSFUEHRLICHER })}>Ausführlicher</button>
      </div>
    );
  };

  if (mode === "edit") {
    return (
      <div className="o-chat o-chat-edit" aria-label={b.props.titel}>
        <div className="o-chat-kopf"><span className="o-out-t">{b.props.titel}</span></div>
        <p className="o-muted">{step ? `Chat mit „${step.name}“ als Experte. ${b.props.begruessung}` : "Noch kein KI-Schritt als Experte gewählt."}</p>
      </div>
    );
  }
  return (
    <div className="o-chat" aria-label={b.props.titel} onDragOver={(e) => e.preventDefault()} onDrop={abgelegt}>
      <div className="o-chat-kopf">
        <span className="o-out-t">{b.props.titel}</span>
        <span className="flex-1" />
        {verlauf.length > 0 && <button type="button" className="o-chat-knopf" onClick={kopieren} title="Ganzen Verlauf kopieren"><Copy size={14} aria-hidden="true" />Alles kopieren</button>}
        {verlauf.length > 0 && !laeuft && <button type="button" className="o-chat-knopf" onClick={() => { folgenStopp(); setVerlauf([]); gespraech.current = null; gesendet.current = []; linkverzeichnis.current = []; if (b.props.autostart) void senden({ start: true, basis: [] }); }} title="Neu beginnen"><Trash2 size={14} aria-hidden="true" />Neu beginnen</button>}
      </div>
      <div className="o-chat-verlauf" ref={liste} onScroll={amEnde} onWheel={fahrtStop} onTouchStart={fahrtStop} onPointerDown={fahrtStop} onKeyDown={fahrtStop} role="log" aria-live="polite" aria-label="Gesprächsverlauf">
        {!verlauf[0]?.start && <div className="o-chat-n von-experte"><div className="o-body" dangerouslySetInnerHTML={{ __html: markdown(b.props.begruessung) }} /></div>}
        {verlauf.map((n, i) => (
          <div key={i} className={`o-chat-n von-${n.von}${n.fehler ? " fehler" : ""}${laeuft && i === verlauf.length - 1 && n.von === "experte" && n.text ? " schreibt" : ""}`}>
            {n.text.trim() && n.simulation === undefined && (!laeuft || i < verlauf.length - 1) &&
              <button type="button" className="o-chat-kopie" aria-label={n.von === "mensch" ? "Frage kopieren" : "Antwort kopieren"} title="Nachricht kopieren" onClick={() => inZwischenablage(n.text, n.von === "mensch" ? "Frage kopiert." : "Antwort kopiert.")}><Copy size={13} aria-hidden="true" /></button>}
            {n.simulation !== undefined
              ? <><p className="o-muted">Simulation: Diese Anfrage würde an die zentrale KI-Anbindung gehen.</p><pre className="code o-sim">{n.simulation}</pre></>
              : n.von === "experte"
                ? <>{n.text ? (laeuft && i === verlauf.length - 1 ? diagrammTeile(n.text).map((t, k) => (t.wartet ? <div key={k} className="o-diagramm-wartet" role="status"><span className="o-punkte" aria-hidden="true"><i /><i /><i /></span>Diagramm wird gezeichnet …</div> : <MdStrom key={k} text={t.text} />)) : <Md text={n.text} />) : <p className="o-muted"><span className="o-punkte" aria-hidden="true"><i /><i /><i /></span>{stand || "Denkt nach …"}</p>}{laeuft && i === verlauf.length - 1 && !!n.text && !kommt && !frei && <span className="o-chat-puls" aria-hidden="true" />}{quellenHinweis(n, i)}{download(n, i)}{feedback(n, i)}{nachbessern(n, i)}{diagnose(n, i)}</>
                : <>
                    <p>{n.text}</p>
                    {!!n.anhaenge?.length && <ul className="o-chat-anhaenge" aria-label="Anhänge">
                      {n.anhaenge.map((a) => <li key={a.id}>{a.art === "bild" && a.daten ? <img src={a.daten} alt={a.name} /> : <FileText size={13} aria-hidden="true" />}<span>{a.name}</span></li>)}
                    </ul>}
                  </>}
          </div>
        ))}
        {laeuft && kommt && <div className="o-rueck wartet" role="status"><span className="o-punkte" aria-hidden="true"><i /><i /><i /></span>{kommt === "rueck" ? "Rückfragen werden vorbereitet …" : "Vorschläge werden vorbereitet …"}</div>}
        {/* Karten stehen schon: keine eigene Zeile, nur der kleine Knopf „Antwort nicht weiter abwarten“ zeigt, dass Copilot noch abschließt */}
        {laeuft && frei && frei !== "karten" && !kommt && <div className="o-rueck wartet o-chat-abschluss" role="status">{frei === "ergaenzt" ? "Antwort wird noch ergänzt …" : "Quellen werden vervollständigt …"}</div>}
        {vorgemerkt && <div className="o-rueck wartet o-chat-vorgemerkt" role="status">
          <span>Deine Frage wird gesendet, sobald die Antwort fertig ist{vorgemerkt.text ? `: „${vorgemerkt.text.length > 120 ? `${vorgemerkt.text.slice(0, 120)} …` : vorgemerkt.text}“` : ""}{vorgemerkt.anhaenge.length ? ` (${vorgemerkt.anhaenge.length} Anhang${vorgemerkt.anhaenge.length > 1 ? "e" : ""})` : ""}</span>
          <button type="button" className="o-chat-link" onClick={zurueckziehen}>Zurückziehen</button>
        </div>}
        {!laeuft && folgenLaedt && <div className="o-rueck wartet" role="status"><span className="o-punkte" aria-hidden="true"><i /><i /><i /></span>Vorschläge werden vorbereitet …</div>}
        {!laeuft && (verlauf[verlauf.length - 1]?.rueck?.length ?? 0) > 0 && !verlauf[verlauf.length - 1].rueckZu && (
          <RueckfrageKarte key={verlauf.length} fragen={verlauf[verlauf.length - 1].rueck!} onAntwort={(text) => void senden({ text })}
            onAbbrechen={() => { setVerlauf((alt) => alt.map((x, k) => (k === alt.length - 1 ? { ...x, rueckZu: true } : x))); eingabe.current?.focus(); }} />
        )}
        {(!laeuft || frei === "karten") && (verlauf[verlauf.length - 1]?.folgen?.length ?? 0) > 0 && (
          <div className={`o-chat-folgen${verlauf.length === 1 && verlauf[0].start ? " start" : ""}`} role="group" aria-label="Vorschläge für die nächste Frage">
            {verlauf[verlauf.length - 1].folgen!.map((q) => <button key={q} type="button" className="o-chat-karte" onClick={() => void senden({ text: q })}>{q}</button>)}
          </div>
        )}
      </div>
      {(anhaenge.length > 0 || liest > 0) && <ul className="o-chat-anhaenge wartend" aria-label="Anhänge zur nächsten Frage">
        {anhaenge.map((a) => <li key={a.id}>
          {a.art === "bild" && a.daten ? <img src={a.daten} alt={a.name} /> : <FileText size={13} aria-hidden="true" />}<span>{a.name}</span>
          <button type="button" aria-label={`${a.name} entfernen`} title="Entfernen" onClick={() => setAnhaenge((v) => v.filter((x) => x.id !== a.id))}><X size={12} aria-hidden="true" /></button>
        </li>)}
        {liest > 0 && <li className="o-muted">Wird gelesen&nbsp;…</li>}
      </ul>}
      <form className="o-chat-eingabe" onSubmit={(e) => { e.preventDefault(); void senden(); }}>
        <textarea ref={eingabe} rows={2} value={frage} placeholder={hoert ? "Sprich jetzt …" : b.props.platzhalter} aria-label="Frage" disabled={!step} onChange={(e) => { if (laeuft && frei) freiNutzung.current.eingabe = true; setFrage(e.target.value); }} onKeyDown={taste} onPaste={eingefuegt} />
        <input ref={dateiwahl} type="file" multiple accept={CHAT_ACCEPT} hidden aria-label="Dateien anhängen" onChange={dateienGewaehlt} />
        <button type="button" className="o-chat-rund" aria-label="Datei oder Bild anhängen" title="Datei oder Bild anhängen (auch Einfügen aus der Zwischenablage oder Ablegen im Chat)" disabled={!step || (laeuft && !frei)} onClick={() => dateiwahl.current?.click()}><Paperclip size={16} aria-hidden="true" /></button>
        {diktatMoeglich() && <button type="button" className={`o-chat-rund${hoert ? " aktiv" : ""}`} aria-label={hoert ? "Diktat beenden" : "Diktieren"} aria-pressed={hoert} title={hoert ? "Diktat beenden" : "Frage diktieren"} disabled={!step || (laeuft && !frei)} onClick={diktieren}><Mic size={16} aria-hidden="true" /></button>}
        {/* Schließt die Antwort nur noch ab: Senden merkt die Frage vor; Stoppen bleibt als kleiner Knopf, falls Copilot hängt */}
        {laeuft && frei && <button type="button" className="o-chat-rund" aria-label="Antwort nicht weiter abwarten" title="Antwort nicht weiter abwarten (Stoppen)" onClick={() => ctl.current?.abort()}><Square size={14} aria-hidden="true" /></button>}
        {laeuft && !frei
          ? <button type="button" className="o-btn outline" onClick={() => ctl.current?.abort()} style={{ "--btn": "var(--signal)", "--btn-ink": "var(--signal-ink)" } as CSSProperties}><Square size={14} aria-hidden="true" />Stoppen</button>
          : <button type="submit" className="o-btn" disabled={(!frage.trim() && !anhaenge.length) || !step || liest > 0 || !!vorgemerkt} style={{ "--btn": "var(--app-accent)", "--btn-ink": "var(--app-accent-ink)" } as CSSProperties}><Send size={14} aria-hidden="true" />Senden</button>}
      </form>
      {!step && <p className="o-err">Dieser Chat ist mit keinem KI-Schritt verbunden.</p>}
    </div>
  );
}

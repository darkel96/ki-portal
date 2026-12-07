import { Arbeitet } from "@/components/layout/Arbeitet";
import { klartext } from "@/lib/verweise";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, Send } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { zustellenImBrowser, zustellungMoeglich } from "@/lib/ki/zustellung";
import { zielText } from "@/lib/versand";
import type { Ziel } from "@/lib/meinhub";
import { useBlocker } from "react-router";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { isFieldType, type App, type Block, type Step } from "@/lib/schema";
import { fieldsOf, seiteMit, seitenTitel, seitenVon, stepsFor, walk } from "@/lib/model";
import { Blatt, Pager, blaetterTaste } from "@/components/layout/Pager";
import { readFileInfo, UnsupportedFormatError } from "@/lib/files";
import { ampelPaare, ampelText, ampelWert } from "@/lib/ampel";
import { tabelleLesen } from "@/lib/tabelle";
import { istPflicht } from "@/lib/pflicht";
import { STATUS_LABEL, abhaengigkeiten, dauerText, laufDauer, ablaufStarten, fehlendePflichtfelder, fehlendeVorstufe, type OutState, type Werte } from "@/lib/runner";
import { mitBibliotheksAgenten } from "@/lib/agenten";
import { DienstFehler, benachrichtigen, benachrichtigungErlauben, dienstAktiv, gemerkterLauf, laufEntfernen, laufGesehen, laufMerken, laufStand, laufStarten, type DienstLaufStand } from "@/lib/dienst";
import type { FileInfo } from "@/lib/request";
import { BlockContent, type RenderList } from "./BlockContent";
import { DownloadLeiste, OutputView, SammelDownloads } from "./OutputView";
import { RunContext, type RunCtx } from "./runContext";
import { vorbelegungen } from "@/lib/vorbelegung";
import { themeStyle } from "./theme";

export type RunAppHandle = {
  beispieleEinsetzen: () => void;
  /** Aktuelle Eingaben (für Voreinstellungen) */
  stand: () => { werte: Werte; dateien: Record<string, FileInfo> };
  /** Eingaben einer Voreinstellung übernehmen */
  setzen: (werte: Werte, dateien: Record<string, FileInfo>) => void;
};

const KURZ = new Set(["input", "select", "number", "date"]);
const artVon = (b: Block) => (b.type === "textarea" ? "lang" : KURZ.has(b.type) ? "kurz" : null);
/** Aufeinanderfolgende Eingaben gleicher Art nebeneinander setzen (höchstens drei), damit die Seitenbreite genutzt wird. Auswahlkästchen, Optionen und Dateien stehen allein. */
function inReihen(blocks: Block[], render: (b: Block) => ReactNode): ReactNode[] {
  const out: ReactNode[] = [];
  for (let i = 0; i < blocks.length;) {
    const art = artVon(blocks[i]);
    let j = i + 1;
    if (art) while (j < blocks.length && j - i < 3 && artVon(blocks[j]) === art) j++;
    if (j - i > 1) out.push(<div key={`r-${blocks[i].id}`} className="o-reihe" data-art={art ?? ""} data-n={j - i}>{blocks.slice(i, j).map(render)}</div>);
    else out.push(render(blocks[i]));
    i = j;
  }
  return out;
}


/** Eine Seite, die nur Ergebnisse zeigt (keine Eingaben, keine KI-Buttons), erscheint als Kachel in der Ergebnisübersicht. */
function istErgebnisSeite(p: Block): boolean {
  let ausgabe = false, eingabe = false;
  walk(p.children ?? [], (b) => { if (b.type === "output") ausgabe = true; if (isFieldType(b.type) || b.type === "button" || b.type === "chat") eingabe = true; });
  return ausgabe && !eingabe;
}

/** Fokussierbares Element eines Feldes (bei Dateien der sichtbare Knopf, nicht das versteckte native Feld) */
const feldZiel = (key: string) => `[data-key="${key}"] :is(input:not([type="file"]), textarea, select, .o-file-btn)`;

type Kachel = { id: string; titel: string; seite?: Block; stepIds: string[] };
const FERTIG = new Set<OutState["status"]>(["fertig", "simuliert", "uebersprungen", "fehler", "gestoppt"]);

/** Status einer Kachel aus den Zuständen ihrer Schritte */
function kachelStatus(k: Kachel, outs: Record<string, OutState>): OutState["status"] {
  const st = k.stepIds.map((id) => outs[id]?.status ?? "wartet");
  for (const s of ["laeuft", "fehler", "gestoppt"] as const) if (st.includes(s)) return s;
  if (st.every((s) => s === "uebersprungen")) return "uebersprungen";
  if (st.some((s) => s === "simuliert")) return "simuliert";
  return st.every((s) => FERTIG.has(s)) ? "fertig" : "wartet";
}

/** Kurzer Vorschautext ohne Markdown-Zeichen */
function vorschau(k: Kachel, outs: Record<string, OutState>, laeuft: boolean, app: App): string {
  for (const id of k.stepIds) {
    const o = outs[id];
    if (!o) continue;
    if (o.status === "laeuft") return "Wird erstellt\u00a0…";
    if (o.status === "simuliert") return "Simulation: Die Anfrage ist vorbereitet, es gibt keine KI-Antwort.";
    if ((o.status === "uebersprungen" || o.status === "fehler") && o.meldung) return o.meldung;
    if (o.paket) return `${o.paket.dateien.length} ${o.paket.dateien.length === 1 ? "Datei" : "Dateien"}${o.paket.hinweis ? `: ${o.paket.hinweis}` : ""}`;
    // Klartext: Links als ihr Text („Stefan Naujoks“), nicht als Markdown mit Adresse
    if (o.text) return klartext(o.text).slice(0, 260);
    if (o.status === "gestoppt") return "Gestoppt, bevor ein Ergebnis da war.";
    if (o.status === "fehler") return "Abgebrochen. Öffnen und „Erneut versuchen“.";
    if (o.status === "wartet") {
      if (!laeuft) return "Nicht gestartet, weil der Ablauf vorher gestoppt wurde oder abgebrochen ist.";
      // Schritte ohne Abhängigkeit laufen gleichzeitig; wer wartet, wartet auf ein Ergebnis, das er im Prompt nutzt
      const st = app.steps.find((s) => s.id === id);
      const auf = st ? abhaengigkeiten(st, app.steps).filter((d) => outs[d.id]?.status !== "fertig").map((d) => d.name) : [];
      return auf.length ? `Wartet auf „${auf.join("“, „")}“\u00a0…` : "Wartet\u00a0…";
    }
  }
  return "Wird erstellt, sobald du „Ergebnisse erstellen“ startest.";
}

/** Fertige Ergebnisse sofort per E-Mail oder Teams an sich selbst schicken (ohne Auftrag) */
export function ErgebnisSenden({ app, outs, variante = "app" }: { app: App; outs: Record<string, OutState>; /** app: Knopf im Stil der App, hub: Knopf des Hubs (Mein Hub) */ variante?: "app" | "hub" }) {
  const [sendet, setSendet] = useState<Ziel["art"] | null>(null);
  if (!zustellungMoeglich()) return null;
  const senden = async (art: Ziel["art"]) => {
    const teile = app.steps.filter((s) => outs[s.id]?.text && outs[s.id]?.status === "fertig").map((s) => ({ name: s.name, status: "fertig", text: outs[s.id]!.text ?? "" }));
    if (!teile.length) { toast.error("Noch kein fertiges Ergebnis zum Senden."); return; }
    const ziel: Ziel = { art, adresse: "" };
    setSendet(art);
    try { toast.success(await zustellenImBrowser(ziel, { titel: app.name, appName: app.name, stand: "fertig", teile })); }
    catch (e) { toast.error(`Senden ${zielText(ziel)} fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`); }
    finally { setSendet(null); }
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {variante === "hub"
          ? <Button size="sm" variant="outline" className="rounded-full" disabled={!!sendet}><Send aria-hidden="true" />{sendet ? <Arbeitet text="Sendet" /> : "Senden"}<ChevronDown aria-hidden="true" /></Button>
          : <button type="button" className="o-btn outline e-senden" disabled={!!sendet}><Send size={15} aria-hidden="true" />{sendet ? <Arbeitet text="Sendet" /> : "Senden"}<ChevronDown size={14} aria-hidden="true" /></button>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuItem onSelect={() => void senden("email")}>Per E-Mail an mich</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void senden("teams")}>Als Teams-Nachricht an mich</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Uebersicht({ app, kacheln, outs, laeuft, stoppt, geaendert, onStart, onOeffnen }: {
  app: App; kacheln: Kachel[]; outs: Record<string, OutState>; laeuft: boolean; stoppt?: boolean; geaendert: boolean;
  onStart: () => void; onOeffnen: (id: string) => void;
}) {
  const stati = kacheln.map((k) => kachelStatus(k, outs));
  const fertig = stati.filter((s) => s === "fertig" || s === "simuliert").length;
  const mitFehler = stati.filter((s) => s === "fehler").length;
  const gestartet = stati.some((s) => s !== "wartet");
  // Übersprungene Kacheln zählen nicht mit: bei 1 von 2 übersprungen steht „0 von 1 fertig, 1 übersprungen“
  const uebersprungen = stati.filter((s) => s === "uebersprungen").length;
  const stand = `${fertig} von ${kacheln.length - uebersprungen} fertig${uebersprungen ? `, ${uebersprungen} übersprungen` : ""}`;
  // Zeitmessung: während des Laufs mitzählen, danach die Gesamtdauer
  const alleOuts = kacheln.flatMap((k) => k.stepIds.map((id) => outs[id]));
  const seit = Math.min(...alleOuts.filter((o) => o?.status === "laeuft" && o.start).map((o) => o!.start!));
  const [, ticken] = useState(0);
  useEffect(() => { if (!laeuft) return; const t = window.setInterval(() => ticken((n) => n + 1), 1000); return () => window.clearInterval(t); }, [laeuft]);
  const dauer = laeuft ? (Number.isFinite(seit) ? ` (seit ${dauerText(Date.now() - seit)})` : "") : (() => { const d = laufDauer(alleOuts); return d ? ` · Dauer ${d}` : ""; })();
  return (
    <div className="e-uebersicht">
      <div className="e-kopf">
        <h2 className="o-h o-h2">Ergebnisse</h2>
        <span className="e-stand" aria-live="polite">{laeuft ? `${stand}, der Ablauf läuft\u00a0…${dauer}` : gestartet ? `${stand}${mitFehler ? `, ${mitFehler} mit Fehler` : ""}${dauer}` : "Noch nicht erstellt"}</span>
        <span className="flex-1" />
        {geaendert && !laeuft && gestartet && <span className="e-hinweis">Die Eingaben wurden seitdem geändert.</span>}
        {!laeuft && fertig > 0 && <ErgebnisSenden app={app} outs={outs} />}
        <button type="button" className={`o-btn ${gestartet && !laeuft ? "outline" : ""}`} style={{ "--btn": "var(--signal)", "--btn-ink": "var(--signal-ink)" } as CSSProperties} onClick={onStart} disabled={laeuft && stoppt}>
          {laeuft ? (stoppt ? "Wird gestoppt\u00a0…" : "Stoppen") : gestartet ? "Neu erstellen" : "Ergebnisse erstellen"}
        </button>
      </div>
      <ul className="e-kacheln">
        {kacheln.map((k, i) => (
          <li key={k.id}>
            <button type="button" className="e-kachel" data-s={stati[i]} onClick={() => onOeffnen(k.id)} aria-labelledby={`et-${k.id}`} aria-describedby={`es-${k.id}`}>
              <span className="e-kachel-kopf"><span className="e-titel" id={`et-${k.id}`}>{k.titel}</span><span className="status-pill" id={`es-${k.id}`} data-s={stati[i]}>{STATUS_LABEL[stati[i]]}</span></span>
              <span className="e-text" aria-hidden="true">{vorschau(k, outs, laeuft, app)}</span>
              {(() => { const d = stati[i] === "laeuft" ? "" : laufDauer(k.stepIds.map((id) => outs[id])); return d ? <span className="e-dauer">Dauer {d}</span> : null; })()}
              <span className="e-oeffnen">Öffnen</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Prüfseite: Stand des Schritts, der die Felder dieser Seite ausfüllt (läuft, fehlgeschlagen, noch nicht gestartet). */
function VorbelegungStand({ schritte, outs, laeuft, onStart }: { schritte: Step[]; outs: Record<string, OutState>; laeuft: boolean; onStart: (st: Step) => void }) {
  if (!schritte.length) return null;
  const zeilen = schritte.map((st) => ({ st, o: outs[st.id] })).filter(({ o }) => !o || o.status === "laeuft" || o.status === "wartet" || o.status === "fehler" || o.status === "gestoppt" || o.status === "simuliert");
  if (!zeilen.length) return null;
  return (
    <div className="o-stack" role="status" aria-live="polite">
      {zeilen.map(({ st, o }) => {
        if (!o || o.status === "gestoppt") return (
          <div key={st.id} className="o-vorbelegung">
            <span>Die Felder werden ausgefüllt, sobald „{st.name}“ gelaufen ist.</span>
            <button type="button" className="o-btn outline" disabled={laeuft} onClick={() => onStart(st)}>{st.name} starten</button>
          </div>
        );
        if (o.status === "fehler") return (
          <div key={st.id} className="o-vorbelegung" data-art="fehler">
            <span>„{st.name}“ ist fehlgeschlagen{o.meldung ? `: ${o.meldung}` : "."} Die Felder kannst du trotzdem von Hand ausfüllen.</span>
            <button type="button" className="o-btn outline" disabled={laeuft} onClick={() => onStart(st)}>Erneut versuchen</button>
          </div>
        );
        if (o.status === "simuliert") return <div key={st.id} className="o-vorbelegung"><span>Simulation: Ohne KI-Anbindung bleiben die Felder leer. Bitte von Hand ausfüllen.</span></div>;
        return <div key={st.id} className="o-vorbelegung"><span>„{st.name}“ läuft, die Felder werden gleich ausgefüllt&nbsp;…</span></div>;
      })}
    </div>
  );
}

/** Überblick oben auf einer Seite: alle rot/gelb markierten Status- und Textfelder, ein Klick führt zum Feld */
function AmpelUeberblick({ app, seite, werte, onFeld }: { app: App; seite: Block; werte: Werte; onFeld: (key: string) => void }) {
  const paare = ampelPaare(app);
  const name = (k: string) => fieldsOf(app).find((f) => f.props.key === k)?.props.label;
  const treffer: { key: string; label: string; ampel: "rot" | "gelb" }[] = [];
  walk(seite.children ?? [], (b) => {
    if (!isFieldType(b.type)) return;
    const k = (b.props as { key: string }).key, label = (b.props as { label: string }).label;
    const a = b.type === "select" || b.type === "radio" ? ampelWert(werte[k]) : b.type === "textarea" || b.type === "input" ? ampelText(werte[k], !!(b.props as { aus?: string }).aus) : null;
    // Im Überblick heißt ein Status-Feld wie sein Inhaltsfeld („Durchsatz und Leistung“ statt „Bewertung“)
    const inhalt = paare.zuInhalt.get(k);
    if (a === "rot" || a === "gelb") treffer.push({ key: k, label: (inhalt && name(inhalt)) || label.replace(/^status\s+/i, ""), ampel: a });
  });
  // Die Leiste bleibt beim Scrollen oben stehen; ihre Höhe hält Felder, die man anspringt oder per Tab erreicht, frei darunter
  const ref = useRef<HTMLDivElement>(null);
  const da = treffer.length > 0;
  useEffect(() => {
    const el = ref.current, box = el?.parentElement;
    if (!el || !box) return;
    const ro = new ResizeObserver(() => box.style.setProperty("--ampel-h", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => { ro.disconnect(); box.style.removeProperty("--ampel-h"); };
  }, [da]);
  if (!da) return null;
  const rot = treffer.filter((t) => t.ampel === "rot").length, gelb = treffer.length - rot;
  const zeigen = treffer.length > 10 ? treffer.slice(0, 10) : treffer;
  return (
    <div ref={ref} className="o-ampel-summe" role="status">
      <b>Bitte prüfen: {[rot ? `${rot} ${rot === 1 ? "Widerspruch" : "Widersprüche"}` : "", gelb ? `${gelb} unsicher` : ""].filter(Boolean).join(", ")}</b>
      {zeigen.map((t) => <button key={t.key} type="button" data-ampel={t.ampel} onClick={() => onFeld(t.key)}><i aria-hidden="true" />{t.label}</button>)}
      {treffer.length > zeigen.length && <span className="o-help">und {treffer.length - zeigen.length} weitere</span>}
    </div>
  );
}

/** Applikation im Modus „run“: Eingaben aktiv, KI-Buttons starten den Ablauf. */
/**
 * Verlassen-Schutz als eigene Komponente: Der Router kennt nur den zuletzt registrierten Blocker. Eine
 * eingebettete Vorschau (Baukasten, Neue Applikation) darf deshalb keinen anlegen, sonst gilt der der Seite nicht mehr.
 */
function VerlassenSchutz({ ungesichert, laeuft, blatt, onVerlassen }: { ungesichert: boolean; laeuft: boolean; blatt: React.RefObject<HTMLDivElement | null>; onVerlassen: () => void }) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => ungesichert && currentLocation.pathname !== nextLocation.pathname);
  /** Element, das den Verlassen-Dialog ausgelöst hat (bekommt nach „Hierbleiben“/Escape den Fokus zurück) */
  const ausloeser = useRef<HTMLElement | null>(null);
  useEffect(() => { if (blocker.state === "blocked") ausloeser.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null; }, [blocker.state]);
  useEffect(() => {
    if (!ungesichert) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [ungesichert]);
  return (
    <AlertDialog open={blocker.state === "blocked"} onOpenChange={(o) => { if (!o) blocker.reset?.(); }}>
      <AlertDialogContent onCloseAutoFocus={(e) => { e.preventDefault(); (ausloeser.current?.isConnected ? ausloeser.current : blatt.current)?.focus({ preventScroll: true }); }}>
        <AlertDialogHeader>
          <AlertDialogTitle>{laeuft ? "Der Ablauf läuft noch" : "Eingaben verwerfen?"}</AlertDialogTitle>
          <AlertDialogDescription>{laeuft ? "Wenn du die Seite verlässt, wird der Ablauf abgebrochen und die Ergebnisse gehen verloren." : "Deine Eingaben sind noch nicht ausgeführt und gehen verloren. Tipp: Über „Voreinstellungen“ kannst du sie speichern."}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Hierbleiben</AlertDialogCancel>
          <AlertDialogAction onClick={() => { onVerlassen(); blocker.proceed?.(); }}>{laeuft ? "Abbrechen und verlassen" : "Verwerfen und verlassen"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export const RunApp = forwardRef<RunAppHandle, {
  app: App;
  /** Wird nach jedem Ablauf mit den Ergebnissen der gelaufenen Schritte aufgerufen (z. B. für den Verlauf in Mein Hub) */
  onLaufFertig?: (outs: Record<string, OutState>) => void;
  /** Als Vorschau in einer anderen Seite eingebettet: kein eigener Verlassen-Schutz (die Seite hat ihren eigenen) */
  eingebettet?: boolean;
}>(function RunApp({ app, onLaufFertig, eingebettet }, ref) {
  const [werte, setWerte] = useState<Werte>({});
  const [files, setFiles] = useState<Record<string, FileInfo>>({});
  const [dateiInfo, setDateiInfo] = useState<Record<string, string>>({});
  /** Dateien, die gerade gelesen werden bzw. nicht gelesen werden konnten */
  const [liest, setLiest] = useState<Set<string>>(new Set());
  const [dateiFehler, setDateiFehler] = useState<Set<string>>(new Set());
  const [fehler, setFehler] = useState<Set<string>>(new Set());
  const [outs, setOuts] = useState<Record<string, OutState>>({});
  const [laeuft, setLaeuft] = useState<string | null>(null);
  const [stoppt, setStoppt] = useState(false);
  useEffect(() => { if (!laeuft) setStoppt(false); }, [laeuft]);
  /** ID des Laufs im Hub-Dienst, wenn der Ablauf dort läuft (dann geht er auch ohne offenen Tab weiter) */
  const [hintergrund, setHintergrund] = useState<string | null>(null);
  /** Lauf im Hub-Dienst (für Aufräumen beim Verlassen: der läuft weiter, nur das Mitverfolgen endet) */
  const hintergrundRef = useRef<string | null>(null);
  hintergrundRef.current = hintergrund;
  const verfolgung = useRef(0);
  useEffect(() => () => { verfolgung.current = -1; }, []);
  const ergebnisse = useRef<Record<string, string>>({});
  const ctl = useRef<AbortController | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const blatt = useRef<HTMLDivElement>(null);
  /** Stand der Eingaben beim letzten Start (für den Hinweis „Eingaben geändert“) */
  const [stand, setStand] = useState("");
  /** Zuletzt aus einem KI-Ergebnis vorbelegte Werte je Feld: Nur Felder, die die Person seitdem nicht geändert hat, werden erneut überschrieben */
  const vorbelegt = useRef<Record<string, string | boolean>>({});
  /** Hinweise der KI zu vorbelegten Feldern („zu klären“, Fundstelle); die Markierung verschwindet, sobald die Person das Feld setzt */
  const [hinweise, setHinweise] = useState<Record<string, { hinweis?: string; klaeren?: boolean }>>({});
  const vorbelegen = useCallback((stepKey: string, text: string) => {
    const neu = vorbelegungen(app, stepKey, text);
    if (!neu) return;
    setWerte((w) => {
      const next = { ...w };
      for (const [k, v] of Object.entries(neu)) {
        const alt = w[k];
        const unveraendert = alt === undefined || alt === "" || alt === false || alt === vorbelegt.current[k];
        if (unveraendert) { next[k] = v.wert; vorbelegt.current[k] = v.wert; }
      }
      return next;
    });
    setHinweise((h) => ({ ...h, ...Object.fromEntries(Object.entries(neu).map(([k, v]) => [k, { hinweis: v.hinweis, klaeren: v.klaeren }])) }));
    setFehler((f) => { if (!f.size) return f; const n = new Set(f); Object.keys(neu).forEach((k) => n.delete(k)); return n; });
  }, [app]);

  // Seiten aufteilen: Eingabeseiten werden geblättert, reine Ergebnisseiten erscheinen als Kacheln in der Übersicht.
  const seiten = useMemo(() => seitenVon(app), [app]);
  const eingabeSeiten = useMemo(() => seiten.filter((p) => !istErgebnisSeite(p)), [seiten]);
  const kacheln = useMemo<Kachel[]>(() => {
    const mitElement = new Set<string>();
    walk(app.blocks, (b) => { if (b.type === "output" || b.type === "chat") mitElement.add(b.props.quelle); });
    const ausSeiten = seiten.filter(istErgebnisSeite).map((p) => {
      const ids: string[] = [];
      walk(p.children ?? [], (b) => { if (b.type === "output" && b.props.quelle) ids.push(b.props.quelle); });
      return { id: p.id, titel: seitenTitel(p, seiten.indexOf(p)), seite: p, stepIds: ids };
    });
    // Schritte, deren Ergebnis nur Felder vorbelegt (Prüfseite), brauchen keine Kachel: ihr Ergebnis sind die Felder
    const nurVorbelegung = new Set(fieldsOf(app).map((b) => b.props.aus.trim().split(".")[0].toLowerCase()).filter(Boolean));
    const ohneElement = app.steps.filter((s) => !mitElement.has(s.id) && !nurVorbelegung.has(s.key.toLowerCase())).map((s) => ({ id: `schritt:${s.id}`, titel: s.name, stepIds: [s.id] }));
    return [...ausSeiten, ...ohneElement].filter((k) => k.stepIds.length);
  }, [app, seiten]);
  const mitUebersicht = kacheln.length > 0;
  /**
   * Was „Ergebnisse erstellen“ in der Übersicht startet: alle Schritte, außer die App hat eine Prüfseite (vorbelegte
   * Felder) oder Buttons für einzelne Schritte. Dann nur die Schritte der Kacheln, sonst würden geprüfte Werte überschrieben.
   */
  const uebersichtAktion = useMemo(() => {
    let einzeln = false;
    walk(app.blocks, (b) => { if (b.type === "button" && b.props.aktion !== "alle" && !b.props.aktion.startsWith("ab:")) einzeln = true; });
    const pruefseite = fieldsOf(app).some((b) => b.props.aus.trim());
    if (!einzeln && !pruefseite) return "alle";
    const ids = new Set(kacheln.flatMap((k) => k.stepIds));
    return app.steps.filter((s) => ids.has(s.id)).map((s) => s.id).join(",") || "alle";
  }, [app, kacheln]);
  const anzahl = eingabeSeiten.length + (mitUebersicht ? 1 : 0);
  const uebersichtIdx = eingabeSeiten.length;

  const [seite, setSeite] = useState(0);
  /** Weiteste Seite, die über „Weiter“ erreicht wurde; über die Punkte geht es vorwärts nur bis hierhin */
  const [erreicht, setErreicht] = useState(0);
  useEffect(() => { setErreicht((e) => Math.max(e, seite)); }, [seite]);
  const erreichbarRef = useRef<(i: number) => boolean>(() => true);
  const [detail, setDetail] = useState<string | null>(null);
  const akt = Math.min(seite, Math.max(0, anzahl - 1));
  const imUeberblick = mitUebersicht && akt === uebersichtIdx && !detail;
  const offen = detail ? kacheln.find((k) => k.id === detail) ?? null : null;
  const p = !detail && !imUeberblick ? eingabeSeiten[akt] : undefined;
  const ansicht = offen ? `e:${offen.id}` : imUeberblick ? "uebersicht" : p?.id ?? String(akt);

  /** Nach einem Wechsel: dieses Feld fokussieren, sonst den Seitenanfang. */
  const fokusNach = useRef<string | null>(null);
  const gewechselt = useRef(false);
  const gesperrtRef = useRef("");
  const wechseln = useCallback((i: number, fokusKey?: string) => {
    if (gesperrtRef.current && i > seite) return;   // vorwärts erst, wenn die KI die Felder ausgefüllt hat
    if (i > seite + 1 && !erreichbarRef.current(i)) return;   // nicht an Pflichtfeldern vorbei springen
    fokusNach.current = fokusKey ?? null;
    gewechselt.current = true;
    setDetail(null);
    setSeite(Math.max(0, Math.min(i, anzahl - 1)));
  }, [anzahl, seite]);
  const wechselnRef = useRef(wechseln);
  wechselnRef.current = wechseln;
  const oeffnen = useCallback((id: string | null) => { gewechselt.current = true; setDetail(id); }, []);

  useEffect(() => {
    if (!gewechselt.current) return;
    gewechselt.current = false;
    const k = fokusNach.current;
    fokusNach.current = null;
    const ziel = k ? frame.current?.querySelector<HTMLElement>(feldZiel(k)) : null;
    if (ziel) { ziel.focus({ preventScroll: true }); ziel.scrollIntoView({ block: "center" }); }
    else blatt.current?.focus({ preventScroll: true });
  }, [ansicht]);

  useImperativeHandle(ref, () => ({
    beispieleEinsetzen() {
      const next: Werte = {};
      walk(app.blocks, (b) => {
        if (b.type === "file" || !("beispiel" in b.props) || !b.props.beispiel) return;
        next[b.props.key] = b.type === "checkbox" ? /^(ja|true|1|x)$/i.test(b.props.beispiel) : b.props.beispiel;
      });
      setWerte((w) => ({ ...w, ...next }));
      setFehler(new Set());
    },
    stand: () => ({ werte, dateien: files }),
    setzen(w, d) {
      setWerte(w);
      setFiles(d);
      setDateiInfo(Object.fromEntries(Object.entries(d).map(([k, f]) => [k, `${f.name} aus der Voreinstellung (${f.text.length.toLocaleString("de-DE")} Zeichen)`])));
      setFehler(new Set());
    },
  }), [app.blocks, werte, files]);

  const setDatei = useCallback(async (key: string, f: File | null) => {
    const mit = (set: Set<string>, an: boolean) => { const n = new Set(set); if (an) n.add(key); else n.delete(key); return n; };
    setDateiFehler((x) => mit(x, false));
    if (!f) { setFiles(({ [key]: _, ...rest }) => rest); setDateiInfo((d) => ({ ...d, [key]: "" })); return; }
    setDateiInfo((d) => ({ ...d, [key]: `${f.name} wird gelesen\u00a0…` }));
    setLiest((x) => mit(x, true));
    try {
      const info = await readFileInfo(f);
      setFiles((x) => ({ ...x, [key]: info }));
      setFehler((x) => mit(x, false));
      setDateiInfo((d) => ({ ...d, [key]: info.text.trim() ? `${f.name} gelesen (${info.text.length.toLocaleString("de-DE")} Zeichen${info.text.length >= 60000 ? ", gekürzt" : ""})` : `${f.name} enthält keinen lesbaren Text, zum Beispiel ein eingescanntes PDF.` }));
    } catch (e) {
      setFiles(({ [key]: _, ...rest }) => rest);
      setDateiFehler((x) => mit(x, true));
      setDateiInfo((d) => ({ ...d, [key]: e instanceof UnsupportedFormatError ? "Dieses Format kann nicht gelesen werden. Speichere die Datei als .docx, .xlsx, .pdf, .csv oder .txt." : "Die Datei konnte nicht gelesen werden. Versuch es noch einmal oder wähl eine andere Datei." }));
    } finally {
      setLiest((x) => mit(x, false));
    }
  }, []);

  /** Lineare Position (Eingabeseite) der Seite, die einen passenden Baustein enthält; -1 = keine Eingabeseite */
  const eingabeIdxMit = useCallback((pred: (b: Block) => boolean) => {
    const s = seiteMit(app, pred);
    return s >= 0 ? eingabeSeiten.indexOf(seiten[s]) : -1;
  }, [app, eingabeSeiten, seiten]);

  /** Stand eines Laufs im Dienst übernehmen: Ergebnisse anzeigen, Prüfseiten-Felder vorbelegen */
  const standUebernehmen = useCallback((st: Extract<DienstLaufStand, { unveraendert?: false }>, gelaufen: Record<string, OutState>) => {
    for (const [id, o] of Object.entries(st.outs)) {
      const vorher = gelaufen[id];
      gelaufen[id] = o;
      if (o.status === "fertig" && vorher?.status !== "fertig" && o.text) {
        const step = app.steps.find((x) => x.id === id);
        if (step?.format === "json") vorbelegen(step.key, o.text);
      }
    }
    setOuts((o) => ({ ...o, ...st.outs }));
    ergebnisse.current = { ...ergebnisse.current, ...st.ergebnisse };
  }, [app.steps, vorbelegen]);

  /** Lauf im Dienst verfolgen, bis er zu Ende ist (oder diese Ansicht geschlossen wird); liefert den letzten Stand */
  const verfolgen = useCallback(async (id: string, gelaufen: Record<string, OutState>): Promise<DienstLaufStand | null> => {
    const meine = ++verfolgung.current;
    let version = 0, letzter: DienstLaufStand | null = null;
    while (verfolgung.current === meine) {
      try {
        const st = await laufStand(id, version);
        if (!st.unveraendert) { version = st.version; letzter = st; standUebernehmen(st, gelaufen); }
        if (st.status !== "laeuft") return letzter;
      } catch (e) {
        if (e instanceof DienstFehler && e.status === 404) return null;
        // Netz gerade weg: weiter versuchen, der Dienst arbeitet derweil
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    return letzter;
  }, [standUebernehmen]);

  /** Lauf im Dienst zu Ende gesehen: abhaken und Benachrichtigung, falls der Tab im Hintergrund liegt */
  const laufAbhaken = useCallback((id: string, st: DienstLaufStand | null) => {
    if (!st || st.status === "laeuft") return;
    void laufGesehen(id).catch(() => undefined);
    laufMerken(app.id ?? "", null);
    const meldung = !st.unveraendert ? st.meldung : "";
    benachrichtigen(app.name, st.status === "fertig" ? "Der Lauf ist fertig." : st.status === "fehler" ? `Fehler: ${meldung}` : "Der Lauf wurde abgebrochen.");
  }, [app.id, app.name]);

  const starten = useCallback(async (buttonId: string, aktion: string, bleiben = false) => {
    // Zweiter Klick auf denselben Knopf: stoppen und das sofort zeigen (im Dienst dauert die Bestätigung einen Moment)
    if (ctl.current) { if (!ctl.current.signal.aborted) { ctl.current.abort(); setStoppt(true); } return; }
    const steps = stepsFor(app, aktion);
    if (!steps.length) return;
    if (liest.size) { toast.info("Die Datei wird noch gelesen. Einen Moment, dann noch einmal starten."); return; }
    const fehlend = fehlendePflichtfelder(app, steps, werte, files);
    setFehler(new Set(fehlend));
    if (fehlend.length) {
      const i = eingabeIdxMit((b) => "key" in b.props && b.props.key === fehlend[0]);
      if (i >= 0 && (i !== akt || detail || imUeberblick)) wechseln(i, fehlend[0]);
      else frame.current?.querySelector<HTMLElement>(feldZiel(fehlend[0]))?.focus();
      const namen = fieldsOf(app).filter((f) => fehlend.includes(f.props.key)).map((f) => f.props.label);
      toast.error(`Bitte ausfüllen: ${namen.join(", ")}.`);
      return;
    }
    const vor = fehlendeVorstufe(app, steps, ergebnisse.current);
    if (vor) {
      // Den Button nennen und zeigen, der die fehlende Vorstufe startet; Schrittnamen sieht man in der App nicht
      let knopf: Extract<Block, { type: "button" }> | undefined;
      walk(app.blocks, (b) => { if (!knopf && b.type === "button" && stepsFor(app, b.props.aktion).includes(vor.fehlt)) knopf = b; });
      const wie = knopf ? `Starte zuerst „${knopf.props.text}“.` : `Starte zuerst „${vor.fehlt.name}“.`;
      setOuts((o) => ({ ...o, [vor.step.id]: { status: "fehler", meldung: `Dafür fehlt noch ein Ergebnis. ${wie}` } }));
      toast.error(`Dafür fehlt noch ein Ergebnis. ${wie}`);
      if (knopf) { const i = eingabeIdxMit((b) => b.id === knopf!.id); if (i >= 0 && (i !== akt || detail || imUeberblick)) wechseln(i); }
      return;
    }
    const c = new AbortController();
    ctl.current = c;
    setLaeuft(buttonId);
    setStand(JSON.stringify(werte) + Object.keys(files).join("|"));
    // Wohin? Steht das Ergebnis des ersten Schritts auf einer Eingabeseite, dorthin; sonst in die Ergebnisübersicht.
    const inline = eingabeIdxMit((b) => b.type === "output" && b.props.quelle === steps[0].id);
    // Prüfseite: Füllt der erste Schritt Felder einer Seite vor, dorthin (die Person korrigiert dort, während es läuft)
    const pruef = eingabeIdxMit((b) => isFieldType(b.type) && "aus" in b.props && b.props.aus.trim().split(".")[0].toLowerCase() === steps[0].key.toLowerCase());
    if (bleiben) { /* Start im Hintergrund, z. B. Lese-Schritt beim Wechsel auf die Prüfseite: Ansicht bleibt */ }
    else if (pruef >= 0) { if (pruef !== akt || detail || imUeberblick) wechseln(pruef); }
    else if (inline >= 0) {
      if (inline !== akt || detail) wechseln(inline);
      // Ergebnis ins Bild holen, falls es unterhalb der Eingaben steht
      else requestAnimationFrame(() => frame.current?.querySelector(`[data-src="${steps[0].id}"]`)?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
    }
    else if (mitUebersicht && !imUeberblick && !detail) wechseln(uebersichtIdx);
    // Alte Ergebnisse der gestarteten Schritte zurücksetzen, sonst steht „Fertig“ mit altem Text neben dem laufenden Schritt
    setOuts((o) => ({ ...o, ...Object.fromEntries(steps.map((s) => [s.id, { status: "wartet" as const }])) }));
    const gelaufen: Record<string, OutState> = {};
    const appAussen = app;
    try {
      // Verknüpfte Agenten bekommen die aktuelle Fassung aus der Agentenbibliothek
      const app = await mitBibliotheksAgenten(appAussen);
      // Mit Hub-Dienst läuft der Ablauf dort weiter, auch wenn der Tab zugeht; ohne (oder wenn er nicht antwortet) im Browser
      let imDienst = false;
      if (!eingebettet && await dienstAktiv()) {
        try {
          const { id } = await laufStarten({ app, aktion, werte, files, ergebnisse: ergebnisse.current, titel: app.name });
          imDienst = true;
          setHintergrund(id);
          laufMerken(app.id ?? "", id);
          benachrichtigungErlauben();
          c.signal.addEventListener("abort", () => { void laufEntfernen(id).catch(() => undefined); });
          laufAbhaken(id, await verfolgen(id, gelaufen));
        } catch (e) {
          if (imDienst) throw e;
          toast.warning(`Der Hub-Dienst ist nicht erreichbar${e instanceof Error && e.message ? ` (${e.message})` : ""}. Der Ablauf läuft in diesem Tab.`);
        }
      }
      if (!imDienst) ergebnisse.current = await ablaufStarten({
        app, aktion, werte, files, ergebnisse: ergebnisse.current, signal: c.signal,
        setOut: (id, s) => {
          const vorher = gelaufen[id];
          gelaufen[id] = typeof s === "function" ? s(gelaufen[id]) : s;
          setOuts((o) => ({ ...o, [id]: typeof s === "function" ? s(o[id]) : s }));
          // Prüfseite: Sobald ein JSON-Schritt fertig ist, die daran hängenden Felder vorbelegen
          const st = gelaufen[id];
          if (st.status === "fertig" && vorher?.status !== "fertig" && st.text) {
            const step = app.steps.find((x) => x.id === id);
            if (step?.format === "json") vorbelegen(step.key, st.text);
          }
        },
      });
    } finally {
      ctl.current = null;
      setLaeuft(null);
      setHintergrund(null);
      if (Object.keys(gelaufen).length) onLaufFertig?.(gelaufen);
    }
  }, [onLaufFertig, app, werte, files, liest, akt, detail, imUeberblick, mitUebersicht, uebersichtIdx, wechseln, eingabeIdxMit, vorbelegen, eingebettet, verfolgen, laufAbhaken]);

  // Lauf aus dem Hintergrund übernehmen: Wurde der Tab geschlossen, lief der Ablauf im Dienst weiter. Beim nächsten
  // Öffnen zeigt die App Eingaben und Stand wieder an und verfolgt ihn bis zum Ende.
  useEffect(() => {
    const id = eingebettet ? "" : gemerkterLauf(app.id ?? "");
    if (!id) return;
    let aus = false;
    void (async () => {
      if (!(await dienstAktiv())) return;
      let st: DienstLaufStand;
      try { st = await laufStand(id, 0, true); } catch (e) { if (e instanceof DienstFehler && e.status === 404) laufMerken(app.id ?? "", null); return; }
      if (aus || st.unveraendert) return;
      if (st.status !== "laeuft" && st.gesehen) { laufMerken(app.id ?? "", null); return; }
      setWerte(st.werte);
      setFiles(st.files);
      setDateiInfo(Object.fromEntries(Object.entries(st.files).map(([k, f]) => [k, `${f.name} (${f.text.length.toLocaleString("de-DE")} Zeichen)`])));
      setStand(JSON.stringify(st.werte) + Object.keys(st.files).join("|"));
      const gelaufen: Record<string, OutState> = {};
      standUebernehmen(st, gelaufen);
      // Zur Ergebnisübersicht, sobald die übernommenen Werte gerendert sind (vorher sperrt das Pflichtfeld den Wechsel)
      if (mitUebersicht) window.setTimeout(() => wechselnRef.current(uebersichtIdx), 150);
      if (st.status === "laeuft") {
        const c = new AbortController();
        ctl.current = c;
        setLaeuft("dienst");
        setHintergrund(id);
        c.signal.addEventListener("abort", () => { void laufEntfernen(id).catch(() => undefined); });
        toast.info("Der Ablauf läuft im Hintergrund weiter. Hier siehst du den aktuellen Stand.");
        try {
          const ende = await verfolgen(id, gelaufen);
          if (!aus && ende && ende.status !== "laeuft") { laufAbhaken(id, ende); onLaufFertig?.(gelaufen); }
        } finally {
          if (ctl.current === c) { ctl.current = null; setLaeuft(null); setHintergrund(null); }
        }
      } else {
        toast.success(st.status === "fertig" ? "Der Lauf ist im Hintergrund fertig geworden. Hier sind die Ergebnisse." : `Der Lauf im Hintergrund endete mit: ${st.meldung || st.status}.`);
        laufAbhaken(id, st);
        onLaufFertig?.(gelaufen);
      }
    })();
    return () => { aus = true; };
    // Nur beim Öffnen dieser Applikation
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app.id]);

  const nochNichtGelaufen = stepsFor(app, uebersichtAktion).every((s) => !outs[s.id]);
  /** Schritte, aus deren JSON-Ergebnis Felder dieser Seite vorbelegt werden */
  const vorbelegungsSchritte = useCallback((seite: Block): Step[] => {
    const keys = new Set<string>();
    walk(seite.children ?? [], (b) => { if (isFieldType(b.type) && "aus" in b.props && b.props.aus.trim()) keys.add(b.props.aus.trim().split(".")[0].toLowerCase()); });
    return app.steps.filter((st) => keys.has(st.key.toLowerCase()));
  }, [app.steps]);
  /**
   * „Weiter“ ist gesperrt, solange ein Schritt läuft, der Felder vorbelegt (die Person soll die Werte sehen und
   * bestätigen), und solange Pflichtfelder fehlen, die der nächste automatische Schritt braucht (z. B. die Checkliste).
   */
  const sperre = useMemo((): { text: string; ziel?: number; keys?: string[] } => {
    const keys = new Set(fieldsOf(app).map((b) => b.props.aus.trim().split(".")[0].toLowerCase()).filter(Boolean));
    const st = app.steps.find((x) => keys.has(x.key.toLowerCase()) && (outs[x.id]?.status === "laeuft" || (outs[x.id]?.status === "wartet" && laeuft)));
    if (st) return { text: `Bitte warten, bis „${st.name}“ fertig ist.` };
    if (liest.size) return { text: "Die Datei wird noch gelesen\u00a0…" };
    // Fehlende Pflichtfelder benennen; eine Datei ohne lesbaren Text gilt als fehlend, mit eigenem Hinweis
    const benennen = (felder: Block[]) => felder.map((f) => {
      const k = (f.props as { key: string }).key, name = (f.props as { label: string }).label || k;
      return f.type === "file" && files[k] && !files[k].text.trim() ? `${name} (Datei ohne lesbaren Text)` : name;
    }).join(", ");
    const leer = (b: Block) => {
      if (!isFieldType(b.type) || !("pflicht" in b.props) || !istPflicht(b.props, werte)) return false;
      const k = (b.props as { key: string }).key;
      return b.type === "checkbox" ? !werte[k] : b.type === "file" ? !files[k]?.text?.trim() : b.type === "tabelle" ? !tabelleLesen(werte[k]).zeilen.length : !String(werte[k] ?? "").trim();
    };
    // Pflichtfelder der aktuellen Seite (App-Einstellung, Standard an)
    if (app.pflichtSperre && p) {
      const felder: Block[] = [];
      walk(p.children ?? [], (b) => { if (leer(b)) felder.push(b); });
      if (felder.length) return { text: `Bitte zuerst ausfüllen: ${benennen(felder)}.`, keys: felder.map((f) => (f.props as { key: string }).key) };
    }
    // Was „Weiter“ als Nächstes starten würde: die Ergebnisse oder den Lese-Schritt der nächsten Seite
    const i = akt + 1;
    const naechsteSteps = mitUebersicht && i === uebersichtIdx && nochNichtGelaufen ? stepsFor(app, uebersichtAktion)
      : eingabeSeiten[i] ? vorbelegungsSchritte(eingabeSeiten[i]).filter((x) => !outs[x.id]) : [];
    if (!naechsteSteps.length) return { text: "" };
    // Nur Felder auf Seiten vor dem Ziel zählen: was erst danach kommt, kann die Person hier noch gar nicht ausfüllen
    const seiteVon = (key: string) => eingabeSeiten.findIndex((s) => { let ja = false; walk(s.children ?? [], (b) => { if (isFieldType(b.type) && (b.props as { key: string }).key === key) ja = true; }); return ja; });
    const fehlend = new Set(fehlendePflichtfelder(app, naechsteSteps, werte, files).filter((k) => { const j = seiteVon(k); return j < 0 || j < i; }));
    if (!fehlend.size) return { text: "" };
    // Wo stehen die fehlenden Felder? Liegen sie auf einer anderen Seite, führt ein Knopf dorthin
    const felder = fieldsOf(app).filter((f) => fehlend.has(f.props.key));
    const ziel = eingabeSeiten.findIndex((s) => { let ja = false; walk(s.children ?? [], (b) => { if (isFieldType(b.type) && fehlend.has((b.props as { key: string }).key)) ja = true; }); return ja; });
    return { text: `Bitte zuerst ausfüllen: ${benennen(felder)}.`, ziel: ziel >= 0 && ziel !== akt ? ziel : undefined, keys: felder.map((f) => f.props.key) };
  }, [app, outs, laeuft, akt, p, mitUebersicht, uebersichtIdx, nochNichtGelaufen, uebersichtAktion, eingabeSeiten, vorbelegungsSchritte, liest, werte, files]);
  const weiterGesperrt = sperre.text;
  /** Klick auf das gesperrte „Weiter“: fehlende Pflichtfelder markieren und zum ersten führen */
  const sperreZeigen = () => {
    const keys = sperre.keys ?? [];
    if (!keys.length) return;
    setFehler(new Set(keys));
    if (sperre.ziel !== undefined) wechseln(sperre.ziel, keys[0]);
    else frame.current?.querySelector<HTMLElement>(feldZiel(keys[0]))?.focus();
  };
  /** Leere Pflichtfelder einer Eingabeseite (nur mit App-Einstellung „Weiter erst mit Pflichtfeldern“) */
  const seiteHatLuecke = useCallback((j: number) => {
    const seiteJ = eingabeSeiten[j];
    if (!app.pflichtSperre || !seiteJ) return false;
    let luecke = false;
    walk(seiteJ.children ?? [], (b) => {
      if (luecke || !isFieldType(b.type) || !("pflicht" in b.props) || !istPflicht(b.props, werte)) return;
      const k = (b.props as { key: string }).key;
      luecke = b.type === "checkbox" ? !werte[k] : b.type === "file" ? !files[k]?.text?.trim() : b.type === "tabelle" ? !tabelleLesen(werte[k]).zeilen.length : !String(werte[k] ?? "").trim();
    });
    return luecke;
  }, [app.pflichtSperre, eingabeSeiten, werte, files]);
  /** Punkt i anklickbar? Zurück immer; vorwärts nur bis zur erreichten Seite, ohne Sperre und ohne Lücken dazwischen */
  const erreichbar = useCallback((i: number) => {
    if (i <= akt) return true;
    if (!app.pflichtSperre) return !weiterGesperrt;
    if (weiterGesperrt) return false;
    if (i === akt + 1) return true;
    if (i > erreicht) return false;
    for (let j = akt; j < i; j++) if (seiteHatLuecke(j)) return false;
    return true;
  }, [akt, app.pflichtSperre, weiterGesperrt, erreicht, seiteHatLuecke]);
  erreichbarRef.current = erreichbar;
  /** Punkte und Tasten: der nächste Punkt verhält sich wie „Weiter“ (startet z. B. den Lese-Schritt der Prüfseite) */
  const blaettern = (i: number) => (i === akt + 1 ? weiterKlick(i) : wechseln(i));
  /** „Weiter“ in die Übersicht startet den Ablauf automatisch (einmal); Punkte und Bild-Tasten blättern nur. */
  const weiterKlick = (i: number) => {
    if (mitUebersicht && i === uebersichtIdx && nochNichtGelaufen && !laeuft && app.steps.length) { void starten("uebersicht", uebersichtAktion); return; }
    // Prüfseite: Braucht die nächste Seite ein KI-Ergebnis, das noch nicht da ist, startet der Lese-Schritt mit
    const fehlt = eingabeSeiten[i] ? vorbelegungsSchritte(eingabeSeiten[i]).filter((st) => !outs[st.id] && !laeuft) : [];
    if (fehlt.length) void starten(`vorbelegen:${fehlt[0].id}`, fehlt.map((st) => st.id).join(","), true);
    wechseln(i);
  };


  const ebenen = useMemo(() => {
    const out: Record<string, number> = {};
    let letzte = 0;
    walk(app.blocks, (b) => { if (b.type === "heading") { const e = Math.max(1, Math.min(b.props.level, letzte + 1)); out[b.id] = e; letzte = e; } });
    return out;
  }, [app.blocks]);

  const ctx: RunCtx = {
    werte,
    setWert: (k, v) => {
      setWerte((w) => ({ ...w, [k]: v }));
      setFehler((f) => { if (!f.has(k)) return f; const n = new Set(f); n.delete(k); return n; });
      // Die Person hat entschieden: Markierung „zu klären“ weg, der Hinweis bleibt als Herkunft stehen
      setHinweise((h) => (h[k]?.klaeren ? { ...h, [k]: { ...h[k], klaeren: false } } : h));
    },
    files, dateiInfo, dateiFehler, setDatei: (k, f) => void setDatei(k, f), fehler, hinweise, outs, laeuft, stoppt, ebenen, starten: (b, a) => void starten(b, a),
  };

  const renderList: RenderList = (blocks: Block[]) => inReihen(blocks, (b) => <BlockContent key={b.id} b={b} app={app} mode="run" renderList={renderList} />);

  // Passt eine Seite nicht auf den Bildschirm, wird sie stufenweise verdichtet:
  // 1 engere Abstände, 2 Einleitungstexte weg und Textfelder auf 3 Zeilen, 3 (Notfall) Textfelder auf 2 Zeilen.
  const [dicht, setDicht] = useState(0);
  useLayoutEffect(() => { setDicht(0); }, [ansicht]);
  useLayoutEffect(() => {
    const el = blatt.current;
    if (el && dicht < 3 && el.scrollHeight > el.clientHeight + 2) setDicht(dicht + 1);
  }, [ansicht, dicht]);
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    let w = el.clientWidth, h = el.clientHeight;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === w && el.clientHeight === h) return;
      w = el.clientWidth; h = el.clientHeight;
      setDicht(0);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Scrollt das Blatt trotzdem, zeigt eine Schattenkante unten an, dass es weitergeht (bis ganz unten gescrollt ist).
  const scrollKante = useCallback(() => {
    const el = blatt.current;
    if (!el) return;
    const weiter = el.scrollHeight > el.clientHeight + 2 && el.scrollTop + el.clientHeight < el.scrollHeight - 4;
    if (weiter) el.dataset.scrollt = "1"; else delete el.dataset.scrollt;
  }, []);
  useEffect(scrollKante);
  useEffect(() => {
    const el = blatt.current;
    if (!el) return;
    el.addEventListener("scroll", scrollKante, { passive: true });
    const ro = new ResizeObserver(scrollKante);
    ro.observe(el);
    return () => { el.removeEventListener("scroll", scrollKante); ro.disconnect(); };
  }, [ansicht, scrollKante]);

  // Nach dem Aufruf per Tastatur (Enter auf einer Kachel) soll der Fokus im Blatt stehen, nicht auf body.
  useEffect(() => {
    const a = document.activeElement;
    if (!a || a === document.body) blatt.current?.focus({ preventScroll: true });
  }, []);

  // Strg+Enter startet den Ablauf von überall auf der Seite, außer in Dialogen/Menüs und in fremden Eingabefeldern.
  const tasteRef = useRef<(e: KeyboardEvent) => void>(() => {});
  tasteRef.current = (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.key !== "Enter") return;
    const t = e.target as HTMLElement | null;
    if (document.querySelector("[role='dialog'], [role='alertdialog'], [role='menu'], [data-slot='popover-content']")) return;
    if (t?.closest("input, textarea, select, [contenteditable='true']") && !frame.current?.contains(t)) return;
    if ((imUeberblick || offen) && app.steps.length) { e.preventDefault(); void starten("uebersicht", uebersichtAktion); return; }
    let erster: Extract<Block, { type: "button" }> | undefined;
    // Erst ein Button auf der aktuellen Seite, sonst der erste der App.
    walk(p?.children ?? [], (b) => { if (!erster && b.type === "button") erster = b; });
    walk(app.blocks, (b) => { if (!erster && b.type === "button") erster = b; });
    if (erster) { e.preventDefault(); void starten(erster.id, erster.props.aktion); }
    else if (app.steps.length) { e.preventDefault(); void starten("uebersicht", uebersichtAktion); }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => tasteRef.current(e);
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, []);

  const mitPflicht = useMemo(() => { let ja = false; walk(p?.children ?? [], (b) => { if (isFieldType(b.type) && "pflicht" in b.props && istPflicht(b.props, werte)) ja = true; }); return ja; }, [p, werte]);

  const fuellen = useMemo(() => {
    if (!p) return false;
    // Genau ein großes Textfeld, oder ein Postfach bzw. eine Tabelle ohne Textfeld: das füllt die Höhe bis zur Blätterleiste und scrollt in
    // seinen Spalten, statt das ganze Blatt scrollen zu lassen
    let n = 0, post = false;
    walk(p.children ?? [], (b) => { if (b.type === "textarea") n++; if (b.type === "postfach" || b.type === "tabelle") post = true; });
    return n === 1 || (post && n === 0);
  }, [p]);

  // Ungesicherte Eingaben bzw. laufender Ablauf: vor dem Verlassen fragen
  const hatEingaben = Object.values(werte).some((v) => v !== "" && v !== false) || Object.keys(files).length > 0;
  // Läuft der Ablauf im Hub-Dienst, geht beim Verlassen nichts verloren (Eingaben und Ergebnis liegen dort)
  const ungesichert = !hintergrund && (!!laeuft || (hatEingaben && (!stand || stand !== JSON.stringify(werte) + Object.keys(files).join("|"))));
  // Seite verlassen: ein Lauf im Browser endet; ein Lauf im Hub-Dienst läuft weiter (Ergebnis beim nächsten Öffnen
  // und in Mein Hub), hier endet nur das Mitverfolgen. Abbrechen im Dienst nur über „Stoppen“.
  const verlassen = useCallback(() => { if (hintergrundRef.current) verfolgung.current++; else ctl.current?.abort(); }, []);
  useEffect(() => () => verlassen(), [verlassen]);

  // Unter der Leiste „Alle Ergebnisse“, nicht darüber: die Leiste klebt oben und reicht in den oberen Innenabstand
  const hinweisDienst = hintergrund && laeuft ? <p className="o-hintergrund" role="status">Läuft im Hub-Dienst weiter, auch wenn du diesen Tab schließt. Beim nächsten Öffnen der Applikation siehst du das Ergebnis.</p> : null;
  const linearTitel = (i: number) => (i === uebersichtIdx && mitUebersicht ? "Ergebnisse" : seitenTitel(eingabeSeiten[i], seiten.indexOf(eingabeSeiten[i])));
  const kIdx = offen ? kacheln.indexOf(offen) : -1;
  const geaendert = !!stand && stand !== JSON.stringify(werte) + Object.keys(files).join("|");
  gesperrtRef.current = weiterGesperrt;
  const naechste = akt + 1 < anzahl ? (akt + 1 === uebersichtIdx && mitUebersicht && nochNichtGelaufen ? "Ergebnisse erstellen" : `Weiter: ${linearTitel(akt + 1)}`) : undefined;

  // Mehrere Ergebnisse auf der sichtbaren Seite: Downloads gesammelt in einer festen Leiste unten statt unter jedem Ergebnis
  const ausgaben: { stepId: string; titel: string; pfad: string }[] = [];
  const sichtbar = offen ? offen.seite : imUeberblick ? undefined : p;
  if (sichtbar) walk(sichtbar.children ?? [], (b) => { if (b.type === "output" && b.props.quelle) ausgaben.push({ stepId: b.props.quelle, titel: b.props.titel || app.steps.find((s) => s.id === b.props.quelle)?.name || "Ergebnis", pfad: b.props.pfad ?? "" }); });
  const sammeln = ausgaben.length > 1;

  return (
    <RunContext.Provider value={ctx}>
      <div className="app-frame" style={themeStyle(app.theme)} ref={frame} data-dicht={dicht} data-fuellen={fuellen && !offen && !imUeberblick ? "1" : undefined}
        onKeyDown={(e) => {
          if (offen) blaetterTaste(e, kIdx, kacheln.length, (i) => oeffnen(kacheln[i].id));
          else blaetterTaste(e, akt, anzahl, (i) => { if (erreichbar(i)) blaettern(i); });
        }}>
        <Blatt id={ansicht} innerRef={blatt} className="app-inner innen-scroll" aria-label={offen ? offen.titel : imUeberblick ? "Ergebnisse" : linearTitel(akt)}>
          <SammelDownloads.Provider value={sammeln}>
          {!offen && hinweisDienst}
          {offen ? (
            <>
              <div className="e-zurueck"><button type="button" className="pg-btn" onClick={() => oeffnen(null)}><ChevronLeft aria-hidden="true" size={16} />Alle Ergebnisse</button></div>
              {hinweisDienst}
              {offen.seite ? renderList(offen.seite.children ?? [], `${offen.seite.id}:c`)
                : <OutputView app={app} titel={offen.titel} stepId={offen.stepIds[0]} stil="card" mode="run" />}
            </>
          ) : imUeberblick ? (
            <Uebersicht app={app} kacheln={kacheln} outs={outs} laeuft={!!laeuft} stoppt={stoppt} geaendert={geaendert}
              onStart={() => void starten("uebersicht", uebersichtAktion)} onOeffnen={oeffnen} />
          ) : p && <>
            <VorbelegungStand schritte={vorbelegungsSchritte(p)} outs={outs} laeuft={!!laeuft} onStart={(st) => void starten(`vorbelegen:${st.id}`, st.id, true)} />
            <AmpelUeberblick app={app} seite={p} werte={werte} onFeld={(k) => frame.current?.querySelector<HTMLElement>(feldZiel(k))?.focus()} />
            {renderList(p.children ?? [], `${p.id}:c`)}{mitPflicht && <p className="o-pflicht o-help"><em aria-hidden="true">*</em> Pflichtfeld</p>}</>}
          </SammelDownloads.Provider>
          {sammeln && <DownloadLeiste app={app} ausgaben={ausgaben} />}
        </Blatt>
        {offen ? (
          <Pager className="app-pager" label="Ergebnis" mehrzahl="Ergebnisse" seite={kIdx} anzahl={kacheln.length} titel={(i) => kacheln[i].titel}
            weiter={kacheln[kIdx + 1] ? `Weiter: ${kacheln[kIdx + 1].titel}` : undefined} onWechsel={(i) => oeffnen(kacheln[i].id)}
            ende="Alle Ergebnisse" onEnde={() => oeffnen(null)} />
        ) : (
          <>
          {weiterGesperrt && !laeuft && naechste && (
            <p className="o-sperre" role="status">
              {weiterGesperrt}
              {sperre.ziel !== undefined && <button type="button" onClick={() => wechseln(sperre.ziel!, fieldsOf(app).find((f) => weiterGesperrt.includes(f.props.label))?.props.key)}>Zur Seite „{linearTitel(sperre.ziel)}“</button>}
            </p>
          )}
          <Pager className="app-pager" seite={akt} anzahl={anzahl} titel={linearTitel} weiter={naechste} weiterKurz={naechste === "Ergebnisse erstellen" ? "Erstellen" : undefined} weiterGesperrt={weiterGesperrt} onGesperrt={sperre.keys?.length ? sperreZeigen : undefined} erreichbar={erreichbar} onWechsel={blaettern} onWeiter={() => weiterKlick(akt + 1)} />
          </>
        )}
      </div>
      {!eingebettet && <VerlassenSchutz ungesichert={ungesichert} laeuft={!!laeuft} blatt={blatt} onVerlassen={verlassen} />}
    </RunContext.Provider>
  );
});

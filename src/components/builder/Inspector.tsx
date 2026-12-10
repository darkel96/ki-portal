import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Copy, Trash } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { App, Block, PropsOf } from "@/lib/schema";
import { WISSEN_MODUS_LABEL, isFieldType } from "@/lib/schema";
import { QuellenEditor } from "./QuellenEditor";
import { allKeys, ausQuelle, cloneBlock, locate, removeVar, renameRefs, seiteMit, seitenTitel, seitenVon, setCols, slug, stepName, uniqueKey, varsIn, stepText } from "@/lib/model";
import { loadImage } from "@/lib/files";
import { BT } from "./catalog";
import { Check, Fld, PALETTES, Seg, Sel, Swatches, TextFld } from "./controls";
import type { Builder } from "./useBuilder";
import { useRechte } from "@/state/rechte";

const ALIGN: ["left" | "center" | "right", string][] = [["left", "Links"], ["center", "Mitte"], ["right", "Rechts"]];
const STATUS: [App["status"], string][] = [["entwurf", "Entwurf"], ["pruefung", "In Prüfung"], ["freigegeben", "Freigegeben"], ["gesperrt", "Gesperrt"]];
const SCHUTZ: [App["schutz"], string][] = [["oeffentlich", "Öffentlich"], ["intern", "Intern"], ["vertraulich", "Vertraulich"]];

function AppSettings({ b, alleBereiche }: { b: Builder; alleBereiche: string[] }) {
  const rechte = useRechte();
  const t = b.app.theme;
  const setTheme = <K extends keyof App["theme"]>(k: K, v: App["theme"][K]) => b.change((d) => { d.theme[k] = v; });
  return (
    <>
      <div className="insp-head"><h2>Applikation</h2></div>
      <Tabs defaultValue="allgemein" className="ki-teile">
        <TabsList variant="line" aria-label="Einstellungen der Applikation">
          <TabsTrigger value="allgemein">App</TabsTrigger>
          <TabsTrigger value="design">Gestaltung</TabsTrigger>
          <TabsTrigger value="wissen">Wissen</TabsTrigger>
          <TabsTrigger value="freigabe">Freigabe</TabsTrigger>
        </TabsList>
        <TabsContent value="allgemein" className="ki-teil" tabIndex={-1}>
          <Fld label="Bereich" htmlFor="insp-first" hint="Neuen Bereich einfach eintippen.">
            <Input id="insp-first" list="ap-bereiche" value={b.app.bereich} onChange={(e) => b.change((d) => { d.bereich = e.target.value; }, "bereich")} />
            <datalist id="ap-bereiche">{alleBereiche.map((x) => <option key={x} value={x} />)}</datalist>
          </Fld>
          <TextFld label="Kurzbeschreibung für die Kachel" multiline rows={3} value={b.app.beschreibung} onChange={(v) => b.change((d) => { d.beschreibung = v; }, "beschreibung")} />
          <Check label="„Weiter“ erst, wenn die Pflichtfelder der Seite ausgefüllt sind" checked={b.app.pflichtSperre} onChange={(v) => b.change((d) => { d.pflichtSperre = v; })} />
          <p className="hint" style={{ margin: 0 }}>Klick einen Baustein auf der Fläche an, um ihn zu bearbeiten, oder einen Seiten-Reiter für die Seite. Entf löscht den gewählten Baustein, Strg+Z macht rückgängig.</p>
        </TabsContent>
        <TabsContent value="design" className="ki-teil" tabIndex={-1}>
          <Swatches label="Akzentfarbe" value={t.accent} colors={PALETTES.akzent} onChange={(v) => setTheme("accent", v)} />
          <Swatches label="Hintergrund" value={t.bg} colors={PALETTES.grund} onChange={(v) => setTheme("bg", v)} />
          <Seg label="Schrift" value={t.font} options={[["sans", "Modern"], ["serif", "Klassisch"], ["display", "Markant"], ["mono", "Technisch"]]} onChange={(v) => setTheme("font", v)} />
          <Seg label="Ecken" value={t.radius} options={[["s", "Eckig"], ["m", "Leicht"], ["l", "Rund"]]} onChange={(v) => setTheme("radius", v)} />
          <Seg label="Breite" value={t.width} options={[["s", "Schmal"], ["m", "Normal"], ["l", "Breit"]]} onChange={(v) => setTheme("width", v)} />
        </TabsContent>
        <TabsContent value="wissen" className="ki-teil" tabIndex={-1}>
          <Sel label="Womit die KI arbeiten darf" value={b.app.wissen.modus} onChange={(v) => b.change((d) => { d.wissen.modus = v; })}
            options={Object.entries(WISSEN_MODUS_LABEL) as [App["wissen"]["modus"], string][]} />
          <p className="hint" style={{ margin: 0 }}>
            {b.app.wissen.modus === "eingaben" ? "Die KI nutzt nur, was die Person eingibt oder hochlädt, plus die Quellen und das Hintergrundwissen unten. Kein weiteres Wissen aus Microsoft 365, keine Internetsuche. Das ist eine Anweisung an Copilot, keine technische Sperre."
              : b.app.wissen.modus === "m365" ? "Die KI darf zusätzlich Dokumente, E-Mails und Chats aus Microsoft 365 heranziehen, auf die die angemeldete Person Zugriff hat. Keine Internetsuche."
              : "Die KI darf zusätzlich Wissen aus Microsoft 365 und die Internetsuche nutzen."}
            {" "}Einzelne KI-Schritte können davon abweichen (KI-Ablauf → Wissen).
          </p>
          <TextFld label="Hintergrundwissen für alle Schritte" multiline rows={4} value={b.app.wissen.text} placeholder="Richtlinien, Standardbedingungen, Produktdaten, Textbausteine …" onChange={(v) => b.change((d) => { d.wissen.text = v; }, "wissen-text")} />
          <span className="lbl">Wissensquellen für alle Schritte</span>
          <QuellenEditor id="app-quellen" quellen={b.app.wissen.quellen} onChange={(q) => b.change((d) => { d.wissen.quellen = q; }, "wissen-quellen")} />
          <p className="hint" style={{ margin: 0 }}>SharePoint-Bereiche und einzelne Dateien liest der Hub vor jedem Schritt aus und gibt passende Auszüge mit. Mit dem Lesezeichen landet eine Quelle in der Wissensbibliothek und ist in jeder App wählbar.</p>
        </TabsContent>
        <TabsContent value="freigabe" className="ki-teil" tabIndex={-1}>
          <Seg label="Status" value={b.app.status} options={rechte.darf("freigeben") ? STATUS : STATUS.filter(([k]) => k !== "freigegeben" || b.app.status === "freigegeben")} onChange={(v) => b.change((d) => { d.status = v; })} />
          {!rechte.darf("freigeben") && <p className="hint" style={{ margin: 0 }}>„Freigegeben“ kann nur eine Person mit Freigabe-Recht setzen.</p>}
          <TextFld label="Verantwortlich" value={b.app.owner} placeholder="Name oder Abteilung" onChange={(v) => b.change((d) => { d.owner = v; }, "owner")} />
          <Seg label="Schutzklasse der Daten" value={b.app.schutz} options={SCHUTZ} onChange={(v) => b.change((d) => { d.schutz = v; })} />
          <PersonenWahl label="Bearbeiten dürfen" hint={`${b.app.erstelltVon ? `Angelegt von ${b.app.erstelltVon}; diese Person und die Verwaltung dürfen immer.` : "Die Person, die die App anlegt, und die Verwaltung dürfen immer."} Ohne Auswahl darf jede Person mit Baukasten-Recht.`}
            werte={b.app.rechte.bearbeiten} onChange={(v) => b.change((d) => { d.rechte.bearbeiten = v; })} />
          <PersonenWahl label="Nutzen dürfen" hint="Ohne Auswahl dürfen alle. Wer bearbeiten darf, darf auch nutzen." werte={b.app.rechte.nutzen} onChange={(v) => b.change((d) => { d.rechte.nutzen = v; })} />
          <span className="hint">Version {b.app.version || 0}{b.app.geaendert ? `, zuletzt gespeichert ${new Date(b.app.geaendert).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" })}` : ", noch nicht gespeichert"}. Jedes Speichern erhöht die Version.</span>
        </TabsContent>
      </Tabs>
    </>
  );
}

/** Prüfseite: Feld aus dem JSON-Ergebnis eines KI-Schritts vorbelegen („schritt.pfad“), die Person korrigiert danach. */
function VorbelegungFld({ b, x }: { b: Builder; x: Block }) {
  const aus = (x.props as { aus: string }).aus;
  const [v, setV] = useState(aus);
  useEffect(() => setV(aus), [aus]);
  const json = b.app.steps.filter((s) => s.format === "json");
  if (!json.length && !aus) return null;
  const quelle = ausQuelle(b.app, v);
  const commit = () => b.change((d) => { const l = locate(d.blocks, x.id); if (l && isFieldType(l.b.type)) (l.b.props as { aus: string }).aus = v.trim(); });
  return (
    <Fld label="Vorbelegen aus KI-Ergebnis" htmlFor={`insp-aus-${x.id}`} hint={quelle ? `Sobald „${quelle.name}“ fertig ist, steht der Wert im Feld; die Person kann ihn ändern (Prüfseite).` : `Schritt-Variable und Pfad im JSON, z. B. „${json[0]?.key ?? "lesen"}.kunde“. Leer = keine Vorbelegung.`}>
      <Input id={`insp-aus-${x.id}`} list={`insp-aus-liste-${x.id}`} value={v} placeholder={json[0] ? `${json[0].key}.feldname` : ""} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }} />
      <datalist id={`insp-aus-liste-${x.id}`}>{json.map((s) => <option key={s.id} value={`${s.key}.`} />)}</datalist>
    </Fld>
  );
}

function KeyField({ b, x }: { b: Builder; x: Block }) {
  const key = (x.props as { key: string }).key;
  const [v, setV] = useState(key);
  useEffect(() => setV(key), [key]);
  const commit = () => b.change((d) => {
    const loc = locate(d.blocks, x.id);
    if (!loc || !isFieldType(loc.b.type)) return;
    const p = loc.b.props as PropsOf<"input">;
    const nk = uniqueKey(slug(v), allKeys(d, loc.b));
    if (nk !== p.key) renameRefs(d, p.key, nk);
    p.key = nk; p.keyAuto = false;
  });
  return (
    <Fld label="Kurzname für den KI-Ablauf" htmlFor="insp-key" hint={<>In der KI-Aufgabe steht dieses Feld als <code>{`{{${key}}}`}</code>.</>}>
      <Input id="insp-key" className="font-mono text-[13px]" value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }} />
    </Fld>
  );
}

/** Optionen als Rohtext: Erst beim Verlassen des Felds wird zerlegt, damit Leerzeichen und neue Zeilen tippbar bleiben. */
function OptionenFld({ werte, onCommit }: { werte: string[]; onCommit: (v: string[]) => void }) {
  const text = werte.join("\n");
  const [roh, setRoh] = useState(text);
  useEffect(() => setRoh(text), [text]);
  const commit = () => {
    const neu = roh.split("\n").map((s) => s.trim()).filter(Boolean);
    if (neu.join("\n") !== text) onCommit(neu);
    else setRoh(text);
  };
  return <TextFld label="Optionen (eine pro Zeile)" multiline rows={4} value={roh} onChange={setRoh} onBlur={commit} />;
}

/** Spalten einer Tabelle: Titel, Typ, Herkunft (KI-Ergebnis oder Eingabe), Summe; der Schlüssel folgt dem Titel */
function SpaltenFld({ b, x }: { b: Builder; x: Extract<Block, { type: "tabelle" }> }) {
  const sp = x.props.spalten;
  const setzen = (neu: typeof sp, coalesce?: string) => b.change((d) => {
    const l = locate(d.blocks, x.id);
    if (l?.b.type !== "tabelle") return;
    const vergeben = new Set<string>();
    l.b.props.spalten = neu.map((c) => { const k = uniqueKey(slug(c.titel || c.key), vergeben); vergeben.add(k); return { ...c, key: k }; });
  }, coalesce);
  const aendern = (i: number, teil: Partial<(typeof sp)[number]>, coalesce?: boolean) => setzen(sp.map((c, j) => (j === i ? { ...c, ...teil } : c)), coalesce ? `${x.id}:spalte:${i}` : undefined);
  const schieben = (i: number, dir: -1 | 1) => { const n = [...sp]; const j = i + dir; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; setzen(n); };
  return (
    <>
      <span className="lbl">Spalten</span>
      {sp.map((c, i) => (
        <div key={i} className="insp-proz">
          <TextFld label={`Spalte ${i + 1}`} value={c.titel} onChange={(v) => aendern(i, { titel: v }, true)} />
          <Seg label="Werte" value={c.art} options={[["ki", "Aus dem KI-Ergebnis"], ["eingabe", "Trägt die Person ein"]]} onChange={(v) => aendern(i, { art: v })} />
          <Seg label="Typ" value={c.typ} options={[["text", "Text"], ["zahl", "Zahl"], ["datum", "Datum"], ["zeilen", "Zeilen"]]} onChange={(v) => aendern(i, { typ: v, summe: v === "zahl" ? c.summe : false })} />
          {c.typ === "zeilen" && <TextFld label="Feste Auswahl (mit Komma getrennt)" value={(c.optionen ?? []).join(", ")} placeholder="z. B. Start"
            hint="Neben den anderen Zeilen der Tabelle zum Ankreuzen; gespeichert wird „2, 3“ oder die feste Auswahl."
            onChange={(v) => aendern(i, { optionen: v.split(",").map((o) => o.trim().slice(0, 40)).filter(Boolean).slice(0, 6) }, true)} />}
          {c.typ === "zahl" && <Check label="Summe unter der Spalte" checked={c.summe} onChange={(v) => aendern(i, { summe: v })} />}
          <span className="hint">Im JSON des KI-Schritts: <code>{c.key}</code></span>
          <div className="flex flex-wrap gap-1.5">
            <Button variant="ghost" size="sm" disabled={i === 0} onClick={() => schieben(i, -1)}><ArrowLeft size={14} aria-hidden="true" />Nach links</Button>
            <Button variant="ghost" size="sm" disabled={i === sp.length - 1} onClick={() => schieben(i, 1)}>Nach rechts<ArrowRight size={14} aria-hidden="true" /></Button>
            <Button variant="ghost" size="sm" disabled={sp.length <= 1} onClick={() => setzen(sp.filter((_, j) => j !== i))}>Entfernen</Button>
          </div>
        </div>
      ))}
      <div><Button variant="outline" size="sm" disabled={sp.length >= 20} onClick={() => setzen([...sp, { key: "spalte", titel: `Spalte ${sp.length + 1}`, typ: "zahl", art: "eingabe", summe: true }])}>Spalte hinzufügen</Button></div>
      <Check label="Werte aus dem KI-Ergebnis dürfen korrigiert werden" checked={x.props.kiBearbeitbar} onChange={(v) => b.change((d) => { const l = locate(d.blocks, x.id); if (l?.b.type === "tabelle") l.b.props.kiBearbeitbar = v; })} />
      <Check label="Zeilen von Hand ergänzen und löschen" checked={x.props.zeilenHinzufuegen} onChange={(v) => b.change((d) => { const l = locate(d.blocks, x.id); if (l?.b.type === "tabelle") l.b.props.zeilenHinzufuegen = v; })} />
      <Check label="Beim Ausfüllen weitere Zahlenspalten anlegen (z. B. je Mitarbeiter)" checked={x.props.spaltenHinzufuegen} onChange={(v) => b.change((d) => { const l = locate(d.blocks, x.id); if (l?.b.type === "tabelle") l.b.props.spaltenHinzufuegen = v; })} />
      <p className="hint" style={{ margin: 0 }}>Die Zeilen kommen aus einer Liste im JSON-Ergebnis eines KI-Schritts (unten „Vorbelegen aus“, z. B. „lesen.positionen“). Jedes Objekt der Liste ist eine Zeile, seine Schlüssel heißen wie die Spalten „Aus dem KI-Ergebnis“. Spätere Schritte bekommen die Tabelle als Markdown, mit Summen.</p>
    </>
  );
}

function PassBox({ b, x }: { b: Builder; x: Block }) {
  const P = x.props as PropsOf<"input">;
  const k = P.key.toLowerCase();
  if (!b.app.steps.length) return <div className="box"><span className="hint">Leg zuerst im KI-Ablauf einen Schritt an.</span></div>;
  return (
    <div className="box">
      <span className="text-[13px] font-semibold text-[var(--brand)]">An die KI übergeben</span>
      {b.app.steps.map((s, i) => {
        const inText = varsIn(stepText(s)).includes(k);
        return (
          <Check key={s.id} checked={s.autoAll || inText} disabled={s.autoAll && !inText}
            label={s.name.trim() ? `KI-Schritt ${i + 1}: ${s.name}` : `KI-Schritt ${i + 1}`} hint={s.autoAll && !inText ? "bekommt alle Eingaben automatisch" : undefined}
            onChange={(on) => b.change((d) => {
              const st = d.steps[i];
              if (on) { if (!varsIn(stepText(st)).includes(k)) st.prompt = (st.prompt.trim() ? st.prompt.replace(/\s+$/, "") + "\n\n" : "") + `${P.label}:\n{{${P.key}}}`; }
              else removeVar(st, P.key);
            })} />
        );
      })}
      <span className="hint">Ein Häkchen gibt „{P.label}“ an diesen Schritt weiter. Ohne Häkchen bekommt die KI dieses Feld nicht.</span>
    </div>
  );
}

/** Baustein auf eine andere Seite verschieben (ans Ende der Zielseite). */
function SeitenWahl({ b, id, onSeite }: { b: Builder; id: string; onSeite: (i: number) => void }) {
  const seiten = seitenVon(b.app);
  if (seiten.length < 2) return null;
  const hier = seiteMit(b.app, (x) => x.id === id);
  return (
    <Sel label="Steht auf Seite" value={seiten[hier]?.id ?? ""} options={seiten.map((p, i) => [p.id, `${i + 1}: ${seitenTitel(p, i)}`] as [string, string])}
      onChange={(ziel) => {
        const zi = seiten.findIndex((p) => p.id === ziel);
        if (zi < 0 || zi === hier) return;
        b.change((d) => {
          const l = locate(d.blocks, id);
          const zp = d.blocks.find((p) => p.id === ziel);
          if (!l || !zp) return;
          l.list.splice(l.i, 1);
          (zp.children ??= []).push(l.b);
        });
        onSeite(zi);
      }} />
  );
}

export function Inspector({ b, onDelete, bereiche, onSeite }: { b: Builder; onDelete: (id: string) => void; bereiche: string[]; onSeite: (i: number) => void }) {
  const loc = b.sel ? locate(b.app.blocks, b.sel) : null;
  const [bildMeldung, setBildMeldung] = useState("");
  if (!loc) return <aside className="panel insp" aria-label="Eigenschaften"><AppSettings b={b} alleBereiche={bereiche} /></aside>;
  const x = loc.b;
  const id = x.id;
  const set = (k: string, v: unknown, coalesce?: boolean) => b.change((d) => {
    const l = locate(d.blocks, id);
    if (l) (l.b.props as Record<string, unknown>)[k] = v;
  }, coalesce ? `${id}:${k}` : undefined);
  const P = x.props as Record<string, never>;
  const steps: [string, string][] = b.app.steps.map((s, i) => [s.id, stepName(s, i)]);
  const { label, icon: Icon } = BT[x.type];
  let f: React.ReactNode;
  switch (x.type) {
    case "seite": {
      const i = b.app.blocks.findIndex((p) => p.id === id);
      const n = b.app.blocks.length;
      const schieben = (dir: -1 | 1) => {
        b.change((d) => { const j = i + dir; if (j < 0 || j >= d.blocks.length) return; [d.blocks[i], d.blocks[j]] = [d.blocks[j], d.blocks[i]]; });
        onSeite(i + dir);
      };
      f = <>
        <TextFld id="insp-first" label="Titel der Seite" value={x.props.titel} onChange={(v) => set("titel", v, true)} />
        <p className="hint" style={{ margin: 0 }}>Der Titel steht in der App unten in der Seitenleiste und auf dem Weiter-Knopf der vorigen Seite. Jede Seite sollte ohne Scrollen auf einen Bildschirm passen.</p>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="outline" size="sm" disabled={i <= 0} onClick={() => schieben(-1)}><ArrowLeft size={14} aria-hidden="true" />Nach vorn</Button>
          <Button variant="outline" size="sm" disabled={i >= n - 1} onClick={() => schieben(1)}>Nach hinten<ArrowRight size={14} aria-hidden="true" /></Button>
        </div></>;
      break;
    }
    case "heading": f = <>
      <TextFld id="insp-first" label="Text" value={x.props.text} onChange={(v) => set("text", v, true)} />
      <Seg label="Größe" value={x.props.level} options={[[1, "Groß"], [2, "Mittel"], [3, "Klein"]]} onChange={(v) => set("level", v)} />
      <Seg label="Ausrichtung" value={x.props.align} options={ALIGN} onChange={(v) => set("align", v)} />
      <Swatches label="Farbe" value={x.props.color} colors={PALETTES.text} onChange={(v) => set("color", v)} /></>; break;
    case "text": f = <>
      <TextFld id="insp-first" label="Text" multiline rows={5} value={x.props.text} onChange={(v) => set("text", v, true)} />
      <Seg label="Größe" value={x.props.size} options={[["s", "Klein"], ["m", "Normal"], ["l", "Groß"]]} onChange={(v) => set("size", v)} />
      <Seg label="Ausrichtung" value={x.props.align} options={ALIGN} onChange={(v) => set("align", v)} />
      <Swatches label="Farbe" value={x.props.color} colors={PALETTES.text} onChange={(v) => set("color", v)} /></>; break;
    case "callout": f = <>
      <TextFld id="insp-first" label="Text" multiline value={x.props.text} onChange={(v) => set("text", v, true)} />
      <Seg label="Art" value={x.props.tone} options={[["info", "Info"], ["warn", "Achtung"], ["ok", "Tipp"]]} onChange={(v) => set("tone", v)} /></>; break;
    case "image": f = <>
      <Fld label="Bilddatei" htmlFor="insp-first" hint={bildMeldung || (x.props.src ? "Eine neue Datei ersetzt das Bild." : "PNG, JPG, WebP oder SVG. Große Bilder werden verkleinert.")}>
        <Input id="insp-first" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          try {
            const src = await loadImage(file);
            if (src.length > 400_000) { setBildMeldung("Das Bild ist auch verkleinert noch zu groß. Nutze ein kleineres Bild oder ein Logo als PNG/SVG."); return; }
            b.change((d) => { const l = locate(d.blocks, id); if (l?.b.type === "image") { l.b.props.src = src; if (!l.b.props.alt) l.b.props.alt = file.name.replace(/\.[^.]+$/, ""); } });
            setBildMeldung("");
          } catch { setBildMeldung("Die Datei konnte nicht als Bild gelesen werden."); }
        }} />
      </Fld>
      <TextFld label="Alternativtext" value={x.props.alt} placeholder="Was zeigt das Bild?" onChange={(v) => set("alt", v, true)} />
      <Seg label="Größe" value={x.props.size} options={[["s", "Klein"], ["m", "Mittel"], ["l", "Groß"], ["full", "Volle Breite"]]} onChange={(v) => set("size", v)} />
      <Seg label="Ausrichtung" value={x.props.align} options={ALIGN} onChange={(v) => set("align", v)} />
      {x.props.src && <Button variant="outline" size="sm" onClick={() => set("src", "")}>Bild entfernen</Button>}</>; break;
    case "spacer": f = <Seg label="Höhe" value={x.props.h} options={[[12, "Klein"], [24, "Mittel"], [48, "Groß"]]} onChange={(v) => set("h", v)} />; break;
    case "divider": f = <p className="hint" style={{ margin: 0 }}>Eine Trennlinie hat keine Einstellungen.</p>; break;
    case "section": f = <>
      <Swatches label="Hintergrund" value={x.props.bg} colors={PALETTES.grund} onChange={(v) => set("bg", v)} />
      <Seg label="Innenabstand" value={x.props.pad} options={[["s", "Klein"], ["m", "Mittel"], ["l", "Groß"]]} onChange={(v) => set("pad", v)} />
      <Check label="Rahmen anzeigen" checked={x.props.border} onChange={(v) => set("border", v)} /></>; break;
    case "columns": f = <>
      <Seg label="Spalten" value={x.props.count} options={[[2, "2 Spalten"], [3, "3 Spalten"]]} onChange={(v) => b.change((d) => { const l = locate(d.blocks, id); if (l) setCols(l.b, v); })} />
      <p className="hint" style={{ margin: 0 }}>Zieh Bausteine in die einzelnen Spalten. Auf schmalen Bildschirmen stehen die Spalten untereinander.</p></>; break;
    case "button": f = <>
      <TextFld id="insp-first" label="Beschriftung" value={x.props.text} onChange={(v) => set("text", v, true)} />
      <Sel label="Startet" value={x.props.aktion} onChange={(v) => set("aktion", v)}
        options={[["alle", "Alle KI-Schritte nacheinander"], ...steps.map(([sid, n]) => [sid, `Nur: ${n}`] as [string, string]), ...steps.slice(1).map(([sid, n]) => [`ab:${sid}`, `Ab: ${n} (bis zum Ende)`] as [string, string])]} />
      <p className="hint" style={{ margin: 0 }}>Braucht ein Schritt das Ergebnis eines früheren, muss dieser vorher gelaufen sein. Pflichtfelder werden nur für die gestarteten Schritte geprüft.</p>
      <Seg label="Stil" value={x.props.stil} options={[["filled", "Gefüllt"], ["outline", "Umrandet"]]} onChange={(v) => set("stil", v)} />
      <Seg label="Ausrichtung" value={x.props.align} options={ALIGN} onChange={(v) => set("align", v)} />
      <Swatches label="Farbe" value={x.props.color} colors={PALETTES.akzent} onChange={(v) => set("color", v)} /></>; break;
    case "chat": f = <>
      <TextFld id="insp-first" label="Titel" value={x.props.titel} onChange={(v) => set("titel", v, true)} />
      <Sel label="Experte (KI-Schritt)" value={x.props.quelle || "__none"} onChange={(v) => set("quelle", v === "__none" ? "" : v)} options={[["__none", "Bitte wählen"], ...steps]} />
      <TextFld label="Begrüßung" multiline rows={2} value={x.props.begruessung} onChange={(v) => set("begruessung", v, true)} />
      <TextFld label="Platzhalter im Eingabefeld" value={x.props.platzhalter} onChange={(v) => set("platzhalter", v, true)} />
      <Check label="Folgefragen als Karten unter der Antwort anbieten" checked={x.props.folgefragen} onChange={(v) => set("folgefragen", v)} />
      <Check label="Rückfragen des Experten als Karte mit Auswahl anbieten" checked={x.props.rueckfragen !== false} onChange={(v) => set("rueckfragen", v)} />
      <Check label="Experte eröffnet das Gespräch selbst (KI statt fester Begrüßung)" checked={x.props.autostart} onChange={(v) => set("autostart", v)} />
      <p className="hint" style={{ margin: 0 }}>Rolle, Wissen, Quellen und Wissensmodus des Experten stehen am KI-Schritt. Sein Prompt darf {"{{frage}}"} und {"{{verlauf}}"} enthalten; fehlen sie, hängt der Chat Verlauf und Frage automatisch an. Der Schritt läuft nie im Durchlauf, nur auf Frage.</p></>; break;
    case "aufgaben": f = <>
      <TextFld id="insp-first" label="Titel" value={x.props.titel} onChange={(v) => set("titel", v, true)} />
      <Sel label="Aufgaben aus dem Ergebnis von" value={x.props.quelle || "__none"} onChange={(v) => set("quelle", v === "__none" ? "" : v)} options={[["__none", "Bitte wählen"], ...steps]} />
      <Seg label="Wohin" value={x.props.ziel} options={[["planner", "Team-Aufgaben (Planner)"], ["todo", "Meine Aufgaben (To Do)"]]} onChange={(v) => set("ziel", v)} />
      <TextFld label={x.props.ziel === "planner" ? "Plan (vorgewählt, optional)" : "Liste (vorgewählt, optional)"} value={x.props.plan} placeholder={x.props.ziel === "planner" ? "z. B. KTE Projekt" : "leer = „Aufgaben“"} onChange={(v) => set("plan", v, true)} />
      {x.props.ziel === "planner" && <TextFld label="Bucket (vorgewählt, optional)" value={x.props.bucket} placeholder="leer = erster Bucket" onChange={(v) => set("bucket", v, true)} />}
      <p className="hint" style={{ margin: 0 }}>Die KI liest die offenen Aufgaben aus dem Ergebnis (Titel, Fälligkeit, Zuständig, Priorität, Notiz). Die Person prüft und ändert sie in einer Tabelle und kann Ziel und Plan noch wechseln; Aufgaben mit gleichem Titel, die es schon gibt, sind abgewählt. Planner zeigt die Aufgaben in Teams im Plan des Teams, To Do unter „Meine Aufgaben“. Braucht die Zustimmung zu Tasks.ReadWrite (einmal im Anmeldefenster).</p></>; break;
    case "postfach": f = <>
      <TextFld id="insp-first" label="Titel" value={x.props.titel} onChange={(v) => set("titel", v, true)} />
      <Seg label="Nachrichten je Seite" value={x.props.anzahl} options={[[10, "10"], [25, "25"], [50, "50"]]} onChange={(v) => set("anzahl", v)} />
      <Check label="Vorschau des Inhalts in der Liste" checked={x.props.vorschau} onChange={(v) => set("vorschau", v)} />
      <span className="lbl">Prozeduren (vordefiniert)</span>
      {x.props.prozeduren.map((p, k) => (
        <div key={k} className="insp-proz">
          <TextFld label="Name" value={p.name} onChange={(v) => set("prozeduren", x.props.prozeduren.map((q, j) => (j === k ? { ...q, name: v } : q)), true)} />
          <TextFld label="Thema oder Suchbegriffe" value={p.thema} onChange={(v) => set("prozeduren", x.props.prozeduren.map((q, j) => (j === k ? { ...q, thema: v } : q)), true)} />
          <Sel label="Zeitraum" value={String(p.tage)} options={[["7", "7 Tage"], ["14", "14 Tage"], ["30", "30 Tage"], ["60", "60 Tage"], ["90", "90 Tage"], ["180", "180 Tage"]]} onChange={(v) => set("prozeduren", x.props.prozeduren.map((q, j) => (j === k ? { ...q, tage: Number(v) } : q)))} />
          <TextFld label="Zielordner" value={p.zielordner} onChange={(v) => set("prozeduren", x.props.prozeduren.map((q, j) => (j === k ? { ...q, zielordner: v } : q)), true)} />
          <Check label="KI wählt thematisch (sonst nur Wortsuche)" checked={p.ki} onChange={(v) => set("prozeduren", x.props.prozeduren.map((q, j) => (j === k ? { ...q, ki: v } : q)))} />
          <Check label="Nur im Posteingang suchen" checked={p.suchOrdner.length === 1 && p.suchOrdner[0]!.toLowerCase() === "posteingang"} onChange={(v) => set("prozeduren", x.props.prozeduren.map((q, j) => (j === k ? { ...q, suchOrdner: v ? ["Posteingang"] : [] } : q)))} />
          {!(p.suchOrdner.length === 1 && p.suchOrdner[0]!.toLowerCase() === "posteingang") && (
            <TextFld label="Suchen in (Ordnerpfade, mit Komma)" value={p.suchOrdner.join(", ")} placeholder="leer = alle Ordner; z. B. Posteingang, Posteingang/Projekte"
              hint="Jeder Ordner zählt ohne seine Unterordner. Wer die Prozedur ausführt, kann die Auswahl im Postfach noch ändern."
              onChange={(v) => set("prozeduren", x.props.prozeduren.map((q, j) => (j === k ? { ...q, suchOrdner: v.split(",").map((t) => t.trimStart()).slice(0, 50) } : q)), true)} />
          )}
          <Button variant="ghost" size="sm" onClick={() => set("prozeduren", x.props.prozeduren.filter((_, j) => j !== k))}>Prozedur entfernen</Button>
        </div>
      ))}
      <div><Button variant="outline" size="sm" disabled={x.props.prozeduren.length >= 10} onClick={() => set("prozeduren", [...x.props.prozeduren, { name: "Aufräumen", thema: "", tage: 30, zielordner: "", ki: true, suchOrdner: ["Posteingang"] }])}>Prozedur hinzufügen</Button></div>
      <p className="hint" style={{ margin: 0 }}>Postfach der angemeldeten Person wie in Outlook. KI zur geöffneten Mail (Zusammenfassung, Antwortentwurf, Aufgaben, freie Frage) und Prozeduren, die Mails zu einem Thema in einen Ordner ablegen; die Auswahl wird vorher bestätigt. Lesen mit Mail.Read; Verschieben, Ordner und Entwürfe brauchen die Zustimmung zu Mail.ReadWrite. Ohne Copilot-Anbindung ein Beispielpostfach.</p></>; break;
    case "output": f = <>
      <TextFld id="insp-first" label="Titel" value={x.props.titel} onChange={(v) => set("titel", v, true)} />
      <Sel label="Zeigt das Ergebnis von" value={x.props.quelle || "__none"} onChange={(v) => set("quelle", v === "__none" ? "" : v)} options={[["__none", "Bitte wählen"], ...steps]} />
      <Seg label="Stil" value={x.props.stil} options={[["card", "Karte"], ["plain", "Schlicht"]]} onChange={(v) => set("stil", v)} />
      {b.app.steps.find((s) => s.id === x.props.quelle)?.format === "json" && (
        <TextFld label="Nur diesen Teil zeigen" value={x.props.pfad} placeholder="z. B. bericht oder produkte.wartung" onChange={(v) => set("pfad", v, true)} />
      )}</>; break;
    default: {
      const fp = x.props as PropsOf<"select">;
      f = <>
        <TextFld id="insp-first" label="Bezeichnung" value={fp.label} onChange={(v) => b.change((d) => {
          const l = locate(d.blocks, id);
          if (!l || !isFieldType(l.b.type)) return;
          const p = l.b.props as PropsOf<"input">;
          p.label = v;
          if (p.keyAuto) { const nk = uniqueKey(slug(v), allKeys(d, l.b)); if (nk !== p.key) { renameRefs(d, p.key, nk); p.key = nk; } }
        }, `${id}:label`)} />
        <KeyField b={b} x={x} />
        {["input", "textarea", "number"].includes(x.type) && <TextFld label="Beispiel im leeren Feld (grau)" value={P.placeholder ?? ""} onChange={(v) => set("placeholder", v, true)} />}
        {(x.type === "select" || x.type === "radio") && <OptionenFld werte={fp.optionen} onCommit={(v) => set("optionen", v)} />}
        {x.type === "textarea" && <Seg label="Höhe" value={x.props.rows} options={[[3, "Klein"], [5, "Mittel"], [9, "Groß"]]} onChange={(v) => set("rows", v)} />}
        <TextFld label="Hilfetext" value={fp.hilfe} placeholder="Optional, steht unter dem Feld" onChange={(v) => set("hilfe", v, true)} />
        {x.type === "tabelle" && <SpaltenFld b={b} x={x} />}
        {x.type !== "file" && x.type !== "tabelle" && <TextFld label="Beispielwert zum Testen" multiline={x.type === "textarea"} value={fp.beispiel} onChange={(v) => set("beispiel", v, true)} />}
        {x.type === "file" && <>
          <Seg label="Übergabe an die KI" value={x.props.uebergabe} options={[["text", "Inhalt als Text"], ["referenz", "Als Datei (Copilot)"]]} onChange={(v) => set("uebergabe", v)} />
          <p className="hint" style={{ margin: 0 }}>Gelesen werden Word (.docx), Excel (.xlsx), PDF und Textdateien. „Als Datei“ bedeutet: Die zentrale KI-Anbindung legt die Datei in OneDrive ab und übergibt Copilot einen Verweis.</p></>}
        <Check label="Pflichtfeld" checked={fp.pflicht} onChange={(v) => set("pflicht", v)} />
        {!fp.pflicht && <TextFld label="Pflicht, wenn …" value={fp.pflichtWenn ?? ""} placeholder="z. B. terminierung=Rückwärts vom Liefertermin" mono
          hint="Nur Pflicht, wenn ein anderes Feld diesen Wert hat: Schlüssel des Felds, Gleichheitszeichen, Wert. Leer = nie."
          onChange={(v) => set("pflichtWenn", v, true)} />}
        {x.type !== "file" && <VorbelegungFld b={b} x={x} />}
        <PassBox b={b} x={x} />
      </>;
    }
  }
  return (
    <aside className="panel insp" aria-label="Eigenschaften">
      <div className="insp-head"><span className="g" aria-hidden="true"><Icon size={15} /></span><h2>{label}</h2></div>
      <div className="flex flex-wrap gap-1.5">
        <Button variant="outline" size="sm" onClick={() => b.setSel(null)}>App-Einstellungen</Button>
        <Button variant="outline" size="sm" onClick={() => b.change((d) => { const l = locate(d.blocks, id); if (l) { const c = cloneBlock(l.b, d); l.list.splice(l.i + 1, 0, c); } })}><Copy size={14} aria-hidden="true" />Duplizieren</Button>
        <Button variant="outline" size="sm" className="text-destructive" onClick={() => onDelete(id)}><Trash size={14} aria-hidden="true" />Löschen</Button>
      </div>
      {f}
      {x.type !== "seite" && <SeitenWahl b={b} id={id} onSeite={onSeite} />}
    </aside>
  );
}

/** Personen aus der Rechteliste ankreuzen (E-Mails); zusätzlich freie E-Mail-Adresse */
function PersonenWahl({ label, hint, werte, onChange }: { label: string; hint: string; werte: string[]; onChange: (v: string[]) => void }) {
  const { personen: alle } = useRechte();
  const [neu, setNeu] = useState("");
  const hat = (e: string) => werte.some((x) => x.toLowerCase() === e.toLowerCase());
  const umschalten = (e: string) => onChange(hat(e) ? werte.filter((x) => x.toLowerCase() !== e.toLowerCase()) : [...werte, e]);
  const personen = [...alle.map((n) => ({ email: n.email, name: n.name })), ...werte.filter((e) => !alle.some((n) => n.email.toLowerCase() === e.toLowerCase())).map((e) => ({ email: e, name: "" }))];
  return (
    <Fld label={label}>
      <div className="pw-liste">
        {personen.length === 0 && <span className="hint">Noch keine Person angemeldet.</span>}
        {personen.map((p) => (
          <label key={p.email} className="pw-person">
            <input type="checkbox" checked={hat(p.email)} onChange={() => umschalten(p.email)} />
            <span>{p.name || p.email}{p.name ? <span className="hint"> {p.email}</span> : null}</span>
          </label>
        ))}
        <form className="pw-neu" onSubmit={(e) => { e.preventDefault(); const v = neu.trim().toLowerCase(); if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && !hat(v)) { onChange([...werte, v]); setNeu(""); } }}>
          <Input value={neu} onChange={(e) => setNeu(e.target.value)} placeholder="E-Mail ergänzen" aria-label={`${label}: E-Mail ergänzen`} className="h-8 text-[13px]" />
          <Button type="submit" variant="outline" size="sm">Hinzufügen</Button>
        </form>
      </div>
      <p className="hint" style={{ margin: 0 }}>{hint}</p>
    </Fld>
  );
}

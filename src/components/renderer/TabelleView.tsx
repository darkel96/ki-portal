import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Plus, X } from "lucide-react";
import type { Block } from "@/lib/schema";
import { alleSpalten, summeVon, tabelleLesen, tabelleSchreiben, zahlText, zusatzKey, type Spalte, type TabWert } from "@/lib/tabelle";
import { useRun } from "./runContext";
import type { Mode } from "./BlockContent";

/**
 * Tabelle mit Zeilen aus einem KI-Ergebnis und Spalten zum Eintragen. Kopfzeile und Summenzeile bleiben stehen,
 * die Zeilen scrollen in sich. Enter springt in dieselbe Spalte der nächsten Zeile.
 */
export function TabelleView({ b, mode }: { b: Extract<Block, { type: "tabelle" }>; mode: Mode }) {
  const run = useRun();
  const P = b.props;
  const id = `in-${P.key}`;
  const aktiv = mode === "run" && !!run;
  const w: TabWert = aktiv ? tabelleLesen(run!.werte[P.key]) : { zeilen: [{}, {}], zusatz: [] };
  const spalten = alleSpalten(P, w);
  const err = run?.fehler.has(P.key);
  const [neueSpalte, setNeueSpalte] = useState<string | null>(null);
  const setzen = (n: TabWert) => run?.setWert(P.key, tabelleSchreiben(n));
  const zelle = (zi: number, key: string, v: string) => setzen({ ...w, zeilen: w.zeilen.map((z, i) => (i === zi ? { ...z, [key]: v } : z)) });
  const bearbeitbar = (s: Spalte) => aktiv && (s.art === "eingabe" || P.kiBearbeitbar);
  const summen = spalten.some((s) => s.summe && s.typ === "zahl");
  const spalteAnlegen = () => {
    const t = (neueSpalte ?? "").trim().slice(0, 60);
    if (t && !spalten.some((s) => s.key === zusatzKey(t))) setzen({ ...w, zusatz: [...w.zusatz, t] });
    setNeueSpalte(null);
  };
  const enter = (e: KeyboardEvent<HTMLInputElement>, zi: number, si: number) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const tabelle = e.currentTarget.closest("table");
    tabelle?.querySelector<HTMLInputElement>(`input[data-zelle="${zi + (e.shiftKey ? -1 : 1)}:${si}"]`)?.focus();
  };
  const hilfe = P.hilfe ? <span className="o-help" id={`${id}-hilfe`}>{P.hilfe}</span> : null;
  // Hinweis aus dem Lese-Schritt (vorbelegung.ts), z. B. der Stundenabgleich der GU-Kalkulation; steht über dem Hilfetext
  const ki = aktiv ? run!.hinweise[P.key] : undefined;
  const hinweis = ki?.hinweis || ki?.klaeren
    ? <span className={`o-help o-ki-hinweis ${ki.klaeren ? "klaeren" : ""}`} id={`${id}-hinweis`}>{ki.klaeren && <b className="o-klaeren-marke">Zu klären</b>}{ki.hinweis || "Nicht eindeutig gelesen. Bitte prüfen."}</span>
    : null;
  return (
    <div className={`o-field o-tab ${err ? "err" : ""}`} data-key={P.key}>
      <span className="o-lbl" id={`${id}-titel`}>{P.label}{P.pflicht && <em aria-hidden="true">*</em>}</span>
      {aktiv && !w.zeilen.length ? (
        <p className="o-muted o-tab-leer">{P.aus.trim() ? "Noch keine Zeilen. Sie kommen aus der eingelesenen Datei, sobald der KI-Schritt gelaufen ist." : "Noch keine Zeilen."}</p>
      ) : (
        <div className="o-tab-rahmen innen-scroll" role="region" aria-labelledby={`${id}-titel`} tabIndex={-1}>
          <table className="o-tab-tabelle" aria-describedby={[hinweis ? `${id}-hinweis` : "", hilfe ? `${id}-hilfe` : ""].filter(Boolean).join(" ") || undefined}>
            <thead>
              <tr>
                {spalten.map((s) => (
                  <th key={s.key} scope="col" data-typ={s.typ} data-art={s.art}>
                    <span>{s.titel}</span>
                    {aktiv && s.key.startsWith("z_") && w.zusatz.some((t) => zusatzKey(t) === s.key) && (
                      <button type="button" className="o-tab-weg" aria-label={`Spalte „${s.titel}“ entfernen`}
                        onClick={() => setzen({ zeilen: w.zeilen.map((z) => { const { [s.key]: _, ...rest } = z; return rest; }), zusatz: w.zusatz.filter((t) => zusatzKey(t) !== s.key) })}><X size={12} aria-hidden="true" /></button>
                    )}
                  </th>
                ))}
                {aktiv && P.zeilenHinzufuegen && <th className="o-tab-aktion"><span className="sr-only">Zeile entfernen</span></th>}
              </tr>
            </thead>
            <tbody>
              {w.zeilen.map((z, zi) => (
                <tr key={zi}>
                  {spalten.map((s, si) => (
                    <td key={s.key} data-typ={s.typ} data-art={s.art}>
                      {bearbeitbar(s) && s.typ === "zeilen" ? (
                        <ZeilenAuswahl s={s} spalten={spalten} w={w} zi={zi} feld={P.key} onChange={(v) => zelle(zi, s.key, v)} />
                      ) : bearbeitbar(s) ? (
                        <input type={s.typ === "datum" ? "date" : "text"} inputMode={s.typ === "zahl" ? "decimal" : undefined} value={z[s.key] ?? ""}
                          aria-label={`${s.titel}, Zeile ${zi + 1}`} data-zelle={`${zi}:${si}`} autoComplete="off"
                          onChange={(e) => zelle(zi, s.key, e.target.value)} onKeyDown={(e) => enter(e, zi, si)} />
                      ) : <span>{z[s.key] ?? ""}</span>}
                    </td>
                  ))}
                  {aktiv && P.zeilenHinzufuegen && (
                    <td className="o-tab-aktion">
                      <button type="button" className="o-tab-weg" aria-label={`Zeile ${zi + 1} entfernen`} onClick={() => setzen({ ...w, zeilen: w.zeilen.filter((_, i) => i !== zi) })}><X size={13} aria-hidden="true" /></button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            {summen && (
              <tfoot>
                <tr>
                  {spalten.map((s, si) => <td key={s.key} data-typ={s.typ}>{s.summe && s.typ === "zahl" ? zahlText(summeVon(w.zeilen, s.key)) : si === 0 ? "Summe" : ""}</td>)}
                  {aktiv && P.zeilenHinzufuegen && <td className="o-tab-aktion" />}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
      {aktiv && (P.zeilenHinzufuegen || P.spaltenHinzufuegen) && (
        <div className="o-tab-knoepfe">
          {P.zeilenHinzufuegen && <button type="button" className="o-chat-knopf" onClick={() => setzen({ ...w, zeilen: [...w.zeilen, {}] })}><Plus size={13} aria-hidden="true" />Zeile hinzufügen</button>}
          {P.spaltenHinzufuegen && (neueSpalte === null
            ? <button type="button" className="o-chat-knopf" onClick={() => setNeueSpalte("")}><Plus size={13} aria-hidden="true" />Spalte hinzufügen</button>
            : <form className="o-tab-neu" onSubmit={(e) => { e.preventDefault(); spalteAnlegen(); }}>
                <input autoFocus value={neueSpalte} maxLength={60} placeholder="Titel, z. B. Name des Mitarbeiters" aria-label="Titel der neuen Spalte"
                  onChange={(e) => setNeueSpalte(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setNeueSpalte(null); }} />
                <button type="submit" className="o-chat-knopf">Anlegen</button>
                <button type="button" className="o-chat-knopf" onClick={() => setNeueSpalte(null)}>Abbrechen</button>
              </form>)}
        </div>
      )}
      {hinweis}
      {hilfe}
      {err && <span className="o-err" id={`${id}-fehler`}>Die Tabelle braucht mindestens eine Zeile.</span>}
    </div>
  );
}

/**
 * Zelle vom Typ „zeilen“: Klick öffnet eine Liste der übrigen Zeilen zum Ankreuzen, dazu die festen Optionen
 * (z. B. „Start“). Gespeichert wird wie bisher Text: „2, 3“ (aufsteigend) oder die feste Option.
 */
function ZeilenAuswahl({ s, spalten, w, zi, feld, onChange }: { s: Spalte; spalten: Spalte[]; w: TabWert; zi: number; feld: string; onChange: (v: string) => void }) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const knopf = useRef<HTMLButtonElement>(null), liste = useRef<HTMLDivElement>(null);
  const optionen = s.optionen ?? [];
  const textKey = s.zeilenText || spalten.find((x) => x.typ === "text" && x.key !== s.key && x.key !== s.zeilenNr)?.key || "";
  const nrVon = (i: number) => ((s.zeilenNr ? w.zeilen[i][s.zeilenNr] : "") || String(i + 1)).trim();
  const ohne = (s.ohne ?? []).map((o) => o.toLowerCase());
  const zeilen = w.zeilen.map((z, i) => ({ nr: nrVon(i), text: textKey ? z[textKey] ?? "" : "", aus: ohne.includes((z[s.key] ?? "").trim().toLowerCase()) }))
    .filter((z, i) => i !== zi && z.nr && !z.aus);
  const wert = (w.zeilen[zi][s.key] ?? "").trim();
  const fest = optionen.find((o) => o.toLowerCase() === wert.toLowerCase());
  const gewaehlt = fest ? [] : wert.split(/[\s,;]+/).filter(Boolean);
  const name = (nr: string) => { const i = w.zeilen.findIndex((_, j) => nrVon(j) === nr); const t = i >= 0 && textKey ? w.zeilen[i][textKey] : ""; return t ? `${nr} ${t}` : nr; };
  const anzeige = fest ?? gewaehlt.map(name).join("; ");
  const sortiert = (l: string[]) => [...new Set(l)].sort((a, b) => (parseFloat(a) || 0) - (parseFloat(b) || 0) || a.localeCompare(b));
  const umschalten = (nr: string) => onChange(sortiert(gewaehlt.includes(nr) ? gewaehlt.filter((x) => x !== nr) : [...gewaehlt, nr]).join(", "));
  const zu = () => { setPos(null); knopf.current?.focus(); };
  useEffect(() => {
    if (!pos) return;
    const weg = (e: MouseEvent) => { if (!liste.current?.contains(e.target as Node) && !knopf.current?.contains(e.target as Node)) setPos(null); };
    const taste = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") zu(); };
    document.addEventListener("mousedown", weg);
    document.addEventListener("keydown", taste);
    liste.current?.querySelector<HTMLInputElement>("input")?.focus();
    return () => { document.removeEventListener("mousedown", weg); document.removeEventListener("keydown", taste); };
  }, [pos]);
  const oeffnen = () => {
    const r = knopf.current!.getBoundingClientRect();
    const hoehe = Math.min(360, 96 + (optionen.length + zeilen.length) * 30);
    setPos({ top: r.bottom + hoehe > window.innerHeight - 8 ? Math.max(8, r.top - hoehe) : r.bottom, left: Math.min(r.left, window.innerWidth - 328) });
  };
  return (
    <>
      <button type="button" ref={knopf} className="o-zeilen-knopf" data-wert={wert} title={anzeige || undefined} aria-haspopup="dialog" aria-expanded={!!pos}
        aria-label={`${s.titel}, Zeile ${zi + 1}: ${fest ?? (gewaehlt.length ? `nach Zeile ${gewaehlt.join(", ")}` : "nichts gewählt")}`} onClick={() => (pos ? setPos(null) : oeffnen())}>
        {anzeige || <span className="o-muted">Auswählen …</span>}
      </button>
      {pos && (
        <div ref={liste} className="o-zeilen-pop" role="dialog" aria-label={`${s.titel}, Zeile ${zi + 1}`} style={{ top: pos.top, left: pos.left }}>
          {optionen.length > 0 && (
            <div className="o-zeilen-gruppe">
              {optionen.map((o) => (
                <label key={o}><input type="checkbox" name={`${feld}-${zi}-${s.key}-fest`} checked={fest === o} onChange={() => onChange(fest === o ? "" : o)} />{o}</label>
              ))}
            </div>
          )}
          <div className="o-zeilen-gruppe" role="group" aria-label="Zeilen, die vorher fertig sein müssen">
            {zeilen.length ? zeilen.map((z) => (
              <label key={z.nr}><input type="checkbox" checked={gewaehlt.includes(z.nr)} onChange={() => umschalten(z.nr)} /><b>{z.nr}</b>{z.text}</label>
            )) : <span className="o-muted">Keine weiteren Zeilen.</span>}
          </div>
          <div className="o-zeilen-fuss">
            <button type="button" className="o-chat-knopf" onClick={() => onChange("")}>Leeren</button>
            <button type="button" className="o-chat-knopf" onClick={zu}>Fertig</button>
          </div>
        </div>
      )}
    </>
  );
}

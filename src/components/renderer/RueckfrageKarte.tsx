import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Check } from "lucide-react";
import { rueckfragenAntwort, type Rueckfrage } from "@/lib/rueckfragen";

const EIGEN = "\u0000eigen";

/**
 * Rückfragen des Experten als Karte: je Frage Vorschläge zum Anklicken (nochmal klicken nimmt die Wahl zurück) und „Eigene Antwort“,
 * ohne Vorschläge nur das Textfeld. Eine Frage mit „wenn“ erscheint erst, wenn die frühere Antwort passt. Pflicht ist, was der Experte nicht als optional kennzeichnet; optionale Fragen dürfen offen bleiben
 * und gehen als „keine Angabe“ zurück. „Antworten“ schickt alles gebündelt als eine Nachricht, „Abbrechen“ schließt die Karte.
 */
export function RueckfrageKarte({ fragen, onAntwort, onAbbrechen }: { fragen: Rueckfrage[]; onAntwort: (text: string) => void; onAbbrechen: () => void }) {
  const [wahl, setWahl] = useState<(string | null)[]>(() => fragen.map(() => null));
  const [eigen, setEigen] = useState<string[]>(() => fragen.map(() => ""));
  const frei = (i: number) => fragen[i].optionen.length === 0 || wahl[i] === EIGEN;
  const antwort = (i: number) => (frei(i) ? eigen[i].trim() : wahl[i] ?? "");
  // Fragen, die nur bei einer bestimmten früheren Antwort gelten, erscheinen erst dann (und zählen vorher nicht als Pflicht)
  const gilt = (i: number): boolean => { const w = fragen[i].wenn; return !w || (w.frage < i && gilt(w.frage) && antwort(w.frage).toLowerCase() === w.wert.toLowerCase()); };
  const sichtbar = fragen.map((_, i) => i).filter(gilt);
  const beantwortet = sichtbar.filter((i) => !!antwort(i)).length;
  const offenePflicht = sichtbar.filter((i) => !fragen[i].optional && !antwort(i)).length;
  const fertig = offenePflicht === 0 && beantwortet > 0;
  // Wächst die Karte (Frage kommt dazu, Textfeld für „Eigene Antwort“), bleiben die Knöpfe im Bild
  const felder = sichtbar.filter(frei).length;
  const fuss = useRef<HTMLDivElement>(null), erst = useRef(true);
  useEffect(() => {
    if (erst.current) { erst.current = false; return; }
    fuss.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [sichtbar.length, felder]);
  const setzen = <T,>(liste: T[], i: number, v: T) => liste.map((x, k) => (k === i ? v : x));
  const hinweis = offenePflicht > 0 ? `Noch ${offenePflicht} ${offenePflicht === 1 ? "Pflichtangabe" : "Pflichtangaben"} offen` : sichtbar.some((i) => fragen[i].optional && !antwort(i)) ? "Optionale Fragen dürfen offen bleiben" : "";
  return (
    <form className="o-rueck" aria-label="Rückfragen des Experten" onSubmit={(e) => { e.preventDefault(); if (fertig) onAntwort(rueckfragenAntwort(sichtbar.map((i) => fragen[i]), sichtbar.map(antwort))); }}>
      <div className="o-rueck-kopf">
        <strong>Rückfragen</strong>
        <span aria-live="polite">{beantwortet} von {sichtbar.length} beantwortet</span>
      </div>
      {fragen.map((f, i) => !gilt(i) ? null : (
        <div key={f.frage} className="o-rueck-frage">
          <div className="o-rueck-titel" id={`o-rueck-${i}`}>
            <span className="o-rueck-nr" aria-hidden="true">{sichtbar.indexOf(i) + 1}</span>
            <span>{f.frage}</span>
            {f.optional && <span className="o-rueck-tag">optional</span>}
          </div>
          {f.optionen.length > 0 && (
            <div className="o-rueck-optionen" role="radiogroup" aria-labelledby={`o-rueck-${i}`}>
              {[...f.optionen, EIGEN].map((o) => (
                <button key={o} type="button" role="radio" aria-checked={wahl[i] === o} className="o-rueck-chip"
                  onClick={() => setWahl((w) => setzen(w, i, w[i] === o ? null : o))}>
                  {wahl[i] === o && <Check size={13} aria-hidden="true" />}{o === EIGEN ? "Eigene Antwort …" : o}
                </button>
              ))}
            </div>
          )}
          {frei(i) && (
            <input type="text" className="o-rueck-text" value={eigen[i]} placeholder={f.optional ? "Deine Antwort (optional)" : "Deine Antwort"} aria-label={`Antwort auf: ${f.frage}`} autoFocus={f.optionen.length > 0}
              onChange={(e) => setEigen((x) => setzen(x, i, e.target.value))} />
          )}
        </div>
      ))}
      <div className="o-rueck-fuss" ref={fuss}>
        <span className="o-rueck-hinweis" role="status">{hinweis}</span>
        <div className="o-rueck-aktionen">
          <button type="button" className="o-chat-knopf" onClick={onAbbrechen}>Abbrechen</button>
          <button type="submit" className="o-btn" disabled={!fertig} style={{ "--btn": "var(--app-accent)", "--btn-ink": "var(--app-accent-ink)" } as CSSProperties}>Antworten</button>
        </div>
      </div>
    </form>
  );
}

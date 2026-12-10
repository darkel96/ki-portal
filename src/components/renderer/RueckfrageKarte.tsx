import { useState, type CSSProperties } from "react";
import { rueckfragenAntwort, type Rueckfrage } from "@/lib/rueckfragen";

const EIGEN = "\u0000eigen";

/**
 * Rückfragen des Experten als Karte: je Frage Vorschläge zum Anklicken und „Eigene Antwort“, ohne Vorschläge nur das Textfeld.
 * „Antworten“ schickt alle Antworten gebündelt als eine Nachricht, „Abbrechen“ schließt die Karte, dann kann man frei tippen.
 */
export function RueckfrageKarte({ fragen, onAntwort, onAbbrechen }: { fragen: Rueckfrage[]; onAntwort: (text: string) => void; onAbbrechen: () => void }) {
  const [wahl, setWahl] = useState<(string | null)[]>(() => fragen.map(() => null));
  const [eigen, setEigen] = useState<string[]>(() => fragen.map(() => ""));
  const frei = (i: number) => fragen[i].optionen.length === 0 || wahl[i] === EIGEN;
  const antwort = (i: number) => (frei(i) ? eigen[i].trim() : wahl[i] ?? "");
  const fertig = fragen.every((_, i) => !!antwort(i));
  const setzen = <T,>(liste: T[], i: number, v: T) => liste.map((x, k) => (k === i ? v : x));
  return (
    <form className="o-rueck" aria-label="Rückfragen des Experten" onSubmit={(e) => { e.preventDefault(); if (fertig) onAntwort(rueckfragenAntwort(fragen, fragen.map((_, i) => antwort(i)))); }}>
      {fragen.map((f, i) => (
        <div key={f.frage} className="o-rueck-frage">
          <div className="o-rueck-titel" id={`o-rueck-${i}`}>{f.frage}</div>
          {f.optionen.length > 0 && (
            <div className="o-rueck-optionen" role="radiogroup" aria-labelledby={`o-rueck-${i}`}>
              {[...f.optionen, EIGEN].map((o) => (
                <button key={o} type="button" role="radio" aria-checked={wahl[i] === o} className="o-rueck-chip" onClick={() => setWahl((w) => setzen(w, i, o))}>{o === EIGEN ? "Eigene Antwort …" : o}</button>
              ))}
            </div>
          )}
          {frei(i) && (
            <input type="text" className="o-rueck-text" value={eigen[i]} placeholder="Deine Antwort" aria-label={`Antwort auf: ${f.frage}`} autoFocus={f.optionen.length > 0}
              onChange={(e) => setEigen((x) => setzen(x, i, e.target.value))} />
          )}
        </div>
      ))}
      <div className="o-rueck-aktionen">
        <button type="button" className="o-chat-knopf" onClick={onAbbrechen}>Abbrechen</button>
        <button type="submit" className="o-btn" disabled={!fertig} style={{ "--btn": "var(--app-accent)", "--btn-ink": "var(--app-accent-ink)" } as CSSProperties}>Antworten</button>
      </div>
    </form>
  );
}

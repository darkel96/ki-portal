import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useRechte } from "@/state/rechte";
import { KeineRechte } from "@/pages/VerwaltungPage";
import { kiModus } from "@/lib/ki";
import { copilotFragen, letzteMessung } from "@/lib/ki/copilot";
import { ergebnisText, PAUSE_MS, plan, pruefLauf, VARIANTE_TEXT, zusammenfassen, type Abhaengigkeiten, type Lauf } from "@/lib/abbruchtest";

/** Nur in der Entwicklung (Tests): Copilot durch einen Nachbau ersetzen */
type Nachbau = { fragen: Abhaengigkeiten["fragen"]; messung: Abhaengigkeiten["messung"]; pauseMs?: number; warten?: Abhaengigkeiten["warten"] };
const nachbau = (): Nachbau | undefined => (import.meta.env.DEV ? (window as unknown as { __abbruchNachbau?: Nachbau }).__abbruchNachbau : undefined);

const jaNein = (b: boolean | null) => (b === null ? "–" : b ? "ja" : "nein");
const zahl = (n: number | null) => (n === null ? "–" : String(n));

/** Prüfseite für den Vortest „Abbruch und Gesprächsverlauf“ (lib/abbruchtest): 15 Läufe, nur Zahlen und Ja/Nein */
export function PruefungPage() {
  const rechte = useRechte();
  const [laeufe, setLaeufe] = useState<Lauf[]>([]);
  const [aktuell, setAktuell] = useState<{ nr: number; text: string } | null>(null);
  const stopp = useRef<AbortController | null>(null);
  useEffect(() => { document.title = "Prüfung Abbruch – KI-Hub"; return () => stopp.current?.abort(); }, []);

  if (!rechte.geladen) return <p className="hint">Wird geladen …</p>;
  if (!rechte.darf("bauen")) return <KeineRechte was="die Prüfseiten" />;
  const nb = nachbau();
  const bereit = !!nb || kiModus() === "copilot";
  const reihe = plan();

  const starten = async () => {
    const c = new AbortController();
    stopp.current = c;
    setLaeufe([]);
    const d: Abhaengigkeiten = nb
      ? { fragen: nb.fragen, messung: nb.messung, warten: nb.warten, signal: c.signal }
      : { fragen: (text, o) => copilotFragen(text, o), messung: () => letzteMessung, signal: c.signal };
    const pause = nb?.pauseMs ?? PAUSE_MS;
    const fertig: Lauf[] = [];
    try {
      for (let i = 0; i < reihe.length && !c.signal.aborted; i++) {
        setAktuell({ nr: i + 1, text: VARIANTE_TEXT[reihe[i]] });
        const l = await pruefLauf(i + 1, reihe[i], d);
        if (c.signal.aborted) break;
        fertig.push(l);
        setLaeufe([...fertig]);
        if (i < reihe.length - 1) await new Promise((r) => setTimeout(r, pause));
      }
    } finally {
      setAktuell(null);
      stopp.current = null;
    }
  };
  const kopieren = () => {
    if (!navigator.clipboard) { toast.error("Kopieren geht hier nicht."); return; }
    navigator.clipboard.writeText(ergebnisText(laeufe)).then(() => toast.success("Ergebnis kopiert."), () => toast.error("Kopieren nicht möglich."));
  };
  const summe = zusammenfassen(laeufe);

  return (
    <>
      <section className="hero hero-meldung hero-kompakt">
        <div className="hero-text">
          <h1>Prüfung: Abbruch und Gesprächsverlauf</h1>
          <p className="lede">
            Prüft, ob ein Copilot-Gespräch es verträgt, dass der Hub eine Antwort beendet, sobald sie samt Quellen dasteht, und gleich die nächste Frage schickt.
            {` ${reihe.length}`} Läufe mit je drei Anfragen und künstlichem Inhalt, die Varianten abwechselnd. Dauert etwa 20 bis 30 Minuten.
            Die Seite zeigt nur Zahlen und Ja/Nein, keine Texte. Chats und Applikationen sind davon nicht betroffen.
          </p>
        </div>
      </section>
      <div style={{ display: "grid", gap: "1rem" }}>
        {!bereit && <p className="hint">Nur mit Copilot-Anbindung. Richte Copilot im KI-Menü ein und melde dich an.</p>}
        <p style={{ display: "flex", gap: ".5rem", flexWrap: "wrap", alignItems: "center", margin: 0 }}>
          {aktuell
            ? <Button className="rounded-full" variant="outline" onClick={() => stopp.current?.abort()}>Anhalten</Button>
            : <Button className="rounded-full" disabled={!bereit} onClick={() => void starten()}>Prüfung starten</Button>}
          {!!laeufe.length && !aktuell && <Button className="rounded-full" variant="outline" onClick={kopieren}>Ergebnis kopieren</Button>}
          {aktuell && <span className="hint" role="status">Lauf {aktuell.nr} von {reihe.length}: {aktuell.text} …</span>}
        </p>
        {!!laeufe.length && (
          <>
            <div className="rv-tabelle" role="region" aria-label="Zusammenfassung je Variante">
              <table>
                <thead><tr>
                  <th scope="col">Variante</th><th scope="col">Läufe</th><th scope="col">abgebrochen</th><th scope="col">gleiches Gespräch</th>
                  <th scope="col">Prüfnummer richtig</th><th scope="col">Antwortnummer genannt</th><th scope="col">Antwortnummer richtig</th>
                  <th scope="col">alter Text in 2</th><th scope="col">Fehler</th><th scope="col">1. Zeichen 2 (Median, s)</th><th scope="col">turnCount vor Ende (Median, s)</th><th scope="col">Stille nach Text (Median, s)</th>
                </tr></thead>
                <tbody>
                  {summe.map((s) => (
                    <tr key={s.variante} data-variante={s.variante}>
                      <th scope="row">{VARIANTE_TEXT[s.variante]}</th><td>{s.laeufe}</td><td>{s.abgebrochen}</td><td>{s.gleichesGespraech}</td>
                      <td>{s.pruefnummer}</td><td>{s.antwortnummerDa}</td><td>{s.antwortnummer}</td><td>{s.alterText2}</td><td>{s.fehler}</td><td>{zahl(s.erstes2Median)}</td><td>{zahl(s.turnVorEndeMedian)}</td><td>{zahl(s.stilleMedian)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="rv-tabelle" role="region" aria-label="Läufe">
              <table>
                <thead><tr>
                  <th scope="col">Nr.</th><th scope="col">Variante</th><th scope="col">abgebrochen</th><th scope="col">Dauer 1 (s)</th>
                  <th scope="col">1. Zeichen 2 (s)</th><th scope="col">1. Zeichen 3 (s)</th><th scope="col">turn 1/2/3</th><th scope="col">gleiches Gespräch</th>
                  <th scope="col">Prüfnummer</th><th scope="col">Antwortnummer</th><th scope="col">alter Text in 2</th><th scope="col">Fehler</th>
                </tr></thead>
                <tbody>
                  {laeufe.map((l) => (
                    <tr key={l.nr}>
                      <td>{l.nr}</td><td>{VARIANTE_TEXT[l.variante]}</td><td>{jaNein(l.abgebrochen)}</td><td>{zahl(l.dauer1)}</td>
                      <td>{zahl(l.erstes2)}</td><td>{zahl(l.erstes3)}</td><td>{[l.turn1, l.turn2, l.turn3].map(zahl).join("/")}</td><td>{jaNein(l.gleichesGespraech)}</td>
                      <td>{jaNein(l.pruefnummer)}</td><td>{l.antwortnummerDa === false ? "keine" : jaNein(l.antwortnummer)}</td><td>{jaNein(l.alterText2)}</td><td>{l.fehler ?? "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </>
  );
}

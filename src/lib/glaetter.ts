/**
 * Gleichmäßiges Mitschreiben: Copilot liefert den Text in unregelmäßigen Stößen. Dieser Glätter gibt ihn
 * mit gleichmäßiger Geschwindigkeit frei – je größer der Rückstand, desto schneller –, immer bis zum Wortende,
 * damit Markdown nicht mitten im Wort zerreißt. Am Ende läuft der Rest zügig aus (höchstens ~0,4 s).
 */
const TAKT_MS = 40;             // Anzeige etwa 25-mal pro Sekunde
const MIN_PRO_SEKUNDE = 90;     // nie langsamer als etwa Schreibgeschwindigkeit von Copilot
const AUSLAUF_MS = 400;         // so lange darf das Ausschreiben des Rests nach dem Ende dauern

export type Glaetter = {
  /** neuer Gesamttext bis jetzt (wächst nur; kürzerer Text setzt zurück) */
  ziel: (text: string) => void;
  /** wartet, bis alles angezeigt ist (nach dem Ende des Streams) */
  ausschreiben: () => Promise<void>;
  /** sofort anhalten, ohne weiter anzuzeigen */
  stopp: () => void;
};

/** Schnittstelle zum Anzeigen: bekommt den sichtbaren Teil des Textes */
export function glaetterNeu(anzeigen: (sichtbar: string) => void): Glaetter {
  let ziel = "", gezeigt = 0, timer = 0, letzte = 0, ende = false, fertig: (() => void) | null = null;
  // bis zum nächsten Leerzeichen/Zeilenumbruch vorrücken, damit kein Wort halb erscheint
  const wortEnde = (ab: number) => { const m = /\s/.exec(ziel.slice(ab)); return m ? ab + m.index + 1 : (ende ? ziel.length : ab); };
  const schritt = () => {
    timer = 0;
    const jetzt = performance.now(), dt = Math.max(1, jetzt - letzte);
    letzte = jetzt;
    const rest = ziel.length - gezeigt;
    if (rest > 0) {
      // Rückstand in ~1,5 s abbauen, mindestens MIN_PRO_SEKUNDE; nach dem Ende innerhalb AUSLAUF_MS
      const proSek = Math.max(MIN_PRO_SEKUNDE, ende ? rest / (AUSLAUF_MS / 1000) : rest / 1.5);
      const n = Math.max(1, Math.round((proSek * dt) / 1000));
      const naechste = wortEnde(Math.min(ziel.length, gezeigt + n));
      if (naechste > gezeigt) { gezeigt = naechste; anzeigen(ziel.slice(0, gezeigt)); }
    }
    if (gezeigt < ziel.length) timer = window.setTimeout(schritt, TAKT_MS);
    else if (ende && fertig) { fertig(); fertig = null; }
  };
  const anwerfen = () => { if (!timer) { letzte = performance.now(); timer = window.setTimeout(schritt, TAKT_MS); } };
  return {
    ziel(text) {
      if (text.length < gezeigt || !text.startsWith(ziel.slice(0, gezeigt))) gezeigt = 0;   // neuer Durchlauf (z. B. nach dem Nachschlagen)
      ziel = text;
      anwerfen();
    },
    ausschreiben() {
      ende = true;
      if (gezeigt >= ziel.length) return Promise.resolve();
      return new Promise<void>((r) => { fertig = r; anwerfen(); });
    },
    stopp() {
      window.clearTimeout(timer); timer = 0; ende = true;
      if (fertig) { fertig(); fertig = null; }
    },
  };
}

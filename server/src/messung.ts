/**
 * Zeiten der Chat-Antworten: Der Browser meldet je Antwort nur Zahlen (Phasen in Millisekunden, Längen in Zeichen),
 * der Dienst schreibt eine Zeile ins Protokoll („docker logs ki-hub | grep Messung“). Keine Fragen, Antworten oder Namen.
 */
const ZAHLEN = ["bisErstes", "vorbereitung", "anmeldung", "gespraech", "ersteCopilot", "schreiben", "gesamt", "durchlaeufe", "zeichenAntwort", "zeichenAuszuege", "zeichenAnweisung", "laengstePause", "pauseBei", "nachlauf", "kartenZeile"] as const;

export function messungLoggen(roh: unknown): void {
  const o = (roh && typeof roh === "object" ? roh : {}) as Record<string, unknown>;
  const z: Record<string, unknown> = {
    app: String(o.app ?? "").slice(0, 60),
    art: o.art === "kurz" ? "kurz" : "voll",
    eroeffnung: o.eroeffnung === true,
    vorrat: o.vorrat === true,
  };
  for (const k of ZAHLEN) {
    const v = o[k];
    z[k] = typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1e9 ? Math.round(v) : null;
  }
  console.info(`[Messung] ${JSON.stringify(z)}`);
}

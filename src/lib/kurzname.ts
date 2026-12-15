/**
 * Kurze Namen für Terminplan und Sonderaufwände – nur zur Anzeige, die Daten behalten die Namen der Kalkulation.
 * „Installation (durch KSCA Leingarten Mitarbeiter)“ → „Installation“,
 * „AUT 148- FT- Sonderanlagen (Fördertechnik) – Stationär“ → „AUT 148 · Stationär“.
 */
export const kurzName = (n: string) => n
  .replace(/\s*\(durch [^)]*\)/i, "")
  .replace(/^Werkstatt inkl\.? Ausbildung IBN-Unterstützung auf Baustelle/i, "IBN-Unterstützung Werkstatt")
  .replace(/^Werkstatt inkl\.? Ausbildung\b/i, "Werkstatt")
  .replace(/\s+/g, " ").trim();

export const kurzGewerk = (g: string) => {
  const i = g.indexOf(" – ");
  if (i < 0) return g;
  const kenn = /^([A-ZÄÖÜ]{2,}[\s-]*\d+)/.exec(g.slice(0, i))?.[1].replace(/[\s-]+/, " ");
  return `${kenn ?? g.slice(0, i)} · ${g.slice(i + 3)}`;
};

/**
 * Pflichtfeld immer („pflicht“) oder nur unter einer Bedingung („pflichtWenn“: "<key>=<Wert>", z. B.
 * "terminierung=Rückwärts vom Liefertermin"). Der Vergleich ignoriert Groß- und Kleinschreibung und Leerraum am Rand.
 */
export function istPflicht(p: { pflicht?: boolean; pflichtWenn?: string }, werte: Record<string, unknown>): boolean {
  if (p.pflicht) return true;
  const m = /^\s*([a-z0-9_]{1,40})\s*=\s*(.*?)\s*$/.exec(p.pflichtWenn ?? "");
  return !!m && String(werte[m[1]] ?? "").trim().toLowerCase() === m[2].toLowerCase();
}

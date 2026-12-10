/**
 * Lange Antworten beim Mitschreiben in Abschnitte teilen: Ein Abschnitt endet vor einer Überschrift oder Trennlinie,
 * die auf eine Leerzeile folgt (außerhalb von Codeblöcken). Fertige Abschnitte ändern sich nicht mehr, der Chat muss
 * nur den letzten neu in HTML wandeln. Die Teile ergeben aneinandergehängt wieder genau den Text.
 */
export function abschnitte(text: string): string[] {
  const teile: string[] = [];
  let ab = 0, pos = 0, offen = false, davorLeer = false;
  for (const zeile of text.split("\n")) {
    const start = pos;
    pos += zeile.length + 1;
    if (/^\s*```/.test(zeile)) { offen = !offen; davorLeer = false; continue; }
    if (offen) continue;
    if (davorLeer && start > ab && (/^#{1,4}\s/.test(zeile) || /^\s*(---|\*\*\*)\s*$/.test(zeile))) { teile.push(text.slice(ab, start)); ab = start; }
    davorLeer = !zeile.trim();
  }
  teile.push(text.slice(ab));
  return teile;
}

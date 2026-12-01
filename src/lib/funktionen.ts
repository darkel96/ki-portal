/**
 * Eingebaute Funktionen für Schritte mit art "funktion": rechnen im Hub, ohne KI. Gleich im Browser und im Dienst
 * (Hintergrund-Läufe), weil beide den Runner teilen. Neue Funktionen: hier eintragen und in StepSchema.funktion.
 *
 * GU-Kalkulation (Vorlage „Retrofit / GU-Kalkulation“):
 * - "gu-kalk-lesen": liefert die Werte der hochgeladenen GU-Kalkulation als JSON für die Prüfseite (aus files.ts,
 *   gelesen von gukalk.ts). Feste Schlüssel: kunde, projekt, angebotsnummer, bearbeiter, version, durchlauf_wochen,
 *   wochen_vor_ort, arbeitspakete (Liste), hinweise.
 * - "gu-terminplan-intern" / "-extern": rechnet den Terminplan aus den Feldern arbeitspakete (Tabelle), projektstart
 *   (Datum), stunden_pro_tag (Zahl) und betriebsferien (Text); der interne vergleicht mit durchlauf_wochen.
 */
import type { Step } from "./schema";
import type { FileInfo } from "./request";
import type { Werte } from "./runner";
import { PHASEN, abgleichKurz, stundenabgleich, type GuKalk, type Phase } from "./gukalk";
import { ANNAHMEN, alsMarkdown, bestimmendeKette, betriebsferienAus, planWochen, planen, zusammenfassen, type Paket } from "./guterminplan";
import { tabelleLesen, zahlAus } from "./tabelle";

const KEINE_KALK = "In der hochgeladenen Datei wurde keine GU-Kalkulation erkannt. Erwartet wird die Excel-Datei der GU-Kalkulation (.xlsm oder .xlsx) mit den Reitern „PM - BL“, „Automatisierung“ und „GU-Zukauf“.";

const LEER = "In der GU-Kalkulation wurden keine Stunden, Liefer- oder Montagezeiten gefunden. Sind Werte eingetragen, die Datei einmal in Excel öffnen und speichern – dann stehen die berechneten Werte darin – und erneut hochladen.";

function guKalkLesen(files: Record<string, FileInfo>): string {
  const k = guKalkAus(files);
  if (!k) throw new Error(KEINE_KALK);
  if (!k.arbeitspakete.length) throw new Error(LEER);
  const { hinweis, klaeren } = abgleichKurz(k);
  const pakete = k.arbeitspakete.map((p) => ({ gewerk: p.gewerk, phase: p.phase, vorgang: p.vorgang, stunden: p.stunden || "", wochen: p.wochen || "", quelle: p.quelle }));
  return JSON.stringify({
    kunde: k.kopf.kunde, projekt: k.kopf.projekt, angebotsnummer: k.kopf.angebotsnummer, bearbeiter: k.kopf.bearbeiter, version: k.version,
    durchlauf_wochen: k.rahmen.durchlauf_wochen || "", wochen_vor_ort: k.rahmen.wochen_vor_ort || "",
    // Mit Hinweis: Stundenabgleich gegen „Angebotskalk“ steht unter der Tabelle (vorbelegung.ts)
    arbeitspakete: hinweis ? { wert: pakete, hinweis, klaeren } : pakete,
    hinweise: k.hinweise.join("\n"),
  });
}

/** Phase aus einer Tabellenzelle; unbekannte Angaben zählen als Engineering (steht im Hinweis unter dem Plan) */
const phaseAus = (s: string): Phase | null => PHASEN.find((p) => p.toLowerCase() === s.trim().toLowerCase()) ?? null;

/** GU-Kalkulation unter den hochgeladenen Dateien, sonst undefined */
const guKalkAus = (files: Record<string, FileInfo>) =>
  Object.values(files).map((f) => f.struktur).find((x): x is GuKalk & FileInfo["struktur"] => x?.art === "gu-kalk");

function terminplan(werte: Werte, files: Record<string, FileInfo>, extern: boolean): string {
  const tab = tabelleLesen(werte.arbeitspakete);
  const unbekannt: string[] = [];
  const pakete: Paket[] = tab.zeilen.map((z) => {
    const phase = phaseAus(z.phase ?? "");
    if (!phase && (z.vorgang || z.gewerk)) unbekannt.push(`${z.vorgang || z.gewerk}: „${z.phase ?? ""}“`);
    const zahl = (s: string | undefined) => { const n = zahlAus(s ?? ""); return Number.isNaN(n) || n < 0 ? 0 : n; };
    return { gewerk: z.gewerk || "Ohne Gewerk", vorgang: z.vorgang || z.gewerk || "Vorgang", phase: phase ?? "Engineering", stunden: zahl(z.stunden), wochen: zahl(z.wochen), personen: zahl(z.personen) || 1 };
  });
  if (!pakete.length) throw new Error("Keine Arbeitspakete – bitte zuerst die GU-Kalkulation hochladen und die Tabelle auf der Prüfseite prüfen.");
  // Pakete ohne Stunden und Wochen fallen aus dem Plan – nie still: ohne ein einziges gibt es keinen Plan, sonst einen Hinweis
  const leer = pakete.filter((p) => p.stunden <= 0 && p.wochen <= 0);
  if (leer.length === pakete.length) throw new Error("Kein Arbeitspaket hat Stunden oder Wochen – bitte die Tabelle „Arbeitspakete“ ergänzen.");
  const std = zahlAus(String(werte.stunden_pro_tag ?? ""));
  const e = { projektstart: String(werte.projektstart ?? ""), stundenProTag: Number.isNaN(std) || std <= 0 ? 8 : std, betriebsferien: String(werte.betriebsferien ?? "") };
  const annahmen = [...ANNAHMEN];
  if (!e.projektstart.trim()) annahmen.unshift("Kein Projektstart angegeben: Start eine Woche nach heute.");
  const { unklar } = betriebsferienAus(e.betriebsferien);
  if (unklar.length) annahmen.unshift(`**Betriebsferien nicht erkannt:** ${unklar.join("; ")} – bitte als „24.12.2026–06.01.2027“ eintragen, mehrere durch Semikolon getrennt.`);
  if (leer.length) annahmen.unshift(`**Ohne Stunden und Wochen, nicht eingeplant:** ${leer.map((p) => `${p.gewerk}: ${p.vorgang}`).join("; ")}.`);
  if (unbekannt.length) annahmen.push(`Unbekannte Phase, als Engineering eingeplant: ${unbekannt.join("; ")}. Erlaubt: ${PHASEN.join(", ")}.`);
  if (pakete.some((p) => p.personen > 1)) annahmen.push("Bei mehreren Personen verkürzt sich die Dauer entsprechend.");
  const k = guKalkAus(files);
  for (const h of k?.hinweise ?? []) annahmen.push(`Nicht eingeplant – ${h.replace(/ – nicht im Terminplan.*$/, "")}`);
  const intern = planen(pakete, e);
  // Baustellenleitung: Wochen laut Kalkulation gegen die Zeit vor Ort im Plan
  for (const p of pakete.filter((x) => x.phase === "Baustellenleitung" && x.wochen > 0)) {
    const v = intern.find((x) => x.phase === "Baustellenleitung" && x.name.startsWith(p.vorgang));
    const imPlan = v ? Math.round((v.dauer / 5) * 10) / 10 : 0;
    if (v && Math.abs(imPlan - p.wochen) >= 1) annahmen.push(`Baustellenleitung: laut Kalkulation ${p.wochen} Wochen vor Ort, im Plan ${imPlan.toLocaleString("de-DE")} Wochen von der ersten Arbeit vor Ort bis zur Übergabe – Einsatz prüfen.`);
  }
  if (extern) return alsMarkdown("Terminplan (extern)", zusammenfassen(intern, e), e, annahmen);
  // Durchlaufzeit laut Kalkulation gegen den Plan; ist er länger, die Kette nennen, die die Übergabe bestimmt
  const soll = zahlAus(String(werte.durchlauf_wochen ?? "")), ist = planWochen(intern);
  if (!Number.isNaN(soll) && soll > 0) {
    const kette = bestimmendeKette(intern).filter((v) => v.dauer > 0).map((v) => `${v.name} (Nr ${v.nr}, ${v.dauer} Tage, bis ${v.ende})`);
    const z = (n: number) => n.toLocaleString("de-DE", { maximumFractionDigits: 1 });
    annahmen.unshift(ist > soll + 0.5
      ? `**Durchlaufzeit überschritten:** Der Plan braucht ${z(ist)} Wochen, die Kalkulation sieht ${z(soll)} vor (${z(ist - soll)} Wochen mehr). Die Übergabe bestimmt: ${kette.join(" → ") || "–"}.`
      : `Durchlaufzeit: Der Plan braucht ${z(ist)} Wochen, die Kalkulation sieht ${z(soll)} vor${soll - ist >= 0.5 ? ` (${z(soll - ist)} Wochen Luft)` : ""}.`);
  }
  // Der Abgleich ist intern: Stunden gehen nicht an den Kunden
  const summeTabelle = pakete.reduce((s, p) => s + p.stunden, 0), summeGelesen = k ? k.arbeitspakete.reduce((s, p) => s + p.stunden, 0) : summeTabelle;
  const abgleich = k ? stundenabgleich(k) : "";
  const geaendert = Math.abs(summeTabelle - summeGelesen) >= 0.5 ? `Auf der Prüfseite geändert: gelesen ${summeGelesen.toLocaleString("de-DE")} h, im Plan ${summeTabelle.toLocaleString("de-DE")} h (ohne Fahrzeiten und Wochenendarbeit).` : "";
  return [alsMarkdown("Terminplan (intern)", intern, e, annahmen), abgleich, geaendert].filter(Boolean).join("\n\n");
}

export function funktionAusfuehren(s: Step, werte: Werte, files: Record<string, FileInfo>): string {
  switch (s.funktion) {
    case "gu-kalk-lesen": return guKalkLesen(files);
    case "gu-terminplan-intern": return terminplan(werte, files, false);
    case "gu-terminplan-extern": return terminplan(werte, files, true);
    default: throw new Error(`Der Schritt „${s.name}“ hat keine bekannte Funktion.`);
  }
}

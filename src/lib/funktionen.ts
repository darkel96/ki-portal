/**
 * Eingebaute Funktionen für Schritte mit art "funktion": rechnen im Hub, ohne KI. Gleich im Browser und im Dienst
 * (Hintergrund-Läufe), weil beide den Runner teilen. Neue Funktionen: hier eintragen und in StepSchema.funktion.
 *
 * GU-Kalkulation (Vorlage „Retrofit / GU-Kalkulation“):
 * - "gu-kalk-lesen": liefert die Werte der hochgeladenen GU-Kalkulation als JSON für die Prüfseite (aus files.ts,
 *   gelesen von gukalk.ts). Feste Schlüssel: kunde, projekt, angebotsnummer, bearbeiter, version, durchlauf_wochen,
 *   wochen_vor_ort, arbeitspakete (Liste), hinweise.
 * - "gu-terminplan-intern" / "-extern": rechnet den Terminplan aus den Feldern arbeitspakete (Tabelle), projektstart
 *   (Datum) und stunden_pro_tag (Zahl).
 */
import type { Step } from "./schema";
import type { FileInfo } from "./request";
import type { Werte } from "./runner";
import { PHASEN, type GuKalk, type Phase } from "./gukalk";
import { ANNAHMEN, alsMarkdown, planen, zusammenfassen, type Paket } from "./guterminplan";
import { tabelleLesen, zahlAus } from "./tabelle";

const KEINE_KALK = "In der hochgeladenen Datei wurde keine GU-Kalkulation erkannt. Erwartet wird die Excel-Datei der GU-Kalkulation (.xlsm oder .xlsx) mit den Reitern „PM - BL“, „Automatisierung“ und „GU-Zukauf“.";

function guKalkLesen(files: Record<string, FileInfo>): string {
  const k = guKalkAus(files);
  if (!k) throw new Error(KEINE_KALK);
  return JSON.stringify({
    kunde: k.kopf.kunde, projekt: k.kopf.projekt, angebotsnummer: k.kopf.angebotsnummer, bearbeiter: k.kopf.bearbeiter, version: k.version,
    durchlauf_wochen: k.rahmen.durchlauf_wochen || "", wochen_vor_ort: k.rahmen.wochen_vor_ort || "",
    arbeitspakete: k.arbeitspakete.map((p) => ({ gewerk: p.gewerk, phase: p.phase, vorgang: p.vorgang, stunden: p.stunden || "", wochen: p.wochen || "", quelle: p.quelle })),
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
  const std = zahlAus(String(werte.stunden_pro_tag ?? ""));
  const e = { projektstart: String(werte.projektstart ?? ""), stundenProTag: Number.isNaN(std) || std <= 0 ? 8 : std };
  const annahmen = [...ANNAHMEN];
  if (!e.projektstart.trim()) annahmen.unshift("Kein Projektstart angegeben: Start eine Woche nach heute.");
  if (unbekannt.length) annahmen.push(`Unbekannte Phase, als Engineering eingeplant: ${unbekannt.join("; ")}. Erlaubt: ${PHASEN.join(", ")}.`);
  if (pakete.some((p) => p.personen > 1)) annahmen.push("Bei mehreren Personen verkürzt sich die Dauer entsprechend.");
  for (const h of guKalkAus(files)?.hinweise ?? []) annahmen.push(`Nicht eingeplant – ${h.replace(/ – nicht im Terminplan.*$/, "")}`);
  const intern = planen(pakete, e);
  return extern ? alsMarkdown("Terminplan (extern)", zusammenfassen(intern), e, annahmen) : alsMarkdown("Terminplan (intern)", intern, e, annahmen);
}

export function funktionAusfuehren(s: Step, werte: Werte, files: Record<string, FileInfo>): string {
  switch (s.funktion) {
    case "gu-kalk-lesen": return guKalkLesen(files);
    case "gu-terminplan-intern": return terminplan(werte, files, false);
    case "gu-terminplan-extern": return terminplan(werte, files, true);
    default: throw new Error(`Der Schritt „${s.name}“ hat keine bekannte Funktion.`);
  }
}

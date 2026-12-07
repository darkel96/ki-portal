/**
 * Eingebaute Funktionen für Schritte mit art "funktion": rechnen im Hub, ohne KI. Gleich im Browser und im Dienst
 * (Hintergrund-Läufe), weil beide den Runner teilen. Neue Funktionen: hier eintragen und in StepSchema.funktion.
 *
 * GU-Kalkulation (Vorlage „Retrofit / GU-Kalkulation“):
 * - "gu-kalk-lesen": liefert die Werte der hochgeladenen GU-Kalkulation als JSON für die Prüfseite (aus files.ts,
 *   gelesen von gukalk.ts). Feste Schlüssel: kunde, projekt, angebotsnummer, bearbeiter, version, durchlauf_wochen,
 *   wochen_vor_ort, arbeitspakete (Liste), hinweise.
 * - "gu-terminplan-intern" / "-extern": rechnet den Terminplan aus den Feldern arbeitspakete (Tabelle mit zeile,
 *   gewerk, phase, vorgang, stunden, tage, personen, nach), terminierung (Auswahl vorwärts/rückwärts), projektstart
 *   bzw. liefertermin (Datum), stunden_pro_tag und stunden_vor_ort (Zahl, im Haus bzw. auf der Baustelle, höchstens 10), betriebsferien (Text), einsatzort (Auswahl aus
 *   feiertage.ts) und frei_vor_ort (Text); der interne vergleicht mit
 *   durchlauf_wochen. Alte Tabellen mit der Spalte „wochen“ statt „tage“ rechnet er um.
 */
import type { Step } from "./schema";
import type { FileInfo } from "./request";
import type { Werte } from "./runner";
import { PHASEN, abgleichKurz, stundenabgleich, type GuKalk, type Phase } from "./gukalk";
import { ANNAHMEN, BEGLEITEND, TAG, regelZeilen, alsMarkdown, bestimmendeKette, betriebsferienAus, datumAus, iso, kalenderFuer, planWochen, planen, zusammenfassen, type Einstellungen, type Paket } from "./guterminplan";
import { EINSATZORTE } from "./feiertage";

/** Höchstens 10 Stunden Arbeitszeit am Tag (Arbeitszeitgesetz § 3) */
const MAX_STUNDEN = 10;
import { tabelleLesen, zahlAus } from "./tabelle";

const KEINE_KALK = "In der hochgeladenen Datei wurde keine GU-Kalkulation erkannt. Erwartet wird die Excel-Datei der GU-Kalkulation (.xlsm oder .xlsx) mit den Reitern „PM - BL“, „Automatisierung“ und „GU-Zukauf“.";

const LEER = "In der GU-Kalkulation wurden keine Stunden, Liefer- oder Montagezeiten gefunden. Sind Werte eingetragen, die Datei einmal in Excel öffnen und speichern – dann stehen die berechneten Werte darin – und erneut hochladen.";

function guKalkLesen(files: Record<string, FileInfo>): string {
  const k = guKalkAus(files);
  if (!k) throw new Error(KEINE_KALK);
  if (!k.arbeitspakete.length) throw new Error(LEER);
  const { hinweis, klaeren } = abgleichKurz(k);
  // „Beginnt nach“ vorbelegt nach der Regel: man sieht die Reihenfolge und ändert nur, was nicht stimmt
  const mitZeile = k.arbeitspakete.map((p, i) => ({ ...p, zeile: String(i + 1) }));
  const vorRegel = regelZeilen(mitZeile);
  const beginntNach = (p: Paket) => (BEGLEITEND.includes(p.phase) ? "begleitend" : !vorRegel.has(p) ? "" : vorRegel.get(p)!.length ? [...vorRegel.get(p)!].sort((a, b) => Number(a) - Number(b)).join(", ") : "Start");
  const pakete = mitZeile.map((p) => ({ zeile: p.zeile, gewerk: p.gewerk, phase: p.phase, vorgang: p.vorgang, stunden: p.stunden || "", tage: p.tage || "", personen: p.personen, nach: beginntNach(p), quelle: p.quelle }));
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
  const zahl = (s: string | undefined) => { const n = zahlAus(s ?? ""); return Number.isNaN(n) || n < 0 ? 0 : n; };
  const nachText: string[] = [];
  const pakete: Paket[] = tab.zeilen.map((z) => {
    const phase = phaseAus(z.phase ?? "");
    if (!phase && (z.vorgang || z.gewerk)) unbekannt.push(`${z.vorgang || z.gewerk}: „${z.phase ?? ""}“`);
    // Tabellen von früher haben „wochen“ statt „tage“: Lieferzeit 7, sonst 5 Tage je Woche
    const tage = zahl(z.tage) || zahl(z.wochen) * (phase === "Lieferung" ? 7 : 5);
    nachText.push((z.nach ?? "").trim());
    return { gewerk: z.gewerk || "Ohne Gewerk", vorgang: z.vorgang || z.gewerk || "Vorgang", phase: phase ?? "Engineering", stunden: zahl(z.stunden), tage, personen: zahl(z.personen) || 1, zeile: (z.zeile ?? "").trim() };
  });
  if (!pakete.length) throw new Error("Keine Arbeitspakete – bitte zuerst die GU-Kalkulation hochladen und die Tabelle auf der Prüfseite prüfen.");
  // Pakete ohne Stunden und Tage fallen aus dem Plan – nie still: ohne ein einziges gibt es keinen Plan, sonst einen Hinweis
  const leer = pakete.filter((p) => p.stunden <= 0 && p.tage <= 0);
  if (leer.length === pakete.length) throw new Error("Kein Arbeitspaket hat Stunden oder Tage – bitte die Tabelle „Arbeitspakete“ ergänzen.");
  const reihenfolge = nachLesen(pakete, nachText, regelZeilen(pakete));
  const std = zahlAus(String(werte.stunden_pro_tag ?? ""));
  // Richtung: wie gewählt; ohne Wahl rückwärts, wenn nur ein Liefertermin da ist (sonst bliebe er ungenutzt)
  const wahl = String(werte.terminierung ?? "").trim(), termin = datumAus(String(werte.liefertermin ?? ""));
  const automatisch = !wahl && !String(werte.projektstart ?? "").trim() && termin !== null;
  const rueckwaerts = /^r[üu]ckw/i.test(wahl) || automatisch;
  const ort = String(werte.einsatzort ?? "").trim(), stdOrt = zahlAus(String(werte.stunden_vor_ort ?? ""));
  const stunden = (n: number, leer: number) => (Number.isNaN(n) || n <= 0 ? leer : Math.min(n, MAX_STUNDEN));
  const e: Einstellungen = { projektstart: String(werte.projektstart ?? ""), stundenProTag: stunden(std, 8), stundenVorOrt: stunden(stdOrt, 10), betriebsferien: String(werte.betriebsferien ?? ""),
    richtung: rueckwaerts ? "rückwärts" : "vorwärts", liefertermin: String(werte.liefertermin ?? ""), einsatzort: ort, freiVorOrt: String(werte.frei_vor_ort ?? "") };
  const annahmen = [...ANNAHMEN];
  const zuViel = [std > MAX_STUNDEN ? `im Haus ${std.toLocaleString("de-DE")}` : "", stdOrt > MAX_STUNDEN ? `auf der Baustelle ${stdOrt.toLocaleString("de-DE")}` : ""].filter(Boolean);
  if (zuViel.length) annahmen.unshift(`**Stunden je Arbeitstag auf ${MAX_STUNDEN} begrenzt:** eingetragen ${zuViel.join(", ")} – mehr erlaubt das Arbeitszeitgesetz nicht.`);
  if (ort && !EINSATZORTE.includes(ort)) annahmen.unshift(`**Einsatzort „${ort}“ unbekannt:** vor Ort ohne Feiertage gerechnet – bitte aus der Liste wählen oder die Feiertage unter „Weitere freie Tage vor Ort“ eintragen.`);
  const freiUnklar = betriebsferienAus(e.freiVorOrt ?? "").unklar;
  if (freiUnklar.length) annahmen.unshift(`**Freie Tage vor Ort nicht erkannt:** ${freiUnklar.join("; ")} – bitte als „15.08.2027“ oder „24.12.2027–31.12.2027“ eintragen, mehrere durch Semikolon getrennt.`);
  if (!rueckwaerts && !e.projektstart.trim()) annahmen.unshift("Kein Projektstart angegeben: Start eine Woche nach heute.");
  annahmen.unshift(...reihenfolge);
  const { unklar } = betriebsferienAus(e.betriebsferien ?? "");
  if (unklar.length) annahmen.unshift(`**Betriebsferien nicht erkannt:** ${unklar.join("; ")} – bitte als „24.12.2026–06.01.2027“ eintragen, mehrere durch Semikolon getrennt.`);
  if (leer.length) annahmen.unshift(`**Ohne Stunden und Tage, nicht eingeplant:** ${leer.map((p) => `${p.gewerk}: ${p.vorgang}`).join("; ")}.`);
  if (unbekannt.length) annahmen.push(`Unbekannte Phase, als Engineering eingeplant: ${unbekannt.join("; ")}. Erlaubt: ${PHASEN.join(", ")}.`);
  if (pakete.some((p) => p.personen > 1)) annahmen.push("Bei mehreren Personen verkürzt sich die Dauer entsprechend.");
  const k = guKalkAus(files);
  for (const h of k?.hinweise ?? []) annahmen.push(`Nicht eingeplant – ${h.replace(/ – nicht im Terminplan.*$/, "")}`);
  const intern = planen(pakete, e);
  const start = intern.map((v) => v.anfang).sort()[0], ende = intern.find((v) => v.phase === "Meilenstein")!.anfang;
  if (rueckwaerts) {
    const heute = new Date().toISOString().slice(0, 10), warum = automatisch ? " (automatisch rückwärts, weil nur ein Liefertermin und kein Projektstart angegeben ist)" : "";
    annahmen.unshift(start < heute
      ? `**Liefertermin so nicht zu halten:** Rückwärts vom Liefertermin ${iso(termin!)} gerechnet, müsste das Projekt am ${start} begonnen haben${warum}.`
      : `Rückwärts geplant: Übergabe ${ende} (Liefertermin ${iso(termin!)}), spätester Projektstart ${start}${warum}.`);
  } else if (termin !== null) {
    // Vorwärts mit Liefertermin: hält die Übergabe ihn?
    const kal = kalenderFuer(e).ort, ziel = kal.werktagBis(termin), ue = Date.parse(ende);   // Übergabe vor Ort
    annahmen.unshift(ue > ziel
      ? `**Liefertermin überschritten:** Vorwärts ab ${start} gerechnet, liegt die Übergabe am ${ende} – ${kal.werktage(ziel + TAG, ue)} Werktage nach dem Liefertermin ${iso(termin)}.`
      : `Vorwärts geplant: Übergabe ${ende}, ${kal.werktage(ue + TAG, ziel)} Werktage vor dem Liefertermin ${iso(termin)}.`);
  }
  // Baustellenleitung: Zeit vor Ort laut Kalkulation (Tage = Wochen × 5) gegen die Zeit vor Ort im Plan
  for (const p of pakete.filter((x) => x.phase === "Baustellenleitung" && x.tage > 0)) {
    const v = intern.find((x) => x.phase === "Baustellenleitung" && x.name.startsWith(p.vorgang));
    const imPlan = v ? Math.round((v.dauer / 5) * 10) / 10 : 0, soll = Math.round((p.tage / 5) * 10) / 10;
    if (v && Math.abs(imPlan - soll) >= 1) annahmen.push(`Baustellenleitung: laut Kalkulation ${soll.toLocaleString("de-DE")} Wochen vor Ort, im Plan ${imPlan.toLocaleString("de-DE")} Wochen von der ersten Arbeit vor Ort bis zum letzten Arbeitstag vor der Übergabe – Einsatz prüfen.`);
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

/**
 * Spalte „Beginnt nach“ lesen und in die Pakete schreiben: leer = Regel, „Start“ oder „0“ = ab Projektstart, sonst
 * Zeilennummern (durch Komma, Semikolon oder Leerzeichen getrennt). Die Spalte ist nach der Regel vorbelegt: gemeldet
 * wird nur, was davon abweicht. Gibt die Hinweise für unter den Plan zurück.
 */
function nachLesen(pakete: Paket[], texte: string[], vorRegel: Map<Paket, string[]>): string[] {
  const gleich = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
  const zeilen = new Map(pakete.filter((p) => p.zeile).map((p) => [p.zeile!, p]));
  const geaendert: string[] = [], fehler: string[] = [];
  pakete.forEach((p, i) => {
    const t = texte[i];
    if (!t) return;
    const wer = p.zeile ? `Zeile ${p.zeile}` : p.vorgang;
    if (BEGLEITEND.includes(p.phase)) { if (!/^begleitend$/i.test(t)) fehler.push(`${wer}: ${p.phase} begleitet das Projekt und hat keine Vorgänger`); return; }
    if (/^begleitend$/i.test(t)) { fehler.push(`${wer}: „begleitend“ gilt nur für die Phasen Projektleitung und Baustellenleitung – dafür die Phase ändern`); return; }
    if (/^(0|start|-)$/i.test(t)) { if (!gleich([], vorRegel.get(p) ?? [""])) { p.nach = []; geaendert.push(`${wer} ab Projektstart`); } return; }
    const ok: string[] = [];
    for (const z of t.split(/[\s,;]+/).filter(Boolean)) {
      const ziel = zeilen.get(z);
      if (!ziel) fehler.push(`${wer}: Zeile ${z} gibt es nicht`);
      else if (ziel === p) fehler.push(`${wer}: kann nicht nach sich selbst kommen`);
      else if (BEGLEITEND.includes(ziel.phase)) fehler.push(`${wer}: Zeile ${z} (${ziel.phase}) begleitet das Projekt und ist kein Vorgänger`);
      else if (ziel.stunden <= 0 && ziel.tage <= 0) fehler.push(`${wer}: Zeile ${z} hat keine Stunden oder Tage und steht nicht im Plan`);
      else ok.push(z);
    }
    if (ok.length && !gleich(ok, vorRegel.get(p) ?? [""])) { p.nach = ok; geaendert.push(`${wer} beginnt nach Zeile ${ok.join(", ")}`); }
  });
  return [
    ...(fehler.length ? [`**„Beginnt nach“ nicht übernommen:** ${fehler.join("; ")}. Dort gilt die Regel.`] : []),
    ...(geaendert.length ? [`Reihenfolge auf der Prüfseite geändert: ${geaendert.join("; ")}.`] : []),
  ];
}

export function funktionAusfuehren(s: Step, werte: Werte, files: Record<string, FileInfo>): string {
  switch (s.funktion) {
    case "gu-kalk-lesen": return guKalkLesen(files);
    case "gu-terminplan-intern": return terminplan(werte, files, false);
    case "gu-terminplan-extern": return terminplan(werte, files, true);
    default: throw new Error(`Der Schritt „${s.name}“ hat keine bekannte Funktion.`);
  }
}

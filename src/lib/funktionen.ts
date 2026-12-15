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
 *   feiertage.ts), frei_vor_ort (Text) und fahrzeit (einfache Fahrt in Stunden, leer = aus der Kalkulation); der
 *   interne vergleicht mit durchlauf_wochen. Alte Tabellen mit der Spalte „wochen“ statt „tage“ rechnet er um.
 *   Die Stundenfelder sind die Tagesdauer mit Pause (Sonderregeln: im Haus 7 h 48 min, vor Ort 10 h).
 * - "gu-sonderaufwand": derselbe Plan, daraus je Installation und Inbetriebnahme Fahrzeit, Spesen und Übernachtung nach
 *   den Sonderregeln (sonderaufwand.ts) mit den Zellen der Kalkulation, in die sie gehören. Nur intern.
 */
import { kurzGewerk, kurzName } from "./kurzname";
import type { Step } from "./schema";
import type { FileInfo } from "./request";
import type { Werte } from "./runner";
import { PHASEN, abgleichKurz, stundenabgleich, type GuKalk, type Phase } from "./gukalk";
import { ANNAHMEN, BEGLEITEND, TAG, de, regelZeilen, alsMarkdown, bestimmendeKette, betriebsferienAus, datumAus, iso, kalenderFuer, planWochen, planen, zusammenfassen, type Einstellungen, type Paket } from "./guterminplan";
import { EINSATZORTE } from "./feiertage";
import { SAETZE_INLAND, TAG_HAUS, TAG_VOR_ORT, rhythmusFuer, sonderaufwandMarkdown, type Grundlage, type Reise, type VorOrt } from "./sonderaufwand";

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
  const pakete = mitZeile.map((p) => ({ zeile: p.zeile, gewerk: p.gewerk, phase: p.phase, vorgang: p.vorgang, stunden: p.stunden || "", tage: p.tage || "", personen: p.personen, fahrzeit: p.ziel?.fahrzeitKalk || "", nach: beginntNach(p), quelle: p.quelle }));
  // Einsatzort aus dem Land der Kalkulation; Deutschland bleibt leer (das Bundesland steht nicht in der Kalkulation)
  const land = k.rahmen.land.trim();
  const einsatzort = !land || /^deutschland|^germany/i.test(land) ? "" : EINSATZORTE.find((o) => o === land || o.startsWith(`${land} (`)) ?? "";
  return JSON.stringify({
    kunde: k.kopf.kunde, projekt: k.kopf.projekt, angebotsnummer: k.kopf.angebotsnummer, bearbeiter: k.kopf.bearbeiter, version: k.version,
    durchlauf_wochen: k.rahmen.durchlauf_wochen || "", wochen_vor_ort: k.rahmen.wochen_vor_ort || "",
    fahrzeit: fahrzeitKalk(k) || "", einsatzort, land,
    // Mit Hinweis: Stundenabgleich gegen „Angebotskalk“ steht unter der Tabelle (vorbelegung.ts)
    arbeitspakete: hinweis ? { wert: pakete, hinweis, klaeren } : pakete,
    hinweise: k.hinweise.join("\n"),
  });
}

/** Phase aus einer Tabellenzelle; unbekannte Angaben zählen als Engineering (steht im Hinweis unter dem Plan) */
const phaseAus = (s: string): Phase | null => PHASEN.find((p) => p.toLowerCase() === s.trim().toLowerCase()) ?? null;

/** Einfache Fahrzeit laut Kalkulation in Stunden: Anreise (km) ÷ km/h („GD“, sonst 100), auf Minuten gerundet; 0 = keine km */
const fahrzeitKalk = (k: GuKalk) => (k.rahmen.anreise_km > 0 ? Math.round((k.rahmen.anreise_km / (k.rahmen.kmh > 0 ? k.rahmen.kmh : 100)) * 60) / 60 : 0);

/** GU-Kalkulation unter den hochgeladenen Dateien, sonst undefined */
const guKalkAus = (files: Record<string, FileInfo>) =>
  Object.values(files).map((f) => f.struktur).find((x): x is GuKalk & FileInfo["struktur"] => x?.art === "gu-kalk");

/** Pakete, Einstellungen und Annahmen aus den Feldern – gemeinsam für Terminplan und Sonderaufwände */
function grundlagen(werte: Werte, files: Record<string, FileInfo>) {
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
    return { gewerk: z.gewerk || "Ohne Gewerk", vorgang: z.vorgang || z.gewerk || "Vorgang", phase: phase ?? "Engineering", stunden: zahl(z.stunden), tage, personen: zahl(z.personen) || 1, zeile: (z.zeile ?? "").trim(), fahrzeit: zahl(z.fahrzeit) };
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
  const e: Einstellungen = { projektstart: String(werte.projektstart ?? ""), stundenProTag: stunden(std, TAG_HAUS), stundenVorOrt: stunden(stdOrt, TAG_VOR_ORT), betriebsferien: String(werte.betriebsferien ?? ""),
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
  const k = guKalkAus(files);
  // Fahrzeiten der Automatisierung rechnet der Plan selbst (An- und Abreise); die übrigen bleiben Hinweis
  const aut = new Set((k?.arbeitspakete ?? []).filter((p) => p.gewerk.startsWith("AUT ")).map((p) => p.gewerk.slice(4)));
  const fahrzeiten: string[] = [];
  for (const h of k?.hinweise ?? []) {
    const m = /^(.*): Fahrzeiten: (.*?) – nicht im Terminplan/.exec(h);
    if (m && aut.has(m[1])) fahrzeiten.push(`${kurzGewerk(`AUT ${m[1]}`)} ${m[2]}`);
    else annahmen.push(/wochenend|nacht/i.test(h) ? `**Nicht eingeplant:** ${h.replace(/ – nicht im Terminplan.*$/, "")} – Wochenendarbeit im Haus bzw. Nachtarbeit.` : `Nicht eingeplant – ${h.replace(/ – nicht im Terminplan.*$/, "")}`);
  }
  if (fahrzeiten.length) annahmen.push(`Fahrzeiten laut Kalkulation als An- und Abreise eingerechnet: ${fahrzeiten.join("; ")}.`);
  // Reise: Fahrzeit aus dem Feld, sonst aus der Kalkulation; Sätze aus „GD“, fehlen sie, die der Sonderregeln (Inland)
  const fzFeld = zahlAus(String(werte.fahrzeit ?? "")), fz = !Number.isNaN(fzFeld) && fzFeld >= 0 ? fzFeld : k ? fahrzeitKalk(k) : 0;
  const land = k?.rahmen.land.trim() ?? "";
  const inland = ort ? ort.startsWith("Deutschland") : !land || /^deutschland|^germany/i.test(land);
  const ueb = k?.rahmen.uebernachtung ?? 0, sp = k?.rahmen.spesen ?? 0;
  const reise: Reise = { fahrzeit: fz, tagesdauer: e.stundenVorOrt ?? TAG_VOR_ORT, rhythmus: rhythmusFuer(fz, inland), inland,
    uebernachtung: ueb > 0 ? ueb : SAETZE_INLAND.uebernachtung, spesenVoll: sp > 0 ? sp : SAETZE_INLAND.spesenVoll, spesenTeil: inland || !(sp > 0) ? SAETZE_INLAND.spesenTeil : sp };
  e.reise = reise;
  const grund: Grundlage = { ort: ort || "", land, km: k?.rahmen.anreise_km ?? 0, kmh: k?.rahmen.kmh || 100, reise, inland, tagHaus: e.stundenProTag, ausKalk: { uebernachtung: ueb > 0, spesen: sp > 0 } };
  const mitFahrzeit = pakete.some((p) => (p.phase === "Installation" || p.phase === "Inbetriebnahme") && (p.fahrzeit ?? 0) > 0);
  if (fz <= 0 && !mitFahrzeit) annahmen.unshift("**Fahrzeit fehlt:** Weder auf der Seite „Projekt“ noch in der Kalkulation („PM - BL“, Anreise in km) steht eine Anreise, und die Arbeitspakete haben keine Fahrzeit – Installation und Inbetriebnahme ohne An- und Abreise gerechnet.");
  else if (!inland && !(sp > 0)) annahmen.push(`Ausland ohne Spesensatz in der Kalkulation („GD“): mit den Inlandssätzen gerechnet – bitte prüfen.`);
  return { tab, pakete, e, annahmen, rueckwaerts, automatisch, termin, k, grund };
}

function terminplan(werte: Werte, files: Record<string, FileInfo>, extern: boolean): string {
  const { pakete, e, annahmen, rueckwaerts, automatisch, termin, k } = grundlagen(werte, files);
  const intern = planen(pakete, e);
  const start = intern.map((v) => v.anfang).sort()[0], ende = intern.find((v) => v.phase === "Meilenstein")!.anfang;
  if (rueckwaerts) {
    const heute = new Date().toISOString().slice(0, 10), warum = automatisch ? " (automatisch rückwärts, weil nur ein Liefertermin und kein Projektstart angegeben ist)" : "";
    annahmen.unshift(start < heute
      ? `**Liefertermin so nicht zu halten:** Rückwärts vom Liefertermin ${de(iso(termin!))} gerechnet, müsste das Projekt am ${de(start)} begonnen haben${warum}.`
      : `Rückwärts geplant: Übergabe ${de(ende)} (Liefertermin ${de(iso(termin!))}), spätester Projektstart ${de(start)}${warum}.`);
  } else if (termin !== null) {
    // Vorwärts mit Liefertermin: hält die Übergabe ihn?
    const kal = kalenderFuer(e).ort, ziel = kal.werktagBis(termin), ue = Date.parse(ende);   // Übergabe vor Ort
    annahmen.unshift(ue > ziel
      ? `**Liefertermin überschritten:** Vorwärts ab ${de(start)} gerechnet, liegt die Übergabe am ${de(ende)} – ${kal.werktage(ziel + TAG, ue)} Werktage nach dem Liefertermin ${de(iso(termin))}.`
      : `Vorwärts geplant: Übergabe ${de(ende)}, ${kal.werktage(ue + TAG, ziel)} Werktage vor dem Liefertermin ${de(iso(termin))}.`);
  }
  // Baustellenleitung: Zeit vor Ort laut Kalkulation (Tage = Wochen × 5) gegen die Zeit vor Ort im Plan
  for (const p of pakete.filter((x) => x.phase === "Baustellenleitung" && x.tage > 0)) {
    const v = intern.find((x) => x.phase === "Baustellenleitung" && x.name.startsWith(p.vorgang));
    const imPlan = v ? Math.round((v.dauer / 5) * 10) / 10 : 0, soll = Math.round((p.tage / 5) * 10) / 10;
    if (v && Math.abs(imPlan - soll) >= 1) annahmen.push(`Baustellenleitung: laut Kalkulation ${soll.toLocaleString("de-DE")} Wochen vor Ort, im Plan ${imPlan.toLocaleString("de-DE")} Wochen von der ersten Arbeit vor Ort bis zum letzten Arbeitstag vor der Übergabe – Einsatz prüfen.`);
  }
  if (extern) return alsMarkdown("Terminplan (extern)", zusammenfassen(intern, e), e, annahmen);
  // Wochenendarbeit vor Ort: Mit wenigen Personen braucht sie viele Wochenenden und bestimmt leicht die Übergabe
  const we = intern.filter((v) => /wochenende\s*$/i.test(v.name) && v.einsatz);
  if (we.length) {
    const zz = (n: number) => n.toLocaleString("de-DE", { maximumFractionDigits: 1 });
    const wochenenden = (v: (typeof we)[number]) => new Set(v.einsatz!.tage.filter((d) => d.art !== "frei vor Ort").map((d) => iso(d.t - ((new Date(d.t).getUTCDay() + 6) % 7) * TAG))).size;
    // Nur der längste steht ausführlich da, die übrigen als Spanne
    const liste = we.map((v) => ({ v, n: wochenenden(v), pp: pakete.find((x) => x.zeile === v.zeile && x.vorgang === v.name)?.personen ?? 1 })).sort((a, b) => b.n - a.n);
    const l = liste[0], rest = liste.slice(1), we1 = (n: number) => `${zz(n)} ${n === 1 ? "Wochenende" : "Wochenenden"}`;
    const spanne = rest.length ? (rest[0].n === rest.at(-1)!.n ? `je ${we1(rest[0].n)}` : `${rest.at(-1)!.n}–${we1(rest[0].n)}`) : "";
    annahmen.unshift(`**Wochenendarbeit Sa/So:** Nr ${l.v.nr} ${kurzName(l.v.name.replace(/\s*–\s*wochenende\s*$/i, ""))} braucht ${we1(l.n)} (${de(l.v.anfang)}–${de(l.v.ende)}) mit ${l.pp} ${l.pp === 1 ? "Person" : "Personen"}${l.n >= 4 ? " – mehr Personen verkürzen das (Seite „Arbeitspakete“, Spalte „Personen“)" : ""}.${rest.length ? ` Dazu ${rest.length} ${rest.length === 1 ? "Vorgang" : "Vorgänge"} mit ${spanne}.` : ""}`);
  }
  // Durchlaufzeit laut Kalkulation gegen den Plan; ist er länger, die Kette nennen, die die Übergabe bestimmt
  const soll = zahlAus(String(werte.durchlauf_wochen ?? "")), ist = planWochen(intern);
  if (!Number.isNaN(soll) && soll > 0) {
    const kette = bestimmendeKette(intern).filter((v) => v.dauer > 0).map((v) => `${v.name} (Nr ${v.nr}, ${v.dauer} Tage, bis ${de(v.ende)})`);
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

/** Sonderaufwände: derselbe Plan wie intern, daraus Fahrzeit, Spesen und Übernachtung je Installation und Inbetriebnahme */
function sonderaufwand(werte: Werte, files: Record<string, FileInfo>): string {
  const { tab, pakete, e, k, grund } = grundlagen(werte, files);
  const intern = planen(pakete, e);
  // Zielzellen über die Fundstelle der Zeile: so bleiben sie richtig, auch wenn Zeilen ergänzt oder umsortiert sind
  const quelle = new Map(tab.zeilen.map((z) => [(z.zeile ?? "").trim(), (z.quelle ?? "").trim()]));
  const kalk = new Map((k?.arbeitspakete ?? []).map((p) => [p.quelle, p]));
  const v: VorOrt[] = intern.filter((x) => x.einsatz).map((x) => {
    const p = pakete.find((y) => y.zeile === x.zeile && y.vorgang === x.name);
    return { nr: x.nr, gewerk: x.gewerk, name: x.name, stunden: p?.stunden ?? 0, personen: p?.personen ?? 1, einsatz: x.einsatz!, fahrzeitTabelle: p?.fahrzeit, ziel: kalk.get(quelle.get(x.zeile ?? "") ?? "")?.ziel };
  });
  const ohne = pakete.filter((p) => (p.phase === "Installation" || p.phase === "Inbetriebnahme") && p.tage > 0)
    .map((p) => `${p.gewerk}: ${p.vorgang} steht mit Tagen statt Stunden in der Tabelle – ohne Fahrzeit, Spesen und Übernachtung gerechnet.`);
  return sonderaufwandMarkdown(v, grund, ohne);
}

export function funktionAusfuehren(s: Step, werte: Werte, files: Record<string, FileInfo>): string {
  switch (s.funktion) {
    case "gu-kalk-lesen": return guKalkLesen(files);
    case "gu-terminplan-intern": return terminplan(werte, files, false);
    case "gu-terminplan-extern": return terminplan(werte, files, true);
    case "gu-sonderaufwand": return sonderaufwand(werte, files);
    default: throw new Error(`Der Schritt „${s.name}“ hat keine bekannte Funktion.`);
  }
}

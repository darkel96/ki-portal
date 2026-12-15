/**
 * Terminplan aus den Arbeitspaketen einer GU-Kalkulation – gerechnet, nicht von der KI geschätzt. Ergebnis ist
 * Markdown: ein Gantt-Diagramm (Mermaid) und die Vorgangstabelle, die der MS-Project-Export liest (msproject.ts).
 *
 * Annahmen (stehen auch unter dem Plan und lassen sich auf der Prüfseite ändern):
 * - Arbeitstage Montag bis Freitag ohne Feiertage und ohne Betriebsferien; Stunden ÷ (Arbeitszeit je Tag × Personen),
 *   aufgerundet, mindestens 1 Tag. Arbeitszeit = Tagesdauer minus Pause (sonderaufwand.ts). Installation und
 *   Inbetriebnahme mit Stunden legt einsatzPlanen() auf Tage – mit An- und Abreise, Pendeln oder 10/4-Regel. Zwei Kalender: Büro und Werkstatt mit den Feiertagen in Baden-Württemberg, vor Ort
 *   (VOR_ORT) mit denen des Einsatzorts (feiertage.ts) und den weiteren freien Tagen vor Ort.
 * - Lieferzeiten im GU-Zukauf sind Kalendertage (auch Wochenende, Feiertage und Betriebsferien), die Lieferung ist am
 *   nächsten Werktag da; Montagezeiten sind Arbeitstage.
 * - Terminierung vorwärts ab Projektstart oder rückwärts: Übergabe am Liefertermin, der Hub sucht den spätesten Start.
 * - Reihenfolge nach der Regel unten; je Paket lässt sie sich überschreiben (Paket.nach: Zeilen, die vorher fertig
 *   sein müssen; leer = ab Projektstart).
 * - Regel: Engineering ab Projektstart parallel → Werkstatt nach der Elektrokonstruktion des Gewerks;
 *   Lieferung Zukauf nach der technischen Klärung (CAD/Layout) → Montage Zukauf (Geräte wie Regalbediengeräte erst
 *   nach Regal und Stahlbau) → Installation nach Elektrokonstruktion, Werkstatt und den Montagen, die das Gewerk
 *   betreffen → Inbetriebnahme nach Installation und Software des Gewerks (IT und Visualisierung nach allen
 *   Installationen) → Dokumentation → Meilenstein Übergabe. Projektleitung läuft vom Start bis zur Übergabe mit,
 *   die Baustellenleitung von der ersten Arbeit vor Ort (Montage, Installation, Inbetriebnahme) bis zur Übergabe.
 */
import { PHASEN, type Phase } from "./gukalk";
import { STANDARD_ORT, feiertage, ostern } from "./feiertage";
import { TAG_HAUS, TAG_VOR_ORT, arbeitszeit, bleibenVorOrt, einsatzMitFahrzeit, hm, kannAnschliessen, verbinden, type Einsatz, type Reise } from "./sonderaufwand";

/**
 * tage: Lieferzeit (Kalendertage), Montagezeit (Arbeitstage), Baustellenleitung (Arbeitstage vor Ort).
 * zeile: Nummer der Zeile auf der Prüfseite; nach: Zeilen, die vorher fertig sein müssen – fehlt es, gilt die Regel,
 * eine leere Liste heißt „ab Projektstart“.
 */
/** fahrzeit: Fahrzeit laut Kalkulation für alle Personen zusammen (nur Installation und Inbetriebnahme) */
export type Paket = { gewerk: string; vorgang: string; phase: Phase; stunden: number; tage: number; personen: number; zeile?: string; nach?: string[]; fahrzeit?: number };
/** vorgaenger: Ende-Anfang; aa: Anfang-Anfang (nur im externen Plan, wenn Phasen sich überlappen) */
export type PlanVorgang = { nr: number; name: string; gewerk: string; phase: Phase | "Meilenstein"; anfang: string; ende: string; dauer: number; vorgaenger: number[]; aa?: number[]; info?: string; zeile?: string; einsatz?: Einsatz };
/**
 * betriebsferien: Freitext, z. B. „24.12.2026–06.01.2027; 02.08.2027–13.08.2027“.
 * richtung „rückwärts“: Die Übergabe liegt am liefertermin (bzw. dem Werktag davor), der Projektstart ergibt sich.
 */
/**
 * stundenProTag: Tagesdauer im Haus (Büro, Werkstatt); stundenVorOrt: auf der Baustelle (Phasen in VOR_ORT) – beide mit
 * Pause, gerechnet wird mit der Arbeitszeit. reise: An- und Abreise für Installation und Inbetriebnahme; fehlt sie,
 * zählen nur die Arbeitstage.
 */
export type Einstellungen = { projektstart: string; stundenProTag: number; stundenVorOrt?: number; reise?: Reise; betriebsferien?: string; richtung?: "vorwärts" | "rückwärts"; liefertermin?: string; einsatzort?: string; freiVorOrt?: string };

export const TAG = 86_400_000;
export const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
/** „2027-07-29“ → „29.07.2027“ – so stehen Daten in Tabellen und Texten; Mermaid rechnet intern weiter mit ISO */
export const de = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : d);

/**
 * Wer einen Einsatz vor Ort macht: Installation und Werkstatt (auch IBN-Unterstützung) sind ein Team, Inbetriebnahme ein
 * anderes – je Bereich (AUT, IT-Software, Visualisierung). Nur Einsätze desselben Teams werden zusammengelegt.
 */
/** Wochenendarbeit vor Ort: Installation oder Inbetriebnahme, Vorgang endet auf „– Wochenende“ (so liest ihn gukalk.ts) */
export const istWochenendarbeit = (p: Pick<Paket, "phase" | "vorgang">) => (p.phase === "Installation" || p.phase === "Inbetriebnahme") && /wochenende\s*$/i.test(p.vorgang);

const teamVon = (p: Paket) => `${p.gewerk.split(" ")[0]}|${/installation|werkstatt/i.test(p.vorgang) ? "werkstatt" : p.phase}`;
const utc = (j: number, m: number, d: number) => Date.UTC(j, m - 1, d);

/** Gesetzliche Feiertage in Baden-Württemberg: Datum → Name */
export const feiertageBW = (j: number): Map<string, string> => feiertage(STANDARD_ORT, j)!;
export { ostern };

const DATUM = /(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})\.(\d{1,2})\.(\d{2,4})/g;
const datumZahl = (m: RegExpMatchArray) => (m[1] ? utc(+m[1], +m[2], +m[3]) : utc(m[6].length === 2 ? 2000 + +m[6] : +m[6], +m[5], +m[4]));

/** Betriebsferien aus Freitext: je Abschnitt (Komma, Semikolon, Zeile) ein Tag oder ein Zeitraum aus zwei Daten */
export function betriebsferienAus(s: string): { tage: Set<string>; unklar: string[] } {
  const tage = new Set<string>(), unklar: string[] = [];
  for (const teil of String(s ?? "").split(/[;,\n]/).map((x) => x.trim()).filter(Boolean)) {
    const d = [...teil.matchAll(DATUM)].map(datumZahl);
    if (!d.length || d.length > 2 || (d.length === 2 && d[1] < d[0]) || (d.length === 2 && d[1] - d[0] > 120 * TAG)) { unklar.push(teil); continue; }
    for (let t = d[0]; t <= (d[1] ?? d[0]); t += TAG) tage.add(iso(t));
  }
  return { tage, unklar };
}

/**
 * Arbeitskalender: Montag bis Freitag ohne Feiertage und Betriebsferien. Ohne ort der Kalender im Büro (Baden-Württemberg),
 * mit ort der vor Ort: Feiertage des Einsatzorts (unbekannt = keine) und die weiteren freien Tage vor Ort.
 */
export function kalender(e: Pick<Einstellungen, "betriebsferien">, ort?: Pick<Einstellungen, "einsatzort" | "freiVorOrt">, wochenende = false) {
  const ferien = betriebsferienAus(e.betriebsferien ?? "").tage, extra = betriebsferienAus(ort?.freiVorOrt ?? "").tage;
  const name = ort?.einsatzort?.trim() || STANDARD_ORT;
  const jahre = new Map<number, Map<string, string>>();
  const jahr = (j: number) => { if (!jahre.has(j)) jahre.set(j, feiertage(name, j) ?? new Map()); return jahre.get(j)!; };
  // Ersatztage können ins Vorjahr fallen (USA: Neujahr am Samstag → 31.12.)
  const feiertag = (t: number) => { const j = new Date(t).getUTCFullYear(); return jahr(j).get(iso(t)) ?? jahr(j + 1).get(iso(t)); };
  const frei = (t: number): string | undefined => feiertag(t) ?? (ferien.has(iso(t)) ? "Betriebsferien" : extra.has(iso(t)) ? "frei vor Ort" : undefined);
  // Wochenendkalender (Wochenendarbeit vor Ort): nur Samstag und Sonntag, ebenfalls ohne Feiertage und freie Tage
  const istWerktag = (t: number) => { const d = new Date(t).getUTCDay(); return (wochenende ? d === 0 || d === 6 : d !== 0 && d !== 6) && !frei(t); };
  /** Nächster Werktag ab t (t selbst, wenn es einer ist) */
  const werktagAb = (t: number) => { while (!istWerktag(t)) t += TAG; return t; };
  /** Letzter Tag eines Vorgangs, der an t beginnt und n Werktage dauert */
  const endeNach = (t: number, n: number) => { let rest = Math.max(1, n) - 1; while (rest > 0) { t += TAG; if (istWerktag(t)) rest--; } return t; };
  const werktage = (a: number, b: number) => { let n = 0; for (let t = a; t <= b; t += TAG) if (istWerktag(t)) n++; return n; };
  /** Freie Werktage (Mo–Fr) zwischen a und b, mit Grund */
  const freieTage = (a: number, b: number) => { const out: [string, string][] = []; for (let t = a; t <= b; t += TAG) { const d = new Date(t).getUTCDay(); const g = d !== 0 && d !== 6 ? frei(t) : undefined; if (g) out.push([iso(t), g]); } return out; };
  /** Letzter Werktag bis t (t selbst, wenn es einer ist) */
  const werktagBis = (t: number) => { while (!istWerktag(t)) t -= TAG; return t; };
  /** n Werktage weiter (n > 0) oder zurück (n < 0) */
  const plus = (t: number, n: number) => { for (let i = 0; i < Math.abs(n); i++) { do t += Math.sign(n) * TAG; while (!istWerktag(t)); } return t; };
  return { istWerktag, werktagAb, werktagBis, endeNach, naechster: (t: number) => werktagAb(t + TAG), werktage, freieTage, plus };
}
type Kalender = ReturnType<typeof kalender>;

/** Phasen, die beim Kunden stattfinden: Sie rechnen mit dem Kalender des Einsatzorts (Lieferung: Ankunft vor Ort) */
export const VOR_ORT: (Phase | "Meilenstein")[] = ["Lieferung", "Montage", "Installation", "Inbetriebnahme", "Baustellenleitung", "Meilenstein"];

/** Beide Kalender und welcher für eine Phase gilt */
export function kalenderFuer(e: Pick<Einstellungen, "betriebsferien" | "einsatzort" | "freiVorOrt">) {
  const buero = kalender(e), ort = kalender(e, e), we = kalender(e, e, true);
  return { buero, ort, we, von: (ph: Phase | "Meilenstein"): Kalender => (VOR_ORT.includes(ph) ? ort : buero) };
}
type Kalender2 = ReturnType<typeof kalenderFuer>;

/** Datum aus „2027-01-04“ oder „04.01.2027“; null, wenn keins darin steht */
export function datumAus(s: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s.trim()) ?? /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(s.trim());
  if (m && m[1].length === 4) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return m ? Date.UTC(+m[3], +m[2] - 1, +m[1]) : null;
}

function startDatum(s: string): number {
  const d = datumAus(s);
  if (d !== null) return d;
  const h = new Date();
  return Date.UTC(h.getFullYear(), h.getMonth(), h.getDate()) + 7 * TAG;
}

/** Dauer in Arbeitstagen; eine Lieferung rechnet planen() in Kalendertagen */
export const dauerTage = (p: Paket, stundenProTag: number) =>
  p.tage > 0 ? Math.ceil(p.tage) : Math.max(1, Math.ceil(p.stunden / (Math.max(1, stundenProTag) * Math.max(1, p.personen || 1))));

/**
 * Welche Zukauf-Montagen betreffen ein Gewerk? Über Stichworte im Namen. Regal, Stahlbau und Bühne sind die Grundlage
 * für alle. Ein Gewerk ohne erkanntes Stichwort wartet auf alle Montagen (sicher ist sicher). Bei Zukäufen zählt nur der
 * Abschnitt (Gewerk), nicht der Vorgang: Dort steht der Lieferant, z. B. „Beispiel Fördertechnik AG“ beim Regalbediengerät.
 */
const STICHWORTE: [string, RegExp][] = [
  ["rbg", /regalbedien|\brbg\b/i], ["shuttle", /shuttle/i], ["ebb", /\bebb\b|\behb\b|elektroboden|elektrohänge/i],
  ["sorter", /sorter/i], ["foerdertechnik", /fördertechnik|foerdertechnik|\bft\b|förderanlage/i],
];
const stichworte = (s: string) => STICHWORTE.filter(([, re]) => re.test(s)).map(([k]) => k);
export const istGrundlage = (p: Pick<Paket, "gewerk">) => {
  const s = p.gewerk;
  return !/regalbedien|\brbg\b/i.test(s) && /regalstahlbau|stahlbau|bühne|abgitterung|regalanlage|\bregale?\b/i.test(s);
};

/** Phasen, die das ganze Projekt bzw. die Arbeit vor Ort begleiten: keine Vorgänger, keine Nachfolger */
export const BEGLEITEND: Phase[] = ["Projektleitung", "Baustellenleitung"];

/** Vorgänger nach der Regel als Zeilennummern – zum Vorbelegen der Spalte „Beginnt nach“ (nur Pakete mit Zeile, Stunden oder Tagen) */
export function regelZeilen(pakete: Paket[]): Map<Paket, string[]> {
  const arbeit = pakete.filter((p) => (p.stunden > 0 || p.tage > 0) && PHASEN.includes(p.phase) && !BEGLEITEND.includes(p.phase));
  return new Map([...regel(arbeit)].map(([p, vor]) => [p, vor.map((x) => x.zeile ?? "").filter(Boolean)]));
}

/** Vorgänger je Paket nach der fachlichen Regel; die Reihenfolge der Map ist eine gültige Planungsreihenfolge */
function regel(arbeit: Paket[]): Map<Paket, Paket[]> {
  const vor = new Map<Paket, Paket[]>();
  const von = (phase: Phase, gewerk?: string) => arbeit.filter((p) => p.phase === phase && (gewerk === undefined || p.gewerk === gewerk));
  const istIt = (g: string) => /^it-|^visualisierung/i.test(g);
  const cad = arbeit.filter((p) => p.phase === "Engineering" && /cad|layout|technische klärung/i.test(p.vorgang));
  const elektro = (g: string) => { const e = von("Engineering", g).filter((x) => /elektro|hw/i.test(x.vorgang)); return e.length ? e : von("Engineering", g); };

  for (const p of von("Engineering")) vor.set(p, []);
  for (const p of von("Werkstatt")) vor.set(p, elektro(p.gewerk));
  for (const p of von("Lieferung")) vor.set(p, cad);
  // Montage nach der eigenen Lieferung; Geräte (nicht Regal/Stahlbau) zusätzlich nach allen Montagen der Grundlage
  const lieferungZu = (p: Paket) => {
    const l = von("Lieferung", p.gewerk).find((x) => x.vorgang.replace(/^Lieferung /, "") === p.vorgang.replace(/^Montage /, ""));
    return l ? [l] : von("Lieferung", p.gewerk);
  };
  const grundlage = von("Montage").filter(istGrundlage);
  for (const p of grundlage) vor.set(p, lieferungZu(p));
  for (const p of von("Montage").filter((x) => !istGrundlage(x))) vor.set(p, [...lieferungZu(p), ...(stichworte(p.gewerk).length ? grundlage : [])]);
  const alleMontagen = von("Montage");
  const montagenFuer = (gewerk: string) => {
    const s = stichworte(gewerk);
    if (!s.length) return alleMontagen;
    return alleMontagen.filter((m) => istGrundlage(m) || stichworte(m.gewerk).some((x) => s.includes(x)));
  };
  // Installation braucht Elektroplanung, Schaltschränke und die Montagen, die das Gewerk betreffen – nicht die Software
  for (const p of von("Installation")) vor.set(p, [...von("Werkstatt", p.gewerk), ...elektro(p.gewerk), ...montagenFuer(p.gewerk)]);
  const alleInstallationen = von("Installation");
  for (const p of von("Inbetriebnahme")) {
    const eigene = von("Installation", p.gewerk);
    vor.set(p, istIt(p.gewerk) || !eigene.length ? [...von("Engineering", p.gewerk), ...alleInstallationen] : [...eigene, ...von("Engineering", p.gewerk)]);
  }
  for (const p of von("Dokumentation")) { const ibn = von("Inbetriebnahme", p.gewerk); vor.set(p, ibn.length ? ibn : von("Inbetriebnahme")); }
  return vor;
}

/**
 * Interner Plan: ein Vorgang je Arbeitspaket, gruppiert nach Gewerk. Vorwärts ab Projektstart; rückwärts so, dass die
 * Übergabe am Liefertermin liegt (bzw. am Werktag davor) – gesucht wird der späteste Start, der das schafft.
 */
export function planen(pakete: Paket[], e: Einstellungen): PlanVorgang[] {
  const kk = kalenderFuer(e), k = kk.buero;
  if (e.richtung !== "rückwärts") return planAb(pakete, e, kk, k.werktagAb(startDatum(e.projektstart)));
  const termin = datumAus(e.liefertermin ?? "");
  if (termin === null) throw new Error("Für die Rückwärtsterminierung fehlt der Liefertermin – bitte auf der Seite „Projekt“ eintragen.");
  const ziel = kk.ort.werktagBis(termin);   // Übergabe vor Ort
  const uebergabe = (plan: PlanVorgang[]) => Date.parse(plan.find((v) => v.phase === "Meilenstein")!.anfang);
  let start = ziel, bester: { plan: PlanVorgang[]; ende: number } | null = null, letzter: PlanVorgang[] = [];
  const versucht = new Set<number>();
  // Die Dauer hängt am Kalender (Feiertage, Betriebsferien, Lieferungen in Kalendertagen): schrittweise annähern
  for (let i = 0; i < 40 && !versucht.has(start); i++) {
    versucht.add(start);
    letzter = planAb(pakete, e, kk, start);
    const ende = uebergabe(letzter);
    if (ende <= ziel && (!bester || ende > bester.ende)) bester = { plan: letzter, ende };
    if (ende === ziel) break;
    start = ende > ziel ? k.plus(start, -k.werktage(ziel + TAG, ende)) : k.plus(start, k.werktage(ende + TAG, ziel));
  }
  return (bester ?? { plan: letzter }).plan;
}

/** Plan ab dem Werktag t0 */
function planAb(pakete: Paket[], e: Einstellungen, kk: Kalender2, t0: number): PlanVorgang[] {
  const stdHaus = arbeitszeit(e.stundenProTag > 0 ? e.stundenProTag : TAG_HAUS), stdOrt = arbeitszeit(e.stundenVorOrt && e.stundenVorOrt > 0 ? e.stundenVorOrt : TAG_VOR_ORT);
  const arbeit = pakete.filter((p) => (p.stunden > 0 || p.tage > 0) && PHASEN.includes(p.phase));
  const plan: (PlanVorgang & { t1: number; t2: number })[] = [];
  const termine = new Map<Paket, { nr: number; t2: number }>();
  const einsaetze: { team: string; personen: number; e: Einsatz }[] = [];
  let id = 0;
  const setze = (p: Paket, nachher: Paket[]) => {
    const vor = nachher.map((x) => termine.get(x)).filter((x): x is { nr: number; t2: number } => !!x);
    const k = istWochenendarbeit(p) ? kk.we : kk.von(p.phase), std = VOR_ORT.includes(p.phase) ? stdOrt : stdHaus;
    const t1 = vor.length ? k.naechster(Math.max(...vor.map((x) => x.t2))) : k.werktagAb(t0);
    // Lieferung in Kalendertagen: am nächsten Werktag nach dem letzten Liefertag da
    // Installation und Inbetriebnahme nach Stunden: Einsatz vor Ort mit An- und Abreise (Stunden je Person)
    let einsatz: Einsatz | undefined;
    if (e.reise && (p.phase === "Installation" || p.phase === "Inbetriebnahme") && !(p.tage > 0) && p.stunden > 0) {
      const pp = Math.max(1, p.personen || 1), team = teamVon(p), r = e.reise;
      // Endet direkt davor ein Einsatz desselben Teams, bleiben die Leute vor Ort – nur bei gleicher Personenzahl
      const q = einsaetze.find((x) => x.team === team && x.e.weiter === undefined && kannAnschliessen(x.e, t1, r));
      const weiter = q && q.personen === pp;
      einsatz = einsatzMitFahrzeit(k, weiter ? q.e.tage.at(-1)!.t + TAG : t1, p.stunden / pp, r, (p.fahrzeit ?? 0) / pp, weiter ? { vorOrt: true, serie: q.e.serie } : undefined);
      einsatz.id = ++id;
      if (weiter) {
        bleibenVorOrt(q.e, r, einsatz.id); q.e.weiter = einsatz.id; einsatz.von = q.e.id;
        const erster = einsatz.tage.find((d) => d.art !== "frei vor Ort");
        if (erster) erster.schon = q.e.id;
      }
      else if (q) einsatz.getrennt = q.e.id;
      einsaetze.push({ team, personen: pp, e: einsatz });
    }
    // Beginnt der Einsatz später (keine Anreise für einen Tag vor dem Wochenende), zählt sein erster Arbeitstag
    const ta = einsatz?.tage.find((d) => d.art !== "frei vor Ort")?.t ?? t1;
    const t2 = einsatz ? einsatz.ende : p.phase === "Lieferung" && p.tage > 0 ? k.werktagAb(t1 + (Math.ceil(p.tage) - 1) * TAG) : k.endeNach(t1, dauerTage(p, std));
    const d = einsatz || (p.phase === "Lieferung" && p.tage > 0) ? k.werktage(ta, t2) : dauerTage(p, std);
    // Aufwand für die Beschriftung im Gantt (nur intern): Stunden und Personen bzw. Liefer-/Montagetage
    const z = (n: number) => n.toLocaleString("de-DE", { maximumFractionDigits: 1 });
    const info = p.tage > 0 ? `${z(p.tage)} ${p.phase === "Lieferung" ? "Kalendertage" : "Arbeitstage"}` : `${z(p.stunden)} h${p.personen > 1 ? ` – ${z(p.personen)} Personen` : ""}`;
    const v = { nr: 0, name: p.vorgang, gewerk: p.gewerk, phase: p.phase, anfang: iso(ta), ende: iso(t2), dauer: d, vorgaenger: [...new Set(vor.map((x) => x.nr))], info, t1: ta, t2, zeile: p.zeile, einsatz };
    plan.push(v);
    termine.set(p, { nr: -plan.length, t2 });
    return v;
  };
  const von = (phase: Phase) => arbeit.filter((p) => p.phase === phase);

  // Vorgänger: je Paket überschrieben (Spalte „Beginnt nach“) oder nach der Regel; begleitende Phasen planen sich unten
  const nachRegel = regel(arbeit.filter((p) => !BEGLEITEND.includes(p.phase)));
  const zeilen = new Map(arbeit.filter((p) => p.zeile).map((p) => [p.zeile!, p]));
  const vorgaenger = (p: Paket) => (p.nach ? p.nach.map((z) => zeilen.get(z)).filter((x): x is Paket => !!x && !BEGLEITEND.includes(x.phase) && x !== p) : nachRegel.get(p) ?? []);
  const inArbeit = new Set<Paket>();
  const plane = (p: Paket, pfad: Paket[]) => {
    if (termine.has(p)) return;
    if (inArbeit.has(p)) {
      const kreis = [...pfad.slice(pfad.indexOf(p)), p].map((x) => (x.zeile ? `Zeile ${x.zeile}` : x.vorgang));
      throw new Error(`Die Reihenfolge bildet einen Kreis: ${kreis.join(" → ")}. Bitte in der Spalte „Beginnt nach“ auflösen.`);
    }
    inArbeit.add(p);
    const vor = vorgaenger(p);
    for (const x of vor) plane(x, [...pfad, p]);
    setze(p, vor);
  };
  for (const p of nachRegel.keys()) plane(p, []);
  // Über alle Einsätze: wer am Tag vor der nächsten Anreise abreisen würde, bleibt vor Ort (z. B. Fr → Wochenendarbeit Sa)
  if (e.reise) verbinden(einsaetze, e.reise);

  // Meilenstein Übergabe nach allen Arbeiten (bis hier stehen Projekt- und Baustellenleitung noch nicht im Plan)
  const tEnde = plan.length ? kk.ort.naechster(Math.max(...plan.map((v) => v.t2))) : kk.ort.werktagAb(t0);
  // Begleitend bis zum letzten Arbeitstag vor der Übergabe – im Kalender der Phase (Projektleitung Büro, Baustellenleitung vor Ort)
  const begleitend = (p: Paket, t1: number, zusatz: string) => {
    const k = kk.von(p.phase);
    t1 = k.werktagAb(t1);
    let bisEnde = tEnde - TAG;
    while (bisEnde > t1 && !k.istWerktag(bisEnde)) bisEnde -= TAG;
    const t2 = Math.max(t1, bisEnde);
    plan.push({ nr: 0, name: `${p.vorgang} (${zusatz})`, gewerk: p.gewerk, phase: p.phase, anfang: iso(t1), ende: iso(t2), dauer: Math.max(1, k.werktage(t1, t2)), vorgaenger: [], t1, t2 });
  };
  // Projektleitung begleitet das ganze Projekt, die Baustellenleitung die Arbeit vor Ort bis zur Übergabe
  for (const p of von("Projektleitung")) begleitend(p, t0, `begleitend, ${p.stunden} h`);
  const vorOrt = plan.filter((v) => v.phase === "Montage" || v.phase === "Installation" || v.phase === "Inbetriebnahme");
  const tVorOrt = vorOrt.length ? Math.min(...vorOrt.map((v) => v.t1)) : t0;
  for (const p of von("Baustellenleitung")) begleitend(p, tVorOrt, `ab der ersten Arbeit vor Ort, ${p.stunden} h`);
  plan.push({ nr: 0, name: "Übergabe", gewerk: "Abschluss", phase: "Meilenstein", anfang: iso(tEnde), ende: iso(tEnde), dauer: 0, vorgaenger: [], t1: tEnde, t2: tEnde });

  // Sortieren: nach Gewerk (in der Reihenfolge des ersten Auftretens), darin nach Anfang; dann Nummern vergeben
  const gewerke = [...new Set(["Projekt", ...pakete.map((p) => p.gewerk), "Abschluss"])];
  const sortiert = [...plan].sort((a, b) => gewerke.indexOf(a.gewerk) - gewerke.indexOf(b.gewerk) || a.t1 - b.t1 || (a.phase === "Meilenstein" ? 1 : 0) - (b.phase === "Meilenstein" ? 1 : 0));
  const neu = new Map<number, number>();
  plan.forEach((v, i) => neu.set(-(i + 1), sortiert.indexOf(v) + 1));
  sortiert.forEach((v, i) => { v.nr = i + 1; v.vorgaenger = v.vorgaenger.map((x) => neu.get(x) ?? x).sort((a, b) => a - b); });
  // Übergabe hängt am Ende aller Arbeiten (ohne Projekt- und Baustellenleitung)
  const ue = sortiert.find((v) => v.phase === "Meilenstein")!;
  const letzte = sortiert.filter((v) => v.phase !== "Projektleitung" && v.phase !== "Baustellenleitung" && v.phase !== "Meilenstein");
  const spaeteste = letzte.length ? Math.max(...letzte.map((v) => v.t2)) : t0;
  ue.vorgaenger = letzte.filter((v) => v.t2 === spaeteste).map((v) => v.nr);
  return sortiert.map(({ t1: _a, t2: _b, ...v }) => v);
}

/**
 * Die Kette, die die Übergabe bestimmt: von der Übergabe rückwärts jeweils der Vorgänger, der zuletzt endet.
 * Ergebnis in zeitlicher Reihenfolge, ohne die Übergabe.
 */
export function bestimmendeKette(plan: PlanVorgang[]): PlanVorgang[] {
  const nach = new Map(plan.map((v) => [v.nr, v]));
  const kette: PlanVorgang[] = [];
  let v = plan.find((x) => x.phase === "Meilenstein");
  while (v && v.vorgaenger.length && kette.length < 50) {
    const vor = v.vorgaenger.map((n) => nach.get(n)).filter((x): x is PlanVorgang => !!x).sort((a, b) => (a.ende < b.ende ? 1 : a.ende > b.ende ? -1 : b.dauer - a.dauer))[0];
    if (!vor) break;
    kette.unshift(vor);
    v = vor;
  }
  return kette;
}

/** Wochen vom ersten Anfang bis zur Übergabe (Kalenderwochen, auf eine Stelle gerundet) */
export const planWochen = (plan: PlanVorgang[]) => {
  if (!plan.length) return 0;
  const a = Date.parse(plan.map((v) => v.anfang).sort()[0]), b = Date.parse(plan.map((v) => v.ende).sort().at(-1)!);
  return Math.round(((b - a) / TAG / 7) * 10) / 10;
};

/** Externer Plan: ein Vorgang je Phase, Anfang und Ende aus dem internen Plan */
export function zusammenfassen(intern: PlanVorgang[], e: Pick<Einstellungen, "betriebsferien" | "einsatzort" | "freiVorOrt"> = {}): PlanVorgang[] {
  const kk = kalenderFuer(e);
  const namen: Record<string, string> = {
    Projektleitung: "Projektleitung", Baustellenleitung: "Baustellenleitung vor Ort", Engineering: "Engineering und Software", Werkstatt: "Fertigung Schaltschränke (Werkstatt)",
    Lieferung: "Lieferung Zukaufgewerke", Montage: "Montage Zukaufgewerke", Installation: "Installation vor Ort",
    Inbetriebnahme: "Inbetriebnahme", Dokumentation: "Dokumentation", Meilenstein: "Übergabe",
  };
  const out: PlanVorgang[] = [];
  for (const ph of [...PHASEN, "Meilenstein"] as const) {
    const v = intern.filter((x) => x.phase === ph);
    if (!v.length) continue;
    const anfang = v.map((x) => x.anfang).sort()[0], ende = v.map((x) => x.ende).sort().at(-1)!;
    out.push({ nr: out.length + 1, name: namen[ph], gewerk: ph === "Meilenstein" ? "Abschluss" : ph === "Projektleitung" || ph === "Baustellenleitung" ? "Projekt" : "Ausführung", phase: ph, anfang, ende,
      dauer: ph === "Meilenstein" ? 0 : kk.von(ph).werktage(Date.parse(anfang), Date.parse(ende)), vorgaenger: [] });
  }
  // Vorgänger aus dem internen Plan: Phase A kommt vor Phase B, wenn ein Vorgang von B auf einen Vorgang von A wartet
  // (Regel und „Beginnt nach“ gelten so auch extern). Begleitende Phasen haben keine Vorgänger und sind keine.
  const phaseVon = new Map(intern.map((v) => [v.nr, v.phase]));
  const vorPhasen = new Map<string, Set<string>>();
  for (const v of intern) for (const n of v.vorgaenger) {
    const ph = phaseVon.get(n);
    if (!ph || ph === v.phase || BEGLEITEND.includes(ph as Phase) || BEGLEITEND.includes(v.phase as Phase)) continue;
    if (!vorPhasen.has(v.phase)) vorPhasen.set(v.phase, new Set());
    vorPhasen.get(v.phase)!.add(ph);
  }
  const erreicht = (von: string, ziel: string, gesehen = new Set<string>()): boolean => {
    for (const x of vorPhasen.get(von) ?? []) {
      if (x === ziel) return true;
      if (!gesehen.has(x)) { gesehen.add(x); if (erreicht(x, ziel, gesehen)) return true; }
    }
    return false;
  };
  for (const v of out) {
    const alle = [...(vorPhasen.get(v.phase) ?? [])];
    // Doppeltes weglassen: A → C entfällt, wenn schon A → B → C (nicht bei Kreisen zwischen A und B)
    const direkt = alle.filter((a) => !alle.some((b) => b !== a && erreicht(b, a) && !erreicht(a, b)));
    const vor = out.filter((x) => direkt.includes(x.phase));
    // Ende-Anfang nur, wenn die Phase davor wirklich vorher endet (Phasen überlappen zwischen Gewerken, MS Project würde
    // sonst verschieben); sonst Anfang-Anfang, wenn sie vorher beginnt
    v.vorgaenger = vor.filter((x) => x.ende < v.anfang).map((x) => x.nr);
    const aa = vor.filter((x) => !(x.ende < v.anfang) && x.anfang < v.anfang).map((x) => x.nr);
    if (aa.length) v.aa = aa;
  }
  return out;
}

const mermaidText = (s: string) => s.replace(/[:#;,]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
const zelle = (s: string) => s.replace(/\|/g, "/").replace(/\n/g, " ");
const kurz = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;

export function alsMarkdown(titel: string, plan: PlanVorgang[], e: Einstellungen, annahmen: string[]): string {
  if (!plan.length) return `## ${titel}\n\nKeine Arbeitspakete mit Stunden oder Wochen – bitte die Tabelle auf der Prüfseite ergänzen.`;
  const start = plan.map((v) => v.anfang).sort()[0], ende = plan.map((v) => v.ende).sort().at(-1)!;
  const kk = kalenderFuer(e), ort = e.einsatzort?.trim() || STANDARD_ORT;
  const freiBuero = kk.buero.freieTage(Date.parse(start), Date.parse(ende)), freiOrt = kk.ort.freieTage(Date.parse(start), Date.parse(ende));
  const frei = [...new Map([...freiBuero, ...freiOrt]).entries()].sort();   // im Gantt grau: Büro und vor Ort
  // Abschnittsnamen (Gewerke) stehen links neben den Balken: Platz nach dem längsten, damit sie nicht hineinlaufen
  const abschnitt = (g: string) => { const t = mermaidText(g); return t.length > 36 ? `${t.slice(0, 35)}…` : t; };
  const links = Math.min(260, Math.max(75, Math.ceil(Math.max(...plan.map((v) => abschnitt(v.gewerk).length)) * 6.8) + 16));
  // Achse: Mermaid wählt bei kurzen Plänen 12-Stunden-Striche – mit Tagesformat stünde jeder Tag doppelt da
  const spanne = (Date.parse(ende) - Date.parse(start)) / TAG;
  const achse = spanne <= 21 ? ["  tickInterval 1day", "  axisFormat %d.%m."] : spanne <= 150 ? ["  tickInterval 1week", "  weekday monday", "  axisFormat %d.%m."] : ["  tickInterval 1month", "  axisFormat %m.%Y"];
  const gantt = ["```mermaid", `%%{init: {"gantt": {"leftPadding": ${links}}}}%%`, "gantt", `  title ${mermaidText(titel)}`, "  dateFormat YYYY-MM-DD", ...achse, `  excludes weekends${frei.map(([d]) => ` ${d}`).join("")}`];
  let gruppe = "";
  for (const v of plan) {
    if (v.gewerk !== gruppe) { gruppe = v.gewerk; gantt.push(`  section ${abschnitt(gruppe)}`); }
    const name = v.info ? `${v.name} (${v.info})` : v.name;
    gantt.push(v.dauer === 0 ? `  ${mermaidText(name)} :milestone, v${v.nr}, ${v.anfang}, 0d` : `  ${mermaidText(name)} :v${v.nr}, ${v.anfang}, ${iso(Date.parse(v.ende) + TAG)}`);   // Mermaid zählt das Ende nicht mit
  }
  gantt.push("```");
  const tabelle = [
    "| Nr | Vorgangsname | Dauer (Tage) | Anfang | Ende | Vorgänger | Gewerk |",
    "| ---: | --- | ---: | --- | --- | --- | --- |",
    ...plan.map((v) => `| ${v.nr} | ${zelle(v.name)} | ${v.dauer} | ${de(v.anfang)} | ${de(v.ende)} | ${[...v.vorgaenger.map(String), ...(v.aa ?? []).map((n) => `${n}AA`)].sort((a, b) => parseInt(a) - parseInt(b)).join(";")} | ${zelle(v.gewerk)} |`),
  ];
  // Freie Tage zusammengefasst: Feiertage einzeln, Betriebsferien als Zeitraum
  const tage = (f: [string, string][]) => f.filter(([, g]) => g !== "Betriebsferien").map(([d, g]) => `${kurz(d)} ${g}`).join(", ");
  const ferien = frei.filter(([, g]) => g === "Betriebsferien").map(([d]) => d);
  const ferienText = ferien.length ? `; Betriebsferien ${ferien.length} Arbeitstage (${kurz(ferien[0])}–${kurz(ferien.at(-1)!)})` : "";
  const th = e.stundenProTag || TAG_HAUS, to = e.stundenVorOrt || TAG_VOR_ORT;
  const std = `Arbeitstag je Person: im Haus ${hm(th)}, auf der Baustelle ${hm(to)} – abzüglich Pause (30 Minuten ab 6 Stunden, 45 ab 9) bleiben ${hm(arbeitszeit(th))} bzw. ${hm(arbeitszeit(to))} Arbeitszeit, Montag bis Freitag`;
  const gleich = ort === STANDARD_ORT && !e.freiVorOrt?.trim();
  const kalenderText = gleich
    ? `- ${std}, ohne Feiertage in Baden-Württemberg und Betriebsferien${tage(freiBuero) ? ` – im Zeitraum: ${tage(freiBuero)}` : ""}${ferienText}.`
    : `- ${std}. Büro und Werkstatt ohne Feiertage in Baden-Württemberg${tage(freiBuero) ? ` (im Zeitraum: ${tage(freiBuero)})` : ""}; vor Ort – Lieferung, Montage, Installation, Inbetriebnahme, Baustellenleitung, Übergabe – ohne Feiertage am Einsatzort ${ort}${e.freiVorOrt?.trim() ? " und die weiteren freien Tage vor Ort" : ""}${tage(freiOrt) ? ` (im Zeitraum: ${tage(freiOrt)})` : ""}; Betriebsferien gelten überall${ferienText}.`;
  // Was der Planer prüfen muss (fett markierte Hinweise) steht oben im Kasten, die übrigen Annahmen unter dem Plan
  const pruefen = annahmen.filter((a) => a.startsWith("**")), rest = annahmen.filter((a) => !a.startsWith("**"));
  const kasten = pruefen.length ? ["> **Bitte prüfen**", ">", ...pruefen.map((a) => `> - ${a}`), ""] : [];
  return [`## ${titel}`, "", `**Projektstart ${de(start)} · Übergabe ${de(ende)} · ${planWochen(plan).toLocaleString("de-DE", { maximumFractionDigits: 1 })} Wochen**`, "", ...kasten, ...gantt, "", ...tabelle, "",
    "**Annahmen**", ...rest.map((a) => (a.startsWith("  ") ? `  - ${a.trim()}` : `- ${a}`)),
    kalenderText,
    "- MS Project rechnet mit seinem eigenen Kalender nach: Feiertage und Betriebsferien dort im Projektkalender eintragen, sonst enden Vorgänge, die über sie laufen, früher."].join("\n");
}

export const ANNAHMEN = [
  "Lieferzeiten aus dem GU-Zukauf sind Kalendertage – die Lieferung läuft auch am Wochenende, an Feiertagen und in den Betriebsferien und ist am nächsten Werktag da. Montagezeiten sind Arbeitstage.",
  "Installation und IBN-Unterstützung der Werkstatt (Reiter „Automatisierung“) sind mit 2 Personen vorbelegt, alles andere mit 1 Person – auf der Prüfseite änderbar.",
  "Reihenfolge laut Spalte „Beginnt nach“ auf der Prüfseite, vorbelegt nach dieser Regel:",
  "  Engineering startet zum Projektstart; Lieferungen nach der technischen Klärung (CAD/Layout).",
  "  Werkstatt nach der Elektrokonstruktion des Gewerks. Geräte (z. B. Regalbediengeräte, Shuttle) werden erst nach Regal und Stahlbau montiert.",
  "  Installation nach Elektrokonstruktion und Werkstatt des Gewerks und nach den Zukauf-Montagen, die es betreffen (erkannt am Namen; Regal und Stahlbau betreffen alle, ohne Treffer alle Montagen).",
  "  Inbetriebnahme nach Installation und Software des Gewerks; IT und Visualisierung nach allen Installationen.",
  "Projektleitung begleitet das ganze Projekt, die Baustellenleitung die Arbeit vor Ort – jeweils bis zum letzten Arbeitstag vor der Übergabe.",
  "Installation und Inbetriebnahme mit Stunden: Einsatz vor Ort nach den Sonderregeln – Fahrzeit laut Kalkulation je Person (Fahrzeit ÷ Personen) auf die An- und Abreisetage verteilt, ohne sie aus der Entfernung; Fahrt und Arbeit höchstens 10 h am Tag, Pendeln bis 30 Minuten (die Fahrt ist Arbeitszeit), im Ausland 10/4-Regel. Einzelheiten auf der Seite „Sonderaufwände“.",
  "Folgt ein Einsatz vor Ort direkt auf einen anderen desselben Teams mit gleicher Personenzahl (z. B. Installation → IBN-Unterstützung der Werkstatt), bleiben die Leute dort – ohne Heimfahrt dazwischen.",
  "Wochenendarbeit vor Ort (Installation, Inbetriebnahme) steht als eigener Vorgang „– Wochenende“ auf Samstag und Sonntag; die Dauer zählt die Wochenendtage. In MS Project dafür einen Kalender Samstag/Sonntag zuweisen. Nachtarbeit und Wochenendarbeit im Haus sind nicht eingeplant.",
];

/**
 * Sonderregeln der Kalkulation (Fachseite, „Definition von Sonderregeln“, 15.12.2026) – gerechnet, nicht geschätzt:
 *
 * - Arbeitstag im Haus 7 h 48 min, vor Ort 10 h (Tagesdauer). Pause nach Arbeitsdauer: ab 9 h 45 min, ab 6 h 30 min,
 *   darunter keine. Reale Arbeitszeit = Tagesdauer minus Pause (im Haus 7 h 18 min, vor Ort 9 h 15 min).
 * - Einfache Fahrzeit ab Leingarten bis 30 Minuten: jeden Arbeitstag hin und zurück, keine Spesen und Übernachtung. Das
 *   Fahren ist Arbeitszeit (Arbeitszeitgesetz; das Team arbeitet gemeinsam, also gilt die Grenze des Fahrers für alle):
 *   Fahrt und Arbeit zusammen höchstens 10 h.
 * - Ab 31 Minuten: Anreise am ersten Tag (in der Regel montags), Abreise am letzten Arbeitstag der Woche (freitags);
 *   an diesen Tagen Fahrt und Arbeit zusammen höchstens 10 h – für alle, auch Mitfahrer (Sonderregeln). Die Pause kommt
 *   dazu und richtet sich nach Fahrt und Arbeit zusammen. Übernachtung je Nacht, Spesen je Kalendertag:
 *   An- und Abreisetag der kleine Satz (Inland 22 €), Tage dazwischen (24 h weg) der volle (Inland 43 €). Für einen
 *   einzelnen Tag vor dem Wochenende wird nicht angereist, wenn die Arbeit dann nicht fertig ist – Anreise am Montag.
 * - 10/4-Regel: nach 10 Arbeitstagen vor Ort 4 Tage frei, danach neue Anreise. Angenommen für Baustellen im Ausland – dort
 *   bleibt man über das Wochenende (Nacht und voller Spesensatz); im Inland gilt die Woche (Montag bis Freitag, 4 Nächte).
 *
 * - Fahrzeit laut Kalkulation (Spalte „Fahrzeit (h)“ der Arbeitspakete) geht vor: je Person = Fahrzeit ÷ Personen, verteilt
 *   auf die Reisetage (einsatzMitFahrzeit). Ohne sie rechnet der Hub aus Entfernung ÷ km/h.
 *
 * - Folgt ein Einsatz direkt auf einen anderen desselben Teams (gleiche Personenzahl, z. B. Installation → IBN-Unterstützung
 *   der Werkstatt), bleiben die Leute vor Ort: keine Abreise am Ende des ersten, keine Anreise am Anfang des zweiten
 *   (bleibenVorOrt, Einsatz.weiter/von). Mit anderer Personenzahl wird getrennt gerechnet – mit Heimfahrt, also sicher.
 *   Dasselbe gilt über alle Einsätze, auch parallele (verbinden): Abreise Freitag, Wochenendarbeit ab Samstag → bleiben.
 * - Wochenendarbeit vor Ort (Vorgang „… – Wochenende“) plant der Terminplan auf Samstag und Sonntag mit eigenem Kalender.
 *
 * einsatzPlanen() legt die Stunden eines Vorgangs je Person auf Tage – der Terminplan nimmt daraus das Ende, die Seite
 * „Sonderaufwände“ Fahrzeit, Nächte und Spesen. Die Sätze (Übernachtung, Spesen je Land, km/h) kommen aus der Kalkulation.
 */
import { kurzGewerk, kurzName } from "./kurzname";

const TAG = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const EPS = 1e-6;

/** Höchstens so viel Fahrt plus Arbeit an einem Tag (Arbeitszeitgesetz § 3, Sonderregeln) */
export const MAX_REISETAG = 10;
/** Ab dieser einfachen Fahrzeit wird übernachtet (31 Minuten) */
export const UEBERNACHTEN_AB = 31 / 60;
/** Standard laut Sonderregeln: Tagesdauer im Haus und vor Ort */
export const TAG_HAUS = 7.8, TAG_VOR_ORT = 10;
/** Sätze laut Sonderregeln, wenn die Kalkulation keine liefert (Deutschland) */
export const SAETZE_INLAND = { uebernachtung: 120, spesenVoll: 43, spesenTeil: 22 };

export const pause = (dauer: number) => (dauer >= 9 ? 0.75 : dauer >= 6 ? 0.5 : 0);
export const arbeitszeit = (dauer: number) => Math.max(0, dauer - pause(dauer));

export type Reise = {
  /** Einfache Fahrzeit in Stunden; 0 = unbekannt bzw. kein Weg */
  fahrzeit: number;
  /** Tagesdauer vor Ort (mit Pause) */
  tagesdauer: number;
  /** pendeln: bis 30 Minuten täglich; woche: Inland, An- und Abreise je Woche; zehnVier: Ausland, 10 Arbeitstage am Stück, dann 4 frei */
  rhythmus: "pendeln" | "woche" | "zehnVier";
  inland: boolean;
  uebernachtung: number; spesenVoll: number; spesenTeil: number;
};
export type TagArt = "Anreise" | "Abreise" | "An- und Abreise" | "vor Ort" | "frei vor Ort" | "Pendeln";
export type EinsatzTag = { t: number; datum: string; art: TagArt; dauer: number; pause: number; arbeit: number; fahrt: number; spesen: number; nacht: boolean;
  /** Zusammengelegt: bleibt = Kennung des Einsatzes, mit dem es morgen vor Ort weitergeht; schon = seit gestern vor Ort mit diesem Einsatz */
  bleibt?: number; schon?: number };
/** Werte je Person; tage ohne die freien Tage über das Wochenende (die stehen nur für Nächte und Spesen darin) */
export type Einsatz = {
  tage: EinsatzTag[]; frei: [string, string][]; ende: number; arbeitstage: number;
  /** fahrten: Hin- und Rückfahrten (beim Pendeln je Tag); tFahrt: einfache Fahrt; ausKalk: Fahrzeit laut Kalkulation verteilt */
  fahrten: number; tFahrt: number; ausKalk: boolean; reisen: number;
  /** serie: Arbeitstage am Stück zuletzt (10/4-Regel); zehnter: letzte Abreise wegen der 10/4-Regel */
  serie: number; zehnter: boolean;
  /** Kennung und Verknüpfung zusammengelegter Einsätze (vom Terminplan gesetzt); getrennt: direkt davor, aber andere Personenzahl */
  id?: number; weiter?: number; von?: number; getrennt?: number; naechte: number; fahrzeit: number; spesen: number; uebernachtung: number; arbeit: number };

export type Kal = { istWerktag: (t: number) => boolean; werktagAb: (t: number) => number };

/** Rhythmus aus Fahrzeit und Land: bis 30 Minuten pendeln, sonst im Inland wochenweise, im Ausland 10/4 */
export const rhythmusFuer = (fahrzeit: number, inland: boolean): Reise["rhythmus"] => (fahrzeit < UEBERNACHTEN_AB - EPS ? "pendeln" : inland ? "woche" : "zehnVier");

/** Legt `stunden` (je Person) ab dem Tag t1 auf Arbeitstage vor Ort – mit Pausen, Reisetagen und der 10/4-Regel */
export type Start = { vorOrt: boolean; serie: number };

export function einsatzPlanen(kal: Kal, t1: number, stunden: number, r: Reise, start?: Start): Einsatz {
  const tage: EinsatzTag[] = [], frei: [string, string][] = [];
  const voll = arbeitszeit(r.tagesdauer);
  // dauer: Zeit vor Ort mit Pause; die Pause richtet sich nach Arbeit und Fahrt zusammen
  const tag = (t: number, art: TagArt, a: number, fahrt: number, spesen: number, nacht: boolean) => {
    const p = a > EPS ? pause(a + fahrt) : 0;
    tage.push({ t, datum: iso(t), art, dauer: a > EPS ? a + p : 0, pause: p, arbeit: a, fahrt, spesen, nacht });
  };
  // Kalendertage bis zum nächsten Arbeitstag: 1 = morgen
  const abstand = (t: number) => { let n = 1; while (!kal.istWerktag(t + n * TAG) && n < 60) n++; return n; };
  // Mit Start vor Ort (zusammengelegt) zählen auch die freien Tage bis zum ersten Arbeitstag
  let rest = Math.max(0, stunden), t = start?.vorOrt ? t1 : kal.werktagAb(t1), vorOrt = start?.vorOrt ?? false, serie = start?.serie ?? 0;
  let serieEnde = serie, zehnterEnde = false;
  for (let schutz = 0; rest > EPS && schutz < 5000; schutz++) {
    if (!kal.istWerktag(t)) {
      // Ausland: über das Wochenende vor Ort – Nacht und voller Spesensatz
      if (vorOrt) tag(t, "frei vor Ort", 0, 0, r.spesenVoll, true);
      t += TAG; continue;
    }
    if (r.rhythmus === "pendeln") {
      const a = Math.min(rest, voll, Math.max(0, MAX_REISETAG - 2 * r.fahrzeit));
      tag(t, "Pendeln", a, 2 * r.fahrzeit, 0, false);
      rest -= a; t += TAG; continue;
    }
    const an: boolean = !vorOrt;
    // An- und Abreisetag: Fahrt und Arbeit zusammen höchstens 10 h (die Pause kommt dazu)
    const kap = (n: number) => Math.min(voll, Math.max(0, MAX_REISETAG - n * r.fahrzeit));
    const reisen = (ab: boolean): number => (an ? 1 : 0) + (ab ? 1 : 0);
    const zehnter = r.rhythmus === "zehnVier" && serie + 1 >= 10;
    // Inland: Abreise vor jedem freien Tag; Ausland: nur vor längeren Pausen als einem Wochenende
    const pauseFolgt = r.rhythmus === "woche" ? abstand(t) > 1 : abstand(t) > 3;
    // Inland: nicht für einen einzelnen Tag vor dem Wochenende anreisen, wenn die Arbeit dann nicht fertig ist
    if (an && pauseFolgt && r.rhythmus === "woche" && rest > kap(2) + EPS) { t += TAG; continue; }
    const ab: boolean = rest <= kap(reisen(true)) + EPS || pauseFolgt || zehnter;
    const k = kap(reisen(ab));
    let a = Math.min(rest, k);
    // Reicht heute ohne Abreise, aber nicht mit: aufteilen, damit der Abreisetag morgen auch Arbeit hat
    if (!ab && rest <= k + EPS) a = Math.min(k, Math.max(rest - kap(1), rest / 2));
    const art: TagArt = an && ab ? "An- und Abreise" : an ? "Anreise" : ab ? "Abreise" : "vor Ort";
    tag(t, art, a, r.fahrzeit * reisen(ab), an || ab ? r.spesenTeil : r.spesenVoll, !ab);
    rest -= a; serie++; vorOrt = !ab; serieEnde = serie; zehnterEnde = zehnter;
    if (ab) serie = r.rhythmus === "zehnVier" && !zehnter ? serie : 0;
    if (zehnter && rest > EPS) { frei.push([iso(t + TAG), iso(t + 4 * TAG)]); t += 5 * TAG; serie = 0; }
    else t += TAG;
  }
  const arbeit = tage.filter((x) => x.art !== "frei vor Ort");
  const summe = (f: (x: EinsatzTag) => number) => tage.reduce((s, x) => s + f(x), 0);
  const naechte = tage.filter((x) => x.nacht).length;
  const reisen = tage.filter((x) => x.art === "Anreise" || x.art === "An- und Abreise").length;
  return {
    tage, frei, ende: arbeit.length ? arbeit.at(-1)!.t : kal.werktagAb(t1), arbeitstage: arbeit.length,
    fahrten: r.rhythmus === "pendeln" ? arbeit.length : reisen, tFahrt: r.fahrzeit, ausKalk: false, reisen, serie: serieEnde, zehnter: zehnterEnde,
    naechte, fahrzeit: summe((x) => x.fahrt), spesen: summe((x) => x.spesen), uebernachtung: naechte * r.uebernachtung, arbeit: summe((x) => x.arbeit),
  };
}

/**
 * Einsatz mit der Fahrzeit laut Kalkulation (je Person): Die Stunden werden auf die Fahrten des Einsatzes verteilt –
 * einfache Fahrt = Fahrzeit ÷ (2 × Fahrten). Weil die Zahl der Fahrten vom Einsatz abhängt, wird angenähert, bis sie
 * stimmt. Den Rhythmus bestimmt die Entfernung; ist sie unbekannt, die verteilte Fahrzeit. Ohne Fahrzeit laut
 * Kalkulation rechnet der Einsatz mit der einfachen Fahrt aus der Entfernung.
 */
export function einsatzMitFahrzeit(kal: Kal, t1: number, stunden: number, r: Reise, fahrzeit?: number, start?: Start): Einsatz {
  if (!(fahrzeit && fahrzeit > 0)) return einsatzPlanen(kal, t1, stunden, r, start);
  const fuer = (t: number): Reise => ({ ...r, fahrzeit: t, rhythmus: r.fahrzeit > 0 ? r.rhythmus : rhythmusFuer(t, r.inland) });
  // Erster Schätzwert: Fahrten aus der Entfernung, ohne sie eine je Woche
  let n = r.fahrzeit > 0 ? einsatzPlanen(kal, t1, stunden, r, start).fahrten : Math.max(1, Math.ceil(stunden / 40));
  const versucht = new Set<number>();
  let e = einsatzPlanen(kal, t1, stunden, r, start);
  for (let i = 0; i < 12; i++) {
    // Höchstens 9 h je Fahrt: sonst bliebe am Reisetag keine Arbeit und der Einsatz käme nie zum Ende
    const t = Math.min(9, fahrzeit / (2 * Math.max(1, n)));
    e = { ...einsatzPlanen(kal, t1, stunden, fuer(t), start), ausKalk: true };
    if (e.fahrten === n || versucht.has(e.fahrten)) break;
    versucht.add(n);
    n = e.fahrten;
  }
  return e;
}

/** Kann ein Einsatz, der am Tag t1 beginnt, an q anschließen – ohne Heimfahrt dazwischen? */
export function kannAnschliessen(q: Einsatz, t1: number, r: Reise): boolean {
  const letzter = q.tage.at(-1);
  if (r.rhythmus === "pendeln" || !letzter || (letzter.art !== "Abreise" && letzter.art !== "An- und Abreise")) return false;
  const luecke = Math.round((t1 - letzter.t) / TAG);
  // Inland: am nächsten Tag weiter; Ausland: auch über das Wochenende, solange die 10/4-Regel keine Pause verlangt
  return r.rhythmus === "woche" ? luecke === 1 : luecke >= 1 && luecke <= 3 && !q.zehnter;
}

function neuSummieren(q: Einsatz, r: Reise) {
  const summe = (f: (x: EinsatzTag) => number) => q.tage.reduce((s, x) => s + f(x), 0);
  q.naechte = q.tage.filter((x) => x.nacht).length;
  q.fahrzeit = summe((x) => x.fahrt); q.spesen = summe((x) => x.spesen); q.uebernachtung = q.naechte * r.uebernachtung;
}
const pauseNeu = (d: EinsatzTag) => { d.pause = d.arbeit > EPS ? pause(d.arbeit + d.fahrt) : 0; d.dauer = d.arbeit > EPS ? d.arbeit + d.pause : 0; };

/** Am Tag d von q fahren die Leute nicht heim, weil am nächsten Tag Einsatz `weiter` folgt: eine Nacht mehr, voller Spesensatz */
function bleibenTag(q: Einsatz, d: EinsatzTag, r: Reise, weiter?: number) {
  d.art = d.art === "An- und Abreise" ? "Anreise" : "vor Ort";
  d.fahrt = Math.max(0, d.fahrt - q.tFahrt);
  d.spesen = d.art === "Anreise" ? r.spesenTeil : r.spesenVoll;
  d.nacht = true; d.bleibt = weiter;
  pauseNeu(d); neuSummieren(q, r);
}
/** Am Tag d von q reisen die Leute nicht an, sie sind seit gestern mit Einsatz `von` vor Ort (Tage bleiben, wie geplant) */
function ankommenTag(q: Einsatz, d: EinsatzTag, r: Reise, von?: number) {
  d.art = d.art === "An- und Abreise" ? "Abreise" : "vor Ort";
  d.fahrt = Math.max(0, d.fahrt - q.tFahrt);
  d.spesen = d.art === "Abreise" ? r.spesenTeil : r.spesenVoll;
  d.schon = von;
  pauseNeu(d); neuSummieren(q, r);
}

/** Die Leute bleiben nach dem letzten Tag von q vor Ort: keine Abreise, eine Nacht mehr, voller Spesensatz */
export function bleibenVorOrt(q: Einsatz, r: Reise, weiter?: number) {
  bleibenTag(q, q.tage.at(-1)!, r, weiter);
}

/** Ab Tag i ist das Team schon vor Ort (von Einsatz `von`): der Rest wird neu gerechnet – ohne Anreise, erster Tag voll */
function restNeu(q: Einsatz, i: number, kal: Kal, r: Reise, von: Einsatz) {
  const d = q.tage[i];
  const rest = q.tage.slice(i).reduce((s, x) => s + x.arbeit, 0);
  const rq: Reise = { ...r, fahrzeit: q.tFahrt, rhythmus: r.fahrzeit > 0 ? r.rhythmus : rhythmusFuer(q.tFahrt, r.inland) };
  const neu = einsatzPlanen(kal, d.t, rest, rq, { vorOrt: true, serie: von.serie });
  const erster = neu.tage.find((x) => x.art !== "frei vor Ort");
  if (erster) erster.schon = von.id;
  q.tage = [...q.tage.slice(0, i), ...neu.tage];
  q.frei = [...q.frei.filter(([a]) => Date.parse(a) < d.t), ...neu.frei];
  const arbeit = q.tage.filter((x) => x.art !== "frei vor Ort");
  q.ende = arbeit.at(-1)?.t ?? q.ende; q.arbeitstage = arbeit.length;
  q.reisen = q.tage.filter((x) => x.art === "Anreise" || x.art === "An- und Abreise").length; q.fahrten = q.reisen;
  q.serie = neu.serie; q.zehnter = neu.zehnter; q.arbeit = q.tage.reduce((s, x) => s + x.arbeit, 0);
  neuSummieren(q, r);
}

/**
 * Nach dem Planen, über alle Einsätze: Reist ein Team an dem Tag ab, bevor es für einen anderen Einsatz wieder anreist
 * (z. B. Freitag Installation, Samstag Wochenendarbeit, Montag weiter), bleibt es vor Ort im Hotel. Nur bei gleichem Team
 * und gleicher Personenzahl. Der Rest des zweiten Einsatzes wird ohne Anreise neu gerechnet – er kann früher enden.
 * Die früheste Anreise zuerst: ein neu gerechneter Rest ändert nur Tage danach.
 */
export function verbinden(liste: { team: string; personen: number; e: Einsatz; kal: Kal }[], r: Reise) {
  if (r.rhythmus === "pendeln") return;
  const erledigt = new Set<string>();
  const anreise = (d: EinsatzTag) => d.art === "Anreise" || d.art === "An- und Abreise";
  for (let schutz = 0; schutz < 2000; schutz++) {
    let b: (typeof liste)[number] | undefined, i = -1;
    for (const y of liste) for (let j = 0; j < y.e.tage.length; j++) {
      const d = y.e.tage[j];
      if (anreise(d) && !erledigt.has(`${y.e.id}|${d.t}`) && (!b || d.t < b.e.tage[i].t)) { b = y; i = j; }
    }
    if (!b) return;
    const d = b.e.tage[i], bb = b;
    erledigt.add(`${bb.e.id}|${d.t}`);
    const a = liste.find((y) => y !== bb && y.team === bb.team && y.e.tage.some((x) => x.t === d.t - TAG && (x.art === "Abreise" || x.art === "An- und Abreise")));
    if (!a) continue;
    if (a.personen !== bb.personen) { bb.e.getrennt ??= a.e.id; continue; }
    bleibenTag(a.e, a.e.tage.find((x) => x.t === d.t - TAG)!, r, bb.e.id);
    // Geht der Einsatz schon nahtlos in einen weiteren über, bleiben seine Tage, wie sie sind
    if (bb.e.weiter !== undefined) ankommenTag(bb.e, d, r, a.e.id);
    else restNeu(bb.e, i, bb.kal, r, a.e);
  }
}

/** 9.25 → „9 h 15 min“ */
export const hm = (h: number) => {
  const min = Math.round(h * 60), s = Math.floor(min / 60), m = min % 60;
  return m ? (s ? `${s} h ${m} min` : `${m} min`) : `${s} h`;
};
const zf = (n: number, st = 1) => n.toLocaleString("de-DE", { maximumFractionDigits: st });
const eur = (n: number) => `${n.toLocaleString("de-DE", { maximumFractionDigits: 2 })} €`;
const kurz = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;
const WOCHENTAG = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

/** Ein Vorgang vor Ort mit seinem Einsatz (je Person) und den Zielzellen in der Kalkulation */
export type VorOrt = { nr: number; gewerk: string; name: string; stunden: number; personen: number; einsatz: Einsatz; fahrzeitTabelle?: number; ziel?: { fahrzeit?: string; fahrzeitKalk?: number; ausloesung?: string } };
export type Grundlage = { ort: string; land: string; km: number; kmh: number; reise: Reise; inland: boolean; tagHaus: number; ausKalk: { uebernachtung: boolean; spesen: boolean } };

const RHYTHMUS: Record<Reise["rhythmus"], string> = {
  pendeln: "bis 30 Minuten: täglich hin und zurück, die Fahrt ist Arbeitszeit, keine Spesen und Übernachtung.",
  woche: "Inland: Anreise am ersten, Abreise am letzten Arbeitstag der Woche, dazwischen Hotel.",
  zehnVier: "Ausland, 10/4-Regel: 10 Arbeitstage am Stück, das Wochenende vor Ort, dann 4 Tage frei.",
};

/** Seite „Sonderaufwände“: Summe, Bitte prüfen, Werte für die Kalkulation, je Vorgang, Einsatz je Woche, Rechenweg */
export function sonderaufwandMarkdown(v: VorOrt[], g: Grundlage, ohne: string[]): string {
  const r = g.reise;
  const nr = new Map(v.map((x) => [x.einsatz.id, x.nr]));
  const p = (x: VorOrt, f: (e: Einsatz) => number) => f(x.einsatz) * x.personen;
  // Einfache Fahrten je Person (Hin- und Rückfahrt zählen einzeln)
  const einfach = (e: Einsatz) => (e.tFahrt > 0 ? Math.round(e.fahrzeit / e.tFahrt) : 0);
  const summe = (f: (e: Einsatz) => number) => v.reduce((s, x) => s + p(x, f), 0);
  const nm = (x: VorOrt) => kurzName(x.name), gw = (x: VorOrt) => kurzGewerk(x.gewerk);

  // Rechenweg – kurz, am Ende der Seite
  const rechenweg = [
    `- Baustelle: ${g.land ? `${g.land} (laut Kalkulation)` : g.ort ? g.ort : "nicht angegeben, Deutschland angenommen"}${g.land && g.ort ? `, Feiertage: ${g.ort}` : ""}${g.inland ? "" : " – Ausland"}.`,
    r.fahrzeit > 0 ? `- Fahrt ab Leingarten: ${hm(r.fahrzeit)} einfach${g.km > 0 && g.kmh > 0 ? ` (${zf(g.km, 0)} km ÷ ${zf(g.kmh, 0)} km/h)` : ""}. ${RHYTHMUS[r.rhythmus]}`
      : "- Entfernung unbekannt (keine Anreise in km in „PM - BL“): Fahrzeit nur aus der Spalte „Fahrzeit (h)“ der Arbeitspakete.",
    "- Fahrzeit laut Kalkulation geht vor: je Person = Fahrzeit ÷ Personen, verteilt auf die Fahrten.",
    `- Arbeitstag vor Ort ${hm(r.tagesdauer)}, davon ${hm(pause(r.tagesdauer))} Pause. An Reisetagen und beim Pendeln Fahrt + Arbeit höchstens 10 h.`,
    ...(r.rhythmus !== "pendeln" ? [`- Übernachtung ${eur(r.uebernachtung)}, Spesen ${eur(r.spesenVoll)} je Tag, ${eur(r.spesenTeil)} an An- und Abreisetagen${g.ausKalk.uebernachtung && g.ausKalk.spesen ? " (laut „GD“)" : " (Sonderregeln – die Kalkulation liefert keinen Satz)"}.`] : []),
    "- Arbeitet dasselbe Team mit gleicher Personenzahl direkt weiter, bleibt es vor Ort.",
    "- Baustellenleitung und SIM rechnet die Kalkulation in „PM - BL“ selbst.",
  ];
  if (!v.length) return ["## Sonderaufwände vor Ort", "", "Keine Installation oder Inbetriebnahme mit Stunden – keine Sonderaufwände.", "", "### So ist gerechnet", ...rechenweg].join("\n");

  // Werte für die Kalkulation: je Zielzelle summiert (Inbetriebnahme und IBN-Unterstützung der Werkstatt → Auslösung IBN)
  const zellen = new Map<string, { zelle: string; was: string; wert: number; einheit: "h" | "€"; heute?: number }>();
  const offen: string[] = [];
  for (const x of v) {
    const fz = p(x, (e) => e.fahrzeit), au = p(x, (e) => e.spesen + e.uebernachtung);
    if (x.ziel?.fahrzeit) {
      const z = zellen.get(x.ziel.fahrzeit) ?? { zelle: x.ziel.fahrzeit, was: `${gw(x)}: Fahrzeit ${nm(x).replace(/\s*–\s*wochenende\s*$/i, "")}`, wert: 0, einheit: "h" as const, heute: x.ziel.fahrzeitKalk };
      z.wert += fz; zellen.set(z.zelle, z);
    } else if (fz > 0) offen.push(`Fahrzeit ${nm(x)} (${gw(x)}) ${zf(fz, 2)} h`);
    if (x.ziel?.ausloesung) {
      const z = zellen.get(x.ziel.ausloesung) ?? { zelle: x.ziel.ausloesung, was: `${gw(x)}: Auslösung ${/installation/i.test(x.name) ? "Installation" : "IBN"}`, wert: 0, einheit: "€" as const };
      z.wert += au; zellen.set(z.zelle, z);
    } else if (au > 0) offen.push(`Auslösung ${nm(x)} (${gw(x)}) ${eur(au)}`);
  }

  // Bitte prüfen: alles, was der Planer entscheiden oder von Hand eintragen muss
  const abweichend = v.filter((x) => x.einsatz.ausKalk && r.fahrzeit > 0 && Math.abs(x.einsatz.tFahrt - r.fahrzeit) > Math.max(0.25, r.fahrzeit / 4))
    .map((x) => `**Fahrzeit Nr ${x.nr} ${nm(x)}:** Kalkulation ${zf(x.fahrzeitTabelle ?? 0, 2)} h = ${hm(x.einsatz.tFahrt)} je Fahrt (${einfach(x.einsatz)} Fahrten je Person), aus der Entfernung ${hm(r.fahrzeit)}. Gerechnet mit der Kalkulation.`);
  const pruefen = [
    ...(r.fahrzeit > 0 || v.some((x) => x.einsatz.ausKalk) ? [] : ["**Fahrzeit fehlt:** Weder eine Anreise in km („PM - BL“) noch eine Fahrzeit bei den Arbeitspaketen – ohne sie keine Fahrzeit, Spesen und Übernachtung. Bitte eintragen und neu hochladen."]),
    ...abweichend,
    ...(r.fahrzeit >= MAX_REISETAG / 2 && r.rhythmus !== "pendeln" ? [`**Lange Anreise:** Bei ${hm(r.fahrzeit)} einfacher Fahrt bleiben am Reisetag nur ${hm(Math.max(0, MAX_REISETAG - r.fahrzeit))} für die Arbeit${r.fahrzeit >= MAX_REISETAG ? " – gar keine; Flug oder Zwischenübernachtung prüfen" : ""}.`] : []),
    ...(offen.length ? [`**Ohne Zielzeile in der Kalkulation – von Hand eintragen:** ${offen.join("; ")}.`] : []),
    ...ohne.map((h) => `**${h.replace(/:/, ":**")}`.replace(/^\*\*([^*]*)$/, "$1")),
  ];
  const kasten = pruefen.length ? ["> **Bitte prüfen**", ">", ...pruefen.map((h) => `> - ${h}`), ""] : [];

  const kalk = zellen.size ? [
    "### In die Kalkulation übernehmen", "",
    "Reiter „Automatisierung“: Fahrzeit in Spalte I, Auslösung in Spalte N.", "",
    "| Zelle | Zeile | Wert | bisher |", "| --- | --- | ---: | ---: |",
    ...[...zellen.values()].map((z) => `| ${z.zelle} | ${z.was} | ${z.einheit === "h" ? `${zf(z.wert, 2)} h` : eur(z.wert)} | ${z.einheit === "h" ? `${zf(z.heute ?? 0, 2)} h` : "–"} |`), "",
  ] : [];

  const zusammen = v.flatMap((x) => [...new Set(x.einsatz.tage.map((d) => d.bleibt).filter((b) => b !== undefined))].map((w) => `Nr ${x.nr} → ${nr.get(w)}`));
  const getrennt = v.filter((x) => x.einsatz.getrennt !== undefined).map((x) => `Nr ${nr.get(x.einsatz.getrennt)} → ${x.nr}`);
  const fahrt = (e: Einsatz) => (einfach(e) > 0 ? `${einfach(e)} × ${hm(e.tFahrt)}${e.ausKalk ? " (Kalk.)" : ""}` : "–");
  const jeVorgang = [
    "### Je Vorgang", "",
    "| Nr | Vorgang | Gewerk | Pers. | Std. | vor Ort | Tage | Fahrten | Nächte | Fahrzeit | Auslösung |",
    "| ---: | --- | --- | ---: | ---: | --- | ---: | --- | ---: | ---: | ---: |",
    ...v.map((x) => `| ${x.nr} | ${nm(x)} | ${gw(x)} | ${x.personen} | ${zf(x.stunden)} | ${kurz(x.einsatz.tage.find((d) => d.art !== "frei vor Ort")?.datum ?? "")}\u2060–\u2060${kurz(iso(x.einsatz.ende))} | ${x.einsatz.arbeitstage} | ${fahrt(x.einsatz)} | ${x.einsatz.naechte} | ${zf(p(x, (e) => e.fahrzeit), 2)} h | ${eur(p(x, (e) => e.spesen + e.uebernachtung))} |`),
    `| | **Summe** | | | **${zf(v.reduce((s, x) => s + x.stunden, 0))}** | | | | | **${zf(summe((e) => e.fahrzeit), 2)} h** | **${eur(summe((e) => e.spesen + e.uebernachtung))}** |`, "",
    "Tage, Fahrten und Nächte je Person; Fahrzeit und Auslösung (Spesen + Übernachtung) für alle zusammen.",
    ...(zusammen.length ? ["", `Ohne Heimfahrt dazwischen: ${zusammen.join(", ")}.`] : []),
    ...(getrennt.length ? ["", `Mit Heimfahrt, weil andere Personenzahl: ${getrennt.join(", ")}.`] : []),
    "",
  ];

  // Einsatz je Person und Woche; gleiche Wochen hintereinander in einer Zeile
  const wochen = v.flatMap((x) => {
    const gruppen = new Map<string, EinsatzTag[]>();
    for (const d of x.einsatz.tage) {
      const mo = iso(d.t - ((new Date(d.t).getUTCDay() + 6) % 7) * TAG);
      gruppen.set(mo, [...(gruppen.get(mo) ?? []), d]);
    }
    const wt = (d: EinsatzTag) => WOCHENTAG[new Date(d.t).getUTCDay()];
    const zeilen: { von: string; bis: string; n: number; werte: string }[] = [];
    for (const w of gruppen.values()) {
      const s = (f: (d: EinsatzTag) => number) => w.reduce((a, d) => a + f(d), 0);
      const reise: string[] = [];
      for (const d of w) {
        if (d.schon !== undefined) reise.push(`vor Ort seit Nr ${nr.get(d.schon)}`);
        if (d.art === "Anreise") reise.push(`An ${wt(d)}`);
        else if (d.art === "Abreise") reise.push(`Ab ${wt(d)}`);
        else if (d.art === "An- und Abreise") reise.push(`An und Ab ${wt(d)}`);
        if (d.bleibt !== undefined) reise.push(`bleibt für Nr ${nr.get(d.bleibt)}`);
      }
      const at = w.filter((d) => d.art !== "frei vor Ort");
      const werte = `${at.length} | ${hm(s((d) => d.arbeit))} | ${hm(s((d) => d.fahrt))} | ${w.filter((d) => d.nacht).length} | ${eur(s((d) => d.spesen))} | ${reise.join(", ") || (w[0].art === "Pendeln" ? "täglich hin und zurück" : "–")}`;
      const von = (at[0] ?? w[0]).datum, bis = (at.at(-1) ?? w.at(-1)!).datum, l = zeilen.at(-1);
      if (l && l.werte === werte) { l.bis = bis; l.n++; } else zeilen.push({ von, bis, n: 1, werte });
    }
    const frei = x.einsatz.frei.length ? [`10/4-Regel – frei: ${x.einsatz.frei.map(([a, b]) => `${kurz(a)}–${kurz(b)}`).join(", ")}.`, ""] : [];
    return [`**Nr ${x.nr} ${nm(x)}** · ${gw(x)} · ${x.personen} ${x.personen === 1 ? "Person" : "Personen"}`, "",
      "| Zeitraum | Wochen | Tage | Arbeit | Fahrt | Nächte | Spesen | Reise |", "| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |",
      ...zeilen.map((z) => `| ${kurz(z.von)}–${kurz(z.bis)} | ${z.n} | ${z.werte} |`), "", ...frei];
  });

  return ["## Sonderaufwände vor Ort", "",
    `**Fahrzeit ${zf(summe((e) => e.fahrzeit), 2)} h · Auslösung ${eur(summe((e) => e.spesen + e.uebernachtung))} (Spesen ${eur(summe((e) => e.spesen))}, Übernachtung ${eur(summe((e) => e.uebernachtung))}) · ${v.length} ${v.length === 1 ? "Einsatz" : "Einsätze"} vor Ort**`, "",
    ...kasten, ...kalk, ...jeVorgang,
    "### Einsatz je Woche", "", "Je Person und Woche; gleiche Wochen hintereinander stehen in einer Zeile.", "", ...wochen,
    "### So ist gerechnet", ...rechenweg].join("\n");
}

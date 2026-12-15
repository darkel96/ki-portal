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
 * einsatzPlanen() legt die Stunden eines Vorgangs je Person auf Tage – der Terminplan nimmt daraus das Ende, die Seite
 * „Sonderaufwände“ Fahrzeit, Nächte und Spesen. Die Sätze (Übernachtung, Spesen je Land, km/h) kommen aus der Kalkulation.
 */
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
export type EinsatzTag = { t: number; datum: string; art: TagArt; dauer: number; pause: number; arbeit: number; fahrt: number; spesen: number; nacht: boolean };
/** Werte je Person; tage ohne die freien Tage über das Wochenende (die stehen nur für Nächte und Spesen darin) */
export type Einsatz = {
  tage: EinsatzTag[]; frei: [string, string][]; ende: number; arbeitstage: number;
  /** fahrten: Hin- und Rückfahrten (beim Pendeln je Tag); tFahrt: einfache Fahrt; ausKalk: Fahrzeit laut Kalkulation verteilt */
  fahrten: number; tFahrt: number; ausKalk: boolean; reisen: number; naechte: number; fahrzeit: number; spesen: number; uebernachtung: number; arbeit: number };

type Kal = { istWerktag: (t: number) => boolean; werktagAb: (t: number) => number };

/** Rhythmus aus Fahrzeit und Land: bis 30 Minuten pendeln, sonst im Inland wochenweise, im Ausland 10/4 */
export const rhythmusFuer = (fahrzeit: number, inland: boolean): Reise["rhythmus"] => (fahrzeit < UEBERNACHTEN_AB - EPS ? "pendeln" : inland ? "woche" : "zehnVier");

/** Legt `stunden` (je Person) ab dem Tag t1 auf Arbeitstage vor Ort – mit Pausen, Reisetagen und der 10/4-Regel */
export function einsatzPlanen(kal: Kal, t1: number, stunden: number, r: Reise): Einsatz {
  const tage: EinsatzTag[] = [], frei: [string, string][] = [];
  const voll = arbeitszeit(r.tagesdauer);
  // dauer: Zeit vor Ort mit Pause; die Pause richtet sich nach Arbeit und Fahrt zusammen
  const tag = (t: number, art: TagArt, a: number, fahrt: number, spesen: number, nacht: boolean) => {
    const p = a > EPS ? pause(a + fahrt) : 0;
    tage.push({ t, datum: iso(t), art, dauer: a > EPS ? a + p : 0, pause: p, arbeit: a, fahrt, spesen, nacht });
  };
  // Kalendertage bis zum nächsten Arbeitstag: 1 = morgen
  const abstand = (t: number) => { let n = 1; while (!kal.istWerktag(t + n * TAG) && n < 60) n++; return n; };
  let rest = Math.max(0, stunden), t = kal.werktagAb(t1), vorOrt = false, serie = 0;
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
    rest -= a; serie++; vorOrt = !ab;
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
    fahrten: r.rhythmus === "pendeln" ? arbeit.length : reisen, tFahrt: r.fahrzeit, ausKalk: false, reisen,
    naechte, fahrzeit: summe((x) => x.fahrt), spesen: summe((x) => x.spesen), uebernachtung: naechte * r.uebernachtung, arbeit: summe((x) => x.arbeit),
  };
}

/**
 * Einsatz mit der Fahrzeit laut Kalkulation (je Person): Die Stunden werden auf die Fahrten des Einsatzes verteilt –
 * einfache Fahrt = Fahrzeit ÷ (2 × Fahrten). Weil die Zahl der Fahrten vom Einsatz abhängt, wird angenähert, bis sie
 * stimmt. Den Rhythmus bestimmt die Entfernung; ist sie unbekannt, die verteilte Fahrzeit. Ohne Fahrzeit laut
 * Kalkulation rechnet der Einsatz mit der einfachen Fahrt aus der Entfernung.
 */
export function einsatzMitFahrzeit(kal: Kal, t1: number, stunden: number, r: Reise, fahrzeit?: number): Einsatz {
  if (!(fahrzeit && fahrzeit > 0)) return einsatzPlanen(kal, t1, stunden, r);
  const fuer = (t: number): Reise => ({ ...r, fahrzeit: t, rhythmus: r.fahrzeit > 0 ? r.rhythmus : rhythmusFuer(t, r.inland) });
  // Erster Schätzwert: Fahrten aus der Entfernung, ohne sie eine je Woche
  let n = r.fahrzeit > 0 ? einsatzPlanen(kal, t1, stunden, r).fahrten : Math.max(1, Math.ceil(stunden / 40));
  const versucht = new Set<number>();
  let e = einsatzPlanen(kal, t1, stunden, r);
  for (let i = 0; i < 12; i++) {
    // Höchstens 9 h je Fahrt: sonst bliebe am Reisetag keine Arbeit und der Einsatz käme nie zum Ende
    const t = Math.min(9, fahrzeit / (2 * Math.max(1, n)));
    e = { ...einsatzPlanen(kal, t1, stunden, fuer(t)), ausKalk: true };
    if (e.fahrten === n || versucht.has(e.fahrten)) break;
    versucht.add(n);
    n = e.fahrten;
  }
  return e;
}

/** 9.25 → „9 h 15 min“ */
export const hm = (h: number) => {
  const min = Math.round(h * 60), s = Math.floor(min / 60), m = min % 60;
  return m ? (s ? `${s} h ${m} min` : `${m} min`) : `${s} h`;
};
const zf = (n: number, st = 1) => n.toLocaleString("de-DE", { maximumFractionDigits: st });
const eur = (n: number) => `${n.toLocaleString("de-DE", { maximumFractionDigits: 2 })} €`;
const kurz = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;

/** Ein Vorgang vor Ort mit seinem Einsatz (je Person) und den Zielzellen in der Kalkulation */
export type VorOrt = { nr: number; gewerk: string; name: string; stunden: number; personen: number; einsatz: Einsatz; fahrzeitTabelle?: number; ziel?: { fahrzeit?: string; fahrzeitKalk?: number; ausloesung?: string } };
export type Grundlage = { ort: string; land: string; km: number; kmh: number; reise: Reise; inland: boolean; tagHaus: number; ausKalk: { uebernachtung: boolean; spesen: boolean } };

const RHYTHMUS: Record<Reise["rhythmus"], string> = {
  pendeln: "bis 30 Minuten: jeden Arbeitstag hin und zurück, keine Spesen und Übernachtung. Das Fahren ist Arbeitszeit: Fahrt und Arbeit zusammen höchstens 10 h, das Team arbeitet gemeinsam.",
  woche: "ab 31 Minuten im Inland: Anreise am ersten, Abreise am letzten Arbeitstag der Woche (in der Regel Montag bis Freitag, 4 Nächte), Übernachtung und Spesen.",
  zehnVier: "im Ausland nach der 10/4-Regel: 10 Arbeitstage am Stück vor Ort, über das Wochenende dort (Nacht und voller Spesensatz), danach 4 Tage frei und neue Anreise.",
};

/** Seite „Sonderaufwände“: Übersicht, Werte für die Kalkulation, Einsatz je Woche, Hinweise */
export function sonderaufwandMarkdown(v: VorOrt[], g: Grundlage, ohne: string[]): string {
  const r = g.reise;
  const eingaben = [
    `- Ort der Baustelle: ${g.land ? `${g.land} (laut Kalkulation)` : g.ort ? g.ort : "nicht angegeben (Deutschland angenommen)"}${g.land && g.ort ? ` – Feiertage vor Ort: ${g.ort}` : ""}${g.inland ? "" : " – Ausland"}.`,
    r.fahrzeit > 0
      ? `- Einfache Fahrzeit ab Leingarten: ${hm(r.fahrzeit)}${g.km > 0 && g.kmh > 0 ? ` (${zf(g.km, 0)} km ÷ ${zf(g.kmh, 0)} km/h laut „PM - BL“ und „GD“)` : ""} – ${RHYTHMUS[r.rhythmus]}`
      : v.some((x) => x.einsatz.ausKalk)
        ? "- Entfernung unbekannt (in „PM - BL“ keine Anreise in km): Fahrzeit nur aus der Spalte „Fahrzeit (h)“ der Arbeitspakete."
        : "- **Einfache Fahrzeit fehlt:** In der Kalkulation steht weder in „PM - BL“ eine Anreise in km noch bei den Arbeitspaketen eine Fahrzeit – ohne sie rechnet der Hub keine Fahrzeit, Spesen und Übernachtung. Bitte eintragen und neu hochladen.",
    "- Fahrzeit laut Kalkulation geht vor: je Person = Fahrzeit ÷ Personen, verteilt auf die Hin- und Rückfahrten; ohne sie aus der Entfernung.",
    `- Arbeitstag vor Ort ${hm(r.tagesdauer)}, davon ${hm(pause(r.tagesdauer))} Pause – ${hm(arbeitszeit(r.tagesdauer))} Arbeit; an Reisetagen und beim Pendeln Fahrt und Arbeit zusammen höchstens 10 h, die Pause richtet sich nach beidem; im Haus ${hm(g.tagHaus)}, davon ${hm(pause(g.tagHaus))} Pause – ${hm(arbeitszeit(g.tagHaus))} Arbeit.`,
    ...(r.rhythmus !== "pendeln" ? [
      `- Übernachtung ${eur(r.uebernachtung)} je Nacht${g.ausKalk.uebernachtung ? " (laut Kalkulation, Reiter „GD“)" : " (Sonderregeln – die Kalkulation liefert keinen Satz)"}; Spesen ${eur(r.spesenVoll)} je vollem Tag${g.ausKalk.spesen ? " (laut Kalkulation)" : " (Sonderregeln)"}, ${eur(r.spesenTeil)} am An- und Abreisetag${!g.inland && g.ausKalk.spesen ? " – die Kalkulation kennt je Land nur einen Satz, er gilt hier auch für An- und Abreisetage" : ""}.`,
    ] : []),
    "- Je Person gerechnet und mit der Zahl der Personen malgenommen. Fahrzeit in Stunden – die Kalkulation bewertet sie mit ihren Stundensätzen.",
  ];
  if (!v.length) return ["## Sonderaufwände vor Ort", "", "Keine Installation oder Inbetriebnahme mit Stunden in den Arbeitspaketen – keine Sonderaufwände.", "", "**Grundlage**", ...eingaben].join("\n");

  const p = (x: VorOrt, f: (e: Einsatz) => number) => f(x.einsatz) * x.personen;
  const uebersicht = [
    "| Nr | Gewerk | Vorgang | Personen | Stunden | vor Ort | Arbeitstage | Fahrten | einfache Fahrt | Nächte | Fahrzeit (h) | Spesen | Übernachtung | Auslösung |",
    "| ---: | --- | --- | ---: | ---: | --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: |",
    ...v.map((x) => `| ${x.nr} | ${x.gewerk} | ${x.name} | ${x.personen} | ${zf(x.stunden)} | ${kurz(x.einsatz.tage[0]?.datum ?? "")}–${kurz(iso(x.einsatz.ende))} | ${x.einsatz.arbeitstage} | ${x.einsatz.fahrten} | ${x.einsatz.tFahrt > 0 ? `${hm(x.einsatz.tFahrt)} (${x.einsatz.ausKalk ? "Kalkulation" : "Entfernung"})` : "–"} | ${x.einsatz.naechte} | ${zf(p(x, (e) => e.fahrzeit), 2)} | ${eur(p(x, (e) => e.spesen))} | ${eur(p(x, (e) => e.uebernachtung))} | ${eur(p(x, (e) => e.spesen + e.uebernachtung))} |`),
    `| | **Summe** | | | **${zf(v.reduce((s, x) => s + x.stunden, 0))}** | | | | | | **${zf(v.reduce((s, x) => s + p(x, (e) => e.fahrzeit), 0), 2)}** | **${eur(v.reduce((s, x) => s + p(x, (e) => e.spesen), 0))}** | **${eur(v.reduce((s, x) => s + p(x, (e) => e.uebernachtung), 0))}** | **${eur(v.reduce((s, x) => s + p(x, (e) => e.spesen + e.uebernachtung), 0))}** |`,
  ];

  // Werte für die Kalkulation: je Zielzelle summiert (z. B. Inbetriebnahme und IBN-Unterstützung der Werkstatt → Auslösung IBN)
  const zellen = new Map<string, { zelle: string; was: string; wert: number; einheit: "h" | "€"; heute?: number }>();
  const offen: string[] = [];
  for (const x of v) {
    const fz = p(x, (e) => e.fahrzeit), au = p(x, (e) => e.spesen + e.uebernachtung);
    if (x.ziel?.fahrzeit) {
      const z = zellen.get(x.ziel.fahrzeit) ?? { zelle: x.ziel.fahrzeit, was: `${x.gewerk}: Fahrzeit ${x.name}`, wert: 0, einheit: "h" as const, heute: x.ziel.fahrzeitKalk };
      z.wert += fz; zellen.set(z.zelle, z);
    } else if (fz > 0) offen.push(`${x.gewerk}: Fahrzeit ${x.name} ${zf(fz, 2)} h`);
    if (x.ziel?.ausloesung) {
      const z = zellen.get(x.ziel.ausloesung) ?? { zelle: x.ziel.ausloesung, was: `${x.gewerk}: Sonderaufwand (Auslösung ${/installation/i.test(x.name) ? "Install." : "IBN"})`, wert: 0, einheit: "€" as const };
      z.wert += au; zellen.set(z.zelle, z);
    } else if (au > 0) offen.push(`${x.gewerk}: Auslösung ${x.name} ${eur(au)}`);
  }
  const kalk = zellen.size ? [
    "**In die Kalkulation übernehmen** (Reiter „Automatisierung“: Fahrzeit in Stunden in Spalte I, Auslösung als Einzelkosten in Spalte N)", "",
    "| Zelle | Zeile | Wert | heute in der Kalkulation |", "| --- | --- | ---: | ---: |",
    ...[...zellen.values()].map((z) => `| ${z.zelle} | ${z.was} | ${z.einheit === "h" ? `${zf(z.wert, 2)} h` : eur(z.wert)} | ${z.einheit === "h" ? `${zf(z.heute ?? 0, 2)} h` : "–"} |`),
    ...(offen.length ? ["", `Ohne Zielzeile in „Automatisierung“ (im Reiter des Gewerks eintragen): ${offen.join("; ")}.`] : []),
  ] : offen.length ? [`**Ohne Zielzeile in „Automatisierung“** (im Reiter des Gewerks eintragen): ${offen.join("; ")}.`] : [];

  // Einsatz je Person und Woche: nachvollziehbar, ohne jeden Tag einzeln aufzuführen
  const wochen = v.flatMap((x) => {
    const gruppen = new Map<string, EinsatzTag[]>();
    for (const d of x.einsatz.tage) {
      const mo = iso(d.t - ((new Date(d.t).getUTCDay() + 6) % 7) * TAG);
      gruppen.set(mo, [...(gruppen.get(mo) ?? []), d]);
    }
    const reisetag = (d?: EinsatzTag) => (d && d.art !== "vor Ort" && d.art !== "Pendeln" ? `${d.art} ${kurz(d.datum)}: ${hm(d.fahrt)} Fahrt, ${hm(d.arbeit)} Arbeit` : "");
    const zeilen = [...gruppen.values()].map((w) => {
      const s = (f: (d: EinsatzTag) => number) => w.reduce((a, d) => a + f(d), 0);
      const reise = [reisetag(w.find((d) => d.art === "Anreise" || d.art === "An- und Abreise")), reisetag(w.find((d) => d.art === "Abreise"))].filter(Boolean).join("; ");
      return `| ${kurz(w[0].datum)}–${kurz(w.at(-1)!.datum)} | ${w.filter((d) => d.art !== "frei vor Ort").length} | ${hm(s((d) => d.arbeit))} | ${hm(s((d) => d.fahrt))} | ${w.filter((d) => d.nacht).length} | ${eur(s((d) => d.spesen))} | ${reise || (w[0].art === "Pendeln" ? "täglich hin und zurück" : "–")} |`;
    });
    const frei = x.einsatz.frei.length ? [`10/4-Regel – frei: ${x.einsatz.frei.map(([a, b]) => `${kurz(a)}–${kurz(b)}`).join(", ")}.`, ""] : [];
    return [`**Nr ${x.nr} – ${x.gewerk}: ${x.name}** (je Person, ${x.personen} ${x.personen === 1 ? "Person" : "Personen"})`, "",
      "| Tage | Arbeitstage | Arbeit | Fahrt | Nächte | Spesen | An- und Abreise |", "| --- | ---: | ---: | ---: | ---: | ---: | --- |", ...zeilen, "", ...frei];
  });

  // Kalkulation und Entfernung passen nicht zusammen: verteilte Fahrt weicht um mehr als ein Viertel (mind. 15 min) ab
  const abweichend = v.filter((x) => x.einsatz.ausKalk && r.fahrzeit > 0 && Math.abs(x.einsatz.tFahrt - r.fahrzeit) > Math.max(0.25, r.fahrzeit / 4))
    .map((x) => `**Fahrzeit prüfen – Nr ${x.nr} ${x.name}:** Laut Kalkulation ${zf(x.fahrzeitTabelle ?? 0, 2)} h, das sind bei ${x.einsatz.fahrten} ${x.einsatz.fahrten === 1 ? "Fahrt" : "Fahrten"} je Person ${hm(x.einsatz.tFahrt)} einfach; aus der Entfernung ${hm(r.fahrzeit)}. Gerechnet ist mit der Kalkulation.`);
  const hinweise = [
    ...abweichend,
    ...(r.fahrzeit >= MAX_REISETAG / 2 && r.rhythmus !== "pendeln" ? [`**Lange Anreise:** Bei ${hm(r.fahrzeit)} einfacher Fahrt bleiben am An- und Abreisetag nur ${hm(Math.max(0, MAX_REISETAG - r.fahrzeit))} für die Arbeit${r.fahrzeit >= MAX_REISETAG ? " – an diesen Tagen gar keine; Flug oder Zwischenübernachtung prüfen" : ""}.`] : []),
    ...ohne,
    "Baustellenleitung und SIM rechnet die Kalkulation in „PM - BL“ selbst (Nächtigungen, Spesen) – hier nicht enthalten.",
  ];
  return ["## Sonderaufwände vor Ort", "",
    "Aus den Stunden vor Ort (Installation, Inbetriebnahme) und der einfachen Fahrzeit nach den Sonderregeln der Kalkulation gerechnet. Der Terminplan rechnet mit denselben Einsatztagen.", "",
    "**Grundlage**", ...eingaben, "", ...uebersicht, "", ...kalk, ...(kalk.length ? [""] : []),
    "### Einsatz je Woche", "", ...wochen,
    "**Hinweise**", ...hinweise.map((h) => `- ${h}`)].join("\n");
}

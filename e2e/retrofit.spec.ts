import { test, expect } from "@playwright/test";
import writeExcelFile from "write-excel-file/node";

/**
 * Nachgebaute GU-Kalkulation: dieselben Reiter, Beschriftungen und Spalten wie die Vorlage Version 38.0, aber nur
 * die Zellen, die der Leser braucht, und erfundene Werte. Die echte Vorlage enthält Kostensätze und bleibt außerhalb
 * des Repos. Ein Preis (98765) steht absichtlich drin: Er darf nirgends ankommen.
 */
type Zeile = (string | number | null)[];
const blatt = (zeilen: Record<number, Zeile>, bis: number) => Array.from({ length: bis }, (_, i) => (zeilen[i + 1] ?? [null]).map((v) => (v === null ? null : { value: v })));
const spalten = (z: Record<string, string | number>) => { const r: Zeile = []; for (const [k, v] of Object.entries(z)) r[k.charCodeAt(0) - 65] = v; return Array.from(r, (x) => x ?? null); };

export const BLAETTER: Record<string, Record<number, Zeile>> = {
  // Spalte E „Stunden“ rechnet Excel aus den Gewerk-Reitern; die Werkstatt mit Azubi-Faktor (20 statt 16 h)
  "Angebotskalk": {
    1: spalten({ A: "Generalunternehmung - Angebot", M: "Version:", N: "38.0 04.03.2026" }), 4: spalten({ A: "Projektant:", D: "Beispielplaner" }), 5: spalten({ A: "Kunde:", D: "Beispielkunde GmbH" }), 6: spalten({ A: "Angebotsvariante:", D: "Retrofit Halle 3", J: "Angebotsnummer:", L: "4711" }),
    7: spalten({ B: "KSCA- Leingarten Leistungen", E: "Stunden" }),
    9: spalten({ B: "PM - Projektleitung inkl. Reisezeit", E: 40, N: 98765 }), 10: spalten({ B: "PM - Reisekosten + Spesen", D: "Sonderaufwand", N: 98765 }),
    11: spalten({ B: "CAD / Layouting", E: 16 }), 13: spalten({ B: "SIM - System Integration Manager", E: 0 }), 15: spalten({ B: "BL - Baustellenleitung inkl. Reisezeiten", E: 160 }),
    17: spalten({ B: "Teilprojektleiter Automatisierung (TPL AUT)", E: 16 }), 18: spalten({ B: "Elektrokonstruktion (HW)", E: 40 }),
    19: spalten({ B: "Werkstatt - Ausbildung", E: 12 }), 20: spalten({ B: "Werkstatt ohne Ausbildung", E: 8 }), 21: spalten({ B: "Automatisierung (SW)", E: 80 }),
    22: spalten({ B: "Installation (durch KSCA Leingarten Mitarbeiter)", E: 80 }), 23: spalten({ B: "Fahrzeit Installation (durch KSCA Leingarten Mitarbeiter)", E: 10 }),
    24: spalten({ B: "Inbetriebnahme (AUT)", E: 40 }), 25: spalten({ B: "Werkstatt inkl. Ausbildung IBN-Unterstützung auf Baustelle", E: 8 }), 33: spalten({ B: "Inbetriebnahme (AUT)", D: "Wochenendarbeiten", E: 8 }),
    53: spalten({ B: "Visualisierung - Software", E: 24 }), 54: spalten({ B: "Visualisierung - Inbetriebnahme", E: 6 }),
    63: spalten({ B: "IT- Software", E: 40 }), 65: spalten({ B: "IT- Inbetriebnahme", E: 16 }), 74: spalten({ B: "Summe KSCA Leingarten Leistungen", E: 604 }),
  },
  // „Anzahl Wochen vor Ort“ steht bei Baustellenleitung und SIM: die leere SIM-Zeile darf die 4 Wochen nicht überschreiben
  "PM - BL": {
    5: spalten({ A: "Ort der Baustelle", C: "Deutschland" }),
    7: spalten({ B: "Projektdurchlaufzeit -> Projektbeginn bis geplante Abnahme -> 43h pro Woche", F: "Wochen", H: 20 }), 10: spalten({ B: "Projektmanagement - Eingabefeld / Korrekur", I: 40 }), 16: spalten({ B: "CAD / Layouting - Eingabefeld / Korrekur", I: 16 }),
    19: spalten({ B: "Anreise (km - einfach   ab/bis Leingarten)", I: 200 }),
    40: spalten({ A: "Baustellenleitung", B: "Einsatzzeiten vor Ort", I: 160 }), 41: spalten({ B: "Anzahl Wochen vor Ort", H: 4 }),
    50: spalten({ A: "System Integration Manager SIM", B: "Einsatzzeiten vor Ort", I: 0 }), 51: spalten({ B: "Anzahl Wochen vor Ort", H: 0 }),
  },
  "Automatisierung": {
    6: spalten({ C: "FT", D: "110- FT- Paletten", H: "Zuschlagssatz", I: "Stunden" }),
    8: spalten({ D: "Teilprojektleiter Automatisierung (TPL AUT)", H: "Lohn", I: 16 }),
    9: spalten({ D: "Elektrokonstruktion (HW)", H: "Lohn", I: 40 }),
    10: spalten({ D: "Werkstatt inkl. Ausbildung", H: "Lohn", I: 16 }),
    11: spalten({ D: "Automatisierung (SW)", H: "Lohn", I: 80 }),
    12: spalten({ D: "Installation (durch KSCA Leingarten Mitarbeiter)", H: "Lohn", I: 80 }),
    13: spalten({ D: "Fahrzeit Installation (durch KSCA Leingarten Mitarbeiter)", H: "Lohn", I: 10 }),
    14: spalten({ D: "Inbetriebnahme (AUT)", H: "Lohn", I: 40 }),
    15: spalten({ D: "Fahrzeit Inbetriebnahme (AUT)", H: "Lohn", I: 0 }),
    16: spalten({ D: "Werkstatt inkl. Ausbildung IBN-Unterstützung auf Baustelle", H: "Lohn", I: 8 }),
    19: spalten({ D: "Inbetriebnahme (AUT)", E: "Wochenendarbeiten", H: "Lohn", I: 8 }),
    27: spalten({ D: "Summe Lohn", H: "Lohn", I: 290 }),
    30: spalten({ D: "Sonderaufwand (Auslösung Install.) (durch KSCA Leingarten Mitarbeiter)", H: "Sonderaufwand" }),
    31: spalten({ D: "Sonderaufwand (Auslösung IBN)", H: "Sonderaufwand" }),
  },
  "GD": { 22: spalten({ B: "Übernachtung", C: 120, D: "Deutschland" }), 23: spalten({ B: "Spesen", C: 43, D: "Deutschland" }), 34: spalten({ B: "km/h PKW", C: 100 }) },
  "Software": { 4: spalten({ C: "Zuschlagssatz", D: "Stunden", F: "Verkaufspreis" }), 5: spalten({ A: "Kalkulation 1" }), 15: spalten({ A: "IT-SW", C: "Normalarbeitszeit", D: 40, F: 98765 }), 17: spalten({ A: "IT-IBN", C: "Normalarbeitszeit", D: 16 }), 21: spalten({ A: "∑ IT-SW-Entwicklung", D: 56 }), 95: spalten({ A: "Zusammenfassung" }), 105: spalten({ A: "IT-SW", C: "Normalarbeitszeit", D: 999 }) },
  "Visualisierung": { 4: spalten({ F: "Zuschlagssatz", G: "Stunden" }), 5: spalten({ A: "Kalkulation 1" }), 6: spalten({ A: "Softwareentwicklung", G: 24 }), 12: spalten({ A: "Fahrzeit", G: 6 }) },
  "GU-Zukauf": {
    5: spalten({ A: "Regalstahlbau", X: "Regalstahlbau" }),
    6: spalten({ A: "Lieferumfang/ Angebotsnummer", C: "Lieferant", N: "Lieferzeit\n(nach techn. Klärung)", O: "Montagezeit", Q: "Angebotspreis" }),
    7: spalten({ A: "Regal Gasse 1-2", C: "Beispiel-Stahlbau", N: 10, O: 3, Q: 98765 }),
    // Lieferant mit „Fördertechnik“ im Namen: darf die Installation der Fördertechnik nicht an das RBG hängen
    9: spalten({ A: "Paletten-Regalbediengerät", X: "Paletten-Regalbediengerät" }),
    10: spalten({ A: "Lieferumfang/ Angebotsnummer", C: "Lieferant", N: "Lieferzeit", O: "Montagezeit" }),
    11: spalten({ A: "RBG Gasse 1-2", C: "Beispiel Fördertechnik AG", N: 4, O: 1 }),
  },
};

async function kalkulation(): Promise<Buffer> {
  return writeExcelFile(Object.entries(BLAETTER).map(([sheet, z]) => ({ sheet, data: blatt(z, Math.max(...Object.keys(z).map(Number))) }))).toBuffer();
}

test("GU-Kalkulation: Leser findet Stunden und Zukaufzeiten, keine Preise; Terminplan rechnet Werktage", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "reine Logik: einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async (blaetter) => {
    const gk = await import("/src/lib/gukalk.ts");
    const tp = await import("/src/lib/guterminplan.ts");
    const ms = await import("/src/lib/msproject.ts");
    const sheets = Object.entries(blaetter).map(([sheet, z]) => {
      const max = Math.max(...Object.keys(z).map(Number));
      return { sheet, data: Array.from({ length: max }, (_, i) => (z as Record<number, unknown[]>)[i + 1] ?? []) };
    });
    const k = gk.guKalkLesen(sheets);
    // Ohne die Spalte „Stunden“ in „Angebotskalk“: Eingabefelder und Abschnittssummen von „PM - BL“
    const ohne = gk.guKalkLesen(sheets.map((s) => (s.sheet === "Angebotskalk" ? { ...s, data: s.data.map((z, i) => (i === 6 ? [] : z)) } : s)));
    const e = { projektstart: "2027-01-04", stundenProTag: 8.5 };                         // 8 h Arbeit + 30 min Pause
    const plan = tp.planen(k.arbeitspakete, e);                                       // Personen schlägt der Leser vor
    const md = tp.alsMarkdown("Terminplan (intern)", plan, e, tp.ANNAHMEN);
    const ferien = tp.planen(k.arbeitspakete, { ...e, betriebsferien: "11.01.2027" });
    // „Wochen“ in der Zelle: Lieferzeit 7, Montagezeit 5 Tage je Woche
    const wochen = gk.guKalkLesen(sheets.map((s) => (s.sheet === "GU-Zukauf" ? { ...s, data: s.data.map((z, i) => (i === 10 ? Object.assign([...z], { 13: "4 Wochen", 14: "1 Woche" }) : z)) } : s)));
    const bw = tp.feiertageBW(2027);
    return { ist: gk.istGuKalk(sheets), k, ohne, wochen: wochen.arbeitspakete.filter((p) => /RBG/.test(p.vorgang)).map((p) => `${p.phase}|${p.tage}`), text: gk.guKalkText(k), kurz: gk.abgleichKurz(k), plan, md, extern: tp.zusammenfassen(plan), vorgaenge: ms.vorgaengeAus(md).length,
      kette: tp.bestimmendeKette(plan).map((v) => v.nr), ferien: ferien.find((v) => v.name.startsWith("Elektrokonstruktion"))!.ende,
      feiertage: [bw.get("2027-03-26"), bw.get("2027-05-27"), bw.get("2027-01-06"), bw.get("2027-12-24")], unklar: tp.betriebsferienAus("24.12.2026–06.01.2027; irgendwann").unklar };
  }, BLAETTER);
  expect(r.ist).toBe(true);
  expect(r.k.kopf).toMatchObject({ kunde: "Beispielkunde GmbH", projekt: "Retrofit Halle 3", angebotsnummer: "4711", bearbeiter: "Beispielplaner" });
  expect(r.k.rahmen).toMatchObject({ durchlauf_wochen: 20, pm_stunden: 40, cad_stunden: 16, wochen_vor_ort: 4, anreise_km: 200, land: "Deutschland", kmh: 100, uebernachtung: 120, spesen: 43 });
  // Zielzellen der Sonderaufwände: Fahrzeit in Spalte I, Auslösung in Spalte N des Gewerks
  const ziel = (v: string) => r.k.arbeitspakete.find((p) => p.vorgang === v)!.ziel;
  expect(ziel("Installation (durch KSCA Leingarten Mitarbeiter)")).toEqual({ fahrzeit: "Automatisierung!I13", fahrzeitKalk: 10, ausloesung: "Automatisierung!N30" });
  expect(ziel("Inbetriebnahme (AUT)")).toEqual({ fahrzeit: "Automatisierung!I15", fahrzeitKalk: 0, ausloesung: "Automatisierung!N31" });
  expect(ziel("Werkstatt inkl. Ausbildung IBN-Unterstützung auf Baustelle")).toEqual({ fahrzeit: undefined, fahrzeitKalk: undefined, ausloesung: "Automatisierung!N31" });
  expect(ziel("Elektrokonstruktion (HW)")).toBeUndefined();
  // Wochenendarbeit vor Ort wird ein eigener Vorgang; die Fahrzeit der Werktagszeile gehört zum Werktagsvorgang
  expect(ziel("Inbetriebnahme (AUT) – Wochenende")).toEqual({ fahrzeit: undefined, fahrzeitKalk: undefined, ausloesung: "Automatisierung!N31" });
  // Stundenabgleich: alles stimmt, nur die Werkstatt weicht durch den Azubi-Faktor ab; SIM mit 0 h wird kein Paket
  expect(r.k.stunden).toEqual({ kalkulation: 604, gelesen: 600, werkstatt: 4 });
  expect(r.k.abgleich.filter((a) => a.offen)).toEqual([]);
  expect(r.k.abgleich.find((a) => a.posten === "Werkstatt")).toMatchObject({ kalkulation: 20, gelesen: 16, hinweis: expect.stringContaining("Azubi-Faktor") });
  expect(r.k.abgleich.map((a) => a.posten)).toEqual(expect.arrayContaining(["Elektrokonstruktion (HW)", "Fahrzeit Installation (durch KSCA Leingarten Mitarbeiter)", "Visualisierung - Inbetriebnahme", "IT- Software", "IT- Inbetriebnahme"]));
  expect(r.kurz).toMatchObject({ klaeren: false, hinweis: expect.stringContaining("Alle Posten stimmen") });
  expect(r.text).toContain("Stundenabgleich mit der Kalkulation");
  expect(r.ohne.rahmen).toMatchObject({ pm_stunden: 40, cad_stunden: 16, wochen_vor_ort: 4 });
  expect(r.ohne.arbeitspakete.filter((p) => p.gewerk === "Projekt").map((p) => `${p.vorgang}|${p.stunden}|${p.quelle}`))
    .toEqual(["CAD / Layout (technische Klärung)|16|PM - BL!I16", "Projektmanagement|40|PM - BL!I10", "Baustellenleitung vor Ort|160|PM - BL!I40"]);
  expect(r.ohne.abgleich).toEqual([]);
  const pakete = r.k.arbeitspakete.map((p) => `${p.phase}|${p.vorgang}|${p.stunden || p.tage}`);
  expect(pakete).toEqual(expect.arrayContaining([
    "Engineering|CAD / Layout (technische Klärung)|16", "Projektleitung|Projektmanagement|40", "Baustellenleitung|Baustellenleitung vor Ort|160",
    "Projektleitung|Teilprojektleiter Automatisierung (TPL AUT)|16", "Engineering|Elektrokonstruktion (HW)|40", "Werkstatt|Werkstatt inkl. Ausbildung|16",
    "Engineering|Automatisierung (SW)|80", "Installation|Installation (durch KSCA Leingarten Mitarbeiter)|80", "Inbetriebnahme|Inbetriebnahme (AUT)|40",
    "Inbetriebnahme|Inbetriebnahme (AUT) – Wochenende|8",
    "Engineering|IT-SW|40", "Inbetriebnahme|IT-IBN|16", "Engineering|Softwareentwicklung|24",
    "Lieferung|Lieferung Regal Gasse 1-2 (Beispiel-Stahlbau)|10", "Montage|Montage Regal Gasse 1-2 (Beispiel-Stahlbau)|3",
  ]));
  expect(r.k.arbeitspakete).toHaveLength(18);
  // Zwei Personen bei Installation und IBN-Unterstützung der Werkstatt (Fachseite, 07.12.2026), sonst eine
  const personen = Object.fromEntries(r.k.arbeitspakete.map((p) => [p.vorgang, p.personen]));
  expect(personen).toMatchObject({ "Installation (durch KSCA Leingarten Mitarbeiter)": 2, "Werkstatt inkl. Ausbildung IBN-Unterstützung auf Baustelle": 2, "Werkstatt inkl. Ausbildung": 1, "Elektrokonstruktion (HW)": 1, "IT-IBN": 1 });
  expect(r.k.arbeitspakete.find((p) => p.phase === "Baustellenleitung")!.tage).toBe(20);   // 4 Wochen vor Ort
  expect(r.wochen).toEqual(["Lieferung|28", "Montage|5"]);                                         // Summen, Zusammenfassung, Fahrzeit, WE nicht
  expect(r.k.hinweise.join(" ")).toMatch(/Fahrzeiten: 10 h/);
  expect(r.k.hinweise.join(" ")).not.toMatch(/Wochenendarbeiten/);                     // vor Ort: eingeplant, kein Hinweis mehr
  expect(r.text).not.toContain("98765");                                               // kein Preis im Text für die KI

  const v = (name: string) => r.plan.find((x) => x.name.startsWith(name))!;
  const werktag = (d: string) => ![0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay());
  // Werktage – nur die Wochenendarbeit vor Ort liegt auf Samstag und Sonntag
  expect(r.plan.filter((x) => !x.name.endsWith("Wochenende")).every((x) => werktag(x.anfang) && werktag(x.ende))).toBe(true);
  expect(r.plan.filter((x) => x.name.endsWith("Wochenende")).every((x) => !werktag(x.anfang) && !werktag(x.ende))).toBe(true);
  // 06.01.2027 ist in Baden-Württemberg Feiertag (Heilige Drei Könige): 5 Arbeitstage enden am Montag
  expect(r.feiertage).toEqual(["Karfreitag", "Fronleichnam", "Heilige Drei Könige", undefined]);
  expect(v("Elektrokonstruktion")).toMatchObject({ anfang: "2027-01-04", ende: "2027-01-11", dauer: 5 });
  expect(r.ferien).toBe("2027-01-12");                                                 // ein Tag Betriebsferien dazwischen
  expect(r.unklar).toEqual(["irgendwann"]);
  expect(r.md).toContain("excludes weekends 2027-01-06");
  expect(v("Werkstatt")).toMatchObject({ anfang: "2027-01-12", ende: "2027-01-13", vorgaenger: [v("Elektrokonstruktion").nr] });
  expect(v("CAD")).toMatchObject({ anfang: "2027-01-04", ende: "2027-01-05" });
  // Lieferzeit 10 Kalendertage ab Donnerstag 07.01.: letzter Liefertag Samstag 16.01., da am Montag 18.01.
  expect(v("Lieferung")).toMatchObject({ anfang: "2027-01-07", ende: "2027-01-18", dauer: 8, vorgaenger: [v("CAD").nr] });
  expect(v("Montage").anfang > v("Lieferung").ende).toBe(true);
  // Regalbediengerät erst nach dem Regal; die Fördertechnik wartet nicht auf das RBG, obwohl der Lieferant so heißt
  expect(v("Montage RBG").vorgaenger).toEqual(expect.arrayContaining([v("Montage Regal").nr, v("Lieferung RBG").nr]));
  expect(v("Installation").vorgaenger).toContain(v("Montage Regal").nr);
  expect(v("Installation").vorgaenger).not.toContain(v("Montage RBG").nr);
  // Installation braucht die Software nicht, die Inbetriebnahme schon
  expect(v("Installation").vorgaenger).not.toContain(v("Automatisierung (SW)").nr);
  expect(v("Inbetriebnahme (AUT)").vorgaenger).toEqual(expect.arrayContaining([v("Installation").nr, v("Automatisierung (SW)").nr]));
  expect(v("Installation").dauer).toBe(5);                                             // 80 h ÷ (9 h 15 min Arbeit auf der Baustelle × 2 Personen)
  expect(v("Installation").anfang > v("Montage").ende).toBe(true);
  expect(v("Inbetriebnahme (AUT)").anfang > v("Installation").ende).toBe(true);
  expect(v("IT-IBN").anfang > v("Installation").ende).toBe(true);
  const ue = r.plan.at(-1)!;
  expect(ue).toMatchObject({ name: "Übergabe", dauer: 0 });
  expect(r.plan.every((x) => x.ende <= ue.anfang)).toBe(true);
  expect(v("Projektmanagement")).toMatchObject({ anfang: "2027-01-04" });
  // Baustellenleitung von der ersten Arbeit vor Ort (hier die Zukauf-Montage) bis zum Werktag vor der Übergabe
  expect(v("Baustellenleitung")).toMatchObject({ anfang: v("Montage").anfang, ende: v("Projektmanagement").ende });
  expect(ue.vorgaenger).not.toContain(v("Baustellenleitung").nr);
  // Kette bis zur Übergabe: endet mit ihrem Vorgänger, jeder Schritt hängt am vorigen
  expect(ue.vorgaenger).toContain(r.kette.at(-1));
  r.kette.slice(1).forEach((nr, i) => expect(r.plan.find((x) => x.nr === nr)!.vorgaenger).toContain(r.kette[i]));
  expect(r.vorgaenge).toBe(r.plan.length);                                             // MS-Project-Export liest jeden Vorgang
  expect(r.extern.map((x) => x.name)).toEqual(["Projektleitung", "Baustellenleitung vor Ort", "Engineering und Software", "Fertigung Schaltschränke (Werkstatt)", "Lieferung Zukaufgewerke", "Montage Zukaufgewerke", "Installation vor Ort", "Inbetriebnahme", "Übergabe"]);
  // Gantt: Mermaid zählt das Enddatum nicht mit – das Ende steht einen Tag später, sonst hat ein 1-Tages-Vorgang keinen Balken
  const nachTag = (d: string) => new Date(Date.parse(d) + 86_400_000).toISOString().slice(0, 10);
  for (const v of r.plan.filter((x) => x.dauer > 0)) expect(r.md).toContain(`:v${v.nr}, ${v.anfang}, ${nachTag(v.ende)}`);
  // Jeder Balken nennt den Aufwand; links ist Platz für den längsten Gewerk-Namen
  expect(r.md).toMatch(/\n  Elektrokonstruktion \(HW\) \(40 h\) :v\d+/);
  expect(r.md).toMatch(/\n  Installation \(durch KSCA Leingarten Mitarbeiter\) \(80 h – 2 Personen\) :v\d+/);
  expect(r.md).toMatch(/\n  Lieferung [^\n]*\(\d+ Kalendertage\) :v\d+/);
  expect(r.md).toMatch(/%%\{init: \{"gantt": \{"leftPadding": (\d+)\}\}\}%%\ngantt/);
  expect(Number(/"leftPadding": (\d+)/.exec(r.md)![1])).toBeGreaterThan(75);
  // Achse mit festem Abstand, sonst steht bei kurzen Plänen jeder Tag doppelt
  expect(r.md).toMatch(/\n  tickInterval 1(day|week|month)\n/);
  // Extern gilt die Reihenfolge des internen Plans: jede Ausführungsphase nach der ersten hat einen Vorgänger,
  // Ende-Anfang nur, wenn der Vorgänger wirklich vorher endet, sonst Anfang-Anfang
  for (const v of r.extern.filter((x) => !["Projektleitung", "Baustellenleitung vor Ort", "Engineering und Software"].includes(x.name)))
    expect([...v.vorgaenger, ...(v.aa ?? [])].length, v.name).toBeGreaterThan(0);
  for (const v of r.extern) {
    for (const n of v.vorgaenger) expect(r.extern.find((x) => x.nr === n)!.ende < v.anfang, `${v.name} nach ${n}`).toBe(true);
    for (const n of v.aa ?? []) expect(r.extern.find((x) => x.nr === n)!.anfang < v.anfang, `${v.name} AA ${n}`).toBe(true);
  }
});

test("Keine stillen Nullen: leere Kalkulation und Pakete ohne Stunden werden gemeldet", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "reine Logik: einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const { funktionAusfuehren } = await import("/src/lib/funktionen.ts");
    const fehler = (f: () => unknown) => { try { f(); return ""; } catch (e) { return (e as Error).message; } };
    const schritt = (funktion: string) => ({ id: "s", name: "Schritt", key: "s", art: "funktion", funktion, format: "markdown", prompt: "" }) as never;
    const leer = { kalk: { name: "k.xlsm", text: "", struktur: { art: "gu-kalk", arbeitspakete: [], hinweise: [], abgleich: [], stunden: { kalkulation: 0, gelesen: 0, werkstatt: 0 } } } } as never;
    const tabelle = (zeilen: Record<string, string>[]) => ({ arbeitspakete: JSON.stringify({ zeilen, zusatz: [] }), projektstart: "2027-01-04" });
    const plan = funktionAusfuehren(schritt("gu-terminplan-intern"), tabelle([
      { gewerk: "AUT FT", phase: "Engineering", vorgang: "Elektrokonstruktion", stunden: "40" },
      { gewerk: "AUT FT", phase: "Inbetriebnahme", vorgang: "Inbetriebnahme", stunden: "" },
    ]), {});
    return {
      lesen: fehler(() => funktionAusfuehren(schritt("gu-kalk-lesen"), {}, leer)),
      alleLeer: fehler(() => funktionAusfuehren(schritt("gu-terminplan-intern"), tabelle([{ gewerk: "AUT FT", phase: "Engineering", vorgang: "SW", stunden: "0" }]), {})),
      plan,
    };
  });
  expect(r.lesen).toMatch(/keine Stunden, Liefer- oder Montagezeiten gefunden.*in Excel öffnen und speichern/);
  expect(r.alleLeer).toMatch(/Kein Arbeitspaket hat Stunden oder Tage/);
  expect(r.plan).toContain("Ohne Stunden und Tage, nicht eingeplant:** AUT FT: Inbetriebnahme");
});

test("Abgestimmt mit der Fachseite: Lieferzeit in Kalendertagen, Reihenfolge je Projekt, rückwärts vom Liefertermin", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "reine Logik: einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const { funktionAusfuehren } = await import("/src/lib/funktionen.ts");
    const fehler = (f: () => unknown) => { try { f(); return ""; } catch (e) { return (e as Error).message; } };
    const schritt = { id: "s", name: "Schritt", key: "s", art: "funktion", funktion: "gu-terminplan-intern", format: "markdown", prompt: "" } as never;
    const zeilen = (nach: Record<string, string> = {}) => [
      { zeile: "1", gewerk: "AUT FT", phase: "Engineering", vorgang: "Elektrokonstruktion", stunden: "40", personen: "1" },
      { zeile: "2", gewerk: "Zukauf Regal", phase: "Lieferung", vorgang: "Lieferung Regal", tage: "10" },
      { zeile: "3", gewerk: "Zukauf Regal", phase: "Montage", vorgang: "Montage Regal", tage: "3" },
      { zeile: "4", gewerk: "AUT FT", phase: "Installation", vorgang: "Installation", stunden: "32", personen: "2" },
      { zeile: "5", gewerk: "AUT FT", phase: "Inbetriebnahme", vorgang: "Inbetriebnahme", stunden: "16", personen: "1" },
    ].map((z) => ({ ...z, nach: nach[z.zeile] ?? "" }));
    const plan = (werte: Record<string, string>, nach?: Record<string, string>) =>
      funktionAusfuehren(schritt, { projektstart: "2027-01-04", ...werte, arbeitspakete: JSON.stringify({ zeilen: zeilen(nach), zusatz: [] }) }, {}) as string;
    // Vorgangstabelle: Name → [Nr, Dauer, Anfang, Ende, Vorgänger]
    const iso = (d: string) => d.replace(/^(\d\d)\.(\d\d)\.(\d{4})$/, "$3-$2-$1");   // Tabellen zeigen 29.07.2027
    const tabelle = (md: string) => Object.fromEntries(md.split("\n").filter((l) => /^\| \d+ \|/.test(l)).map((l) => l.split("|").map((x) => x.trim())).map((c) => [c[2], { nr: c[1], dauer: c[3], anfang: iso(c[4]), ende: iso(c[5]), vor: c[6] }]));
    const regel = plan({}), ferien = plan({ betriebsferien: "11.01.2027–12.01.2027" });
    const geaendert = plan({}, { "4": "1", "5": "0", "3": "9" });
    const rueck = plan({ terminierung: "Rückwärts vom Liefertermin", liefertermin: "2027-03-06" });
    return {
      regel: tabelle(regel), ferien: tabelle(ferien), geaendert: tabelle(geaendert), geaendertText: geaendert, rueck, rueckTab: tabelle(rueck),
      zuSpaet: plan({ terminierung: "Rückwärts vom Liefertermin", liefertermin: "2020-01-10" }),
      nurTermin: plan({ projektstart: "", liefertermin: "2027-03-06" }),
      vorLuft: plan({ liefertermin: "2027-03-06" }), vorUeber: plan({ liefertermin: "2027-01-20" }),
      ohneTermin: fehler(() => plan({ terminierung: "Rückwärts vom Liefertermin" })),
      kreis: fehler(() => plan({}, { "4": "5", "5": "4" })),
      alt: tabelle(funktionAusfuehren(schritt, { projektstart: "2027-01-04", arbeitspakete: JSON.stringify({ zeilen: [{ gewerk: "Zukauf Regal", phase: "Lieferung", vorgang: "Lieferung Regal", wochen: "2" }], zusatz: [] }) }, {}) as string),
    };
  });
  // 10 Kalendertage ab Montag 04.01.: da am Mittwoch 13.01. (als Arbeitstage wäre es der 18.01.); Betriebsferien verlängern die Lieferung nicht
  expect(r.regel["Lieferung Regal"]).toMatchObject({ anfang: "2027-01-04", ende: "2027-01-13" });
  expect(r.ferien["Lieferung Regal"]).toMatchObject({ ende: "2027-01-13" });
  expect(r.regel["Montage Regal"]).toMatchObject({ anfang: "2027-01-14", ende: "2027-01-18", dauer: "3" });         // Arbeitstage
  expect(r.regel["Installation"]).toMatchObject({ anfang: "2027-01-19", dauer: "2" });                            // 16 h je Person ÷ 9 h 15 min
  expect(r.regel["Installation"].vor.split(";")).toEqual(expect.arrayContaining([r.regel["Elektrokonstruktion"].nr, r.regel["Montage Regal"].nr]));
  // „Beginnt nach“: Installation nur nach der Elektrokonstruktion, Inbetriebnahme ab Projektstart; unbekannte Zeile gemeldet
  expect(r.geaendert["Installation"]).toMatchObject({ anfang: "2027-01-13", vor: r.geaendert["Elektrokonstruktion"].nr });   // 40 h ÷ 7 h 18 min = 6 Tage
  expect(r.geaendert["Inbetriebnahme"]).toMatchObject({ anfang: "2027-01-04", vor: "" });
  expect(r.geaendertText).toContain("Reihenfolge auf der Prüfseite geändert: Zeile 4 beginnt nach Zeile 1; Zeile 5 ab Projektstart.");
  expect(r.geaendertText).toContain("Zeile 3: Zeile 9 gibt es nicht");
  expect(r.kreis).toMatch(/Kreis: Zeile [45] → Zeile [45] → Zeile [45]\. Bitte in der Spalte „Beginnt nach“ auflösen/);
  // Rückwärts: Liefertermin Samstag 06.03. → spätestens Freitag 05.03. Mit 10 Kalendertagen Lieferzeit kommt die Lieferung
  // nie an einem Dienstag an, eine Übergabe am Freitag ist so nicht erreichbar: der späteste erreichbare Tag ist Donnerstag 04.03.
  expect(r.rueckTab["Übergabe"]).toMatchObject({ anfang: "2027-03-04" });
  expect(r.rueck).toMatch(/Rückwärts geplant: Übergabe 04\.03\.2027 \(Liefertermin 06\.03\.2027\), spätester Projektstart \d\d\.0[12]\.2027\./);
  // Ohne Wahl: nur Liefertermin → rückwärts (mit Begründung); mit Projektstart → vorwärts, geprüft gegen den Liefertermin
  expect(r.nurTermin).toMatch(/Rückwärts geplant: Übergabe 04\.03\.2027 .*automatisch rückwärts, weil nur ein Liefertermin/);
  expect(r.vorLuft).toMatch(/Vorwärts geplant: Übergabe \d\d\.01\.2027, \d+ Werktage vor dem Liefertermin 06\.03\.2027\./);
  expect(r.vorUeber).toMatch(/\*\*Liefertermin überschritten:\*\* Vorwärts ab 04\.01\.2027 gerechnet, liegt die Übergabe am \d\d\.01\.2027 – \d+ Werktage nach dem Liefertermin 20\.01\.2027\./);
  // Regel als Unterpunkte unter der Überschrift zur Reihenfolge
  expect(r.vorLuft).toMatch(/vorbelegt nach dieser Regel:\n  - Engineering startet zum Projektstart/);
  const start = Object.values(r.rueckTab).map((v) => v.anfang).sort()[0];
  expect(start > "2027-01-04").toBe(true);
  expect(r.zuSpaet).toContain("Liefertermin so nicht zu halten");
  expect(r.ohneTermin).toMatch(/fehlt der Liefertermin/);
  // Tabellen von früher mit „Wochen“: Lieferzeit 2 Wochen = 14 Kalendertage
  expect(r.alt["Lieferung Regal"]).toMatchObject({ anfang: "2027-01-04", ende: "2027-01-18" });
});

test("Kalender: Feiertage am Einsatzort, Stunden im Haus und auf der Baustelle, höchstens 10", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "reine Logik: einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const { funktionAusfuehren } = await import("/src/lib/funktionen.ts");
    const { feiertage } = await import("/src/lib/feiertage.ts");
    const schritt = { id: "s", name: "Schritt", key: "s", art: "funktion", funktion: "gu-terminplan-intern", format: "markdown", prompt: "" } as never;
    // Mo 06.12.2027: Elektrokonstruktion im Haus, danach Installation vor Ort über Mi 08.12. (Mariä Empfängnis in Österreich)
    const zeilen = [
      { zeile: "1", gewerk: "AUT FT", phase: "Engineering", vorgang: "Elektrokonstruktion", stunden: "14", personen: "1", nach: "" },
      { zeile: "2", gewerk: "AUT FT", phase: "Installation", vorgang: "Installation", stunden: "27", personen: "1", nach: "" },
    ];
    const plan = (werte: Record<string, string>) => funktionAusfuehren(schritt, { projektstart: "2027-12-06", ...werte, arbeitspakete: JSON.stringify({ zeilen, zusatz: [] }) }, {}) as string;
    const iso = (d: string) => d.replace(/^(\d\d)\.(\d\d)\.(\d{4})$/, "$3-$2-$1");
    const tabelle = (md: string) => Object.fromEntries(md.split("\n").filter((l) => /^\| \d+ \|/.test(l)).map((l) => l.split("|").map((x) => x.trim())).map((c) => [c[2], { dauer: c[3], anfang: iso(c[4]), ende: iso(c[5]) }]));
    const tage = (ort: string, j: number) => Object.fromEntries(feiertage(ort, j)!);
    const bw = plan({}), at = plan({ einsatzort: "Österreich" }), frei = plan({ frei_vor_ort: "09.12.2027" }), viel = plan({ stunden_pro_tag: "12", stunden_vor_ort: "15" });
    return {
      bw: tabelle(bw), at: tabelle(at), atText: at, frei: tabelle(frei), viel: tabelle(viel), vielText: viel, bwText: bw,
      unbekannt: plan({ einsatzort: "Atlantis" }),
      sachsen: tage("Deutschland – Sachsen", 2027), uk: tage("Großbritannien (England und Wales)", 2027), us: tage("USA (Bundesfeiertage)", 2027), bwTage: tage("Deutschland – Baden-Württemberg", 2027),
    };
  });
  // Im Haus 7 h 48 min (7 h 18 min Arbeit): 14 h = 2 Tage (Mo, Di); vor Ort 10 h (9 h 15 min Arbeit): 27 h = 3 Tage ab Mi
  expect(r.bw["Elektrokonstruktion"]).toMatchObject({ anfang: "2027-12-06", ende: "2027-12-07", dauer: "2" });
  expect(r.bw["Installation"]).toMatchObject({ anfang: "2027-12-08", ende: "2027-12-10", dauer: "3" });
  expect(r.bwText).toContain("Arbeitstag je Person: im Haus 7 h 48 min, auf der Baustelle 10 h – abzüglich Pause (30 Minuten ab 6 Stunden, 45 ab 9) bleiben 7 h 18 min bzw. 9 h 15 min Arbeitszeit");
  expect(r.bwText).toContain("**Fahrzeit fehlt:**");
  expect(r.bwText).toContain("ohne Feiertage in Baden-Württemberg und Betriebsferien");
  // Österreich: 08.12. ist vor Ort frei – die Installation beginnt am 09.12.; im Haus gilt er nicht
  expect(r.at["Elektrokonstruktion"]).toMatchObject({ ende: "2027-12-07" });
  expect(r.at["Installation"]).toMatchObject({ anfang: "2027-12-09", ende: "2027-12-13", dauer: "3" });
  expect(r.atText).toContain("ohne Feiertage am Einsatzort Österreich (im Zeitraum: 08.12. Mariä Empfängnis)");
  // Weitere freie Tage vor Ort: Do 09.12. fällt aus
  expect(r.frei["Installation"]).toMatchObject({ anfang: "2027-12-08", ende: "2027-12-13" });
  // Über 10 Stunden wird auf 10 begrenzt und gemeldet: 14 h im Haus = 2 Tage, 27 h vor Ort = 3 Tage
  expect(r.viel["Elektrokonstruktion"]).toMatchObject({ dauer: "2" });
  expect(r.viel["Installation"]).toMatchObject({ dauer: "3" });
  expect(r.vielText).toContain("**Stunden je Arbeitstag auf 10 begrenzt:** eingetragen im Haus 12, auf der Baustelle 15");
  expect(r.unbekannt).toContain("**Einsatzort „Atlantis“ unbekannt:**");
  // Feiertage: Buß- und Bettag in Sachsen, Ersatztage in Großbritannien und den USA, Baden-Württemberg wie bisher
  expect(r.sachsen["2027-11-17"]).toBe("Buß- und Bettag");
  expect(r.uk["2027-12-27"]).toBe("Christmas Day (Ersatztag)");
  expect(r.uk["2027-12-28"]).toBe("Boxing Day (Ersatztag)");
  expect(r.uk["2027-05-31"]).toBe("Spring Bank Holiday");
  expect(r.us["2027-07-05"]).toBe("Independence Day (Ersatztag)");
  expect(r.us["2027-12-24"]).toBe("Christmas Day (Ersatztag)");
  expect(r.us["2027-11-25"]).toBe("Thanksgiving");
  expect(Object.keys(r.bwTage).length).toBe(12);
  expect(r.bwTage["2027-05-27"]).toBe("Fronleichnam");
});

test("Sonderregeln: Fahrzeit laut Kalkulation je Person, Pendeln als Arbeitszeit, Reisetage höchstens 10 h", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "reine Logik: einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const { funktionAusfuehren } = await import("/src/lib/funktionen.ts");
    const { einsatzPlanen } = await import("/src/lib/sonderaufwand.ts");
    const { kalender } = await import("/src/lib/guterminplan.ts");
    const schritt = { id: "s", name: "S", key: "s", art: "funktion", funktion: "gu-sonderaufwand", format: "markdown", prompt: "" } as never;
    // Inbetriebnahme 360 h mit 3 Personen ab Montag 01.03.2027, Entfernung 2 h einfach
    const lauf = (fahrzeit: string, feld: string) => funktionAusfuehren(schritt, { projektstart: "2027-03-01", fahrzeit: feld, arbeitspakete: JSON.stringify({ zeilen: [
      { zeile: "1", gewerk: "AUT FT", phase: "Inbetriebnahme", vorgang: "Inbetriebnahme", stunden: "360", personen: "3", fahrzeit, nach: "Start" }], zusatz: [] }) }, {}) as string;
    const zeile = (md: string) => md.split("\n").find((l) => /^\| 1 \|/.test(l))!.split("|").map((x) => x.trim());
    const reise = (fz: number, rhythmus: "pendeln" | "woche") => ({ fahrzeit: fz, tagesdauer: 10, rhythmus, inland: true, uebernachtung: 120, spesenVoll: 43, spesenTeil: 22 });
    const tage = (fz: number, rhythmus: "pendeln" | "woche") => einsatzPlanen(kalender({}), Date.UTC(2027, 2, 1), 40, reise(fz, rhythmus)).tage.map((d) => `${d.art}|${d.arbeit}|${d.fahrt}|${d.pause}`);
    // Installation, danach IBN-Unterstützung der Werkstatt: gleiche Personenzahl → bleiben vor Ort, sonst Heimfahrt dazwischen
    const folge = (p2: string) => funktionAusfuehren(schritt, { projektstart: "2027-03-01", fahrzeit: "3", arbeitspakete: JSON.stringify({ zeilen: [
      { zeile: "1", gewerk: "AUT FT", phase: "Installation", vorgang: "Installation", stunden: "16", personen: "2", nach: "Start" },
      { zeile: "2", gewerk: "AUT FT", phase: "Inbetriebnahme", vorgang: "Werkstatt IBN-Unterstützung", stunden: "8", personen: p2, nach: "1" }], zusatz: [] }) }, {}) as string;
    const zeilen = (md: string) => md.split("\n").filter((l) => /^\| [12] \|/.test(l)).map((l) => l.split("|").map((x) => x.trim()).slice(7, 12).join(" / "));
    // Wochenendarbeit parallel zur Installation unter der Woche: Freitag nicht heim, Samstag und Sonntag weiter
    const we = { projektstart: "2027-03-01", fahrzeit: "3", arbeitspakete: JSON.stringify({ zeilen: [
      { zeile: "1", gewerk: "AUT FT", phase: "Installation", vorgang: "Installation", stunden: "80", personen: "2", nach: "Start" },
      { zeile: "2", gewerk: "AUT FT", phase: "Installation", vorgang: "Installation – Wochenende", stunden: "20", personen: "2", nach: "Start" }], zusatz: [] }) };
    const plan = { ...schritt, funktion: "gu-terminplan-intern" } as never;
    const wePlan = funktionAusfuehren(plan, we, {}) as string, weSonder = funktionAusfuehren(schritt, we, {}) as string;
    return { km: zeile(lauf("", "2")), kalk: zeile(lauf("120", "2")), kalkText: lauf("120", "2"), ohneKm: lauf("120", ""), pendeln: tage(0.5, "pendeln"), woche: tage(2, "woche"),
      wePlan, weSonder, weZeilen: zeilen(weSonder),
      zusammen: folge("2"), zusammenZeilen: zeilen(folge("2")), getrennt: folge("1"), getrenntZeilen: zeilen(folge("1")) };
  });
  // Spalten: Nr, Vorgang, Gewerk, Pers., Std., vor Ort, Tage, Fahrten (einfach je Person), Nächte, Fahrzeit
  expect(r.km.slice(7, 11)).toEqual(["14", "6 × 2 h", "11", "36 h"]);
  // 120 h laut Kalkulation ÷ 3 Personen = 40 h je Person: 4 Fahrten zu 5 h – die Inbetriebnahme dauert länger
  expect(r.kalk.slice(7, 11)).toEqual(["17", "8 × 5 h (Kalk.)", "13", "120 h"]);
  expect(r.kalkText).toMatch(/^> \*\*Bitte prüfen\*\*$/m);
  expect(r.kalkText).toContain("**Fahrzeit prüfen – Nr 1 Inbetriebnahme:** Laut Kalkulation 120 h, das sind bei 8 einfachen Fahrten je Person 5 h je Fahrt; aus der Entfernung 2 h.");
  expect(r.ohneKm).toContain("Entfernung unbekannt");
  expect(r.ohneKm).not.toContain("Einfache Fahrzeit fehlt");
  // Pendeln 2 × 30 min ist Arbeitszeit: 9 h vor Ort (Fahrt + Arbeit = 10 h, 45 min Pause)
  expect(r.pendeln[0]).toBe("Pendeln|9|1|0.75");
  // Reisetag: 2 h Fahrt + 8 h Arbeit = 10 h, Pause dazu; dazwischen 9 h 15 min
  expect(r.woche.slice(0, 2)).toEqual(["Anreise|8|2|0.75", "vor Ort|9.25|0|0.75"]);
  // Zusammengelegt: Installation nur Anreise (2 Nächte, Di voller Spesensatz), IBN-Unterstützung nur Abreise – eine Heimfahrt weniger
  expect(r.zusammenZeilen).toEqual(["2 / 1 × 3 h / 2 / 6 h / 610 €", "1 / 1 × 3 h / 0 / 6 h / 44 €"]);
  expect(r.zusammen).toContain("Zusammengelegt: Nr 1 → Nr 2 – dieselben 2 Personen bleiben vor Ort, keine Heimfahrt dazwischen.");
  expect(r.zusammen).toContain("schon vor Ort (von Nr 1); Abreise 03.03.: 3 h Fahrt, 4 h Arbeit");
  // Andere Personenzahl: getrennt, mit Heimfahrt – und so gemeldet
  expect(r.getrenntZeilen).toEqual(["2 / 2 × 3 h / 1 / 12 h / 328 €", "2 / 2 × 3 h / 1 / 6 h / 164 €"]);
  expect(r.getrennt).toContain("Getrennt gerechnet: Nr 1 → Nr 2 folgen direkt aufeinander, aber mit anderer Personenzahl");
  // Wochenendarbeit: eigener Vorgang Sa–So; die Leute bleiben Freitag vor Ort (5 Nächte, eine Abreise am Sonntag)
  expect(r.wePlan).toContain("| 2 | Installation – Wochenende | 2 | 06.03.2027 | 07.03.2027 |");
  expect(r.wePlan).toContain("**Wochenendarbeit vor Ort (Samstag und Sonntag):** Nr 2 Installation: 20 h mit 2 Personen = 1 Wochenende (06.03.2027–07.03.2027).");
  expect(r.weZeilen).toEqual(["5 / 1 × 3 h / 5 / 6 h / 1.588 €", "2 / 1 × 3 h / 1 / 6 h / 370 €"]);
  expect(r.weSonder).toContain("bleibt vor Ort (weiter mit Nr 2)");
  expect(r.weSonder).toContain("schon vor Ort (von Nr 1); Abreise 07.03.: 3 h Fahrt, 45 min Arbeit");
});

test("Funktionsschritte überstehen Speichern und Laden (sanitize)", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "reine Logik: einmal reicht");
  await page.goto("/");
  const funktionen = await page.evaluate(async () => {
    const { retrofitApp } = await import("/src/lib/seedRetrofit.ts");
    const { loadApp } = await import("/src/lib/sanitize.ts");
    const geladen = loadApp(JSON.parse(JSON.stringify(retrofitApp())));
    return geladen?.steps.map((s) => `${s.art}:${s.funktion}`);
  });
  expect(funktionen).toEqual(["funktion:gu-kalk-lesen", "funktion:gu-terminplan-intern", "funktion:gu-terminplan-extern", "funktion:gu-sonderaufwand", "prompt:"]);   // zuletzt die Planprüfung (Copilot)
});

test("Retrofit-Terminplan: Kalkulation hochladen, prüfen, Terminpläne ohne KI, Planprüfung mit Copilot", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Prüfseite mit Tabelle: einmal auf dem Desktop reicht");
  const kiAufrufe: string[] = [];
  await page.route("https://api.anthropic.com/**", (route) => { kiAufrufe.push(route.request().url()); return route.abort(); });
  await page.route("https://graph.microsoft.com/**", (route) => { kiAufrufe.push(route.request().url()); return route.abort(); });
  await page.goto("/app/retrofit-gu");
  await expect(page.getByRole("heading", { name: "Retrofit-Terminplan aus der GU-Kalkulation", level: 1 })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({ name: "GU-Kalk_Beispiel.xlsm", mimeType: "application/vnd.ms-excel.sheet.macroEnabled.12", buffer: await kalkulation() });
  await expect(page.getByText(/GU-Kalk_Beispiel\.xlsm gelesen/)).toBeVisible();
  const weiter = () => page.getByRole("navigation", { name: "Seiten blättern" }).getByRole("button", { name: /Weiter|Ergebnisse erstellen/ }).click();
  await weiter();
  await expect(page.getByRole("heading", { name: "Gelesene Werte prüfen" })).toBeVisible();
  await expect(page.getByLabel("Kunde", { exact: true })).toHaveValue("Beispielkunde GmbH");
  await page.getByLabel("Projektstart").fill("2027-01-04");
  // Rückwärts ohne Liefertermin: „Liefertermin“ wird Pflicht und sperrt „Weiter“; vorwärts wieder frei
  await expect(page.getByLabel("Liefertermin")).not.toHaveAttribute("aria-required", "true");
  await page.getByLabel("Terminierung").selectOption("Rückwärts vom Liefertermin");
  await expect(page.getByLabel("Liefertermin")).toHaveAttribute("aria-required", "true");
  await expect(page.getByText("Liefertermin*")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Seiten blättern" }).getByRole("button", { name: /^Weiter/ })).toBeDisabled();
  await expect(page.getByText(/Bitte zuerst ausfüllen: Liefertermin/).first()).toBeVisible();
  await page.getByLabel("Terminierung").selectOption("Vorwärts ab Projektstart");
  await expect(page.getByLabel("Liefertermin")).not.toHaveAttribute("aria-required", "true");
  await weiter();
  await expect(page.getByRole("heading", { name: "Arbeitspakete prüfen" })).toBeVisible();
  // Die Tabelle ist bearbeitbar: Werte stehen in Eingabefeldern
  await expect(page.getByRole("row", { name: /Elektrokonstruktion \(HW\) 40/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Lieferung Regal Gasse 1-2 \(Beispiel-Stahlbau\)/ })).toBeVisible();
  await expect(page.getByText(/Eigenleistung laut Kalkulation 604 h, gelesen 600 h/)).toBeVisible();   // Stundenabgleich unter der Tabelle
  expect(await page.content()).not.toContain("98765");
  // Die Tabelle steht allein auf der Seite und bekommt deren Höhe (Füll-Modus)
  await page.setViewportSize({ width: 1920, height: 911 });
  expect((await page.locator(".o-tab-rahmen").boundingBox())!.height).toBeGreaterThan(350);
  // Zwei Personen bei der Installation sind vorbelegt (80 h werden 5 statt 10 Tage); „Beginnt nach“ zeigt die Regel:
  // Engineering ab Start, Installation nach Zeilennummern, Projektleitung begleitend
  const installation = page.getByRole("row", { name: /AUT .*Installation \(durch/ });
  await expect(installation.getByRole("textbox", { name: /^Personen/ })).toHaveValue("2");
  const beginnt = installation.getByRole("button", { name: /^Beginnt nach/ });
  await expect(beginnt).toHaveAttribute("data-wert", /^\d+(, \d+)*$/);
  const vorher = (await beginnt.getAttribute("data-wert"))!;
  expect(vorher.split(", ").map(Number)).toEqual([...vorher.split(", ").map(Number)].sort((a, b) => a - b));   // aufsteigend
  await expect(page.getByRole("row", { name: /AUT .*Elektrokonstruktion \(HW\)/ }).getByRole("button", { name: /^Beginnt nach/ })).toHaveAttribute("data-wert", "Start");
  await expect(page.getByRole("row", { name: /Projektmanagement/ }).getByRole("button", { name: /^Beginnt nach/ })).toHaveAttribute("data-wert", "begleitend");
  // Auswahl statt Tippen: Klick öffnet die Liste mit „Start“, „begleitend“ und den Vorgängen; Häkchen setzt die Zeile
  await beginnt.click();
  const auswahl = page.getByRole("dialog", { name: /^Beginnt nach, Zeile/ });
  await expect(auswahl.getByRole("checkbox", { name: "Start" })).not.toBeChecked();
  await expect(auswahl.getByRole("checkbox", { name: "begleitend" })).toBeVisible();
  const erste = vorher.split(", ")[0];
  const zeileErste = auswahl.getByRole("checkbox", { name: new RegExp(`^${erste}`) });
  await expect(zeileErste).toBeChecked();
  await expect(auswahl.getByRole("checkbox", { name: /Projektmanagement/ })).toHaveCount(0);                // begleitend: kein Vorgänger
  await zeileErste.uncheck();
  await expect(beginnt).not.toHaveAttribute("data-wert", vorher);
  await zeileErste.check();
  await expect(beginnt).toHaveAttribute("data-wert", vorher);                                             // wieder wie die Regel
  await page.keyboard.press("Escape");
  await expect(auswahl).toBeHidden();
  await weiter();
  // Beide Pläne und die Planprüfung stehen als Kacheln in der Ergebnisübersicht; die Pläne ohne KI in unter einer Sekunde
  const ergebnisse = page.getByRole("region", { name: "Ergebnisse" });
  await expect(ergebnisse.getByText("4 von 4 fertig")).toBeVisible({ timeout: 15_000 });
  // Planprüfung: Im Test läuft die KI-Simulation – die Anfrage zeigt, dass Kopfdaten und der gerechnete Plan ankommen
  await ergebnisse.getByRole("button", { name: /^Planprüfung/ }).click();
  await expect(page.getByText(/Kunde: Beispielkunde GmbH/).first()).toBeVisible();
  await expect(page.getByText(/Terminplan \(intern\)/).first()).toBeVisible();
  await page.getByRole("button", { name: "Alle Ergebnisse" }).first().click();
  await ergebnisse.getByRole("button", { name: /^Terminplan intern/ }).click();
  await expect(page.getByRole("row", { name: /Elektrokonstruktion \(HW\) 6 04.01.2027 12.01.2027/ })).toBeVisible();   // 40 h ÷ 7 h 18 min
  // 200 km ÷ 100 km/h = 2 h Fahrt: 40 h je Person in der Woche Mo–Fr (7 h 30 min, 3 × 9 h 15 min, Abreise 4 h 45 min)
  await expect(page.getByRole("row", { name: /Installation \(durch KSCA Leingarten Mitarbeiter\) 5 25.01.2027 29.01.2027/ })).toBeVisible();   // Montage endet Do 21.01.: keine Anreise für Freitag allein
  await expect(page.getByText(/Fahrzeiten 110- FT- Paletten laut Kalkulation 10 h – im Plan als An- und Abreise eingerechnet, verteilt auf die Personen/)).toBeVisible();
  await expect(page.getByRole("row", { name: /^Werkstatt 20 16 / })).toBeVisible();                    // Stundenabgleich unter dem Plan
  await expect(page.getByRole("row", { name: /Eigenleistung gesamt 604 600 .*Azubi-Faktor/ })).toBeVisible();
  // Die Vorbelegung ist die Regel: keine Meldung „geändert“ oder „nicht übernommen“
  await expect(page.getByText(/Reihenfolge auf der Prüfseite geändert|„Beginnt nach“ nicht übernommen/)).toHaveCount(0);
  await page.getByRole("button", { name: "Alle Ergebnisse" }).click();
  await ergebnisse.getByRole("button", { name: /^Terminplan extern/ }).click();
  await expect(page.getByRole("row", { name: /Lieferung Zukaufgewerke 7 08.01.2027/ })).toBeVisible();   // nach CAD: 16 h ÷ 7 h 18 min = 3 Tage
  // Sonderaufwände: Fahrzeit, Spesen und Übernachtung je Person × 2 Personen, mit den Zellen der Kalkulation
  await page.getByRole("button", { name: "Alle Ergebnisse" }).click();
  await ergebnisse.getByRole("button", { name: /^Sonderaufwände/ }).click();
  await expect(page.getByText(/Einfache Fahrzeit ab Leingarten: 2 h \(200 km ÷ 100 km\/h/)).toBeVisible();
  // Installation: Fahrzeit laut Kalkulation 10 h ÷ 2 Personen = 5 h je Person, eine Woche mit 4 Nächten,
  // Spesen 22 + 3 × 43 + 22 = 173 €, Übernachtung 4 × 120 = 480 € – je Person
  await expect(page.getByRole("row", { name: /^Automatisierung!I13 .* 10 h 10 h$/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /^Automatisierung!N30 .* 1\.306 € –$/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /^Automatisierung!N31 / })).toBeVisible();
  expect(kiAufrufe).toEqual([]);
});

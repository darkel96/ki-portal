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
  "Angebotskalk": { 1: spalten({ A: "Generalunternehmung - Angebot", M: "Version:", N: "38.0 04.03.2026" }), 4: spalten({ A: "Projektant:", D: "Beispielplaner" }), 5: spalten({ A: "Kunde:", D: "Beispielkunde GmbH" }), 6: spalten({ A: "Angebotsvariante:", D: "Retrofit Halle 3", J: "Angebotsnummer:", L: "4711" }), 9: spalten({ B: "PM - Projektleitung", E: 40, N: 98765 }) },
  "PM - BL": { 7: spalten({ B: "Projektdurchlaufzeit -> Projektbeginn bis geplante Abnahme -> 43h pro Woche", F: "Wochen", H: 20 }), 10: spalten({ B: "Projektmanagement - Eingabefeld / Korrekur", I: 40 }), 16: spalten({ B: "CAD / Layouting - Eingabefeld / Korrekur", I: 16 }), 41: spalten({ B: "Anzahl Wochen vor Ort", H: 4 }) },
  "Automatisierung": {
    6: spalten({ C: "FT", D: "110- FT- Paletten", H: "Zuschlagssatz", I: "Stunden" }),
    8: spalten({ D: "Teilprojektleiter Automatisierung (TPL AUT)", H: "Lohn", I: 16 }),
    9: spalten({ D: "Elektrokonstruktion (HW)", H: "Lohn", I: 40 }),
    10: spalten({ D: "Werkstatt inkl. Ausbildung", H: "Lohn", I: 16 }),
    11: spalten({ D: "Automatisierung (SW)", H: "Lohn", I: 80 }),
    12: spalten({ D: "Installation (durch KSCA Leingarten Mitarbeiter)", H: "Lohn", I: 80 }),
    13: spalten({ D: "Fahrzeit Installation (durch KSCA Leingarten Mitarbeiter)", H: "Lohn", I: 10 }),
    14: spalten({ D: "Inbetriebnahme (AUT)", H: "Lohn", I: 40 }),
    19: spalten({ D: "Inbetriebnahme (AUT)", E: "Wochenendarbeiten", H: "Lohn", I: 8 }),
    27: spalten({ D: "Summe Lohn", H: "Lohn", I: 290 }),
  },
  "Software": { 4: spalten({ C: "Zuschlagssatz", D: "Stunden", F: "Verkaufspreis" }), 5: spalten({ A: "Kalkulation 1" }), 15: spalten({ A: "IT-SW", C: "Normalarbeitszeit", D: 40, F: 98765 }), 17: spalten({ A: "IT-IBN", C: "Normalarbeitszeit", D: 16 }), 21: spalten({ A: "∑ IT-SW-Entwicklung", D: 56 }), 95: spalten({ A: "Zusammenfassung" }), 105: spalten({ A: "IT-SW", C: "Normalarbeitszeit", D: 999 }) },
  "Visualisierung": { 4: spalten({ F: "Zuschlagssatz", G: "Stunden" }), 5: spalten({ A: "Kalkulation 1" }), 6: spalten({ A: "Softwareentwicklung", G: 24 }), 12: spalten({ A: "Fahrzeit", G: 6 }) },
  "GU-Zukauf": {
    5: spalten({ A: "Regalstahlbau", X: "Regalstahlbau" }),
    6: spalten({ A: "Lieferumfang/ Angebotsnummer", C: "Lieferant", N: "Lieferzeit\n(nach techn. Klärung)", O: "Montagezeit", Q: "Angebotspreis" }),
    7: spalten({ A: "Regal Gasse 1-2", C: "Beispiel-Stahlbau", N: 10, O: 3, Q: 98765 }),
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
    const e = { projektstart: "2027-01-04", stundenProTag: 8 };
    const plan = tp.planen(k.arbeitspakete.map((p) => ({ ...p, personen: p.vorgang.startsWith("Installation") ? 2 : 1 })), e);
    const md = tp.alsMarkdown("Terminplan (intern)", plan, e, tp.ANNAHMEN);
    return { ist: gk.istGuKalk(sheets), k, text: gk.guKalkText(k), plan, extern: tp.zusammenfassen(plan), vorgaenge: ms.vorgaengeAus(md).length };
  }, BLAETTER);
  expect(r.ist).toBe(true);
  expect(r.k.kopf).toMatchObject({ kunde: "Beispielkunde GmbH", projekt: "Retrofit Halle 3", angebotsnummer: "4711", bearbeiter: "Beispielplaner" });
  expect(r.k.rahmen).toMatchObject({ durchlauf_wochen: 20, pm_stunden: 40, cad_stunden: 16, wochen_vor_ort: 4 });
  const pakete = r.k.arbeitspakete.map((p) => `${p.phase}|${p.vorgang}|${p.stunden || p.wochen}`);
  expect(pakete).toEqual(expect.arrayContaining([
    "Engineering|CAD / Layout (technische Klärung)|16", "Projektleitung|Projektmanagement|40",
    "Projektleitung|Teilprojektleiter Automatisierung (TPL AUT)|16", "Engineering|Elektrokonstruktion (HW)|40", "Werkstatt|Werkstatt inkl. Ausbildung|16",
    "Engineering|Automatisierung (SW)|80", "Installation|Installation (durch KSCA Leingarten Mitarbeiter)|80", "Inbetriebnahme|Inbetriebnahme (AUT)|40",
    "Engineering|IT-SW|40", "Inbetriebnahme|IT-IBN|16", "Engineering|Softwareentwicklung|24",
    "Lieferung|Lieferung Regal Gasse 1-2 (Beispiel-Stahlbau)|10", "Montage|Montage Regal Gasse 1-2 (Beispiel-Stahlbau)|3",
  ]));
  expect(r.k.arbeitspakete).toHaveLength(13);                                         // Summen, Zusammenfassung, Fahrzeit, WE nicht
  expect(r.k.hinweise.join(" ")).toMatch(/Fahrzeiten: 10 h.*Wochenendarbeiten: 8 h|Wochenendarbeiten: 8 h.*Fahrzeiten: 10 h/);
  expect(r.text).not.toContain("98765");                                               // kein Preis im Text für die KI

  const v = (name: string) => r.plan.find((x) => x.name.startsWith(name))!;
  const werktag = (d: string) => ![0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay());
  expect(r.plan.every((x) => werktag(x.anfang) && werktag(x.ende))).toBe(true);
  expect(v("Elektrokonstruktion")).toMatchObject({ anfang: "2027-01-04", ende: "2027-01-08", dauer: 5 });
  expect(v("Werkstatt")).toMatchObject({ anfang: "2027-01-11", ende: "2027-01-12", vorgaenger: [v("Elektrokonstruktion").nr] });
  expect(v("CAD")).toMatchObject({ anfang: "2027-01-04", ende: "2027-01-05" });
  expect(v("Lieferung")).toMatchObject({ anfang: "2027-01-06", dauer: 50, vorgaenger: [v("CAD").nr] });
  expect(v("Montage").anfang > v("Lieferung").ende).toBe(true);
  expect(v("Installation").dauer).toBe(5);                                             // 80 h ÷ (8 h × 2 Personen)
  expect(v("Installation").anfang > v("Montage").ende).toBe(true);
  expect(v("Inbetriebnahme (AUT)").anfang > v("Installation").ende).toBe(true);
  expect(v("IT-IBN").anfang > v("Installation").ende).toBe(true);
  const ue = r.plan.at(-1)!;
  expect(ue).toMatchObject({ name: "Übergabe", dauer: 0 });
  expect(r.plan.every((x) => x.ende <= ue.anfang)).toBe(true);
  expect(v("Projektmanagement")).toMatchObject({ anfang: "2027-01-04" });
  expect(r.vorgaenge).toBe(r.plan.length);                                             // MS-Project-Export liest jeden Vorgang
  expect(r.extern.map((x) => x.name)).toEqual(["Projektleitung", "Engineering und Software", "Fertigung Schaltschränke (Werkstatt)", "Lieferung Zukaufgewerke", "Montage Zukaufgewerke", "Installation vor Ort", "Inbetriebnahme", "Übergabe"]);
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
  expect(funktionen).toEqual(["funktion:gu-kalk-lesen", "funktion:gu-terminplan-intern", "funktion:gu-terminplan-extern"]);
});

test("Retrofit-Terminplan: Kalkulation hochladen, prüfen, Terminpläne ohne KI", async ({ page }, info) => {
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
  await weiter();
  await expect(page.getByRole("heading", { name: "Arbeitspakete prüfen" })).toBeVisible();
  // Die Tabelle ist bearbeitbar: Werte stehen in Eingabefeldern
  await expect(page.getByRole("row", { name: /Elektrokonstruktion \(HW\) 40/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Lieferung Regal Gasse 1-2 \(Beispiel-Stahlbau\)/ })).toBeVisible();
  expect(await page.content()).not.toContain("98765");
  // Die Tabelle steht allein auf der Seite und bekommt deren Höhe (Füll-Modus)
  await page.setViewportSize({ width: 1920, height: 911 });
  expect((await page.locator(".o-tab-rahmen").boundingBox())!.height).toBeGreaterThan(350);
  // Zwei Personen bei der Installation: 80 h werden 5 statt 10 Tage
  await page.getByRole("row", { name: /^AUT .*Installation \(durch/ }).getByRole("textbox", { name: /^Personen/ }).fill("2");
  await weiter();
  // Beide Pläne stehen als Kacheln in der Ergebnisübersicht, ohne KI in unter einer Sekunde
  const ergebnisse = page.getByRole("region", { name: "Ergebnisse" });
  await expect(ergebnisse.getByText("2 von 2 fertig")).toBeVisible({ timeout: 15_000 });
  await ergebnisse.getByRole("button", { name: /^Terminplan intern/ }).click();
  await expect(page.getByRole("row", { name: /Elektrokonstruktion \(HW\) 5 2027-01-04 2027-01-08/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Installation \(durch KSCA Leingarten Mitarbeiter\) 5 / })).toBeVisible();
  await expect(page.getByText(/Nicht eingeplant – 110- FT- Paletten: Fahrzeiten: 10 h/)).toBeVisible();
  await page.getByRole("button", { name: "Alle Ergebnisse" }).click();
  await ergebnisse.getByRole("button", { name: /^Terminplan extern/ }).click();
  await expect(page.getByRole("row", { name: /Lieferung Zukaufgewerke 50 2027-01-06/ })).toBeVisible();
  expect(kiAufrufe).toEqual([]);
});

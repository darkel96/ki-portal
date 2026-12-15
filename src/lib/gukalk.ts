/**
 * GU-Kalkulation (Vorlage „GU-Kalk.“, ab Version 38.0) ohne KI lesen: die Eingaben, die der Vertrieb in den Reitern
 * „PM - BL“, „Automatisierung“, „Software“, „Visualisierung“ und „GU-Zukauf“ macht (in der kommentierten Vorlage mit
 * „123“ markiert). Daraus entstehen Arbeitspakete – Gewerk, Tätigkeit, Phase, Stunden bzw. Tage, Personen – für den
 * Terminplan.
 *
 * Abgestimmt mit der Fachseite (07.12.2026): Liefer- und Montagezeiten im GU-Zukauf sind Tage – Lieferzeiten
 * Kalendertage (die Lieferung läuft rund um die Uhr), Montagezeiten Arbeitstage. Steht „Wochen“ in der Zelle, zählt eine
 * Woche 7 bzw. 5 Tage. Installation und „Werkstatt inkl. Ausbildung IBN-Unterstützung auf Baustelle“ im Reiter
 * „Automatisierung“ sind mit 2 Personen vorbelegt, alles andere mit 1 Person zu 8 Stunden.
 *
 * Gelesen wird über Beschriftungen und Spaltenköpfe, nicht über feste Zelladressen: Kommen Blöcke dazu oder verschieben
 * sich Zeilen, findet der Leser sie trotzdem. Preise, Kostensätze und Zuschläge liest er nicht – sie stehen nicht im
 * Ergebnis und gehen nicht an die KI.
 *
 * Für die Sonderaufwände vor Ort (sonderaufwand.ts) liest er zusätzlich: Ort der Baustelle und Anreise in km aus „PM - BL“,
 * km/h, Übernachtung und Spesen für dieses Land aus „GD“, und je Gewerk in „Automatisierung“ die Zellen „Fahrzeit …“ und
 * „Sonderaufwand (Auslösung Install./IBN)“, in die die gerechneten Werte gehören (Stunden Spalte I, Auslösung Spalte N).
 *
 * Projektposten (Projektmanagement, CAD, SYSE, SIM, Baustellenleitung, Schulungen) kommen aus der Spalte „Stunden“ im
 * Reiter „Angebotskalk“ – dort rechnet Excel Eingabefelder, Korrekturen und Formeln von „PM - BL“ schon zusammen. Fehlt
 * die Spalte, gelten die Eingabefelder und Abschnittssummen in „PM - BL“. Alle übrigen Stunden werden anschließend
 * gegen „Angebotskalk“ abgeglichen (Stundenabgleich), damit keine Zeile still verloren geht.
 */

export type Blatt = { sheet: string; data: unknown[][] };

export const PHASEN = ["Projektleitung", "Baustellenleitung", "Engineering", "Werkstatt", "Lieferung", "Montage", "Installation", "Inbetriebnahme", "Dokumentation"] as const;
export type Phase = (typeof PHASEN)[number];

export type Arbeitspaket = {
  gewerk: string;
  vorgang: string;
  phase: Phase;
  /** Stunden (Eigenleistung); 0 bei Zukauf */
  stunden: number;
  /** Tage: Lieferzeit (Kalendertage), Montagezeit (Arbeitstage), Baustellenleitung (Arbeitstage vor Ort); sonst 0 */
  tage: number;
  /** Personen, die gleichzeitig am Paket arbeiten (Vorschlag, auf der Prüfseite änderbar) */
  personen: number;
  /** Fundstelle, z. B. „Automatisierung!I9“ */
  quelle: string;
  /** Nur vor Ort im Reiter „Automatisierung“: Zellen für Fahrzeit und Auslösung, Fahrzeit laut Kalkulation */
  ziel?: { fahrzeit?: string; fahrzeitKalk?: number; ausloesung?: string };
};

/** Ein Posten im Stundenabgleich: Stunden laut „Angebotskalk“ gegen die Stunden, die der Leser gefunden hat */
export type Abgleich = { posten: string; kalkulation: number; gelesen: number; hinweis: string; offen: boolean };

export type GuKalk = {
  art: "gu-kalk";
  version: string;
  kopf: { kunde: string; projekt: string; angebotsnummer: string; bearbeiter: string; datum: string };
  /** land: Ort der Baustelle („PM - BL“); kmh, uebernachtung, spesen: aus „GD“ für dieses Land (0 = nicht gefunden) */
  rahmen: { durchlauf_wochen: number; pm_stunden: number; cad_stunden: number; anreise_km: number; wochen_vor_ort: number; land: string; kmh: number; uebernachtung: number; spesen: number };
  arbeitspakete: Arbeitspaket[];
  /** Was gelesen, aber nicht eingeplant wurde (Fahrzeiten, Wochenend- und Nachtarbeit) und andere Hinweise */
  hinweise: string[];
  /** Stunden je Posten gegen „Angebotskalk“; leer ohne den Reiter */
  abgleich: Abgleich[];
  /** Eigenleistung gesamt: laut „Angebotskalk“ (0 = nicht gefunden) und gelesen (Arbeitspakete, Fahrzeiten, Wochenend- und Nachtarbeit) */
  stunden: { kalkulation: number; gelesen: number; werkstatt: number };
};

/** Gelesen, aber nicht eingeplant: Fahrzeiten, Wochenend- und Nachtarbeit */
type Nebenbei = { gewerk: string; rolle: string; art: "Fahrzeiten" | "Wochenendarbeiten" | "Wochenend- und Nachtarbeit"; stunden: number };

const BLAETTER = ["PM - BL", "Automatisierung", "GU-Zukauf"];

/** Ist das eine GU-Kalkulation? Erkannt an ihren Reitern. */
export const istGuKalk = (blaetter: Blatt[]) => BLAETTER.every((n) => blaetter.some((b) => b.sheet === n && Array.isArray(b.data)));

const text = (v: unknown): string => (v instanceof Date ? v.toISOString().slice(0, 10) : v == null ? "" : String(v).replace(/\s+/g, " ").trim());

/** Zahl aus einer Zelle: Zahl, „12,5“, „12 Wochen“; als Datum formatierte Zahlen (Excel-Serienwert) zurückrechnen. */
export function zahl(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (v instanceof Date) return Math.round((v.getTime() - Date.UTC(1899, 11, 30)) / 86_400_000);
  const m = /-?\d+(?:[.,]\d+)?/.exec(String(v ?? ""));
  return m ? Number(m[0].replace(",", ".")) : 0;
}

const spalte = (i: number) => { let s = ""; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const zelle = (blatt: string, r: number, c: number) => `${blatt}!${spalte(c)}${r + 1}`;

/** Wert rechts neben der ersten Beschriftung, die passt (erste nicht leere Zelle, höchstens 12 Spalten weiter) */
function rechtsVon(b: Blatt | undefined, muster: RegExp, bisZeile = 40): string {
  if (!b) return "";
  for (let r = 0; r < Math.min(bisZeile, b.data.length); r++) {
    const z = b.data[r] ?? [];
    for (let c = 0; c < z.length; c++) {
      if (!muster.test(text(z[c]))) continue;
      for (let d = c + 1; d < Math.min(z.length, c + 13); d++) if (text(z[d])) return text(z[d]);
      return "";
    }
  }
  return "";
}

function rolleZuPhase(rolle: string): Phase | null {
  const r = rolle.toLowerCase();
  if (/fahrzeit|reise/.test(r)) return null;
  if (/teilprojektleit|\btpl\b|it-pm|projektleit/.test(r)) return "Projektleitung";
  if (/ibn-unterst|inbetriebnahme|it-ibn|\bibn\b/.test(r)) return "Inbetriebnahme";
  if (/werkstatt/.test(r)) return "Werkstatt";
  if (/^installation|montage/.test(r)) return "Installation";
  if (/dokumentation|maschinensicherheit/.test(r)) return "Dokumentation";
  return "Engineering";
}

/** Zeile im Reiter „Angebotskalk“ mit Stunden: Leistung (Spalte B), Art (Spalte D, z. B. Wochenendarbeiten) */
type Posten = { label: string; art: string; stunden: number; quelle: string };

/** Alle Zeilen von „Angebotskalk“ mit einer Zahl in der Spalte „Stunden“, bis einschließlich der Summenzeile */
function angebotsPosten(b: Blatt | undefined): Posten[] {
  if (!b) return [];
  let sp = -1;
  for (let r = 0; r < Math.min(15, b.data.length) && sp < 0; r++) sp = (b.data[r] ?? []).findIndex((c) => /^stunden$|^hours$/i.test(text(c)));
  if (sp < 0) return [];
  const out: Posten[] = [];
  for (let r = 0; r < b.data.length; r++) {
    const z = b.data[r] ?? [], label = text(z[1]);
    if (!label || typeof z[sp] !== "number") continue;
    out.push({ label, art: text(z[3]), stunden: zahl(z[sp]), quelle: zelle(b.sheet, r, sp) });
    if (/^summe|^total/i.test(label)) break;
  }
  return out;
}
/** Normale Arbeitszeit: ohne Wochenendarbeit, Sonderaufwand, Material und Fremdleistung */
const normal = (p: Posten) => !/wochenend|weekend|sonderaufwand|material|fremdleistung|third party/i.test(p.art);

/**
 * Projektposten: Beschriftung in „Angebotskalk“; Ersatz in „PM - BL“ (Eingabefeld, dann Abschnittssumme in Spalte I).
 * Reihenfolge = Reihenfolge der Arbeitspakete.
 */
const PROJEKT: { muster: RegExp; ersatz: RegExp[]; vorgang: string; phase: Phase }[] = [
  { muster: /^CAD/i, ersatz: [/^cad \/ layout(ing)? - eingabe/i, /^cad \/ layout(ing)?$/i], vorgang: "CAD / Layout (technische Klärung)", phase: "Engineering" },
  { muster: /^PM - Projektleitung|^PM - Project manag/i, ersatz: [/^projektmanagement - eingabe/i, /^§(project|proejct|projekt) ?management/i], vorgang: "Projektmanagement", phase: "Projektleitung" },
  { muster: /^SYSE/i, ersatz: [], vorgang: "System Engineering (SYSE)", phase: "Engineering" },
  { muster: /^BL - Baustellenleitung|^BL - Site manag/i, ersatz: [/^§baustellenleitung|^§site manag/i], vorgang: "Baustellenleitung vor Ort", phase: "Baustellenleitung" },
  { muster: /^SIM - System Integration/i, ersatz: [/^§system integration/i], vorgang: "System Integration (SIM)", phase: "Inbetriebnahme" },
  { muster: /^zus\. Schulungen|^add\. training/i, ersatz: [], vorgang: "Schulungen, Produktionsbegleitung und Tests", phase: "Dokumentation" },
];
const istProjektPosten = (label: string) => PROJEKT.some((p) => p.muster.test(label));

function pmBl(b: Blatt | undefined, k: GuKalk, posten: Posten[]) {
  let wochen = 0, monate = 0, abschnitt = "";
  // Beschriftung → Summe in Spalte I; Abschnitte (Spalte A) mit „§“ davor, damit sie nicht mit Zeilen verwechselt werden
  const summen: { name: string; stunden: number; quelle: string }[] = [];
  b?.data.forEach((z, r) => {
    const a = text(z?.[0]), label = text(z?.[1]);
    if (a) { abschnitt = a; summen.push({ name: `§${a}`, stunden: zahl(z?.[8]), quelle: zelle(b.sheet, r, 8) }); }
    if (label) summen.push({ name: label, stunden: zahl(z?.[8]), quelle: zelle(b.sheet, r, 8) });
    // Manche Beschriftungen stehen mehrfach (z. B. „Anzahl Wochen vor Ort“ bei Baustellenleitung und SIM): der erste Wert zählt
    if (/projektdurchlaufzeit|lead time/i.test(label)) {
      if (/woche|week/i.test(text(z?.[5]))) wochen = wochen || zahl(z?.[7]);
      else if (/monat|month/i.test(text(z?.[5]))) monate = monate || zahl(z?.[7]);
    } else if (/^anreise/i.test(label)) k.rahmen.anreise_km = k.rahmen.anreise_km || zahl(z?.[8]);
    else if (/wochen vor ort|weeks on site/i.test(label) && !/system integration|sim\b/i.test(abschnitt)) k.rahmen.wochen_vor_ort = k.rahmen.wochen_vor_ort || zahl(z?.[7]);
  });
  // Englische Vorlage oder geänderte Beschriftung: auf die Zellen der Version 38.0 zurückfallen
  if (b && !wochen && !monate) { wochen = zahl(b.data[6]?.[7]); monate = zahl(b.data[7]?.[7]); }
  k.rahmen.durchlauf_wochen = wochen || Math.round(monate * 4.33);
  for (const p of PROJEKT) {
    const ak = posten.find((x) => p.muster.test(x.label) && normal(x));
    const ersatz = p.ersatz.map((m) => summen.find((x) => m.test(x.name) && x.stunden > 0)).find(Boolean);
    const q = ak && (ak.stunden > 0 || !ersatz) ? ak : ersatz;
    const stunden = q?.stunden ?? 0;
    if (p.phase === "Projektleitung") k.rahmen.pm_stunden = stunden;
    if (p.vorgang.startsWith("CAD")) k.rahmen.cad_stunden = stunden;
    if (stunden > 0) k.arbeitspakete.push({ gewerk: "Projekt", vorgang: p.vorgang, phase: p.phase, stunden, tage: p.phase === "Baustellenleitung" ? k.rahmen.wochen_vor_ort * 5 : 0, personen: 1, quelle: q!.quelle });
  }
}

/** Wochenendarbeit vor Ort (Installation, Inbetriebnahme) wird ein eigener Vorgang mit diesem Zusatz: Samstag und Sonntag vor Ort */
export const WOCHENENDE = " – Wochenende";
const ohneWe = (v: string) => (v.endsWith(WOCHENENDE) ? v.slice(0, -WOCHENENDE.length) : v);
const istWe = (v: string) => v.endsWith(WOCHENENDE);

/** Arbeiten vor Ort, die die Fachseite mit zwei Personen plant (Reiter „Automatisierung“) */
const ZU_ZWEIT = /^installation|ibn-unterst/i;

function automatisierung(b: Blatt | undefined, k: GuKalk, nebenbei: Nebenbei[]) {
  if (!b) return;
  let gewerk = "";
  // Je Gewerk: Zeilen „Fahrzeit <Rolle>“ und „Sonderaufwand (Auslösung Install./IBN)“ – Ziel der Sonderaufwände
  const ziele = new Map<string, { fahrzeit: Map<string, { zelle: string; stunden: number }>; install?: string; ibn?: string }>();
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  b.data.forEach((z, r) => {
    if (text(z?.[7]) === "Zuschlagssatz") {
      const name = text(z?.[3]);
      gewerk = name && !/^dokumentenname$/i.test(name) ? name.split(" / ")[0].trim() : "";   // ohne englische Übersetzung
      const zusatz = text(b.data[r + 1]?.[4]);
      if (gewerk && zusatz) gewerk = `${gewerk} – ${zusatz}`;
      return;
    }
    if (!gewerk) return;
    const g = `AUT ${gewerk}`;
    if (!ziele.has(g)) ziele.set(g, { fahrzeit: new Map() });
    if (text(z?.[7]) === "Sonderaufwand") {
      const s = text(z?.[3]);
      // Betrag in Spalte N „Einzelkosten“ – der Hub liest ihn nicht, er nennt nur die Zelle
      if (/auslösung install/i.test(s)) ziele.get(g)!.install = zelle(b.sheet, r, 13);
      else if (/auslösung ibn/i.test(s)) ziele.get(g)!.ibn = zelle(b.sheet, r, 13);
      return;
    }
    if (text(z?.[7]) !== "Lohn") return;
    const rolle = text(z?.[3]);
    const stunden = zahl(z?.[8]);
    // Fahrzeit je Rolle, getrennt für Werktage und Wochenende (Schlüssel mit „|we“)
    if (/^fahrzeit /i.test(rolle)) ziele.get(g)!.fahrzeit.set(norm(rolle.replace(/^fahrzeit /i, "")) + (text(z?.[4]) ? "|we" : ""), { zelle: zelle(b.sheet, r, 8), stunden });
    if (stunden <= 0 || /^summe/i.test(rolle)) return;
    const phase = rolleZuPhase(rolle);
    const we = text(z?.[4]);
    const vorOrt = phase === "Installation" || phase === "Inbetriebnahme";
    // Wochenendarbeit vor Ort wird geplant (Samstag und Sonntag), im Haus bleibt sie Hinweis
    if (!phase || (we && !vorOrt)) { nebenbei.push({ gewerk: `AUT ${gewerk}`, rolle, art: !phase ? "Fahrzeiten" : "Wochenendarbeiten", stunden }); return; }
    k.arbeitspakete.push({ gewerk: `AUT ${gewerk}`, vorgang: we ? rolle + WOCHENENDE : rolle, phase, stunden, tage: 0, personen: ZU_ZWEIT.test(rolle) ? 2 : 1, quelle: zelle(b.sheet, r, 8) });
  });
  for (const p of k.arbeitspakete) {
    const zi = ziele.get(p.gewerk);
    if (!zi || (p.phase !== "Installation" && p.phase !== "Inbetriebnahme")) continue;
    // Eigene Fahrzeitzeile (Werktag bzw. Wochenende); gibt es den anderen Vorgang nicht, gehört dessen Fahrzeit auch hierher –
    // z. B. Inbetriebnahme nur am Wochenende, Fahrzeit in der Werktagszeile
    const we = istWe(p.vorgang), rolle = norm(ohneWe(p.vorgang));
    const eigen = zi.fahrzeit.get(rolle + (we ? "|we" : "")), fremd = zi.fahrzeit.get(rolle + (we ? "" : "|we"));
    const anderer = k.arbeitspakete.some((q) => q !== p && q.gewerk === p.gewerk && istWe(q.vorgang) !== we && norm(ohneWe(q.vorgang)) === rolle);
    const mit = !anderer && (fremd?.stunden ?? 0) > 0 ? fremd : undefined;
    const f = (eigen?.stunden ?? 0) > 0 || !mit ? eigen ?? mit : mit;
    p.ziel = { fahrzeit: f?.zelle, fahrzeitKalk: eigen || mit ? (eigen?.stunden ?? 0) + (mit?.stunden ?? 0) : undefined, ausloesung: p.phase === "Installation" ? zi.install : zi.ibn };
  }
}

/** Software und Visualisierung: Blöcke „Kalkulation n“, Stunden in einer Spalte mit Kopf „Stunden“ */
function kalkulationen(b: Blatt | undefined, k: GuKalk, nebenbei: Nebenbei[], praefix: string) {
  if (!b) return;
  let sp = -1;
  for (let r = 0; r < Math.min(10, b.data.length) && sp < 0; r++) sp = (b.data[r] ?? []).findIndex((c) => /^stunden$|^hours$/i.test(text(c)));
  if (sp < 0) return;
  let block = "";
  b.data.forEach((z, r) => {
    const a = text(z?.[0]);
    // Ab der Zusammenfassung stehen nur noch Summen der Kalkulationen
    if (/^(zusammenfassung|summary)/i.test(a)) { block = ""; return; }
    if (/^(kalkulation|calculation) \d+/i.test(a)) {
      const name = text(b.data[r + 1]?.[1]);
      block = `${praefix} ${a}${name && !/dokumentenname/i.test(name) ? ` – ${name}` : ""}`;
      return;
    }
    if (!block) return;
    const stunden = zahl(z?.[sp]);
    if (stunden <= 0 || /^∑|^summe|^gesamt|^total/i.test(a)) return;
    const art = text(z?.[1]);
    const zeit = `${text(z?.[2])} ${art}`;
    const rolle = [a, art && !/normalarbeitszeit|wochenendarbeiten/i.test(art) ? art : ""].filter(Boolean).join(" ");
    const phase = rolleZuPhase(a);
    const nacht = /night|nacht/i.test(zeit), we = /wochenende|\bwe\b/i.test(zeit);
    // Wochenendarbeit vor Ort wird geplant (Samstag und Sonntag); Nachtarbeit und Wochenendarbeit im Haus bleiben Hinweis
    if (!phase || nacht || (we && phase !== "Installation" && phase !== "Inbetriebnahme")) {
      nebenbei.push({ gewerk: block, rolle, art: !phase ? "Fahrzeiten" : "Wochenend- und Nachtarbeit", stunden });
      return;
    }
    k.arbeitspakete.push({ gewerk: block, vorgang: we ? rolle + WOCHENENDE : rolle, phase, stunden, tage: 0, personen: 1, quelle: zelle(b.sheet, r, sp) });
  });
}

/** Tage aus einer Zelle im GU-Zukauf; mit „Wochen“ im Text zählt eine Woche `jeWoche` Tage */
export const tageAus = (v: unknown, jeWoche: number) => (/woche|week|wo|kw/i.test(text(v)) ? zahl(v) * jeWoche : zahl(v));

function guZukauf(b: Blatt | undefined, k: GuKalk) {
  if (!b) return;
  let abschnitt = "", lief = -1, mont = -1;
  b.data.forEach((z, r) => {
    const a = text(z?.[0]);
    if (a && a === text(z?.[23]) && !/^lieferumfang/i.test(a)) { abschnitt = a; lief = mont = -1; return; }
    if (/^lieferumfang/i.test(a)) {
      lief = (z ?? []).findIndex((c) => /^lieferzeit|^delivery time/i.test(text(c)));
      mont = (z ?? []).findIndex((c) => /^montagezeit|^assembly time|^installation time/i.test(text(c)));
      return;
    }
    if (!abschnitt || (lief < 0 && mont < 0)) return;
    // Als Datum formatierte Werte sind Reste in der Vorlage (Fördertechnik), keine Zeiten
    const wert = (i: number, jeWoche: number) => (i < 0 || z?.[i] instanceof Date ? 0 : tageAus(z?.[i], jeWoche));
    const l = wert(lief, 7), m = wert(mont, 5);
    const lieferant = text(z?.[2]);
    if ((l <= 0 && m <= 0) || (!a && !lieferant)) return;
    const was = a || lieferant || `Zeile ${r + 1}`;
    const name = lieferant && a ? `${a} (${lieferant})` : was;
    if (l > 0) k.arbeitspakete.push({ gewerk: `Zukauf ${abschnitt}`, vorgang: `Lieferung ${name}`, phase: "Lieferung", stunden: 0, tage: l, personen: 1, quelle: zelle(b.sheet, r, lief) });
    if (m > 0) k.arbeitspakete.push({ gewerk: `Zukauf ${abschnitt}`, vorgang: `Montage ${name}`, phase: "Montage", stunden: 0, tage: m, personen: 1, quelle: zelle(b.sheet, r, mont) });
  });
}

/**
 * Posten in „Angebotskalk“, die anders heißen als die Zeilen der Gewerk-Reiter (Software, Visualisierung). Alle übrigen
 * Posten werden über die gleiche Beschriftung in „Automatisierung“ gefunden.
 */
const ANDERS: [RegExp, (gewerk: string, vorgang: string) => boolean][] = [
  [/^visualisierung - software$/i, (g, v) => /^visualisierung/i.test(g) && !/inbetriebnahme|\bibn\b|fahrzeit/i.test(v)],
  [/^visualisierung - inbetriebnahme$/i, (g, v) => /^visualisierung/i.test(g) && /inbetriebnahme|\bibn\b|fahrzeit/i.test(v)],
  [/^IT- ?AV/i, (g, v) => /^IT-Software/i.test(g) && /^IT-(PM|AV)\b/i.test(v)],
  [/^IT- ?Software - Emulation/i, (g, v) => /^IT-Software/i.test(g) && /emulation/i.test(v)],
  [/^IT- ?Software$/i, (g, v) => /^IT-Software/i.test(g) && /^IT-SW\b/i.test(v) && !/emulation/i.test(v)],
  [/^IT- ?Projekt-IT/i, (g, v) => /^IT-Software/i.test(g) && /projekt-it/i.test(v)],
  [/^IT- ?Inbetriebnahme$/i, (g, v) => /^IT-Software/i.test(g) && /^IT-IBN\b/i.test(v)],
];
const gleich = (a: string, b: string) => a.toLowerCase().replace(/\s+/g, " ").trim() === b.toLowerCase().replace(/\s+/g, " ").trim();
const AZUBI = "Die Kalkulation rechnet Ausbildungsstunden mit dem Azubi-Faktor um; im Plan zählen die eingetragenen Stunden.";

function abgleichen(k: GuKalk, posten: Posten[], nebenbei: Nebenbei[]) {
  const alle = [...k.arbeitspakete.map((p) => ({ g: p.gewerk, v: p.vorgang, h: p.stunden })),
    ...nebenbei.filter((n) => n.art === "Fahrzeiten").map((n) => ({ g: n.gewerk, v: n.rolle, h: n.stunden }))];
  const zeilen = new Map<string, Abgleich>();
  for (const p of posten) {
    if (!normal(p) || istProjektPosten(p.label) || /^summe|^total/i.test(p.label)) continue;
    // Die Kalkulation teilt die Werkstatt in „mit“ und „ohne Ausbildung“, die Eingabe hat eine Zeile
    const werkstatt = /^werkstatt (- )?(ohne )?ausbildung$/i.test(p.label);
    const name = werkstatt ? "Werkstatt" : p.label;
    const anders = ANDERS.find(([m]) => m.test(p.label));
    const passt = anders ? anders[1] : werkstatt ? (g: string, v: string) => g.startsWith("AUT ") && /^werkstatt/i.test(v) && !/ibn/i.test(v)
      : (g: string, v: string) => g.startsWith("AUT ") && gleich(v, p.label);
    const z = zeilen.get(name) ?? { posten: name, kalkulation: 0, gelesen: alle.filter((x) => passt(x.g, x.v)).reduce((s, x) => s + x.h, 0), hinweis: "", offen: false };
    z.kalkulation += p.stunden;
    zeilen.set(name, z);
  }
  for (const z of zeilen.values()) {
    if (!z.kalkulation && !z.gelesen) continue;
    if (Math.abs(z.kalkulation - z.gelesen) >= 0.5) {
      if (/werkstatt/i.test(z.posten)) z.hinweis = AZUBI;
      else { z.offen = true; z.hinweis = z.gelesen ? "Abweichung – bitte in der Kalkulation prüfen." : "In den Gewerk-Reitern nicht gefunden – bitte prüfen."; }
    }
    k.abgleich.push(z);
  }
  const summe = posten.find((x) => /^summe|^total/i.test(x.label));
  k.stunden = {
    kalkulation: summe?.stunden ?? 0,
    gelesen: k.arbeitspakete.reduce((s, p) => s + p.stunden, 0) + nebenbei.reduce((s, n) => s + n.stunden, 0),
    werkstatt: k.abgleich.filter((a) => !a.offen && a.hinweis).reduce((s, a) => s + a.kalkulation - a.gelesen, 0),
  };
}

export function guKalkLesen(blaetter: Blatt[]): GuKalk {
  const b = (n: string) => blaetter.find((x) => x.sheet === n && Array.isArray(x.data));
  const angebot = b("Angebotskalk");
  const k: GuKalk = {
    art: "gu-kalk",
    version: rechtsVon(angebot, /^version:?$/i, 3),
    kopf: {
      kunde: rechtsVon(angebot, /^kunde:?$|^customer:?$/i, 12),
      projekt: rechtsVon(angebot, /^angebotsvariante:?$|^projekt:?$|^project:?$/i, 12),
      angebotsnummer: rechtsVon(angebot, /^angebotsnummer:?$|^offer number:?$/i, 12),
      bearbeiter: rechtsVon(angebot, /^projektant:?$|^vertriebsmitarbeiter:?$/i, 12),
      datum: rechtsVon(angebot, /^datum:?$|^date:?$/i, 6),
    },
    rahmen: { durchlauf_wochen: 0, pm_stunden: 0, cad_stunden: 0, anreise_km: 0, wochen_vor_ort: 0, land: "", kmh: 0, uebernachtung: 0, spesen: 0 },
    arbeitspakete: [],
    hinweise: [],
    abgleich: [],
    stunden: { kalkulation: 0, gelesen: 0, werkstatt: 0 },
  };
  const nebenbei: Nebenbei[] = [];
  const posten = angebotsPosten(angebot);
  pmBl(b("PM - BL"), k, posten);
  // Reise: Land aus „PM - BL“, km/h und die Sätze für dieses Land aus „GD“ (dort per SVERWEIS aus der Länderliste)
  const gd = b("GD");
  k.rahmen.land = rechtsVon(b("PM - BL"), /^ort der baustelle:?$|^site location:?$/i, 12);
  k.rahmen.kmh = zahl(rechtsVon(gd, /^km\/h pkw$|^km\/h car$/i, 60));
  k.rahmen.uebernachtung = zahl(rechtsVon(gd, /^übernachtung$|^overnight stay$/i, 60));
  k.rahmen.spesen = zahl(rechtsVon(gd, /^spesen$|^charges\/meal allowance$/i, 60));
  automatisierung(b("Automatisierung"), k, nebenbei);
  kalkulationen(b("Software"), k, nebenbei, "IT-Software");
  kalkulationen(b("Visualisierung"), k, nebenbei, "Visualisierung");
  guZukauf(b("GU-Zukauf"), k);
  const gruppen = new Map<string, number>();
  for (const n of nebenbei) { const was = `${n.gewerk.replace(/^AUT /, "")}: ${n.art}`; gruppen.set(was, (gruppen.get(was) ?? 0) + n.stunden); }
  for (const [was, std] of gruppen) k.hinweise.push(`${was}: ${std} h – nicht im Terminplan (laufen neben der Arbeitszeit bzw. sind Reisezeit)`);
  abgleichen(k, posten, nebenbei);
  return k;
}

const zf = (n: number) => n.toLocaleString("de-DE", { maximumFractionDigits: 1 });

/** Abweichung der Summen, die kein bekannter Grund (Azubi-Faktor der Werkstatt) erklärt */
const rest = (k: Pick<GuKalk, "stunden">) => k.stunden.kalkulation - k.stunden.gelesen - k.stunden.werkstatt;

/** Stundenabgleich als Markdown-Tabelle – unter dem internen Terminplan */
export function stundenabgleich(k: Pick<GuKalk, "abgleich" | "stunden">): string {
  if (!k.abgleich.length && !k.stunden.kalkulation) return "";
  const diff = (a: number, b: number) => `${b > a ? "+" : "−"}${zf(Math.abs(b - a))} h`;
  const gesamt = !k.stunden.kalkulation ? [] : [`| **Eigenleistung gesamt** | **${zf(k.stunden.kalkulation)}** | **${zf(k.stunden.gelesen)}** | ${
    Math.abs(k.stunden.kalkulation - k.stunden.gelesen) < 0.5 ? "✓" : Math.abs(rest(k)) < 0.5 ? `${diff(k.stunden.kalkulation, k.stunden.gelesen)} – nur der Azubi-Faktor der Werkstatt`
      : `${diff(k.stunden.kalkulation, k.stunden.gelesen)} – davon ${zf(Math.abs(rest(k)))} h ohne bekannten Grund, bitte prüfen`} |`];
  return ["**Stundenabgleich mit der Kalkulation** (Reiter „Angebotskalk“; Projektposten wie Projektmanagement und Baustellenleitung stammen von dort)", "",
    "| Posten | Kalkulation (h) | gelesen (h) | Ergebnis |", "| --- | ---: | ---: | --- |",
    ...k.abgleich.map((a) => `| ${a.posten.replace(/\|/g, "/")} | ${zf(a.kalkulation)} | ${zf(a.gelesen)} | ${a.hinweis ? `${diff(a.kalkulation, a.gelesen)} – ${a.hinweis}` : "✓"} |`),
    ...gesamt, "", "Gesamt einschließlich Fahrzeiten, Wochenend- und Nachtarbeit; die stehen nicht im Terminplan."].join("\n");
}

/** Kurzer Hinweis für die Tabelle auf der Prüfseite; klaeren, wenn Stunden ohne bekannten Grund fehlen */
export function abgleichKurz(k: Pick<GuKalk, "abgleich" | "stunden">): { hinweis: string; klaeren: boolean } {
  const offen = k.abgleich.filter((a) => a.offen);
  if (!k.stunden.kalkulation && !offen.length) return { hinweis: "", klaeren: false };
  const teile = [k.stunden.kalkulation ? `Eigenleistung laut Kalkulation ${zf(k.stunden.kalkulation)} h, gelesen ${zf(k.stunden.gelesen)} h (mit Fahrzeiten und Wochenendarbeit).` : ""];
  if (Math.abs(k.stunden.werkstatt) >= 0.5) teile.push(`${zf(Math.abs(k.stunden.werkstatt))} h Unterschied in der Werkstatt durch den Azubi-Faktor der Kalkulation.`);
  if (offen.length) teile.push(`Bitte prüfen: ${offen.map((a) => `${a.posten} (Kalkulation ${zf(a.kalkulation)} h, gelesen ${zf(a.gelesen)} h)`).join("; ")}.`);
  else if (k.stunden.kalkulation && Math.abs(rest(k)) >= 0.5) teile.push(`${zf(Math.abs(rest(k)))} h ohne bekannten Grund – bitte prüfen.`);
  else teile.push("Alle Posten stimmen.");
  teile.push("Einzelheiten unter dem internen Terminplan.");
  return { hinweis: teile.filter(Boolean).join(" ").slice(0, 500), klaeren: offen.length > 0 || (k.stunden.kalkulation > 0 && Math.abs(rest(k)) >= 0.5) };
}

/** Kurzfassung als Text – für KI-Schritte und die Dateianzeige; ohne Preise */
export function guKalkText(k: GuKalk): string {
  const z = [
    `GU-Kalkulation ${k.version}`.trim(),
    `Kunde: ${k.kopf.kunde || "–"} · Projekt: ${k.kopf.projekt || "–"} · Angebotsnummer: ${k.kopf.angebotsnummer || "–"} · Bearbeiter: ${k.kopf.bearbeiter || "–"}`,
    `Projektdurchlaufzeit: ${k.rahmen.durchlauf_wochen || "–"} Wochen · Wochen vor Ort: ${k.rahmen.wochen_vor_ort || "–"} · Ort der Baustelle: ${k.rahmen.land || "–"} · Anreise: ${k.rahmen.anreise_km || "–"} km`,
    "",
    "| Gewerk | Vorgang | Phase | Stunden | Tage | Personen | Quelle |",
    "| --- | --- | --- | ---: | ---: | ---: | --- |",
    ...k.arbeitspakete.map((p) => `| ${p.gewerk} | ${p.vorgang} | ${p.phase} | ${p.stunden || ""} | ${p.tage || ""} | ${p.personen} | ${p.quelle} |`),
  ];
  if (k.hinweise.length) z.push("", "Hinweise:", ...k.hinweise.map((h) => `- ${h}`));
  const ab = stundenabgleich(k);
  if (ab) z.push("", ab);
  return z.join("\n");
}

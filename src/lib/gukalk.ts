/**
 * GU-Kalkulation (Vorlage „GU-Kalk.“, ab Version 38.0) ohne KI lesen: die Eingaben, die der Vertrieb in den Reitern
 * „PM - BL“, „Automatisierung“, „Software“, „Visualisierung“ und „GU-Zukauf“ macht (in der kommentierten Vorlage mit
 * „123“ markiert). Daraus entstehen Arbeitspakete – Gewerk, Tätigkeit, Phase, Stunden bzw. Wochen – für den Terminplan.
 *
 * Gelesen wird über Beschriftungen und Spaltenköpfe, nicht über feste Zelladressen: Kommen Blöcke dazu oder verschieben
 * sich Zeilen, findet der Leser sie trotzdem. Preise, Kostensätze und Zuschläge liest er nicht – sie stehen nicht im
 * Ergebnis und gehen nicht an die KI.
 */

export type Blatt = { sheet: string; data: unknown[][] };

export const PHASEN = ["Projektleitung", "Engineering", "Werkstatt", "Lieferung", "Montage", "Installation", "Inbetriebnahme", "Dokumentation"] as const;
export type Phase = (typeof PHASEN)[number];

export type Arbeitspaket = {
  gewerk: string;
  vorgang: string;
  phase: Phase;
  /** Stunden (Eigenleistung); 0 bei Zukauf */
  stunden: number;
  /** Wochen (Liefer- und Montagezeiten im GU-Zukauf); 0 bei Eigenleistung */
  wochen: number;
  /** Fundstelle, z. B. „Automatisierung!I9“ */
  quelle: string;
};

export type GuKalk = {
  art: "gu-kalk";
  version: string;
  kopf: { kunde: string; projekt: string; angebotsnummer: string; bearbeiter: string; datum: string };
  rahmen: { durchlauf_wochen: number; pm_stunden: number; cad_stunden: number; anreise_km: number; wochen_vor_ort: number };
  arbeitspakete: Arbeitspaket[];
  /** Was gelesen, aber nicht eingeplant wurde (Fahrzeiten, Wochenend- und Nachtarbeit) und andere Hinweise */
  hinweise: string[];
};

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

function pmBl(b: Blatt | undefined, k: GuKalk) {
  if (!b) return;
  const fest = (r: number, c: number) => zahl(b.data[r]?.[c]);
  let wochen = 0, monate = 0;
  b.data.forEach((z) => {
    const label = text(z?.[1]);
    if (/projektdurchlaufzeit|lead time/i.test(label)) {
      if (/woche|week/i.test(text(z?.[5]))) wochen = zahl(z?.[7]); else if (/monat|month/i.test(text(z?.[5]))) monate = zahl(z?.[7]);
    } else if (/^projektmanagement - eingabe/i.test(label)) k.rahmen.pm_stunden = zahl(z?.[8]);
    else if (/^cad \/ layout.*eingabe/i.test(label)) k.rahmen.cad_stunden = zahl(z?.[8]);
    else if (/^anreise/i.test(label) && !k.rahmen.anreise_km) k.rahmen.anreise_km = zahl(z?.[8]);
    else if (/wochen vor ort|weeks on site/i.test(label)) k.rahmen.wochen_vor_ort = zahl(z?.[7]);
  });
  // Englische Vorlage oder geänderte Beschriftung: auf die Zellen der Version 38.0 zurückfallen
  if (!wochen && !monate) { wochen = fest(6, 7); monate = fest(7, 7); }
  k.rahmen.durchlauf_wochen = wochen || Math.round(monate * 4.33);
  if (!k.rahmen.pm_stunden) k.rahmen.pm_stunden = fest(9, 8);
  if (!k.rahmen.cad_stunden) k.rahmen.cad_stunden = fest(15, 8);
  if (k.rahmen.cad_stunden > 0) k.arbeitspakete.push({ gewerk: "Projekt", vorgang: "CAD / Layout (technische Klärung)", phase: "Engineering", stunden: k.rahmen.cad_stunden, wochen: 0, quelle: "PM - BL!I16" });
  if (k.rahmen.pm_stunden > 0) k.arbeitspakete.push({ gewerk: "Projekt", vorgang: "Projektmanagement", phase: "Projektleitung", stunden: k.rahmen.pm_stunden, wochen: 0, quelle: "PM - BL!I10" });
}

function automatisierung(b: Blatt | undefined, k: GuKalk, nebenbei: Map<string, number>) {
  if (!b) return;
  let gewerk = "";
  b.data.forEach((z, r) => {
    if (text(z?.[7]) === "Zuschlagssatz") {
      const name = text(z?.[3]);
      gewerk = name && !/^dokumentenname$/i.test(name) ? name.split(" / ")[0].trim() : "";   // ohne englische Übersetzung
      const zusatz = text(b.data[r + 1]?.[4]);
      if (gewerk && zusatz) gewerk = `${gewerk} – ${zusatz}`;
      return;
    }
    if (!gewerk || text(z?.[7]) !== "Lohn") return;
    const rolle = text(z?.[3]);
    const stunden = zahl(z?.[8]);
    if (stunden <= 0 || /^summe/i.test(rolle)) return;
    const phase = rolleZuPhase(rolle);
    const we = text(z?.[4]);
    if (!phase || we) { const art = !phase ? "Fahrzeiten" : "Wochenendarbeiten"; nebenbei.set(`${gewerk}: ${art}`, (nebenbei.get(`${gewerk}: ${art}`) ?? 0) + stunden); return; }
    k.arbeitspakete.push({ gewerk: `AUT ${gewerk}`, vorgang: rolle, phase, stunden, wochen: 0, quelle: zelle(b.sheet, r, 8) });
  });
}

/** Software und Visualisierung: Blöcke „Kalkulation n“, Stunden in einer Spalte mit Kopf „Stunden“ */
function kalkulationen(b: Blatt | undefined, k: GuKalk, nebenbei: Map<string, number>, praefix: string) {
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
    if (!phase || /wochenende|\bwe\b|night|nacht/i.test(zeit)) {
      const was = !phase ? "Fahrzeiten" : "Wochenend- und Nachtarbeit";
      nebenbei.set(`${block}: ${was}`, (nebenbei.get(`${block}: ${was}`) ?? 0) + stunden);
      return;
    }
    k.arbeitspakete.push({ gewerk: block, vorgang: rolle, phase, stunden, wochen: 0, quelle: zelle(b.sheet, r, sp) });
  });
}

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
    // Als Datum formatierte Werte sind Reste in der Vorlage (Fördertechnik), keine Wochen
    const wert = (i: number) => (i < 0 || z?.[i] instanceof Date ? 0 : zahl(z?.[i]));
    const l = wert(lief), m = wert(mont);
    const lieferant = text(z?.[2]);
    if ((l <= 0 && m <= 0) || (!a && !lieferant)) return;
    const was = a || lieferant || `Zeile ${r + 1}`;
    const name = lieferant && a ? `${a} (${lieferant})` : was;
    if (l > 0) k.arbeitspakete.push({ gewerk: `Zukauf ${abschnitt}`, vorgang: `Lieferung ${name}`, phase: "Lieferung", stunden: 0, wochen: l, quelle: zelle(b.sheet, r, lief) });
    if (m > 0) k.arbeitspakete.push({ gewerk: `Zukauf ${abschnitt}`, vorgang: `Montage ${name}`, phase: "Montage", stunden: 0, wochen: m, quelle: zelle(b.sheet, r, mont) });
  });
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
    rahmen: { durchlauf_wochen: 0, pm_stunden: 0, cad_stunden: 0, anreise_km: 0, wochen_vor_ort: 0 },
    arbeitspakete: [],
    hinweise: [],
  };
  const nebenbei = new Map<string, number>();
  pmBl(b("PM - BL"), k);
  automatisierung(b("Automatisierung"), k, nebenbei);
  kalkulationen(b("Software"), k, nebenbei, "IT-Software");
  kalkulationen(b("Visualisierung"), k, nebenbei, "Visualisierung");
  guZukauf(b("GU-Zukauf"), k);
  for (const [was, std] of nebenbei) k.hinweise.push(`${was}: ${std} h – nicht im Terminplan (laufen neben der Arbeitszeit bzw. sind Reisezeit)`);
  if (!k.arbeitspakete.some((p) => p.phase !== "Projektleitung")) k.hinweise.push("In der Kalkulation sind keine Stunden oder Liefer-/Montagezeiten eingetragen.");
  return k;
}

/** Kurzfassung als Text – für KI-Schritte und die Dateianzeige; ohne Preise */
export function guKalkText(k: GuKalk): string {
  const z = [
    `GU-Kalkulation ${k.version}`.trim(),
    `Kunde: ${k.kopf.kunde || "–"} · Projekt: ${k.kopf.projekt || "–"} · Angebotsnummer: ${k.kopf.angebotsnummer || "–"} · Bearbeiter: ${k.kopf.bearbeiter || "–"}`,
    `Projektdurchlaufzeit: ${k.rahmen.durchlauf_wochen || "–"} Wochen · Wochen vor Ort: ${k.rahmen.wochen_vor_ort || "–"} · Anreise: ${k.rahmen.anreise_km || "–"} km`,
    "",
    "| Gewerk | Vorgang | Phase | Stunden | Wochen | Quelle |",
    "| --- | --- | --- | ---: | ---: | --- |",
    ...k.arbeitspakete.map((p) => `| ${p.gewerk} | ${p.vorgang} | ${p.phase} | ${p.stunden || ""} | ${p.wochen || ""} | ${p.quelle} |`),
  ];
  if (k.hinweise.length) z.push("", "Hinweise:", ...k.hinweise.map((h) => `- ${h}`));
  return z.join("\n");
}

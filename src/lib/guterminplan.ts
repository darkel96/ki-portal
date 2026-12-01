/**
 * Terminplan aus den Arbeitspaketen einer GU-Kalkulation – gerechnet, nicht von der KI geschätzt. Ergebnis ist
 * Markdown: ein Gantt-Diagramm (Mermaid) und die Vorgangstabelle, die der MS-Project-Export liest (msproject.ts).
 *
 * Annahmen (stehen auch unter dem Plan und lassen sich auf der Prüfseite ändern):
 * - Arbeitstage Montag bis Freitag, keine Feiertage; Stunden ÷ (Stunden je Tag × Personen), aufgerundet, mindestens 1 Tag.
 * - Liefer- und Montagezeiten im GU-Zukauf sind Wochen (× 5 Arbeitstage).
 * - Reihenfolge: Engineering ab Projektstart parallel → Werkstatt nach der Elektrokonstruktion des Gewerks;
 *   Lieferung Zukauf nach der technischen Klärung (CAD/Layout) → Montage Zukauf → Installation nach Werkstatt und
 *   allen Zukauf-Montagen → Inbetriebnahme nach der Installation des Gewerks (IT und Visualisierung nach allen
 *   Installationen) → Dokumentation → Meilenstein Übergabe. Projektleitung läuft vom Start bis zur Übergabe mit,
 *   die Baustellenleitung von der ersten Arbeit vor Ort (Montage, Installation, Inbetriebnahme) bis zur Übergabe.
 */
import { PHASEN, type Phase } from "./gukalk";

export type Paket = { gewerk: string; vorgang: string; phase: Phase; stunden: number; wochen: number; personen: number };
export type PlanVorgang = { nr: number; name: string; gewerk: string; phase: Phase | "Meilenstein"; anfang: string; ende: string; dauer: number; vorgaenger: number[] };
export type Einstellungen = { projektstart: string; stundenProTag: number };

const TAG = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const istWerktag = (t: number) => { const d = new Date(t).getUTCDay(); return d !== 0 && d !== 6; };
/** Nächster Werktag ab t (t selbst, wenn es einer ist) */
const werktagAb = (t: number) => { while (!istWerktag(t)) t += TAG; return t; };
/** Letzter Tag eines Vorgangs, der an t beginnt und n Werktage dauert */
const endeNach = (t: number, n: number) => { let rest = Math.max(1, n) - 1; while (rest > 0) { t += TAG; if (istWerktag(t)) rest--; } return t; };
const naechster = (t: number) => werktagAb(t + TAG);
const werktage = (a: number, b: number) => { let n = 0; for (let t = a; t <= b; t += TAG) if (istWerktag(t)) n++; return n; };

function startDatum(s: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s) ?? /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(s);
  let t: number;
  if (m && m[1].length === 4) t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  else if (m) t = Date.UTC(+m[3], +m[2] - 1, +m[1]);
  else { const h = new Date(); t = Date.UTC(h.getFullYear(), h.getMonth(), h.getDate()) + 7 * TAG; }
  return werktagAb(t);
}

export const dauerTage = (p: Paket, stundenProTag: number) =>
  p.wochen > 0 ? Math.ceil(p.wochen * 5) : Math.max(1, Math.ceil(p.stunden / (Math.max(1, stundenProTag) * Math.max(1, p.personen || 1))));

/** Interner Plan: ein Vorgang je Arbeitspaket, gruppiert nach Gewerk */
export function planen(pakete: Paket[], e: Einstellungen): PlanVorgang[] {
  const t0 = startDatum(e.projektstart);
  const std = e.stundenProTag > 0 ? e.stundenProTag : 8;
  const arbeit = pakete.filter((p) => (p.stunden > 0 || p.wochen > 0) && PHASEN.includes(p.phase));
  const plan: (PlanVorgang & { t1: number; t2: number })[] = [];
  const termine = new Map<Paket, { nr: number; t2: number }>();
  const setze = (p: Paket, nachher: Paket[], startFrueh = t0) => {
    const vor = nachher.map((x) => termine.get(x)).filter((x): x is { nr: number; t2: number } => !!x);
    const t1 = vor.length ? naechster(Math.max(...vor.map((x) => x.t2))) : werktagAb(startFrueh);
    const d = dauerTage(p, std);
    const t2 = endeNach(t1, d);
    const v = { nr: 0, name: p.vorgang, gewerk: p.gewerk, phase: p.phase, anfang: iso(t1), ende: iso(t2), dauer: d, vorgaenger: [...new Set(vor.map((x) => x.nr))], t1, t2 };
    plan.push(v);
    termine.set(p, { nr: -plan.length, t2 });
    return v;
  };
  const von = (phase: Phase, gewerk?: string) => arbeit.filter((p) => p.phase === phase && (gewerk === undefined || p.gewerk === gewerk));
  const istIt = (g: string) => /^it-|^visualisierung/i.test(g);
  const cad = arbeit.filter((p) => p.phase === "Engineering" && /cad|layout|technische klärung/i.test(p.vorgang));

  for (const p of von("Engineering")) setze(p, []);
  for (const p of von("Werkstatt")) {
    const elektro = von("Engineering", p.gewerk).filter((x) => /elektro|hw/i.test(x.vorgang));
    setze(p, elektro.length ? elektro : von("Engineering", p.gewerk));
  }
  for (const p of von("Lieferung")) setze(p, cad);
  for (const p of von("Montage")) {
    const lieferung = von("Lieferung", p.gewerk).find((x) => x.vorgang.replace(/^Lieferung /, "") === p.vorgang.replace(/^Montage /, ""));
    setze(p, lieferung ? [lieferung] : von("Lieferung", p.gewerk));
  }
  const alleMontagen = von("Montage");
  for (const p of von("Installation")) setze(p, [...von("Werkstatt", p.gewerk), ...von("Engineering", p.gewerk), ...alleMontagen]);
  const alleInstallationen = von("Installation");
  for (const p of von("Inbetriebnahme")) {
    const eigene = von("Installation", p.gewerk);
    setze(p, istIt(p.gewerk) || !eigene.length ? [...von("Engineering", p.gewerk), ...alleInstallationen] : eigene);
  }
  for (const p of von("Dokumentation")) { const ibn = von("Inbetriebnahme", p.gewerk); setze(p, ibn.length ? ibn : von("Inbetriebnahme")); }

  // Meilenstein Übergabe nach allen Arbeiten (bis hier stehen Projekt- und Baustellenleitung noch nicht im Plan)
  const tEnde = plan.length ? naechster(Math.max(...plan.map((v) => v.t2))) : t0;
  let bisEnde = tEnde - TAG;
  while (bisEnde > t0 && !istWerktag(bisEnde)) bisEnde -= TAG;
  bisEnde = Math.max(t0, bisEnde);
  const begleitend = (p: Paket, t1: number, zusatz: string) => {
    const t2 = Math.max(t1, bisEnde);
    plan.push({ nr: 0, name: `${p.vorgang} (${zusatz})`, gewerk: p.gewerk, phase: p.phase, anfang: iso(t1), ende: iso(t2), dauer: Math.max(1, werktage(t1, t2)), vorgaenger: [], t1, t2 });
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
  // Übergabe hängt am Ende aller Arbeiten (ohne Projektleitung)
  const ue = sortiert.find((v) => v.phase === "Meilenstein")!;
  const letzte = sortiert.filter((v) => v.phase !== "Projektleitung" && v.phase !== "Baustellenleitung" && v.phase !== "Meilenstein");
  const spaeteste = letzte.length ? Math.max(...letzte.map((v) => v.t2)) : t0;
  ue.vorgaenger = letzte.filter((v) => v.t2 === spaeteste).map((v) => v.nr);
  return sortiert.map(({ t1: _a, t2: _b, ...v }) => v);
}

/** Externer Plan: ein Vorgang je Phase, Anfang und Ende aus dem internen Plan */
export function zusammenfassen(intern: PlanVorgang[]): PlanVorgang[] {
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
      dauer: ph === "Meilenstein" ? 0 : werktage(Date.parse(anfang), Date.parse(ende)), vorgaenger: [] });
  }
  // Vorgänger nach der fachlichen Reihenfolge – nur, wenn die Phase davor wirklich vorher endet (Phasen überlappen
  // zwischen Gewerken; eine Ende-Anfang-Verknüpfung würde MS Project sonst verschieben)
  const vorher: Partial<Record<string, string[]>> = { Werkstatt: ["Engineering"], Montage: ["Lieferung"], Installation: ["Montage", "Werkstatt"],
    Inbetriebnahme: ["Installation"], Dokumentation: ["Inbetriebnahme"], Meilenstein: ["Inbetriebnahme", "Dokumentation"] };
  for (const v of out) v.vorgaenger = out.filter((x) => (vorher[v.phase] ?? []).includes(x.phase) && x.ende < v.anfang).map((x) => x.nr);
  return out;
}

const mermaidText = (s: string) => s.replace(/[:#;,]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
const zelle = (s: string) => s.replace(/\|/g, "/").replace(/\n/g, " ");

export function alsMarkdown(titel: string, plan: PlanVorgang[], e: Einstellungen, annahmen: string[]): string {
  if (!plan.length) return `## ${titel}\n\nKeine Arbeitspakete mit Stunden oder Wochen – bitte die Tabelle auf der Prüfseite ergänzen.`;
  const gantt = ["```mermaid", "gantt", `  title ${mermaidText(titel)}`, "  dateFormat YYYY-MM-DD", "  axisFormat %d.%m.", "  excludes weekends"];
  let gruppe = "";
  for (const v of plan) {
    if (v.gewerk !== gruppe) { gruppe = v.gewerk; gantt.push(`  section ${mermaidText(gruppe)}`); }
    gantt.push(v.dauer === 0 ? `  ${mermaidText(v.name)} :milestone, v${v.nr}, ${v.anfang}, 0d` : `  ${mermaidText(v.name)} :v${v.nr}, ${v.anfang}, ${v.ende}`);
  }
  gantt.push("```");
  const tabelle = [
    "| Nr | Vorgangsname | Dauer (Tage) | Anfang | Ende | Vorgänger | Gewerk |",
    "| ---: | --- | ---: | --- | --- | --- | --- |",
    ...plan.map((v) => `| ${v.nr} | ${zelle(v.name)} | ${v.dauer} | ${v.anfang} | ${v.ende} | ${v.vorgaenger.join(";")} | ${zelle(v.gewerk)} |`),
  ];
  const ende = plan.map((v) => v.ende).sort().at(-1);
  return [`## ${titel}`, "", `Projektstart ${plan.map((v) => v.anfang).sort()[0]}, Übergabe ${ende}.`, "", ...gantt, "", ...tabelle, "",
    "**Annahmen**", ...annahmen.map((a) => `- ${a}`), `- ${e.stundenProTag || 8} Stunden je Arbeitstag, Montag bis Freitag, ohne Feiertage.`].join("\n");
}

export const ANNAHMEN = [
  "Liefer- und Montagezeiten aus dem GU-Zukauf sind Wochen zu 5 Arbeitstagen.",
  "Engineering startet zum Projektstart; Lieferungen nach der technischen Klärung (CAD/Layout).",
  "Werkstatt nach der Elektrokonstruktion des Gewerks; Installation nach Werkstatt und allen Zukauf-Montagen.",
  "Inbetriebnahme nach der Installation des Gewerks; IT und Visualisierung nach allen Installationen.",
  "Projektleitung begleitet das ganze Projekt, die Baustellenleitung die Arbeit vor Ort bis zur Übergabe.",
  "Fahrzeiten, Wochenend- und Nachtarbeit sind nicht eingeplant.",
];

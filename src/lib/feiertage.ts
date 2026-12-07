/**
 * Gesetzliche Feiertage je Einsatzort, gerechnet ohne Daten von außen: feste Daten, Ostern ± Tage, n-ter Wochentag im
 * Monat. Gilt für Arbeitstage Montag bis Freitag. Was die Liste nicht kennt (kantonale oder regionale Feiertage,
 * Werksferien des Kunden), trägt man im Terminplan als „Weitere freie Tage vor Ort“ ein.
 */
const TAG = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const utc = (j: number, m: number, d: number) => Date.UTC(j, m - 1, d);

/** Ostersonntag (gregorianisch, Anonymer Algorithmus) */
export function ostern(j: number): number {
  const a = j % 19, b = Math.floor(j / 100), c = j % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const monat = Math.floor((h + l - 7 * m + 114) / 31), tag = ((h + l - 7 * m + 114) % 31) + 1;
  return utc(j, monat, tag);
}

/** n-ter Wochentag (0 = Sonntag) im Monat; n = -1 ist der letzte */
function nterWochentag(j: number, monat: number, wochentag: number, n: number): number {
  if (n > 0) { const erster = utc(j, monat, 1); return erster + (((wochentag - new Date(erster).getUTCDay() + 7) % 7) + (n - 1) * 7) * TAG; }
  const letzter = utc(j, monat + 1, 0);
  return letzter - ((new Date(letzter).getUTCDay() - wochentag + 7) % 7) * TAG;
}

/** Ein Feiertag: Datum im Jahr j (null = in diesem Jahr keiner); ersatz: fällt er aufs Wochenende, gibt es einen Ersatztag */
type Feiertag = { name: string; tag: (j: number) => number | null; ersatz?: boolean };
const fest = (md: string, name: string, ersatz = false): Feiertag => ({ name, tag: (j) => utc(j, +md.slice(0, 2), +md.slice(3, 5)), ersatz });
const ost = (n: number, name: string): Feiertag => ({ name, tag: (j) => ostern(j) + n * TAG });
const wt = (monat: number, wochentag: number, n: number, name: string, plus = 0): Feiertag => ({ name, tag: (j) => nterWochentag(j, monat, wochentag, n) + plus * TAG });

const NEUJAHR = fest("01-01", "Neujahr"), DREIKOENIG = fest("01-06", "Heilige Drei Könige"), KARFREITAG = ost(-2, "Karfreitag"), OSTERMONTAG = ost(1, "Ostermontag");
const ARBEIT = fest("05-01", "Tag der Arbeit"), HIMMELFAHRT = ost(39, "Christi Himmelfahrt"), PFINGSTMONTAG = ost(50, "Pfingstmontag"), FRONLEICHNAM = ost(60, "Fronleichnam");
const MARIAE = fest("08-15", "Mariä Himmelfahrt"), ALLERHEILIGEN = fest("11-01", "Allerheiligen"), REFORMATION = fest("10-31", "Reformationstag");
const EMPFAENGNIS = fest("12-08", "Mariä Empfängnis"), WEIHNACHT1 = fest("12-25", "1. Weihnachtstag"), WEIHNACHT2 = fest("12-26", "2. Weihnachtstag"), HEILIGABEND = fest("12-24", "Heiligabend");
const DE = [NEUJAHR, KARFREITAG, OSTERMONTAG, ARBEIT, HIMMELFAHRT, PFINGSTMONTAG, fest("10-03", "Tag der Deutschen Einheit"), WEIHNACHT1, WEIHNACHT2];
// Buß- und Bettag: Mittwoch vor dem 23. November
const BUSSTAG: Feiertag = { name: "Buß- und Bettag", tag: (j) => { let t = utc(j, 11, 22); while (new Date(t).getUTCDay() !== 3) t -= TAG; return t; } };

/** Einsatzort → Feiertage. Reihenfolge = Auswahlliste; der erste ist der Standard (Sitz in Leingarten). */
const ORTE: [string, Feiertag[], "uk" | "us" | null][] = [
  ["Deutschland – Baden-Württemberg", [...DE, DREIKOENIG, FRONLEICHNAM, ALLERHEILIGEN], null],
  ["Deutschland – Bayern", [...DE, DREIKOENIG, FRONLEICHNAM, MARIAE, ALLERHEILIGEN], null],
  ["Deutschland – Berlin", [...DE, fest("03-08", "Internationaler Frauentag")], null],
  ["Deutschland – Brandenburg", [...DE, REFORMATION], null],
  ["Deutschland – Bremen", [...DE, REFORMATION], null],
  ["Deutschland – Hamburg", [...DE, REFORMATION], null],
  ["Deutschland – Hessen", [...DE, FRONLEICHNAM], null],
  ["Deutschland – Mecklenburg-Vorpommern", [...DE, fest("03-08", "Internationaler Frauentag"), REFORMATION], null],
  ["Deutschland – Niedersachsen", [...DE, REFORMATION], null],
  ["Deutschland – Nordrhein-Westfalen", [...DE, FRONLEICHNAM, ALLERHEILIGEN], null],
  ["Deutschland – Rheinland-Pfalz", [...DE, FRONLEICHNAM, ALLERHEILIGEN], null],
  ["Deutschland – Saarland", [...DE, FRONLEICHNAM, MARIAE, ALLERHEILIGEN], null],
  ["Deutschland – Sachsen", [...DE, REFORMATION, BUSSTAG], null],
  ["Deutschland – Sachsen-Anhalt", [...DE, DREIKOENIG, REFORMATION], null],
  ["Deutschland – Schleswig-Holstein", [...DE, REFORMATION], null],
  ["Deutschland – Thüringen", [...DE, fest("09-20", "Weltkindertag"), REFORMATION], null],
  ["Österreich", [NEUJAHR, DREIKOENIG, OSTERMONTAG, fest("05-01", "Staatsfeiertag"), HIMMELFAHRT, PFINGSTMONTAG, FRONLEICHNAM, MARIAE, fest("10-26", "Nationalfeiertag"), ALLERHEILIGEN, EMPFAENGNIS, fest("12-25", "Christtag"), fest("12-26", "Stefanitag")], null],
  ["Schweiz (in den meisten Kantonen)", [NEUJAHR, fest("01-02", "Berchtoldstag"), KARFREITAG, OSTERMONTAG, ost(39, "Auffahrt"), PFINGSTMONTAG, fest("08-01", "Bundesfeiertag"), WEIHNACHT1, fest("12-26", "Stephanstag")], null],
  ["Frankreich", [NEUJAHR, OSTERMONTAG, ARBEIT, fest("05-08", "Tag des Sieges 1945"), HIMMELFAHRT, PFINGSTMONTAG, fest("07-14", "Nationalfeiertag"), MARIAE, ALLERHEILIGEN, fest("11-11", "Waffenstillstand 1918"), WEIHNACHT1], null],
  ["Italien", [NEUJAHR, DREIKOENIG, OSTERMONTAG, fest("04-25", "Tag der Befreiung"), ARBEIT, fest("06-02", "Tag der Republik"), MARIAE, ALLERHEILIGEN, EMPFAENGNIS, WEIHNACHT1, fest("12-26", "Stephanstag")], null],
  ["Niederlande", [NEUJAHR, OSTERMONTAG, { name: "Königstag", tag: (j) => (new Date(utc(j, 4, 27)).getUTCDay() === 0 ? utc(j, 4, 26) : utc(j, 4, 27)) },
    { name: "Tag der Befreiung", tag: (j) => (j % 5 === 0 ? utc(j, 5, 5) : null) }, HIMMELFAHRT, PFINGSTMONTAG, WEIHNACHT1, WEIHNACHT2], null],
  ["Belgien", [NEUJAHR, OSTERMONTAG, ARBEIT, HIMMELFAHRT, PFINGSTMONTAG, fest("07-21", "Nationalfeiertag"), MARIAE, ALLERHEILIGEN, fest("11-11", "Waffenstillstand 1918"), WEIHNACHT1], null],
  ["Luxemburg", [NEUJAHR, OSTERMONTAG, ARBEIT, fest("05-09", "Europatag"), HIMMELFAHRT, PFINGSTMONTAG, fest("06-23", "Nationalfeiertag"), MARIAE, ALLERHEILIGEN, WEIHNACHT1, fest("12-26", "Stephanstag")], null],
  ["Polen", [NEUJAHR, DREIKOENIG, OSTERMONTAG, ARBEIT, fest("05-03", "Tag der Verfassung"), FRONLEICHNAM, MARIAE, ALLERHEILIGEN, fest("11-11", "Unabhängigkeitstag"),
    { name: "Heiligabend", tag: (j) => (j >= 2025 ? utc(j, 12, 24) : null) }, WEIHNACHT1, WEIHNACHT2], null],
  ["Tschechien", [NEUJAHR, KARFREITAG, OSTERMONTAG, ARBEIT, fest("05-08", "Tag der Befreiung"), fest("07-05", "Kyrill und Method"), fest("07-06", "Jan Hus"), fest("09-28", "Tag der Staatlichkeit"),
    fest("10-28", "Gründung der Republik"), fest("11-17", "Tag des Kampfes für Freiheit"), HEILIGABEND, WEIHNACHT1, WEIHNACHT2], null],
  ["Spanien (landesweite Feiertage)", [NEUJAHR, DREIKOENIG, KARFREITAG, ARBEIT, MARIAE, fest("10-12", "Nationalfeiertag"), ALLERHEILIGEN, fest("12-06", "Tag der Verfassung"), EMPFAENGNIS, WEIHNACHT1], null],
  ["Großbritannien (England und Wales)", [fest("01-01", "New Year's Day", true), KARFREITAG, OSTERMONTAG, wt(5, 1, 1, "Early May Bank Holiday"), wt(5, 1, -1, "Spring Bank Holiday"),
    wt(8, 1, -1, "Summer Bank Holiday"), fest("12-25", "Christmas Day", true), fest("12-26", "Boxing Day", true)], "uk"],
  ["USA (Bundesfeiertage)", [fest("01-01", "New Year's Day", true), wt(1, 1, 3, "Martin Luther King Jr. Day"), wt(2, 1, 3, "Presidents' Day"), wt(5, 1, -1, "Memorial Day"),
    fest("06-19", "Juneteenth", true), fest("07-04", "Independence Day", true), wt(9, 1, 1, "Labor Day"), wt(10, 1, 2, "Columbus Day"), fest("11-11", "Veterans Day", true),
    wt(11, 4, 4, "Thanksgiving"), wt(11, 4, 4, "Tag nach Thanksgiving", 1), fest("12-25", "Christmas Day", true)], "us"],
  ["Anderes Land (Feiertage selbst eintragen)", [], null],
];

export const EINSATZORTE = ORTE.map(([n]) => n);
export const STANDARD_ORT = EINSATZORTE[0];

/** Feiertage am Einsatzort im Jahr j: Datum → Name; null, wenn der Ort unbekannt ist */
export function feiertage(ort: string, j: number): Map<string, string> | null {
  const eintrag = ORTE.find(([n]) => n === ort);
  if (!eintrag) return null;
  const [, liste, ersatz] = eintrag;
  const out = new Map<string, string>();
  const verschoben: [number, string][] = [];
  for (const f of liste) {
    const t = f.tag(j);
    if (t === null) continue;
    const wd = new Date(t).getUTCDay();
    // Ersatztag: Großbritannien nächster freier Werktag; USA Samstag → Freitag, Sonntag → Montag
    if (f.ersatz && ersatz && (wd === 0 || wd === 6)) verschoben.push([t, f.name]);
    else out.set(iso(t), f.name);
  }
  for (const [t, name] of verschoben) {
    let x = ersatz === "us" ? t + (new Date(t).getUTCDay() === 6 ? -1 : 1) * TAG : t;
    if (ersatz === "uk") { do x += TAG; while ([0, 6].includes(new Date(x).getUTCDay()) || out.has(iso(x))); }
    out.set(iso(x), `${name} (Ersatztag)`);
  }
  return out;
}

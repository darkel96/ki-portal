import { test, expect, type Page } from "@playwright/test";

/**
 * Vortest „Abbruch und Gesprächsverlauf“ (lib/abbruchtest, Seite /pruefung/abbruch): Je Lauf drei Anfragen in einem Gespräch;
 * erfasst werden nur Zahlen und Ja/Nein. Copilot ist hier ein Nachbau, der sich das Gespräch merkt.
 */

/** Nachbau im Browser: merkt sich je Gespräch die Fragen; Antwort 1 mit Antwortnummer 4711 und Quellenblock, 2 nennt die Prüfnummer, 3 die 4711 */
const NACHBAU = `
  window.__nachbau = (stoerung = {}) => {
    const gespraeche = new Map(); let n = 0; let mess = null; const aufrufe = []; const gewartet = [];
    const fragen = async (text, o) => {
      aufrufe.push({ gespraech: !!o.gespraech, fertig: !!o.fertig });
      const id = o.gespraech ?? "g" + (++n);
      const verlauf = gespraeche.get(id) ?? [];
      verlauf.push(text); gespraeche.set(id, verlauf);
      if (verlauf.length === 2 && stoerung.fehler2) throw stoerung.fehler2();
      const eins = (stoerung.ohneNummer ? "" : "Antwortnummer: 4711\\n\\n") + "Ein Kleinteilelager lagert Behälter in Gassen und holt sie mit Shuttles an den Arbeitsplatz.\\n\\nQuellen:\\n- Fachbuch\\n- Herstellerseite";
      const a = verlauf.length === 1 ? eins
        : verlauf.length === 2 ? (stoerung.vergessen ? "Ein Kleinteilelager lagert Behälter in Gassen und holt sie. 123456" : /Prüfnummer (\\d+)/.exec(verlauf[0])[1])
        : "4711";
      mess = { anmeldung: 0, gespraech: 0, ersteZeichen: 1234, antwort: 5678, gestreamt: true, ausVorrat: false, sse: { abbruchEigen: !!o.fertig, turn: verlauf.length, textLetzte: 1000, turnZeit: 3000, nameZeit: 3040, letztesEreignis: 3050, ende: 3100 } };
      o.onGespraech?.(id);
      return a;
    };
    return { fragen, messung: () => mess, warten: async (ms) => { gewartet.push(ms); }, pauseMs: 0, aufrufe, gewartet };
  };
`;

async function modul(page: Page) {
  await page.addInitScript(NACHBAU);
  await page.goto("/");
}

test("Abbruchtest: drei Varianten, Fragen 2 und 3 im selben Gespräch, Abbruch nur in den Abbruch-Varianten, Warten nur in einer", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await modul(page);
  const r = await page.evaluate(async () => {
    const a = await import("/src/lib/abbruchtest.ts");
    const aus: Record<string, unknown> = {};
    for (const v of a.VARIANTEN) {
      const nb = (window as never as { __nachbau: () => { fragen: never; messung: never; warten: never; aufrufe: unknown[]; gewartet: number[] } }).__nachbau();
      const lauf = await a.pruefLauf(1, v, { fragen: nb.fragen, messung: nb.messung, warten: nb.warten, zufall: () => 0.5 });
      aus[v] = { lauf, aufrufe: nb.aufrufe, gewartet: nb.gewartet };
    }
    return { aus, plan: a.plan() };
  });
  const k = r.aus.kontrolle as { lauf: Record<string, unknown>; aufrufe: { gespraech: boolean; fertig: boolean }[]; gewartet: number[] };
  const ab = r.aus.abbruch as typeof k, aw = r.aus.abbruchWarten as typeof k;
  for (const x of [k, ab, aw]) {
    expect(x.aufrufe.map((y) => y.gespraech)).toEqual([false, true, true]);   // 1 legt das Gespräch an, 2 und 3 führen es fort
    expect(x.lauf).toMatchObject({ gleichesGespraech: true, pruefnummer: true, antwortnummerDa: true, antwortnummer: true, alterText2: false, fehler: null, erstes2: 1.2, dauer1: 5.7, turn1: 1, turn2: 2, turn3: 3 });
  }
  expect(k.aufrufe.map((y) => y.fertig)).toEqual([false, false, false]);
  expect(ab.aufrufe.map((y) => y.fertig)).toEqual([true, false, false]);    // nur Antwort 1 wird abgebrochen
  expect(aw.aufrufe.map((y) => y.fertig)).toEqual([true, false, false]);
  expect([k.lauf.abgebrochen, ab.lauf.abgebrochen, aw.lauf.abgebrochen]).toEqual([false, true, true]);
  expect([k.gewartet, ab.gewartet, aw.gewartet]).toEqual([[], [], [1000]]);
  expect(r.plan).toHaveLength(15);
  expect(r.plan.slice(0, 3)).toEqual(["kontrolle", "abbruch", "abbruchWarten"]);   // abwechselnd
});

test("Abbruchtest: vergessener Kontext, alter Text, Fehler und fehlende Antwortnummer werden erkannt, das Ergebnis enthält keine Texte", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await modul(page);
  const r = await page.evaluate(async () => {
    const a = await import("/src/lib/abbruchtest.ts");
    const c = await import("/src/lib/ki/copilot.ts");
    type Nb = { fragen: never; messung: never; warten: never };
    const nb = (s: object) => (window as never as { __nachbau: (s: object) => Nb }).__nachbau(s);
    const lauf = (s: object) => { const x = nb(s); return a.pruefLauf(2, "abbruch", { fragen: x.fragen, messung: x.messung, warten: x.warten, zufall: () => 0.5 }); };
    const vergessen = await lauf({ vergessen: true });
    const http = await lauf({ fehler2: () => Object.assign(new Error("Meldung von Graph mit Inhalt"), { status: 409 }) });
    const verfallen = await lauf({ fehler2: () => new c.GespraechVerfallen() });
    const ohneNummer = await lauf({ ohneNummer: true });
    return { vergessen, http, verfallen, ohneNummer, json: a.ergebnisText([vergessen, http, verfallen, ohneNummer]) };
  });
  expect(r.vergessen).toMatchObject({ pruefnummer: false, alterText2: true, antwortnummer: true, fehler: null });
  expect(r.http).toMatchObject({ fehler: "2:http409", pruefnummer: null, antwortnummer: null, abgebrochen: true });
  expect(r.verfallen.fehler).toBe("2:verfallen");
  expect(r.ohneNummer).toMatchObject({ antwortnummerDa: false, antwortnummer: null, pruefnummer: true });
  expect(r.json).not.toMatch(/Kleinteil|Meldung|4711|550000/);   // weder Antworten noch Fehlermeldungen noch Nummern
  const z = JSON.parse(r.json).zusammenfassung.find((s: { variante: string }) => s.variante === "abbruch");
  expect(z).toMatchObject({ laeufe: 4, fehler: 2, pruefnummer: 1, alterText2: 1 });
});

test("Abbruch wie bei der Freigabe: 2 s nach stehendem Quellenblock beendet der Hub den Strom, der letzte turnCount steht in der Messung", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const c = await import("/src/lib/ki/copilot.ts");
    const a = await import("/src/lib/abbruchtest.ts");
    const ev = (t: string, turn: number) => `data: ${JSON.stringify({ id: "c1", turnCount: turn, messages: [{ text: "FRAGE" }, { text: t }] })}\n\n`;
    const antwort = "Antwortnummer: 4711\n\nText der Antwort.\n\nQuellen:\n- Fachbuch";
    const strom = new Response(new ReadableStream({
      start(ctl) { const e = new TextEncoder(); ctl.enqueue(e.encode(ev("Antwortnummer: 4711", 1))); ctl.enqueue(e.encode(ev(antwort, 2))); /* Copilot schweigt danach 20 s */ setTimeout(() => { try { ctl.close(); } catch { /* beendet */ } }, 20000); },
    }), { headers: { "content-type": "text/event-stream" } });
    const m: { sse?: { abbruchEigen: boolean; turn: number | null } } = {};
    const t0 = performance.now();
    const text = await c.streamLesen(strom, "FRAGE", () => {}, t0, m as never, () => {}, undefined, a.ABBRUCH_FERTIG);
    return { text, ms: performance.now() - t0, abbruch: m.sse?.abbruchEigen, turn: m.sse?.turn };
  });
  expect(r.text).toContain("Quellen:");
  expect(r.abbruch).toBe(true);
  expect(r.ms).toBeGreaterThan(1900);
  expect(r.ms).toBeLessThan(6000);
  expect(r.turn).toBe(2);
});

test("Prüfseite: 15 Läufe mit Nachbau, Tabelle und Zusammenfassung, Ergebnis kopieren", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(NACHBAU + "window.__abbruchNachbau = window.__nachbau();");
  await page.goto("/pruefung/abbruch");
  await expect(page.getByRole("heading", { name: "Prüfung: Abbruch und Gesprächsverlauf" })).toBeVisible();
  await page.getByRole("button", { name: "Prüfung starten" }).click();
  const laeufe = page.getByRole("region", { name: "Läufe" });
  await expect(laeufe.locator("tbody tr")).toHaveCount(15);
  await expect(page.getByRole("button", { name: "Ergebnis kopieren" })).toBeVisible();
  const zeile = page.getByRole("region", { name: "Zusammenfassung je Variante" }).locator('tr[data-variante="abbruchWarten"] td');
  await expect(zeile.nth(0)).toHaveText("5");   // Läufe
  await expect(zeile.nth(1)).toHaveText("5");   // abgebrochen
  await expect(zeile.nth(4)).toHaveText("5");   // Antwortnummer genannt
  await page.getByRole("button", { name: "Ergebnis kopieren" }).click();
  const kopiert = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  expect(kopiert.laeufe).toHaveLength(15);
  expect(JSON.stringify(kopiert)).not.toMatch(/Kleinteil|4711/);
});

test("Prüfseite: ohne Copilot-Anbindung kein Start", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/pruefung/abbruch");
  await expect(page.getByText("Nur mit Copilot-Anbindung.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Prüfung starten" })).toBeDisabled();
});

test("Abbruchtest: Zeitpunkte im Strom je Antwort, Mediane nur über bis zum Ende gelesene Ströme", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await modul(page);
  const r = await page.evaluate(async () => {
    const a = await import("/src/lib/abbruchtest.ts");
    type Nb = { fragen: never; messung: never; warten: never };
    const nb = () => (window as never as { __nachbau: () => Nb }).__nachbau();
    const lauf = (v: "kontrolle" | "abbruch") => { const x = nb(); return a.pruefLauf(1, v, { fragen: x.fragen, messung: x.messung, warten: x.warten, zufall: () => 0.5 }); };
    const k = await lauf("kontrolle"), ab = await lauf("abbruch");
    return { k, z: a.zusammenfassen([k, ab]), json: JSON.parse(a.ergebnisText([k])) };
  });
  expect(r.k.strom1).toEqual({ textLetzte: 1, turnZeit: 3, nameZeit: 3, letztesEreignis: 3.1, ende: 3.1 });
  expect(r.k.strom3).toEqual(r.k.strom1);
  const k = r.z.find((s: { variante: string }) => s.variante === "kontrolle")!;
  expect(k).toMatchObject({ turnVorEndeMedian: 0.1, stilleMedian: 2.1 });
  expect(r.json.version).toBe(2);
});

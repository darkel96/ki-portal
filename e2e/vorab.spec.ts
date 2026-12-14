import { test, expect, type Page } from "@playwright/test";

/**
 * Vorgemerkte Chat-Frage (#220): Die Wissensquellen werden schon gelesen, während Copilot die vorige Antwort abschließt; die Anfrage
 * danach nimmt das Ergebnis genau einmal, nur bei gleichen Eingaben und für dieselbe Person. Graph (E-Mails) ist nachgebaut, jede
 * Lesung dauert 800 ms und wird gezählt.
 */
async function graphNachbau(page: Page) {
  const lesungen: string[] = [];
  await page.route("https://graph.microsoft.com/**", async (route) => {
    const req = route.request();
    const pfad = new URL(req.url()).pathname;
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    const ok = (wert: unknown) => route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify(wert) });
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (/^\/v1\.0\/me\/mailFolders\//.test(pfad)) return ok({ id: `ordner-${pfad.split("/").pop()}` });
    if (pfad === "/v1.0/me/messages") {
      lesungen.push(pfad);
      await new Promise((r) => setTimeout(r, 800));
      return ok({ value: [{ id: "a1", subject: "Meldefrist CRA", from: { emailAddress: { name: "Team" } }, receivedDateTime: new Date().toISOString(), bodyPreview: "Meldefrist 24 Stunden", body: { contentType: "text", content: "Die Meldefrist beträgt 24 Stunden." }, webLink: "https://outlook.test/a1", parentFolderId: "inbox" }] });
    }
    return route.fulfill({ status: 404, headers: cors, body: "{}" });
  });
  await page.addInitScript(() => localStorage.setItem("kihub-graph-test", "test-token"));
  await page.goto("/");
  return lesungen;
}

test("Vorab gelesen: die spätere Anfrage nimmt das Ergebnis einmal, ohne erneut zu lesen, und ist schneller", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const lesungen = await graphNachbau(page);
  const r = await page.evaluate(async () => {
    const run = await import("/src/lib/runner.ts");
    run.vorabPersonFuerTests(async () => "person-a");
    const { StepSchema, WissenSchema } = await import("/src/lib/schema.ts");
    const app = { id: "a", name: "Experte", wissen: WissenSchema.parse({}), steps: [], blocks: [] } as never;
    const step = StepSchema.parse({ id: "s1", key: "experte", name: "Experte", prompt: "Frage: {{frage}}", quellen: [{ typ: "mail", titel: "Meine E-Mails" }] }) as never;
    const ctx = { frage: "Welche Meldefrist gilt?", verlauf: "" };
    const suche = "Was gilt? | Welche Meldefrist gilt?";
    const vorab = await run.wissenVorab(app, step, ctx, {}, suche);
    await new Promise((r) => setTimeout(r, 1500));   // Copilot schließt die vorige Antwort noch ab
    const t = performance.now();
    const eins = await run.anfrageVorbereiten(app, step, ctx, {}, undefined, undefined, suche);
    const dauer = performance.now() - t;
    const zwei = await run.anfrageVorbereiten(app, step, ctx, {}, undefined, undefined, suche);   // dieselbe Frage noch einmal: liest selbst
    return { vorab, dauer, eins: { vorab: eins.diagnose?.messung?.vorab, auszug: eins.auszuege?.[0]?.text ?? "" }, zwei: { vorab: zwei.diagnose?.messung?.vorab, auszug: zwei.auszuege?.[0]?.text ?? "" } };
  });
  expect(r.vorab).toBe(true);
  expect(r.eins.vorab).toBe(true);
  expect(r.dauer).toBeLessThan(400);   // ohne Vorab mindestens 800 ms
  expect(r.eins.auszug).toContain("Meldefrist");
  expect(r.zwei.vorab).toBe(false);    // genau einmal genommen
  expect(r.zwei.auszug).toBe(r.eins.auszug);
  expect(lesungen).toHaveLength(2);    // vorab und die zweite Anfrage, nicht die erste
});

test("Vorab gelesen: anderer Suchtext, andere Person oder keine Anmeldung nehmen nichts", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const lesungen = await graphNachbau(page);
  const r = await page.evaluate(async () => {
    const run = await import("/src/lib/runner.ts");
    const { StepSchema, WissenSchema } = await import("/src/lib/schema.ts");
    const app = { id: "a", name: "Experte", wissen: WissenSchema.parse({}), steps: [], blocks: [] } as never;
    const step = StepSchema.parse({ id: "s1", key: "experte", name: "Experte", prompt: "Frage: {{frage}}", quellen: [{ typ: "mail", titel: "Meine E-Mails" }] }) as never;
    const ctx = { frage: "Welche Meldefrist gilt?", verlauf: "" };
    const vorbereiten = async (suche: string) => (await run.anfrageVorbereiten(app, step, ctx, {}, undefined, undefined, suche)).diagnose?.messung?.vorab;
    run.vorabPersonFuerTests(async () => "person-a");
    await run.wissenVorab(app, step, ctx, {}, "Erste Suche");
    const andereSuche = await vorbereiten("Zweite Suche");
    run.vorabPersonFuerTests(async () => "person-b");
    const anderePerson = await vorbereiten("Erste Suche");
    run.vorabPersonFuerTests(async () => null);
    const ohneAnmeldung = await run.wissenVorab(app, step, ctx, {}, "Dritte Suche");
    return { andereSuche, anderePerson, ohneAnmeldung };
  });
  expect(r).toEqual({ andereSuche: false, anderePerson: false, ohneAnmeldung: false });
  expect(lesungen).toHaveLength(3);   // vorab, „Zweite Suche“ und Person B lesen jeweils selbst; ohne Anmeldung wird nicht vorab gelesen
});

test("Zeiten: vorab gelesene Quellen sind im Text vermerkt", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const z = await import("/src/lib/zeiten.ts");
    const basis = { art: "kurz", eroeffnung: false, bisErstes: 1000, vorbereitung: 100, anmeldung: null, gespraech: null, ersteCopilot: null, schreiben: null, vorrat: false, durchlaeufe: 1, gesamt: 5000, zeichenAntwort: 10, zeichenAuszuege: 0, zeichenAnweisung: 0, vorbereitungQuellen: 900, vorbereitungAnzahl: 1, vorbereitungQuelleMax: 900 };
    return { mit: z.zeitenText({ ...basis, vorbereitungVorab: 1 } as never), ohne: z.zeitenText({ ...basis, vorbereitungVorab: 0 } as never) };
  });
  expect(r.mit).toContain("Quellen lesen 0,9 s schon vorab, während die vorige Antwort abschloss");
  expect(r.ohne).not.toContain("vorab");
});

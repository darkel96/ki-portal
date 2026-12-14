import { test, expect, type Page } from "@playwright/test";

/**
 * Frühe Freigabe der Eingabe: Steht die Antwort inhaltlich (Quellenblock begonnen, Hauptteil 2 s unverändert), ist die Eingabe frei,
 * obwohl Copilot noch abschließt. Eine abgeschickte Frage wird vorgemerkt und geht erst nach dem echten Ende raus, genau einmal.
 */
const APP = {
  id: "frei-app", name: "Frei-Experte", bereich: "Recht", status: "freigegeben", version: 1,
  steps: [{ id: "s1", key: "experte", name: "Experte", rolle: "Du bist Experte.", prompt: "Verlauf:\n{{verlauf}}\n\nFrage: {{frage}}" }],
  blocks: [{ id: "p1", type: "seite", props: { titel: "Chat" }, children: [{ id: "c1", type: "chat", props: { titel: "Experte", quelle: "s1", begruessung: "Frag mich.", platzhalter: "Frage …" } }] }],
};

/** Die erste Antwort steht sofort da und endet erst nach endeMs (wie Copilot in der Endpause); jede weitere endet sofort */
async function nachbau(page: Page, erste: string, endeMs: number, app: object = APP) {
  await page.addInitScript(({ a, erste, endeMs }) => {
    localStorage.setItem("kihub-anthropic-key", "sk-ant-test");
    localStorage.setItem("kihub-apps-v3", JSON.stringify([a]));
    const w = window as unknown as { __anfragen: string[] };
    w.__anfragen = [];
    const orig = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
      if (!url.includes("api.anthropic.com")) return orig(input, init);
      const n = w.__anfragen.push(typeof init?.body === "string" ? init.body : "");
      const ev = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
      const kopf = [ev("message_start", { message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }), ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } })];
      const ende = [ev("content_block_stop", { index: 0 }), ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 2 } }), ev("message_stop", {})].join("");
      const text = n === 1 ? erste : `Antwort Nummer ${n}.`;
      const enc = new TextEncoder();
      const strom = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(enc.encode([...kopf, ev("content_block_delta", { index: 0, delta: { type: "text_delta", text } })].join("")));
          const zu = () => { try { c.enqueue(enc.encode(ende)); c.close(); } catch { /* abgebrochen */ } };
          if (n === 1) setTimeout(zu, endeMs); else zu();
        },
      });
      return new Response(strom, { status: 200, headers: { "content-type": "text/event-stream" } });
    };
  }, { a: app, erste, endeMs });
  await page.goto("/app/frei-app");
  return page.locator(".o-chat");
}
const anfragen = (page: Page) => page.evaluate(() => (window as unknown as { __anfragen: string[] }).__anfragen.length);
const MIT_QUELLEN = "Die Meldefrist beträgt 24 Stunden.\n\nQuellen:\n\n- [Schulung, Folie 3](https://example.org/schulung.docx)";

test("Eingabe früh frei: die vorgemerkte Frage geht nach dem echten Ende genau einmal raus", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const chat = await nachbau(page, MIT_QUELLEN, 7000);
  await chat.getByLabel("Frage", { exact: true }).fill("Erste Frage");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.getByText("Die Meldefrist beträgt 24 Stunden.")).toBeVisible();
  // nach 2 s Ruhe: frei, obwohl der Strom noch 5 s läuft
  await expect(chat.getByText("Quellen werden vervollständigt …")).toBeVisible({ timeout: 4000 });
  await expect(chat.getByRole("button", { name: "Stoppen", exact: true })).toHaveCount(0);
  await expect(chat.getByRole("button", { name: "Antwort nicht weiter abwarten" })).toBeVisible();
  await chat.getByLabel("Frage", { exact: true }).fill("Zweite Frage");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.getByText("Deine Frage wird gesendet, sobald die Antwort fertig ist: „Zweite Frage“")).toBeVisible();
  await expect(chat.getByLabel("Frage", { exact: true })).toHaveValue("");
  await expect(chat.getByRole("button", { name: "Senden" })).toBeDisabled();   // höchstens eine vorgemerkte Frage
  expect(await anfragen(page)).toBe(1);                                        // noch nichts gesendet
  // nach dem echten Ende: genau einmal gesendet
  await expect(chat.getByText("Antwort Nummer 2.")).toBeVisible({ timeout: 10000 });
  await expect(chat.locator(".o-chat-n.von-mensch", { hasText: "Zweite Frage" })).toHaveCount(1);
  await expect(chat.getByText("Deine Frage wird gesendet")).toHaveCount(0);
  await page.waitForTimeout(800);
  expect(await anfragen(page)).toBe(2);
  // Diagnose der ersten Antwort: Freigabe, Vorsprung, Nutzung
  await chat.getByText("Was die KI bekommen hat").first().click();
  const zeile = chat.locator(".o-chat-diagnose li", { hasText: "Zeiten:" }).first();
  await expect(zeile).toContainText("Eingabe frei nach");
  await expect(zeile).toContainText("Hauptteil danach unverändert, Quellen 1 → 1, währenddessen getippt, Frage vorgemerkt, wartete");
  await expect(zeile).not.toContainText("Zweite Frage");   // nie Inhalte
});

test("Eingabe früh frei: Zurückziehen legt die Frage zurück ins Eingabefeld, Stoppen schickt sie nicht", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const chat = await nachbau(page, MIT_QUELLEN, 8000);
  await chat.getByLabel("Frage", { exact: true }).fill("Erste Frage");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.getByText("Quellen werden vervollständigt …")).toBeVisible({ timeout: 4000 });
  const eingabe = chat.getByLabel("Frage", { exact: true });
  await eingabe.fill("Zweite Frage");
  await eingabe.press("Enter");
  await expect(chat.getByText("Deine Frage wird gesendet")).toBeVisible();
  await chat.getByRole("button", { name: "Zurückziehen" }).click();
  await expect(chat.getByText("Deine Frage wird gesendet")).toHaveCount(0);
  await expect(eingabe).toHaveValue("Zweite Frage");
  // wieder vormerken, dann nicht weiter abwarten: die Antwort ist gestoppt, die Frage steht wieder im Feld und ging nicht raus
  await eingabe.press("Enter");
  await expect(chat.getByText("Deine Frage wird gesendet")).toBeVisible();
  await chat.getByRole("button", { name: "Antwort nicht weiter abwarten" }).click();
  await expect(chat.getByText("(gestoppt)")).toBeVisible();
  await expect(eingabe).toHaveValue("Zweite Frage");
  await expect(chat.getByText("Deine Frage wird gesendet")).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await anfragen(page)).toBe(1);
});

test("Eingabe früh frei: ohne Quellenblock bleibt es beim Stoppen-Knopf bis zum Ende", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const chat = await nachbau(page, "Eine Antwort ohne Quellen.", 4500);
  await chat.getByLabel("Frage", { exact: true }).fill("Erste Frage");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.getByText("Eine Antwort ohne Quellen.")).toBeVisible();
  await page.waitForTimeout(3000);
  await expect(chat.getByRole("button", { name: "Stoppen", exact: true })).toBeVisible();
  await expect(chat.getByText("Quellen werden vervollständigt …")).toHaveCount(0);
  await expect(chat.getByRole("button", { name: "Senden" })).toBeVisible({ timeout: 4000 });
});

test("Eingabe früh frei: Quellenblock nur außerhalb eines Codeblocks, Einträge gezählt", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const f = await import("/src/lib/folgefragen.ts");
    return {
      normal: f.antwortStand("Antwort.\n\nQuellen:\n\n- [A](https://x.org/a)\n- [B](https://x.org/b)"),
      begonnen: f.antwortStand("Antwort.\n\nQuellen:"),
      code: f.antwortStand("Beispiel:\n\n```\nQuellen:"),
      codeZu: f.antwortStand("```\nx\n```\n\nQuellen:\n- [A](https://x.org/a)"),
      ohne: f.antwortStand("Nur Text."),
    };
  });
  expect(r.normal).toEqual({ haupt: "Antwort.", quellen: 2 });
  expect(r.begonnen).toEqual({ haupt: "Antwort.", quellen: 0 });
  expect(r.code).toBeNull();
  expect(r.codeZu?.quellen).toBe(1);
  expect(r.ohne).toBeNull();
});

/** Eröffnung mit Folgefragen-Zeile: Copilot schreibt fünf Fragen, die fünfte wächst noch, der Strom bleibt offen */
const START_APP = {
  ...APP, id: "frei-app",
  steps: [{ ...APP.steps[0], rolle: "Du bist Experte.\n\nSTART\nBeim ersten Kontakt: Rolle bestätigen." }],
  blocks: [{ ...APP.blocks[0], children: [{ ...APP.blocks[0].children[0], props: { ...APP.blocks[0].children[0].props, autostart: true, folgefragen: true } }] }],
};
const ERÖFFNUNG = "Ich bin dein Experte für den CRA.\n\nFOLGEFRAGEN: Was gilt ab wann? | Wer muss melden? | Wie schnell melden? | Was kostet ein Verstoß? | Und was noch";

test("Eröffnung: die Karten stehen nach 0,8 s, der Strom wird trotzdem bis zum Ende gelesen; eine Karte wird vorgemerkt und geht danach genau einmal raus", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const chat = await nachbau(page, ERÖFFNUNG, 6000, START_APP);
  await expect(chat.getByText("Ich bin dein Experte für den CRA.")).toBeVisible();
  const karten = chat.getByRole("group", { name: "Vorschläge für die nächste Frage" });
  // früh gezeigt: die ersten vier Fragen, obwohl der Strom noch gut 5 s offen ist
  await expect(karten.getByRole("button")).toHaveCount(4, { timeout: 3000 });
  await expect(chat.getByRole("status").filter({ hasText: /Antwort wird|Quellen werden/ })).toHaveCount(0);   // keine eigene Zeile, solange die Karten stehen
  await expect(chat.getByRole("button", { name: "Stoppen", exact: true })).toHaveCount(0);
  await expect(chat.getByText("Vorschläge werden vorbereitet …")).toHaveCount(0);
  await expect(chat.getByRole("button", { name: "Antwort nicht weiter abwarten" })).toBeVisible();
  await karten.getByRole("button", { name: "Wer muss melden?" }).click();
  await expect(chat.getByText("Deine Frage wird gesendet, sobald die Antwort fertig ist: „Wer muss melden?“")).toBeVisible();
  await karten.getByRole("button", { name: "Was gilt ab wann?" }).click();   // höchstens eine vorgemerkt
  expect(await anfragen(page)).toBe(1);
  // erst nach dem echten Ende: genau eine weitere Anfrage mit der Karte
  await expect(chat.getByText("Antwort Nummer 2.")).toBeVisible({ timeout: 8000 });
  await expect(chat.getByRole("button", { name: "Antwort nicht weiter abwarten" })).toHaveCount(0);   // Strom erst jetzt zu Ende
  await page.waitForTimeout(500);
  // Chat-Anfragen (mit Rolle); danach folgt nur noch die eigene Karten-Anfrage zu Antwort 2
  const chatAnfragen = await page.evaluate(() => (window as unknown as { __anfragen: string[] }).__anfragen.filter((b) => b.includes("Du bist Experte")).length);
  expect(chatAnfragen).toBe(2);
  const zweite = await page.evaluate(() => (window as unknown as { __anfragen: string[] }).__anfragen[1]);
  expect(zweite).toContain("Wer muss melden?");
  expect(zweite).not.toContain("Was gilt ab wann?");
});

test("Eröffnung: Karten erst, wenn vier Fragen fertig sind, bis dahin bleibt Stoppen", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const chat = await nachbau(page, "Ich bin dein Experte.\n\nFOLGEFRAGEN: Was gilt ab wann? | Wer muss melden? | Wie schnell", 5000, START_APP);
  await expect(chat.getByText("Ich bin dein Experte.")).toBeVisible();
  await page.waitForTimeout(2000);
  await expect(chat.getByRole("group", { name: "Vorschläge für die nächste Frage" })).toHaveCount(0);   // erst drei Fragen da (die dritte ohne „?“)
  await expect(chat.getByText("Vorschläge werden vorbereitet …")).toBeVisible();
  await expect(chat.getByRole("button", { name: "Stoppen", exact: true })).toBeVisible();
});

test("Eröffnung: „Antwort nicht weiter abwarten“ schickt die vorgemerkte Karte nicht, sie steht im Eingabefeld", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const chat = await nachbau(page, ERÖFFNUNG, 8000, START_APP);
  const karten = chat.getByRole("group", { name: "Vorschläge für die nächste Frage" });
  await expect(karten.getByRole("button")).toHaveCount(4, { timeout: 3000 });
  await karten.getByRole("button", { name: "Wer muss melden?" }).click();
  await chat.getByRole("button", { name: "Antwort nicht weiter abwarten" }).click();
  await expect(chat.getByLabel("Frage", { exact: true })).toHaveValue("Wer muss melden?");
  await page.waitForTimeout(1000);
  expect(await anfragen(page)).toBe(1);
});

test("Stoppen oder Fehler im Copilot-Gespräch: Die nächste Frage beginnt ein neues Gespräch mit vollem Kontext", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  // im Quelltext belegt: ohne Copilot gibt es kein Gespräch, das sich prüfen ließe
  await page.goto("/");
  const quelle = await page.evaluate(async () => (await fetch("/src/components/renderer/ChatView.tsx?raw")).text());
  expect(quelle).toMatch(/if \(z\.durchlaeufe && !\(e instanceof KiSimulation\)\) gespraech\.current = null;\\n\s*if \(e instanceof KiSimulation\)/);   // ?raw liefert Zeilenumbrüche als „\n“   // vor jeder Verzweigung: gilt für Stoppen und jeden Fehler
  expect(quelle).not.toMatch(/fertig: folgen \? \(opts\.start \? FOLGEN_START_FERTIG : FOLGEN_FERTIG\)/);   // der Chat beendet den Strom im Gespräch nie selbst
});

test("Quellen-Regel gilt in jedem Chat: Die Anfrage verlangt den Block „Quellen:“ am Ende, auch wenn der Prompt nichts dazu sagt", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const chat = await nachbau(page, MIT_QUELLEN, 10);
  await chat.getByLabel("Frage").fill("Welche Frist?");
  await chat.getByLabel("Frage").press("Enter");
  await expect(chat.getByText("Die Meldefrist beträgt 24 Stunden.")).toBeVisible();
  const body = await page.evaluate(() => (window as unknown as { __anfragen: string[] }).__anfragen[0]);
  expect(body).toContain("schließe sie mit einer eigenen Zeile „Quellen:“");
  expect(APP.steps[0].prompt).not.toContain("Quelle");
});

test("Neuer Chat-Baustein im Baukasten: Folgefragen als Karten sind an, Rückfragen auch, Eröffnung aus", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const p = await page.evaluate(async () => (await import("/src/lib/model.ts")).makeBlock("chat").props);
  expect(p).toMatchObject({ folgefragen: true, rueckfragen: true, autostart: false });
});

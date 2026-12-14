import { test, expect, type Page } from "@playwright/test";

/**
 * Folgefragen: Nach einer fertigen Antwort holt der Chat die Fragen in einer eigenen, kurzen Anfrage und zeigt sie als Karten;
 * ein Klick stellt die Frage. Die Person kann in der Zwischenzeit schon weiterarbeiten. Nur die Eröffnung bekommt die Zeile
 * FOLGEFRAGEN im Text der Antwort.
 */
const TEXT = "Die Vision 2035 steht auf Folie 12.";
const ERÖFFNUNG = `${TEXT}\n\nFOLGEFRAGEN: Welche Ziele gelten 2026? | Wie hängt der Masterplan damit zusammen? | Was ist mit den Annahmen?`;
const FOLGEN = [
  "FOLGEFRAGEN: Welche Ziele gelten 2026? | Wie hängt der Masterplan damit zusammen? | Was ist mit den Annahmen?",
  "FOLGEFRAGEN: Wer prüft die Annahmen? | Wann ist der nächste Review? | Wo liegen die Folien?",
];
const app = (folgefragen: boolean, autostart = false) => ({
  id: "folge-app", name: "Folge-Experte", bereich: "Recht", status: "freigegeben", version: 1,
  steps: [{ id: "s1", key: "experte", name: "Experte", rolle: "Du bist Experte.", prompt: "Verlauf:\n{{verlauf}}\n\nFrage: {{frage}}" }],
  blocks: [{ id: "p1", type: "seite", props: { titel: "Chat" }, children: [{ id: "c1", type: "chat", props: { titel: "Experte", quelle: "s1", begruessung: "Frag mich.", platzhalter: "Frage …", folgefragen, autostart } }] }],
});

/** verzug: Wartezeit in ms je Folgefragen-Anfrage (der Reihe nach); fehler: die Folgefragen-Anfrage scheitert */
async function kiNachbau(page: Page, a: ReturnType<typeof app>, opt: { verzug?: number[]; fehler?: boolean; zeile?: boolean } = {}) {
  const prompts: string[] = [];
  let folge = 0;
  await page.route("https://api.anthropic.com/**", async (route) => {
    const body = route.request().postDataJSON() as { system?: string; messages?: { content: string | { type: string; text?: string }[] }[] };
    const c = body?.messages?.[0]?.content ?? "";
    const prompt = `${typeof body.system === "string" ? body.system : JSON.stringify(body.system ?? "")}\n${typeof c === "string" ? c : c.map((t) => t.text ?? "").join("\n")}`;
    prompts.push(prompt);
    const istFolge = prompt.includes("Anschlussfragen für den Chat");
    let text = TEXT;
    if (prompt.includes("Gib die Einstiegsfragen nicht im Text aus") || (opt.zeile && !istFolge)) text = ERÖFFNUNG;
    if (istFolge) {
      const n = folge++;
      text = FOLGEN[Math.min(n, FOLGEN.length - 1)];
      if (opt.verzug?.[n]) await new Promise((r) => setTimeout(r, opt.verzug![n]));
      if (opt.fehler) { await route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "nein" } }) }).catch(() => {}); return; }
    }
    const ev = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    const sse = [
      ev("message_start", { message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }),
      ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }),
      ev("content_block_delta", { index: 0, delta: { type: "text_delta", text } }),
      ev("content_block_stop", { index: 0 }), ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 2 } }), ev("message_stop", {}),
    ].join("");
    // Der Browser kann die Anfrage inzwischen abgebrochen haben (neue Frage): dann ist die Route nicht mehr offen
    await route.fulfill({ status: 200, headers: { "content-type": "text/event-stream", "access-control-allow-origin": "*" }, body: sse }).catch(() => {});
  });
  await page.addInitScript((x) => { localStorage.setItem("kihub-anthropic-key", "sk-ant-test"); localStorage.setItem("kihub-apps-v3", JSON.stringify([x])); }, a);
  return prompts;
}

test("Folgefragen: eigene Anfrage nach der Antwort, Karten unter der Antwort, Klick stellt die Frage", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const prompts = await kiNachbau(page, app(true));
  await page.goto("/app/folge-app");
  const chat = page.locator(".o-chat");
  await chat.getByLabel("Frage", { exact: true }).fill("Was ist die Vision?");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.getByText(TEXT)).toBeVisible();
  const karten = chat.locator(".o-chat-karte");
  await expect(karten).toHaveCount(3);
  await expect(karten.first()).toHaveText("Welche Ziele gelten 2026?");
  await expect(chat.getByText("FOLGEFRAGEN")).toHaveCount(0);
  // Die Antwort bleibt frei von der Zeile: keine Regel in der Hauptanfrage, die Fragen kommen aus einer zweiten, kurzen
  expect(prompts.length).toBe(2);
  expect(prompts[0]).not.toContain("FOLGEFRAGEN:");
  expect(prompts[1]).toContain("Anschlussfragen für den Chat");
  expect(prompts[1]).toContain("Was ist die Vision?");
  expect(prompts[1]).toContain(TEXT);
  expect(prompts[1]).not.toContain("Du bist Experte.");   // ohne Rolle und Auszüge: kurz und schnell
  // Klick: Die Frage geht als nächste Frage raus; die neuen Vorschläge wiederholen die alten nicht
  await karten.first().click();
  await expect.poll(() => prompts.length).toBe(4);
  expect(prompts[2]).toContain("Welche Ziele gelten 2026?");
  expect(prompts[3]).toContain("Schon vorgeschlagen, nicht wiederholen");
  expect(prompts[3]).toContain("- Welche Ziele gelten 2026?");
  await expect(chat.locator(".o-chat-n.von-mensch").nth(1)).toHaveText("Welche Ziele gelten 2026?");
  await expect(chat.locator(".o-chat-karte")).toHaveCount(3);
  await expect(chat.locator(".o-chat-karte").first()).toHaveText("Wer prüft die Annahmen?");
});

test("Folgefragen: die Person muss auf die Karten nicht warten, ein Platzhalter zeigt sie an", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await kiNachbau(page, app(true), { verzug: [2000] });
  await page.goto("/app/folge-app");
  const chat = page.locator(".o-chat");
  await chat.getByLabel("Frage", { exact: true }).fill("Was ist die Vision?");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.getByText(TEXT)).toBeVisible();
  // Die Antwort ist fertig und der Chat frei, die Karten sind noch unterwegs
  await expect(chat.getByText("Vorschläge werden vorbereitet")).toBeVisible();
  await expect(chat.getByRole("button", { name: "Senden" })).toBeVisible();
  await expect(chat.getByRole("button", { name: /Stoppen|Stopp/ })).toHaveCount(0);
  await expect(chat.getByLabel("Frage", { exact: true })).toBeEnabled();
  await expect(chat.locator(".o-chat-karte")).toHaveCount(0);
  await expect(chat.locator(".o-chat-karte")).toHaveCount(3);
  await expect(chat.getByText("Vorschläge werden vorbereitet")).toHaveCount(0);
});

test("Folgefragen: eine neue Frage während des Wartens verwirft die alten Vorschläge", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await kiNachbau(page, app(true), { verzug: [2500] });
  await page.goto("/app/folge-app");
  const chat = page.locator(".o-chat");
  await chat.getByLabel("Frage", { exact: true }).fill("Was ist die Vision?");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.getByText("Vorschläge werden vorbereitet")).toBeVisible();
  await chat.getByLabel("Frage", { exact: true }).fill("Und der Masterplan?");
  await chat.getByRole("button", { name: "Senden" }).click();
  // Nur die Vorschläge zur zweiten Antwort erscheinen; die verspätete erste Antwort darf nichts mehr ändern
  await expect(chat.locator(".o-chat-karte")).toHaveCount(3);
  await expect(chat.locator(".o-chat-karte").first()).toHaveText("Wer prüft die Annahmen?");
  await page.waitForTimeout(3000);
  await expect(chat.locator(".o-chat-karte").first()).toHaveText("Wer prüft die Annahmen?");
  await expect(chat.locator(".o-chat-karte")).toHaveCount(3);
});

test("Folgefragen: scheitert die eigene Anfrage, gibt es keine Karten und der Chat geht normal weiter", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await kiNachbau(page, app(true), { fehler: true });
  await page.goto("/app/folge-app");
  const chat = page.locator(".o-chat");
  await chat.getByLabel("Frage", { exact: true }).fill("Was ist die Vision?");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.getByText(TEXT)).toBeVisible();
  await expect(chat.getByText("Vorschläge werden vorbereitet")).toHaveCount(0, { timeout: 15000 });
  await expect(chat.locator(".o-chat-karte")).toHaveCount(0);
  await expect(chat.locator(".o-err, .o-chat-fehler")).toHaveCount(0);
  await expect(chat.getByLabel("Frage", { exact: true })).toBeEnabled();
});

test("Folgefragen: schreibt Copilot die Zeile trotzdem (es merkt sich die Regel der Eröffnung), bleibt sie unsichtbar und ihre Fragen gelten", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const prompts = await kiNachbau(page, app(true), { zeile: true });
  await page.goto("/app/folge-app");
  const chat = page.locator(".o-chat");
  await chat.getByLabel("Frage", { exact: true }).fill("Was ist die Vision?");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.getByText(TEXT)).toBeVisible();
  await expect(chat.locator(".o-chat-karte")).toHaveCount(3);
  await expect(chat.locator(".o-chat-karte").first()).toHaveText("Welche Ziele gelten 2026?");
  await expect(chat.getByText("FOLGEFRAGEN")).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(prompts.length).toBe(1);   // die Fragen kamen schon mit der Antwort: keine zweite Anfrage
});

test("Folgefragen aus: keine Karten, keine zweite Anfrage", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const prompts = await kiNachbau(page, app(false));
  await page.goto("/app/folge-app");
  const chat = page.locator(".o-chat");
  await chat.getByLabel("Frage", { exact: true }).fill("Was ist die Vision?");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.getByText(TEXT)).toBeVisible();
  await page.waitForTimeout(800);
  expect(prompts.length).toBe(1);
  expect(prompts[0]).not.toContain("FOLGEFRAGEN");
  await expect(chat.locator(".o-chat-karte")).toHaveCount(0);
  await expect(chat.getByText("Vorschläge werden vorbereitet")).toHaveCount(0);
});

test("Folgefragen bei der Eröffnung: Einstiegsfragen als Karten aus der Zeile im Text, ohne zweite Anfrage", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const prompts = await kiNachbau(page, app(true, true));
  await page.goto("/app/folge-app");
  const chat = page.locator(".o-chat");
  await expect(chat.locator(".o-chat-karte")).toHaveCount(3);
  expect(prompts[0]).toContain("Gib die Einstiegsfragen nicht im Text aus");
  await page.waitForTimeout(500);
  expect(prompts.length).toBe(1);
});

test("Folgefragen: Anfrage und Auswertung (kurze Anfrage, Zeile oder Fragezeilen, nichts doppelt)", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const f = await import("/src/lib/folgefragen.ts");
    const lang = "Absatz zur Antwort. ".repeat(600);
    return {
      lang: f.folgefragenAnfrage({ chat: "CRA-Experte", frage: "Wie geht das?", antwort: lang }).length,
      mit: f.folgefragenAnfrage({ chat: "CRA-Experte", frage: "Wie geht das?", antwort: "Kurz.", vorher: ["Was ist das?"] }),
      zeile: f.folgefragenAusAntwort("FOLGEFRAGEN: Wie klassifiziere ich KBS? | Welche Nachweise brauche ich? | Wer unterstützt mich?"),
      liste: f.folgefragenAusAntwort("Hier drei Vorschläge:\n- Wie klassifiziere ich KBS?\n2. Welche Nachweise brauche ich?\nDas war es."),
      leer: f.folgefragenAusAntwort("Ich kann dazu nichts sagen."),
    };
  });
  expect(r.lang).toBeLessThan(4500);   // die Antwort wird gekürzt, die Anfrage bleibt klein
  expect(r.mit).toContain("Schon vorgeschlagen, nicht wiederholen:\n- Was ist das?");
  expect(r.mit).toContain("Schlage nichts nach");
  expect(r.zeile).toEqual(["Wie klassifiziere ich KBS?", "Welche Nachweise brauche ich?", "Wer unterstützt mich?"]);
  expect(r.liste).toEqual(["Wie klassifiziere ich KBS?", "Welche Nachweise brauche ich?"]);
  expect(r.leer).toEqual([]);
});

test("Folgefragen: vier anfordern, drei Karten – angefangene vierte Frage, schon gezeigte und doppelte zählen nicht", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const f = await import("/src/lib/folgefragen.ts");
    const vier = "FOLGEFRAGEN: Wer prüft das? | Wann kommt die Frist? | Was kostet das? | Wie melde ich?";
    const halb = "FOLGEFRAGEN: Wer prüft das? | Wann kommt die Frist? | Was kostet das? | Wie melde";
    const fertig = f.folgenAnfrageFertig([]), fertigMitVorher = f.folgenAnfrageFertig(["wer  prüft das?"]);
    return {
      prompt: f.folgefragenAnfrage({ chat: "CRA-Experte", frage: "Wie geht das?", antwort: "Kurz." }),
      vier: f.folgefragenKarten(vier),
      halb: f.folgefragenKarten(halb, [], true),
      vorher: f.folgefragenKarten(vier, ["wer  prüft das?"]),
      vorherHalb: f.folgefragenKarten(halb, ["Wer prüft das?"], true),
      doppelt: f.folgefragenKarten("FOLGEFRAGEN: Wer prüft das? | wer prüft das? | Was kostet das?"),
      natuerlich: f.folgefragenKarten("FOLGEFRAGEN: Wer prüft das? | Wann kommt die Frist | Was kostet das"),
      fertigHalb: fertig.pruefen(halb),
      fertigDritteHalb: fertig.pruefen("FOLGEFRAGEN: Wer prüft das? | Wann kommt die Frist? | Was kos"),
      gleich: fertig.vergleich(halb) === fertig.vergleich(`${halb} ich das`),
      anders: fertig.vergleich(halb) === fertig.vergleich("FOLGEFRAGEN: Wer prüft das? | Wann kommt die Frist? | Was kostet es?"),
      vorherHalbFertig: fertigMitVorher.pruefen(halb),
      vorherVierFertig: fertigMitVorher.pruefen(vier),
    };
  });
  expect(r.prompt).toContain("<Frage 1> | <Frage 2> | <Frage 3> | <Frage 4>");
  expect(r.prompt).toContain("vier sehr kurze Fragen");
  expect(r.vier).toEqual(["Wer prüft das?", "Wann kommt die Frist?", "Was kostet das?"]);
  expect(r.halb).toEqual(["Wer prüft das?", "Wann kommt die Frist?", "Was kostet das?"]);
  expect(r.vorher).toEqual(["Wann kommt die Frist?", "Was kostet das?", "Wie melde ich?"]);
  expect(r.vorherHalb).toEqual(["Wann kommt die Frist?", "Was kostet das?"]);   // die angefangene vierte zählt nicht
  expect(r.doppelt).toEqual(["Wer prüft das?", "Was kostet das?"]);
  expect(r.natuerlich).toEqual(["Wer prüft das?", "Wann kommt die Frist", "Was kostet das"]);   // Strom zu Ende: wie bisher
  expect(r.fertigHalb).toBe(true);           // drei vollständige reichen, die vierte darf noch wachsen
  expect(r.fertigDritteHalb).toBe(false);
  expect(r.gleich).toBe(true);               // die wachsende vierte ändert den Vergleichswert nicht
  expect(r.anders).toBe(false);
  expect(r.vorherHalbFertig).toBe(false);    // eine schon gezeigte zählt nicht, die vierte muss dann fertig sein
  expect(r.vorherVierFertig).toBe(true);
});

test("Folgefragen nach gespeicherter Antwort: offene Karten von vorher und passende häufige Fragen, nichts doppelt", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const a = app(true, true);
  (a.steps[0] as Record<string, unknown>).faq = { eintraege: [
    { id: "f1", frage: "Welche Ziele gelten 2026?", varianten: [], antwort: "Die Ziele 2026 stehen auf Folie 14.", datum: "2026-10-10", quelle: "hand" },
    { id: "f2", frage: "Welche Ziele gelten 2027?", varianten: [], antwort: "Folie 15.", datum: "2026-10-10", quelle: "hand" },
    { id: "f3", frage: "Wer verantwortet den Masterplan?", varianten: [], antwort: "Die Geschäftsleitung.", datum: "2026-10-10", quelle: "hand" },
  ] };
  const prompts = await kiNachbau(page, a);
  await page.goto("/app/folge-app");
  const chat = page.locator(".o-chat");
  await expect(chat.locator(".o-chat-karte")).toHaveCount(3);
  // Eine Frage tippen, die zu einer gespeicherten Antwort passt: sofort beantwortet, ohne KI
  await chat.getByLabel("Frage", { exact: true }).fill("Welche Ziele gelten 2026?");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.getByText("Die Ziele 2026 stehen auf Folie 14.")).toBeVisible();
  expect(prompts.length).toBe(1);   // nur die Eröffnung ging an die KI
  const karten = chat.locator(".o-chat-karte");
  await expect(karten).toHaveCount(3);
  const texte = await karten.allInnerTexts();
  expect(texte).not.toContain("Welche Ziele gelten 2026?");                 // schon gestellt
  expect(texte).toContain("Wie hängt der Masterplan damit zusammen?");      // offene Karte von vorher
  expect(texte).toContain("Welche Ziele gelten 2027?");                     // passende häufige Frage
  expect(new Set(texte).size).toBe(3);
});

test("Folgefragen: steht der Quellenblock und tut sich nichts mehr, startet die Anfrage schon vor dem Ende der Antwort", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const prompts = await kiNachbau(page, app(true));
  // Hauptantwort als offener Strom: Text mit Quellenblock sofort, das Ende erst nach 5 s (wie Copilot, das die Quellenzeilen noch abschließt)
  await page.addInitScript(() => {
    const orig = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
      const body = typeof init?.body === "string" ? init.body : "";
      if (!url.includes("api.anthropic.com") || body.includes("Anschlussfragen für den Chat")) return orig(input, init);
      const ev = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
      const text = "Die Vision 2035 steht auf Folie 12.\n\nQuellen:\n\n- [Masterplan, Folie 12](https://example.org/masterplan.pptx)";
      const enc = new TextEncoder();
      const strom = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(enc.encode([
            ev("message_start", { message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }),
            ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }),
            ev("content_block_delta", { index: 0, delta: { type: "text_delta", text } }),
          ].join("")));
          setTimeout(() => { c.enqueue(enc.encode([ev("content_block_stop", { index: 0 }), ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 2 } }), ev("message_stop", {})].join(""))); c.close(); }, 5000);
        },
      });
      return new Response(strom, { status: 200, headers: { "content-type": "text/event-stream" } });
    };
  });
  await page.goto("/app/folge-app");
  const chat = page.locator(".o-chat");
  await chat.getByLabel("Frage", { exact: true }).fill("Was ist die Vision?");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.getByText("Die Vision 2035 steht auf Folie 12.")).toBeVisible();
  // Vor dem Ende der Antwort (5 s) ist die Folgefragen-Anfrage schon rausgegangen, der Chat ist noch beschäftigt
  await expect.poll(() => prompts.length, { timeout: 4500 }).toBe(1);
  expect(prompts[0]).toContain("Anschlussfragen für den Chat");
  expect(prompts[0]).toContain("Die Vision 2035 steht auf Folie 12.");
  expect(prompts[0]).not.toContain("example.org");   // der Quellenblock geht nicht mit in die Karten-Anfrage
  await expect(chat.locator(".o-chat-karte")).toHaveCount(0);
  // Mit dem Ende der Antwort sind die Karten sofort da, ohne zweite Anfrage
  await expect(chat.locator(".o-chat-karte")).toHaveCount(3, { timeout: 8000 });
  expect(prompts.length).toBe(1);
  await expect(chat.getByText("FOLGEFRAGEN")).toHaveCount(0);
});

test("Folgefragen: Quellenblock am Ende erkennen, schon beim Beginn, mitten im Text nicht", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const { endetMitQuellen: e, ohneQuellenblock: o, quellenBlock: q } = await import("/src/lib/folgefragen.ts");
    return {
      fertig: e("Antwort.\n\nQuellen:\n\n- [A, Abschnitt 1](https://x.org/a.docx)\n- [B](https://x.org/b.md)"),
      fett: e("Antwort.\n\n**Quellen:**\n* [A](https://x.org/a.docx)"),
      ueberschrift: e("Antwort.\n\n### Quellen\n\n- [A](https://x.org/a.docx)"),
      angefangen: e("Antwort.\n\nQuellen:\n\n- [A](https://x.org/a.docx)\n- [B](https://x.org/b"),
      nurStrich: e("Antwort.\n\nQuellen:\n\n- [A](https://x.org/a.docx)\n-"),
      nurMarke: e("Antwort.\n\nQuellen:"),
      einzeilig: e("Antwort.\n\nQuelle: [CRA FAQ, Kapitel 6](https://x.org/faq.md)"),
      klammer: e("Antwort.\n\nQuellen (Dokumentenstand):\n\n* [A, Stand 29.09.2026](https://x.org/a.md)\n* Verordnung (EU) 2024/2847, Art. 14"),
      klammerFett: e("Antwort.\n\n**Quellen (Stand 07.07.2026):**\n- [A](https://x.org/a.docx)"),
      klammerAngefangen: e("Antwort.\n\nQuellen (Dokumen"),
      klammerSatz: e("Antwort.\n\nQuellen (siehe oben) sind wichtig"),
      ohne: e("Antwort ohne Quellen, mitten im Text (Art. 14)"),
      danach: e("Quellen:\n- [A](https://x.org/a)\n\nNoch ein Absatz danach."),
      satz: e("Antwort.\n\nQuellen sind wichtig"),
      wort: e("Antwort.\n\nQuellenangaben folgen"),
      nurQuellen: e("Quellen:\n- [A](https://x.org/a)"),
      haupt: o("Antwort mit Text.\n\nQuellen:\n\n- [A](https://x.org/a)"),
      ohneBlock: o("Nur Text."),
      teil: q("Antwort.\n\nQuelle: [A](https://x.org/a)")?.quellen,
    };
  });
  expect(r.fertig).toBe(true);
  expect(r.fett).toBe(true);
  expect(r.ueberschrift).toBe(true);
  expect(r.angefangen).toBe(true);   // letzter Link noch unvollständig: der Hauptteil steht schon (gemessen #208)
  expect(r.nurStrich).toBe(true);    // nächster Eintrag gerade begonnen
  expect(r.nurMarke).toBe(true);
  expect(r.einzeilig).toBe(true);
  expect(r.klammer).toBe(true);           // so live geschrieben: „Quellen (Dokumentenstand):“
  expect(r.klammerFett).toBe(true);
  expect(r.klammerAngefangen).toBe(true); // Klammer wächst noch: der Block bleibt erkannt, die Ruhe läuft weiter
  expect(r.klammerSatz).toBe(false);
  expect(r.ohne).toBe(false);
  expect(r.danach).toBe(false);      // nach „Quellen:“ kommt wieder Fließtext: kein Quellenblock am Ende
  expect(r.satz).toBe(false);
  expect(r.wort).toBe(false);
  expect(r.nurQuellen).toBe(false);  // ohne Hauptteil keine Antwort
  expect(r.haupt).toBe("Antwort mit Text.");
  expect(r.ohneBlock).toBe("Nur Text.");
  expect(r.teil).toBe("Quelle: [A](https://x.org/a)");
});

test("Folgefragen: Frühstart schon beim Beginn des Quellenblocks, wachsende Quellenzeilen setzen den Zeitgeber nicht zurück", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const prompts = await kiNachbau(page, app(true));
  // Wie Copilot (#208): Text und Beginn des Quellenblocks sofort, dann wächst der letzte Link alle 400 ms, das Ende erst nach 6 s
  await page.addInitScript(() => {
    const orig = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
      const body = typeof init?.body === "string" ? init.body : "";
      if (!url.includes("api.anthropic.com") || body.includes("Anschlussfragen für den Chat")) return orig(input, init);
      const ev = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
      const delta = (text: string) => ev("content_block_delta", { index: 0, delta: { type: "text_delta", text } });
      const enc = new TextEncoder();
      const strom = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(enc.encode([
            ev("message_start", { message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }),
            ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }),
            delta("Die Vision 2035 steht auf Folie 12.\n\nQuellen:\n\n- [Masterplan, Folie 12](https://example.org/"),
          ].join("")));
          let n = 0;
          const takt = setInterval(() => { c.enqueue(enc.encode(delta(`teil${n++}/`))); }, 400);
          setTimeout(() => { clearInterval(takt); c.enqueue(enc.encode([delta("masterplan.pptx)"), ev("content_block_stop", { index: 0 }), ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 2 } }), ev("message_stop", {})].join(""))); c.close(); }, 6000);
        },
      });
      return new Response(strom, { status: 200, headers: { "content-type": "text/event-stream" } });
    };
  });
  await page.goto("/app/folge-app");
  const chat = page.locator(".o-chat");
  await chat.getByLabel("Frage", { exact: true }).fill("Was ist die Vision?");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.getByText("Die Vision 2035 steht auf Folie 12.")).toBeVisible();
  const ab = Date.now();
  // Der Link wächst alle 400 ms, trotzdem geht die Karten-Anfrage etwa 2 s nach dem Beginn des Quellenblocks raus, lange vor dem Ende (6 s)
  await expect.poll(() => prompts.length, { timeout: 4000 }).toBe(1);
  expect(Date.now() - ab).toBeLessThan(4000);
  expect(prompts[0]).toContain("Die Vision 2035 steht auf Folie 12.");
  expect(prompts[0]).not.toContain("example.org");
  expect(prompts[0]).not.toContain("Quellen:");
  await expect(chat.locator(".o-chat-karte")).toHaveCount(3, { timeout: 8000 });
  expect(prompts.length).toBe(1);
  // Diagnose: Die Zeiten nennen den frühen Start und die Fragen der Karten-Anfrage
  await chat.getByText("Was die KI bekommen hat").first().click();
  const zeile = chat.locator(".o-chat-diagnose li", { hasText: "Zeiten:" }).first();
  await expect(zeile).toContainText("schon vor dem Ende der Antwort gestartet");
  await expect(zeile).toContainText("Fragen fertig bei");
});

test("Eröffnung: fünf Fragen verlangt, fertig mit den ersten vier, die wachsende fünfte zählt nicht", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const f = await import("/src/lib/folgefragen.ts");
    const vier = "Hallo, ich bin dein Experte.\n\nFOLGEFRAGEN: Was gilt ab wann? | Wer ist betroffen? | Welche Nachweise? | Wer hilft mir?";
    const fertig = f.folgenZeileFertig(f.START_KARTEN, 800);
    return {
      start: f.FOLGEFRAGEN_START,
      fuenf: f.folgefragenAus(`${vier} | Was kostet das?`).fragen,
      halbFuenf: fertig.pruefen(`${vier} | Was kos`),
      halbVier: fertig.pruefen("Hallo.\n\nFOLGEFRAGEN: Was gilt ab wann? | Wer ist betroffen? | Welche Nachweise? | Wer hi"),
      drei: fertig.pruefen("Hallo.\n\nFOLGEFRAGEN: Was gilt ab wann? | Wer ist betroffen? | Welche Nachweise?"),
      gleich: fertig.vergleich(`${vier} | Was`) === fertig.vergleich(`${vier} | Was kostet`),
      textAnders: fertig.vergleich(vier) === fertig.vergleich(vier.replace("Hallo", "Hallo und willkommen")),
      ruhe: fertig.ruheMs,
    };
  });
  expect(r.start).toContain("<Frage 4> | <Frage 5>");
  expect(r.start).toContain("deine vier Einstiegsfragen, danach eine weitere");
  expect(r.fuenf).toEqual(["Was gilt ab wann?", "Wer ist betroffen?", "Welche Nachweise?", "Wer hilft mir?"]);   // gezeigt werden vier
  expect(r.halbFuenf).toBe(true);
  expect(r.halbVier).toBe(false);
  expect(r.drei).toBe(false);
  expect(r.gleich).toBe(true);
  expect(r.textAnders).toBe(false);
  expect(r.ruhe).toBe(800);
});

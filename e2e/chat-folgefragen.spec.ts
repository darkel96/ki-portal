import { test, expect, type Page } from "@playwright/test";

/** Folgefragen: Der Experte liefert eine letzte Zeile FOLGEFRAGEN, der Chat zeigt sie als Karten; ein Klick stellt die Frage */
const ANTWORT = "Die Vision 2035 steht auf Folie 12.\n\nFOLGEFRAGEN: Welche Ziele gelten 2026? | Wie hängt der Masterplan damit zusammen? | Was ist mit den Annahmen?";
const app = (folgefragen: boolean, autostart = false) => ({
  id: "folge-app", name: "Folge-Experte", bereich: "Recht", status: "freigegeben", version: 1,
  steps: [{ id: "s1", key: "experte", name: "Experte", rolle: "Du bist Experte.", prompt: "Verlauf:\n{{verlauf}}\n\nFrage: {{frage}}" }],
  blocks: [{ id: "p1", type: "seite", props: { titel: "Chat" }, children: [{ id: "c1", type: "chat", props: { titel: "Experte", quelle: "s1", begruessung: "Frag mich.", platzhalter: "Frage …", folgefragen, autostart } }] }],
});

async function kiNachbau(page: Page, a: ReturnType<typeof app>) {
  const prompts: string[] = [];
  await page.route("https://api.anthropic.com/**", async (route) => {
    const body = route.request().postDataJSON() as { system?: string; messages?: { content: string | { type: string; text?: string }[] }[] };
    const c = body?.messages?.[0]?.content ?? "";
    prompts.push(`${typeof body.system === "string" ? body.system : JSON.stringify(body.system ?? "")}\n${typeof c === "string" ? c : c.map((t) => t.text ?? "").join("\n")}`);
    const ev = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    const sse = [
      ev("message_start", { message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }),
      ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }),
      ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: ANTWORT } }),
      ev("content_block_stop", { index: 0 }), ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 2 } }), ev("message_stop", {}),
    ].join("");
    await route.fulfill({ status: 200, headers: { "content-type": "text/event-stream", "access-control-allow-origin": "*" }, body: sse });
  });
  await page.addInitScript((x) => { localStorage.setItem("kihub-anthropic-key", "sk-ant-test"); localStorage.setItem("kihub-apps-v3", JSON.stringify([x])); }, a);
  return prompts;
}

test("Folgefragen: Karten unter der Antwort, Zeile unsichtbar, Klick stellt die Frage", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const prompts = await kiNachbau(page, app(true));
  await page.goto("/app/folge-app");
  const chat = page.locator(".o-chat");
  await chat.getByLabel("Frage", { exact: true }).fill("Was ist die Vision?");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.getByText("Die Vision 2035 steht auf Folie 12.")).toBeVisible();
  expect(prompts[0]).toContain("FOLGEFRAGEN:");   // die Regel ging an die KI
  await expect(chat.getByText("FOLGEFRAGEN")).toHaveCount(0);
  const karten = chat.locator(".o-chat-karte");
  await expect(karten).toHaveCount(3);
  await expect(karten.first()).toHaveText("Welche Ziele gelten 2026?");
  // Klick: Die Frage geht als nächste Frage raus, die alten Karten verschwinden und neue kommen
  await karten.first().click();
  await expect.poll(() => prompts.length).toBe(2);
  expect(prompts[1]).toContain("Welche Ziele gelten 2026?");
  await expect(chat.locator(".o-chat-n.von-mensch").nth(1)).toHaveText("Welche Ziele gelten 2026?");
  await expect(chat.locator(".o-chat-karte")).toHaveCount(3);
});

test("Folgefragen aus: keine Karten, keine Regel in der Anfrage", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const prompts = await kiNachbau(page, app(false));
  await page.goto("/app/folge-app");
  const chat = page.locator(".o-chat");
  await chat.getByLabel("Frage", { exact: true }).fill("Was ist die Vision?");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.getByText("Die Vision 2035 steht auf Folie 12.")).toBeVisible();
  expect(prompts[0]).not.toContain("Folgefragen: Beende jede Antwort");
  await expect(chat.locator(".o-chat-karte")).toHaveCount(0);
});

test("Folgefragen bei der Eröffnung: Einstiegsfragen als Karten", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const prompts = await kiNachbau(page, app(true, true));
  await page.goto("/app/folge-app");
  const chat = page.locator(".o-chat");
  await expect(chat.locator(".o-chat-karte")).toHaveCount(3);
  expect(prompts[0]).toContain("Gib die Einstiegsfragen nicht im Text aus");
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

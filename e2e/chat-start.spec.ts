import { test, expect, type Page } from "@playwright/test";

/** Chat-Eröffnung: Mit „autostart“ eröffnet der Experte das Gespräch selbst (Abschnitt START der Rolle), ohne Frage der Person */
const GRUSS = "Ich bin dein Experte für Chancen. Meine Grenzen: Umsetzungsstand und Budgets kenne ich nicht.";
const app = (autostart: boolean) => ({
  id: "start-app", name: "Start-Experte", bereich: "Recht", status: "freigegeben", version: 1,
  steps: [{ id: "s1", key: "experte", name: "Experte", rolle: "Du bist Experte.\n\nSTART\nBeim ersten Kontakt: Rolle bestätigen.", prompt: "Verlauf:\n{{verlauf}}\n\nFrage: {{frage}}" }],
  blocks: [{ id: "p1", type: "seite", props: { titel: "Chat" }, children: [{ id: "c1", type: "chat", props: { titel: "Experte", quelle: "s1", begruessung: "Frag mich.", platzhalter: "Frage …", autostart } }] }],
});

async function kiNachbau(page: Page, autostart: boolean) {
  const prompts: string[] = [];
  await page.route("https://api.anthropic.com/**", async (route) => {
    const body = route.request().postDataJSON() as { messages?: { content: string | { type: string; text?: string }[] }[] };
    const c = body?.messages?.[0]?.content ?? "";
    prompts.push(typeof c === "string" ? c : c.map((t) => t.text ?? "").join("\n"));
    const ev = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    const sse = [
      ev("message_start", { message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }),
      ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }),
      ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: GRUSS } }),
      ev("content_block_stop", { index: 0 }), ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 2 } }), ev("message_stop", {}),
    ].join("");
    await route.fulfill({ status: 200, headers: { "content-type": "text/event-stream", "access-control-allow-origin": "*" }, body: sse });
  });
  await page.addInitScript((a) => { localStorage.setItem("kihub-anthropic-key", "sk-ant-test"); localStorage.setItem("kihub-apps-v3", JSON.stringify([a])); }, app(autostart));
  return prompts;
}

test("Chat mit Autostart: Experte eröffnet beim Öffnen und bei „Neu beginnen“, ohne Bewertung", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const prompts = await kiNachbau(page, true);
  await page.goto("/app/start-app");
  const chat = page.locator(".o-chat");
  await expect(chat.getByText(GRUSS)).toBeVisible();
  expect(prompts).toHaveLength(1);
  expect(prompts[0]).toContain("Der Chat wurde gerade geöffnet");
  await expect(chat.getByText("Frag mich.")).toHaveCount(0);   // keine feste Begrüßung daneben
  await expect(chat.locator(".o-chat-n.von-mensch")).toHaveCount(0);
  await expect(chat.getByRole("button", { name: "Antwort war hilfreich" })).toHaveCount(0);
  await expect(chat.getByText("Vermerkt: keine Fundstelle")).toHaveCount(0);
  // Neu beginnen: eine zweite Eröffnung
  await chat.getByRole("button", { name: "Neu beginnen" }).click();
  await expect.poll(() => prompts.length).toBe(2);
  await expect(chat.getByText(GRUSS)).toBeVisible();
  // Eine Frage danach läuft wie gewohnt
  await chat.getByLabel("Frage", { exact: true }).fill("Was sind Chancen?");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect.poll(() => prompts.length).toBe(3);
  expect(prompts[2]).toContain("Was sind Chancen?");
});

test("Chat ohne Autostart zeigt nur die feste Begrüßung und fragt die KI nicht", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const prompts = await kiNachbau(page, false);
  await page.goto("/app/start-app");
  await expect(page.locator(".o-chat").getByText("Frag mich.")).toBeVisible();
  await page.waitForTimeout(500);
  expect(prompts).toHaveLength(0);
});

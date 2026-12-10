import { test, expect } from "@playwright/test";

/** Zeiten je Chat-Antwort: erscheinen in der Diagnose unter der Antwort (nur Zahlen) */
const APP = {
  id: "zeit-app", name: "Zeit-Experte", bereich: "Recht", status: "freigegeben", version: 1,
  steps: [{ id: "s1", key: "experte", name: "Experte", rolle: "Du bist Experte.", prompt: "Verlauf:\n{{verlauf}}\n\nFrage: {{frage}}" }],
  blocks: [{ id: "p1", type: "seite", props: { titel: "Chat" }, children: [{ id: "c1", type: "chat", props: { titel: "Experte", quelle: "s1", begruessung: "Frag mich.", platzhalter: "Frage …" } }] }],
};

test("Zeiten stehen in der Diagnose unter der Antwort", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.route("https://api.anthropic.com/**", async (route) => {
    const ev = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    const sse = [
      ev("message_start", { message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }),
      ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }),
      ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: "Eine kurze Antwort." } }),
      ev("content_block_stop", { index: 0 }), ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 2 } }), ev("message_stop", {}),
    ].join("");
    await route.fulfill({ status: 200, headers: { "content-type": "text/event-stream", "access-control-allow-origin": "*" }, body: sse });
  });
  await page.addInitScript((a) => { localStorage.setItem("kihub-anthropic-key", "sk-ant-test"); localStorage.setItem("kihub-apps-v3", JSON.stringify([a])); }, APP);
  await page.goto("/app/zeit-app");
  const chat = page.locator(".o-chat");
  await chat.getByLabel("Frage", { exact: true }).fill("Was ist die Vision?");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.getByText("Eine kurze Antwort.")).toBeVisible();
  await chat.getByText("Was die KI bekommen hat").click();
  const zeile = chat.locator(".o-chat-diagnose li", { hasText: "Zeiten:" });
  await expect(zeile).toBeVisible();
  await expect(zeile).toContainText("bis zum ersten Wort");
  await expect(zeile).toContainText("Vorbereitung");
  await expect(zeile).toContainText("gesamt");
  await expect(zeile).toContainText("längste Pause beim Schreiben");
  await expect(zeile).toContainText("19 Zeichen Antwort");
});

test("Zeiten: mit Folgefragen steht der Karten-Nachlauf in der Diagnose, ohne nicht", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const antworten = ["Eine kurze Antwort.\nFOLGEFRAGEN: Und dann? | Warum? | Wie viel?", "Noch eine Antwort ohne Karten."];
  let n = 0;
  await page.route("https://api.anthropic.com/**", async (route) => {
    const text = antworten[Math.min(n++, antworten.length - 1)];
    const ev = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    const sse = [
      ev("message_start", { message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }),
      ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }),
      ev("content_block_delta", { index: 0, delta: { type: "text_delta", text } }),
      ev("content_block_stop", { index: 0 }), ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 2 } }), ev("message_stop", {}),
    ].join("");
    await route.fulfill({ status: 200, headers: { "content-type": "text/event-stream", "access-control-allow-origin": "*" }, body: sse });
  });
  const mitKarten = { ...APP, blocks: [{ ...APP.blocks[0], children: [{ ...APP.blocks[0].children[0], props: { ...APP.blocks[0].children[0].props, folgefragen: true } }] }] };
  await page.addInitScript((a) => { localStorage.setItem("kihub-anthropic-key", "sk-ant-test"); localStorage.setItem("kihub-apps-v3", JSON.stringify([a])); }, mitKarten);
  await page.goto("/app/zeit-app");
  const chat = page.locator(".o-chat");
  await chat.getByLabel("Frage", { exact: true }).fill("Erste Frage");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.locator(".o-chat-karte")).toHaveCount(3);
  await chat.getByText("Was die KI bekommen hat").first().click();
  await expect(chat.locator(".o-chat-diagnose li", { hasText: "Zeiten:" }).first()).toContainText("Karten-Nachlauf");
  await chat.getByLabel("Frage", { exact: true }).fill("Zweite Frage");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.getByText("Noch eine Antwort ohne Karten.")).toBeVisible();
  await chat.getByText("Was die KI bekommen hat").last().click();
  await expect(chat.locator(".o-chat-diagnose li", { hasText: "Zeiten:" }).last()).not.toContainText("Karten-Nachlauf");
});

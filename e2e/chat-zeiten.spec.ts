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

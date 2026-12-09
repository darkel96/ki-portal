import { test, expect, type Page } from "@playwright/test";

/** Knöpfe unter der letzten Antwort: Neu schreiben, Kürzer, Ausführlicher; Anzeige beim Mitschreiben */
const APP = {
  id: "nb-app", name: "Nachbessern-Experte", bereich: "Recht", status: "freigegeben", version: 1,
  steps: [{ id: "s1", key: "experte", name: "Experte", rolle: "Du bist Experte.", prompt: "Verlauf:\n{{verlauf}}\n\nFrage: {{frage}}" }],
  blocks: [{ id: "p1", type: "seite", props: { titel: "Chat" }, children: [{ id: "c1", type: "chat", props: { titel: "Experte", quelle: "s1", begruessung: "Frag mich.", platzhalter: "Frage …" } }] }],
};

async function kiNachbau(page: Page) {
  const prompts: string[] = [];
  let n = 0;
  await page.route("https://api.anthropic.com/**", async (route) => {
    const body = route.request().postDataJSON() as { messages?: { content: string | { type: string; text?: string }[] }[] };
    const c = body?.messages?.[0]?.content ?? "";
    prompts.push(typeof c === "string" ? c : c.map((t) => t.text ?? "").join("\n"));
    n++;
    const teile = ["Antwort ", "Nummer ", String(n), "."];
    const ev = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    const sse = [
      ev("message_start", { message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }),
      ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }),
      ...teile.map((t) => ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: t } })),
      ev("content_block_stop", { index: 0 }), ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 2 } }), ev("message_stop", {}),
    ].join("");
    await route.fulfill({ status: 200, headers: { "content-type": "text/event-stream", "access-control-allow-origin": "*" }, body: sse });
  });
  await page.addInitScript((a) => { localStorage.setItem("kihub-anthropic-key", "sk-ant-test"); localStorage.setItem("kihub-apps-v3", JSON.stringify([a])); }, APP);
  return prompts;
}

test("Antwort anpassen: Neu schreiben ersetzt die Antwort, Kürzer und Ausführlicher fragen nach; Text kommt vollständig an", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const prompts = await kiNachbau(page);
  await page.goto("/app/nb-app");
  const chat = page.locator(".o-chat");
  await expect(chat.getByRole("group", { name: "Antwort anpassen" })).toHaveCount(0);   // vor der ersten Antwort nichts
  await chat.getByLabel("Frage", { exact: true }).fill("Was ist die Vision?");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.getByText("Antwort Nummer 1.")).toBeVisible();   // alle Stücke sind angekommen
  // Neu schreiben: dieselbe Frage noch einmal, es bleibt bei einer Frage und einer Antwort
  await chat.getByRole("button", { name: "Neu schreiben" }).click();
  await expect(chat.getByText("Antwort Nummer 2.")).toBeVisible();
  expect(prompts[1]).toContain("Was ist die Vision?");
  await expect(chat.locator(".o-chat-n.von-mensch")).toHaveCount(1);
  await expect(chat.getByText("Antwort Nummer 1.")).toHaveCount(0);
  // Kürzer und Ausführlicher
  await chat.getByRole("button", { name: "Kürzer" }).click();
  await expect(chat.getByText("Antwort Nummer 3.")).toBeVisible();
  expect(prompts[2]).toContain("Bitte kürzer");
  await chat.getByRole("button", { name: "Ausführlicher" }).click();
  await expect(chat.getByText("Antwort Nummer 4.")).toBeVisible();
  expect(prompts[3]).toContain("Bitte ausführlicher");
  // Die Knöpfe stehen nur unter der letzten Antwort
  await expect(chat.getByRole("group", { name: "Antwort anpassen" })).toHaveCount(1);
});

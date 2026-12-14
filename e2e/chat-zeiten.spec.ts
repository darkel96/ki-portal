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

test("Zeiten: bei Rückfragen stehen Zahl und Stand der Rückfrage-Zeilen im Karten-Nachlauf", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.route("https://api.anthropic.com/**", async (route) => {
    const ev = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    const delta = (text: string) => ev("content_block_delta", { index: 0, delta: { type: "text_delta", text } });
    const sse = [
      ev("message_start", { message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }),
      ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }),
      delta("Dazu brauche ich ein paar Angaben.\n"), delta("RÜCKFRAGE: Welches Produkt? :: A | B\n"), delta("RÜCKFRAGE: Wie heißt das Projekt?"),
      ev("content_block_stop", { index: 0 }), ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 2 } }), ev("message_stop", {}),
    ].join("");
    await route.fulfill({ status: 200, headers: { "content-type": "text/event-stream", "access-control-allow-origin": "*" }, body: sse });
  });
  await page.addInitScript((a) => { localStorage.setItem("kihub-anthropic-key", "sk-ant-test"); localStorage.setItem("kihub-apps-v3", JSON.stringify([a])); }, APP);
  await page.goto("/app/zeit-app");
  const chat = page.locator(".o-chat");
  await chat.getByLabel("Frage", { exact: true }).fill("Was gilt für uns?");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.getByText("Welches Produkt?")).toBeVisible();
  await chat.getByText("Was die KI bekommen hat").first().click();
  const zeile = chat.locator(".o-chat-diagnose li", { hasText: "Zeiten:" });
  await expect(zeile).toContainText("Karten-Nachlauf");
  await expect(zeile).toContainText("2 Karten-Zeilen geschrieben, 1 fertig");
  await expect(zeile).toContainText("Inhalt stand nach");
  await expect(zeile).not.toContainText("Welches Produkt");   // nie Inhalte
});

test("Zeiten: mit Folgefragen steht die Zeit der Vorschläge in der Diagnose, ohne nicht", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  let n = 0;
  await page.route("https://api.anthropic.com/**", async (route) => {
    // Die Vorschläge kommen aus einer eigenen Anfrage; die Antworten selbst enthalten keine Zeile
    const body = route.request().postDataJSON() as { messages?: { content: string | { text?: string }[] }[] };
    const c = body?.messages?.[0]?.content ?? "";
    const folge = (typeof c === "string" ? c : c.map((t) => t.text ?? "").join("\n")).includes("Anschlussfragen für den Chat");
    const text = folge ? "FOLGEFRAGEN: Und dann? | Warum? | Wie viel?" : n++ === 0 ? "Eine kurze Antwort." : "Noch eine Antwort ohne Karten.";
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
  const erste = chat.locator(".o-chat-diagnose li", { hasText: "Zeiten:" }).first();
  await expect(erste).toContainText("Vorschläge nach dem Ende der Antwort");
  await expect(erste).toContainText("Karten-Anfrage gesamt");   // die Phasen der Karten-Anfrage selbst
  await expect(erste).not.toContainText("Karten-Nachlauf");   // die Antwort selbst wartet nicht mehr auf die Zeile
  await chat.getByLabel("Frage", { exact: true }).fill("Zweite Frage");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.getByText("Noch eine Antwort ohne Karten.")).toBeVisible();
  // Dieselben Vorschläge wie zuvor kommen nicht noch einmal: die zweite Antwort bekommt keine Karten
  await expect(chat.getByText("Vorschläge werden vorbereitet")).toHaveCount(0);
  await expect(chat.locator(".o-chat-karte")).toHaveCount(0);
  await chat.getByText("Was die KI bekommen hat").last().click();
  await expect(chat.locator(".o-chat-diagnose li", { hasText: "Zeiten:" }).last()).not.toContainText("Karten-Nachlauf");
});

import { test, expect } from "@playwright/test";

/** Im weitergeführten Copilot-Gespräch geht die Rolle nur mit der ersten Nachricht mit: die Feinjustierung wird bei jeder Frage wiederholt */
test("Feinjustierung: Erinnerung nur mit Bibliotheksagent, mit allen Regeln, sonst leer", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const { agentRolle, feinjustierungErinnerung } = await import("/src/lib/agentenlogik.ts");
    const rolle = agentRolle({ rolle: "Du bist Experte.", hinweise: "Frage bei Anlagen nach dem Projekt.\n\nHöchstens 4.000 Zeichen." });
    return {
      mit: feinjustierungErinnerung(rolle),
      ohneHinweise: feinjustierungErinnerung(agentRolle({ rolle: "Du bist Experte.", hinweise: "" })),
      eigeneRolle: feinjustierungErinnerung("Du bist Experte ohne Bibliotheksagent."),
    };
  });
  expect(r.mit).toBe("(Diese Regeln gelten für jede Antwort weiter:\nFrage bei Anlagen nach dem Projekt.\n\nHöchstens 4.000 Zeichen.)");
  expect(r.mit).not.toContain("Du bist Experte");   // die Rolle selbst wird nicht wiederholt
  expect(r.ohneHinweise).toBe("");
  expect(r.eigeneRolle).toBe("");
});

/** Der Chat nimmt die aktuelle Rolle des verknüpften Bibliotheksagenten, nicht die in der App gespeicherte Kopie */
test("Chat: verknüpfter Agent gilt mit aktueller Rolle und Feinjustierung, auch bei der Eröffnung", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const prompts: string[] = [];
  await page.route("https://api.anthropic.com/**", async (route) => {
    const body = route.request().postDataJSON() as { system?: string | { text: string }[]; messages?: { content: string | { type: string; text?: string }[] }[] };
    const c = body?.messages?.[0]?.content ?? "";
    prompts.push(`${typeof body.system === "string" ? body.system : JSON.stringify(body.system ?? "")}\n${typeof c === "string" ? c : c.map((t) => t.text ?? "").join("\n")}`);
    const ev = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    const sse = [
      ev("message_start", { message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }),
      ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }),
      ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: "Antwort." } }),
      ev("content_block_stop", { index: 0 }), ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 2 } }), ev("message_stop", {}),
    ].join("");
    await route.fulfill({ status: 200, headers: { "content-type": "text/event-stream", "access-control-allow-origin": "*" }, body: sse });
  });
  const app = {
    id: "agent-app", name: "Agent-App", bereich: "Recht", status: "freigegeben", version: 1,
    steps: [{ id: "s1", key: "experte", name: "Experte", agent: "ag1", rolle: "ALTE ROLLE\n\nFeinjustierung (gilt immer):\nALTE REGEL", prompt: "Verlauf:\n{{verlauf}}\n\nFrage: {{frage}}" }],
    blocks: [{ id: "p1", type: "seite", props: { titel: "Chat" }, children: [{ id: "c1", type: "chat", props: { titel: "Experte", quelle: "s1", begruessung: "Frag mich.", platzhalter: "Frage …", autostart: true } }] }],
  };
  const agent = { id: "ag1", name: "Agent", beschreibung: "", rolle: "NEUE ROLLE", hinweise: "NEUE REGEL: Frage nach dem Projekt.", geaendert: "2026-12-10T10:00:00.000Z", erstelltVon: "" };
  await page.addInitScript((x) => { localStorage.setItem("kihub-anthropic-key", "sk-ant-test"); localStorage.setItem("kihub-apps-v3", JSON.stringify([x.app])); localStorage.setItem("kihub-agenten-v1", JSON.stringify([x.agent])); }, { app, agent });
  await page.goto("/app/agent-app");
  const chat = page.locator(".o-chat");
  await expect.poll(() => prompts.length).toBe(1);   // die Eröffnung
  expect(prompts[0]).toContain("NEUE ROLLE");
  expect(prompts[0]).toContain("NEUE REGEL: Frage nach dem Projekt.");
  expect(prompts[0]).not.toContain("ALTE");
  await expect(chat.getByRole("button", { name: "Stoppen" })).toHaveCount(0);
  await chat.getByLabel("Frage", { exact: true }).fill("Wer hilft mir?");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect.poll(() => prompts.length).toBe(2);
  expect(prompts[1]).toContain("NEUE REGEL: Frage nach dem Projekt.");
  expect(prompts[1]).not.toContain("ALTE");
});

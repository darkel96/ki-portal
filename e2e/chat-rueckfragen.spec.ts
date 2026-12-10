import { test, expect, type Page } from "@playwright/test";

/** Rückfragen: Der Experte hängt Zeilen „RÜCKFRAGE: Frage :: Option | Option“ an, der Chat zeigt sie als Karte; die Antworten gehen gebündelt zurück */
const ANTWORT_RUECK = "Dafür brauche ich noch ein paar Angaben.\nRÜCKFRAGE: Produkt oder Projekt? :: Produkt | Kundenprojekt\nRÜCKFRAGE: Welcher Kunde und welches Land?\nRÜCKFRAGE (optional): Gibt es eine Frist? :: Ja | Nein\nFOLGEFRAGEN: Sollte nicht erscheinen? | Auch nicht?";
const ANTWORT_NORMAL = "Alles klar.\nFOLGEFRAGEN: Weiter? | Und dann? | Noch etwas?";
const app = {
  id: "rueck-app", name: "Rück-Experte", bereich: "Recht", status: "freigegeben", version: 1,
  steps: [{ id: "s1", key: "experte", name: "Experte", rolle: "Du bist Experte.", prompt: "Verlauf:\n{{verlauf}}\n\nFrage: {{frage}}" }],
  blocks: [{ id: "p1", type: "seite", props: { titel: "Chat" }, children: [{ id: "c1", type: "chat", props: { titel: "Experte", quelle: "s1", begruessung: "Frag mich.", platzhalter: "Frage …", folgefragen: true } }] }],
};

async function kiNachbau(page: Page, antworten: string[], props: Record<string, boolean> = {}) {
  const prompts: string[] = [];
  await page.route("https://api.anthropic.com/**", async (route) => {
    const body = route.request().postDataJSON() as { system?: string | { text: string }[]; messages?: { content: string | { type: string; text?: string }[] }[] };
    const c = body?.messages?.[0]?.content ?? "";
    prompts.push(`${typeof body.system === "string" ? body.system : JSON.stringify(body.system ?? "")}\n${typeof c === "string" ? c : c.map((t) => t.text ?? "").join("\n")}`);
    const text = antworten[Math.min(prompts.length - 1, antworten.length - 1)];
    const ev = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    const sse = [
      ev("message_start", { message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }),
      ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }),
      ev("content_block_delta", { index: 0, delta: { type: "text_delta", text } }),
      ev("content_block_stop", { index: 0 }), ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 2 } }), ev("message_stop", {}),
    ].join("");
    await route.fulfill({ status: 200, headers: { "content-type": "text/event-stream", "access-control-allow-origin": "*" }, body: sse });
  });
  const a = { ...app, blocks: [{ ...app.blocks[0], children: [{ ...app.blocks[0].children[0], props: { ...app.blocks[0].children[0].props, ...props } }] }] };
  await page.addInitScript((a) => { localStorage.setItem("kihub-anthropic-key", "sk-ant-test"); localStorage.setItem("kihub-apps-v3", JSON.stringify([a])); }, a);
  return prompts;
}

test("Rückfragen: Zeilen werden ausgeschnitten, begrenzt und von den Folgefragen getrennt", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async (t) => {
    const m = await import("/src/lib/rueckfragen.ts");
    return {
      ganz: m.rueckfragenAus(t),
      ohne: m.rueckfragenAus("Nur Text.\n\nFOLGEFRAGEN: A | B"),
      fett: m.rueckfragenAus("Text\n**RÜCKFRAGE:** Welcher Kunde? :: Amcor | Printus | Amcor\nRUECKFRAGE: ab :: x").fragen,
      viele: m.rueckfragenAus(["RÜCKFRAGE: Frage eins?", "RÜCKFRAGE: Frage zwei?", "RÜCKFRAGE: Frage drei?", "RÜCKFRAGE: Frage vier?", "RÜCKFRAGE: Frage fünf?"].join("\n")).fragen.length,
      opt: m.rueckfragenAus("RÜCKFRAGE (optional): Frist? :: ja\n**RÜCKFRAGE (freiwillig):** Budget?\nRÜCKFRAGE: Pflicht?").fragen.map((f) => f.optional),
      stream: [m.ohneRueckfragenZeilen("Text\nRÜCKFRAGE: Wel"), m.ohneRueckfragenZeilen("Text\nRÜCK"), m.ohneRueckfragenZeilen("Text\nRÜCKFRAGE"), m.ohneRueckfragenZeilen("Rückblick auf das Projekt")],
      kommen: [m.rueckfragenKommen("Text\nRÜCKFRAGE: Wel"), m.rueckfragenKommen("Text\nRÜCK"), m.rueckfragenKommen("Text, der noch läuft"), m.rueckfragenKommen("Rückblick")],
      antwort: m.rueckfragenAntwort([{ frage: "A?", optionen: [], optional: false }, { frage: "B?", optionen: ["x"], optional: true }, { frage: "C?", optionen: [], optional: true }], ["eins", "zwei", ""]),
    };
  }, ANTWORT_RUECK);
  expect(r.ganz.text).toBe("Dafür brauche ich noch ein paar Angaben.\nFOLGEFRAGEN: Sollte nicht erscheinen? | Auch nicht?");
  expect(r.ganz.fragen).toEqual([{ frage: "Produkt oder Projekt?", optionen: ["Produkt", "Kundenprojekt"], optional: false }, { frage: "Welcher Kunde und welches Land?", optionen: [], optional: false }, { frage: "Gibt es eine Frist?", optionen: ["Ja", "Nein"], optional: true }]);
  expect(r.ohne).toEqual({ text: "Nur Text.\n\nFOLGEFRAGEN: A | B", fragen: [] });
  expect(r.fett).toEqual([{ frage: "Welcher Kunde?", optionen: ["Amcor", "Printus"], optional: false }]);   // „ab“ ist zu kurz, doppelte Option entfällt
  expect(r.viele).toBe(4);
  expect(r.opt).toEqual([true, true, false]);
  expect(r.stream).toEqual(["Text", "Text", "Text", "Rückblick auf das Projekt"]);
  expect(r.kommen).toEqual([true, true, false, false]);   // schon beim Schreiben der ersten Zeile erscheint der Platzhalter
  expect(r.antwort).toBe("Meine Antworten auf deine Rückfragen:\n- A? → eins\n- B? → zwei\n- C? → keine Angabe");
});

test("Rückfragen: Karte mit Auswahl und eigener Antwort, Antworten gehen gebündelt zurück", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const prompts = await kiNachbau(page, [ANTWORT_RUECK, ANTWORT_NORMAL]);
  await page.goto("/app/rueck-app");
  const chat = page.locator(".o-chat");
  await chat.getByLabel("Frage", { exact: true }).fill("Ich soll die Anlage CRA-sicher machen.");
  await chat.getByRole("button", { name: "Senden" }).click();
  const karte = chat.getByRole("form", { name: "Rückfragen des Experten" });
  await expect(karte).toBeVisible();
  expect(prompts[0]).toContain("RÜCKFRAGE:");   // die Regel ging an die KI
  expect(prompts[0]).toContain("RÜCKFRAGE (optional):");
  await expect(chat.getByText("Dafür brauche ich noch ein paar Angaben.")).toBeVisible();
  await expect(chat.getByText(/RÜCKFRAGE/)).toHaveCount(0);           // die Zeilen sind ausgeblendet
  await expect(chat.locator(".o-chat-karte")).toHaveCount(0);        // keine Vorschlagskarten neben den Rückfragen
  await expect(chat.getByRole("button", { name: "Antwort war hilfreich" })).toHaveCount(0);   // eine reine Rückfrage wird nicht bewertet, nicht „kürzer“ gestellt
  await expect(chat.getByRole("button", { name: "Kürzer" })).toHaveCount(0);
  await expect(karte.getByText("Produkt oder Projekt?")).toBeVisible();
  const gruppe = karte.getByRole("radiogroup", { name: "Produkt oder Projekt?" });
  await expect(gruppe.getByRole("radio")).toHaveText(["Produkt", "Kundenprojekt", "Eigene Antwort …"]);
  await expect(karte.getByText("0 von 3 beantwortet")).toBeVisible();
  await expect(karte.getByText("Noch 2 Pflichtangaben offen")).toBeVisible();
  await expect(karte.locator(".o-rueck-tag")).toHaveText(["optional"]);   // nur die dritte Frage ist optional
  const senden = karte.getByRole("button", { name: "Antworten" });
  await expect(senden).toBeDisabled();
  // Vorschlag wählen, die zweite Frage hat nur ein Textfeld
  await gruppe.getByRole("radio", { name: "Kundenprojekt" }).click();
  await expect(gruppe.getByRole("radio", { name: "Kundenprojekt" })).toHaveAttribute("aria-checked", "true");
  await gruppe.getByRole("radio", { name: "Kundenprojekt" }).click();   // nochmal klicken nimmt die Wahl zurück
  await expect(gruppe.getByRole("radio", { name: "Kundenprojekt" })).toHaveAttribute("aria-checked", "false");
  await gruppe.getByRole("radio", { name: "Kundenprojekt" }).click();
  await expect(senden).toBeDisabled();
  await karte.getByLabel("Antwort auf: Welcher Kunde und welches Land?").fill("Lager X in Deutschland");
  await expect(senden).toBeEnabled();   // die optionale Frage darf offen bleiben
  // Eigene Antwort statt Vorschlag
  await gruppe.getByRole("radio", { name: "Eigene Antwort …" }).click();
  await expect(senden).toBeDisabled();
  await karte.getByLabel("Antwort auf: Produkt oder Projekt?").fill("Retrofit einer Bestandsanlage");
  await senden.click();
  await expect.poll(() => prompts.length).toBe(2);
  expect(prompts[1]).toContain("Meine Antworten auf deine Rückfragen:");
  expect(prompts[1]).toContain("- Produkt oder Projekt? → Retrofit einer Bestandsanlage");
  expect(prompts[1]).toContain("- Welcher Kunde und welches Land? → Lager X in Deutschland");
  expect(prompts[1]).toContain("- Gibt es eine Frist? → keine Angabe");
  await expect(chat.locator(".o-chat-n.von-mensch").nth(1)).toContainText("Retrofit einer Bestandsanlage");
  await expect(karte).toHaveCount(0);
  await expect(chat.locator(".o-chat-karte")).toHaveCount(3);        // nach der normalen Antwort wieder Vorschlagskarten
});

test("Rückfragen: Abbrechen schließt die Karte, ohne etwas zu senden", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  const prompts = await kiNachbau(page, [ANTWORT_RUECK, ANTWORT_NORMAL]);
  await page.goto("/app/rueck-app");
  const chat = page.locator(".o-chat");
  await chat.getByLabel("Frage", { exact: true }).fill("Hilf mir bitte.");
  await chat.getByRole("button", { name: "Senden" }).click();
  const karte = chat.getByRole("form", { name: "Rückfragen des Experten" });
  await expect(karte).toBeVisible();
  await karte.getByRole("button", { name: "Abbrechen" }).click();
  await expect(karte).toHaveCount(0);
  await expect(chat.getByRole("button", { name: "Kürzer" })).toBeVisible();   // nach „Abbrechen“ gilt die Antwort wieder wie jede andere
  await expect(chat.getByLabel("Frage", { exact: true })).toBeFocused();
  expect(prompts.length).toBe(1);
  // Danach kann man frei weiterschreiben
  await chat.getByLabel("Frage", { exact: true }).fill("Es ist ein Produkt.");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect.poll(() => prompts.length).toBe(2);
  await expect(karte).toHaveCount(0);
});

test("Rückfragen sind ein eigener Schalter: auch ohne Folgefragen, und aus heißt aus", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  // Nur Rückfragen: Karte da, keine Folgefragen-Regel in der Anfrage, Regel gegen doppelte Fragen steht drin
  const an = await kiNachbau(page, [ANTWORT_RUECK], { folgefragen: false });
  await page.goto("/app/rueck-app");
  const chat = page.locator(".o-chat");
  await chat.getByLabel("Frage", { exact: true }).fill("Hilf mir bitte.");
  await chat.getByRole("button", { name: "Senden" }).click();
  await expect(chat.getByRole("form", { name: "Rückfragen des Experten" })).toBeVisible();
  expect(an[0]).toContain("Frage nichts, was in den Unterlagen steht, im Gespräch schon beantwortet wurde");
  expect(an[0]).not.toContain("FOLGEFRAGEN-Zeile");
  expect(an[0]).not.toContain("Folgefragen: Beende jede Antwort");
  // Aus: weder Regel noch Karte
  const neu = await context.newPage();
  const aus = await kiNachbau(neu, [ANTWORT_RUECK], { folgefragen: false, rueckfragen: false });
  await neu.goto("/app/rueck-app");
  const chat2 = neu.locator(".o-chat");
  await chat2.getByLabel("Frage", { exact: true }).fill("Hilf mir bitte.");
  await chat2.getByRole("button", { name: "Senden" }).click();
  await expect(chat2.getByText("Dafür brauche ich noch ein paar Angaben.")).toBeVisible();
  expect(aus[0]).not.toContain("RÜCKFRAGE:");
  await expect(chat2.getByRole("form", { name: "Rückfragen des Experten" })).toHaveCount(0);
});

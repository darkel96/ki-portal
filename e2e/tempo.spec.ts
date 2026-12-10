import { test, expect, type Page } from "@playwright/test";

test("Copilot-Antworten: entdoppeln, JSON, Streaming", async ({ page }) => {
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const c = await import("/src/lib/ki/copilot.ts");
    const k = await import("/src/lib/ki/index.ts");
    const A = "## Variante 1\nText mit genug Länge für den Test.";
    const sse = (events: string[]) => new Response(new ReadableStream({
      start(ctl) { const enc = new TextEncoder(); for (const e of events) ctl.enqueue(enc.encode(e)); ctl.close(); },
    }), { headers: { "content-type": "text/event-stream" } });
    const conv = (t: string) => `data: ${JSON.stringify({ id: "c1", messages: [{ text: "FRAGE" }, { text: t }] })}\n\n`;
    const teile: string[] = [];
    const kum = await c.streamLesen(sse([conv("Hal"), conv("Hallo Wel"), conv("Hallo Welt")]), "FRAGE", (t) => teile.push(t), 0, {});
    // Umgeschriebener Anfang (Personen-Markierung wird zum Link): jedes Ereignis ersetzt den alten Stand, nie anhängen
    const personTeile: string[] = [];
    const person = await c.streamLesen(sse([conv("<Person>Dario Keller</Person"), conv("[Dario Keller](https://www.office.com/search?q=Dario+Keller)"), conv("[Dario Keller](https://www.office.com/search?q=Dario+Keller) übernimmt"), "data: [DONE]\n\n", conv("[Dario Keller](https://www.office.com/search?q=Dario+Keller) übernimmt ab 2027 die Rolle des PSSA.")]), "FRAGE", (t) => personTeile.push(t), 0, {});
    // Ereignis über zwei Netzwerk-Pakete verteilt
    const geteilt = await c.streamLesen(sse([conv("Hallo").slice(0, 20), conv("Hallo").slice(20)]), "FRAGE", () => {}, 0, {});
    // Copilot schreibt den bisherigen Text um (Quellenzeile erst als Markdown-Link, dann als nackte Adresse): kein Anhängen
    const basis = "Für uns als Hersteller bedeutet der CRA vor allem: Cybersicherheit über den Lebenszyklus.\n\nQuelle: ";
    const umgeschrieben = await c.streamLesen(sse([conv(basis + "[CRA Schulung](https://x.sharepoint.com/Termin%201%20(1"), conv(basis + "https://x.sharepoint.com/Termin%201%20(1.docx)"), conv(basis + "https://x.sharepoint.com/Termin%201%20(1).docx\n\nSoll ich"), conv(basis + "https://x.sharepoint.com/Termin%201%20(1).docx\n\nSoll ich weitermachen?")]), "FRAGE", () => {}, 0, {});
    // Copilot hängt die fertige Antwort noch einmal an: Die Anzeige bleibt stabil, das Ergebnis ist einfach
    const lang = "Der Cyber Resilience Act ist eine EU-Verordnung für Produkte mit digitalen Elementen.";
    const doppelTeile: string[] = [];
    const streamDoppelt = await c.streamLesen(sse([conv(lang.slice(0, 30)), conv(lang), conv(lang + "\n\n" + lang.slice(0, 25)), conv(lang + "\n\n" + lang)]), "FRAGE", (t) => doppelTeile.push(t), 0, {});
    // Zweitfassung mit korrigierter Adresse am Ende (erst „(1.docx)“, dann „(1).docx“): die spätere Fassung bleibt, einmal
    const erst = "Der CRA beinhaltet für unsere Produkte vor allem Security by Design.\n\nQuelle: https://x.sharepoint.com/Termin%201%20(1.docx)";
    const dann = "Der CRA beinhaltet für unsere Produkte vor allem Security by Design.\n\nQuelle: https://x.sharepoint.com/Termin%201%20(1).docx";
    const korrigiertTeile: string[] = [];
    const korrigiert = await c.streamLesen(sse([conv(erst), conv(erst + dann.slice(0, 40)), conv(erst + dann)]), "FRAGE", (t) => korrigiertTeile.push(t), 0, {});
    const korrigiertEnde = c.entdoppeln(erst + dann);
    // Trennzeichen vor der Zweitfassung
    const getrennt = await c.streamLesen(sse([conv(lang), conv(lang + "\n\n---\n\n" + lang.slice(0, 30)), conv(lang + "\n\n---\n\n" + lang)]), "FRAGE", () => {}, 0, {});
    const getrenntEnde = c.entdoppeln(lang + "\n\n---\n\n" + lang);
    // Abweichung mitten im Text: erste Quellenzeile korrigiert, danach noch eine zweite Quellenzeile
    const mitteA = "Das Hardening muss aus dem Security Design abgeleitet und dokumentiert werden. Dafür wäre das Template erforderlich.\n\nQuelle: https://x.sharepoint.com/Training/CRA%20Schulung%20Termin%201%20(1.docx)  \nQuelle: https://x.sharepoint.com/KPSS%20Templates/Archive/CRA_Anforderungen_Vereinfacht.docx";
    const mitteB = mitteA.replace("(1.docx)", "(1).docx");
    const mitteTeile: string[] = [];
    const mitte = await c.streamLesen(sse([conv(mitteA), conv(mitteA + mitteB.slice(0, 60)), conv(mitteA + mitteB.slice(0, 200)), conv(mitteA + mitteB)]), "FRAGE", (t) => mitteTeile.push(t), 0, {});
    const mitteEnde = c.entdoppeln(mitteA + mitteB);
    // Sicherheitsnetz: wiederholte Absätze und Absatzfolgen direkt hintereinander
    const absatzA = "Der CRA legt Pflichten für Hersteller von Produkten mit digitalen Elementen fest.";
    const absatzB = "Quelle: [CRA Schulung](https://x.sharepoint.com/a.docx)";
    const wdh = [
      c.wiederholungenEntfernen(`${absatzA}\n\n${absatzA}`),
      c.wiederholungenEntfernen(`${absatzA}\n\n${absatzB}\n\n${absatzA}\n\n${absatzB}\n\n${absatzA}\n\n${absatzB}`),
      c.wiederholungenEntfernen(`${absatzA}\n\n- Punkt\n\n- Punkt`),
      c.wiederholungenEntfernen(`${absatzA}\n\n${absatzB}`),
    ];
    const jsonNicht = new Response(JSON.stringify({ messages: [{ text: "FRAGE" }, { text: "Antwort" }] }), { headers: { "content-type": "application/json" } });
    const ohneStream = await c.streamLesen(jsonNicht, "FRAGE", () => {}, 0, {});
    // Lernschicht: JSON mit gleich gebauten Einträgen – die Rohnachricht kommt unverändert beim Aufrufer an
    const eintrag = '{"frage":"Wer ist PSSA?","antwort":"Laut Plan ist das die Rolle aus dem Stakeholder-Plan."}';
    const jsonText = `{"zusammenfassung":"ok","vorschlaege":[${eintrag},${eintrag}]}`;
    const ausgabe = { roh: "" };
    await c.streamLesen(sse([conv(jsonText.slice(0, 50)), conv(jsonText.slice(0, 120)), conv(jsonText)]), "FRAGE", () => {}, 0, {}, () => {}, ausgabe);
    const jsonRoh = k.jsonAus(c.alleTexte(JSON.parse(ausgabe.roh), "FRAGE"));
    const jsonZweiTeile = k.jsonAus(c.alleTexte({ messages: [{ text: "FRAGE" }, { text: '{"a":[1,' }, { text: '2]}' }] }, "FRAGE"));
    return {
      jsonRoh, jsonZweiTeile,
      doppelt: c.entdoppeln(A + A), doppeltLeer: c.entdoppeln(A + "\n\n" + A), einfach: c.entdoppeln(A), kurz: c.entdoppeln("abab"),
      json: k.jsonAus('Hier: {"a":"}{","b":{"c":1}}{"a":"}{","b":{"c":1}}'), jsonFence: k.jsonAus('```json\n{"x":"\\"}"}\n```'),
      // Lernschicht: Eine übernommene Antwort mit Ablaufdiagramm steht als Codeblock in einer Zeichenkette des JSON
      jsonMitDiagramm: k.jsonAus('{"zusammenfassung":"ok","vorschlaege":[{"antwort":"Ablauf:\\n```mermaid\\nflowchart TD\\nC{Security Level 3?} --> D\\n```\\nQuelle"}]}'),
      jsonFenceNachText: k.jsonAus('Hier das Ergebnis:\n```json\n{"a":1}\n```'),
      kum, teile, person, personTeile, geteilt, ohneStream, umgeschrieben, streamDoppelt, doppelTeile, lang, korrigiert, korrigiertTeile, korrigiertEnde, dann, erst, getrennt, getrenntEnde, mitte, mitteTeile, mitteEnde, mitteB, wdh, absatzA, absatzB,
    };
  });
  expect(r.doppelt).toBe("## Variante 1\nText mit genug Länge für den Test.");
  expect(r.doppeltLeer).toBe(r.doppelt);
  expect(r.einfach).toBe(r.doppelt);
  expect(r.kurz).toBe("abab");
  expect(r.json).toEqual({ a: "}{", b: { c: 1 } });
  expect(r.jsonFence).toEqual({ x: '"}' });
  expect(r.jsonMitDiagramm).toEqual({ zusammenfassung: "ok", vorschlaege: [{ antwort: "Ablauf:\n```mermaid\nflowchart TD\nC{Security Level 3?} --> D\n```\nQuelle" }] });
  expect(r.jsonFenceNachText).toEqual({ a: 1 });
  expect(r.jsonRoh).toEqual({ zusammenfassung: "ok", vorschlaege: [JSON.parse('{"frage":"Wer ist PSSA?","antwort":"Laut Plan ist das die Rolle aus dem Stakeholder-Plan."}'), JSON.parse('{"frage":"Wer ist PSSA?","antwort":"Laut Plan ist das die Rolle aus dem Stakeholder-Plan."}')] });
  expect(r.jsonZweiTeile).toEqual({ a: [1, 2] });
  expect(r.kum).toBe("Hallo Welt");
  expect(r.teile).toEqual(["Hal", "Hallo Wel", "Hallo Welt"]);
  expect(r.person).toBe("[Dario Keller](https://www.office.com/search?q=Dario+Keller) übernimmt ab 2027 die Rolle des PSSA.");
  expect(r.personTeile.length).toBe(4);
  expect(r.personTeile.every((t: string) => t.split("Dario Keller").length <= 2)).toBe(true);
  expect(r.geteilt).toBe("Hallo");
  expect(r.ohneStream).toBe("Antwort");
  expect(r.streamDoppelt).toBe(r.lang);
  expect(r.korrigiert).toBe(r.dann);
  expect(r.korrigiertTeile).toEqual([r.erst, r.dann]);
  expect(r.korrigiertEnde).toBe(r.dann);
  expect(r.wdh[0]).toBe(r.absatzA);
  expect(r.wdh[1]).toBe(`${r.absatzA}\n\n${r.absatzB}`);
  expect(r.wdh[2]).toBe(`${r.absatzA}\n\n- Punkt\n\n- Punkt`);
  expect(r.wdh[3]).toBe(`${r.absatzA}\n\n${r.absatzB}`);
  expect(r.mitte).toBe(r.mitteB);
  expect(r.mitteTeile.length).toBe(2);
  expect(r.mitteEnde).toBe(r.mitteB);
  expect(r.getrennt).toBe(r.lang);
  expect(r.getrenntEnde).toBe(r.lang);
  expect(r.doppelTeile).toEqual([r.lang.slice(0, 30), r.lang]);
  expect(r.umgeschrieben).toBe("Für uns als Hersteller bedeutet der CRA vor allem: Cybersicherheit über den Lebenszyklus.\n\nQuelle: https://x.sharepoint.com/Termin%201%20(1).docx\n\nSoll ich weitermachen?");
});

/** Nachgebaute Anthropic-Schnittstelle: jede Antwort kommt nach 1,5 s; Start- und Endzeiten werden mitgeschrieben. */
async function claudeNachbau(page: Page) {
  const log: { start: number; ende: number }[] = [];
  await page.route("https://api.anthropic.com/**", async (route) => {
    const start = Date.now();
    await new Promise((r) => setTimeout(r, 1500));
    const ev = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    const body = [
      ev("message_start", { message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }),
      ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }),
      ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: "Ergebnis " } }),
      ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: `um ${start}` } }),
      ev("content_block_stop", { index: 0 }),
      ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 2 } }),
      ev("message_stop", {}),
    ].join("");
    log.push({ start, ende: Date.now() });
    await route.fulfill({ status: 200, headers: { "content-type": "text/event-stream", "access-control-allow-origin": "*" }, body });
  });
  await page.addInitScript(() => localStorage.setItem("kihub-anthropic-key", "sk-ant-test"));
  return log;
}

async function laufen(page: Page, id: string) {
  await page.goto(`/app/${id}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const mehr = page.getByRole("button", { name: "Weitere Aktionen" });
  if (await mehr.isVisible()) { await mehr.click(); await page.getByRole("menuitem", { name: "Beispieldaten einsetzen" }).click(); }
  else await page.getByRole("button", { name: "Beispieldaten einsetzen" }).click();
  await page.getByRole("navigation", { name: "Seiten blättern" }).getByRole("button", { name: /Ergebnisse erstellen|^Weiter$|^Erstellen$|Ausführen/ }).click();
  await expect(page.locator(".e-kachel .status-pill")).toHaveText(["Fertig", "Fertig"], { timeout: 15_000 });
}

test("Unabhängige Schritte laufen gleichzeitig (Meeting-Protokoll)", async ({ page }) => {
  const log = await claudeNachbau(page);
  await laufen(page, "protokoll");
  expect(log).toHaveLength(2);
  expect(Math.abs(log[0].start - log[1].start)).toBeLessThan(700);
});

test("Abhängige Schritte bleiben nacheinander (Stellenanzeige)", async ({ page }) => {
  const log = await claudeNachbau(page);
  await laufen(page, "stellenanzeige");
  expect(log).toHaveLength(2);
  expect(log[1].start).toBeGreaterThanOrEqual(log[0].ende);
});

test("Copilot hängt eine überarbeitete Fassung mit längeren Quellenlinks an: nur die zweite bleibt, Links mit Klammern funktionieren", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const c = await import("/src/lib/ki/copilot.ts");
    const md = await import("/src/lib/markdown.ts");
    const basis = "https://x.sharepoint.com/sites/K/Lib/KPSS%20Templates/Cyber%20Resilience%20Act%20(CRA)%20EU%202024_2847/KPSS_CRA_FAQ_DE/";
    const kern = "Der CRA ist bereits am **10.12.2024 in Kraft getreten**. Die Pflichten starten gestaffelt: Seit **11.09.2026** gelten die Meldepflichten; vollständig anwendbar ist der CRA ab **11.12.2027**.\n\n- 10.12.2024: Inkrafttreten\n- 11.09.2026: Meldepflichten\n- 11.12.2027: vollständige Anwendung\n\n**Quellen:**\n";
    const a = kern + `[01 Allgemeines.md](${basis}01%20Allgemeines.md)\n[08 Meldepflichten.md](${basis}08%20Meldepflichten.md)`;
    const b = kern + `[01 Allgemeines.md, Abschnitt „CRA-Antwort“](${basis}01%20Allgemeines.md)\n[08 Meldepflichten.md, Abschnitt „CRA-Antwort“](${basis}08%20Meldepflichten.md)`;
    const sse = (events: string[]) => new Response(new ReadableStream({ start(ctl) { const e = new TextEncoder(); for (const x of events) ctl.enqueue(e.encode(x)); ctl.close(); } }), { headers: { "content-type": "text/event-stream" } });
    const conv = (t: string) => `data: ${JSON.stringify({ id: "c1", messages: [{ text: "F" }, { text: t }] })}\n\n`;
    const teile: string[] = [];
    const schritte = [a.slice(0, 120), a, a + b.slice(0, 60), a + b.slice(0, 200), a + b.slice(0, 400), a + b];
    const ende = await c.streamLesen(sse(schritte.map(conv)), "F", (t) => teile.push(t), 0, {});
    const html = md.markdown(`[01 Allgemeines.md](${basis}01%20Allgemeines.md)`);
    return { ende, final: c.entdoppeln(a + b), b, teile, html, echteFortsetzung: c.entdoppeln(kern + "Weitere Hinweise zur Umsetzung folgen im Abschnitt Pflichten.") };
  });
  expect(r.final).toBe(r.b);
  expect(r.ende).toBe(r.b);
  // Nie beide Fassungen gleichzeitig angezeigt
  for (const t of r.teile) expect(t.split("Der CRA ist bereits am").length - 1).toBeLessThanOrEqual(1);
  expect(r.html).toContain('href="https://x.sharepoint.com/sites/K/Lib/KPSS%20Templates/Cyber%20Resilience%20Act%20(CRA)%20EU%202024_2847/KPSS_CRA_FAQ_DE/01%20Allgemeines.md"');
  expect(r.html).toContain(">01 Allgemeines.md</a>");
  expect(r.echteFortsetzung).toContain("Weitere Hinweise");
});

test("Copilot-Stream: ist die Antwort vollständig und tut sich nichts mehr, endet das Lesen früh", async ({ page }) => {
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const c = await import("/src/lib/ki/copilot.ts");
    const f = await import("/src/lib/folgefragen.ts");
    const conv = (t: string) => `data: ${JSON.stringify({ id: "c1", messages: [{ text: "FRAGE" }, { text: t }] })}\n\n`;
    // Copilot lässt den Stream nach dem letzten Text noch 6 s offen
    const haengt = (events: string[]) => new Response(new ReadableStream({
      start(ctl) { const enc = new TextEncoder(); for (const e of events) ctl.enqueue(enc.encode(e)); setTimeout(() => { try { ctl.close(); } catch { /* schon abgebrochen */ } }, 6000); },
    }), { headers: { "content-type": "text/event-stream" } });
    const pruefen = (t: string) => { const q = f.folgefragenAus(t).fragen; return q.length >= 3 && q.every((x: string) => x.endsWith("?")); };
    const messen = async (events: string[], mitFertig: boolean) => {
      const t0 = performance.now();
      const text = await c.streamLesen(haengt(events), "FRAGE", () => {}, 0, {}, () => {}, undefined, mitFertig ? { pruefen, ruheMs: 800 } : undefined);
      return { text, ms: performance.now() - t0 };
    };
    const voll = [conv("Antwort."), conv("Antwort.\nFOLGEFRAGEN: Erste Frage? | Zweite Frage? | Dritte Frage?")];
    const abgeschnitten = [conv("Antwort."), conv("Antwort.\nFOLGEFRAGEN: Erste Frage? | Zweite Frage? | Dritte Fra")];
    return { frueh: await messen(voll, true), ohne: await messen(voll, false), unvollstaendig: await messen(abgeschnitten, true) };
  });
  expect(r.frueh.text).toContain("Dritte Frage?");
  expect(r.frueh.ms).toBeLessThan(3000);            // Ruhefenster, nicht die 6 s bis zum Stream-Ende
  expect(r.ohne.ms).toBeGreaterThan(5500);          // ohne Prüfung wartet das Lesen bis zum Ende
  expect(r.unvollstaendig.ms).toBeGreaterThan(5500); // eine angefangene letzte Frage gilt nicht als fertig
});

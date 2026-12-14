import { test, expect } from "@playwright/test";

/**
 * Stream und Zweitfassungen: strengeres Entdoppeln, Streaming-Fallback nur für die einzelne Anfrage, Gesprächsvorrat
 * ohne Doppelvergabe, Diagnose der SSE-Ereignisse (nur Zahlen).
 */
test("Entdoppeln: zwei verschiedene Abschnitte mit gleichem Anfang bleiben, eine echte Zweitfassung wird einfach", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const c = await import("/src/lib/ki/copilot.ts");
    const ab = (n: string) => `Gemäß den gesetzlichen Anforderungen müssen Hersteller ${n}. `;
    const A = ab("Schwachstellen innerhalb von 24 Stunden melden und dabei die zuständige Behörde sowie das CSIRT informieren, damit eine koordinierte Reaktion möglich ist") + "\n\n";
    const B = ab("eine SBOM führen und diese aktuell halten, damit betroffene Komponenten bei neuen Schwachstellen sofort gefunden werden können und belegt ist, was geliefert wurde");
    const kopf = "Für Körber gilt Folgendes beim Thema CRA: ";
    const T = `${kopf}Punkt eins ist die Meldepflicht mit allen Fristen und Zuständigkeiten im Detail beschrieben.\n\n${kopf}Punkt zwei ist die SBOM mit allen Komponenten, Abhängigkeiten und Lieferketten im Überblick.`;
    const echt = "Die Meldepflicht gilt seit September 2026. Frühwarnung innerhalb von 24 Stunden, Meldung innerhalb von 72 Stunden, Abschlussbericht je nach Fall nach 14 Tagen oder einem Monat.\n\n- Das Group PSIRT koordiniert die Meldungen.\n- Die Entwicklung liefert die Korrektur.";
    // Zweitfassung mit überarbeiteten Details am Ende (z. B. längerer Quellenlink)
    const zweit = echt.replace("Das Group PSIRT koordiniert", "Das Group PSIRT koordiniert alle");
    return {
      a: c.entdoppeln(A + B), t: c.entdoppeln(T), echtDoppelt: c.entdoppeln(`${echt}\n\n---\n\n${zweit}`),
      aehnlichGleich: c.aehnlichkeit(echt, zweit), aehnlichVerschieden: c.aehnlichkeit(A, B),
    };
  });
  expect(r.a).toContain("Schwachstellen innerhalb von 24 Stunden");
  expect(r.a).toContain("SBOM führen");
  expect(r.t).toContain("Punkt eins");
  expect(r.t).toContain("Punkt zwei");
  expect(r.echtDoppelt).toContain("alle");
  expect(r.echtDoppelt.match(/Die Meldepflicht gilt/g)?.length).toBe(1);
  expect(r.aehnlichGleich).toBeGreaterThan(0.8);
  expect(r.aehnlichVerschieden).toBeLessThan(0.3);
});

test("Streaming-Fallback: ein 400 oder ein 404 bei fortgeführtem Gespräch schaltet das Streaming nicht dauerhaft ab", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const c = await import("/src/lib/ki/copilot.ts");
    return {
      b400: c.streamingDauerhaftAus(400, true), b404Fort: c.streamingDauerhaftAus(404, false), b404Frisch: c.streamingDauerhaftAus(404, true),
      b405: c.streamingDauerhaftAus(405, false), b501: c.streamingDauerhaftAus(501, false), b500: c.streamingDauerhaftAus(500, true),
    };
  });
  expect(r).toEqual({ b400: false, b404Fort: false, b404Frisch: true, b405: true, b501: true, b500: false });
});

test("Gesprächsvorrat: zwei Anfragen bekommen nie dasselbe vorab angelegte Gespräch", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.route("https://graph.microsoft.com/**", (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ id: "gespraech-1" }) }));
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const c = await import("/src/lib/ki/copilot.ts");
    c.vorratAuffuellen("t", "person");
    // beide ohne dazwischenliegendes await, wie zwei Anfragen im selben Augenblick
    const erste = c.vorratEntnehmen("person");
    const zweite = c.vorratEntnehmen("person");
    const fremd = (() => { c.vorratAuffuellen("t", "person"); return c.vorratEntnehmen("andere"); })();
    return { erste: erste ? await erste : "leer", zweite: zweite ? "da" : "leer", fremd: fremd ? "da" : "leer" };
  });
  expect(r.erste).toBe("gespraech-1");
  expect(r.zweite).toBe("leer");
  expect(r.fremd).toBe("leer");
});

test("Stream-Diagnose: Zeitpunkte für Text, Quellen, Metadaten und Ende, nur Zahlen", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const c = await import("/src/lib/ki/copilot.ts");
    const z = await import("/src/lib/zeiten.ts");
    const ev = (o: object) => `data: ${JSON.stringify(o)}\n\n`;
    const msg = (t: string, attributions: object[] = []) => ({ id: "c1", displayName: "Zwischenstand", turnCount: 0, state: "active", messages: [{ text: "FRAGE" }, { text: t, attributions }] });
    const strom = new Response(new ReadableStream({
      async start(ctl) {
        const e = new TextEncoder(), w = (ms: number) => new Promise((x) => setTimeout(x, ms));
        ctl.enqueue(e.encode(ev(msg("Antwort"))));
        await w(150);
        ctl.enqueue(e.encode(ev(msg("Antwort mit Text.\n\nQuellen:\n\n- [A](https://x.org/a)"))));
        await w(150);
        ctl.enqueue(e.encode(ev(msg("Antwort mit Text.\n\nQuellen:\n\n- [A](https://x.org/a)", [{ attributionType: "citation", providerDisplayName: "A" }]))));
        await w(150);
        // letztes Ereignis: gleicher Text, neuer Titel und neue Runde (wie am Ende eines Gesprächsschritts)
        ctl.enqueue(e.encode(ev({ ...msg("Antwort mit Text.\n\nQuellen:\n\n- [A](https://x.org/a)", [{ attributionType: "citation", providerDisplayName: "A" }]), displayName: "Titel", turnCount: 1 })));
        await w(300);
        ctl.close();
      },
    }), { headers: { "content-type": "text/event-stream" } });
    const messung: Record<string, unknown> = {};
    await c.streamLesen(strom, "FRAGE", () => {}, performance.now(), messung);
    const s = messung.sse as Record<string, number | null>;
    return { s, text: z.zeitenText({ art: "kurz", eroeffnung: false, bisErstes: 1, vorbereitung: 0, anmeldung: null, gespraech: null, ersteCopilot: null, schreiben: null, vorrat: false, durchlaeufe: 1, gesamt: 1, zeichenAntwort: 10, zeichenAuszuege: 0, zeichenAnweisung: 0, sse: s as never }), flach: z.sseFlach(s as never), json: JSON.stringify(s) };
  });
  expect(r.s.ereignisse).toBe(4);
  expect(r.s.textLetzte).toBeGreaterThan(100);          // zweites Ereignis (nach ca. 150 ms)
  expect(r.s.textLetzte).toBeLessThan(260);
  expect(r.s.quelleTextLetzte).toBe(r.s.textLetzte);    // der Quellenblock im Text kam mit dem zweiten Ereignis
  expect(r.s.quellenErste).toBeGreaterThan(250);        // attributions erst ab dem dritten Ereignis (ca. 300 ms)
  expect(r.s.quelleLetzte).toBe(r.s.quellenErste);
  expect(r.s.ende!).toBeGreaterThan(r.s.quellenErste! + 250);
  expect(r.s.nachText).toBe(2);                         // zwei Ereignisse nach dem letzten Text
  expect(r.s.turnWechsel).toBe(1);
  expect(r.s.nameWechsel).toBe(1);
  expect(r.s.zustandWechsel).toBe(0);
  expect(r.s.aenderungen).toBe(2);                      // zwei Ereignisse mit neuem Text
  expect(r.s.quelleTextErste).toBe(r.s.textLetzte);     // Quellenblock erstmals mit dem zweiten Ereignis
  expect(r.s.pause).toBeGreaterThan(100);               // Abstand zwischen den beiden Textänderungen
  expect(r.s.pause).toBeLessThan(260);
  expect(r.s.abbruchEigen).toBe(false);                 // ohne Ruhezeit-Prüfung endet der Strom selbst
  expect(r.flach.sseAbbruchEigen).toBe(0);
  expect(r.text).toContain("bei 2 Textänderungen");
  expect(r.text).toContain("Strom: Text zuletzt bei");
  expect(r.text).toContain("2 von 4 Ereignissen nach dem letzten Text");
  expect(r.text).not.toContain("Antwort mit Text");     // nie Inhalte
  expect(r.json).not.toContain("Antwort");
  expect(Object.keys(r.flach)).toContain("sseEnde");
});

test("Karten-Anfrage: eine wachsende vierte Frage setzt die Ruhezeit nicht zurück, ohne Vergleichswert schon", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const c = await import("/src/lib/ki/copilot.ts");
    const f = await import("/src/lib/folgefragen.ts");
    const ev = (o: object) => `data: ${JSON.stringify(o)}\n\n`;
    const msg = (t: string) => ({ id: "c1", displayName: "Zwischenstand", turnCount: 0, state: "active", messages: [{ text: "FRAGE" }, { text: t }] });
    const drei = "FOLGEFRAGEN: Wer prüft das? | Wann kommt die Frist? | Was kostet das?";
    const woerter = ["Wie", "melde", "ich", "eine", "Schwachstelle", "an", "die", "zuständige", "Stelle?"];
    // drei Fragen sofort, dann wächst die vierte alle 250 ms um ein Wort, der Strom endet nach etwa 2,6 s
    const strom = () => {
      let zu = false;
      return new Response(new ReadableStream({
        async start(ctl) {
          const e = new TextEncoder(), w = (ms: number) => new Promise((x) => setTimeout(x, ms));
          const senden = (t: string) => { if (!zu) ctl.enqueue(e.encode(ev(msg(t)))); };
          senden(drei);
          for (let i = 1; i <= woerter.length; i++) { await w(250); senden(`${drei} | ${woerter.slice(0, i).join(" ")}`); }
          await w(300);
          if (!zu) ctl.close();
        },
        cancel() { zu = true; },
      }), { headers: { "content-type": "text/event-stream" } });
    };
    const lauf = async (fertig: Parameters<typeof c.streamLesen>[7]) => {
      const t0 = performance.now(), messung: Record<string, unknown> = {};
      const text = await c.streamLesen(strom(), "FRAGE", () => {}, t0, messung, undefined, undefined, fertig);
      return { dauer: performance.now() - t0, eigen: (messung.sse as { abbruchEigen: boolean }).abbruchEigen, karten: f.folgefragenKarten(text, [], true) };
    };
    const mit = await lauf(f.folgenAnfrageFertig([]));
    const ohne = await lauf({ ...f.folgenAnfrageFertig([]), vergleich: undefined });
    return { mit, ohne };
  });
  // mit Vergleichswert: 0,8 s nach den drei Fragen, obwohl die vierte noch wächst
  expect(r.mit.eigen).toBe(true);
  expect(r.mit.dauer).toBeLessThan(1500);
  expect(r.mit.karten).toEqual(["Wer prüft das?", "Wann kommt die Frist?", "Was kostet das?"]);
  // ohne: jedes neue Wort der vierten Frage setzt die Ruhe zurück, der Strom läuft bis zu seinem Ende
  expect(r.ohne.dauer).toBeGreaterThan(2400);
  expect(r.ohne.karten).toEqual(["Wer prüft das?", "Wann kommt die Frist?", "Was kostet das?"]);
});

test("Eröffnung: vier fertige Fragen beenden den Strom nach 0,8 s, auch wenn die fünfte noch wächst; die alte Prüfung wartete bis zum Ende", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const c = await import("/src/lib/ki/copilot.ts");
    const f = await import("/src/lib/folgefragen.ts");
    const ev = (o: object) => `data: ${JSON.stringify(o)}\n\n`;
    const msg = (t: string) => ({ id: "c1", displayName: "Zwischenstand", turnCount: 0, state: "active", messages: [{ text: "FRAGE" }, { text: t }] });
    const vier = "Hallo, ich bin dein Experte.\n\nFOLGEFRAGEN: Was gilt ab wann? | Wer ist betroffen? | Welche Nachweise? | Wer hilft mir?";
    const woerter = ["Was", "kostet", "die", "Umsetzung", "für", "unser", "Produkt", "insgesamt", "wirklich?"];
    const strom = () => {
      let zu = false;
      return new Response(new ReadableStream({
        async start(ctl) {
          const e = new TextEncoder(), w = (ms: number) => new Promise((x) => setTimeout(x, ms));
          const senden = (t: string) => { if (!zu) ctl.enqueue(e.encode(ev(msg(t)))); };
          senden(vier);
          for (let i = 1; i <= woerter.length; i++) { await w(250); senden(`${vier} | ${woerter.slice(0, i).join(" ")}`); }
          await w(300);
          if (!zu) ctl.close();
        },
        cancel() { zu = true; },
      }), { headers: { "content-type": "text/event-stream" } });
    };
    const lauf = async (fertig: Parameters<typeof c.streamLesen>[7]) => {
      const t0 = performance.now(), messung: Record<string, unknown> = {};
      const text = await c.streamLesen(strom(), "FRAGE", () => {}, t0, messung, undefined, undefined, fertig);
      return { dauer: performance.now() - t0, eigen: (messung.sse as { abbruchEigen: boolean }).abbruchEigen, karten: f.folgefragenAus(text).fragen };
    };
    const neu = await lauf(f.folgenZeileFertig(f.START_KARTEN, 800));
    // bisherige Prüfung der Eröffnung: alle erkannten Fragen mit „?“, 1,5 s Ruhe, jede Textänderung setzt sie zurück
    const alt = await lauf({ pruefen: (t) => { const q = f.folgefragenAus(t).fragen; return q.length >= 3 && q.every((x) => x.endsWith("?")); }, ruheMs: 1500 });
    return { neu, alt };
  });
  expect(r.neu.eigen).toBe(true);
  expect(r.neu.dauer).toBeLessThan(1500);
  expect(r.neu.karten).toEqual(["Was gilt ab wann?", "Wer ist betroffen?", "Welche Nachweise?", "Wer hilft mir?"]);
  expect(r.alt.dauer).toBeGreaterThan(2400);
  expect(r.alt.karten).toEqual(["Was gilt ab wann?", "Wer ist betroffen?", "Welche Nachweise?", "Wer hilft mir?"]);
});

test("Stream-Diagnose: die längste Pause steht mit ihrer Stelle im Rohtext und der Endlänge", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const c = await import("/src/lib/ki/copilot.ts");
    const z = await import("/src/lib/zeiten.ts");
    const ev = (t: string) => `data: ${JSON.stringify({ id: "c1", displayName: "x", turnCount: 0, state: "active", messages: [{ text: "FRAGE" }, { text: t }] })}\n\n`;
    const a = "Antwort.", b = "Antwort. Mehr Text.", ende = "Antwort. Mehr Text.\nRÜCKFRAGE: Welches Produkt?";
    const strom = new Response(new ReadableStream({
      async start(ctl) {
        const e = new TextEncoder(), w = (ms: number) => new Promise((x) => setTimeout(x, ms));
        ctl.enqueue(e.encode(ev(a))); await w(100);
        ctl.enqueue(e.encode(ev(b))); await w(500);    // die lange Pause sitzt vor der Rückfrage-Zeile
        ctl.enqueue(e.encode(ev(ende))); await w(50);
        ctl.close();
      },
    }), { headers: { "content-type": "text/event-stream" } });
    const messung: Record<string, unknown> = {};
    await c.streamLesen(strom, "FRAGE", () => {}, performance.now(), messung);
    const s = messung.sse as never;
    return { s: s as Record<string, number>, laenge: { b: b.length, ende: ende.length }, flach: z.sseFlach(s), text: z.zeitenText({ art: "kurz", eroeffnung: false, bisErstes: 1, vorbereitung: 0, anmeldung: null, gespraech: null, ersteCopilot: null, schreiben: null, vorrat: false, durchlaeufe: 1, gesamt: 1, zeichenAntwort: 10, zeichenAuszuege: 0, zeichenAnweisung: 0, sse: s }) };
  });
  expect(r.s.pause).toBeGreaterThan(400);
  expect(r.s.pauseBei).toBe(r.laenge.b);
  expect(r.s.zeichen).toBe(r.laenge.ende);
  expect(r.flach.ssePauseBei).toBe(r.laenge.b);
  expect(r.flach.sseZeichen).toBe(r.laenge.ende);
  expect(r.text).toContain(`(nach ${r.laenge.b} von ${r.laenge.ende} Zeichen Rohtext; darin 0 Ereignisse ohne neuen Text, 0 Zeichen im Strom)`);
});

test("Stream-Diagnose: Ereignisse ohne neuen Text und Zeichen im Strom während der längsten Pause", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const c = await import("/src/lib/ki/copilot.ts");
    const ev = (t: string) => `data: ${JSON.stringify({ id: "c1", displayName: "x", turnCount: 0, state: "active", messages: [{ text: "FRAGE" }, { text: t }] })}\n\n`;
    const strom = new Response(new ReadableStream({
      async start(ctl) {
        const e = new TextEncoder(), w = (ms: number) => new Promise((x) => setTimeout(x, ms));
        ctl.enqueue(e.encode(ev("Antwort."))); await w(100);
        ctl.enqueue(e.encode(ev("Antwort. Mehr."))); await w(150);
        // in der langen Pause: zwei Ereignisse mit demselben Text
        ctl.enqueue(e.encode(ev("Antwort. Mehr."))); await w(150);
        ctl.enqueue(e.encode(ev("Antwort. Mehr."))); await w(300);
        ctl.enqueue(e.encode(ev("Antwort. Mehr. Ende."))); await w(50);
        ctl.close();
      },
    }), { headers: { "content-type": "text/event-stream" } });
    const messung: Record<string, unknown> = {};
    await c.streamLesen(strom, "FRAGE", () => {}, performance.now(), messung);
    return { s: messung.sse as Record<string, number>, ereignis: ev("Antwort. Mehr.").length };
  });
  expect(r.s.pause).toBeGreaterThan(500);
  expect(r.s.pauseEreignisse).toBe(2);
  expect(r.s.pauseStrom).toBe(2 * r.ereignis);
});

test("Diagnose der Karten-Zeilen: Rück- und Folgefragen gezählt (fertig, ohne Grenze der Anzeige), Anzeige und Protokoll nur mit Zahlen", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const f = await import("/src/lib/folgefragen.ts");
    const rf = await import("/src/lib/rueckfragen.ts");
    const z = await import("/src/lib/zeiten.ts");
    const m = await import("/server/src/messung.ts");
    const zeilen: string[] = [];
    const info = console.info;
    console.info = (x: string) => { zeilen.push(x); };
    m.messungLoggen({ app: "a", kartenAnzahl: 3, kartenFertig: 2, kartenPause: 6400, kartenBeiPause: 2, kartenSteht: 7000, vorbereitungSuchbegriffe: 900, vorbereitungQuellen: 20000, vorbereitungToken: 300, vorbereitungQuelleMax: 19500, vorbereitungAnzahl: 2, vorbereitungFehler: 0, ssePauseBei: 1200, sseZeichen: 1300 });
    console.info = info;
    const basis = { art: "kurz" as const, eroeffnung: false, bisErstes: 1, vorbereitung: 21400, anmeldung: null, gespraech: null, ersteCopilot: null, schreiben: null, vorrat: false, durchlaeufe: 1, gesamt: 1, zeichenAntwort: 10, zeichenAuszuege: 0, zeichenAnweisung: 0 };
    return {
      rueck: rf.rueckfragenStand("Ein paar Angaben:\nRÜCKFRAGE: Welches Produkt? :: A | B\nRÜCKFRAGE (optional): Wie heißt das Pro"),
      rueckAlle: rf.rueckfragenStand("Ein paar Angaben:\nRÜCKFRAGE: Welches Produkt? :: A | B\nRÜCKFRAGE: Wie heißt das Projekt?\n"),
      ohne: rf.rueckfragenStand("Nur Text."),
      // fünf Fragen in der Zeile, die Anzeige nimmt höchstens vier; die fünfte ist noch nicht fertig
      folgen: f.folgefragenStand("Hallo.\n\nFOLGEFRAGEN: Eins? | Zwei? | Drei? | Vier? | Was koste"),
      folgenOhne: f.folgefragenStand("Hallo."),
      text: z.zeitenText({ ...basis, nachlauf: 8000, kartenZeile: null, kartenAnzahl: 3, kartenFertig: 2, kartenPause: 6400, kartenBeiPause: 1, kartenSteht: 7000, vorbereitungSuchbegriffe: 900, vorbereitungQuellen: 20000, vorbereitungToken: 300, vorbereitungQuelleMax: 19500, vorbereitungAnzahl: 2, vorbereitungFehler: 1 }),
      textOhne: z.zeitenText(basis),
      log: zeilen.join("\n"),
    };
  });
  expect([r.rueck.anzahl, r.rueck.fertig]).toEqual([2, 1]);
  expect([r.rueckAlle.anzahl, r.rueckAlle.fertig]).toEqual([2, 2]);
  expect([r.ohne.anzahl, r.ohne.fertig, r.ohne.inhalt]).toEqual([0, 0, ""]);
  expect([r.folgen.anzahl, r.folgen.fertig]).toEqual([5, 4]);
  expect([r.folgenOhne.anzahl, r.folgenOhne.fertig]).toEqual([0, 0]);
  expect(r.text).toContain("3 Karten-Zeilen geschrieben, 2 fertig, längste Pause darin 6,4 s bei 1 fertigen, Inhalt stand nach 7,0 s");
  expect(r.text).toContain("Vorbereitung 21,4 s (Suchbegriffe 0,9 s, Quellen lesen 20,0 s, davon Anmeldung 0,3 s, langsamste von 2 Quellen 19,5 s, 1 mit Fehler)");
  expect(r.textOhne).not.toContain("Karten-Zeilen");
  expect(r.textOhne).toContain("Vorbereitung 21,4 s");
  expect(r.textOhne).not.toContain("Quellen lesen");
  const log = JSON.parse(r.log.replace("[Messung] ", "")) as Record<string, unknown>;
  expect(log).toMatchObject({ kartenAnzahl: 3, kartenFertig: 2, kartenPause: 6400, kartenBeiPause: 2, kartenSteht: 7000, vorbereitungSuchbegriffe: 900, vorbereitungQuellen: 20000, vorbereitungToken: 300, vorbereitungQuelleMax: 19500, vorbereitungAnzahl: 2, vorbereitungFehler: 0, ssePauseBei: 1200, sseZeichen: 1300 });
});

test("Vorbereitung: Quellen lesen wird gemessen, die langsamste Quelle zählt, nur Zahlen", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const w = await import("/src/lib/ki/wissen.ts");
    const m = w.wissenMessungNeu();
    const q = (typ: string) => ({ id: typ, typ, titel: "", url: "", tage: 7, filter: "" });
    const a = await w.wissenAuszuege([q("mail"), q("kalender")] as never, "Frage", undefined, undefined, m);
    return { m, fehler: a.filter((x) => x.fehler).length };
  });
  expect(r.m.quellen).toBe(2);
  expect(r.m.token).toBeNull();                       // keine SharePoint-Quelle: keine Graph-Anmeldung
  expect(r.m.quelleMax).not.toBeNull();
  expect(r.m.gesamt).toBeGreaterThanOrEqual(r.m.quelleMax!);
  expect(r.m.fehler).toBe(r.fehler);
  expect(Object.values(r.m).every((v) => v === null || typeof v === "number")).toBe(true);   // nur Zahlen
});

test("Stream: ein später wiederkehrender Anfang ist kein verstecktes Zweitfassungs-Wachstum, wenn der Text anders weitergeht", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const c = await import("/src/lib/ki/copilot.ts");
    const kopf = "Für Körber gilt Folgendes beim Thema CRA: ";
    const eins = `${kopf}Punkt eins ist die Meldepflicht mit allen Fristen und Zuständigkeiten im Detail beschrieben und gilt seit September 2026 für alle betroffenen Produkte.`;
    const zwei = `${kopf}Punkt zwei ist die SBOM mit allen Komponenten, Abhängigkeiten und Lieferketten im Überblick, die bei jeder neuen Schwachstelle sofort geprüft werden müssen.`;
    const ev = (t: string) => `data: ${JSON.stringify({ id: "c1", messages: [{ text: "FRAGE" }, { text: t }] })}\n\n`;
    const schritte: string[] = [];
    const strom = new Response(new ReadableStream({
      start(ctl) { const e = new TextEncoder(); let t = eins + "\n\n"; ctl.enqueue(e.encode(ev(t))); for (let i = 0; i < zwei.length; i += 20) { t = `${eins}\n\n${zwei.slice(0, i + 20)}`; ctl.enqueue(e.encode(ev(t))); } ctl.close(); },
    }), { headers: { "content-type": "text/event-stream" } });
    const text = await c.streamLesen(strom, "FRAGE", (t) => schritte.push(t), performance.now(), {});
    // nach dem Stück, in dem der zweite Abschnitt 160 Zeichen erreicht, muss er sichtbar sein
    return { text, sichtbarZwei: schritte.some((s) => s.includes("Punkt zwei")), laenge: schritte.length };
  });
  expect(r.text).toContain("Punkt eins");
  expect(r.text).toContain("Punkt zwei ist die SBOM");
  expect(r.sichtbarZwei).toBe(true);
});

test("Stream-Diagnose: Zeitpunkt von turnCount- und Titelwechsel und letztes Ereignis, auch wenn danach kein Text mehr kommt", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const c = await import("/src/lib/ki/copilot.ts");
    const z = await import("/src/lib/zeiten.ts");
    const ev = (t: string, turn: number, name: string) => `data: ${JSON.stringify({ id: "c1", turnCount: turn, displayName: name, messages: [{ text: "FRAGE" }, { text: t }] })}\n\n`;
    const strom = new Response(new ReadableStream({
      start(ctl) {
        const e = new TextEncoder();
        ctl.enqueue(e.encode(ev("Text", 0, "")));
        ctl.enqueue(e.encode(ev("Text fertig.", 0, "")));
        // Zug gemeldet ohne neuen Text, danach noch ein stilles Ereignis und das Ende
        setTimeout(() => ctl.enqueue(e.encode(ev("Text fertig.", 1, "Titel"))), 300);
        setTimeout(() => ctl.enqueue(e.encode(ev("Text fertig.", 1, "Titel"))), 600);
        setTimeout(() => ctl.close(), 900);
      },
    }), { headers: { "content-type": "text/event-stream" } });
    const m: { sse?: Record<string, number | null> } = {};
    await c.streamLesen(strom, "FRAGE", () => {}, performance.now(), m as never);
    const s = m.sse as never as Parameters<typeof z.sseFlach>[0];
    return { sse: m.sse!, flach: z.sseFlach(s), text: z.zeitenText({ art: "kurz", eroeffnung: false, bisErstes: 1, vorbereitung: 0, anmeldung: 0, gespraech: 0, ersteCopilot: 1, schreiben: 1, vorrat: false, durchlaeufe: 1, gesamt: 1, zeichenAntwort: 1, zeichenAuszuege: 0, zeichenAnweisung: 0, laengstePause: null, pauseBei: null, nachlauf: null, kartenZeile: null, sse: s } as never) };
  });
  expect(r.sse.textLetzte!).toBeLessThan(100);
  expect(r.sse.turnZeit!).toBeGreaterThan(250);
  expect(r.sse.turnZeit!).toBeLessThan(550);
  expect(r.sse.nameZeit).toBe(r.sse.turnZeit);
  expect(r.sse.letztesEreignis!).toBeGreaterThan(550);
  expect(r.sse.ende!).toBeGreaterThanOrEqual(r.sse.letztesEreignis!);
  expect(r.sse.turn).toBe(1);
  expect(r.flach).toMatchObject({ sseTurn: 1 });
  expect(typeof r.flach.sseTurnZeit).toBe("number");
  expect(typeof r.flach.sseLetztesEreignis).toBe("number");
  expect(r.text).toMatch(/turnCount zuletzt 1, gewechselt bei 0,\d s, Titel bei 0,\d s, letztes Ereignis bei 0,\d s/);
});

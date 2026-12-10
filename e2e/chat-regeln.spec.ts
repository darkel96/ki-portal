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

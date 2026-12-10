import { test, expect } from "@playwright/test";

/** Lange Antworten werden beim Mitschreiben in Abschnitte geteilt; im Layout darf das keinen Unterschied machen */
const abschnitt = (n: number) => `## ${n}. Zusammenhang ${n}\n\nDie wesentlichen Elemente der **Vision 2035** lassen sich darstellen, siehe [Masterplan](https://firma.sharepoint.com/sites/ksca/Masterplan.docx).\n\n- Lösungen und Umsatz\n- Produktion\n\n| Ziel | Status |\n|---|---|\n| A${n} | offen |\n\n### Unterpunkt ${n}\n\nEntscheidend ist der Status.\n\n---\n\n`;
const TEXT = Array.from({ length: 6 }, (_, i) => abschnitt(i + 1)).join("") + "```text\n## kein Abschnitt im Codeblock\n\n## auch nicht\n```\n\nSchluss.";

test("Abschnitte: teilen vor Überschriften und Trennlinien, nicht im Codeblock, ergeben wieder den Text", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async (text) => {
    const { abschnitte } = await import("/src/lib/abschnitte.ts");
    const teile = abschnitte(text);
    return { gleich: teile.join("") === text, anzahl: teile.length, anfaenge: teile.map((t) => t.split("\n")[0]), leer: abschnitte("").length, ohne: abschnitte("Nur ein Absatz.\n\nNoch einer.").length };
  }, TEXT);
  expect(r.gleich).toBe(true);
  expect(r.anfaenge.slice(0, 4)).toEqual(["## 1. Zusammenhang 1", "### Unterpunkt 1", "---", "## 2. Zusammenhang 2"]);
  expect(r.anfaenge.some((a) => a.includes("kein Abschnitt"))).toBe(false);
  expect(r.anfaenge.filter((a) => a.startsWith("## kein") || a.startsWith("## auch")).length).toBe(0);
  expect(r.leer).toBe(1);
  expect(r.ohne).toBe(1);
});

test("Abschnitte: gleiche Höhe und gleiche Abstände wie ein einziger Text", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "einmal reicht");
  await page.goto("/");
  const r = await page.evaluate(async (text) => {
    const { abschnitte } = await import("/src/lib/abschnitte.ts");
    const { markdown } = await import("/src/lib/markdown.ts");
    const chat = document.createElement("div"); chat.className = "o-chat-n von-experte"; chat.style.cssText = "width:900px;position:absolute;left:0;top:0";
    document.body.append(chat);
    const einzeln = document.createElement("div"); einzeln.className = "o-body"; einzeln.innerHTML = markdown(text);
    const geteilt = document.createElement("div"); geteilt.className = "o-body";
    geteilt.innerHTML = abschnitte(text).map((t) => `<div class="o-teil">${markdown(t)}</div>`).join("");
    chat.append(einzeln, geteilt);
    const ys = (el: Element) => [...el.querySelectorAll("h3, h4, h5, p, ul, table, hr, pre")].map((e) => Math.round(e.getBoundingClientRect().top - el.getBoundingClientRect().top));
    return { hoeheEinzeln: einzeln.getBoundingClientRect().height, hoeheGeteilt: geteilt.getBoundingClientRect().height, a: ys(einzeln), b: ys(geteilt) };
  }, TEXT);
  expect(r.hoeheGeteilt).toBeGreaterThan(300);
  expect(r.hoeheGeteilt).toBeCloseTo(r.hoeheEinzeln, 0);
  expect(r.b).toEqual(r.a);
});

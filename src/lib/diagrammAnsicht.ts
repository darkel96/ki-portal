/**
 * Große Ansicht für ein gezeichnetes Diagramm: ein Fenster über der Seite, in dem man zoomen (Mausrad, Knöpfe, Tasten +/−/0),
 * verschieben (ziehen) und das Diagramm einpassen kann. Gedacht für Diagramme, die im Chat zu klein zum Lesen sind.
 * Native <dialog>: Escape schließt, der Fokus bleibt im Fenster.
 */
const MIN = 0.1, MAX = 8;

export function diagrammOeffnen(svgText: string, breite: number, hoehe: number, titel: string): void {
  const dlg = document.createElement("dialog");
  dlg.className = "o-dia-dialog";
  dlg.setAttribute("aria-label", `${titel || "Diagramm"} – große Ansicht`);

  const kopf = document.createElement("div");
  kopf.className = "o-dia-kopf";
  const h = document.createElement("strong");
  h.textContent = titel || "Diagramm";
  const knoepfe = document.createElement("div");
  knoepfe.className = "o-dia-knoepfe";
  const prozent = document.createElement("span");
  prozent.className = "o-dia-prozent";
  prozent.setAttribute("aria-live", "polite");
  const knopf = (text: string, label: string, onClick: () => void) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "o-diagramm-knopf"; b.textContent = text; b.setAttribute("aria-label", label); b.title = label;
    b.addEventListener("click", onClick);
    return b;
  };

  const flaeche = document.createElement("div");
  flaeche.className = "o-dia-flaeche";
  flaeche.tabIndex = 0;
  const inhalt = document.createElement("div");
  inhalt.className = "o-dia-inhalt";
  inhalt.style.width = `${breite}px`;
  inhalt.style.height = `${hoehe}px`;
  inhalt.innerHTML = svgText;
  flaeche.append(inhalt);

  let s = 1, x = 0, y = 0;
  const zeigen = () => {
    inhalt.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
    prozent.textContent = `${Math.round(s * 100)} %`;
  };
  const einpassen = () => {
    const r = flaeche.getBoundingClientRect();
    s = Math.min(1.6, Math.max(MIN, Math.min((r.width - 32) / breite, (r.height - 32) / hoehe)));
    x = (r.width - breite * s) / 2;
    y = Math.max(16, (r.height - hoehe * s) / 2);
    zeigen();
  };
  // Zoom um einen Punkt der Fläche: Der Punkt unter dem Zeiger bleibt stehen
  const zoomen = (faktor: number, mx?: number, my?: number) => {
    const r = flaeche.getBoundingClientRect();
    const cx = mx ?? r.width / 2, cy = my ?? r.height / 2;
    const neu = Math.min(MAX, Math.max(MIN, s * faktor));
    x = cx - (cx - x) * (neu / s);
    y = cy - (cy - y) * (neu / s);
    s = neu;
    zeigen();
  };
  const schliessen = () => dlg.close();

  knoepfe.append(
    knopf("−", "Verkleinern", () => zoomen(1 / 1.25)),
    prozent,
    knopf("+", "Vergrößern", () => zoomen(1.25)),
    knopf("Einpassen", "Ins Fenster einpassen", einpassen),
    knopf("100 %", "Originalgröße", () => { s = 1; const r = flaeche.getBoundingClientRect(); x = (r.width - breite) / 2; y = Math.max(16, (r.height - hoehe) / 2); zeigen(); }),
    knopf("Schließen", "Große Ansicht schließen", schliessen),
  );
  kopf.append(h, knoepfe);

  // Mausrad zoomt, Ziehen verschiebt, Doppelklick wechselt zwischen Einpassen und 100 %
  flaeche.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = flaeche.getBoundingClientRect();
    zoomen(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  let zieht: { px: number; py: number; x0: number; y0: number } | null = null;
  flaeche.addEventListener("pointerdown", (e) => { zieht = { px: e.clientX, py: e.clientY, x0: x, y0: y }; flaeche.setPointerCapture(e.pointerId); flaeche.dataset.zieht = "1"; });
  flaeche.addEventListener("pointermove", (e) => { if (!zieht) return; x = zieht.x0 + e.clientX - zieht.px; y = zieht.y0 + e.clientY - zieht.py; zeigen(); });
  const los = () => { zieht = null; delete flaeche.dataset.zieht; };
  flaeche.addEventListener("pointerup", los);
  flaeche.addEventListener("pointercancel", los);
  flaeche.addEventListener("dblclick", () => { if (Math.abs(s - 1) < 0.02) einpassen(); else { const r = flaeche.getBoundingClientRect(); s = 1; x = (r.width - breite) / 2; y = Math.max(16, (r.height - hoehe) / 2); zeigen(); } });
  flaeche.addEventListener("keydown", (e) => {
    if (e.key === "+" || e.key === "=") { e.preventDefault(); zoomen(1.25); }
    else if (e.key === "-") { e.preventDefault(); zoomen(1 / 1.25); }
    else if (e.key === "0") { e.preventDefault(); einpassen(); }
    else if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      const d = e.shiftKey ? 200 : 60;
      if (e.key === "ArrowLeft") x += d; else if (e.key === "ArrowRight") x -= d; else if (e.key === "ArrowUp") y += d; else y -= d;
      zeigen();
    }
  });
  // Klick neben das Fenster (auf den abgedunkelten Hintergrund) schließt
  dlg.addEventListener("click", (e) => { if (e.target === dlg) schliessen(); });
  dlg.addEventListener("close", () => dlg.remove());

  const hinweis = document.createElement("p");
  hinweis.className = "o-dia-hinweis";
  hinweis.textContent = "Mausrad zum Zoomen, Ziehen zum Verschieben, Doppelklick wechselt zwischen Einpassen und 100 %.";

  dlg.append(kopf, flaeche, hinweis);
  document.body.append(dlg);
  dlg.showModal();
  einpassen();
  flaeche.focus();
}

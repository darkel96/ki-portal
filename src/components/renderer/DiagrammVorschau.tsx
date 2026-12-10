import { useEffect, useState } from "react";
import { gestalten, mermaidSvg, svgSauber } from "@/lib/diagramm";

/**
 * Gezeichnetes Diagramm, solange die Antwort noch geschrieben wird: Ist der Codeblock schon geschlossen,
 * erscheint das Bild sofort, ohne auf das Ende der Antwort zu warten. Herunterladen und Quelltext gibt es erst
 * an der fertigen Antwort (dann zeichnet `diagrammeZeichnen` neu). Bis das Bild da ist oder wenn es nicht klappt,
 * bleibt der Platzhalter.
 */
export function DiagrammVorschau({ art, code }: { art: "mermaid" | "svg"; code: string }) {
  const [html, setHtml] = useState<string | null>(null);
  useEffect(() => {
    let gueltig = true;
    void (async () => {
      try {
        const sauber = art === "mermaid" ? await mermaidSvg(code) : svgSauber(code);
        const t = document.createElement("div");
        t.innerHTML = sauber;
        const svg = t.querySelector("svg");
        if (!svg) return;
        svg.setAttribute("role", "img");
        if (art === "mermaid") gestalten(svg as unknown as SVGSVGElement, code);
        if (gueltig) setHtml(t.innerHTML);
      } catch { /* bleibt beim Platzhalter; die fertige Antwort zeigt den Fehler */ }
    })();
    return () => { gueltig = false; };
  }, [art, code]);
  if (html === null) return <Platzhalter />;
  return <figure className="o-diagramm o-diagramm-vorschau"><div className="o-diagramm-bild" dangerouslySetInnerHTML={{ __html: html }} /></figure>;
}

export function Platzhalter() {
  return <div className="o-diagramm-wartet" role="status"><span className="o-punkte" aria-hidden="true"><i /><i /><i /></span>Diagramm wird gezeichnet{" …"}</div>;
}

import { useEffect, useRef, useState } from "react";
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy, type RenderTask } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { api } from "../api";

GlobalWorkerOptions.workerSrc = workerUrl;
export default function PdfPreview({ endpoint, previewPath }: { endpoint?: string; previewPath?: string }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1), [zoom, setZoom] = useState(100);
  const [message, setMessage] = useState(""), [pageText, setPageText] = useState("");
  const surface = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    let load: ReturnType<typeof getDocument> | undefined;
    async function open() {
      const bytes = await (await api.file(previewPath ?? (endpoint + "preview"))).arrayBuffer();
      if (!active) return;
      load = getDocument({ data: new Uint8Array(bytes), useWorkerFetch: false, useWasm: false, disableFontFace: true,
        useSystemFonts: true, enableXfa: false, maxImageSize: 16_000_000 });
      const pdf = await load.promise;
      if (active) setDoc(pdf);
    }
    open().catch((error: Error) => {
      if (active) setMessage(error.name === "PasswordException" ? "This PDF requires a password. Download the original to open it." :
        "This PDF could not be opened. You can download the original.");
    });
    return () => { active = false; void load?.destroy(); };
  }, [endpoint, previewPath]);
  useEffect(() => {
    if (!doc || !surface.current) return;
    const container = surface.current;
    let active = true, rendering: RenderTask | undefined;
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-label", "PDF page " + page); canvas.setAttribute("role", "img");
    container.replaceChildren(canvas); setPageText(""); setMessage("");
    async function draw(pdf: PDFDocumentProxy) {
      const p = await pdf.getPage(page);
      if (!active) return;
      const vp = p.getViewport({ scale: zoom / 100 });
      if (vp.width * vp.height > 16_000_000 || vp.width > 8192 || vp.height > 8192) throw new Error("Page exceeds the display limit.");
      canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height);
      rendering = p.render({ canvas, viewport: vp });
      await rendering.promise;
      const content = await p.getTextContent();
      if (active) setPageText(content.items.map(item => "str" in item ? item.str : "").join(" "));
    }
    draw(doc).catch(() => { if (active) setMessage("This page could not be displayed. Download the original to view it."); });
    return () => { active = false; rendering?.cancel(); };
  }, [doc, page, zoom]);
  return <>
    {message && <p role="alert">{message}</p>}
    {!doc && !message && <p role="status">Opening PDF…</p>}
    {doc && <><div className="file-header" role="group" aria-label="PDF controls">
      <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous page</button>
      <span aria-live="polite">Page {page} of {doc.numPages}</span>
      <button className="btn" disabled={page >= doc.numPages} onClick={() => setPage(page + 1)}>Next page</button>
      <button className="btn" disabled={zoom <= 50} onClick={() => setZoom(zoom - 25)}>Zoom out</button>
      <span>{zoom}%</span><button className="btn" disabled={zoom >= 200} onClick={() => setZoom(zoom + 25)}>Zoom in</button>
    </div><div className="pdf-surface" ref={surface} />
    {pageText && <details><summary>Page text</summary><p>{pageText}</p></details>}</>}
  </>;
}

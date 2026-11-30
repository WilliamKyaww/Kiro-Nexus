import { lazy, Suspense, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { MEDIA_PREVIEW_BYTES, TEXT_PREVIEW_BYTES, type AttachmentInfo } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { TextFilePreview } from "./TextFilePreview";
import { ImagePreview } from "./ImagePreview";
const PdfPreview = lazy(() => import("./PdfPreview"));

export function FileViewer({ path, workspaceId }: { path: string; workspaceId: string }) {
  const [refresh, setRefresh] = useState(0);
  const endpoint = "/files/content?" + new URLSearchParams({ path, workspaceId }) + "&mode=";
  const info = useQuery({ queryKey: ["attachment", workspaceId, path, refresh], enabled: workspaceId !== "none", queryFn: () => api.get<AttachmentInfo>(endpoint + "info") });
  const textFile = !!info.data && ["txt", "py", "ts", "css", "json", "csv", "html", "htm"].includes(info.data.extension);
  const imageFile = !!info.data && ["png", "svg"].includes(info.data.extension);
  const pdf = info.data?.extension === "pdf";
  const tooLarge = !!info.data && info.data.bytes > (info.data.extension === "png" || pdf ? MEDIA_PREVIEW_BYTES : TEXT_PREVIEW_BYTES);
  const content = useQuery({ queryKey: ["attachment-text", workspaceId, path, refresh], enabled: textFile && !tooLarge,
    queryFn: async () => {
      const blob = await api.file(endpoint + "preview");
      try { return new TextDecoder("utf-8", { fatal: true }).decode(await blob.arrayBuffer()); }
      catch { throw new Error("This file is not valid UTF-8 text."); }
    } });
  const download = useMutation({ mutationFn: async () => {
    const blob = await api.file(endpoint + "download");
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = path.split("/").pop()!; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } });
  return <section className="file-viewer" aria-label={`File preview: ${path}`}>
    <header className="file-header"><h2>{path}</h2><small>Read-only{info.data ? ` · ${info.data.bytes.toLocaleString("en-GB")} bytes` : ""}</small>
      <button className="btn" onClick={() => setRefresh(v => v + 1)}>Refresh</button>
      <button className="btn" disabled={!info.data || download.isPending} onClick={() => download.mutate()}>Download</button>
    </header>
    {info.error && <ErrorNote error={info.error} />}{download.error && <ErrorNote error={download.error} />}
    {info.data && (tooLarge ? <p>This file is too large to preview.</p> : pdf ? <Suspense fallback={<p role="status">Loading PDF reader…</p>}><PdfPreview key={refresh} endpoint={endpoint} /></Suspense> :
      imageFile ? <ImagePreview path={path} endpoint={endpoint} refresh={refresh} /> : !textFile ? <p>Preview unavailable for this file type.</p> :
      content.error ? <ErrorNote error={content.error} /> : content.data === undefined ? <p role="status">Loading file…</p> :
      content.data === "" ? <p>The file is empty.</p> : <TextFilePreview extension={info.data.extension} source={content.data} />)}
  </section>;
}

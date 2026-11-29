import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";

const tags = new Set(["svg", "g", "title", "desc", "path", "circle", "rect", "ellipse", "line", "polyline", "polygon", "text", "tspan"]);
const attrs = new Set(["xmlns", "width", "height", "viewBox", "preserveAspectRatio", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "d", "points", "transform", "fill", "stroke", "stroke-width", "opacity", "font-size", "text-anchor", "font-family"]);
async function imageData(blob: Blob, svg: boolean) {
  if (svg) {
    const source = await blob.text();
    const fallback = { source, image: null };
    if (/<!DOCTYPE|<\?[^x]|<\?xml-stylesheet/i.test(source)) return fallback;
    const xml = new DOMParser().parseFromString(source, "image/svg+xml");
    const root = xml.documentElement;
    if (root.localName !== "svg" || root.namespaceURI !== "http://www.w3.org/2000/svg") return fallback;
    const elements = Array.from(xml.getElementsByTagName("*"));
    if (elements.length > 3000 || elements.some(el => el.namespaceURI !== root.namespaceURI || !tags.has(el.localName) ||
      Array.from(el.attributes).some(a => !attrs.has(a.name) || (a.name !== "xmlns" && /url\s*\(|[:\\]/i.test(a.value))))) return fallback;
    return { source: null, image: new Blob([new XMLSerializer().serializeToString(root)], { type: "image/svg+xml" }) };
  }
  const header = new Uint8Array(await blob.slice(0, 24).arrayBuffer());
  if (header.length < 24 || ![137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => header[i] === v)) throw new Error("Invalid PNG file.");
  const view = new DataView(header.buffer);
  const w = view.getUint32(16), h = view.getUint32(20);
  if (!w || !h || w * h > 16_000_000) throw new Error("The image dimensions exceed the preview limit.");
  return { source: null, image: blob.slice(0, blob.size, "image/png") };
}
export function ImagePreview({ path, endpoint, refresh }: { path: string; endpoint: string; refresh: number }) {
  const data = useQuery({ queryKey: ["attachment-image", endpoint, refresh],
    queryFn: async () => imageData(await api.file(endpoint + "preview"), /\.svg$/i.test(path)) });
  const [url, setUrl] = useState(""), [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
    const objectUrl = data.data?.image ? URL.createObjectURL(data.data.image) : "";
    setUrl(objectUrl);
    return () => { if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [data.data]);
  if (data.error) return <ErrorNote error={data.error} />;
  if (data.data?.source !== null && data.data?.source !== undefined) return <><p>Showing SVG source. This drawing uses elements outside the static preview.</p><pre className="file-source">{data.data.source}</pre></>;
  if (failed) return <p role="alert">The image could not be decoded.</p>;
  return url ? <img className="file-image" src={url} alt={path} onError={() => setFailed(true)} /> : <p role="status">Loading image…</p>;
}

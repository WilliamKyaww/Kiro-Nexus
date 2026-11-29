export const attachmentUrl = (path: string) => "/notes?file=" + encodeURIComponent(path);
export function relativeAttachment(href: string, from: string) {
  if (!href || /^[a-z][a-z\d+.-]*:|^[#/\\?]/i.test(href)) return null;
  let decoded: string;
  try { decoded = decodeURIComponent(href.split(/[?#]/)[0]!); } catch { return null; }
  if (!decoded || /[\\:\u0000]/.test(decoded) || /\.md$/i.test(decoded)) return null;
  const parts = from.split("/").slice(0, -1);
  for (const part of decoded.split("/")) {
    if (part === "..") { if (!parts.length) return null; parts.pop(); }
    else if (part !== "." && part !== "") {
      if (part.startsWith(".") || part.toLowerCase() === "node_modules") return null;
      parts.push(part);
    }
  }
  return parts.length ? parts.join("/") : null;
}

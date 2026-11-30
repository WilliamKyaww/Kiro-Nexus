import { createElement, useMemo, type ReactNode } from "react";

const formatting = new Set("p div span article section main header footer h1 h2 h3 h4 h5 h6 strong b em i s u small sub sup mark ul ol li blockquote pre code table thead tbody tfoot tr th td caption dl dt dd br hr".split(" "));
const discard = new Set("script style noscript template form iframe frame frameset object embed svg math head link meta base img picture video audio source input button select textarea".split(" "));

export function StaticHtml({ source }: { source: string }) {
  const result = useMemo(() => {
    const template = document.createElement("template");
    template.innerHTML = source;
    let count = 0;
    function children(node: Node, depth: number): ReactNode[] {
      if (depth > 80) throw new Error("depth");
      return Array.from(node.childNodes, (child, key) => {
        if (++count > 12000) throw new Error("size");
        if (child.nodeType === Node.TEXT_NODE) return child.textContent;
        if (child.nodeType !== Node.ELEMENT_NODE) return null;
        const el = child as Element;
        if (el.namespaceURI !== "http://www.w3.org/1999/xhtml" || discard.has(el.localName)) return null;
        // Construct only known elements. No source attribute, URL or event handler is transferred.
        if (el.localName === "br" || el.localName === "hr") return createElement(el.localName, { key });
        return createElement(formatting.has(el.localName) ? el.localName : "span", { key }, children(el, depth + 1));
      });
    }
    try { return children(template.content, 0); } catch { return null; }
  }, [source]);
  return result ? <article className="preview" aria-label="Static HTML">{result}</article> :
    <p role="status">This document exceeds the reading-view limit. Use Source to read it.</p>;
}

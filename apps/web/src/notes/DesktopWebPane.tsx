import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export function DesktopWebPane({ workspaceId }: { workspaceId: string }) {
  const [page, setPage] = useState<WebPanePage | null>(null), [error, setError] = useState("");
  const surface = useRef<HTMLDivElement>(null);
  const send = useCallback((action: string, arg?: unknown) => {
    void window.nexusWeb?.command(action, workspaceId, arg).catch(() => setError("The web pane could not complete this action."));
  }, [workspaceId]);
  useEffect(() => {
    const off = window.nexusWeb?.subscribe(s => { if (s.scope === workspaceId) setPage(s.page); });
    const open = (e: Event) => { setError(""); send("open", (e as CustomEvent<string>).detail); };
    window.addEventListener("nexus-open-web", open);
    return () => { window.removeEventListener("nexus-open-web", open); off?.(); send("close"); };
  }, [send, workspaceId]);
  useLayoutEffect(() => {
    const el = surface.current;
    if (!el || !page) return;
    let frame = 0;
    const place = () => {
      const box = el.getBoundingClientRect();
      const overlay = document.querySelector("dialog[open], .menu, .review-bar, .scrim, .nav-open");
      if (overlay || document.hidden || box.width < 24 || box.height < 24) send("bounds", null);
      else send("bounds", { x: box.x, y: box.y, width: box.width, height: box.height });
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(place); };
    place();
    const size = new ResizeObserver(schedule); size.observe(el);
    const changes = new MutationObserver(schedule);
    changes.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open", "class", "hidden"] });
    window.addEventListener("scroll", schedule, true); window.addEventListener("resize", schedule);
    document.addEventListener("visibilitychange", schedule);
    return () => { cancelAnimationFrame(frame); changes.disconnect(); size.disconnect();
      window.removeEventListener("scroll", schedule, true); window.removeEventListener("resize", schedule);
      document.removeEventListener("visibilitychange", schedule); send("bounds", null); };
  }, [page?.id, send]);
  if (!page && !error) return null;
  return <aside className="desktop-web" aria-label="Web pane">
    <header className="file-header"><strong>{page ? new URL(page.url).origin : "Web pane"}</strong>
      <button className="btn" onClick={() => { send("close"); setError(""); }}>Close web pane</button></header>
    {page && <><p className="web-address" title={page.url}>{page.url}</p>
      <div className="row"><button className="btn" onClick={() => send("retry")}>Retry</button>
        <button className="btn" onClick={() => send("external")}>Open in system browser</button></div>
      {page.loading && <p role="status">Loading page…</p>}
      {page.notice && <p role="status">{page.notice}</p>}</>}
    {error && <p role="alert">{error}</p>}
    <div className="web-guest-slot" ref={surface} />
  </aside>;
}

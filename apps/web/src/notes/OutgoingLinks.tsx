import { useMemo } from "react";
import { Link } from "react-router";
import { linksIn, resolveNoteTarget, slugOf } from "@nexus/markdown";
import { notePathParam } from "../api";

export function OutgoingLinks({ text, from, notes }: { text: string; from: string; notes: readonly string[] }) {
  const links = useMemo(() => {
    const seen = new Set<string>();
    return linksIn(text).flatMap(ref => {
      const key = JSON.stringify([ref.target, ref.heading]);
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ key, label: ref.target + (ref.heading ? "#" + ref.heading : ""), slug: ref.heading ? slugOf(ref.heading) : null,
        target: resolveNoteTarget(ref.target, notes, from) }];
    });
  }, [text, from, notes]);
  return <section className="details-group" aria-label="Outgoing links">
    <h2>Outgoing links</h2>
    {!links.length ? <p className="muted">No outgoing note links.</p> : <ul className="outline">
      {links.map(({ key, label, slug, target }) => <li key={key}>
        {target.status === "ok" ? <Link to={notePathParam(target.path, slug)}>{label}</Link> :
          target.status === "missing" ? <span>{label} · Unresolved</span> :
          <><span>{label} · Choose a note</span><ul>
            {target.candidates.map(path => <li key={path}><Link to={notePathParam(path, slug)}>{path}</Link></li>)}
          </ul></>}
      </li>)}
    </ul>}
  </section>;
}

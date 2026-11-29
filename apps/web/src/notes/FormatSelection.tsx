import { useRef, useState } from "react";
import { formats, type Format } from "./formatting";

export function FormatSelection({ apply }: { apply: (format: Format, url?: string) => void }) {
  const [choice, setChoice] = useState<Format>("Bold");
  const [url, setUrl] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  return <div className="selection-format" role="group" aria-label="Format selection">
    <select aria-label="Formatting command" value={choice} onChange={e => setChoice(e.target.value as Format)}>
      {formats.map(kind => <option key={kind}>{kind}</option>)}
    </select>
    <button type="button" className="btn" onClick={() => {
      if (choice === "Link") { setUrl(""); dialog.current?.showModal(); } else apply(choice);
    }}>Apply format</button>
    <dialog ref={dialog} className="folder-dialog" aria-label="Insert link"><form onSubmit={e => {
      e.preventDefault(); dialog.current?.close(); apply("Link", url.trim());
    }}>
      <label>Destination<input required value={url} onChange={e => setUrl(e.target.value)} /></label>
      <div className="folder-actions"><button type="button" className="btn" onClick={() => dialog.current?.close()}>Cancel</button>
        <button className="btn btn-primary" disabled={!url.trim()}>Insert link</button></div>
    </form></dialog>
  </div>;
}

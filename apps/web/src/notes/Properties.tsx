// A note's properties above its preview (nexus-refresh D5): each value edits in place, and a
// change becomes the note's draft, so it saves (or autosaves) like typing would. YAML that Nexus
// does not edit is shown as written.
import { useEffect, useState, type FormEvent } from "react";
import { Icon } from "../components/Icon";
import { PROPERTY_KEY, withProperties, type FrontMatter, type Property, type PropertyValue } from "./frontMatter";

export function NoteProperties({ fm, text, onChange, readOnly, adding, onAdding }: {
  /** The note's front matter, or null for a note without one that is being given a property. */
  fm: FrontMatter | null;
  text: string;
  onChange: (next: string) => void;
  readOnly: boolean;
  /** Whether the "Add a property" form is open. */
  adding: boolean;
  onAdding: (open: boolean) => void;
}) {
  if (fm && !fm.properties) {
    return (
      <section className="note-props is-raw" aria-label="Properties">
        <p className="note-props-note">These properties use YAML that Nexus shows as written. Edit them in Markdown.</p>
        <pre>{fm.raw}</pre>
      </section>
    );
  }
  const props = fm?.properties ?? [];
  const commit = (next: Property[]) => onChange(withProperties(text, next));
  return (
    <section className="note-props" aria-label="Properties">
      {props.length ? (
        <dl>
          {props.map((p, i) => (
            <PropertyRow key={p.key} property={p} readOnly={readOnly}
              onChange={(value) => commit(props.map((q, j) => (j === i ? { ...q, value } : q)))}
              onRemove={() => commit(props.filter((_, j) => j !== i))} />
          ))}
        </dl>
      ) : null}
      {readOnly ? null : adding
        ? <AddProperty taken={props.map((p) => p.key)} onAdd={(p) => { commit([...props, p]); onAdding(false); }} onCancel={() => onAdding(false)} />
        : <button type="button" className="btn btn-primary btn-sm note-props-add" onClick={() => onAdding(true)}><Icon name="plus" />Add property</button>}
    </section>
  );
}

function PropertyRow({ property, readOnly, onChange, onRemove }: {
  property: Property; readOnly: boolean; onChange: (value: PropertyValue) => void; onRemove: () => void;
}) {
  const list = Array.isArray(property.value);
  const shown = list ? (property.value as string[]).join(", ") : (property.value as string);
  const [value, setValue] = useState(shown);
  useEffect(() => setValue(shown), [shown]);
  const commit = () => {
    if (value === shown) return;
    onChange(list ? value.split(",").map((s) => s.trim()).filter(Boolean) : value.trim());
  };
  return (
    <div className="note-prop">
      <dt title={list ? "A list: separate items with commas" : undefined}>{property.key}</dt>
      <dd>
        <input value={value} aria-label={`Property ${property.key}`} readOnly={readOnly} placeholder={list ? "Items, separated by commas" : "Empty"}
          onChange={(e) => setValue(e.target.value)} onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); commit(); }
            else if (e.key === "Escape") setValue(shown);
          }} />
        {readOnly ? null : <button type="button" className="icon-btn is-delete note-prop-remove" aria-label={`Remove property ${property.key}`} title="Remove property" onClick={onRemove}><Icon name="trash" /></button>}
      </dd>
    </div>
  );
}

function AddProperty({ taken, onAdd, onCancel }: { taken: string[]; onAdd: (p: Property) => void; onCancel: () => void }) {
  const [key, setKey] = useState("");
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const name = key.trim();
    if (!PROPERTY_KEY.test(name)) { setError("Start the name with a letter; then use letters, digits, spaces, - or _."); return; }
    if (taken.includes(name)) { setError(`${name} is already a property.`); return; }
    onAdd({ key: name, value: value.trim() });
  };
  return (
    <form className="note-props-new" onSubmit={submit} aria-label="Add a property">
      <input autoFocus aria-label="Property name" placeholder="Name" value={key} onChange={(e) => { setKey(e.target.value); setError(""); }}
        onKeyDown={(e) => { if (e.key === "Escape") onCancel(); }} />
      <input aria-label="Property value" placeholder="Value" value={value} onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Escape") onCancel(); }} />
      <button className="btn btn-primary btn-sm"><Icon name="plus" />Add</button>
      <button type="button" className="btn btn-sm btn-ghost" onClick={onCancel}>Cancel</button>
      {error ? <p className="field-error" role="alert">{error}</p> : null}
    </form>
  );
}

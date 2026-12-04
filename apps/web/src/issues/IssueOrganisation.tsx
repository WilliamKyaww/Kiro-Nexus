import { useState, type KeyboardEvent } from "react";
import { ISSUE_CHECKLIST_LIMIT, ISSUE_LABEL_LIMIT, type IssueCheck, type IssuePatch } from "@nexus/schema";
import { Icon } from "../components/Icon";

export function IssueOrganisation({ labels, checklist, onChange }: {
  labels: string[]; checklist: IssueCheck[]; onChange: (patch: IssuePatch) => void;
}) {
  const [label, setLabel] = useState("");
  const [check, setCheck] = useState("");
  const nextLabel = label.trim();
  const duplicate = labels.some((value) => value.toLowerCase() === nextLabel.toLowerCase());
  const canAddLabel = Boolean(nextLabel && !duplicate && labels.length < ISSUE_LABEL_LIMIT);
  const canAddCheck = Boolean(check.trim() && checklist.length < ISSUE_CHECKLIST_LIMIT);
  const done = checklist.filter((item) => item.done).length;
  const addLabel = () => {
    if (!canAddLabel) return;
    onChange({ labels: [...labels, nextLabel] });
    setLabel("");
  };
  const addCheck = () => {
    if (!canAddCheck) return;
    onChange({ checklist: [...checklist, { id: crypto.randomUUID(), text: check.trim(), done: false }] });
    setCheck("");
  };
  const addOnEnter = (event: KeyboardEvent, add: () => void) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    add();
  };
  const edit = (id: string, patch: Partial<Pick<IssueCheck, "text" | "done">>) =>
    onChange({ checklist: checklist.map((item) => item.id === id ? { ...item, ...patch } : item) });
  return (
    <div className="issue-organisation">
      <fieldset>
        <legend>Labels</legend>
        {labels.length ? <ul className="issue-labels">{labels.map((value) => (
          <li key={value}><span>{value}</span>
            <button type="button" className="icon-btn is-delete" aria-label={`Remove label ${value}`} title="Remove label"
              onClick={() => onChange({ labels: labels.filter((label) => label !== value) })}><Icon name="trash" /></button>
          </li>
        ))}</ul> : null}
        <div className="row issue-add-item">
          <input aria-label="New label" placeholder="New label" value={label} maxLength={32}
            onChange={(event) => setLabel(event.target.value)} onKeyDown={(event) => addOnEnter(event, addLabel)} />
          <button type="button" className="btn btn-primary" disabled={!canAddLabel} onClick={addLabel}><Icon name="plus" />Add label</button>
        </div>
        {duplicate ? <p className="muted">This issue already has that label.</p> : null}
      </fieldset>
      <fieldset>
        <legend>Checklist{checklist.length ? <span className="muted"> {done}/{checklist.length} completed</span> : null}</legend>
        {checklist.length ? <ul className="issue-checklist">
          {checklist.map((item, index) => (
            <li key={item.id}>
              <input type="checkbox" aria-label={`Complete ${item.text || `item ${index + 1}`}`} checked={item.done}
                onChange={(event) => edit(item.id, { done: event.target.checked })} />
              <input aria-label={`Checklist item ${index + 1}`} value={item.text} maxLength={200} required pattern=".*\S.*"
                onChange={(event) => edit(item.id, { text: event.target.value })} />
              <button type="button" className="icon-btn is-delete" aria-label={`Remove checklist item ${index + 1}`} title="Remove item"
                onClick={() => onChange({ checklist: checklist.filter(({ id }) => id !== item.id) })}><Icon name="trash" /></button>
            </li>
          ))}
        </ul> : null}
        <div className="row issue-add-item">
          <input aria-label="New checklist item" placeholder="New checklist item" value={check} maxLength={200}
            onChange={(event) => setCheck(event.target.value)} onKeyDown={(event) => addOnEnter(event, addCheck)} />
          <button type="button" className="btn btn-primary" disabled={!canAddCheck} onClick={addCheck}><Icon name="plus" />Add item</button>
        </div>
      </fieldset>
    </div>
  );
}

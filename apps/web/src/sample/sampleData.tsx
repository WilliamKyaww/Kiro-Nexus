// Sample data (Will, 4 December 2026, DEC-145): the fictional term a new user adds in one click,
// from Home or Settings, and removes the same way. The service keeps the list of what it added
// (.nexus/sample.json), so these calls never touch the user's own notes, boards or events.
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import type { SampleCounts, SampleDataView, SampleRemoval, WorkspaceView } from "@nexus/schema";
import { api, ApiError } from "../api";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { examplePath } from "../format";
import { notify } from "../shell/actionCards";
import { exactTime } from "../shell/time";

export const sampleKey = ["sample-data"] as const;

export function useSampleData(enabled = true) {
  return useQuery({ queryKey: sampleKey, queryFn: () => api.get<SampleDataView>("/sample-data"), enabled });
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "14 notes, 3 boards, 19 issues, 10 events and 21 timetable blocks". */
export function countsText(c: SampleCounts): string {
  const parts = [plural(c.notes, "note"), plural(c.projects, "board"), plural(c.issues, "issue"), plural(c.events, "event"), plural(c.entries, "timetable block")];
  return `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}
const problem = (e: unknown) => (e instanceof ApiError ? e.message : "The service did not answer.");

/** Everything on screen may have changed: notes, boards, events, the timetable and Home. */
const refreshAll = (client: QueryClient) => client.invalidateQueries();

async function add(client: QueryClient): Promise<SampleDataView> {
  try { return await api.post<SampleDataView>("/sample-data"); } finally { await refreshAll(client); }
}
async function remove(client: QueryClient): Promise<SampleRemoval> {
  try { return await api.post<SampleRemoval>("/sample-data/remove"); } finally { await refreshAll(client); }
}

function removedText(r: SampleRemoval): string {
  const kept = [
    r.keptProjects.length ? `kept ${r.keptProjects.join(", ")}, which ${r.keptProjects.length === 1 ? "has" : "have"} issues of yours` : "",
    r.keptFolder ? `kept the folder “${r.keptFolder}”, which has notes of yours` : "",
  ].filter(Boolean);
  return `Removed the sample data: ${countsText(r.removed)}. The notes are in Recently deleted.${kept.length ? ` Nexus ${kept.join(" and ")}.` : ""}`;
}

/** Adds the sample to the open workspace, with a corner card whose Undo removes it again (DEC-131). */
export function useAddSample() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => add(client),
    onSuccess: (view) => notify(`Added the sample data: ${countsText(view.counts)}. Start with the note “Start here” in “${view.folder}”.`, {
      undo: async () => { await remove(client); },
      redo: async () => { await add(client); },
    }),
    onError: (e) => notify(`Could not add the sample data: ${problem(e)}`, { tone: "error" }),
  });
}

export function useRemoveSample() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => remove(client),
    onSuccess: (r) => notify(removedText(r)),
  });
}

/** Makes a new workspace with only the sample in it, and opens it on Home. */
export function useStartSampleWorkspace() {
  const client = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: (targetPath: string) => api.post<{ path: string; sample: SampleDataView }>("/sample-data/workspace", { targetPath }),
    onSuccess: async ({ path, sample }) => {
      await client.invalidateQueries({ queryKey: ["workspace"] });
      void client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "workspace" });
      notify(`Opened “${path.split(/[\\/]/).at(-1)}” with the sample data: ${countsText(sample.counts)}.`);
      navigate("/");
    },
  });
}

/** The folder for a new sample workspace: the service's suggestion until the user edits it. */
export function SampleWorkspaceForm({ cta = "Add sample data", label = "New folder for the sample workspace" }: { cta?: string; label?: string }) {
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace") });
  const [path, setPath] = useState<string | null>(null);
  const value = path ?? workspace.data?.suggestedSamplePath ?? "";
  const start = useStartSampleWorkspace();
  return (
    <form className="ws-form sample-start" aria-label="Start a sample workspace" onSubmit={(e: FormEvent) => { e.preventDefault(); start.mutate(value.trim()); }}>
      <label>{label}<input value={value} onChange={(e) => setPath(e.target.value)} placeholder={examplePath("Nexus sample")} required className="ws-path-field" size={Math.min(60, Math.max(30, value.length + 2))} spellCheck={false} /></label>
      <div className="ws-actions">
        <button type="submit" className="btn btn-primary" disabled={start.isPending || !value.trim()}><Icon name="plus" />{start.isPending ? "Adding" : cta}</button>
      </div>
      {start.error ? <ErrorNote error={start.error} /> : null}
    </form>
  );
}

/** Settings' Sample data: add it to this workspace or remove it, or start a workspace of its own. */
export function SampleDataSettings({ hasWorkspace }: { hasWorkspace: boolean }) {
  const view = useSampleData(hasWorkspace);
  const addSample = useAddSample();
  const removeSample = useRemoveSample();
  const [confirming, setConfirming] = useState(false);
  const v = view.data;
  return (
    <div className="set-stack">
      <section className="set-group" aria-labelledby="settings-sample-h" id="settings-sample">
        <h2 id="settings-sample-h">Sample data</h2>
        <p className="set-intro">
          A fictional term to explore Nexus with: a student's notes, three boards of issues with due dates, a calendar of meetings and deadlines,
          and a timetable of classes with a term and teaching weeks, all linked to each other. Every date is counted from today.
        </p>
        {!hasWorkspace ? <p className="set-intro">No workspace is open. Start one that holds only the sample, below.</p> : null}
        {view.error ? <ErrorNote error={view.error} /> : null}
        {hasWorkspace && v ? (
          <div className="sample-status">
            {v.state === "none" ? <>
              <p>Adds {countsText(v.counts)} to this workspace. They are marked as sample data: the notes are in their own folder, the boards and the term say “(sample)”, and every issue has the label Sample. Nothing of yours is changed.</p>
              <button type="button" className="btn btn-primary" disabled={addSample.isPending} onClick={() => addSample.mutate()}><Icon name="plus" />{addSample.isPending ? "Adding" : "Add sample data"}</button>
            </> : <>
              <p>{v.state === "adding"
                ? "An import of the sample data stopped part-way. Remove what it added, then add it again."
                : <>Added <time dateTime={v.addedAt ?? undefined} title={v.addedAt ? exactTime(v.addedAt) : undefined}>{v.addedAt ? exactTime(v.addedAt) : ""}</time>: {countsText(v.counts)} are here now, with the notes in “{v.folder}”.</>}</p>
              <button type="button" className="btn btn-delete" onClick={() => setConfirming(true)}><Icon name="trash" />Remove sample data</button>
            </>}
          </div>
        ) : null}
        <ConfirmDelete open={confirming} title="Remove the sample data?" action="Remove sample data" busy={removeSample.isPending} error={removeSample.error}
          onConfirm={() => removeSample.mutate(undefined, { onSuccess: () => setConfirming(false) })} onClose={() => setConfirming(false)}>
          <p>Its notes go to Recently deleted, where they stay for 30 days. Its boards, issues, events, classes, modules and term are deleted. Your own notes, boards, events and classes stay as they are, and so does a sample board or folder you have added to.</p>
        </ConfirmDelete>
      </section>
      <section className="set-group set-sub" aria-labelledby="sample-own-h">
        <h3 id="sample-own-h">{hasWorkspace ? "Or keep it apart" : "Start with sample data"}</h3>
        <p className="set-intro">{hasWorkspace ? "Make a new workspace that holds only the sample, and open it. Your workspace stays as it is, in the recent list." : "Nexus makes the folder, fills it with the sample and opens it."}</p>
        <SampleWorkspaceForm />
      </section>
    </div>
  );
}

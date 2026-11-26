// In-memory issue search for the shell's search (wireframe features, Requirement 3.1). It is
// separate from the note section index, so note search and Ask's search_notes are unchanged
// (Requirement 3.7). Rebuilt from WorkspaceService whenever issues.json or projects.json change.
import MiniSearch from "minisearch";
import type { IssueSearchResult, IssueStatus } from "@nexus/schema";
import type { ChangeEvent, WorkspaceService } from "../workspace/service";
import { snippet } from "./search";

interface IssueDoc {
  id: string;
  key: string;
  title: string;
  description: string;
  status: IssueStatus;
  projectKey: string;
}

/** The files whose changes can change what an issue search returns. */
const SOURCES = new Set([".nexus/issues.json", ".nexus/projects.json"]);

export class IssueIndex {
  private index = IssueIndex.fresh();
  private readonly docs = new Map<string, IssueDoc>();
  private readonly onChange = (e: ChangeEvent) => {
    if (SOURCES.has(e.path)) this.rebuild();
  };

  private constructor(private readonly service: WorkspaceService) {}

  /** The note index's options (prefix and small-typo matching, every word first), over issue fields. */
  private static fresh() {
    return new MiniSearch<IssueDoc>({
      fields: ["key", "title", "description"],
      storeFields: ["key"],
      searchOptions: { boost: { key: 3, title: 2 }, prefix: true, fuzzy: 0.2, combineWith: "AND" },
    });
  }

  static build(service: WorkspaceService): IssueIndex {
    const idx = new IssueIndex(service);
    idx.rebuild();
    service.events.on("change", idx.onChange);
    return idx;
  }

  dispose(): void {
    this.service.events.off("change", this.onChange);
  }

  /** The service holds issues and projects in memory and updates them before it emits, so this is synchronous. */
  rebuild(): void {
    const keys = new Map(this.service.listProjects().map((p) => [p.id, p.key]));
    const docs = this.service.listIssues().map((i): IssueDoc => ({
      id: i.id, key: i.key, title: i.title, description: i.description, status: i.status, projectKey: keys.get(i.projectId) ?? "?",
    }));
    const index = IssueIndex.fresh();
    index.addAll(docs);
    this.index = index;
    this.docs.clear();
    for (const d of docs) this.docs.set(d.id, d);
  }

  search(query: string, limit = 20): IssueSearchResult[] {
    const q = query.trim();
    if (!q) return [];
    let hits = this.index.search(q);
    if (hits.length === 0 && /\s/.test(q)) hits = this.index.search(q, { combineWith: "OR" });
    const found = hits.flatMap((hit) => {
      const doc = this.docs.get(String(hit.id));
      return doc ? [{ doc, terms: hit.terms }] : [];
    });
    // An issue typed by its whole key comes first, ahead of NEX-10 and NEX-11 for "NEX-1".
    const exact = [...this.docs.values()].find((d) => d.key.toLowerCase() === q.toLowerCase());
    if (exact) {
      const at = found.findIndex((f) => f.doc.id === exact.id);
      const [entry] = at >= 0 ? found.splice(at, 1) : [{ doc: exact, terms: [] as string[] }];
      found.unshift(entry!);
    }
    return found.slice(0, limit).map(({ doc, terms }) => ({
      key: doc.key, title: doc.title, status: doc.status, projectKey: doc.projectKey,
      snippet: snippet(doc.description, terms),
    }));
  }
}

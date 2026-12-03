// Stream D: the graph of notes and issues (wireframe features, Requirement 12).
// `GET /api/v1/graph` returns a GraphView; the Graph page draws it.
import type { IssueStatus } from "./index";

export type GraphNodeKind = "note" | "issue";
/**
 * - `wikilink`: a link from one note to another: a [[link]], by the shared link rule (DEC-030),
 *   or a Markdown link to the note's file, such as `[text](../folder/note.md)` (DEC-117);
 * - `mention`: an existing issue's key written in a note, outside code;
 * - `note-link`: one of an issue's `noteLinks`, from the issue to the note.
 */
export type GraphEdgeKind = "wikilink" | "mention" | "note-link";

export interface GraphNode {
  /** `note:<path>` or `issue:<key>`. */
  id: string;
  kind: GraphNodeKind;
  /** A note's first level-one heading, otherwise its file name without `.md`; an issue's `<key> <title>`. */
  label: string;
  /** Notes only: the workspace-relative path. */
  path?: string;
  /** Issues only. */
  key?: string;
  status?: IssueStatus;
  /**
   * Only when it has some, without `#`, each once: a note's tags (its `tags` property, then the
   * `#tags` in its text), or an issue's labels that are written as tags can be.
   */
  tags?: string[];
}

export interface GraphEdge {
  from: string;
  to: string;
  kind: GraphEdgeKind;
}

/** A [[link]] whose target is not a note in the workspace (Obsidian's unresolved link). */
export interface GraphUnresolved {
  /** The note that holds the link. */
  from: string;
  /** The target as written, without a heading or alias. */
  target: string;
}

/** A note's link to an attachment: a file in the workspace that is not a note. */
export interface GraphFileLink {
  from: string;
  /** The attachment's workspace-relative path. */
  path: string;
}

export interface GraphView {
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** Links to notes that do not exist yet; present only when there are some. */
  unresolved?: GraphUnresolved[];
  /** Links to attachments; only when asked for (`?files=1`) and there are some. */
  files?: GraphFileLink[];
}

/**
 * `GET /api/v1/graph/text`: what the graph's search reads beyond names (after Obsidian's search),
 * asked for only when a search needs it. By node id: a note's Markdown as written, an issue's
 * title, description and checklist (as `- [ ]` tasks).
 */
export interface GraphTextView {
  texts: Record<string, string>;
}

/**
 * `GET /api/v1/graph/created`: when each note and issue was made, for Animate (after Obsidian's
 * time-lapse). By node id: a note file's creation time (its modification time where the file
 * system keeps none), an issue's `createdAt`.
 */
export interface GraphCreatedView {
  created: Record<string, string>;
}

export const noteNodeId = (path: string) => `note:${path}`;
export const issueNodeId = (key: string) => `issue:${key}`;

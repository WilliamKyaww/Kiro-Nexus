// Stream D: the graph of notes and issues (wireframe features, Requirement 12).
// `GET /api/v1/graph` returns a GraphView; the Graph page draws it.
import type { IssueStatus } from "./index";

export type GraphNodeKind = "note" | "issue";
/**
 * - `wikilink`: a [[link]] from one note to another, by the shared link rule (DEC-030);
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
}

export interface GraphEdge {
  from: string;
  to: string;
  kind: GraphEdgeKind;
}

export interface GraphView {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export const noteNodeId = (path: string) => `note:${path}`;
export const issueNodeId = (key: string) => `issue:${key}`;

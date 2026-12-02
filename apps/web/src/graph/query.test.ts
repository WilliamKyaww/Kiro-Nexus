// The graph's search language (after Obsidian's graph filters), on fictional items.
import { describe, expect, it } from "vitest";
import { matchesQuery, parseQuery, type Searchable } from "./query";

const items: Record<string, Searchable> = {
  kickoff: { kind: "note", label: "Kickoff, 24 November 2026", path: "meetings/2026-11-24 kickoff.md", tags: ["meeting", "project/nexus"] },
  template: { kind: "note", label: "Weekly template", path: "templates/weekly.md" },
  books: { kind: "note", label: "Reading list", path: "Books & Quotes/reading list.md", tags: ["books"] },
  issue: { kind: "issue", label: "NEX-1 Build calendar view", key: "NEX-1", status: "in_progress" },
  tag: { kind: "tag", label: "#meeting", tags: ["meeting"] },
};
const matching = (text: string) => {
  const q = parseQuery(text);
  return Object.entries(items).filter(([, item]) => !q || matchesQuery(q, item)).map(([name]) => name);
};

describe("the graph search", () => {
  it("asks for nothing when empty or while an operator is still being typed", () => {
    expect(parseQuery("")).toBeNull();
    expect(parseQuery("   ")).toBeNull();
    expect(parseQuery("path:")).toBeNull();
    expect(parseQuery("OR")).toBeNull();
    expect(matching("tag:")).toHaveLength(5);
  });

  it("matches a bare word in the title, path, key or tags, ignoring case", () => {
    expect(matching("KICKOFF")).toEqual(["kickoff"]);
    expect(matching("templates")).toEqual(["template"]);
    expect(matching("nex-1")).toEqual(["issue"]);
    expect(matching("#books")).toEqual(["books"]);
  });

  it("requires every word, offers alternatives with OR, and excludes with a minus", () => {
    expect(matching("weekly template")).toEqual(["template"]);
    expect(matching("weekly kickoff")).toEqual([]);
    expect(matching("weekly OR kickoff")).toEqual(["kickoff", "template"]);
    expect(matching("-path:templates kind:note")).toEqual(["kickoff", "books"]);
    expect(matching("-kickoff")).toEqual(["template", "books", "issue", "tag"]);
  });

  it("knows path:, file:, tag: with nested tags, kind: and status:", () => {
    expect(matching("path:meetings")).toEqual(["kickoff"]);
    expect(matching('path:"Books & Quotes"')).toEqual(["books"]);
    expect(matching("file:weekly")).toEqual(["template"]);
    expect(matching("file:templates")).toEqual([]);
    expect(matching("tag:#project")).toEqual(["kickoff"]);
    expect(matching("tag:project/nexus")).toEqual(["kickoff"]);
    expect(matching("tag:proj")).toEqual([]);
    expect(matching("tag:meeting")).toEqual(["kickoff", "tag"]);
    expect(matching("kind:issues")).toEqual(["issue"]);
    expect(matching("status:in-progress")).toEqual(["issue"]);
    expect(matching('"reading list"')).toEqual(["books"]);
    expect(matching("unknown:thing")).toEqual([]);
  });
});

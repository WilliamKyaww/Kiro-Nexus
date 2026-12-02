// The graph's search language (after Obsidian's graph filters), on fictional items.
import { describe, expect, it } from "vitest";
import { matchesQuery, needsText, parseQuery, type Searchable } from "./query";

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

describe("the graph search in notes' text (after Obsidian's search)", () => {
  const texts: Record<string, string> = {
    kickoff: [
      "---", "status: draft", "attendees:", "  - Hein", "  - Will", "---",
      "# Kickoff", "", "Budget for the harbour survey.", "The tide table is late.", "",
      "## Actions", "- [ ] Book the ferry", "- [x] Send the Budget", "", "## Notes", "Weather was fine.",
    ].join("\n"),
    template: "# Weekly template\n\nPlan the week.\n",
    books: "# Reading list\n\n- Tide and Time\n- The Harbour Master\n",
    issue: "---\nstatus: in_progress\npriority: high\n---\n\n# Build calendar view\n\n- [ ] Month grid\n",
  };
  const found = (text: string, withText = true) => {
    const q = parseQuery(text);
    return Object.entries(items).filter(([name, item]) => !q || matchesQuery(q, item, withText ? texts[name] : undefined)).map(([name]) => name);
  };

  it("matches plain words in the text as well as the name, once the text is there", () => {
    expect(needsText(parseQuery("harbour"))).toBe(true);
    expect(needsText(parseQuery("path:meetings kind:note"))).toBe(false);
    expect(found("harbour")).toEqual(["kickoff", "books"]);
    expect(found("harbour", false)).toEqual([]);
    expect(found('"tide table"')).toEqual(["kickoff"]);
    expect(found("content:weekly")).toEqual(["template"]);
    expect(found("content:kickoff")).toEqual(["kickoff"]);
    expect(found("content:nex-1")).toEqual([]);
  });

  it("finds words within one line, block, section or task", () => {
    expect(found("line:(budget harbour)")).toEqual(["kickoff"]);
    expect(found("line:(budget tide)")).toEqual([]);
    expect(found("block:(budget tide)")).toEqual(["kickoff"]);
    expect(found("block:(budget ferry)")).toEqual([]);
    expect(found("section:(ferry budget)")).toEqual(["kickoff"]);
    expect(found("section:(ferry weather)")).toEqual([]);
    expect(found("task:ferry")).toEqual(["kickoff"]);
    expect(found("task-todo:ferry")).toEqual(["kickoff"]);
    expect(found("task-done:ferry")).toEqual([]);
    expect(found("task-done:budget")).toEqual(["kickoff"]);
    expect(found("task-todo:grid")).toEqual(["issue"]);
  });

  it("matches case on request, takes regular expressions, groups and nests operators", () => {
    expect(found("match-case:Budget")).toEqual(["kickoff"]);
    expect(found("match-case:BUDGET")).toEqual([]);
    expect(found("line:match-case:Budget")).toEqual(["kickoff"]);
    expect(found("/tide (table|and)/")).toEqual(["kickoff", "books"]);
    expect(found("/[/")).toEqual([]);
    expect(found("path:/^meetings\\//")).toEqual(["kickoff"]);
    expect(found("(harbour OR weekly) -kind:issue -path:templates")).toEqual(["kickoff", "books"]);
    expect(found("tag:(books OR meeting)")).toEqual(["kickoff", "books", "tag"]);
    expect(found("-(harbour OR weekly)")).toEqual(["issue", "tag"]);
    expect(found("harbour)")).toEqual(["kickoff", "books"]);
  });

  it("reads properties: [name] and [name:value], for notes and issues alike", () => {
    expect(found("[status]")).toEqual(["kickoff", "issue"]);
    expect(found("[status:draft]")).toEqual(["kickoff"]);
    expect(found("[attendees:hein]")).toEqual(["kickoff"]);
    expect(found("[priority:high]")).toEqual(["issue"]);
    expect(found("[priority:low]")).toEqual([]);
    expect(found("-[status]")).toEqual(["template", "books", "tag"]);
  });
});

import { describe, expect, it } from "vitest";
import { fairShares } from "../agents/context";
import { listedSkillFiles } from "./catalogue";
import { parseSkill, validateSkill } from "./import";
import { detectLicence, LICENCE_FILE, openLicence } from "./licence";
import { parseSkillLink } from "./links";

describe("skill links from hubs (DEC-110)", () => {
  it.each([
    ["obsidianmd/obsidian-skills", { owner: "obsidianmd", repository: "obsidian-skills", ref: null, path: null, skill: null }],
    ["https://github.com/obsidianmd/obsidian-skills", { owner: "obsidianmd", repository: "obsidian-skills", ref: null, path: null, skill: null }],
    ["https://github.com/anthropics/knowledge-work-plugins/tree/main/operations/skills/status-report",
      { owner: "anthropics", repository: "knowledge-work-plugins", ref: "main", path: "operations/skills/status-report", skill: null }],
    ["https://github.com/anthropics/skills/blob/6e83444ffacecd38b93d1be8381967de84a427f6/skills/discernment-nudge/SKILL.md",
      { owner: "anthropics", repository: "skills", ref: "6e83444ffacecd38b93d1be8381967de84a427f6", path: "skills/discernment-nudge/SKILL.md", skill: null }],
    ["https://raw.githubusercontent.com/obsidianmd/obsidian-skills/refs/heads/main/plugins/obsidian/skills/obsidian-markdown/SKILL.md",
      { owner: "obsidianmd", repository: "obsidian-skills", ref: "main", path: "plugins/obsidian/skills/obsidian-markdown/SKILL.md", skill: null }],
    ["https://skills.sh/obsidianmd/obsidian-skills/obsidian-markdown", { owner: "obsidianmd", repository: "obsidian-skills", ref: null, path: null, skill: "obsidian-markdown" }],
    ["https://agentskillshub.top/skill/obsidianmd/obsidian-skills/", { owner: "obsidianmd", repository: "obsidian-skills", ref: null, path: null, skill: null }],
    ["npx skills add obsidianmd/obsidian-skills --skill obsidian-markdown", { owner: "obsidianmd", repository: "obsidian-skills", ref: null, path: null, skill: "obsidian-markdown" }],
    ["npx skills add https://github.com/anthropics/skills", { owner: "anthropics", repository: "skills", ref: null, path: null, skill: null }],
    ["/plugin marketplace add anthropics/knowledge-work-plugins", { owner: "anthropics", repository: "knowledge-work-plugins", ref: null, path: null, skill: null }],
    ["git@github.com:anthropics/skills.git", { owner: "anthropics", repository: "skills", ref: null, path: null, skill: null }],
    ["https://github.com/anthropics/skills.git", { owner: "anthropics", repository: "skills", ref: null, path: null, skill: null }],
    ["anthropics/skills@internal-comms", { owner: "anthropics", repository: "skills", ref: null, path: null, skill: "internal-comms" }],
    ["anthropics/knowledge-work-plugins/productivity", { owner: "anthropics", repository: "knowledge-work-plugins", ref: null, path: "productivity", skill: null }],
  ])("reads %s", (input, expected) => {
    expect(parseSkillLink(input)).toEqual(expected);
  });

  it.each([
    "", "lantern", "https://example.com/owner/repo", "https://github.com/owner", "https://github.com/owner/repo/issues/1",
    "https://github.com/owner/repo/tree/main/a%00b", "owner/repo/../secrets", "owner/repo/a b", "https://skills.sh/", "javascript:alert(1)",
    "https://clawhub.ai/skills/kepano-obsidian-markdown", "-owner/repo", "owner/" + "r".repeat(120),
  ])("refuses %s", input => {
    expect(parseSkillLink(input)).toBeNull();
  });
});

describe("repository listings", () => {
  const blob = (path: string) => ({ path, type: "blob" });
  it("lists installable skills first and leaves out copies in tool folders (3 December)", () => {
    const tree = [
      blob(".gemini/skills/changelog/SKILL.md"), blob(".claude/skills/changelog/SKILL.md"), blob(".claude/skills/only-here/SKILL.md"),
      blob("engineering/changelog/SKILL.md"), blob("aaa/brief/SKILL.md"), blob("aaa/brief/README.md"),
      { path: "engineering/changelog", type: "tree" },
    ];
    expect(listedSkillFiles(tree, "").map(entry => entry.path)).toEqual([
      "aaa/brief/SKILL.md", "engineering/changelog/SKILL.md", ".claude/skills/only-here/SKILL.md",
    ]);
    // Within a folder, only that folder's skills are listed.
    expect(listedSkillFiles(tree, "aaa").map(entry => entry.path)).toEqual(["aaa/brief/SKILL.md"]);
    expect(listedSkillFiles(tree, ".claude/skills").map(entry => entry.path)).toEqual([".claude/skills/changelog/SKILL.md", ".claude/skills/only-here/SKILL.md"]);
  });
});

describe("licences (DEC-110)", () => {
  it("recognises open identifiers and texts, and nothing else", () => {
    expect(openLicence("mit")).toBe("MIT");
    expect(openLicence("Apache-2.0")).toBe("Apache-2.0");
    expect(openLicence("Complete terms in LICENSE.txt")).toBeNull();
    expect(detectLicence("                                 Apache License\n                           Version 2.0, January 2004")).toBe("Apache-2.0");
    expect(detectLicence("MIT License\n\nCopyright (c) 2026 Fictional Workshop\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software")).toBe("MIT");
    expect(detectLicence("Redistribution and use in source and binary forms, with or without modification, are permitted provided. Neither the name of the copyright holder")).toBe("BSD-3-Clause");
    expect(detectLicence("© 2026 Fictional Ltd. All rights reserved. You may not copy these materials.")).toBeNull();
    expect(["LICENSE", "LICENSE.txt", "license.md", "LICENCE", "COPYING"].every(name => LICENCE_FILE.test(name))).toBe(true);
    expect(LICENCE_FILE.test("LICENSE-THIRD-PARTY.json")).toBe(false);
  });
});

const source = { owner: "fictional", repository: "lantern-skills", ref: "main", path: "skills/lantern-round/SKILL.md" };

describe("front matter as hubs publish it (DEC-110)", () => {
  it("reads the fields Nexus uses and lists the ones it ignores", () => {
    const skill = parseSkill([
      "---",
      "name: lantern-round",
      "description: >",
      "  Count the fictional lanterns",
      "  before the evening round.",
      "argument-hint: \"[weekly | monthly] [workshop]\"",
      "user-invocable: false",
      "license: Complete terms in LICENSE.txt",
      "allowed-tools: Read, nexus.notes.search, Bash(git add:*)",
      "metadata:",
      "  author: Fictional workshop",
      "  version: \"2\"",
      "  tags: [lanterns, stock]",
      "compatibility: Needs a lantern ledger",
      "---",
      "# Lantern round",
      "",
      "Count the paper lanterns.",
    ].join("\n"));
    expect(skill).toEqual({
      name: "lantern-round", description: "Count the fictional lanterns before the evening round.", declaredLicence: "Complete terms in LICENSE.txt",
      author: "Fictional workshop", version: "2", compatibility: "Needs a lantern ledger", tools: ["nexus.notes.search"],
      ignoredTools: ["Read", "Bash(git add:*)"], ignoredFields: ["argument-hint", "user-invocable", "metadata.tags"],
    });
  });

  it("reads literal, single-quoted and list values, and keeps Nexus's own compatibility quiet", () => {
    const skill = parseSkill("---\nname: 'lantern-round'\ndescription: |\n  Line one.\n  Line two.\ncompatibility: Nexus text skills\nallowed-tools:\n  - nexus.issues.query\n  - Write\n---\nBody\n");
    expect(skill).toMatchObject({ name: "lantern-round", description: "Line one.\nLine two.", compatibility: null, tools: ["nexus.issues.query"], ignoredTools: ["Write"] });
  });

  it("still refuses what it cannot read or store", () => {
    expect(() => parseSkill("# No front matter")).toThrow("front matter");
    expect(() => parseSkill("---\nname: Lantern Round\ndescription: x\n---\nBody")).toThrow("lower-case");
    expect(() => parseSkill("---\nname: lantern-round\n---\nBody")).toThrow("description");
    expect(() => parseSkill("---\nname: lantern-round\nname: other\ndescription: x\n---\nBody")).toThrow("duplicate");
    expect(() => parseSkill("---\nname: lantern-round\ndescription: [a, b]\n---\nBody")).toThrow("YAML features");
    expect(() => parseSkill("---\nname: lantern-round\ndescription: x\n---\n" + "a".repeat(12_001))).toThrow("12,000");
    expect(() => validateSkill("---\nname: other-name\ndescription: x\n---\nBody", source)).toThrow("match its source directory");
  });

  it("stores a detected licence with its file and notice", () => {
    const metadata = validateSkill("---\nname: lantern-round\ndescription: Count lanterns.\nargument-hint: x\n---\nBody", source, { id: "MIT", file: "LICENSE", notice: "MIT License" });
    expect(metadata).toEqual({ name: "lantern-round", description: "Count lanterns.", licence: "MIT", licenceFile: "LICENSE", licenceNotice: "MIT License",
      author: null, version: null, tools: [], ignoredFields: ["argument-hint"] });
  });
});

describe("the agent's skills budget (DEC-110)", () => {
  it("sends short skills whole and splits what is left between the long ones", () => {
    expect(fairShares([3000, 4000], 9000)).toEqual([3000, 4000]);
    expect(fairShares([12_000], 9000)).toEqual([9000]);
    expect(fairShares([12_000, 500, 12_000], 9000)).toEqual([4250, 500, 4250]);
    expect(fairShares([2000, 2000, 2000, 2000, 2000, 2000], 9000)).toEqual([1500, 1500, 1500, 1500, 1500, 1500]);
    expect(fairShares([], 9000)).toEqual([]);
  });
});

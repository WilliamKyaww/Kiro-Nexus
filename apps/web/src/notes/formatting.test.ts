import { expect, it } from "vitest";
import { formatSelection } from "./formatting";

it("converts selected lines, keeping surrounding text, indentation and a trailing unselected line", () => {
  const text = "Keep\n  - One\n  - Two\nUnchanged";
  const e = formatSelection(text, text.indexOf("One"), text.indexOf("Unchanged"), "Task list");
  expect(text.slice(0, e.from) + e.insert + text.slice(e.to)).toBe("Keep\n  - [ ] One\n  - [ ] Two\nUnchanged");
  expect(formatSelection("a`b", 0, 3, "Inline code").insert).toBe("``a`b``");
  expect(formatSelection("name", 0, 4, "Link", "https://example.org/a(b)").insert).toBe("[name](https://example.org/a%28b%29)");
  expect(formatSelection("x", 0, 1, "Heading 3").insert).toBe("### x");
});

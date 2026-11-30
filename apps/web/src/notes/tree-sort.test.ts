import { expect, it } from "vitest";
import { treeOrder } from "./tree-sort";

it("sorts known timestamps first with deterministic path ties in either direction", () => {
  const paths = ["C/Brief.md", "B/Brief.md", "Z.md", "A.md"];
  const times = { "C/Brief.md": { modified: 2 }, "B/Brief.md": { modified: 2 }, "A.md": { modified: 1 } };
  expect([...paths].sort(treeOrder("modified-desc", times))).toEqual(["B/Brief.md", "C/Brief.md", "A.md", "Z.md"]);
  expect([...paths].sort(treeOrder("modified-asc", times))).toEqual(["A.md", "B/Brief.md", "C/Brief.md", "Z.md"]);
});

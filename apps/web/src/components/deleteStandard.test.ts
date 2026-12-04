// The delete standard (Will, 4 December 2026, DEC-138), checked across the web app's source:
// every button or menu item that deletes or removes something shows the bin and is red, and no
// delete asks with the browser's own confirm box (they ask in ConfirmDelete's popup). It reads the
// source with Vite's parser, so a new control that misses the standard fails here first.
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parseAst } from "vite";
import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL("..", import.meta.url));
const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? sources(join(dir, entry.name)) : /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [join(dir, entry.name)] : []);
/** The words that make a control a delete or a remove. */
const DELETES = /^(Delete|Remove|Uninstall|Disconnect)\b/;
/** The classes that make it red: a text button, an icon button, a popup's solid button. */
const RED = /(^|\s)(btn-delete|is-delete|btn-danger|agent-tool-danger)(\s|$)/;

interface Node { type: string; start: number; [key: string]: unknown }
const isNode = (value: unknown): value is Node => !!value && typeof value === "object" && typeof (value as Node).type === "string";
function walk(value: unknown, visit: (node: Node) => boolean | void): void {
  if (Array.isArray(value)) { for (const item of value) walk(item, visit); return; }
  if (!isNode(value)) return;
  if (visit(value) === false) return;
  for (const key of Object.keys(value)) if (key !== "start" && key !== "end") walk(value[key], visit);
}
/** Every string an expression can give: literals, the start of a template, JSX text. */
function strings(value: unknown): string[] {
  const found: string[] = [];
  walk(value, (node) => {
    if (node.type === "Literal" && typeof node.value === "string") found.push(node.value);
    else if (node.type === "JSXText") found.push(String(node.value).trim());
    else if (node.type === "TemplateLiteral") found.push(String(((node.quasis as Node[])[0]?.value as { cooked?: string } | undefined)?.cooked ?? ""));
  });
  return found.filter(Boolean);
}
const nameOf = (element: Node) => {
  const name = (element.openingElement as Node).name as Node;
  return name.type === "JSXIdentifier" ? String(name.name) : "";
};
const attribute = (element: Node, name: string) => ((element.openingElement as Node).attributes as Node[])
  .find((item) => item.type === "JSXAttribute" && (item.name as Node).name === name);
/** What a control says or is named: its aria-label, title and text, not its children's attributes. */
function label(element: Node): string[] {
  const words = [...strings(attribute(element, "aria-label")?.value), ...strings(attribute(element, "title")?.value)];
  const text = (children: Node[]) => {
    for (const child of children) {
      if (child.type === "JSXText") words.push(String(child.value).trim());
      else if (child.type === "JSXExpressionContainer") words.push(...strings(child.expression));
      else if (child.type === "JSXElement" || child.type === "JSXFragment") text(child.children as Node[]);
    }
  };
  text(element.children as Node[]);
  return words.filter(Boolean);
}
const hasBin = (element: Node) => {
  if (strings(attribute(element, "icon")?.value).includes("trash")) return true;
  let found = false;
  walk(element.children, (node) => {
    if (node.type === "JSXElement" && nameOf(node) === "Icon" && strings(attribute(node, "name")?.value).includes("trash")) found = true;
  });
  return found;
};
const isRed = (element: Node) => !!attribute(element, "danger") || strings(attribute(element, "className")?.value).some((value) => RED.test(value));
const property = (object: Node, key: string) => (object.properties as Node[])
  .find((item) => item.type === "Property" && ((item.key as Node).name === key || (item.key as Node).value === key)) as Node | undefined;

function check(file: string): string[] {
  const code = readFileSync(file, "utf8");
  const where = (node: Node) => `${relative(SRC, file).replaceAll("\\", "/")}:${code.slice(0, node.start).split("\n").length}`;
  const problems: string[] = [];
  walk(parseAst(code, { lang: file.endsWith(".tsx") ? "tsx" : "ts" }), (node) => {
    if (node.type === "MemberExpression" && (node.object as Node).type === "Identifier" && (node.object as Node).name === "window"
      && (node.property as Node).name === "confirm") problems.push(`${where(node)} asks with window.confirm; use ConfirmDelete`);
    if (node.type === "JSXElement" && ["button", "ContextAction"].includes(nameOf(node))) {
      const words = label(node);
      if (!words.some((word) => DELETES.test(word))) return;
      const said = words.find((word) => DELETES.test(word));
      if (!hasBin(node)) problems.push(`${where(node)} “${said}” has no bin icon`);
      if (!isRed(node)) problems.push(`${where(node)} “${said}” is not red`);
    }
    // A menu item: { label: "Delete board", icon: "trash", danger: true, onSelect }.
    if (node.type === "ObjectExpression" && property(node, "onSelect")) {
      const said = strings(property(node, "label")?.value).find((word) => DELETES.test(word));
      if (!said) return;
      if (!strings(property(node, "icon")?.value).includes("trash")) problems.push(`${where(node)} menu item “${said}” has no bin icon`);
      const danger = property(node, "danger")?.value as Node | undefined;
      if (!(danger?.type === "Literal" && danger.value === true)) problems.push(`${where(node)} menu item “${said}” is not red`);
    }
  });
  return problems;
}

describe("the delete standard (DEC-138)", () => {
  const files = sources(SRC);
  it("reads the whole web app", () => {
    expect(files.length).toBeGreaterThan(100);
    expect(files.some((file) => file.endsWith("ConfirmDelete.tsx"))).toBe(true);
  });
  it("gives every delete and remove control the bin and the red, and asks in a popup, never window.confirm", () => {
    expect(files.flatMap(check)).toEqual([]);
  });
  it("catches a control that misses the standard", () => {
    const dir = mkdtempSync(join(tmpdir(), "nexus-delete-standard-"));
    const file = join(dir, "Bad.tsx");
    writeFileSync(file, [
      "export const Bad = ({ name, go }: { name: string; go: () => void }) => <>",
      '  <button className="icon-btn" aria-label={`Delete ${name}`} onClick={go}><Icon name="x" /></button>',
      '  <button type="button" onClick={() => { if (window.confirm("Sure?")) go(); }}>Remove date</button>',
      '  <button className="btn btn-delete" onClick={go}><Icon name="trash" />Remove date</button>',
      "</>;",
      'export const items = [{ key: "delete", label: "Delete board", onSelect: () => undefined }];',
    ].join("\n"));
    try {
      expect(check(file).map((problem) => problem.replace(/^.*Bad\.tsx:/, ""))).toEqual([
        "2 “Delete ” has no bin icon", "2 “Delete ” is not red",
        "3 “Remove date” has no bin icon", "3 “Remove date” is not red", "3 asks with window.confirm; use ConfirmDelete",
        "6 menu item “Delete board” has no bin icon", "6 menu item “Delete board” is not red",
      ]);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

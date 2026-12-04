// Copies the repository's working documents into the "making of Nexus" sample (Will, 3 December
// 2026, DEC-127), so the example workspace holds the same documents Nexus is built with: the
// root documents, docs/ and Kiro's steering and specs. Run it after the documents change:
//   node scripts/sample-docs.mjs
// It replaces samples/making-of-nexus/Repository/ as a whole and writes its index note. Only
// Markdown is copied, and the folders keep their places, so the documents' own links still
// join them. Kiro's .kiro/ becomes kiro/, as Nexus leaves folders that start with a dot out of
// a workspace, and links into it follow. A local path's user folder becomes %USERPROFILE%. It
// stops, writing nothing, if a document looks as if it holds a key or a personal address.
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const target = join(root, "samples", "making-of-nexus", "Repository");
const ROOT_DOCS = ["README.md", "AGENTS.md", "CLAUDE.md", "DECISIONS.md", "FEATURES.md", "STATE.md", "DESIGN.md", "BACKLOG.md"];
/** [the folder in the repository, where it goes in the sample] */
const FOLDERS = [["docs", "docs"], [".kiro/steering", "kiro/steering"], [".kiro/specs", "kiro/specs"]];
/** Saved pictures and pages from elsewhere, not documents of this project. */
const SKIP = [/^docs\/design\/references\//];
const KEYS = [/\bsk-[A-Za-z0-9_-]{20,}/, /\bgsk_[A-Za-z0-9]{20,}/, /\bAIza[0-9A-Za-z_-]{30,}/, /\bsk-or-v1-[a-f0-9]{40,}/, /nexus-fake-[a-z0-9-]+/];
const ADDRESS = /[\w.+-]+@(?:gmail|googlemail|outlook|hotmail|yahoo|icloud|proton)\.[a-z.]+/i;

async function markdownUnder(dir, base = "") {
  const out = [];
  for (const entry of await readdir(join(root, dir), { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...await markdownUnder(join(dir, entry.name), rel));
    else if (entry.name.toLowerCase().endsWith(".md")) out.push(rel);
  }
  return out;
}

/** A local path's user folder, as %USERPROFILE%; links into .kiro/, into kiro/. */
function prepare(text) {
  return text
    .replace(/\b[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s`'"<>|*?]+/g, "%USERPROFILE%")
    .replace(/(\]\(<?(?:\.\.\/)*)\.kiro\//g, "$1kiro/");
}

const files = ROOT_DOCS.map((name) => ({ from: name, to: name }));
for (const [dir, into] of FOLDERS) {
  for (const rel of await markdownUnder(dir)) {
    const from = `${dir}/${rel}`;
    if (!SKIP.some((re) => re.test(from))) files.push({ from, to: `${into}/${rel}` });
  }
}
files.sort((a, b) => a.to.localeCompare(b.to, "en-GB"));

const copies = [];
const problems = [];
for (const file of files) {
  const text = prepare(await readFile(join(root, file.from), "utf8")).replace(/\r\n/g, "\n");
  for (const re of KEYS) if (re.test(text)) problems.push(`${file.from}: looks as if it holds a key (${re.source})`);
  if (ADDRESS.test(text)) problems.push(`${file.from}: holds a personal email address`);
  copies.push({ ...file, text });
}
if (problems.length) {
  console.error(`Nothing copied:\n${problems.join("\n")}`);
  process.exit(1);
}

// The index note: every copied document by its place, linked as the documents link each other.
const title = (text, fallback) => (/^#\s+(.+)$/m.exec(text)?.[1]?.trim() ?? fallback).replace(/([[\]])/g, "\\$1");
const groups = new Map();
for (const copy of copies) {
  const folder = copy.to.includes("/") ? copy.to.slice(0, copy.to.lastIndexOf("/")) : "";
  if (!groups.has(folder)) groups.set(folder, []);
  groups.get(folder).push(copy);
}
const heading = (folder) => (folder ? `\`${folder}/\`` : "At the top of the repository");
const index = [
  "# Repository index",
  "",
  "These are the documents Nexus is built with, copied from its repository with the same words by",
  "`scripts/sample-docs.mjs` (DEC-127). The rest of this workspace tells the story in short; these",
  "are the working documents themselves: the rules every agent follows, the decisions, the",
  "features and their checks, the state of the work, the design system, and Kiro's steering and",
  "specs. Kiro's `.kiro/` folder is `kiro/` here, as Nexus leaves folders that start with a dot",
  "out of a workspace.",
  "",
  ...[...groups].flatMap(([folder, list]) => [
    `## ${heading(folder)}`,
    "",
    ...list.map((copy) => `- [${title(copy.text, copy.to.split("/").pop().replace(/\.md$/i, ""))}](${encodeURI(copy.to)})`),
    "",
  ]),
].join("\n");

await rm(target, { recursive: true, force: true });
for (const copy of copies) {
  const to = join(target, copy.to);
  await mkdir(dirname(to), { recursive: true });
  await writeFile(to, copy.text);
}
await writeFile(join(target, "Repository index.md"), index);
console.log(`Copied ${copies.length} documents into samples/making-of-nexus/Repository/, with its index note.`);

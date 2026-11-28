// Guard explicit paths in Kiro events without opening the target.
import { allow, block, cdTarget, isCommandAt, isMain, normPath, normText, pipelines, runHook, words } from "./hook-lib.mjs";

const boundary = /(?:^|\/)verdanta(?: |\/)internal tools(?=\/|$)/;
const mentionsRoot = /(?:^|[\s"'=\/])verdanta(?: |\/)internal tools(?=$|[\s"'\/;|)])/;
const refused = () => block("Source boundary (.kiro/steering/source-boundaries.md): use the Nexus-local visual evidence or the installed app with fictional data. The internal tools folders are closed.");
const inside = (path, cwd) => typeof path === "string" && boundary.test(normPath(path, cwd));

function checkCommand(command, cwd) {
  if (mentionsRoot.test(normText(command))) return refused();
  for (const pipeline of pipelines(command)) {
    for (const statement of pipeline) {
      const args = words(statement);
      for (let i = 0; i < args.length; i++) {
        if (isCommandAt(args, i)) {
          const dir = cdTarget(args, i);
          if (dir !== null) cwd = normPath(dir, cwd);
        }
        if (inside(args[i], cwd)) return refused();
      }
    }
  }
  return allow();
}

export function decide(event) {
  const input = event.tool_input ?? {};
  const cwd = input.cwd ? normPath(input.cwd, event.cwd) : event.cwd;
  if (inside(cwd)) return refused();
  if (typeof input.command === "string") return checkCommand(input.command, cwd);
  const paths = [input.path, input.directory, input.targetFile, input.sourcePath, input.destinationPath];
  for (const list of [input.paths, input.contextFiles]) {
    if (Array.isArray(list)) {
      for (const file of list) paths.push(typeof file === "string" ? file : file?.path);
    }
  }
  return paths.some(path => inside(path, cwd)) ? refused() : allow();
}

if (isMain(import.meta.url)) await runHook("Source boundary guard", decide);

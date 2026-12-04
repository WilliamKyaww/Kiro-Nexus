// The first run that the package and installer smoke checks follow (DEC-037, DEC-061): start
// Nexus.exe with a temporary profile and no workspace, then Home's welcome, Add sample data
// (DEC-145), the sample's Start here note, its board, and quit.
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { _electron as electron } from "@playwright/test";

/**
 * @param {{ exe: string; appDir: string; where: string; version: string; base: string; shots: string;
 *   check: (name: string, ok: boolean, detail?: string) => void; env?: Record<string, string>;
 *   afterLaunch?: (app: import("@playwright/test").ElectronApplication) => Promise<void>;
 *   afterBoard?: (win: import("@playwright/test").Page, profile: string) => Promise<void> }} o
 *   `base` is a temporary folder for the profile and the sample's copy; `where` names the copy
 *   being checked ("the unzipped copy", "the installed copy"). Another check can add steps
 *   (package-smoke.mjs --agent-receipts): `env` joins the app's environment, `afterLaunch` runs
 *   once the app is running and `afterBoard` after the board, before quitting. `ranFrom` replaces
 *   the check that the app runs from `exe` and `appDir`, for a package that runs from elsewhere,
 *   such as an AppImage, which mounts itself first.
 */
export async function firstRun({ exe, appDir, where, version, base, shots, check, env: extraEnv = {}, afterLaunch, afterBoard, ranFrom }) {
  const profile = join(base, "profile");
  const sample = join(base, "Nexus sample");
  const env = { ...process.env, NEXUS_PROFILE_DIR: profile };
  for (const k of ["ELECTRON_RUN_AS_NODE", "NEXUS_WORKSPACE", "NEXUS_SERVICE_ENTRY", "NEXUS_WEB_DIST", "NEXUS_SAMPLE_DIR", "NODE_PATH"]) delete env[k];
  Object.assign(env, extraEnv);
  let app;
  let stderr = "";
  try {
    app = await electron.launch({ executablePath: exe, args: [], env, cwd: base, timeout: 60_000 });
    app.process().stderr?.on("data", (d) => { stderr = (stderr + d).slice(-6000); });
    const info = await app.evaluate(({ app: a }) => ({ name: a.getName(), version: a.getVersion(), appPath: a.getAppPath(), exe: process.execPath, electron: process.versions.electron }));
    check(`runs from ${where}`, ranFrom ? ranFrom(info) : info.exe === exe && info.appPath === appDir, `${info.exe}, app ${info.appPath}`);
    check("name and version", info.name === "Nexus" && info.version === version, `${info.name} ${info.version}, Electron ${info.electron}`);
    if (afterLaunch) await afterLaunch(app);

    const win = await app.firstWindow();
    // With no workspace, Home welcomes a new user and offers the sample data (DEC-145).
    const sampleField = win.getByRole("textbox", { name: /New folder for the sample workspace/ });
    await sampleField.waitFor({ timeout: 30_000 });
    check("service started and Home's welcome loaded", true, new URL(win.url()).origin);
    check("window title", (await win.title()).includes("Nexus"), await win.title());

    await sampleField.fill(sample);
    await win.getByRole("button", { name: "Add sample data" }).click();
    // The corner card says so once the sample is in.
    await win.getByText(/with the sample data: 14 notes/).first().waitFor({ timeout: 30_000 });
    await win.getByRole("heading", { name: "What do you need?", level: 1 }).waitFor({ timeout: 30_000 });
    await win.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Notes" }).click();
    await win.getByRole("heading", { name: "Notes", level: 1 }).waitFor({ timeout: 30_000 });
    // A workspace's folders start folded the first time it is opened.
    const tree = win.getByRole("list", { name: "Note files" });
    const folder = tree.locator("summary", { hasText: "Sample data" });
    const start = tree.getByRole("link", { name: "Start here" });
    await folder.waitFor({ timeout: 30_000 });
    if (!(await start.isVisible())) await folder.click();
    await start.click();
    await win.getByText("This is Nexus's sample data").first().waitFor({ timeout: 15_000 });
    check("sample data added and its Start here note opens", existsSync(join(sample, "Sample data", "Start here.md")));
    await win.screenshot({ path: join(shots, "note.png") });

    await win.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Projects" }).click();
    await win.getByRole("main").getByRole("link", { name: /Harbour Lights hackathon/ }).click();
    await win.getByText("Write the demo script").first().waitFor({ timeout: 15_000 });
    check("board shows HBR-7", true);
    await win.screenshot({ path: join(shots, "board.png") });
    if (afterBoard) await afterBoard(win, profile);

    check("workspace lock held while running", (await readdir(join(sample, ".nexus"))).includes("lock"));
    await app.close();
    app = null;
    check("lock released on quit", !(await readdir(join(sample, ".nexus"))).includes("lock"));
    const log = await readFile(join(profile, "logs", "service.log"), "utf8").catch(() => "");
    check("service log written to the temporary profile", log.length > 0);
  } catch (e) {
    check("first run", false, e instanceof Error ? e.message.split("\n")[0] : String(e));
    // What there was to see, for the failure's report.
    for (const [i, w] of (app?.windows() ?? []).entries()) {
      await w.screenshot({ path: join(shots, `failure-${i}.png`) }).catch(() => {});
      const text = await w.evaluate(() => document.body?.innerText ?? "").catch((err) => `(unreadable: ${err.message})`);
      console.log(`Window ${i}: ${w.url()}\n${text.slice(0, 1500)}`);
    }
    if (stderr) console.log(`The app's error output, last part:\n${stderr}`);
    const log = await readFile(join(profile, "logs", "service.log"), "utf8").catch(() => "(no service log)");
    console.log(`Service log, last part:\n${log.slice(-4000)}`);
  } finally {
    await app?.close().catch(() => {});
  }
}

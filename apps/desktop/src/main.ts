// Electron main: starts the local service in a utilityProcess, mints a launch
// code and loads the same web UI in a sandboxed window (architecture 4.2).
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, Notification, safeStorage, shell, utilityProcess, type IpcMainInvokeEvent, type UtilityProcess } from "electron";
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { appearanceFromText, effectiveTheme, type Appearance } from "@nexus/schema";
import { installWebPane } from "./web-pane";
import { webUrl } from "./web-network";

// The id the Windows installer gives Nexus's shortcuts (scripts/package-installer.mjs), so
// notifications and the taskbar button belong to the installed app.
if (process.platform === "win32") app.setAppUserModelId("nexus.desktop");

const repoRoot = resolve(__dirname, "..", "..", "..");
const profileDir = resolve(process.env.NEXUS_PROFILE_DIR ?? join(app.getPath("appData"), "Nexus"));
mkdirSync(profileDir, { recursive: true });
app.setPath("userData", join(profileDir, "electron"));

const serviceEntry = process.env.NEXUS_SERVICE_ENTRY ?? join(repoRoot, "server", "dist", "main.mjs");
const controlSecret = randomBytes(32).toString("base64url");
let service: UtilityProcess | null = null;
let servicePort: number | null = null;
let mainWindow: BrowserWindow | null = null;
let quitting = false;

function startService(): Promise<number> {
  return new Promise((resolveStart, reject) => {
    const args = ["--profile", profileDir];
    if (process.env.NEXUS_WORKSPACE) args.push("--workspace", process.env.NEXUS_WORKSPACE);
    const child = utilityProcess.fork(serviceEntry, args, {
      stdio: "pipe",
      serviceName: "Nexus local service",
      env: { ...process.env, NEXUS_CONTROL_SECRET: controlSecret, NEXUS_DESKTOP: "1" },
    });
    service = child;
    child.stderr?.on("data", (d: Buffer) => process.stderr.write(`[service] ${d}`));
    child.on("message", (m: unknown) => {
      const msg = m as { type?: string; delivery?: NativeDelivery; native?: boolean };
      if (msg?.type === "notification" && msg.delivery) showNativeNotification(msg.delivery, msg.native !== false);
    });
    createInterface({ input: child.stdout! }).on("line", (line) => {
      try {
        const msg = JSON.parse(line) as { event?: string; port?: number; code?: string };
        if (msg.event === "ready" && msg.port) { sendStoredKeys(child); child.postMessage({ type: "native-notifications", ...nativeStatus() }); resolveStart(msg.port); }
        if (msg.event === "error") reject(new Error(`The Nexus service could not start (${msg.code}).`));
      } catch { /* not a control line */ }
    });
    child.once("exit", (code) => {
      service = null;
      if (!quitting) {
        reject(new Error(`The Nexus service stopped (exit ${code}).`));
        if (mainWindow) void dialog.showMessageBox(mainWindow, { type: "error", message: "The Nexus service stopped unexpectedly.", detail: `Exit code ${code}. Restart Nexus to continue; your saved work is on disk.` });
      }
    });
  });
}

// ---------- Provider keys (DEC-045): the service's key vault holds them ----------
// Before DEC-045 main kept keys in secrets.bin (safeStorage). Those keys are forwarded once, so
// the service moves them into its vault, and the file is renamed so they are not sent again.
const secretsFile = join(profileDir, "secrets.bin");
const encryptionAvailable = () => { try { return safeStorage.isEncryptionAvailable(); } catch { return false; } };
function sendStoredKeys(child: UtilityProcess): void {
  if (!existsSync(secretsFile) || !encryptionAvailable()) return;
  try {
    const data = JSON.parse(readFileSync(secretsFile, "utf8")) as { version?: number; keys?: Record<string, string> };
    for (const [profileId, b64] of Object.entries(data?.keys ?? {})) {
      try {
        child.postMessage({ type: "provider-key", profileId, key: safeStorage.decryptString(Buffer.from(b64, "base64")) });
      } catch { /* unreadable on this machine or user: skip */ }
    }
    renameSync(secretsFile, `${secretsFile}.migrated`);
  } catch { /* unreadable file: leave it */ }
}
const fromAppOrigin = (event: Pick<IpcMainInvokeEvent, "sender" | "senderFrame">) => servicePort !== null && event.sender === mainWindow?.webContents &&
  event.senderFrame === event.sender.mainFrame && (event.senderFrame?.url ?? "").startsWith(`http://127.0.0.1:${servicePort}/`);

// ---------- Reminders (B4, PRD-043): the native surface for the service's delivery record ----------
interface NativeDelivery { id: string; kind: string; title: string; detail: string; targetKey: string | null; workspaceId: string }
const notifyLog = process.env.NEXUS_E2E_NOTIFY_LOG ?? null;

/**
 * Whether native notifications can be shown. Windows grants them without a prompt, but they
 * can be unsupported. NEXUS_NATIVE_NOTIFICATIONS=denied simulates a denial for tests.
 */
function nativeStatus(): { available: boolean; reason: string | null } {
  if (process.env.NEXUS_NATIVE_NOTIFICATIONS === "denied") return { available: false, reason: "notifications are not allowed for Nexus (simulated for a test)." };
  if (!Notification.isSupported()) return { available: false, reason: "this system does not support desktop notifications." };
  return { available: true, reason: null };
}

const validDelivery = (d: NativeDelivery) => /^dlv_[0-9A-HJKMNP-TV-Z]{26}$/.test(d.id) && /^wsp_[0-9A-HJKMNP-TV-Z]{26}$/.test(d.workspaceId);
const reminderPath = (d: NativeDelivery) => `/notifications/open?id=${encodeURIComponent(d.id)}&ws=${encodeURIComponent(d.workspaceId)}`;
const shown = new Map<string, NativeDelivery>();

/** A click (real, or simulated by a test) focuses the window and opens the reminder's item. */
function openReminder(id: string): void {
  const d = shown.get(id);
  if (!d || !mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  mainWindow.webContents.send("nexus:navigate", reminderPath(d));
}

function showNativeNotification(d: NativeDelivery, enabled: boolean): void {
  if (!enabled || !validDelivery(d) || !nativeStatus().available) return; // the in-app route still shows it
  shown.set(d.id, d);
  const title = d.kind === "test" ? "Test reminder" : `Reminder${d.targetKey && d.kind === "issue" ? `: ${d.targetKey}` : ""}`;
  const body = d.kind === "test" ? d.detail : `${d.title}. ${d.detail}`;
  if (notifyLog) {
    // Tests record the notification instead of showing an operating-system toast.
    appendFileSync(notifyLog, JSON.stringify({ id: d.id, title, body, at: new Date().toISOString() }) + "\n");
    return;
  }
  const n = new Notification({ title, body: body.slice(0, 250) });
  n.on("click", () => openReminder(d.id));
  n.show();
}
// For tests: simulate the operating system's click on a native notification.
(app as unknown as NodeJS.EventEmitter).on("nexus:test-notification-click", (id: string) => openReminder(id));

async function launchUrl(port: number): Promise<string> {
  const res = await fetch(`http://127.0.0.1:${port}/api/v1/launch-codes`, { method: "POST", headers: { authorization: `Bearer ${controlSecret}` } });
  if (!res.ok) throw new Error(`launch code request failed (${res.status})`);
  const { launchCode } = (await res.json()) as { launchCode: string };
  return `http://127.0.0.1:${port}/#launch=${launchCode}`;
}

/**
 * The window's background before the page paints: the canvas of the stored appearance (run 6),
 * so a dark profile never flashes white. The page itself sets the full theme. The file is read
 * through the service's own validator, so a missing, unreadable or invalid preference gives the
 * same default here as in the service (R6-11).
 */
const CANVAS: Record<Appearance["light"] | Appearance["dark"], string> = { porcelain: "#f2f2f5", linen: "#f2efe9", mist: "#ecf0f5", graphite: "#0e0f11", midnight: "#0a0f17", plum: "#110e15" };
function windowBackground(): string {
  let text: string | null = null;
  try { text = readFileSync(join(profileDir, "appearance.json"), "utf8"); } catch { /* no preference yet, or unreadable: the default */ }
  const a = appearanceFromText(text);
  return effectiveTheme(a, nativeTheme.shouldUseDarkColors) === "dark" ? CANVAS[a.dark] : CANVAS[a.light];
}
async function createWindow(): Promise<void> {
  const port = servicePort ?? (servicePort = await startService());
  const origin = `http://127.0.0.1:${port}`;
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    title: "Nexus",
    // The Nexus logo (assets/brand), for the window and its taskbar button.
    icon: join(__dirname, "..", "assets", "icon.png"),
    show: false,
    backgroundColor: windowBackground(),
    webPreferences: {
      preload: join(__dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: true,
    },
  });
  const wc = mainWindow.webContents;
  installWebPane(mainWindow, origin);
  wc.setWindowOpenHandler(({ url }) => {
    if (webUrl(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  wc.on("will-navigate", (event, url) => {
    if (!url.startsWith(origin + "/")) event.preventDefault();
  });
  wc.session.setPermissionRequestHandler((_wc, permission, callback) => callback(permission === "notifications"));
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.on("closed", () => { mainWindow = null; });
  await mainWindow.loadURL(await launchUrl(port));
}

ipcMain.on("nexus:app-info", (event) => { event.returnValue = fromAppOrigin(event) ? { version: app.getVersion(), platform: process.platform } : null; });
ipcMain.handle("nexus:pick-workspace-folder", async (event) => {
  if (!fromAppOrigin(event)) throw new Error("Invalid sender.");
  const win = BrowserWindow.fromWebContents(event.sender);
  const result = win
    ? await dialog.showOpenDialog(win, { title: "Choose a Nexus workspace folder", properties: ["openDirectory", "createDirectory"] })
    : await dialog.showOpenDialog({ title: "Choose a Nexus workspace folder", properties: ["openDirectory", "createDirectory"] });
  return result.canceled ? null : (result.filePaths[0] ?? null);
});

async function stopService(): Promise<void> {
  const child = service;
  if (!child) return;
  await new Promise<void>((resolveStop) => {
    const timer = setTimeout(() => { child.kill(); resolveStop(); }, 5000);
    child.once("exit", () => { clearTimeout(timer); resolveStop(); });
    child.postMessage({ type: "shutdown" });
  });
}

const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) {
  app.quit();
} else {
  app.on("second-instance", () => { if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); } });
  app.whenReady().then(createWindow).catch((e: Error) => {
    dialog.showErrorBox("Nexus could not start", e.message);
    app.quit();
  });
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", (event) => {
    if (quitting || !service) return;
    event.preventDefault();
    quitting = true;
    void stopService().finally(() => app.quit());
  });
}

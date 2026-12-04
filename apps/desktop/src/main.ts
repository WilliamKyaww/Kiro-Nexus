// Electron main: starts the local service in a utilityProcess, mints a launch
// code and loads the same web UI in a sandboxed window (architecture 4.2).
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, Notification, safeStorage, shell, utilityProcess, type IpcMainInvokeEvent, type UtilityProcess } from "electron";
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { AgentNotificationId, appearanceFromText, effectiveTheme, NativeAgentNotification, type Appearance } from "@nexus/schema";
import { installWebPane } from "./web-pane";
import { webUrl } from "./web-network";

// The id the Windows installer gives Nexus's shortcuts (scripts/package-installer.mjs), so
// notifications and the taskbar button belong to the installed app. A run from the repository
// (npm run desktop, the tests) has an id of its own: Electron keeps a Start menu shortcut for the
// id it shows notifications under, and a development run's shortcut is Electron's own
// electron.exe, whose icon the taskbar then gave the installed Nexus as well (DEC-115).
const APP_ID = app.isPackaged ? "nexus.desktop" : "nexus.desktop.dev";
if (process.platform === "win32") app.setAppUserModelId(APP_ID);
const appIcon = join(__dirname, "..", "assets", process.platform === "win32" ? "icon.ico" : "icon.png");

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
let pendingAgentNotification: { id: string; workspaceId: string } | null = null;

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
      const msg = m as { type?: string; delivery?: NativeDelivery; native?: boolean; notice?: unknown };
      if (msg?.type === "notification" && msg.delivery) showNativeNotification(msg.delivery, msg.native !== false);
      if (msg?.type === "agent-notification") showAgentNotification(child, msg.notice);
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
const agentNotificationPath = (id: string, workspaceId: string) => `/notifications/open?agent=${encodeURIComponent(id)}&ws=${encodeURIComponent(workspaceId)}`;
const shown = new Map<string, NativeDelivery>();
const agentShown = new Map<string, { workspaceId: string; result: "delivered" | "failed" | "unavailable" }>();

/** A click (real, or simulated by a test) focuses the window and opens the reminder's item. */
function openReminder(id: string): void {
  const d = shown.get(id);
  const agent = agentShown.get(id);
  if (!d && agent) { openAgentNotification(id, agent.workspaceId); return; }
  if ((!d && !agent) || !mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  if (d) mainWindow.webContents.send("nexus:navigate", reminderPath(d));
}

function openAgentNotification(id: string, workspaceId: string) {
  if (!mainWindow) { pendingAgentNotification = { id, workspaceId }; return; }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  mainWindow.webContents.send("nexus:navigate", agentNotificationPath(id, workspaceId));
}

function showAgentNotification(child: UtilityProcess, input: unknown) {
  const parsed = NativeAgentNotification.safeParse(input);
  if (!parsed.success || child !== service) return;
  const notice = parsed.data;
  const acknowledge = (result: "delivered" | "failed" | "unavailable") => {
    if (agentShown.size >= 250) agentShown.delete(agentShown.keys().next().value!);
    agentShown.set(notice.id, { workspaceId: notice.workspaceId, result });
    child.postMessage({ type: "agent-notification-ack", id: notice.id, attemptId: notice.attemptId, result });
  };
  if (agentShown.get(notice.id)?.result === "delivered") { acknowledge("delivered"); return; }
  if (!nativeStatus().available) { acknowledge("unavailable"); return; }
  if (notifyLog && process.env.NEXUS_E2E_AGENT_NATIVE === "unknown") return;
  if (notifyLog && process.env.NEXUS_E2E_AGENT_NATIVE === "failed") { acknowledge("failed"); return; }
  if (notifyLog) {
    try {
      appendFileSync(notifyLog, JSON.stringify({ id: notice.id, title: notice.title, body: notice.body, at: new Date().toISOString() }) + "\n");
      acknowledge("delivered");
    } catch { acknowledge("failed"); }
    return;
  }
  try {
    const notification = new Notification({ id: notice.id, title: notice.title, body: notice.body,
      toastXml: process.platform === "win32" ? `<toast launch="${notice.id}:${notice.workspaceId}"><visual><binding template="ToastGeneric"><text>Nexus</text><text>Open Nexus to see this notification.</text></binding></visual></toast>` : undefined });
    notification.once("show", () => acknowledge("delivered"));
    notification.once("failed", () => acknowledge("failed"));
    notification.on("click", () => openReminder(notice.id));
    notification.show();
  } catch { acknowledge("failed"); }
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
const CANVAS: Record<Appearance["light"] | Appearance["dark"], string> = { porcelain: "#f2f2f5", linen: "#e9dfcd", mist: "#dbe5f0", graphite: "#0e0f11", midnight: "#08101f", plum: "#160d1d" };
function windowBackground(): string {
  let text: string | null = null;
  try { text = readFileSync(join(profileDir, "appearance.json"), "utf8"); } catch { /* no preference yet, or unreadable: the default */ }
  const a = appearanceFromText(text);
  return effectiveTheme(a, nativeTheme.shouldUseDarkColors) === "dark" ? CANVAS[a.dark] : CANVAS[a.light];
}
// Nexus's window has no menu bar (Will, 4 December 2026, DEC-129). Outside macOS, whose menu sits in
// the system's bar, the menu is removed; the page keeps its own editing keys, and the few the
// default menu gave are handled here: zoom (Ctrl+= or Ctrl++, Ctrl+-, Ctrl+0), full screen (F11)
// and, in a run from the repository, reload (Ctrl+R) and the developer tools (Ctrl+Shift+I, F12).
// Ctrl+W no longer closes the window.
function windowKeys(win: BrowserWindow): void {
  if (process.platform === "darwin") return;
  win.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown" || input.alt) return;
    const wc = win.webContents;
    const mod = input.control || input.meta;
    const key = input.key.toLowerCase();
    if (mod && (key === "=" || key === "+")) wc.setZoomLevel(Math.min(wc.getZoomLevel() + 0.5, 5));
    else if (mod && key === "-") wc.setZoomLevel(Math.max(wc.getZoomLevel() - 0.5, -3));
    else if (mod && key === "0") wc.setZoomLevel(0);
    else if (!mod && key === "f11") win.setFullScreen(!win.isFullScreen());
    else if (!app.isPackaged && mod && !input.shift && key === "r") wc.reload();
    else if (!app.isPackaged && ((mod && input.shift && key === "i") || (!mod && key === "f12"))) wc.toggleDevTools();
    else return;
    event.preventDefault();
  });
}

async function createWindow(): Promise<void> {
  const port = servicePort ?? (servicePort = await startService());
  const origin = `http://127.0.0.1:${port}`;
  mainWindow = new BrowserWindow({
    // The size the window returns to when it is restored from maximised (it opens maximised).
    width: 1280,
    height: 860,
    title: "Nexus",
    // The Nexus logo (assets/brand), for the window and its taskbar button: the .ico on Windows,
    // which carries every size the taskbar and Alt+Tab ask for.
    icon: appIcon,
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
  // The zip's Nexus.exe carries Electron's own icon (the installer's carries Nexus's), so the
  // taskbar button, and a pin made from it, take Nexus's from these details. A run from the
  // repository has no command that would start it again, so it keeps the window icon alone.
  if (process.platform === "win32" && app.isPackaged) {
    mainWindow.setAppDetails({ appId: APP_ID, appIconPath: appIcon, appIconIndex: 0, relaunchCommand: `"${process.execPath}"`, relaunchDisplayName: "Nexus" });
  }
  const wc = mainWindow.webContents;
  windowKeys(mainWindow);
  installWebPane(mainWindow, origin);
  wc.setWindowOpenHandler(({ url }) => {
    if (webUrl(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  wc.on("will-navigate", (event, url) => {
    if (!url.startsWith(origin + "/")) event.preventDefault();
  });
  wc.session.setPermissionRequestHandler((_wc, permission, callback) => callback(permission === "notifications"));
  // Nexus opens maximised, the way Will works in it (3 December); the title bar and the taskbar
  // stay, unlike full screen.
  mainWindow.once("ready-to-show", () => { mainWindow?.maximize(); mainWindow?.show(); });
  mainWindow.on("closed", () => { mainWindow = null; });
  const entry = new URL(await launchUrl(port));
  if (pendingAgentNotification) {
    const notice = pendingAgentNotification;
    const target = new URL(agentNotificationPath(notice.id, notice.workspaceId), origin);
    entry.pathname = target.pathname;
    entry.search = target.search;
    pendingAgentNotification = null;
  }
  await mainWindow.loadURL(entry.toString());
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

// The workspace popover's Show the workspace folder (DEC-130). Only an existing folder is opened:
// shell.openPath would run a file with its default program.
ipcMain.handle("nexus:show-folder", async (event, path: unknown) => {
  if (!fromAppOrigin(event)) throw new Error("Invalid sender.");
  if (typeof path !== "string" || !path || !isAbsolute(path)) return false;
  try { if (!statSync(path).isDirectory()) return false; } catch { return false; }
  return (await shell.openPath(path)) === "";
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
  app.whenReady().then(() => {
    if (process.platform !== "darwin") Menu.setApplicationMenu(null);
    if (process.platform === "win32") Notification.handleActivation(details => {
      if (details.type !== "click") return;
      const [id, workspaceId, ...extra] = details.arguments.split(":");
      if (!extra.length && AgentNotificationId.safeParse(id).success && workspaceId && /^wsp_[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(workspaceId)) {
        openAgentNotification(id!, workspaceId);
      }
    });
    return createWindow();
  }).catch((e: Error) => {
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

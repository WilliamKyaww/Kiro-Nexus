import { app, clipboard, ipcMain, session, shell, WebContentsView, type BrowserWindow, type Rectangle, type WebContents, type AuthInfo, type AuthenticationResponseDetails, type Event } from "electron";
import { randomUUID } from "node:crypto";
import { createWebProxy, publicDestination, webUrl } from "./web-network";

export interface WebPageState { id: string; url: string; title: string; loading: boolean; notice: string }
export async function remotePage(initial: URL, notify: () => void) {
  const id = randomUUID(), proxy = await createWebProxy();
  const isolated = session.fromPartition("nexus-web-" + id, { cache: false });
  try {
    await isolated.setProxy({ mode: "fixed_servers", proxyRules: `http://127.0.0.1:${proxy.port}`, proxyBypassRules: "<-loopback>" });
  } catch (error) { proxy.close(); throw error; }
  isolated.setPermissionRequestHandler((_wc, _what, cb) => cb(false));
  isolated.setPermissionCheckHandler(() => false);
  isolated.setDevicePermissionHandler(() => false);
  isolated.setDisplayMediaRequestHandler((_r, cb) => cb({}));
  isolated.on("will-download", e => e.preventDefault());
  isolated.webRequest.onBeforeRequest((r, cb) => cb({ cancel: !webUrl(r.url) }));
  const view = new WebContentsView({ webPreferences: { session: isolated, sandbox: true, contextIsolation: true,
    nodeIntegration: false, nodeIntegrationInSubFrames: false, webSecurity: true, webviewTag: false, devTools: false,
    disableDialogs: true, navigateOnDragDrop: false, plugins: false, safeDialogs: true } });
  const wc = view.webContents;
  wc.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
  wc.setWindowOpenHandler(() => ({ action: "deny" }));
  wc.on("will-attach-webview", e => e.preventDefault());
  const state: WebPageState = { id, url: initial.href, title: initial.host, loading: false, notice: "" };
  const denied = () => { state.notice = "This destination is unavailable in the web pane."; notify(); };
  wc.on("will-frame-navigate", e => { if (!webUrl(e.url)) { e.preventDefault(); if (e.isMainFrame) denied(); } });
  wc.on("will-redirect", e => { if (!webUrl(e.url)) { e.preventDefault(); if (e.isMainFrame) denied(); } });
  wc.on("did-start-navigation", details => {
    if (details.isMainFrame && webUrl(details.url)) { state.url = details.url; state.notice = ""; notify(); }
  });
  wc.on("did-navigate", (_e, url, code) => {
    if (webUrl(url)) state.url = url;
    if (code >= 400) state.notice = "The site returned HTTP " + code + ".";
    notify();
  });
  wc.on("page-title-updated", (_e, title) => { state.title = title.slice(0, 200); notify(); });
  wc.on("did-navigate-in-page", (_e, url, main) => { if (main && webUrl(url)) { state.url = url; notify(); } });
  wc.on("did-start-loading", () => { state.loading = true; notify(); });
  wc.on("did-stop-loading", () => { state.loading = false; notify(); });
  wc.on("did-fail-load", (_e, code, _desc, _url, main) => {
    if (main && code !== -3) { state.notice = "The page could not be loaded."; state.loading = false; notify(); }
  });
  const login = (e: Event, sender: WebContents | null, _details: AuthenticationResponseDetails, auth: AuthInfo, callback: (username?: string, password?: string) => void) => {
    if (sender !== wc) return;
    e.preventDefault();
    if (auth.isProxy && auth.host === "127.0.0.1" && auth.port === proxy.port) callback("nexus-web", proxy.password);
    else callback();
  };
  app.on("login", login);
  return { view, state, load(url: string) {
    if (!webUrl(url)) return denied();
    state.url = url; state.notice = "";
    void wc.loadURL(url).catch(() => { if (!wc.isDestroyed() && state.url === url && !state.notice) { state.notice = "The page could not be loaded."; notify(); } });
  }, dispose() {
    app.off("login", login); proxy.close();
    if (!wc.isDestroyed()) wc.close();
    void isolated.closeAllConnections().then(() => isolated.clearStorageData()).catch(() => {});
  } };
}
type Remote = Awaited<ReturnType<typeof remotePage>>;

export function installWebPane(win: BrowserWindow, origin: string) {
  const tabs = new Map<string, Remote>();
  let active = "", scope = "", generation = 0;
  const publish = () => {
    if (!win.isDestroyed()) win.webContents.send("nexus:web-state", { scope, active, tabs: [...tabs.values()].map(tab => ({
      ...tab.state, back: tab.view.webContents.navigationHistory.canGoBack(), forward: tab.view.webContents.navigationHistory.canGoForward(),
    })) });
  };
  const remove = (tab: Remote) => {
    tabs.delete(tab.state.id);
    if (!win.isDestroyed()) win.contentView.removeChildView(tab.view);
    tab.dispose();
  };
  const closeAll = () => {
    generation++;
    active = "";
    for (const tab of tabs.values()) remove(tab);
    publish();
  };
  ipcMain.handle("nexus:web-command", async (event, action: unknown, workspace: unknown, arg: unknown) => {
    if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame ||
        !event.senderFrame.url.startsWith(origin + "/") || typeof workspace !== "string" || !/^wsp_[0-9A-Z]{26}$/.test(workspace)) throw new Error("Unrecognised web pane request.");
    if (action === "open") {
      const url = webUrl(arg);
      if (!url) throw new Error("Choose a public HTTPS link.");
      if (workspace !== scope) { closeAll(); scope = workspace; }
      if (tabs.size >= 12) throw new Error("Close a web tab first.");
      const version = generation, next = await remotePage(url, publish);
      if (version !== generation || win.isDestroyed()) { next.dispose(); return; }
      if (tabs.size >= 12) { next.dispose(); throw new Error("Close a web tab first."); }
      tabs.get(active)?.view.setVisible(false);
      tabs.set(next.state.id, next); active = next.state.id;
      next.view.setVisible(false); win.contentView.addChildView(next.view); publish(); next.load(url.href);
      return;
    }
    if (scope !== workspace) return;
    // A page that mounts after the pane opened asks for the current state (the skills hub, DEC-110).
    if (action === "state") { publish(); return; }
    if (action === "close") { closeAll(); return; }
    const page = tabs.get(active);
    if (!page) return;
    if (action === "select" && typeof arg === "string" && tabs.has(arg)) {
      if (active !== arg) { page.view.setVisible(false); active = arg; publish(); }
      return;
    }
    if (action === "close-tab" && typeof arg === "string") {
      const tab = tabs.get(arg);
      if (tab) {
        remove(tab);
        if (arg === active) active = [...tabs.keys()].at(-1) ?? "";
        publish();
      }
      return;
    }
    if (action === "bounds") {
      const target = arg as { id?: string; box?: Rectangle | null } | null;
      if (target?.id !== active) return;
      const box = target.box;
      if (!box || ![box.x, box.y, box.width, box.height].every(Number.isFinite)) { page.view.setVisible(false); return; }
      const [w, h] = win.getContentSize();
      const x = Math.max(0, Math.round(box.x)), y = Math.max(0, Math.round(box.y));
      const width = Math.min(Math.round(box.width), w! - x), height = Math.min(Math.round(box.height), h! - y);
      if (width < 24 || height < 24) { page.view.setVisible(false); return; }
      page.view.setBounds({ x, y, width, height }); page.view.setVisible(true); return;
    }
    const history = page.view.webContents.navigationHistory;
    if (action === "back") { if (history.canGoBack()) history.goBack(); return; }
    if (action === "forward") { if (history.canGoForward()) history.goForward(); return; }
    if (action === "reload") { page.view.webContents.reload(); return; }
    if (action === "stop") { page.view.webContents.stop(); return; }
    if (action === "copy") { await clipboard.writeText(page.state.url); return; }
    if (action === "retry") { page.load(page.state.url); return; }
    if (action === "external") {
      const url = webUrl(page.state.url);
      if (!url) throw new Error("Choose a public HTTPS link.");
      await publicDestination(url.hostname); await shell.openExternal(url.href); return;
    }
    throw new Error("Unknown web pane command.");
  });
  win.webContents.on("render-process-gone", closeAll);
  win.webContents.on("did-start-navigation", d => { if (d.isMainFrame && !d.isSameDocument) closeAll(); });
  win.on("closed", () => { closeAll(); ipcMain.removeHandler("nexus:web-command"); });
}

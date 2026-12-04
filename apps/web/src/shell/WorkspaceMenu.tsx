// The workspace switcher, as Manuscript's vault switcher (Will, 4 December 2026, DEC-130): the
// workspace open now with its folder, Show the workspace folder, the recent workspaces to switch
// to in one click, Open folder as workspace, and Manage workspaces, which is Settings' Workspace.
// The side bar's switcher and the notes tree's foot open the same popover.
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import type { WorkspaceView } from "@nexus/schema";
import { api } from "../api";
import { MenuButton, type MenuEntry } from "./Menu";
import { Icon } from "../components/Icon";
import { OpenFolderDialog } from "./OpenFolderDialog";
import { notify } from "./actionCards";

/** The folder's own name, from a Windows or POSIX path. */
export const folderName = (path: string) => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || path;

/** Recent workspaces other than the open one, newest first, at most eight. */
export function otherRecent(view: Pick<WorkspaceView, "workspace" | "recent"> | undefined) {
  const open = view?.workspace?.root;
  return (view?.recent ?? []).filter((r) => r.path !== open).slice(0, 8);
}

/** Settings' Workspace category: where Manage workspaces and every old link to /workspace go. */
export const MANAGE_WORKSPACES = { pathname: "/settings", hash: "#settings-workspace" } as const;

export function WorkspaceMenu({ view, variant = "sidebar" }: { view: WorkspaceView | undefined; variant?: "sidebar" | "foot" }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const ws = view?.workspace ?? null;
  const open = useMutation({
    mutationFn: (path: string) => api.post("/workspace/open", { path }),
    onSuccess: async (_, path) => {
      await client.invalidateQueries({ queryKey: ["workspace"] });
      void client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "workspace" });
      notify(`Opened “${folderName(path)}”`);
      // The notes tree's foot keeps you in Notes, as Manuscript's does; the side bar goes Home.
      if (variant === "sidebar") navigate("/");
    },
    // The service has closed the previous workspace and records why this one did not open;
    // Settings' Workspace shows that message.
    onError: () => { void client.invalidateQueries(); navigate(MANAGE_WORKSPACES); },
  });
  const [choosing, setChoosing] = useState(false);
  const showFolder = async (root: string) => {
    if (window.nexusNative?.showFolder) {
      if (!await window.nexusNative.showFolder(root)) notify("The workspace folder could not be shown.", { tone: "error" });
      return;
    }
    // A browser tab cannot open a folder, so it copies the path instead.
    try { await navigator.clipboard.writeText(root); notify("Copied the workspace folder’s path"); }
    catch { notify(`The folder is ${root}`, { tone: "info" }); }
  };

  const recent = otherRecent(view);
  const items: MenuEntry[] = [];
  if (ws) {
    items.push({ key: "now", heading: "Open now" });
    items.push({ key: "now-detail", note: <><strong className="ws-now-name">{ws.name}</strong><code className="ws-now-path">{ws.root}</code></> });
    items.push({ key: "show", icon: "folder-open", label: window.nexusNative?.showFolder ? "Show the workspace folder" : "Copy the folder path", onSelect: () => void showFolder(ws.root) });
  }
  if (recent.length) {
    if (items.length) items.push({ key: "sep-recent", separator: true });
    items.push({ key: "recent", heading: "Recent workspaces" });
    for (const r of recent) items.push({ key: r.path, icon: "folder", label: folderName(r.path), detail: r.path, title: r.path, onSelect: () => open.mutate(r.path) });
  }
  if (items.length) items.push({ key: "sep-actions", separator: true });
  items.push({ key: "other", icon: "folder-plus", label: "Open folder as workspace", onSelect: () => setChoosing(true) });
  items.push({ key: "manage", icon: "settings", label: "Manage workspaces", onSelect: () => navigate(MANAGE_WORKSPACES) });

  const name = open.isPending ? "Opening" : !view ? "Loading" : ws ? ws.name : "none open";
  // The tile shows the workspace's first letter, or a folder while none is open.
  const initial = ws ? Array.from(ws.name.trim())[0]?.toLocaleUpperCase("en-GB") : undefined;
  const label = variant === "foot" ? (
    <><Icon name="folder" /><span className="note-workspace-name">{ws?.name ?? name}</span><Icon name="expand" /></>
  ) : (
    <>
      <span className={initial ? "ws-tile" : "ws-tile is-none"} aria-hidden="true">{initial ?? <Icon name="folder" />}</span>
      <span className="ws-text">
        <small>Workspace</small>
        <strong title={ws ? `${ws.name} (${ws.root})` : undefined}>{name}</strong>
      </span>
      <Icon name="chevron-down" />
    </>
  );
  return (<>
    <OpenFolderDialog open={choosing} onClose={() => setChoosing(false)} initialPath={ws?.root ? ws.root.replace(/[\\/][^\\/]+[\\/]?$/, "") || null : null} />
    <MenuButton
      className={variant === "foot" ? "note-workspace" : "workspace-switch"}
      menuClassName="workspace-menu"
      testId={variant === "foot" ? "tree-workspace-switcher" : "workspace-switcher"}
      ariaLabel={variant === "foot" ? `Switch workspace (${name} is open)` : `Workspace: ${name}`}
      label={label}
      items={items}
    />
  </>);
}

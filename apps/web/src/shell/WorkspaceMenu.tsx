// The shell's workspace switcher (wireframe features, Requirement 13.2): recent workspaces to
// switch to, and "Open another folder…", which opens the Workspace page. It stays inside the
// "Sections" navigation, where the shell has always named the open workspace.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import type { WorkspaceView } from "@nexus/schema";
import { api } from "../api";
import { MenuButton, type MenuEntry } from "./Menu";
import { focusFirstField } from "./pages";

/** The folder's own name, from a Windows or POSIX path. */
export const folderName = (path: string) => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || path;

/** Recent workspaces other than the open one, newest first, at most eight. */
export function otherRecent(view: Pick<WorkspaceView, "workspace" | "recent"> | undefined) {
  const open = view?.workspace?.root;
  return (view?.recent ?? []).filter((r) => r.path !== open).slice(0, 8);
}

export function WorkspaceMenu({ view }: { view: WorkspaceView | undefined }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const ws = view?.workspace ?? null;
  const open = useMutation({
    mutationFn: (path: string) => api.post("/workspace/open", { path }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["workspace"] });
      void client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "workspace" });
      navigate("/");
    },
    // The service has closed the previous workspace and records why this one did not open;
    // the Workspace page shows that message.
    onError: () => { void client.invalidateQueries(); navigate("/workspace"); },
  });
  const items: MenuEntry[] = otherRecent(view).map((r) => ({
    key: r.path, label: folderName(r.path), detail: r.path, title: r.path, onSelect: () => open.mutate(r.path),
  }));
  if (items.length) items.push({ key: "sep", separator: true });
  items.push({ key: "other", label: "Open another folder…", onSelect: () => navigate("/workspace", { state: focusFirstField }) });
  const name = open.isPending ? "Opening…" : !view ? "…" : ws ? ws.name : "none open";
  return (
    <MenuButton
      className="shell-workspace"
      menuClassName="workspace-menu"
      testId="workspace-switcher"
      ariaLabel={`Workspace: ${name}`}
      label={<>
        <span className="muted">Workspace</span>
        <strong title={ws ? `${ws.name} (${ws.root})` : undefined}>{name}</strong>
        <svg className="shell-icon shell-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
      </>}
      items={items}
    />
  );
}

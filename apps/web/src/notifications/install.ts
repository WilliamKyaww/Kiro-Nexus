// Registers the B4 reminder surfaces with the shell.
import type { Delivery } from "@nexus/schema";
import { extraShell } from "../slices";
import { notificationsKey, showToast, upcomingKey } from "./notifications";
import { Toasts } from "./Toasts";

extraShell.overlays.push(Toasts);
extraShell.eventHandlers.push((event, client) => {
  if (event.type === "notification" && event.delivery) {
    showToast(event.delivery as Delivery);
    void client.invalidateQueries({ queryKey: notificationsKey });
  }
  // The Scheduled list follows deliveries and review decisions too; the shell already refreshes
  // it when a file under .nexus/ changes (wireframe features, Requirement 7.3).
  if (event.type === "notification" || event.type === "review.updated") void client.invalidateQueries({ queryKey: upcomingKey });
  // Reminder settings changed (in another tab, or by hand): the page's "turned off" note follows.
  if (event.type === "file.changed" && event.path === ".nexus/reminders.json") void client.invalidateQueries({ queryKey: notificationsKey });
  if (event.type === "notifications.seen") void client.invalidateQueries({ queryKey: notificationsKey });
  if (event.type === "workspace.changed") void client.invalidateQueries({ queryKey: notificationsKey });
});

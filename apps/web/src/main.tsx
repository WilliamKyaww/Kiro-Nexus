// The shared stylesheet loads first, so each area's own file (imported by its components) can
// refine a shared rule at the same specificity (UI port, phase 1).
import "./styles.css";
import "./components/components.css";
import "./shell/refresh.css";
// Each area's screen rules, in the order they had inside styles.css before phase 2, so the
// cascade is unchanged. Components may import their area's file again; Vite loads it once.
import "./ask/ask.css";
import "./notes/notes.css";
import "./pages/pages.css";
import "./issues/issues.css";
import "./calendar/calendar.css";
import "./notifications/notifications.css";
import "./pages/refresh-pages.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { bootstrapSession } from "./api";
import "./review/install";
import "./notifications/install";

const session = await bootstrapSession();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App initialSession={session} />
  </StrictMode>,
);

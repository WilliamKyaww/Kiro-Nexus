// The shared stylesheet loads first, so each area's own file (imported by its components) can
// refine a shared rule at the same specificity (UI port, phase 1).
import "./styles.css";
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

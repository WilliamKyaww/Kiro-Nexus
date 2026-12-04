// Slice extensions registered by main.ts.
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "./app";
import { appearanceRoutes } from "./appearance";
import { agentRuntimeRoutes, installAgentRuntime } from "./agent-runtime/routes";
import { capabilityRoutes } from "./agent-runtime/capabilities";
import { agentJobRoutes, jobsFor } from "./agent-jobs/routes";
import { agentNotificationRoutes, notificationsFor } from "./notifications/agent-routes";
import { artifactRoutes, installArtifacts } from "./artifacts/routes";
import { connectionRoutes, installMessaging } from "./connections/routes";
import { agentRoutes, installAgentSchedules } from "./agents";
import { correctionRoutes } from "./ask/correction";
import { askRoutes, settleInterruptedRuns } from "./ask/routes";
import { calendarRoutes } from "./calendar";
import { graphRoutes } from "./graph";
import { issueExtrasRoutes } from "./issues";
import { installNotes, notesRoutes } from "./notes";
import { installProviders, providerRoutes } from "./providers";
import { installReview, reviewRoutes } from "./review";
import { installReminders, reminderRoutes } from "./scheduler";
import { timetableRoutes } from "./timetable";
import { projectLifecycleRoutes } from "./projects/lifecycle";
import { folderRoutes } from "./workspace/folders";
import { previewRoutes } from "./ask/preview";
import { recoverSkillInstalls, skillRoutes } from "./skills/routes";
import { preferenceRoutes } from "./preferences";
import { sampleRoutes } from "./sample";
import type { AppState } from "./state";

export function extraPlugins(state: AppState): Array<(app: FastifyInstance, ctx: RouteContext) => void> {
  return [
    reviewRoutes(state), notesRoutes(state), providerRoutes(state), askRoutes(state), correctionRoutes(state), reminderRoutes(state), appearanceRoutes(state),
    // Wireframe features run: one plugin per stream (.kiro/specs/wireframe-features/).
    calendarRoutes(state), issueExtrasRoutes(state), graphRoutes(state),
    // nexus-refresh: the personal weekly timetable (DEC-049).
    timetableRoutes(state),
    agentRoutes(state),
    agentRuntimeRoutes(state),
    capabilityRoutes(state),
    agentJobRoutes(state),
    agentNotificationRoutes(state),
    artifactRoutes(state),
    connectionRoutes(state),
    skillRoutes(state),
    // Archive, restore and delete a board (DEC-052).
    projectLifecycleRoutes(state),
    folderRoutes(),
    previewRoutes(),
    // Will, 4 December 2026: the planning preferences (DEC-143) and the sample data (DEC-145).
    preferenceRoutes(state),
    sampleRoutes(state),
  ];
}

/**
 * Runs before the service listens or opens a workspace. Review recovery runs before search
 * indexing, and before the reminder scheduler, which reads accepted values (B4).
 */
export async function extraStartup(state: AppState): Promise<void> {
  installReview(state);
  installNotes(state);
  recoverSkillInstalls(state);
  installArtifacts(state);
  await installProviders(state);
  installAgentRuntime(state);
  installMessaging(state);
  state.onOpen.push(async (service) => { await settleInterruptedRuns(service); });
  installReminders(state);
  installAgentSchedules(state, async service => {
    try { await jobsFor(state).tick(service); }
    finally { await notificationsFor(state).tick(service); }
  });
}

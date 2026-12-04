# Personal agent pilot API and storage

The browser and Electron renderer use the authenticated loopback API under
`/api/v1`. Use the launcher to exchange a one-use launch code for the local
session bearer. The control secret remains reserved for the launcher. The
service derives the actor and checks the open workspace for each request.
[Session architecture](PRD/architecture.md#41-local-http-api-apiv1)

## API reference

| Action | Method and path | Contract |
| --- | --- | --- |
| Admit and inspect a run | `POST /agent-runs`, `GET /agent-runs/:id`, `POST /agent-runs/:id/cancel` | The 202 receipt contains a stable run and conversation ID. Repeating the same request returns that receipt. A different request with the same ID conflicts. The status includes scoped tool receipts, approvals and artefact references. |
| Decide one draft | `POST /agent-approvals/:id/decision` | Supply the displayed agent ID and digest with `confirm` or `reject`. Issue confirmations open the journal. Event and note confirmations use the exact preview. |
| Inspect or narrow permissions | `GET /capabilities`, `GET /capabilities/tools/:id`, `PATCH /agents/:id/capabilities` | Read the current effective permissions. Set one operation with its `id`, `enabled` flag and expected `baseRevision`. The selected scope is the outer boundary. |
| Inspect or stage a skill | `GET /skills/catalogue`, `GET /skill-installs`, `POST /skill-installs/preview`, `POST /skill-installs/:id/update-preview`, `POST /skill-installs`, `DELETE /skill-installs/:id` | A preview copies immutable Markdown from the resolved commit. Confirm using `previewId` and `digest`. Agent Context owns selection. |
| Manage work and history | `GET/POST /agent-jobs`, `POST /agent-jobs/preview`, `PATCH/DELETE /agent-jobs/:id`, `POST /agent-jobs/:id/run`, `GET /agent-jobs/:id/runs` | Preview has no side effects. Supply the job revision for edits and a separate `requestId` for Run now. History uses `before` and returns a `next` cursor. |
| Read and retry notification delivery | `GET /agent-notifications`, `POST /agent-notifications/:id/read`, `POST /deliveries/:id/retry` | Opening checks the receipt against the workspace and target. A possible duplicate send needs `confirmUnknown: true`. Execution has a separate receipt. |
| Read or reference artefacts | `GET/POST /artifacts`, `GET/DELETE /artifacts/:id`, `GET /artifacts/:id/content`, `GET /artifacts/:id/download` | An opaque ID identifies the stored or observed bytes. The reader rechecks the digest. Removal detaches a reference and preserves its source. |
| Manage a Telegram or Discord connection | `GET/POST /connections`, `POST /connections/:id/pair`, `POST /connections/:id/confirm`, `PATCH/DELETE /connections/:id` | The optional `platform` query defaults to `telegram`. Use `platform=discord` for Discord. The write-only bot token is verified before connecting. Confirm the observed private generation. Preferences and pause apply to that connection. |
| Retry a bot delivery | `POST /connections/:id/deliveries/:deliveryId/retry` | Requires the active paired connection on the selected platform. A possible duplicate send needs `confirmUnknown: true`. |

Most workspace-specific list or configuration routes take `workspaceId` and
`workspaceRoot` as query parameters. A run admission puts both in the body.
For example, a request might contain these fictional values.

```json
{
  "workspaceId": "wsp_01KAR5Y3S0M8Q4K7Y2C9X5V6B1",
  "workspaceRoot": "C:/Nexus pilot/fictional workshop",
  "agentId": "agent_01M8S000000000000000000000",
  "agentRevision": "rev_01M8S000000000000000000001",
  "requestId": "01M8S000000000000000000002",
  "question": "What is due before my next class?"
}
```

Execution updates, notifications and messaging delivery emit summary SSE
events. Refetch the relevant receipt after reconnect. The API omits bot
tokens, raw transport responses and draft arguments from summary events.

## Backup, recovery and retention

- Back up the workspace's Markdown and `.nexus/` data, excluding transient
  lock files. Portable job definitions, skill provenance, artefacts and
  conversations travel with the workspace. A copy at another root needs its
  own activation and messaging binding.
- Stop the isolated Nexus service before copying its profile. Keep
  `agent-runtime.sqlite`, its `.initialised` marker and any profile-local
  `agent-runtime.sqlite.vN.bak` backups together. Startup migrations retain
  the previous schema file. Restore profile and workspace together where
  possible. An unreadable execution database leaves manual workspace opening
  available and disables agent execution.
- Windows DPAPI protects persistable messaging credentials in
  `connection-secrets/`. They are tied to the Windows user. A session-only
  connection needs its token again after restart.
- The pilot retains operational history and offers bounded lists and paged
  job history. Keep durable receipt files when pruning elsewhere. The pilot
  has no timed pruning or profile database repair screen. Disconnecting a bot
  removes its local binding and delivery records. Messages already
  delivered have their own lifecycle.

The workspace data, profile data and messaging service have independent write
boundaries. An unexpected stop can leave a report ready locally and its
delivery uncertain. Inspect the saved run and retry just the delivery if the
private chat did not receive it. [Telegram setup](telegram-pilot.md) · [Discord setup](discord-pilot.md)

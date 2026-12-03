import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { connectionTables, ConnectionsStore, migrateMessagingPlatforms } from "./store";
import { telegramDeliveryTables } from "../messaging/outbox";

it("preserves version-seven Telegram state and gives both platforms independent receipts", () => {
  using db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE workspace_bindings (id TEXT PRIMARY KEY); INSERT INTO workspace_bindings VALUES ('fixture');" + connectionTables + telegramDeliveryTables);
  db.prepare("INSERT INTO connections VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
    "telegram-1", "fixture", "1234", "agent-1", "fixture_bot", "ready", 18, null, '{"replies":true,"reminders":true,"briefs":false,"progress":false}', "conversation-1");
  db.prepare("INSERT INTO peer_bindings VALUES (?, ?)").run("telegram-1", '{"senderId":"1234","chatId":"1234","name":"Fictional","generation":"peer-1"}');
  db.prepare("INSERT INTO inbox VALUES (?, ?, 'settled', NULL, ?)").run("telegram-1", 17, "run-1");
  db.exec("BEGIN EXCLUSIVE");
  migrateMessagingPlatforms(db);
  db.exec("COMMIT");

  const telegram = new ConnectionsStore(db, "fixture");
  expect(telegram.current()).toMatchObject({ cursor: 18, username: "fixture_bot" });
  expect(telegram.peer("telegram-1")?.generation).toBe("peer-1");
  expect(telegram.outbox().session("telegram-1")).toBe("conversation-1");
  expect(db.prepare("SELECT externalId, runId FROM inbox").get()).toMatchObject({ externalId: 17, runId: "run-1" });
  const discord = new ConnectionsStore(db, "fixture", "discord");
  expect(discord.insert({ ...telegram.current()!, id: "discord-1", username: "fixture-discord" })).toBe(true);
  const externalId = "400000000000000001";
  expect(discord.record("discord-1", externalId, "ignored")).toBe(true);
  expect(discord.record("discord-1", externalId, "ignored")).toBe(false);
  expect(db.prepare("SELECT externalId FROM inbox WHERE connectionId = 'discord-1'").get()?.externalId).toBe(externalId);
  discord.remove("discord-1");
  expect(telegram.peer("telegram-1")?.generation).toBe("peer-1");
});

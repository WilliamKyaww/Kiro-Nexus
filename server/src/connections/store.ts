import { TelegramConnectionStatus, TelegramPeer, TelegramPreferences, type TelegramConnection, type TelegramPeer as Peer, type MessagingPlatform } from "@nexus/schema";
import type { DatabaseSync } from "node:sqlite";
import type { ChannelUpdate } from "../messaging/adapter";
import { TelegramOutbox } from "../messaging/outbox";

export const connectionTables = `
  CREATE TABLE connections (
    id TEXT PRIMARY KEY, binding TEXT NOT NULL UNIQUE REFERENCES workspace_bindings(id), botId TEXT NOT NULL UNIQUE,
    agentId TEXT NOT NULL, username TEXT NOT NULL, status TEXT NOT NULL, cursor INTEGER, lastContact TEXT, preferences TEXT NOT NULL
  ) STRICT;
  CREATE TABLE telegram_pairing (connectionId TEXT PRIMARY KEY REFERENCES connections(id) ON DELETE CASCADE,
    nonceHash TEXT, expiresAt TEXT NOT NULL, candidate TEXT) STRICT;
  CREATE TABLE peer_bindings (connectionId TEXT PRIMARY KEY REFERENCES connections(id) ON DELETE CASCADE, value TEXT NOT NULL) STRICT;
  CREATE TABLE inbox (connectionId TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE, externalId INTEGER NOT NULL,
    disposition TEXT NOT NULL, PRIMARY KEY(connectionId, externalId)) STRICT, WITHOUT ROWID;
  PRAGMA user_version = 6;
`;

export type Connection = Omit<TelegramConnection, "credential" | "peer" | "candidate" | "pairingExpiresAt"> & { botId: string; cursor: number | null };
export type Pairing = { nonceHash: string | null; expiresAt: string; candidate: Peer | null };
export type GatewayResume = { session: string; url: string; sequence: number };

/** Rebuild the channel tables with their foreign keys still enforced. Preserve numeric Telegram IDs. */
export function migrateMessagingPlatforms(db: DatabaseSync) {
  const children = ["telegram_pairing", "peer_bindings", "inbox", "telegram_outbox", "telegram_reminder_drafts", "telegram_job_grants"];
  db.exec(`CREATE TABLE connections_next (
    id TEXT PRIMARY KEY, binding TEXT NOT NULL REFERENCES workspace_bindings(id), botId TEXT NOT NULL,
    agentId TEXT NOT NULL, username TEXT NOT NULL, status TEXT NOT NULL, cursor INTEGER, lastContact TEXT,
    preferences TEXT NOT NULL, conversationId TEXT, platform TEXT NOT NULL CHECK(platform IN ('telegram','discord')),
    UNIQUE(binding, platform), UNIQUE(botId, platform)
  ) STRICT;
    INSERT INTO connections_next SELECT id,binding,botId,agentId,username,status,cursor,lastContact,preferences,conversationId,'telegram' FROM connections;`);
  for (const table of children) {
    const sql = db.prepare("SELECT sql FROM sqlite_schema WHERE name = ? AND type = 'table'").get(table)?.sql;
    if (typeof sql !== "string" || !sql.startsWith(`CREATE TABLE ${table} `)) throw new Error("Invalid messaging schema.");
    db.exec(sql.replace(`CREATE TABLE ${table} `, `CREATE TABLE ${table}_next `)
      .replaceAll("REFERENCES connections(id)", "REFERENCES connections_next(id)").replace("externalId INTEGER", "externalId ANY"));
    db.exec(`INSERT INTO ${table}_next SELECT * FROM ${table}`);
  }
  for (const table of children) db.exec(`DROP TABLE ${table}`);
  db.exec("DROP TABLE connections; ALTER TABLE connections_next RENAME TO connections");
  for (const table of children) db.exec(`ALTER TABLE ${table}_next RENAME TO ${table}`);
  db.exec(`CREATE TABLE discord_gateway (
    connectionId TEXT PRIMARY KEY REFERENCES connections(id) ON DELETE CASCADE,
    session TEXT NOT NULL, url TEXT NOT NULL, sequence INTEGER NOT NULL
  ) STRICT; PRAGMA user_version = 8;`);
  if (db.prepare("PRAGMA foreign_key_check").get()) throw new Error("Invalid messaging references after migration.");
}

export class ConnectionsStore {
  constructor(private readonly db: DatabaseSync, private readonly binding: string, readonly platform: MessagingPlatform = "telegram") {}
  outbox() { return new TelegramOutbox(this.db, this.binding); }

  current(): Connection | null {
    const row = this.db.prepare("SELECT * FROM connections WHERE binding = ? AND platform = ?").get(this.binding, this.platform);
    if (!row) return null;
    return { id: String(row.id), botId: String(row.botId), agentId: String(row.agentId), username: String(row.username),
      status: TelegramConnectionStatus.parse(row.status), cursor: typeof row.cursor === "number" ? row.cursor : null,
      lastContact: typeof row.lastContact === "string" ? row.lastContact : null, preferences: TelegramPreferences.parse(JSON.parse(String(row.preferences))) };
  }

  insert(record: Connection) {
    return this.db.prepare("INSERT INTO connections (id, binding, botId, agentId, username, status, cursor, lastContact, preferences, platform) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?) ON CONFLICT DO NOTHING")
      .run(record.id, this.binding, record.botId, record.agentId, record.username, record.status, record.lastContact, JSON.stringify(record.preferences), this.platform).changes > 0;
  }

  setStatus(id: string, status: Connection["status"], at?: string) {
    this.db.prepare("UPDATE connections SET status = ?, lastContact = COALESCE(?, lastContact) WHERE id = ? AND binding = ?")
      .run(status, at ?? null, id, this.binding);
  }

  setPreferences(id: string, preferences: Connection["preferences"]) {
    this.db.prepare("UPDATE connections SET preferences = ? WHERE id = ? AND binding = ?").run(JSON.stringify(preferences), id, this.binding);
  }

  pairing(id: string): Pairing | null {
    const row = this.db.prepare("SELECT * FROM telegram_pairing WHERE connectionId = ?").get(id);
    return row ? { nonceHash: typeof row.nonceHash === "string" ? row.nonceHash : null, expiresAt: String(row.expiresAt),
      candidate: typeof row.candidate === "string" ? TelegramPeer.parse(JSON.parse(row.candidate)) : null } : null;
  }

  beginPairing(id: string, hash: string, expiresAt: string) {
    this.db.prepare("INSERT INTO telegram_pairing VALUES (?, ?, ?, NULL) ON CONFLICT(connectionId) DO UPDATE SET nonceHash=excluded.nonceHash, expiresAt=excluded.expiresAt, candidate=NULL")
      .run(id, hash, expiresAt);
  }

  confirm(id: string, peer: Peer) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.prepare("INSERT INTO peer_bindings VALUES (?, ?)").run(id, JSON.stringify(peer));
      this.db.prepare("DELETE FROM telegram_pairing WHERE connectionId = ?").run(id);
      this.db.exec("COMMIT");
    } catch (error) { if (this.db.isTransaction) this.db.exec("ROLLBACK"); throw error; }
  }

  peer(id: string) {
    const row = this.db.prepare("SELECT value FROM peer_bindings WHERE connectionId = ?").get(id);
    return row ? TelegramPeer.parse(JSON.parse(String(row.value))) : null;
  }

  record(id: string, updateId: number | string, disposition: string, candidate?: Peer, payload?: ChannelUpdate, sequence?: number) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const connection = this.current();
      if (!connection || connection.id !== id || (typeof updateId === "number" && connection.cursor !== null && updateId < connection.cursor)) {
        this.db.exec("COMMIT");
        return false;
      }
      const inserted = this.db.prepare("INSERT INTO inbox (connectionId, externalId, disposition, payload) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING")
        .run(id, updateId, disposition, payload ? JSON.stringify(payload) : null).changes > 0;
      if (inserted && candidate) this.db.prepare("UPDATE telegram_pairing SET nonceHash = NULL, candidate = ? WHERE connectionId = ? AND nonceHash IS NOT NULL")
        .run(JSON.stringify(candidate), id);
      if (typeof updateId === "number") this.db.prepare("UPDATE connections SET cursor = ? WHERE id = ? AND binding = ?").run(updateId + 1, id, this.binding);
      if (sequence !== undefined) this.advanceGateway(id, sequence);
      this.db.exec("COMMIT");
      return inserted;
    } catch (error) { if (this.db.isTransaction) this.db.exec("ROLLBACK"); throw error; }
  }

  gateway(id: string): GatewayResume | null {
    const row = this.db.prepare("SELECT session, url, sequence FROM discord_gateway WHERE connectionId = ?").get(id);
    return row ? { session: String(row.session), url: String(row.url), sequence: Number(row.sequence) } : null;
  }

  saveGateway(id: string, resume: GatewayResume | null) {
    if (!resume) this.db.prepare("DELETE FROM discord_gateway WHERE connectionId = ?").run(id);
    else this.db.prepare("INSERT INTO discord_gateway VALUES (?, ?, ?, ?) ON CONFLICT(connectionId) DO UPDATE SET session=excluded.session, url=excluded.url, sequence=excluded.sequence")
      .run(id, resume.session, resume.url, resume.sequence);
  }

  advanceGateway(id: string, sequence: number) {
    this.db.prepare("UPDATE discord_gateway SET sequence = MAX(sequence, ?) WHERE connectionId = ?").run(sequence, id);
  }

  remove(id: string) { this.db.prepare("DELETE FROM connections WHERE id = ? AND binding = ?").run(id, this.binding); }
}

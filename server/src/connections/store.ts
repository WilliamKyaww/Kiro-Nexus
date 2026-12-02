import { TelegramConnectionStatus, TelegramPeer, TelegramPreferences, type TelegramConnection, type TelegramPeer as Peer } from "@nexus/schema";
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

export class ConnectionsStore {
  constructor(private readonly db: DatabaseSync, private readonly binding: string) {}
  outbox() { return new TelegramOutbox(this.db, this.binding); }

  current(): Connection | null {
    const row = this.db.prepare("SELECT * FROM connections WHERE binding = ?").get(this.binding);
    if (!row) return null;
    return { id: String(row.id), botId: String(row.botId), agentId: String(row.agentId), username: String(row.username),
      status: TelegramConnectionStatus.parse(row.status), cursor: typeof row.cursor === "number" ? row.cursor : null,
      lastContact: typeof row.lastContact === "string" ? row.lastContact : null, preferences: TelegramPreferences.parse(JSON.parse(String(row.preferences))) };
  }

  insert(record: Connection) {
    return this.db.prepare("INSERT INTO connections (id, binding, botId, agentId, username, status, cursor, lastContact, preferences) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?) ON CONFLICT DO NOTHING")
      .run(record.id, this.binding, record.botId, record.agentId, record.username, record.status, record.lastContact, JSON.stringify(record.preferences)).changes > 0;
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

  record(id: string, updateId: number, disposition: string, candidate?: Peer, payload?: ChannelUpdate) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const connection = this.current();
      if (!connection || connection.id !== id || (connection.cursor !== null && updateId < connection.cursor)) {
        this.db.exec("COMMIT");
        return false;
      }
      const inserted = this.db.prepare("INSERT INTO inbox (connectionId, externalId, disposition, payload) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING")
        .run(id, updateId, disposition, payload ? JSON.stringify(payload) : null).changes > 0;
      if (inserted && candidate) this.db.prepare("UPDATE telegram_pairing SET nonceHash = NULL, candidate = ? WHERE connectionId = ? AND nonceHash IS NOT NULL")
        .run(JSON.stringify(candidate), id);
      this.db.prepare("UPDATE connections SET cursor = ? WHERE id = ? AND binding = ?").run(updateId + 1, id, this.binding);
      this.db.exec("COMMIT");
      return inserted;
    } catch (error) { if (this.db.isTransaction) this.db.exec("ROLLBACK"); throw error; }
  }

  remove(id: string) { this.db.prepare("DELETE FROM connections WHERE id = ? AND binding = ?").run(id, this.binding); }
}

import { join } from "node:path";
import { KeyVault } from "../providers/vault";

export class ConnectionSecrets {
  private readonly session = new Map<string, string>();
  private readonly vault: Promise<KeyVault>;

  constructor(profile: string) {
    const protection = process.platform === "win32" && process.env.NEXUS_CONNECTOR_SESSION_ONLY !== "1" ? "windows" : "file";
    this.vault = KeyVault.open(join(profile, "connection-secrets"), { protection, requireOsProtection: true });
  }

  async set(id: string, token: string) {
    const vault = await this.vault;
    try {
      await vault.set(id, token);
      if (vault.protection() === "windows") { this.session.delete(id); return; }
    } catch { /* keep the token for this service session */ }
    this.session.set(id, token);
  }

  async get(id: string) { return this.session.get(id) ?? (await this.vault).get(id); }

  async storage(id: string): Promise<"os-protected" | "session" | "missing"> {
    return this.session.has(id) ? "session" : (await this.vault).has(id) ? "os-protected" : "missing";
  }

  async delete(id: string) {
    this.session.delete(id);
    await (await this.vault).delete(id);
  }
}

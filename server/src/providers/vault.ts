// The key vault (DEC-045): provider keys encrypted at rest in the user profile folder, never in a
// workspace, the repository, renderer storage, logs or builds. Shared by the browser route and
// the desktop app, so keys survive a restart in both.
//
//   <profile>/keys.vault.json   { version: 1, keys: { key_…: "iv.tag.ciphertext" } } (AES-256-GCM)
//   <profile>/vault.key         { version: 1, protection: "windows" | "file", key: base64 }
//
// On Windows the 32-byte master key is wrapped with DPAPI for the current user (through
// PowerShell's ProtectedData, so no native dependency). Elsewhere, or when DPAPI is
// unavailable, it is a local key file, and the UI says so.
import { spawn } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { atomicWrite } from "../workspace/atomic";

export type VaultProtection = "windows" | "file";
const ENTROPY = "Nexus key vault v1";

interface VaultFile { version: 1; keys: Record<string, string> }
interface MasterFile { version: 1; protection: VaultProtection; key: string }

/**
 * DPAPI (CurrentUser) through Windows PowerShell. The data goes in an environment variable of
 * the child (readable only by this user's processes, like DPAPI itself), never on the command
 * line; PowerShell does not read redirected stdin reliably with an encoded command.
 */
export function dpapi(op: "protect" | "unprotect", data: Buffer): Promise<Buffer> {
  const script = [
    "$ErrorActionPreference='Stop'", "$ProgressPreference='SilentlyContinue'",
    "Add-Type -AssemblyName System.Security",
    "$b=[Convert]::FromBase64String($env:NEXUS_DPAPI_IN)",
    `$e=[Text.Encoding]::UTF8.GetBytes('${ENTROPY}')`,
    `$o=[Security.Cryptography.ProtectedData]::${op === "protect" ? "Protect" : "Unprotect"}($b,$e,[Security.Cryptography.DataProtectionScope]::CurrentUser)`,
    "[Console]::Out.Write([Convert]::ToBase64String($o))",
  ].join(";");
  const encoded = Buffer.from(script, "utf16le").toString("base64");
  return new Promise((resolve, reject) => {
    const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], {
      windowsHide: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, NEXUS_DPAPI_IN: data.toString("base64") },
    });
    let out = "";
    let err = "";
    const timer = setTimeout(() => { child.kill(); reject(new Error("Windows data protection did not answer in time.")); }, 20_000);
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { err += d; });
    child.on("error", (e) => { clearTimeout(timer); reject(e); });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0 || !out.trim()) return reject(new Error(`Windows data protection failed (${code}): ${err.slice(0, 120)}`));
      try { resolve(Buffer.from(out.trim(), "base64")); } catch (e) { reject(e as Error); }
    });
  });
}

function seal(master: Buffer, plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", master, iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${iv.toString("base64")}.${cipher.getAuthTag().toString("base64")}.${ct.toString("base64")}`;
}

function open(master: Buffer, sealed: string): string {
  const [iv, tag, ct] = sealed.split(".");
  if (!iv || !tag || !ct) throw new Error("Malformed vault entry.");
  const decipher = createDecipheriv("aes-256-gcm", master, Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(ct, "base64")), decipher.final()]).toString("utf8");
}

export class KeyVault {
  private master: Buffer | null = null;
  private protectionUsed: VaultProtection | null = null;
  private readonly plain = new Map<string, string>();
  /** Entries that could not be decrypted (another user, a damaged file): kept, never shown. */
  private readonly unreadable = new Map<string, string>();
  private writing: Promise<void> = Promise.resolve();

  private constructor(private readonly dir: string, private readonly preferred: VaultProtection, private readonly requireOsProtection: boolean) {}

  static async open(profileDir: string, opts: { protection?: VaultProtection; log?: (line: string) => void; requireOsProtection?: boolean } = {}): Promise<KeyVault> {
    const env = process.env.NEXUS_VAULT_PROTECTION;
    const preferred: VaultProtection = opts.protection ?? (env === "file" ? "file" : process.platform === "win32" ? "windows" : "file");
    const vault = new KeyVault(profileDir, preferred, opts.requireOsProtection === true);
    let file: VaultFile | null = null;
    try { file = JSON.parse(await readFile(vault.vaultPath, "utf8")) as VaultFile; } catch { file = null; }
    if (file?.version === 1 && file.keys && typeof file.keys === "object" && Object.keys(file.keys).length) {
      try {
        await vault.loadMaster(false);
        for (const [id, sealed] of Object.entries(file.keys)) {
          try { vault.plain.set(id, open(vault.master!, sealed)); } catch { vault.unreadable.set(id, sealed); }
        }
      } catch (e) {
        opts.log?.(`vault: could not unlock the key vault (${(e as Error).message.slice(0, 80)})`);
        for (const [id, sealed] of Object.entries(file.keys)) vault.unreadable.set(id, sealed);
      }
    }
    return vault;
  }

  get vaultPath(): string { return join(this.dir, "keys.vault.json"); }
  private get masterPath(): string { return join(this.dir, "vault.key"); }

  /** How keys are protected on this computer (for the UI). */
  protection(): VaultProtection { return this.protectionUsed ?? this.preferred; }

  private async loadMaster(create: boolean): Promise<void> {
    if (this.master) return;
    let file: MasterFile | null = null;
    try { file = JSON.parse(await readFile(this.masterPath, "utf8")) as MasterFile; } catch { file = null; }
    if (file?.version === 1 && typeof file.key === "string") {
      if (this.requireOsProtection && file.protection !== "windows") throw new Error("OS-protected vault storage is unavailable.");
      const raw = Buffer.from(file.key, "base64");
      this.master = file.protection === "windows" ? await dpapi("unprotect", raw) : raw;
      this.protectionUsed = file.protection;
      if (this.master.length !== 32) { this.master = null; throw new Error("The vault key has the wrong length."); }
      return;
    }
    if (!create) throw new Error("The vault key is missing.");
    const master = randomBytes(32);
    let protection: VaultProtection = this.preferred;
    let stored: Buffer = master;
    if (protection === "windows") {
      try { stored = await dpapi("protect", master); } catch { protection = "file"; stored = master; }
    }
    if (this.requireOsProtection && protection !== "windows") throw new Error("OS-protected vault storage is unavailable.");
    await mkdir(this.dir, { recursive: true });
    await atomicWrite(this.masterPath, JSON.stringify({ version: 1, protection, key: stored.toString("base64") } satisfies MasterFile) + "\n");
    this.master = master;
    this.protectionUsed = protection;
  }

  has(id: string): boolean { return this.plain.has(id); }
  /** Only the provider adapter, reveal and export call this. */
  get(id: string): string | null { return this.plain.get(id) ?? null; }
  /** Every decrypted key, for redaction. */
  known(): string[] { return [...this.plain.values()]; }
  isUnreadable(id: string): boolean { return this.unreadable.has(id); }

  async set(id: string, key: string): Promise<void> {
    await this.loadMaster(true);
    this.plain.set(id, key);
    this.unreadable.delete(id);
    await this.persist();
  }

  async delete(id: string): Promise<void> {
    const had = this.plain.delete(id) || this.unreadable.delete(id);
    if (had) await this.persist();
  }

  private persist(): Promise<void> {
    const run = async () => {
      if (!this.master && this.plain.size) await this.loadMaster(true);
      const keys: Record<string, string> = Object.fromEntries(this.unreadable);
      for (const [id, key] of this.plain) keys[id] = seal(this.master!, key);
      await mkdir(this.dir, { recursive: true });
      await atomicWrite(this.vaultPath, JSON.stringify({ version: 1, keys } satisfies VaultFile) + "\n");
    };
    this.writing = this.writing.then(run, run);
    return this.writing;
  }
}

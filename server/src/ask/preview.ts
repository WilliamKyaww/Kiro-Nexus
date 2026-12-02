// A model-written page, previewed (DEC-055). The chat posts a page's HTML; the service keeps it in
// memory for 15 minutes under an unguessable token and serves it at /preview/<token> with its own
// security policy: no scripts, forms, plugins, outside requests or same-origin access ("sandbox"),
// only its inline styles and data: images. Nexus frames it, sandboxed again by the iframe; nothing
// else may. The page is the model's own output, never workspace content, and is not written to disk.
import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { RouteContext } from "../app";

const TTL_MS = 15 * 60_000;
const MAX = 40;
const previews = new Map<string, { html: string; until: number }>();
export const PREVIEW_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:; sandbox; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";

export function previewRoutes() {
  return (app: FastifyInstance, { parse }: RouteContext) => {
    app.post("/api/v1/previews", async (request) => {
      const { html } = parse(z.strictObject({ html: z.string().min(1).max(400_000) }), request.body);
      const now = Date.now();
      for (const [k, v] of previews) if (v.until < now) previews.delete(k);
      while (previews.size >= MAX) previews.delete(previews.keys().next().value!);
      const token = randomBytes(18).toString("base64url");
      previews.set(token, { html, until: now + TTL_MS });
      return { url: `/preview/${token}` };
    });
    app.get("/preview/:token", async (request, reply) => {
      const p = previews.get((request.params as { token: string }).token);
      reply.header("content-security-policy", PREVIEW_CSP);
      if (!p || p.until < Date.now()) return reply.code(404).type("text/plain; charset=utf-8").send("This preview has expired. Choose Preview again.");
      return reply.type("text/html; charset=utf-8").send(p.html);
    });
  };
}

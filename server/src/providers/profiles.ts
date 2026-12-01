// Provider profiles (PRD-074): the single-model, single-key view the Settings form and the Ask
// coordinator use. Since DEC-045 profiles are derived from the provider store (store.ts); a
// profile never contains a key.
import { z } from "zod";
import { Capability } from "./store";

export { Capability, normaliseBaseUrl, receivingHost } from "./store";

export const ProviderProfile = z.strictObject({
  id: z.string().regex(/^prf_[0-9A-HJKMNP-TV-Z]{26}$/),
  name: z.string().min(1).max(80),
  baseUrl: z.string().min(1).max(300),
  model: z.string().min(1).max(200),
  createdAt: z.string(),
  capabilities: z.strictObject({
    toolCalling: Capability,
    structuredOutput: Capability,
    testedAt: z.string().nullable(),
    detail: z.string().max(400).nullable(),
    fixture: z.boolean(),
  }),
});
export type ProviderProfile = z.infer<typeof ProviderProfile>;

export const NewProfileRequest = z.strictObject({
  name: z.string().trim().min(1).max(80),
  baseUrl: z.string().trim().min(1).max(300),
  model: z.string().trim().min(1).max(200),
});

/** Quick-start templates for the Settings form. The Keys page has the full catalogue. */
export const PROVIDER_TEMPLATES = [
  {
    id: "groq-free",
    label: "Groq free plan",
    name: "Groq free plan",
    baseUrl: "https://api.groq.com/openai/v1",
    model: "openai/gpt-oss-20b",
    signUpUrl: "https://console.groq.com/keys",
  },
  {
    id: "google-free",
    label: "Google AI Studio (Gemini, free tier)",
    name: "Google AI Studio",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.5-flash",
    signUpUrl: "https://aistudio.google.com/apikey",
  },
];

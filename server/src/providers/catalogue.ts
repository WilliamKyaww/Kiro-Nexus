// Nexus's own catalogue of OpenAI-compatible providers with free plans (DEC-045). Written from
// each provider's public documentation. Model lists are starting points: "Refresh models" asks
// the provider's /models endpoint for what a key can really use. Capability hints say what the
// public docs claim; a probe or a real refusal replaces them.

export type Cap = "unknown" | "yes" | "no";

export interface CatalogueModel { id: string; tools: Cap; structured: Cap; inChain?: boolean }

export interface CatalogueEntry {
  id: string;
  name: string;
  /** May contain {account}: the key is then stored as "accountId:token" (Cloudflare). */
  baseUrl: string;
  /** Tried in turn when a check fails on the main address (regional endpoints). */
  alternateBaseUrls?: string[];
  /** .env names that map to this provider (case-insensitive; _2, _3 … suffixes add more keys). */
  envNames: string[];
  signUpUrl: string | null;
  docsUrl: string | null;
  /** Fallback-chain order for a new profile: lower is tried first. */
  priority: number;
  models: CatalogueModel[];
  /** Whether GET {baseUrl}/models lists the models a key can use. */
  listsModels: boolean;
  /** Free-plan notes for the unconfigured list. */
  note: string;
  /** A public address could not be confirmed: imported switched off, with the address to fill in. */
  needsBaseUrl?: boolean;
  keyOptional?: boolean;
}

const m = (id: string, tools: Cap = "unknown", structured: Cap = "unknown", inChain = false): CatalogueModel => ({ id, tools, structured, inChain });

export const CATALOGUE: CatalogueEntry[] = [
  {
    id: "google", name: "Google AI Studio", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    envNames: ["GOOGLE", "GEMINI", "GOOGLE_AI_STUDIO", "GOOGLE_GENERATIVE_AI"], signUpUrl: "https://aistudio.google.com/apikey",
    docsUrl: "https://ai.google.dev/gemini-api/docs/openai", priority: 10, listsModels: true,
    note: "Gemini Flash models on the free tier, with per-minute and per-day limits.",
    models: [m("gemini-2.5-flash", "yes", "yes", true), m("gemini-flash-lite-latest", "yes", "yes", true), m("gemini-2.5-flash-lite", "yes", "yes"), m("gemini-2.5-pro", "yes", "yes")],
  },
  {
    id: "groq", name: "Groq", baseUrl: "https://api.groq.com/openai/v1", envNames: ["GROQ"],
    signUpUrl: "https://console.groq.com/keys", docsUrl: "https://console.groq.com/docs/openai", priority: 20, listsModels: true,
    note: "Very fast open models on a free plan with per-minute token limits.",
    models: [m("openai/gpt-oss-120b", "yes", "yes", true), m("llama-3.3-70b-versatile", "yes", "no", true), m("openai/gpt-oss-20b", "yes", "yes"), m("qwen/qwen3-32b", "yes", "no"), m("moonshotai/kimi-k2-instruct-0905", "yes", "no")],
  },
  {
    id: "cerebras", name: "Cerebras", baseUrl: "https://api.cerebras.ai/v1", envNames: ["CEREBRAS"],
    signUpUrl: "https://cloud.cerebras.ai/", docsUrl: "https://inference-docs.cerebras.ai/", priority: 25, listsModels: true,
    note: "Fast inference with a daily free token allowance.",
    models: [m("gpt-oss-120b", "yes", "yes", true), m("llama-3.3-70b", "yes", "no"), m("qwen-3-235b-a22b-instruct-2507", "yes", "no")],
  },
  {
    id: "openrouter", name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", envNames: ["OPENROUTER"],
    signUpUrl: "https://openrouter.ai/settings/keys", docsUrl: "https://openrouter.ai/docs", priority: 30, listsModels: true,
    note: "Many models; those ending in :free cost nothing, with daily request limits.",
    models: [m("openai/gpt-oss-20b:free", "yes", "unknown", true), m("meta-llama/llama-3.3-70b-instruct:free", "yes", "unknown"), m("deepseek/deepseek-chat-v3.1:free", "yes", "unknown"), m("z-ai/glm-4.5-air:free", "yes", "unknown")],
  },
  {
    id: "nvidia", name: "NVIDIA NIM", baseUrl: "https://integrate.api.nvidia.com/v1", envNames: ["NVIDIA", "NVIDIA_NIM", "NIM"],
    signUpUrl: "https://build.nvidia.com/", docsUrl: "https://docs.api.nvidia.com/", priority: 35, listsModels: true,
    note: "Hosted open models for development use, rate limited per minute.",
    models: [m("meta/llama-3.3-70b-instruct", "yes", "unknown", true), m("openai/gpt-oss-120b", "yes", "unknown"), m("deepseek-ai/deepseek-v3.1", "yes", "unknown"), m("moonshotai/kimi-k2-instruct", "yes", "unknown")],
  },
  {
    id: "mistral", name: "Mistral", baseUrl: "https://api.mistral.ai/v1", envNames: ["MISTRAL"],
    signUpUrl: "https://console.mistral.ai/api-keys", docsUrl: "https://docs.mistral.ai/", priority: 40, listsModels: true,
    note: "The free Experiment plan covers Mistral's own models at low rates.",
    models: [m("mistral-small-latest", "yes", "yes", true), m("mistral-medium-latest", "yes", "yes"), m("mistral-large-latest", "yes", "yes")],
  },
  {
    id: "github", name: "GitHub Models", baseUrl: "https://models.github.ai/inference", envNames: ["GITHUB", "GITHUB_MODELS", "GH"],
    signUpUrl: "https://github.com/settings/personal-access-tokens", docsUrl: "https://docs.github.com/en/github-models", priority: 45, listsModels: false,
    note: "A GitHub token with the models scope; small daily limits per model.",
    models: [m("openai/gpt-4.1-mini", "yes", "yes", true), m("openai/gpt-4o-mini", "yes", "yes"), m("meta/Llama-3.3-70B-Instruct", "unknown", "unknown")],
  },
  {
    id: "cohere", name: "Cohere", baseUrl: "https://api.cohere.ai/compatibility/v1", envNames: ["COHERE", "CO"],
    signUpUrl: "https://dashboard.cohere.com/api-keys", docsUrl: "https://docs.cohere.com/docs/compatibility-api", priority: 50, listsModels: false,
    note: "Trial keys are free, with a monthly call limit.",
    models: [m("command-a-03-2025", "yes", "yes", true), m("command-r-plus-08-2024", "yes", "unknown")],
  },
  {
    id: "zhipu", name: "Zhipu AI (Z.ai)", baseUrl: "https://api.z.ai/api/paas/v4", alternateBaseUrls: ["https://open.bigmodel.cn/api/paas/v4"],
    envNames: ["ZHIPU", "ZAI", "Z_AI", "BIGMODEL", "GLM"], signUpUrl: "https://z.ai/manage-apikey/apikey-list", docsUrl: "https://docs.z.ai/", priority: 55, listsModels: false,
    note: "GLM Flash models are free.",
    models: [m("glm-4.5-flash", "yes", "unknown", true), m("glm-4.5-air", "yes", "unknown")],
  },
  {
    id: "cloudflare", name: "Cloudflare Workers AI", baseUrl: "https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1", envNames: ["CLOUDFLARE", "CF", "CLOUDFLARE_AI"],
    signUpUrl: "https://dash.cloudflare.com/profile/api-tokens", docsUrl: "https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/", priority: 60, listsModels: false,
    note: "Paste the key as accountId:token. A daily free allowance of neurons.",
    models: [m("@cf/meta/llama-3.3-70b-instruct-fp8-fast", "yes", "unknown", true), m("@cf/openai/gpt-oss-120b", "unknown", "unknown")],
  },
  {
    id: "huggingface", name: "Hugging Face", baseUrl: "https://router.huggingface.co/v1", envNames: ["HUGGINGFACE", "HF", "HUGGING_FACE"],
    signUpUrl: "https://huggingface.co/settings/tokens", docsUrl: "https://huggingface.co/docs/inference-providers", priority: 65, listsModels: true,
    note: "Inference providers with a small monthly free credit.",
    models: [m("openai/gpt-oss-120b", "yes", "unknown", true), m("meta-llama/Llama-3.3-70B-Instruct", "unknown", "unknown")],
  },
  {
    id: "sambanova", name: "SambaNova", baseUrl: "https://api.sambanova.ai/v1", envNames: ["SAMBANOVA"],
    signUpUrl: "https://cloud.sambanova.ai/apis", docsUrl: "https://docs.sambanova.ai/", priority: 70, listsModels: true,
    note: "Free tier with per-minute limits.",
    models: [m("Meta-Llama-3.3-70B-Instruct", "yes", "unknown", true), m("DeepSeek-V3-0324", "unknown", "unknown")],
  },
  {
    id: "siliconflow", name: "SiliconFlow", baseUrl: "https://api.siliconflow.com/v1", alternateBaseUrls: ["https://api.siliconflow.cn/v1"], envNames: ["SILICONFLOW", "SILICON_FLOW"],
    signUpUrl: "https://cloud.siliconflow.com/account/ak", docsUrl: "https://docs.siliconflow.com/", priority: 75, listsModels: true,
    note: "Several small models are free.",
    models: [m("Qwen/Qwen2.5-7B-Instruct", "yes", "unknown", true), m("THUDM/glm-4-9b-chat", "unknown", "unknown")],
  },
  {
    id: "ollama", name: "Ollama Cloud", baseUrl: "https://ollama.com/v1", envNames: ["OLLAMA", "OLLAMA_CLOUD"],
    signUpUrl: "https://ollama.com/settings/keys", docsUrl: "https://docs.ollama.com/cloud", priority: 80, listsModels: true,
    note: "Cloud models with an hourly and daily free allowance.",
    models: [m("gpt-oss:120b", "yes", "unknown", true), m("gpt-oss:20b", "yes", "unknown"), m("deepseek-v3.1:671b", "unknown", "unknown")],
  },
  {
    id: "reka", name: "Reka", baseUrl: "https://api.reka.ai/v1", envNames: ["REKA"],
    signUpUrl: "https://platform.reka.ai/apikeys", docsUrl: "https://docs.reka.ai/", priority: 85, listsModels: false,
    note: "Free monthly credit for Reka Flash.",
    models: [m("reka-flash", "unknown", "unknown", true), m("reka-core", "unknown", "unknown")],
  },
  {
    id: "requesty", name: "Requesty", baseUrl: "https://router.requesty.ai/v1", envNames: ["REQUESTY"],
    signUpUrl: "https://app.requesty.ai/api-keys", docsUrl: "https://docs.requesty.ai/", priority: 90, listsModels: true,
    note: "A router across providers; use Refresh models to see what your key allows.",
    models: [],
  },
  {
    id: "pollinations", name: "Pollinations", baseUrl: "https://text.pollinations.ai/openai", envNames: ["POLLINATIONS"],
    signUpUrl: "https://auth.pollinations.ai/", docsUrl: "https://github.com/pollinations/pollinations", priority: 95, listsModels: false, keyOptional: true,
    note: "Free text generation; a token raises the limits.",
    models: [m("openai", "unknown", "unknown", true), m("openai-fast", "unknown", "unknown")],
  },
  {
    id: "agnes", name: "Agnes AI", baseUrl: "https://apihub.agnes-ai.com/v1", envNames: ["AGNES", "AGNES_AI"],
    signUpUrl: "https://platform.agnes-ai.com/", docsUrl: null, priority: 100, listsModels: true,
    note: "Free key; address from public listings, not yet confirmed by Nexus.",
    models: [m("agnes-3.0-flash", "unknown", "unknown", true)],
  },
  {
    id: "routeway", name: "Routeway", baseUrl: "https://api.routeway.ai/v1", envNames: ["ROUTEWAY"],
    signUpUrl: "https://routeway.ai/", docsUrl: "https://docs.routeway.ai/", priority: 105, listsModels: true,
    note: "Free models end in :free; use Refresh models.",
    models: [],
  },
  {
    id: "orcarouter", name: "OrcaRouter", baseUrl: "https://api.orcarouter.ai/v1", envNames: ["ORCAROUTER", "ORCA"],
    signUpUrl: "https://www.orcarouter.ai/", docsUrl: "https://www.orcarouter.ai/", priority: 110, listsModels: true,
    note: "A router across providers; use Refresh models.", models: [],
  },
  {
    id: "unorouter", name: "UnoRouter", baseUrl: "https://api.unorouter.com/v1", envNames: ["UNOROUTER", "UNO"],
    signUpUrl: "https://unorouter.com/", docsUrl: null, priority: 115, listsModels: true,
    note: "A router with free models; use Refresh models.", models: [],
  },
  {
    id: "navy", name: "NavyAI", baseUrl: "https://api.navy/v1", envNames: ["NAVY", "NAVYAI"],
    signUpUrl: "https://api.navy/", docsUrl: null, priority: 120, listsModels: true,
    note: "Address from public listings, not yet confirmed by Nexus.", models: [],
  },
  {
    id: "ainative", name: "AINative", baseUrl: "https://api.ainative.studio/api/v1", envNames: ["AINATIVE", "AI_NATIVE"],
    signUpUrl: null, docsUrl: null, priority: 125, listsModels: true,
    note: "Address from its client package's documentation, not yet confirmed by Nexus.", models: [],
  },
  {
    id: "aion", name: "Aion Labs", baseUrl: "https://example.invalid/v1", envNames: ["AION", "AION_LABS", "AIONLABS"],
    signUpUrl: null, docsUrl: null, priority: 130, listsModels: true, needsBaseUrl: true,
    note: "No public address confirmed: add the base URL before switching it on.", models: [],
  },
  {
    id: "bai", name: "B.AI", baseUrl: "https://example.invalid/v1", envNames: ["BAI", "B_AI"],
    signUpUrl: null, docsUrl: null, priority: 135, listsModels: true, needsBaseUrl: true,
    note: "No public address confirmed: add the base URL before switching it on.", models: [],
  },
];

export const catalogueEntry = (id: string | null | undefined): CatalogueEntry | null => CATALOGUE.find((c) => c.id === id) ?? null;

/** The catalogue entry whose address matches a base URL (for providers added by hand). */
export function catalogueForBaseUrl(baseUrl: string): CatalogueEntry | null {
  const host = (u: string) => { try { return new URL(u.replace("{account}", "x")).host; } catch { return ""; } };
  const h = host(baseUrl);
  return CATALOGUE.find((c) => !c.needsBaseUrl && (host(c.baseUrl) === h || (c.alternateBaseUrls ?? []).some((a) => host(a) === h))) ?? null;
}

/**
 * Map one .env name to a catalogue provider: GROQ_KEY, GROQ_API_KEY, GROQ_KEY_2 and
 * GROQ_API_KEY2 all name Groq. Returns null for names that are not provider keys.
 */
export function providerForEnvName(name: string): CatalogueEntry | null {
  const stem = name.toUpperCase().replace(/[^A-Z0-9_]/g, "")
    .replace(/_?\d+$/, "")
    .replace(/_(API_KEY|APIKEY|KEY|TOKEN|API_TOKEN|SECRET)$/, "")
    .replace(/_?\d+$/, "");
  return CATALOGUE.find((c) => c.envNames.includes(stem) || c.id.toUpperCase() === stem) ?? null;
}

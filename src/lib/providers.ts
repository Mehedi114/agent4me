export interface ProviderDef {
  id: string;
  label: string;
  /** short description shown on the Providers page */
  blurb: string;
  /** brand-ish accent color for the card */
  color: string;
  /** default API base URL (OpenAI-compatible unless noted) */
  baseUrl: string;
  /** models offered in the picker (users can also type a custom model id) */
  models: string[];
  /** does not need an API key (demo / local) */
  keyless?: boolean;
  /** auth style understood by our LLM layer */
  auth: "bearer" | "x-api-key" | "x-goog-api-key" | "none";
  /** extra headers (anthropic-version etc.) */
  headers?: Record<string, string>;
  /** native Anthropic Messages API instead of OpenAI-compatible */
  native?: "anthropic";
  /** fetch the provider's live /models catalog instead of only the static list */
  dynamicModels?: boolean;
  /** false for API-key-only integrations that are tools, not chat models */
  chat?: boolean;
  /** public model discovery only; never accept or use a unified router key */
  discoveryOnly?: boolean;
  /** format shown in the key input placeholder */
  keyFormat?: string;
  /** where to get a key */
  keyUrl?: string;
}

export const PROVIDERS: ProviderDef[] = [
  {
    id: "demo",
    label: "Demo (offline)",
    blurb: "Built-in simulated model — try the chatbot without any API key.",
    color: "#22d3ee",
    baseUrl: "",
    models: ["demo-fast", "demo-smart"],
    keyless: true,
    auth: "none",
  },
  {
    id: "openai",
    label: "OpenAI",
    blurb: "GPT-4o, GPT-4.1 and o-series reasoning models.",
    color: "#10a37f",
    baseUrl: "https://api.openai.com/v1",
    models: ["gpt-4o", "gpt-4o-mini", "gpt-4.1", "gpt-4.1-mini", "o4-mini", "o3-mini"],
    auth: "bearer",
    keyFormat: "sk-…",
    keyUrl: "https://platform.openai.com/api-keys",
  },
  {
    id: "anthropic",
    label: "Anthropic",
    blurb: "Claude Sonnet, Opus and Haiku — strong at coding & agents.",
    color: "#d97757",
    baseUrl: "https://api.anthropic.com/v1",
    models: ["claude-sonnet-4-5", "claude-opus-4-1", "claude-haiku-4-5"],
    auth: "x-api-key",
    headers: { "anthropic-version": "2023-06-01" },
    native: "anthropic",
    keyFormat: "sk-ant-…",
    keyUrl: "https://console.anthropic.com/settings/keys",
  },
  {
    id: "google",
    label: "Google Gemini",
    blurb: "Gemini 3.x Flash — free tier via AI Studio (OpenAI-compatible).",
    color: "#4285f4",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
    models: ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.1-flash-lite"],
    auth: "bearer",
    keyFormat: "AIza…",
    keyUrl: "https://aistudio.google.com/apikey",
  },
  {
    id: "groq",
    label: "Groq",
    blurb: "Blazing-fast LPU inference for open models.",
    color: "#f55036",
    baseUrl: "https://api.groq.com/openai/v1",
    models: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "qwen/qwen3-32b"],
    auth: "bearer",
    keyFormat: "gsk_…",
    keyUrl: "https://console.groq.com/keys",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    blurb: "One key for hundreds of models across every vendor.",
    color: "#6467f2",
    baseUrl: "https://openrouter.ai/api/v1",
    dynamicModels: true,
    models: ["openai/gpt-4o", "anthropic/claude-sonnet-4.5", "google/gemini-2.5-pro", "deepseek/deepseek-chat"],
    auth: "bearer",
    keyFormat: "sk-or-…",
    keyUrl: "https://openrouter.ai/keys",
  },
  {
    id: "arena",
    label: "Arena",
    blurb: "One Arena key for Claude, GPT, Gemini, DeepSeek, Qwen and Kimi models (api.arena.ai).",
    color: "#7c3aed",
    baseUrl: "https://api.arena.ai/v1",
    dynamicModels: true,
    models: ["arena-auto"],
    auth: "bearer",
    keyFormat: "Arena API key",
    keyUrl: "https://platform.arena.ai/dashboard/keys",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    blurb: "Cheap, capable chat & reasoner models.",
    color: "#4d6bfe",
    baseUrl: "https://api.deepseek.com/v1",
    models: ["deepseek-chat", "deepseek-reasoner"],
    auth: "bearer",
    keyFormat: "sk-…",
    keyUrl: "https://platform.deepseek.com/api_keys",
  },
  {
    id: "mistral",
    label: "Mistral",
    blurb: "European frontier models & code models.",
    color: "#ff7000",
    baseUrl: "https://api.mistral.ai/v1",
    models: ["mistral-large-latest", "mistral-small-latest", "codestral-latest"],
    auth: "bearer",
    keyFormat: "…",
    keyUrl: "https://console.mistral.ai/api-keys",
  },
  {
    id: "xai",
    label: "xAI Grok",
    blurb: "Grok models with real-time knowledge.",
    color: "#a1a1aa",
    baseUrl: "https://api.x.ai/v1",
    models: ["grok-4", "grok-3-mini"],
    auth: "bearer",
    keyFormat: "xai-…",
    keyUrl: "https://console.x.ai",
  },
  {
    id: "freellmapi",
    label: "FreeLLMAPI catalog",
    blurb: "Public monthly model discovery only. Add keys from the real model providers for chat.",
    color: "#10b981",
    baseUrl: "https://api.freellmapi.co/v1",
    dynamicModels: true,
    models: [],
    chat: false,
    discoveryOnly: true,
    auth: "none",
    keyFormat: "not required for discovery",
  },
  {
    id: "ollama",
    label: "Ollama (local)",
    blurb: "Run open models on your own PC — free & private.",
    color: "#9ca3af",
    baseUrl: "http://localhost:11434/v1",
    models: ["llama3.2", "qwen2.5-coder", "mistral"],
    keyless: true,
    auth: "none",
    keyFormat: "not required",
  },
  // Tool-only integrations. They have keys in the admin panel but never appear
  // as chat models in the model picker.
  {
    id: "pollinations",
    label: "Pollinations (images)",
    blurb: "Free/keyed image generation through FLUX and other models.",
    color: "#ec4899",
    baseUrl: "https://gen.pollinations.ai/v1",
    models: [],
    chat: false,
    auth: "bearer",
    keyFormat: "sk-…",
    keyUrl: "https://enter.pollinations.ai",
  },
  {
    id: "tavily",
    label: "Tavily Search",
    blurb: "Real-time web search, extraction and research for agents.",
    color: "#f97316",
    baseUrl: "https://api.tavily.com",
    models: [],
    chat: false,
    auth: "bearer",
    keyFormat: "tvly-…",
    keyUrl: "https://app.tavily.com",
  },
  {
    id: "apify",
    label: "Apify Actors",
    blurb: "Run Apify Actors and read their datasets from the agent.",
    color: "#8b5cf6",
    baseUrl: "https://api.apify.com/v2",
    models: [],
    chat: false,
    auth: "bearer",
    keyFormat: "apify_api_…",
    keyUrl: "https://console.apify.com/settings/integrations",
  },
  {
    id: "github",
    label: "GitHub API",
    blurb: "Search repositories, issues and code with an optional GitHub token.",
    color: "#24292f",
    baseUrl: "https://api.github.com",
    models: [],
    chat: false,
    auth: "bearer",
    keyFormat: "github_pat_… / ghp_…",
    keyUrl: "https://github.com/settings/tokens",
  },
  {
    id: "newsapi",
    label: "NewsAPI",
    blurb: "Search current news articles with a NewsAPI key.",
    color: "#0ea5e9",
    baseUrl: "https://newsapi.org/v2",
    models: [],
    chat: false,
    auth: "x-api-key",
    keyFormat: "newsapi key",
    keyUrl: "https://newsapi.org/account",
  },
];

export const PROVIDER_MAP: Record<string, ProviderDef> = Object.fromEntries(
  PROVIDERS.map((p) => [p.id, p])
);

export const ALL_MODELS: { provider: string; model: string }[] = PROVIDERS.flatMap((p) =>
  p.models.map((m) => ({ provider: p.id, model: m }))
);

/** Resolve which provider owns a model id (explicit provider wins). */
export function resolveProvider(model: string, explicit?: string): ProviderDef {
  if (explicit && PROVIDER_MAP[explicit]) return PROVIDER_MAP[explicit];
  const m = model.toLowerCase();
  if (m.startsWith("demo")) return PROVIDER_MAP.demo;
  if (m === "auto" || m.startsWith("auto:") || m.startsWith("freellmapi/"))
    return PROVIDER_MAP.freellmapi;
  if (m === "arena-auto" || m.startsWith("arena/") || m.startsWith("arena-"))
    return PROVIDER_MAP.arena;
  if (m.includes("claude")) return PROVIDER_MAP.anthropic;
  if (m.includes("gemini")) return PROVIDER_MAP.google;
  if (m.includes("deepseek")) return PROVIDER_MAP.deepseek;
  if (m.includes("grok")) return PROVIDER_MAP.xai;
  if (m.includes("mistral") || m.includes("codestral") || m.includes("mixtral"))
    return PROVIDER_MAP.mistral;
  if (m.includes("llama") || m.startsWith("qwen") || m.includes("gemma"))
    return PROVIDER_MAP.groq;
  if (m.startsWith("openai/") || m.startsWith("anthropic/") || m.startsWith("google/"))
    return PROVIDER_MAP.openrouter;
  if (m.startsWith("gpt-") || m.startsWith("o1") || m.startsWith("o3") || m.startsWith("o4"))
    return PROVIDER_MAP.openai;
  return PROVIDER_MAP.openai;
}

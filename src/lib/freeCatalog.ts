import { PROVIDER_MAP } from "./providers";

export interface FreeCatalogEntry {
  modelId: string;
  displayName: string;
  platform: string;
  platformName: string;
  /** Direct provider id when Agent4Me can call that provider with its own key. */
  provider: string | null;
  keyUrl?: string;
  supportsTools?: boolean;
  supportsVision?: boolean;
}

export interface FreeCatalogResult {
  entries: FreeCatalogEntry[];
  version?: string;
  generatedAt?: string;
  error?: string;
}

const PLATFORM_PROVIDER: Record<string, string> = {
  google: "google",
  groq: "groq",
  openrouter: "openrouter",
  mistral: "mistral",
  deepseek: "deepseek",
  xai: "xai",
  openai: "openai",
  anthropic: "anthropic",
};

let cache: { at: number; result: FreeCatalogResult } | null = null;
const CACHE_MS = 15 * 60 * 1000;

/**
 * Read-only public catalog discovery. No FreeLLMAPI unified key is sent or
 * required. The catalog supplies platform + provider-native modelId; keys are
 * collected separately from each real provider.
 */
export async function getFreeCatalog(force = false): Promise<FreeCatalogResult> {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.result;
  const url = process.env.FREECATALOG_URL || "https://api.freellmapi.co/v1/latest";
  try {
    const res = await fetch(url, {
      headers: { accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`catalog HTTP ${res.status}`);
    const raw = await res.json();
    const platformNames = new Map<string, string>(
      (Array.isArray(raw?.platforms) ? raw.platforms : []).map((p: any) => [String(p.id), String(p.name || p.id)])
    );
    const rows = Array.isArray(raw?.models) ? raw.models : [];
    const entries: FreeCatalogEntry[] = rows
      .filter(
        (row: any) =>
          row?.enabled !== false && row?.enabled !== 0 && (!row?.modality || row.modality === "text")
      )
      .map((row: any): FreeCatalogEntry | null => {
        const modelId = String(row?.modelId || row?.id || "").trim();
        if (!modelId) return null;
        const platform = String(row?.platform || "unknown");
        const provider = PLATFORM_PROVIDER[platform] || null;
        return {
          modelId,
          displayName: String(row?.displayName || modelId),
          platform,
          platformName: platformNames.get(platform) || platform,
          provider,
          keyUrl: provider ? PROVIDER_MAP[provider]?.keyUrl : undefined,
          supportsTools: Boolean(row?.supportsTools),
          supportsVision: Boolean(row?.supportsVision),
        };
      })
      .filter((entry: FreeCatalogEntry | null): entry is FreeCatalogEntry => Boolean(entry));
    const result: FreeCatalogResult = {
      entries,
      version: raw?.version ? String(raw.version) : undefined,
      generatedAt: raw?.generatedAt ? String(raw.generatedAt) : undefined,
    };
    cache = { at: Date.now(), result };
    return result;
  } catch (e: any) {
    return { entries: [], error: e?.message ?? "Could not load the public model catalog" };
  }
}

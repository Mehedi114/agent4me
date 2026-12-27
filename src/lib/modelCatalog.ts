import { PROVIDER_MAP } from "./providers";
import { getFreeCatalog, type FreeCatalogEntry } from "./freeCatalog";
import { resolveProviderCredentials } from "./serverKeys";

export interface DynamicCatalogResult {
  models: string[];
  entries?: FreeCatalogEntry[];
  version?: string;
  generatedAt?: string;
  error?: string;
}

function modelId(item: any): string | null {
  if (typeof item === "string") return item.trim() || null;
  const id = item?.id ?? item?.name ?? item?.model;
  return typeof id === "string" && id.trim() ? id.trim() : null;
}

function isKnownPaidOpenRouterModel(item: any): boolean {
  const pricing = item?.pricing;
  if (!pricing || typeof pricing !== "object") return false;
  const prompt = pricing.prompt ?? pricing.input;
  const completion = pricing.completion ?? pricing.output;
  // OpenRouter uses string prices. Unknown pricing is left visible rather than
  // hiding a potentially free model; known non-zero prices are filtered out.
  return [prompt, completion].some((v) => v !== undefined && Number(v) > 0);
}

/** Fetch a live OpenAI-compatible model catalog without exposing credentials. */
export async function getDynamicModels(
  providerId: string,
  opts: { available?: boolean; freeOnly?: boolean } = {}
): Promise<DynamicCatalogResult> {
  const def = PROVIDER_MAP[providerId];
  if (!def) return { models: [], error: `Unknown provider: ${providerId}` };

  // FreeLLMAPI is a read-only public catalog, not a chat/key provider. Its
  // monthly public feed needs no Authorization header or unified API key.
  if (providerId === "freellmapi" && def.discoveryOnly) {
    const catalog = await getFreeCatalog();
    return {
      models: [...new Set(catalog.entries.map((entry) => entry.modelId))],
      entries: catalog.entries,
      version: catalog.version,
      generatedAt: catalog.generatedAt,
      error: catalog.error,
    };
  }
  if (!def.dynamicModels) return { models: def.models };

  const credentials = await resolveProviderCredentials(providerId);
  if (!def.keyless && !credentials.key) {
    return {
      models: def.models,
      error: `Add the ${def.label} key in the admin panel to load its live models.`,
    };
  }

  const base = (credentials.baseUrl || def.baseUrl).replace(/\/+$/, "");
  const candidates = [base];
  let lastError = "";
  for (const candidate of candidates) {
    const url = new URL(`${candidate}/models`);
    try {
      const headers: Record<string, string> = { accept: "application/json" };
      if (credentials.key && def.auth === "bearer") headers.authorization = `Bearer ${credentials.key}`;
      if (credentials.key && def.auth === "x-api-key") headers["x-api-key"] = credentials.key;
      if (credentials.key && def.auth === "x-goog-api-key") headers["x-goog-api-key"] = credentials.key;
      const res = await fetch(url, {
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        lastError = `${def.label} models endpoint returned HTTP ${res.status}`;
        continue;
      }
      const raw = await res.json();
      const rows = Array.isArray(raw) ? raw : raw?.data ?? raw?.models ?? [];
      const dynamic = (Array.isArray(rows) ? rows : [])
        .filter((row) => !(providerId === "openrouter" && opts.freeOnly && isKnownPaidOpenRouterModel(row)))
        .map(modelId)
        .filter((id): id is string => Boolean(id));
      const models = [...new Set([...def.models, ...dynamic])];
      return { models };
    } catch (e: any) {
      lastError = e?.message ?? `Could not load ${def.label} models`;
    }
  }
  return { models: def.models, error: lastError || `Could not load ${def.label} models` };
}

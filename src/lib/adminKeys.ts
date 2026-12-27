/**
 * External admin panel (separate repo, e.g. Cloudflare Worker/Pages + KV/D1).
 *
 * Contract:
 *   GET  {ADMIN_API_URL}/api/keys
 *   Headers: x-admin-key: {ADMIN_API_KEY}   (optional but recommended)
 *   Response: { "providers": { "openai": { "key": "sk-…", "baseUrl": "optional" }, … } }
 *             (a flat map of provider → string key is also accepted)
 *
 * The dashboard asks this endpoint for keys whenever nothing is stored locally.
 */
const CACHE_MS = 5 * 60 * 1000;
let cache: { at: number; data: AdminKeys | null } = { at: 0, data: null };

export type AdminKeys = Record<string, { key?: string; baseUrl?: string } | string>;

function normalize(raw: any): AdminKeys | null {
  if (!raw || typeof raw !== "object") return null;
  const src = raw.providers && typeof raw.providers === "object" ? raw.providers : raw;
  const out: AdminKeys = {};
  for (const [provider, val] of Object.entries(src)) {
    // FreeLLMAPI is discovery-only; never import a legacy unified key.
    if (provider === "freellmapi") continue;
    if (typeof val === "string") out[provider] = { key: val };
    else if (val && typeof val === "object") out[provider] = val as { key?: string; baseUrl?: string };
  }
  return Object.keys(out).length ? out : null;
}

export function adminConfigured(): boolean {
  return Boolean(process.env.ADMIN_API_URL);
}

/** Fetch (and cache) the key map from the admin panel. null = not configured / unreachable.
 *  Pass force=true to bypass the cache (used right after a key miss, so a key
 *  freshly pasted into the admin panel works without a 5-minute wait). */
export async function adminKeys(force = false): Promise<AdminKeys | null> {
  const base = process.env.ADMIN_API_URL;
  if (!base) return null;
  if (!force && cache.data && Date.now() - cache.at < CACHE_MS) return cache.data;

  try {
    const res = await fetch(`${base.replace(/\/$/, "")}/api/keys`, {
      headers: {
        accept: "application/json",
        ...(process.env.ADMIN_API_KEY ? { "x-admin-key": process.env.ADMIN_API_KEY } : {}),
      },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`admin panel responded ${res.status}`);
    const data = normalize(await res.json());
    if (data) {
      cache = { at: Date.now(), data };
      return data;
    }
    return cache.data;
  } catch {
    // serve stale cache if we have one, else null
    return cache.data;
  }
}

/** Resolve an API key for a provider: local store wins, then the admin panel. */
export function entryFrom(map: AdminKeys | null, provider: string): { key?: string; baseUrl?: string } | null {
  if (!map) return null;
  const v = map[provider];
  if (!v) return null;
  return typeof v === "string" ? { key: v } : v;
}

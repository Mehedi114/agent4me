/**
 * Last-resort key source: plain environment variables.
 * Lets a deployed instance (e.g. Vercel) run with API keys configured in the
 * host's dashboard — no admin panel required.
 *
 * Convention: provider id uppercased + _API_KEY
 *   openai     → OPENAI_API_KEY
 *   anthropic  → ANTHROPIC_API_KEY
 *   arena      → ARENA_API_KEY (LLM_API_KEY also accepted — the name used
 *                when the Arena key was first added to Vercel)
 *   FreeLLMAPI is discovery-only and deliberately has no environment key.
 * Optional base-URL override: <ID>_API_BASE_URL
 */
export function envEntry(providerId: string): { key?: string; baseUrl?: string } | null {
  if (providerId === "freellmapi") return null;
  const id = providerId.toUpperCase().replace(/-/g, "_");
  // Tolerated aliases: <ID>_API (e.g. GROQ_API) and GEMINI_API_KEY for google
  const key =
    process.env[`${id}_API_KEY`] ||
    process.env[`${id}_API`] ||
    (id === "ARENA" ? process.env.LLM_API_KEY : undefined) ||
    (id === "GOOGLE" ? process.env.GEMINI_API_KEY : undefined) ||
    (id === "GITHUB" ? process.env.GITHUB_TOKEN : undefined);
  if (!key) return null;
  const baseUrl =
    process.env[`${id}_API_BASE_URL`] ||
    (id === "ARENA" ? process.env.LLM_API_BASE_URL : undefined) ||
    undefined;
  return { key, baseUrl };
}

/** True when at least one provider key is available via environment. */
export function anyEnvKey(providerIds: string[]): boolean {
  return providerIds.some((id) => envEntry(id)?.key);
}

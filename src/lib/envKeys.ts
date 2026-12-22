/**
 * Last-resort key source: plain environment variables.
 * Lets a deployed instance (e.g. Vercel) run with API keys configured in the
 * host's dashboard — no admin panel required.
 *
 * Convention: provider id uppercased + _API_KEY
 *   openai     → OPENAI_API_KEY
 *   anthropic  → ANTHROPIC_API_KEY
 *   freellmapi → FREELLMAPI_API_KEY
 * Optional base-URL override: <ID>_API_BASE_URL
 */
export function envEntry(providerId: string): { key?: string; baseUrl?: string } | null {
  const id = providerId.toUpperCase().replace(/-/g, "_");
  // GEMINI_API_KEY is a common alias for the google provider
  const key =
    process.env[`${id}_API_KEY`] || (id === "GOOGLE" ? process.env.GEMINI_API_KEY : undefined);
  if (!key) return null;
  const baseUrl = process.env[`${id}_API_BASE_URL`] || undefined;
  return { key, baseUrl };
}

/** True when at least one provider key is available via environment. */
export function anyEnvKey(providerIds: string[]): boolean {
  return providerIds.some((id) => envEntry(id)?.key);
}

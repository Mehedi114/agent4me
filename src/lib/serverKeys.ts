import { decrypt } from "./crypto";
import { adminKeys, entryFrom } from "./adminKeys";
import { envEntry } from "./envKeys";
import { listProviders } from "./store";

export interface ProviderCredentials {
  key: string;
  baseUrl?: string;
  source: "local" | "admin" | "env" | "none";
}

/**
 * Resolve a provider credential on the server only. Never return this object
 * to a browser: it contains the decrypted secret.
 */
export async function resolveProviderCredentials(providerId: string): Promise<ProviderCredentials> {
  // FreeLLMAPI is discovery-only. Even an old local/admin/env value must not
  // be used as a unified router credential; use the real provider instead.
  if (providerId === "freellmapi") return { key: "", source: "none" };

  const local = listProviders().find((p) => p.provider === providerId && p.enabled);
  if (local) {
    return {
      key: local.apiKeyEnc ? decrypt(local.apiKeyEnc) : "",
      baseUrl: local.baseUrl || undefined,
      source: "local",
    };
  }

  let admin = entryFrom(await adminKeys(), providerId);
  if (!admin?.key) admin = entryFrom(await adminKeys(true), providerId) || admin;
  const env = envEntry(providerId);
  const entry = admin?.key ? admin : env;
  const envId = providerId.toUpperCase().replace(/-/g, "_");
  const baseUrl =
    admin?.baseUrl ||
    env?.baseUrl ||
    process.env[`${envId}_API_BASE_URL`] ||
    undefined;

  if (entry?.key) {
    return { key: entry.key, baseUrl, source: admin?.key ? "admin" : "env" };
  }
  return { key: "", baseUrl, source: "none" };
}

/** Authorization header for the provider auth styles used by the tools. */
export function bearerHeaders(key: string): Record<string, string> {
  return key ? { authorization: `Bearer ${key}` } : {};
}

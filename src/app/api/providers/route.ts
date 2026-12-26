import { NextResponse } from "next/server";
import { PROVIDERS, PROVIDER_MAP } from "@/lib/providers";
import { decrypt, encrypt, maskKey } from "@/lib/crypto";
import { deleteProvider, listProviders, saveProvider, uid } from "@/lib/store";
import { adminKeys, entryFrom } from "@/lib/adminKeys";
import { anyEnvKey, envEntry } from "@/lib/envKeys";
import type { ProviderKeyRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Never expose stored keys — only masked hints. */
function publicView(p: ProviderKeyRecord) {
  const def = PROVIDER_MAP[p.provider];
  return {
    id: p.id,
    provider: p.provider,
    label: def?.label ?? p.provider,
    hint: p.hint,
    baseUrl: p.baseUrl || def?.baseUrl || "",
    enabled: p.enabled,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    keyless: def?.keyless ?? false,
  };
}

export async function GET() {
  const records = listProviders();
  const admin = await adminKeys();
  const envKeys = anyEnvKey(PROVIDERS.map((d) => d.id));
  return NextResponse.json({
    keySource: records.length ? "local" : admin ? "admin" : envKeys ? "env" : null,
    providers: PROVIDERS.map((def) => {
      const rec = records.find((r) => r.provider === def.id);
      const fromAdmin = entryFrom(admin, def.id);
      const adminHas = Boolean(fromAdmin?.key);
      const fromEnv = envEntry(def.id);
      const envHas = Boolean(fromEnv?.key);
      return {
        id: def.id,
        label: def.label,
        blurb: def.blurb,
        color: def.color,
        baseUrl: def.baseUrl,
        models: def.models,
        keyless: def.keyless ?? false,
        chat: def.chat !== false,
        dynamicModels: Boolean(def.dynamicModels),
        keyFormat: def.keyFormat ?? "",
        keyUrl: def.keyUrl ?? "",
        configured: Boolean(rec) || adminHas || envHas,
        enabled: rec?.enabled ?? (adminHas || envHas),
        hint: rec?.hint ?? (adminHas ? "admin panel" : envHas ? "env" : ""),
        recordId: rec?.id ?? null,
        customBaseUrl: rec?.baseUrl ?? fromAdmin?.baseUrl ?? fromEnv?.baseUrl ?? "",
      };
    }),
    saved: records.map(publicView),
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const providerId = String(body.provider ?? "");
    const apiKey = String(body.apiKey ?? "");
    const baseUrl = body.baseUrl ? String(body.baseUrl).trim() : undefined;
    const enabled = body.enabled !== false;

    const def = PROVIDER_MAP[providerId];
    if (!def) return NextResponse.json({ error: `Unknown provider "${providerId}"` }, { status: 400 });
    if (!def.keyless && !apiKey.trim())
      return NextResponse.json({ error: "API key is required" }, { status: 400 });

    const now = new Date().toISOString();
    const existing = listProviders().find((p) => p.provider === providerId);
    const key = apiKey.trim() || existing?.apiKeyEnc || "";

    const rec: ProviderKeyRecord = {
      id: existing?.id ?? uid(),
      provider: providerId,
      apiKeyEnc: def.keyless && !key ? "" : encrypt(key),
      hint: def.keyless && !key ? "not required" : maskKey(apiKey.trim() || decrypt(existing?.apiKeyEnc ?? "")),
      baseUrl: baseUrl && baseUrl !== def.baseUrl ? baseUrl : existing?.baseUrl,
      enabled,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    saveProvider(rec);
    return NextResponse.json({ ok: true, provider: publicView(rec) });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "Failed to save provider" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const url = new URL(req.url);
    const id = url.searchParams.get("id");
    const provider = url.searchParams.get("provider");
    const records = listProviders();
    const target = id
      ? records.find((r) => r.id === id)
      : provider
        ? records.find((r) => r.provider === provider)
        : undefined;
    if (!target) return NextResponse.json({ error: "Not found" }, { status: 404 });
    deleteProvider(target.id);
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "Delete failed" }, { status: 500 });
  }
}

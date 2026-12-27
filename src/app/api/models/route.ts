import { NextResponse } from "next/server";
import { PROVIDER_MAP } from "@/lib/providers";
import { getDynamicModels } from "@/lib/modelCatalog";

export const dynamic = "force-dynamic";

/** Live model catalogs for the picker. Keys stay on the server. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const provider = url.searchParams.get("provider") || "freellmapi";
  const def = PROVIDER_MAP[provider];
  if (!def) return NextResponse.json({ error: `Unknown provider: ${provider}` }, { status: 400 });
  if (def.chat === false && !def.discoveryOnly) {
    return NextResponse.json({ error: `${def.label} is a tool integration, not a chat provider` }, { status: 400 });
  }
  try {
    const result = await getDynamicModels(provider, {
      available: url.searchParams.get("available") !== "false",
      freeOnly: url.searchParams.get("free") === "true",
    });
    return NextResponse.json(
      {
        provider,
        models: result.models,
        entries: result.entries,
        version: result.version,
        generatedAt: result.generatedAt,
        discoveryOnly: Boolean(def.discoveryOnly),
        error: result.error,
        dynamic: Boolean(def.dynamicModels),
      },
      { headers: { "cache-control": "no-store" } }
    );
  } catch (e: any) {
    return NextResponse.json(
      { provider, models: def.models, error: e?.message ?? "Could not load models", dynamic: Boolean(def.dynamicModels) },
      { status: 200, headers: { "cache-control": "no-store" } }
    );
  }
}

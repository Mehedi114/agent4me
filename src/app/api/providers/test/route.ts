import { NextResponse } from "next/server";
import { PROVIDER_MAP } from "@/lib/providers";
import { decrypt } from "@/lib/crypto";
import { listProviders } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const { provider: providerId } = await req.json();
    const def = PROVIDER_MAP[String(providerId)];
    if (!def) return NextResponse.json({ ok: false, message: "Unknown provider" }, { status: 400 });

    if (def.id === "demo") {
      return NextResponse.json({ ok: true, message: "Demo model is always ready ✅" });
    }

    const rec = listProviders().find((p) => p.provider === def.id);
    if (!rec || (!def.keyless && !rec.apiKeyEnc))
      return NextResponse.json({ ok: false, message: `No API key saved for ${def.label}` });

    const apiKey = rec.apiKeyEnc ? decrypt(rec.apiKeyEnc) : "ollama";
    const base = (rec.baseUrl || def.baseUrl).replace(/\/$/, "");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const headers: Record<string, string> = {};
      if (apiKey && def.auth === "bearer") headers.authorization = `Bearer ${apiKey}`;
      if (apiKey && def.auth === "x-api-key") headers["x-api-key"] = apiKey;
      if (apiKey && def.auth === "x-goog-api-key") headers["x-goog-api-key"] = apiKey;
      if (def.headers) Object.assign(headers, def.headers);

      const res = await fetch(`${base}/models`, { headers, signal: controller.signal });
      const text = await res.text().catch(() => "");
      if (!res.ok) {
        let detail = text.slice(0, 200);
        try {
          const j = JSON.parse(text);
          detail = j.error?.message ?? j.message ?? detail;
        } catch {
          /* raw */
        }
        const msg =
          res.status === 401 || res.status === 403
            ? `❌ Invalid API key for ${def.label}`
            : `❌ ${def.label} responded ${res.status}: ${detail}`;
        return NextResponse.json({ ok: false, message: msg });
      }
      let count = 0;
      try {
        count = JSON.parse(text)?.data?.length ?? 0;
      } catch {
        /* ignore */
      }
      return NextResponse.json({
        ok: true,
        message: `✅ ${def.label} connected${count ? ` — ${count} models available` : ""}`,
      });
    } catch (e: any) {
      const aborted = e?.name === "AbortError";
      return NextResponse.json({
        ok: false,
        message: aborted
          ? `⏱️ ${def.label} timed out — check the base URL / network`
          : `⚠️ Could not reach ${def.label}: ${e?.message ?? e}`,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch (e: any) {
    return NextResponse.json({ ok: false, message: e?.message ?? "Test failed" }, { status: 500 });
  }
}

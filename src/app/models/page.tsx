"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "@/components/Toast";
import { IconCheck, IconModels, IconTrash } from "@/components/icons";

interface ProviderCard {
  id: string;
  label: string;
  blurb: string;
  color: string;
  models: string[];
  keyless: boolean;
  chat: boolean;
  dynamicModels: boolean;
  discoveryOnly: boolean;
  configured: boolean;
  enabled: boolean;
  hint: string;
  keyFormat: string;
  keyUrl: string;
  customBaseUrl: string;
}

interface CatalogEntry {
  modelId: string;
  displayName: string;
  platform: string;
  platformName: string;
  provider: string | null;
  keyUrl?: string;
}

export default function ModelsPage() {
  const [providers, setProviders] = useState<ProviderCard[]>([]);
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [catalogError, setCatalogError] = useState("");
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [baseUrls, setBaseUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/providers", { cache: "no-store" });
      const j = await r.json();
      setProviders(Array.isArray(j.providers) ? j.providers : []);
      setBaseUrls(
        Object.fromEntries((j.providers ?? []).map((p: ProviderCard) => [p.id, p.customBaseUrl || ""]))
      );
    } catch {
      toast("Could not load providers", "error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    let alive = true;
    fetch("/api/models?provider=freellmapi", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return;
        setCatalog(Array.isArray(j.entries) ? j.entries : []);
        setCatalogError(j.error || "");
      })
      .catch(() => {
        if (alive) setCatalogError("Public catalog is unavailable");
      })
      .finally(() => {
        if (alive) setCatalogLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const save = async (id: string) => {
    setBusy(id);
    try {
      const r = await fetch("/api/providers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider: id,
          apiKey: keys[id] || "",
          baseUrl: baseUrls[id]?.trim() || undefined,
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Save failed");
      setKeys((prev) => ({ ...prev, [id]: "" }));
      toast(`${providers.find((p) => p.id === id)?.label || id} saved ✅`, "ok");
      await load();
    } catch (e: any) {
      toast(e?.message || "Save failed", "error");
    } finally {
      setBusy(null);
    }
  };

  const remove = async (id: string) => {
    if (!confirm(`Remove the locally saved ${id} key?`)) return;
    setBusy(id);
    try {
      const r = await fetch(`/api/providers?provider=${encodeURIComponent(id)}`, { method: "DELETE" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Remove failed");
      toast("Local key removed", "ok");
      await load();
    } catch (e: any) {
      toast(e?.message || "Remove failed", "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="page-shell max-w-6xl mx-auto px-4 md:px-8 py-6 md:py-9 animate-fadeUp">
      <div className="page-heading mb-6">
        <h1 className="page-title font-extrabold tracking-tight flex items-center gap-2.5">
          <IconModels size={26} style={{ color: "var(--accent)" }} /> Models & APIs
        </h1>
        <p className="page-subtitle muted">
          Add provider keys here or in the admin panel. Keys are encrypted and only masked hints are shown.
        </p>
      </div>

      {loading ? (
        <div className="grid md:grid-cols-2 gap-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-52" />)}</div>
      ) : (
        <div className="provider-grid grid md:grid-cols-2 gap-4">
          {providers.map((p) => (
            <section key={p.id} className="card card-hover provider-card p-5 flex flex-col gap-3">
              <div className="flex items-start gap-3">
                <span
                  className="provider-avatar w-10 h-10 rounded-xl grid place-items-center text-white font-black shrink-0"
                  style={{ background: p.color }}
                >
                  {p.label.slice(0, 1)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-bold">{p.label}</h2>
                    {p.discoveryOnly ? (
                      <span className="chip !py-0.5">discovery only</span>
                    ) : p.configured ? (
                      <span className="chip chip-ok !py-0.5"><IconCheck size={11} /> {p.hint || "saved"}</span>
                    ) : p.keyless ? (
                      <span className="chip chip-ok !py-0.5">no key needed</span>
                    ) : (
                      <span className="chip !py-0.5">key needed</span>
                    )}
                    {!p.chat && !p.discoveryOnly && <span className="chip !py-0.5">tool API</span>}
                  </div>
                  <p className="text-xs muted mt-1 leading-relaxed">{p.blurb}</p>
                </div>
              </div>

              <div className="text-[11px] muted">
                {p.discoveryOnly
                  ? "Public monthly catalog only — no FreeLLMAPI key. Use each real provider's key for chat."
                  : p.dynamicModels
                    ? "Live model catalog loads in the chat model picker."
                    : p.models.length
                      ? `${p.models.length} built-in model${p.models.length === 1 ? "" : "s"} + custom IDs.`
                      : "API key for the connected tool."}
              </div>

              {!p.discoveryOnly && (
                <>
              <input
                type="password"
                className="input font-mono text-sm"
                placeholder={p.configured ? "New key (leave blank to keep current)" : p.keyFormat || "API key"}
                value={keys[p.id] || ""}
                onChange={(e) => setKeys((prev) => ({ ...prev, [p.id]: e.target.value }))}
                autoComplete="off"
              />
              <input
                className="input text-xs font-mono"
                placeholder="Base URL override (optional)"
                value={baseUrls[p.id] || ""}
                onChange={(e) => setBaseUrls((prev) => ({ ...prev, [p.id]: e.target.value }))}
              />

              <div className="flex flex-wrap items-center gap-2 mt-auto">
                <button className="btn btn-primary btn-sm" onClick={() => save(p.id)} disabled={busy === p.id}>
                  {busy === p.id ? "Saving…" : p.configured ? "Update key" : "Save key"}
                </button>
                {p.keyUrl && (
                  <a href={p.keyUrl} target="_blank" rel="noopener noreferrer" className="btn btn-sm">
                    Get key ↗
                  </a>
                )}
                {p.configured && (
                  <button className="btn btn-sm btn-danger ml-auto" onClick={() => remove(p.id)} disabled={busy === p.id}>
                    <IconTrash size={13} /> Remove local
                  </button>
                )}
              </div>
                </>
              )}
              {p.discoveryOnly && (
                <div className="flex flex-col gap-2">
                  <div className="text-xs muted">
                    {catalogLoading
                      ? "Loading public catalog…"
                      : catalogError
                        ? catalogError
                        : `${catalog.length} models discovered`}
                  </div>
                  <div className="catalog-list max-h-64 overflow-y-auto scroll-thin flex flex-col gap-1 pr-1">
                    {catalog.map((entry) => (
                      <div key={`${entry.platform}:${entry.modelId}`} className="catalog-entry text-xs rounded-lg bg-surface2 px-2 py-1.5">
                        <div className="font-semibold">{entry.displayName || entry.modelId}</div>
                        <div className="muted flex items-center justify-between gap-2">
                          <span className="truncate">{entry.platformName} · {entry.modelId}</span>
                          {entry.keyUrl ? (
                            <a href={entry.keyUrl} target="_blank" rel="noopener noreferrer" className="link shrink-0">
                              Get {entry.provider} key ↗
                            </a>
                          ) : (
                            <span className="shrink-0">provider key required</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  <a href="https://freellmapi.co/models" target="_blank" rel="noopener noreferrer" className="btn btn-sm self-start">
                    Public catalog ↗
                  </a>
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

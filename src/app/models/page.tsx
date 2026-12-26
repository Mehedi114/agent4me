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
  configured: boolean;
  enabled: boolean;
  hint: string;
  keyFormat: string;
  keyUrl: string;
  customBaseUrl: string;
}

export default function ModelsPage() {
  const [providers, setProviders] = useState<ProviderCard[]>([]);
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
    <div className="max-w-6xl mx-auto px-4 md:px-8 py-6 md:py-9 animate-fadeUp">
      <div className="mb-6">
        <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight flex items-center gap-2.5">
          <IconModels size={26} style={{ color: "var(--accent)" }} /> Models & APIs
        </h1>
        <p className="muted text-sm mt-1.5">
          Add provider keys here or in the admin panel. Keys are encrypted and only masked hints are shown.
        </p>
      </div>

      {loading ? (
        <div className="grid md:grid-cols-2 gap-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-52" />)}</div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {providers.map((p) => (
            <section key={p.id} className="card p-5 flex flex-col gap-3">
              <div className="flex items-start gap-3">
                <span
                  className="w-10 h-10 rounded-xl grid place-items-center text-white font-black shrink-0"
                  style={{ background: p.color }}
                >
                  {p.label.slice(0, 1)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-bold">{p.label}</h2>
                    {p.configured ? (
                      <span className="chip chip-ok !py-0.5"><IconCheck size={11} /> {p.hint || "saved"}</span>
                    ) : p.keyless ? (
                      <span className="chip chip-ok !py-0.5">no key needed</span>
                    ) : (
                      <span className="chip !py-0.5">key needed</span>
                    )}
                    {!p.chat && <span className="chip !py-0.5">tool API</span>}
                  </div>
                  <p className="text-xs muted mt-1 leading-relaxed">{p.blurb}</p>
                </div>
              </div>

              <div className="text-[11px] muted">
                {p.dynamicModels
                  ? "Live model catalog loads in the chat model picker."
                  : p.models.length
                    ? `${p.models.length} built-in model${p.models.length === 1 ? "" : "s"} + custom IDs.`
                    : "API key for the connected tool."}
              </div>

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
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

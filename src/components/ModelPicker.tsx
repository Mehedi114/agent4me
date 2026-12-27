"use client";

import { useEffect, useRef, useState } from "react";
import { PROVIDERS } from "@/lib/providers";
import { IconCheck, IconModels, IconPlus } from "./icons";

export interface ProviderStatus {
  id: string;
  label: string;
  color: string;
  models: string[];
  keyless?: boolean;
  configured: boolean;
  enabled: boolean;
  hint: string;
  chat?: boolean;
  dynamicModels?: boolean;
  discoveryOnly?: boolean;
  dynamicError?: string;
}

interface Props {
  value: string;
  provider?: string;
  onChange: (model: string, provider?: string) => void;
  size?: "sm" | "md";
  allowCustom?: boolean;
}

export default function ModelPicker({ value, provider, onChange, size = "md", allowCustom = true }: Props) {
  const [open, setOpen] = useState(false);
  const [statuses, setStatuses] = useState<ProviderStatus[]>([]);
  const [custom, setCustom] = useState("");
  const [query, setQuery] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    type CatalogEntry = { provider: string | null; modelId: string };
    type DynamicResult = { id: string; models: string[] | null; error?: string };
    let catalogEntries: CatalogEntry[] = [];
    let dynamicResults: DynamicResult[] = [];

    const applyCatalogs = () => {
      if (!alive) return;
      const byId = new Map(dynamicResults.map((r) => [r.id, r]));
      setStatuses((prev) =>
        prev.map((s) => {
          const r = byId.get(s.id);
          const discovered = catalogEntries
            .filter((entry) => entry.provider === s.id && entry.modelId)
            .map((entry) => entry.modelId);
          const baseModels = r && Array.isArray(r.models) ? r.models : s.models;
          if (!r && discovered.length === 0) return s;
          return {
            ...s,
            models: [...new Set([...baseModels, ...discovered])],
            dynamicError: r ? r.error : s.dynamicError,
          };
        })
      );
    };

    // Discovery and real-provider catalogs update independently: a slow public
    // feed must not hold the rest of the model picker hostage.
    (async () => {
      try {
        const r = await fetch("/api/models?provider=freellmapi", { cache: "no-store" });
        const j = await r.json();
        catalogEntries = Array.isArray(j.entries) ? (j.entries as CatalogEntry[]) : [];
      } catch {
        catalogEntries = [];
      }
      applyCatalogs();
    })();

    fetch("/api/providers")
      .then((r) => r.json())
      .then(async (j) => {
        if (!alive || !Array.isArray(j.providers)) return;
        // Tool-only integrations and the discovery-only catalog never appear
        // as chat providers. Discovered entries are merged into their real
        // provider below, so selecting a model uses that provider's own key.
        const initial = (j.providers as ProviderStatus[]).filter(
          (s) => s.chat !== false && !s.discoveryOnly
        );
        setStatuses(initial);
        applyCatalogs();
        const dynamic = initial.filter((s) => s.dynamicModels && (s.configured || s.keyless));
        dynamicResults = await Promise.all(
          dynamic.map(async (s): Promise<DynamicResult> => {
            try {
              const free = s.id === "openrouter" ? "&free=true" : "";
              const r = await fetch(`/api/models?provider=${encodeURIComponent(s.id)}&available=true${free}`);
              const data = await r.json();
              return { id: s.id, models: data.models, error: data.error };
            } catch {
              return { id: s.id, models: null, error: "Catalog unavailable" };
            }
          })
        );
        applyCatalogs();
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  const currentLabel = (() => {
    const def = PROVIDERS.find((p) => p.id === provider);
    const modelName = value || "select model";
    if (!def) return modelName;
    return `${def.label} · ${modelName}`;
  })();

  const pick = (model: string, prov?: string) => {
    onChange(model, prov);
    setOpen(false);
    setQuery("");
  };

  const ready = statuses.filter((s) => s.configured || s.keyless);
  const rest = statuses.filter((s) => !(s.configured || s.keyless));
  const q = query.trim().toLowerCase();
  const matches = (s: ProviderStatus) => !q || s.label.toLowerCase().includes(q) || s.models.some((m) => m.toLowerCase().includes(q));

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        className={`btn ${size === "sm" ? "btn-sm" : ""} max-w-[240px]`}
        onClick={() => setOpen((o) => !o)}
        title="Choose model"
      >
        <IconModels size={size === "sm" ? 15 : 17} />
        <span className="truncate">{currentLabel}</span>
        <span className="text-xs opacity-60">▾</span>
      </button>

      {open && (
        <div className="absolute z-50 mt-2 right-0 sm:left-0 w-[min(390px,calc(100vw-2rem))] card overflow-hidden animate-pop shadow-card">
          <div className="p-3 border-b border-line">
            <input
              className="input !py-2 text-sm mb-2"
              placeholder="Search all models…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="label !mb-1.5">Ready to chat</div>
            <div className="flex flex-col gap-1 max-h-[38vh] overflow-y-auto scroll-thin">
              {ready.filter(matches).length === 0 && (
                <span className="text-xs muted px-1 py-1">{q ? "No matching ready providers" : "Loading…"}</span>
              )}
              {ready.filter(matches).map((s) => (
                <ProviderGroup key={s.id} status={s} currentValue={value} onPick={pick} query={q} />
              ))}
            </div>
          </div>

          {rest.filter(matches).length > 0 && (
            <div className="p-3 border-b border-line">
              <div className="label !mb-1.5">More providers</div>
              <div className="flex flex-col gap-1 max-h-[24vh] overflow-y-auto scroll-thin">
                {rest.filter(matches).map((s) => (
                  <ProviderGroup
                    key={s.id}
                    status={s}
                    currentValue={value}
                    onPick={pick}
                    query={q}
                    muted
                  />
                ))}
              </div>
            </div>
          )}

          {allowCustom && (
            <form
              className="p-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const m = custom.trim();
                if (m) {
                  pick(m, provider);
                  setCustom("");
                }
              }}
            >
              <input
                className="input !py-2 text-sm"
                placeholder="custom model id…"
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
              />
              <button className="btn btn-sm" type="submit">
                <IconPlus size={14} /> Use
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

function ProviderGroup({
  status,
  currentValue,
  onPick,
  query,
  muted,
}: {
  status: ProviderStatus;
  currentValue: string;
  onPick: (model: string, provider: string) => void;
  query: string;
  muted?: boolean;
}) {
  const [expand, setExpand] = useState(status.models.includes(currentValue));
  const hasKey = status.configured || status.keyless;
  const models = query
    ? status.models.filter((m) => m.toLowerCase().includes(query))
    : status.models;
  const expanded = expand || Boolean(query);

  return (
    <div className="rounded-lg" style={{ background: "var(--surface)" }}>
      <button
        type="button"
        className="w-full flex items-center gap-2.5 px-2.5 py-2 text-left text-sm font-semibold hover:bg-surface2 transition-colors rounded-lg"
        style={{ opacity: muted ? 0.65 : 1 }}
        onClick={() => setExpand((x) => !x)}
      >
        <span
          className="w-6 h-6 rounded-md grid place-items-center text-[11px] font-black text-white shrink-0"
          style={{ background: status.color }}
        >
          {status.label.slice(0, 1)}
        </span>
        <span className="flex-1 truncate">{status.label}</span>
        {status.keyless && hasKey && <span className="chip chip-ok !py-0.5">ready</span>}
        {status.configured && (
          <span className="chip chip-ok !py-0.5">
            <IconCheck size={11} /> {status.hint || "key saved"}
          </span>
        )}
        {status.models.length > 1 && <span className="text-[11px] muted">{expanded ? "▾" : "▸"}</span>}
      </button>
      {expanded && hasKey && (
        <div className="pb-1.5 px-1.5">
          {status.dynamicError && <div className="text-[10px] muted px-1 py-1">{status.dynamicError}</div>}
          <div className="flex flex-wrap gap-1.5 max-h-56 overflow-y-auto scroll-thin">
            {models.map((m) => (
              <button
                key={m}
                type="button"
                className="chip hover:text-fg transition-colors"
                style={
                  m === currentValue
                    ? {
                        color: "var(--fg)",
                        borderColor: "var(--accent)",
                        background: "color-mix(in srgb, var(--accent) 14%, transparent)",
                      }
                    : undefined
                }
                onClick={() => onPick(m, status.id)}
              >
                {m}
              </button>
            ))}
            {models.length === 0 && <span className="text-xs muted px-1 py-1">No matching models</span>}
          </div>
        </div>
      )}
    </div>
  );
}

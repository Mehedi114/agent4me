"use client";

import { useCallback, useEffect, useState } from "react";
import Modal from "@/components/Modal";
import { toast } from "@/components/Toast";
import {
  IconCheck,
  IconExternal,
  IconKey,
  IconModels,
  IconRefresh,
  IconTrash,
} from "@/components/icons";
import { PROVIDERS } from "@/lib/providers";

interface ProviderRow {
  id: string;
  label: string;
  blurb: string;
  color: string;
  baseUrl: string;
  models: string[];
  keyless: boolean;
  keyFormat: string;
  keyUrl: string;
  configured: boolean;
  enabled: boolean;
  hint: string;
  recordId: string | null;
  customBaseUrl: string;
}

export default function ModelsPage() {
  const [rows, setRows] = useState<ProviderRow[] | null>(null);
  const [editing, setEditing] = useState<ProviderRow | null>(null);
  const [testing, setTesting] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch("/api/providers")
      .then((r) => r.json())
      .then((j) => setRows(j.providers ?? []))
      .catch(() => toast("Failed to load providers", "error"));
  }, []);

  useEffect(load, [load]);

  const test = async (id: string) => {
    setTesting(id);
    try {
      const res = await fetch("/api/providers/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ provider: id }),
      });
      const j = await res.json();
      toast(j.message ?? (j.ok ? "OK" : "Failed"), j.ok ? "ok" : "error");
    } catch (e: any) {
      toast(e?.message ?? "Test failed", "error");
    } finally {
      setTesting(null);
    }
  };

  const remove = async (row: ProviderRow) => {
    if (!confirm(`Remove the saved ${row.label} key?`)) return;
    const res = await fetch(`/api/providers?provider=${row.id}`, { method: "DELETE" });
    if (res.ok) {
      toast(`${row.label} key removed`, "ok");
      load();
    } else {
      toast("Delete failed", "error");
    }
  };

  const configuredCount = rows?.filter((r) => r.configured).length ?? 0;

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-8 py-6 md:py-9 animate-fadeUp">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight flex items-center gap-2.5">
            <IconKey size={26} style={{ color: "var(--accent2)" }} /> Models & API keys
          </h1>
          <p className="muted text-sm mt-1.5">
            {rows
              ? `${configuredCount} of ${rows.length} providers configured — keys are AES-256-GCM encrypted and never sent back to the browser.`
              : "Loading provider catalog…"}
          </p>
        </div>
      </div>

      {!rows && (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="skeleton h-44" />
          ))}
        </div>
      )}

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {rows?.map((row) => (
          <div key={row.id} className="card card-hover p-5 flex flex-col gap-3">
            <div className="flex items-start gap-3">
              <span
                className="w-10 h-10 rounded-xl grid place-items-center font-black text-white text-lg shrink-0"
                style={{ background: `linear-gradient(135deg, ${row.color}, color-mix(in srgb, ${row.color} 60%, #000))` }}
              >
                {row.label.slice(0, 1)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-bold truncate">{row.label}</h2>
                  {row.configured && (
                    <span className="chip chip-ok">
                      <span className="dot" style={{ background: "var(--ok)" }} /> {row.hint || "saved"}
                    </span>
                  )}
                  {!row.configured && row.keyless && (
                    <span className="chip chip-accent">no key needed</span>
                  )}
                  {!row.configured && !row.keyless && <span className="chip">not configured</span>}
                </div>
                <p className="text-xs muted mt-1 leading-relaxed">{row.blurb}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 min-h-[26px]">
              {row.models.slice(0, 3).map((m) => (
                <span key={m} className="chip !text-[10px]">
                  {m}
                </span>
              ))}
              {row.models.length > 3 && (
                <span className="chip !text-[10px]">+{row.models.length - 3}</span>
              )}
            </div>

            {row.customBaseUrl && (
              <p className="text-[11px] muted font-mono truncate" title={row.customBaseUrl}>
                ↳ {row.customBaseUrl}
              </p>
            )}

            <div className="flex items-center gap-2 mt-auto pt-1 flex-wrap">
              <button className={`btn btn-sm ${row.configured ? "" : "btn-primary"}`} onClick={() => setEditing(row)}>
                {row.configured ? "Edit key" : row.keyless ? "Configure" : "Add key"}
              </button>
              {row.configured && (
                <button
                  className="btn btn-sm"
                  onClick={() => test(row.id)}
                  disabled={testing === row.id}
                >
                  <IconRefresh size={14} className={testing === row.id ? "animate-spin" : ""} />
                  {testing === row.id ? "Testing…" : "Test"}
                </button>
              )}
              {row.configured && row.id !== "demo" && (
                <button className="btn btn-sm btn-danger" onClick={() => remove(row)} aria-label="Remove key">
                  <IconTrash size={14} />
                </button>
              )}
              {row.keyUrl && !row.configured && (
                <a className="btn btn-sm btn-ghost ml-auto" href={row.keyUrl} target="_blank" rel="noopener noreferrer">
                  Get key <IconExternal size={13} />
                </a>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* security note */}
      <div className="card p-4 mt-6 flex gap-3 items-start" style={{ background: "color-mix(in srgb, var(--accent2) 6%, var(--surface))" }}>
        <span className="text-lg">🔐</span>
        <p className="text-xs muted leading-relaxed">
          <strong className="text-fg">Security:</strong> keys are encrypted at rest with AES-256-GCM
          (server-side), stored in <code className="chip !px-1.5">.data/db.json</code> and only ever used
          server-side when proxying model requests. Set <code className="chip !px-1.5">APP_SECRET</code>{" "}
          in production to change the encryption passphrase, and deploy behind your own domain to keep the
          dashboard private.
        </p>
      </div>

      {editing && (
        <KeyModal
          row={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function KeyModal({
  row,
  onClose,
  onSaved,
}: {
  row: ProviderRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  const def = PROVIDERS.find((p) => p.id === row.id);
  const [apiKey, setApiKey] = useState("");
  const [show, setShow] = useState(false);
  const [baseUrl, setBaseUrl] = useState(row.customBaseUrl || row.baseUrl);
  const [enabled, setEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  const needsKey = !row.keyless;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/providers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider: row.id,
          apiKey: apiKey.trim(),
          baseUrl: baseUrl.trim() || undefined,
          enabled,
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Save failed");
      toast(`${row.label} saved ✅`, "ok");
      onSaved();
    } catch (err: any) {
      toast(err?.message ?? "Save failed", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`${row.configured ? "Edit" : "Add"} ${row.label}`}
      subtitle={needsKey ? "The key is encrypted before it touches disk." : "No API key required."}
    >
      <form onSubmit={save} className="flex flex-col gap-4">
        {needsKey && (
          <div>
            <label className="label">API key {row.configured && <span className="normal-case font-medium">(leave blank to keep current)</span>}</label>
            <div className="flex gap-2">
              <input
                className="input font-mono"
                type={show ? "text" : "password"}
                placeholder={row.keyFormat || "paste key…"}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                autoFocus
                autoComplete="off"
                spellCheck={false}
              />
              <button type="button" className="btn btn-sm shrink-0" onClick={() => setShow((s) => !s)}>
                {show ? "Hide" : "Show"}
              </button>
            </div>
            <p className="text-xs muted mt-1.5">
              {row.hint ? (
                <>
                  Current: <code className="chip !px-1.5">{row.hint}</code>
                </>
              ) : (
                "Never stored in your browser — only a masked hint is shown here."
              )}
            </p>
            {row.keyUrl && (
              <a
                href={row.keyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold mt-2"
                style={{ color: "var(--accent2)" }}
              >
                Get a {row.label} key <IconExternal size={12} />
              </a>
            )}
          </div>
        )}

        <div>
          <label className="label">Base URL {def?.keyless && <span className="normal-case font-medium">(optional override)</span>}</label>
          <input
            className="input font-mono text-xs"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder={row.baseUrl || "https://…"}
            spellCheck={false}
          />
          <p className="text-xs muted mt-1.5">
            Point this at a proxy, gateway or your local Ollama server.
          </p>
        </div>

        <label className="flex items-center gap-2.5 text-sm font-semibold cursor-pointer select-none">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="w-4 h-4 accent-current"
            style={{ accentColor: "var(--accent)" }}
          />
          Enabled (available to chat & agents)
        </label>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || (needsKey && !apiKey.trim() && !row.configured)}>
            {saving ? "Saving…" : row.configured && !apiKey.trim() ? "Update settings" : "Save key"}
            {row.configured && !apiKey.trim() ? "" : <IconCheck size={15} />}
          </button>
        </div>
      </form>
    </Modal>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Modal from "@/components/Modal";
import ModelPicker from "@/components/ModelPicker";
import { toast } from "@/components/Toast";
import {
  IconBot,
  IconEdit,
  IconPlus,
  IconTrash,
} from "@/components/icons";
import { TOOL_CATALOG } from "@/lib/tools";
import { timeAgo } from "@/lib/util";

interface Agent {
  id: string;
  name: string;
  emoji: string;
  description: string;
  model: string;
  provider?: string;
  system: string;
  temperature: number;
  maxTokens?: number;
  tools: string[];
  createdAt: string;
  updatedAt: string;
}

const EMOJIS = ["🤖", "🔍", "💻", "✍️", "🎯", "🧠", "📚", "🛠️", "🎨", "📈", "🌐", "🎓"];

export default function AgentsPage() {
  const router = useRouter();
  const [agents, setAgents] = useState<Agent[] | null>(null);
  const [editing, setEditing] = useState<Agent | "new" | null>(null);

  const load = useCallback(() => {
    fetch("/api/agents")
      .then((r) => r.json())
      .then((j) => setAgents(j.agents ?? []))
      .catch(() => toast("Failed to load agents", "error"));
  }, []);

  useEffect(load, [load]);

  const remove = async (a: Agent) => {
    if (!confirm(`Delete agent "${a.name}"?`)) return;
    const res = await fetch(`/api/agents/${a.id}`, { method: "DELETE" });
    if (res.ok) {
      toast(`${a.name} deleted`, "ok");
      load();
    } else toast("Delete failed", "error");
  };

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-8 py-6 md:py-9 animate-fadeUp">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight flex items-center gap-2.5">
            <IconBot size={26} style={{ color: "var(--accent)" }} /> Agents
          </h1>
          <p className="muted text-sm mt-1.5">
            Persona + model + tools = a reusable agent. Launch one in chat with a single tap.
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => setEditing("new")}>
          <IconPlus size={16} /> New agent
        </button>
      </div>

      {!agents && (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-52" />
          ))}
        </div>
      )}

      {agents?.length === 0 && (
        <div className="card p-10 text-center border-dashed">
          <div className="text-4xl mb-3">🤖</div>
          <h2 className="font-bold text-lg">No agents yet</h2>
          <p className="muted text-sm mt-1 mb-4">
            Create your first agent — give it a role, a model and a few tools.
          </p>
          <button className="btn btn-primary" onClick={() => setEditing("new")}>
            <IconPlus size={16} /> Create agent
          </button>
        </div>
      )}

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {agents?.map((a) => (
          <div key={a.id} className="card card-hover p-5 flex flex-col gap-3">
            <div className="flex items-start gap-3">
              <span
                className="w-12 h-12 rounded-2xl grid place-items-center text-2xl shrink-0"
                style={{ background: "var(--surface2)", border: "1px solid var(--border)" }}
              >
                {a.emoji}
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="font-bold truncate">{a.name}</h2>
                <p className="text-xs muted line-clamp-2 leading-relaxed mt-0.5">
                  {a.description || a.system.slice(0, 90) + "…"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <span className="chip chip-accent">{a.model}</span>
              {a.tools.length > 0 ? (
                a.tools.map((t) => (
                  <span key={t} className="chip">
                    {TOOL_CATALOG.find((x) => x.name === t)?.emoji}{" "}
                    {TOOL_CATALOG.find((x) => x.name === t)?.label ?? t}
                  </span>
                ))
              ) : (
                <span className="chip">no tools</span>
              )}
              <span className="chip">🌡 {a.temperature}</span>
            </div>

            <div className="text-[11px] muted mt-auto">updated {timeAgo(a.updatedAt)}</div>

            <div className="flex items-center gap-2">
              <button className="btn btn-sm btn-primary flex-1" onClick={() => router.push(`/chat?agent=${a.id}`)}>
                ▶ Chat
              </button>
              <button className="btn btn-sm" onClick={() => setEditing(a)} aria-label="Edit">
                <IconEdit size={14} />
              </button>
              <button className="btn btn-sm btn-danger" onClick={() => remove(a)} aria-label="Delete">
                <IconTrash size={14} />
              </button>
            </div>
          </div>
        ))}
      </div>

      {editing && (
        <AgentModal
          agent={editing === "new" ? null : editing}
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

function AgentModal({
  agent,
  onClose,
  onSaved,
}: {
  agent: Agent | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(agent?.name ?? "");
  const [emoji, setEmoji] = useState(agent?.emoji ?? "🤖");
  const [description, setDescription] = useState(agent?.description ?? "");
  const [model, setModel] = useState(agent?.model ?? "demo-fast");
  const [provider, setProvider] = useState<string | undefined>(agent?.provider);
  const [system, setSystem] = useState(
    agent?.system ??
      "You are a helpful AI agent. Be concise, accurate and use markdown when it helps."
  );
  const [temperature, setTemperature] = useState(agent?.temperature ?? 0.7);
  const [tools, setTools] = useState<string[]>(agent?.tools ?? []);
  const [saving, setSaving] = useState(false);

  const toggleTool = (t: string) =>
    setTools((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return toast("Agent name is required", "error");
    setSaving(true);
    try {
      const res = await fetch(agent ? `/api/agents/${agent.id}` : "/api/agents", {
        method: agent ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          emoji,
          description,
          model,
          provider,
          system,
          temperature,
          tools,
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Save failed");
      toast(agent ? "Agent updated ✅" : "Agent created 🤖", "ok");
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
      wide
      title={agent ? `Edit ${agent.name}` : "Create agent"}
      subtitle="Personality, model and tools — everything in one card."
    >
      <form onSubmit={save} className="flex flex-col gap-4">
        <div className="grid grid-cols-[80px_1fr] gap-3">
          <div>
            <label className="label">Emoji</label>
            <input
              className="input text-center text-xl !px-1"
              value={emoji}
              onChange={(e) => setEmoji(e.target.value)}
              maxLength={4}
            />
          </div>
          <div>
            <label className="label">Name</label>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Research Helper"
              autoFocus
            />
          </div>
        </div>

        <div>
          <label className="label">Description</label>
          <input
            className="input"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="One line about what this agent does"
            maxLength={140}
          />
        </div>

        <div>
          <label className="label">Emoji picker</label>
          <div className="flex flex-wrap gap-1.5">
            {EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => setEmoji(em)}
                className="w-9 h-9 rounded-lg text-lg grid place-items-center transition-all"
                style={{
                  background: emoji === em ? "var(--surface2)" : "transparent",
                  border: emoji === em ? "1px solid var(--accent)" : "1px solid var(--border)",
                }}
              >
                {em}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="label">Model</label>
          <ModelPicker
            value={model}
            provider={provider}
            onChange={(m, p) => {
              setModel(m);
              setProvider(p);
            }}
          />
        </div>

        <div>
          <label className="label">System prompt</label>
          <textarea
            className="input font-mono text-[13px]"
            rows={6}
            value={system}
            onChange={(e) => setSystem(e.target.value)}
            placeholder="You are…"
          />
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label className="label !mb-0">Temperature</label>
            <span className="chip">{temperature.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={2}
            step={0.1}
            value={temperature}
            onChange={(e) => setTemperature(Number(e.target.value))}
            className="w-full mt-2"
            style={{ accentColor: "var(--accent)" }}
          />
          <div className="flex justify-between text-[10px] muted">
            <span>precise</span>
            <span>balanced</span>
            <span>creative</span>
          </div>
        </div>

        <div>
          <label className="label">Tools</label>
          <div className="grid sm:grid-cols-3 gap-2">
            {TOOL_CATALOG.map((t) => {
              const on = tools.includes(t.name);
              return (
                <button
                  key={t.name}
                  type="button"
                  onClick={() => toggleTool(t.name)}
                  className="rounded-xl p-3 text-left transition-all"
                  style={{
                    background: on ? "color-mix(in srgb, var(--accent) 12%, transparent)" : "var(--surface)",
                    border: on ? "1px solid var(--accent)" : "1px solid var(--border)",
                  }}
                >
                  <div className="text-sm font-bold flex items-center gap-1.5">
                    <span>{t.emoji}</span> {t.label}
                    {on && (
                      <span className="ml-auto" style={{ color: "var(--ok)" }}>
                        ✓
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] muted mt-1 leading-snug line-clamp-2">{t.description}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || !name.trim()}>
            {saving ? "Saving…" : agent ? "Save changes" : "Create agent"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

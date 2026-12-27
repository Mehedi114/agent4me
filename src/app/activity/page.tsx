"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { IconActivity, IconChat, IconBot } from "@/components/icons";
import { fmt, timeAgo } from "@/lib/util";

interface Run {
  id: string;
  kind: "chat" | "agent";
  agentName?: string;
  conversationId: string;
  model: string;
  provider: string;
  status: "ok" | "error";
  steps: { tool: string; status: string; input?: string; result?: string }[];
  tokens?: number;
  latencyMs: number;
  createdAt: string;
}

const TOOL_EMOJI: Record<string, string> = {
  get_current_time: "🕒",
  calculate: "🧮",
  fetch_page: "🌐",
};

export default function ActivityPage() {
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [filter, setFilter] = useState<"all" | "chat" | "agent">("all");
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/runs")
      .then((r) => r.json())
      .then((j) => setRuns(j.runs ?? []))
      .catch(() => setRuns([]));
  }, []);

  const list = (runs ?? []).filter((r) => filter === "all" || r.kind === filter);
  const okCount = (runs ?? []).filter((r) => r.status === "ok").length;
  const totalLatency = (runs ?? []).reduce((s, r) => s + r.latencyMs, 0);
  const avgLatency = runs?.length ? Math.round(totalLatency / runs.length) : 0;
  const totalTokens = (runs ?? []).reduce((s, r) => s + (r.tokens ?? 0), 0);

  return (
    <div className="page-shell max-w-4xl mx-auto px-4 md:px-8 py-6 md:py-9 animate-fadeUp">
      <div className="page-heading flex flex-wrap items-end justify-between gap-4 mb-5">
        <div>
          <h1 className="page-title font-extrabold tracking-tight flex items-center gap-2.5">
            <IconActivity size={26} style={{ color: "var(--warn)" }} /> Activity
          </h1>
          <p className="page-subtitle muted">Latency, tokens & tool steps.</p>
        </div>
        <div className="flex gap-1.5">
          {(["all", "chat", "agent"] as const).map((f) => (
            <button
              key={f}
              className={`btn btn-sm ${filter === f ? "btn-primary" : ""}`}
              onClick={() => setFilter(f)}
            >
              {f === "all" ? "All" : f === "chat" ? "💬 Chats" : "🤖 Agents"}
            </button>
          ))}
        </div>
      </div>

      {/* summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
        <MiniStat label="Total runs" value={runs ? String(runs.length) : "…"} />
        <MiniStat label="Success rate" value={runs?.length ? `${Math.round((okCount / runs.length) * 100)}%` : "…"} />
        <MiniStat label="Avg latency" value={runs ? `${avgLatency}ms` : "…"} />
        <MiniStat label="Tokens" value={runs ? fmt(totalTokens) : "…"} />
      </div>

      {/* list */}
      {!runs && (
        <div className="flex flex-col gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-16" />
          ))}
        </div>
      )}

      {runs?.length === 0 && (
        <div className="card p-10 text-center border-dashed">
          <div className="text-4xl mb-3">📊</div>
          <h2 className="font-bold text-lg">Nothing here yet</h2>
          <p className="muted text-sm mt-1 mb-4">Run a chat or an agent and every step will show up here.</p>
          <Link href="/chat" className="btn btn-primary">
            <IconChat size={16} /> Start chatting
          </Link>
        </div>
      )}

      {runs && list.length === 0 && runs.length > 0 && (
        <div className="card p-8 text-center">
          <p className="muted text-sm">No {filter} runs yet.</p>
        </div>
      )}

      <div className="flex flex-col gap-2.5">
        {list.map((r) => {
          const open = expanded === r.id;
          return (
            <div key={r.id} className="card card-hover overflow-hidden">
              <button
                className="w-full flex items-center gap-3 px-4 py-3.5 text-left hover:bg-surface transition-colors"
                onClick={() => setExpanded(open ? null : r.id)}
              >
                <span
                  className="w-9 h-9 rounded-xl grid place-items-center shrink-0"
                  style={{
                    background:
                      r.status === "ok"
                        ? "color-mix(in srgb, var(--ok) 14%, transparent)"
                        : "color-mix(in srgb, var(--danger) 14%, transparent)",
                    color: r.status === "ok" ? "var(--ok)" : "var(--danger)",
                  }}
                >
                  {r.kind === "agent" ? <IconBot size={17} /> : <IconChat size={17} />}
                </span>

                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold truncate">
                      {r.kind === "agent" ? r.agentName || "Agent" : "Chat"}
                    </span>
                    <span className="chip !text-[10px] !py-0">{r.model}</span>
                    {r.status === "error" && (
                      <span
                        className="chip !text-[10px] !py-0"
                        style={{ color: "var(--danger)", borderColor: "var(--danger)" }}
                      >
                        error
                      </span>
                    )}
                    {r.steps.length > 0 && (
                      <span className="chip !text-[10px] !py-0">
                        {r.steps.length} tool{r.steps.length > 1 ? "s" : ""}
                      </span>
                    )}
                  </span>
                  <span className="block text-xs muted mt-0.5">
                    {timeAgo(r.createdAt)} · {r.latencyMs}ms
                    {r.tokens ? ` · ${fmt(r.tokens)} tokens` : ""}
                  </span>
                </span>

                <span className="text-xs muted shrink-0">{open ? "▾" : "▸"}</span>
              </button>

              {open && (
                <div className="px-4 pb-4 pt-1 border-t border-line animate-fadeUp">
                  <Link
                    href={`/chat?c=${r.conversationId}`}
                    className="text-xs font-semibold inline-block mb-2"
                    style={{ color: "var(--accent2)" }}
                  >
                    Open conversation →
                  </Link>
                  {r.steps.length === 0 ? (
                    <p className="text-xs muted">No tool calls in this run.</p>
                  ) : (
                    <div className="flex flex-col gap-2 mt-1">
                      {r.steps.map((s, i) => (
                        <div
                          key={i}
                          className="rounded-lg px-3 py-2 text-xs border"
                          style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                        >
                          <div className="flex items-center gap-2 font-semibold">
                            <span>{TOOL_EMOJI[s.tool] ?? "🔧"}</span>
                            <span>{s.tool}</span>
                            <span
                              className="ml-auto chip !text-[10px] !py-0"
                              style={{
                                color: s.status === "error" ? "var(--danger)" : "var(--ok)",
                              }}
                            >
                              {s.status}
                            </span>
                          </div>
                          {s.input && (
                            <div className="text-[10.5px] muted font-mono mt-1 truncate">↳ {s.input}</div>
                          )}
                          {s.result && (
                            <pre className="text-[10.5px] muted font-mono mt-1 whitespace-pre-wrap break-all max-h-28 overflow-y-auto scroll-thin">
                              {s.result.length > 500 ? s.result.slice(0, 500) + "…" : s.result}
                            </pre>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-3.5">
      <div className="text-[11px] font-bold uppercase tracking-wider muted">{label}</div>
      <div className="text-xl font-extrabold mt-1">{value}</div>
    </div>
  );
}

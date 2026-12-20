"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  IconActivity,
  IconBot,
  IconChat,
  IconKey,
  IconModels,
  IconPlus,
  IconSpark,
} from "@/components/icons";
import { fmt, greeting, timeAgo } from "@/lib/util";

interface Stats {
  providers: number;
  agents: number;
  conversations: number;
  messages: number;
  runs: number;
  messagesToday: number;
  runsToday: number;
  topModels: { model: string; count: number }[];
  tokensTotal: number;
  avgLatency: number;
  recentRuns: any[];
  recentConversations: any[];
}

const TOTAL_PROVIDERS = 10;

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    fetch("/api/stats")
      .then((r) => r.json())
      .then(setStats)
      .catch(() => {});
  }, []);

  const today = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-8 py-6 md:py-9 animate-fadeUp">
      {/* hero */}
      <div className="flex flex-wrap items-end justify-between gap-4 mb-7">
        <div>
          <p className="text-sm font-semibold muted mb-1">{today}</p>
          <h1 className="text-2xl md:text-4xl font-extrabold tracking-tight">
            {greeting()}, <span className="grad-text">commander</span> 👋
          </h1>
          <p className="muted text-sm md:text-base mt-1.5">
            Your multi-LLM agentic cockpit — chat, agents and every API key in one place.
          </p>
        </div>
        <Link href="/chat" className="btn btn-primary">
          <IconChat size={17} /> New chat
        </Link>
      </div>

      {/* stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4 mb-6">
        <StatCard
          label="Providers"
          value={stats ? `${stats.providers}/${TOTAL_PROVIDERS}` : "…"}
          sub={stats && stats.providers === 0 ? "add your first key" : "keys configured"}
          accent="var(--accent2)"
          icon={<IconKey size={18} />}
        />
        <StatCard
          label="Agents"
          value={stats ? String(stats.agents) : "…"}
          sub="ready to run"
          accent="var(--accent)"
          icon={<IconBot size={18} />}
        />
        <StatCard
          label="Messages"
          value={stats ? fmt(stats.messages) : "…"}
          sub={stats ? `${stats.messagesToday} today` : ""}
          accent="var(--ok)"
          icon={<IconChat size={18} />}
        />
        <StatCard
          label="Agent runs"
          value={stats ? fmt(stats.runs) : "…"}
          sub={stats ? `${stats.runsToday} today · ${fmt(stats.tokensTotal)} tok` : ""}
          accent="var(--warn)"
          icon={<IconActivity size={18} />}
        />
      </div>

      {/* getting started */}
      {stats && stats.providers === 0 && (
        <div className="card p-5 md:p-6 mb-6 border-dashed" style={{ borderColor: "color-mix(in srgb, var(--accent) 45%, transparent)" }}>
          <div className="flex items-center gap-2 mb-3">
            <IconSpark size={18} className="text-accent" />
            <h2 className="font-bold">Get started in 60 seconds</h2>
          </div>
          <div className="grid md:grid-cols-3 gap-3">
            <Step n={1} title="Add an API key" text="OpenAI, Anthropic, Gemini, Groq, DeepSeek & more — keys stay encrypted on the server." href="/models" cta="Add key" />
            <Step n={2} title="Pick a model" text="Or start instantly with the built-in Demo model — zero setup required." href="/chat" cta="Open chat" />
            <Step n={3} title="Create an agent" text="Give it a system prompt plus tools: clock, calculator and web fetch." href="/agents" cta="New agent" />
          </div>
        </div>
      )}

      {/* two panels */}
      <div className="grid lg:grid-cols-5 gap-4">
        {/* recent activity */}
        <section className="lg:col-span-3 card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-bold flex items-center gap-2">
              <IconActivity size={17} /> Recent activity
            </h2>
            <Link href="/activity" className="text-xs font-semibold" style={{ color: "var(--accent2)" }}>
              View all →
            </Link>
          </div>
          {!stats && (
            <div className="flex flex-col gap-2.5">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="skeleton h-14" />
              ))}
            </div>
          )}
          {stats && stats.recentRuns.length === 0 && (
            <div className="text-center py-8">
              <div className="text-3xl mb-2">🌙</div>
              <p className="muted text-sm">No runs yet — start a chat or launch an agent.</p>
              <Link href="/chat" className="btn btn-sm mt-3">
                <IconChat size={14} /> Open chat
              </Link>
            </div>
          )}
          <div className="flex flex-col gap-2">
            {stats?.recentRuns.map((r) => (
              <Link
                key={r.id}
                href={`/chat?c=${r.conversationId}`}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors hover:bg-surface"
                style={{ background: "var(--surface)" }}
              >
                <span
                  className="w-8 h-8 rounded-lg grid place-items-center text-sm shrink-0"
                  style={{
                    background:
                      r.status === "ok"
                        ? "color-mix(in srgb, var(--ok) 16%, transparent)"
                        : "color-mix(in srgb, var(--danger) 16%, transparent)",
                    color: r.status === "ok" ? "var(--ok)" : "var(--danger)",
                  }}
                >
                  {r.kind === "agent" ? "🤖" : "💬"}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold truncate">
                    {r.kind === "agent" ? r.agentName || "Agent" : "Chat"} ·{" "}
                    <span className="muted font-medium">{r.model}</span>
                  </span>
                  <span className="block text-xs muted">
                    {timeAgo(r.createdAt)} · {r.latencyMs}ms
                    {r.steps?.length ? ` · ${r.steps.length} tool step${r.steps.length > 1 ? "s" : ""}` : ""}
                  </span>
                </span>
                {r.tokens ? <span className="chip shrink-0">{fmt(r.tokens)} tok</span> : null}
              </Link>
            ))}
          </div>
        </section>

        {/* right column */}
        <div className="lg:col-span-2 flex flex-col gap-4">
          <section className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-bold flex items-center gap-2">
                <IconModels size={17} /> Model usage
              </h2>
              <Link href="/leaderboard" className="text-xs font-semibold" style={{ color: "var(--accent2)" }}>
                Leaderboard →
              </Link>
            </div>
            {!stats || stats.topModels.length === 0 ? (
              <p className="muted text-sm">No runs yet — usage will appear here.</p>
            ) : (
              <div className="flex flex-col gap-3">
                {stats.topModels.map((m) => {
                  const max = stats.topModels[0].count || 1;
                  return (
                    <div key={m.model}>
                      <div className="flex justify-between text-xs font-semibold mb-1.5">
                        <span className="truncate pr-2">{m.model}</span>
                        <span className="muted shrink-0">{m.count}</span>
                      </div>
                      <div className="h-2 rounded-full overflow-hidden" style={{ background: "var(--surface2)" }}>
                        <div
                          className="h-full rounded-full transition-all duration-700"
                          style={{
                            width: `${Math.max(8, (m.count / max) * 100)}%`,
                            background: "linear-gradient(90deg, var(--accent), var(--accent2))",
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="card p-5">
            <h2 className="font-bold mb-3 flex items-center gap-2">
              <IconBot size={17} /> Your agents
            </h2>
            <div className="flex flex-col gap-2">
              {stats?.agents === 0 && <p className="muted text-sm">No agents yet.</p>}
              <AgentMiniList />
            </div>
            <Link href="/agents" className="btn btn-sm w-full mt-3">
              <IconPlus size={14} /> Manage agents
            </Link>
          </section>
        </div>
      </div>
    </div>
  );
}

function AgentMiniList() {
  const [agents, setAgents] = useState<any[]>([]);
  useEffect(() => {
    fetch("/api/agents")
      .then((r) => r.json())
      .then((j) => setAgents(j.agents ?? []))
      .catch(() => {});
  }, []);
  if (!agents.length) return null;
  return (
    <>
      {agents.slice(0, 3).map((a) => (
        <Link
          key={a.id}
          href={`/chat?agent=${a.id}`}
          className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-semibold hover:bg-surface transition-colors"
          style={{ background: "var(--surface)" }}
        >
          <span className="text-lg">{a.emoji}</span>
          <span className="truncate flex-1">{a.name}</span>
          <span className="chip !text-[10px]">{a.model}</span>
        </Link>
      ))}
    </>
  );
}

function StatCard({
  label,
  value,
  sub,
  accent,
  icon,
}: {
  label: string;
  value: string;
  sub: string;
  accent: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="card card-hover p-4 md:p-5">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-bold uppercase tracking-wider muted">{label}</span>
        <span
          className="w-8 h-8 rounded-lg grid place-items-center"
          style={{ background: `color-mix(in srgb, ${accent} 16%, transparent)`, color: accent }}
        >
          {icon}
        </span>
      </div>
      <div className="text-2xl md:text-3xl font-extrabold tracking-tight">{value}</div>
      <div className="text-xs muted mt-1 truncate">{sub}</div>
    </div>
  );
}

function Step({
  n,
  title,
  text,
  href,
  cta,
}: {
  n: number;
  title: string;
  text: string;
  href: string;
  cta: string;
}) {
  return (
    <div className="card p-4 flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span
          className="w-6 h-6 rounded-full grid place-items-center text-xs font-black text-white"
          style={{ background: "linear-gradient(135deg, var(--accent), var(--accent2))" }}
        >
          {n}
        </span>
        <span className="font-bold text-sm">{title}</span>
      </div>
      <p className="text-xs muted flex-1 leading-relaxed">{text}</p>
      <Link href={href} className="btn btn-sm self-start">
        {cta} →
      </Link>
    </div>
  );
}

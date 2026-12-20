"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { IconSwords, IconTrophy } from "@/components/icons";
import { fmt } from "@/lib/util";

interface LbRow {
  model: string;
  provider: string;
  providerLabel: string;
  runs: number;
  okRate: number;
  avgLatency: number;
  tokens: number;
  votes: number;
  wins: number;
  losses: number;
  ties: number;
  bothBad: number;
  winRate: number | null;
  rating: number | null;
}

const MEDALS = ["🥇", "🥈", "🥉"];

export default function LeaderboardPage() {
  const [rows, setRows] = useState<LbRow[] | null>(null);
  const [totals, setTotals] = useState({ battles: 0, voted: 0, runs: 0 });

  useEffect(() => {
    fetch("/api/leaderboard")
      .then((r) => r.json())
      .then((j) => {
        setRows(j.rows ?? []);
        if (j.totals) setTotals(j.totals);
      })
      .catch(() => setRows([]));
  }, []);

  return (
    <div className="max-w-5xl mx-auto px-4 md:px-8 py-6 md:py-9 animate-fadeUp">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight flex items-center gap-2.5">
            <IconTrophy size={26} style={{ color: "var(--warn)" }} /> Leaderboard
          </h1>
          <p className="muted text-sm mt-1.5">
            Ranked by arena votes (win rate) — usage stats from chats & agent runs.
            {totals.battles > 0 && (
              <span className="muted">
                {" "}
                {totals.voted}/{totals.battles} battles voted · {totals.runs} runs
              </span>
            )}
          </p>
        </div>
        <Link href="/arena" className="btn btn-primary">
          <IconSwords size={16} /> Battle in Arena
        </Link>
      </div>

      {!rows && (
        <div className="card p-4 flex flex-col gap-3">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton h-12" />
          ))}
        </div>
      )}

      {rows?.length === 0 && (
        <div className="card p-10 text-center border-dashed">
          <div className="text-4xl mb-3">🏆</div>
          <h2 className="font-bold text-lg">No models on the board yet</h2>
          <p className="muted text-sm mt-1 mb-4">
            Chat with a model or fight an Arena battle to populate the rankings.
          </p>
          <Link href="/arena" className="btn btn-primary">
            <IconSwords size={16} /> Start a battle
          </Link>
        </div>
      )}

      {rows && rows.length > 0 && (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto scroll-thin">
            <table className="w-full text-sm min-w-[720px]">
              <thead>
                <tr
                  className="text-left text-[11px] uppercase tracking-wider muted border-b border-line"
                  style={{ background: "var(--bg2)" }}
                >
                  <th className="py-3 px-4 font-bold w-14">#</th>
                  <th className="py-3 px-2 font-bold">Model</th>
                  <th className="py-3 px-2 font-bold text-right">Rating</th>
                  <th className="py-3 px-2 font-bold text-right">Votes (W–L–T)</th>
                  <th className="py-3 px-2 font-bold text-right">Win rate</th>
                  <th className="py-3 px-2 font-bold text-right">Runs</th>
                  <th className="py-3 px-2 font-bold text-right">Avg speed</th>
                  <th className="py-3 px-4 font-bold text-right">Tokens</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={`${r.provider}::${r.model}`} className="lb-row border-b border-line last:border-0 transition-colors">
                    <td className="py-3 px-4 font-black text-center">
                      {i < 3 ? MEDALS[i] : <span className="muted">{i + 1}</span>}
                    </td>
                    <td className="py-3 px-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-7 h-7 rounded-md grid place-items-center text-[11px] font-black text-white shrink-0"
                          style={{ background: providerColor(r.provider) }}
                        >
                          {r.providerLabel.slice(0, 1)}
                        </span>
                        <span className="min-w-0">
                          <span className="block font-bold truncate">{r.model}</span>
                          <span className="block text-[11px] muted truncate">{r.providerLabel}</span>
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-2 text-right">
                      {r.rating !== null ? (
                        <span
                          className="font-extrabold text-[15px] tabular-nums"
                          style={{ color: i < 3 ? "var(--accent)" : "var(--fg)" }}
                        >
                          {r.rating}
                        </span>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums">
                      {r.votes > 0 ? (
                        <span className="font-semibold">
                          {r.wins}–{r.losses}–{r.ties}
                          <span className="muted font-normal"> / {r.votes}</span>
                        </span>
                      ) : (
                        <span className="muted">no votes</span>
                      )}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums font-semibold">
                      {r.winRate !== null ? `${r.winRate}%` : <span className="muted">—</span>}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums">{fmt(r.runs)}</td>
                    <td className="py-3 px-2 text-right tabular-nums">
                      {r.avgLatency ? `${r.avgLatency}ms` : <span className="muted">—</span>}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums muted">{fmt(r.tokens)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p className="text-xs muted mt-4 leading-relaxed">
        💡 <strong>Rating</strong> = smoothed win rate from Arena battles scaled to ~1000 (models
        without votes show “—” and sort by usage). Vote in the{" "}
        <Link href="/arena" className="font-semibold" style={{ color: "var(--accent2)" }}>
          Arena
        </Link>{" "}
        to move models up the board.
      </p>
    </div>
  );
}

function providerColor(id: string): string {
  const colors: Record<string, string> = {
    demo: "#0284c7",
    openai: "#10a37f",
    anthropic: "#d97757",
    google: "#4285f4",
    groq: "#f55036",
    openrouter: "#6467f2",
    deepseek: "#4d6bfe",
    mistral: "#ff7000",
    xai: "#6b7280",
    ollama: "#9ca3af",
    unknown: "#6b7280",
  };
  return colors[id] ?? colors.unknown;
}

import { NextResponse } from "next/server";
import { listBattles, listRuns } from "@/lib/store";
import { PROVIDER_MAP } from "@/lib/providers";

export const dynamic = "force-dynamic";

interface Row {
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

/** LMArena-style leaderboard: community votes (Arena) + usage stats (chat/agents). */
export async function GET() {
  const runs = listRuns(1000);
  const battles = listBattles(500);

  const map = new Map<string, Row>();

  const row = (model: string, provider: string): Row => {
    const key = `${provider}::${model}`;
    if (!map.has(key)) {
      const def = PROVIDER_MAP[provider];
      map.set(key, {
        model,
        provider,
        providerLabel: def?.label ?? provider,
        runs: 0,
        okRate: 100,
        avgLatency: 0,
        tokens: 0,
        votes: 0,
        wins: 0,
        losses: 0,
        ties: 0,
        bothBad: 0,
        winRate: null,
        rating: null,
      });
    }
    return map.get(key)!;
  };

  // usage from runs
  const latencyAcc: Record<string, { sum: number; n: number }> = {};
  for (const r of runs) {
    const row0 = row(r.model, r.provider);
    row0.runs += 1;
    row0.tokens += r.tokens ?? 0;
    const key = `${r.provider}::${r.model}`;
    latencyAcc[key] ??= { sum: 0, n: 0 };
    latencyAcc[key].sum += r.latencyMs;
    latencyAcc[key].n += 1;
  }
  // recompute okRate & latency cleanly
  const errCount: Record<string, number> = {};
  for (const r of runs) if (r.status === "error") errCount[`${r.provider}::${r.model}`] = (errCount[`${r.provider}::${r.model}`] ?? 0) + 1;
  for (const [key, r0] of map) {
    const errs = errCount[key] ?? 0;
    r0.okRate = r0.runs ? Math.round(((r0.runs - errs) / r0.runs) * 100) : 100;
    const la = latencyAcc[key];
    r0.avgLatency = la && la.n ? Math.round(la.sum / la.n) : 0;
  }

  // votes from arena battles
  for (const b of battles) {
    const a = row(b.modelA, b.providerA ?? "unknown");
    const c = row(b.modelB, b.providerB ?? "unknown");
    if (!b.winner) continue;
    a.votes += 1;
    c.votes += 1;
    if (b.winner === "a") {
      a.wins += 1;
      c.losses += 1;
    } else if (b.winner === "b") {
      c.wins += 1;
      a.losses += 1;
    } else if (b.winner === "tie") {
      a.ties += 1;
      c.ties += 1;
    } else {
      a.bothBad += 1;
      c.bothBad += 1;
    }
  }

  const rows = [...map.values()].map((r) => {
    if (r.votes > 0) {
      r.winRate = Math.round(((r.wins + r.ties * 0.5) / r.votes) * 100);
      // Laplace-smoothed rating around 1000, like an arena Elo proxy
      r.rating = Math.round(((r.wins + r.ties * 0.5 + 1) / (r.votes + 2)) * 1000);
    }
    return r;
  });

  rows.sort((x, y) => {
    if (y.votes !== x.votes) return y.votes - x.votes;
    if ((y.rating ?? 0) !== (x.rating ?? 0)) return (y.rating ?? 0) - (x.rating ?? 0);
    return y.runs - x.runs;
  });

  return NextResponse.json({
    rows,
    totals: {
      battles: battles.length,
      voted: battles.filter((b) => b.winner).length,
      runs: runs.length,
    },
  });
}

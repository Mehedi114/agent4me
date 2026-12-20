import { NextResponse } from "next/server";
import { getBattle, listBattles, saveBattle, uid } from "@/lib/store";
import type { Battle } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ battles: listBattles(50) });
}

/** Save a completed side-by-side battle. */
export async function POST(req: Request) {
  try {
    const b = await req.json();
    const prompt = String(b.prompt ?? "").slice(0, 4000);
    const responseA = String(b.responseA ?? "");
    const responseB = String(b.responseB ?? "");
    if (!prompt) return NextResponse.json({ error: "prompt is required" }, { status: 400 });

    const battle: Battle = {
      id: uid(),
      prompt,
      modelA: String(b.modelA ?? "unknown"),
      providerA: b.providerA ? String(b.providerA) : undefined,
      modelB: String(b.modelB ?? "unknown"),
      providerB: b.providerB ? String(b.providerB) : undefined,
      responseA,
      responseB,
      createdAt: new Date().toISOString(),
    };
    saveBattle(battle);
    return NextResponse.json({ ok: true, battle });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "Save failed" }, { status: 500 });
  }
}

/** Cast a vote on a battle. */
export async function PATCH(req: Request) {
  try {
    const b = await req.json();
    const battle = getBattle(String(b.id ?? ""));
    if (!battle) return NextResponse.json({ error: "Battle not found" }, { status: 404 });
    const winner = String(b.winner ?? "");
    if (!["a", "b", "tie", "both_bad"].includes(winner))
      return NextResponse.json({ error: "Invalid vote" }, { status: 400 });

    const updated: Battle = {
      ...battle,
      winner: winner as Battle["winner"],
      votedAt: new Date().toISOString(),
    };
    saveBattle(updated);
    return NextResponse.json({ ok: true, battle: updated });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "Vote failed" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { listAgents, saveAgent, uid } from "@/lib/store";
import type { Agent } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ agents: listAgents() });
}

export async function POST(req: Request) {
  try {
    const b = await req.json();
    const name = String(b.name ?? "").trim();
    if (!name) return NextResponse.json({ error: "Name is required" }, { status: 400 });
    const now = new Date().toISOString();
    const agent: Agent = {
      id: uid(),
      name,
      emoji: String(b.emoji ?? "🤖").slice(0, 8) || "🤖",
      description: String(b.description ?? "").slice(0, 300),
      model: String(b.model ?? "demo-fast"),
      provider: b.provider ? String(b.provider) : undefined,
      system: String(
        b.system ??
          `You are ${name}, a capable AI agent. Be concise, accurate and helpful.`
      ),
      temperature: Number.isFinite(Number(b.temperature)) ? Number(b.temperature) : 0.7,
      maxTokens: b.maxTokens ? Number(b.maxTokens) : undefined,
      tools: Array.isArray(b.tools) ? b.tools.map(String) : [],
      createdAt: now,
      updatedAt: now,
    };
    saveAgent(agent);
    return NextResponse.json({ ok: true, agent });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "Failed to create agent" }, { status: 500 });
  }
}

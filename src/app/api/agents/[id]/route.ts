import { NextResponse } from "next/server";
import { deleteAgent, getAgent, saveAgent } from "@/lib/store";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const agent = getAgent(id);
  if (!agent) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ agent });
}

export async function PUT(req: Request, { params }: Params) {
  const { id } = await params;
  const agent = getAgent(id);
  if (!agent) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const b = await req.json();
    const next = {
      ...agent,
      name: b.name !== undefined ? String(b.name).trim() || agent.name : agent.name,
      emoji: b.emoji !== undefined ? String(b.emoji).slice(0, 8) || agent.emoji : agent.emoji,
      description: b.description !== undefined ? String(b.description).slice(0, 300) : agent.description,
      model: b.model !== undefined ? String(b.model) || agent.model : agent.model,
      provider: b.provider !== undefined ? (b.provider ? String(b.provider) : undefined) : agent.provider,
      system: b.system !== undefined ? String(b.system) : agent.system,
      temperature:
        b.temperature !== undefined && Number.isFinite(Number(b.temperature))
          ? Number(b.temperature)
          : agent.temperature,
      maxTokens: b.maxTokens !== undefined ? (b.maxTokens ? Number(b.maxTokens) : undefined) : agent.maxTokens,
      tools: b.tools !== undefined && Array.isArray(b.tools) ? b.tools.map(String) : agent.tools,
      updatedAt: new Date().toISOString(),
    };
    saveAgent(next);
    return NextResponse.json({ ok: true, agent: next });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "Update failed" }, { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params;
  if (!getAgent(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  deleteAgent(id);
  return NextResponse.json({ ok: true });
}

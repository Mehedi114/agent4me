import { NextResponse } from "next/server";
import { deleteConversation, getConversation, listMessages } from "@/lib/store";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const conversation = getConversation(id);
  if (!conversation) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ conversation, messages: listMessages(id) });
}

export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params;
  if (!getConversation(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  deleteConversation(id);
  return NextResponse.json({ ok: true });
}

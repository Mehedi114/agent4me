import { NextResponse } from "next/server";
import { clearAll, exportAll, importAll } from "@/lib/store";

export const dynamic = "force-dynamic";

/** GET → full JSON backup (providers keys included — keep it private). */
export async function GET() {
  return NextResponse.json({ data: exportAll(), exportedAt: new Date().toISOString() });
}

/** POST → restore from a backup object. */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const data = body?.data ?? body;
    if (!data || typeof data !== "object")
      return NextResponse.json({ error: "Invalid backup payload" }, { status: 400 });
    importAll(data);
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "Import failed" }, { status: 500 });
  }
}

/** DELETE → wipe everything. */
export async function DELETE() {
  clearAll();
  return NextResponse.json({ ok: true });
}

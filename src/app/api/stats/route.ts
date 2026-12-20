import { NextResponse } from "next/server";
import { listConversations, listRuns, stats } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ...stats(),
    recentRuns: listRuns(8),
    recentConversations: listConversations(5),
  });
}

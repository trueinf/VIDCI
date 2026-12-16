import { NextResponse } from "next/server";
import { getReputation } from "@/lib/db";
import { addComments, sendAsk, sendToBrief } from "@/lib/ship/reputation";

export async function GET(_req: Request, { params }: { params: Promise<{ creatorId: string }> }) {
  return NextResponse.json(getReputation((await params).creatorId));
}

/** { action: "ask", itemId, momentId } | { action: "brief", itemId } | { action: "comments", text } */
export async function POST(req: Request, { params }: { params: Promise<{ creatorId: string }> }) {
  const { creatorId } = await params;
  const b = (await req.json().catch(() => ({}))) as { action?: string; itemId?: string; momentId?: string; text?: string };
  const r = b.action === "ask" ? sendAsk(creatorId, String(b.itemId), b.momentId)
    : b.action === "brief" ? sendToBrief(creatorId, String(b.itemId))
    : b.action === "comments" ? await addComments(creatorId, String(b.text ?? "").slice(0, 30000))
    : { ok: false as const, error: "Unknown action." };
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 409 });
  return NextResponse.json(r.value);
}

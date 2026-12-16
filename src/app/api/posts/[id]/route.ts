import { NextResponse } from "next/server";
import { recordResult } from "@/lib/ship/performance";

/** Record a post's views: { views }. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const b = (await req.json().catch(() => ({}))) as { views?: number | string };
  const r = recordResult(id, Number(String(b.views ?? "").replace(/[,\s]/g, "")));
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 409 });
  return NextResponse.json(r.value);
}

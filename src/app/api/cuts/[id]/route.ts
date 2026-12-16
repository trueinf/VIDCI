import { NextResponse } from "next/server";
import { getCut } from "@/lib/db";
import { markPosted, postBlockers, toggleFix } from "@/lib/ship/review";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = getCut(Number((await params).id));
  if (!c) return NextResponse.json({ error: "Cut not found." }, { status: 404 });
  return NextResponse.json({ ...c, blockers: postBlockers(c) });
}

/** { action: "fix", index, value } marks a fix done; { action: "post" } posts the cut. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const b = (await req.json().catch(() => ({}))) as { action?: string; index?: number; value?: boolean };
  const r = b.action === "fix" ? toggleFix(id, Number(b.index), Boolean(b.value))
    : b.action === "post" ? markPosted(id)
    : { ok: false as const, error: "Unknown action." };
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 409 });
  return NextResponse.json(r.value);
}

import { NextResponse } from "next/server";
import { castVote } from "@/lib/creator";

/** The creator's gut check. "Not me" also teaches the fingerprint: the concept is added to the creator's rejected list. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { vote?: string | null };
  if (body.vote !== "yes" && body.vote !== "no" && body.vote !== null && body.vote !== undefined) {
    return NextResponse.json({ error: 'vote must be "yes", "no" or null.' }, { status: 400 });
  }
  const r = castVote(Number(id), body.vote ?? null);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 404 });
  return NextResponse.json({ ok: true, vote: r.value });
}

import { NextResponse } from "next/server";
import { getCreator, getIdea, saveCreator, setVote } from "@/lib/db";

/** The creator's gut check. "Not me" also teaches the fingerprint: the concept is added to the creator's rejected list. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const idea = getIdea(Number(id));
  if (!idea) return NextResponse.json({ error: "Idea not found." }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { vote?: string | null };
  if (body.vote !== "yes" && body.vote !== "no" && body.vote !== null && body.vote !== undefined) {
    return NextResponse.json({ error: 'vote must be "yes", "no" or null.' }, { status: 400 });
  }
  const vote = body.vote ?? null;
  setVote(idea.id, vote);

  const creator = getCreator(idea.creatorId);
  if (creator) {
    const rest = creator.rejected.filter((c) => c !== idea.concept);
    creator.rejected = vote === "no" ? [...rest, idea.concept] : rest;
    saveCreator(creator);
  }
  return NextResponse.json({ ok: true, vote });
}

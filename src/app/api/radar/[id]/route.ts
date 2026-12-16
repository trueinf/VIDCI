import { NextResponse } from "next/server";
import { getCandidate } from "@/lib/radar/store";
import { createFromCandidate, dismissCandidate, mergeCandidate, reopenCandidate } from "@/lib/radar/actions";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = getCandidate(id);
  if (!c) return NextResponse.json({ error: "Candidate not found." }, { status: 404 });
  return NextResponse.json(c);
}

/** A person decides each candidate: make it a moment, add it to one that exists, dismiss it, or reopen a dismissed one. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!getCandidate(id)) return NextResponse.json({ error: "Candidate not found." }, { status: 404 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const str = (k: string) => (typeof b[k] === "string" ? (b[k] as string) : undefined);
  const r =
    b.action === "create" ? createFromCandidate(id, { name: str("name"), win: str("win"), peak: str("peak"), aud: str("aud") })
    : b.action === "merge" ? mergeCandidate(id, str("momentId"))
    : b.action === "dismiss" ? dismissCandidate(id)
    : b.action === "reopen" ? reopenCandidate(id)
    : null;
  if (!r) return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 409 });
  return NextResponse.json(r.value);
}

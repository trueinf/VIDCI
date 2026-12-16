import { NextResponse } from "next/server";
import { getNote } from "@/lib/db";
import { approve, recordOutcome, reject, requestChanges, setLevel, type Result } from "@/lib/scout";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const note = getNote(id);
  if (!note) return NextResponse.json({ error: "Note not found." }, { status: 404 });
  return NextResponse.json(note);
}

/** Reviewer actions on a note: move it on the ladder, approve, request changes, reject, or score the outcome. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { action?: string; level?: number; text?: string; outcome?: string };
  const text = typeof b.text === "string" ? b.text : "";
  let r: Result;
  switch (b.action) {
    case "level": r = setLevel(id, Number(b.level)); break;
    case "approve": r = approve(id, text); break;
    case "changes": r = requestChanges(id, text); break;
    case "reject": r = reject(id, text); break;
    case "outcome":
      if (b.outcome !== "confirmed" && b.outcome !== "wrong") return NextResponse.json({ error: "Outcome must be confirmed or wrong." }, { status: 400 });
      r = recordOutcome(id, b.outcome);
      break;
    default:
      return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  }
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 409 });
  return NextResponse.json(r.value);
}

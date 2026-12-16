import { NextResponse } from "next/server";
import { getMoment, getNote, saveMoment } from "@/lib/db";

/** The human gate: a moment reaches the engine only after a person approves it. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const m = getMoment(id);
  if (!m) return NextResponse.json({ error: "Moment not found." }, { status: 404 });
  // A moment raised by a scout is approved through its note, so the claim is checked first.
  if (m.scout && getNote(m.scout)?.status !== "approved") {
    return NextResponse.json({ error: `This moment comes from scout note ${m.scout}. Review it on the Scout page.` }, { status: 409 });
  }
  const body = (await req.json().catch(() => ({}))) as { approved?: boolean };
  m.status = body.approved === false ? "pending" : "approved";
  saveMoment(m);
  return NextResponse.json({ id: m.id, status: m.status });
}

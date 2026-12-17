import { NextResponse } from "next/server";
import { placeShort } from "@/lib/geo";
import { askQuestion, stageLabel } from "@/lib/viewer";

/** A viewer's question: the videos that already answer it, or where it was sent so a creator answers it next. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const question = typeof b.question === "string" ? b.question : "";
  const place = typeof b.place === "string" ? b.place.slice(0, 60) : "";
  const r = await askQuestion(question, place);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  // Only what a viewer may see: no scores, briefs or internal notes.
  const found = r.value.found.map((a) => ({
    question: a.question, title: a.idea.title, creator: a.creator.name, handle: a.creator.handle,
    place: placeShort(a.geo), status: stageLabel(a), moment: a.moment.name,
  }));
  return NextResponse.json({ found, routed: r.value.routed ? { count: r.value.routed.count } : null });
}

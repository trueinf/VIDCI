import { NextResponse } from "next/server";
import { getLatestScripts } from "@/lib/db";
import { writeScript } from "@/lib/engine/script";

export async function GET() {
  return NextResponse.json(getLatestScripts());
}

/** Write a script for a kept idea; with a note, write the next version. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { ideaId?: number; note?: string };
  const r = await writeScript(Number(b.ideaId), typeof b.note === "string" ? b.note.slice(0, 500) : "");
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 409 });
  return NextResponse.json(r.value, { status: 201 });
}

import { NextResponse } from "next/server";
import { getCuts } from "@/lib/db";
import { uploadCut } from "@/lib/ship/review";

export async function GET() {
  return NextResponse.json(getCuts());
}

/** Upload a cut of a ready script: the first cut, or the next one after fixes. An optional shot log lets Claude review it. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { scriptId?: number; shotLog?: string };
  const r = await uploadCut(Number(b.scriptId), typeof b.shotLog === "string" ? b.shotLog.slice(0, 6000) : "");
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 409 });
  return NextResponse.json(r.value, { status: 201 });
}

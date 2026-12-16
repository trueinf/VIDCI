import { NextResponse } from "next/server";
import { getExperiments } from "@/lib/db";
import { startExperiment } from "@/lib/engine/compare";

export async function GET() {
  return NextResponse.json(getExperiments());
}

/** Start a setup comparison: { mode: "replay" } replays Dry Run 1; { mode: "live", momentId } writes new ideas with Claude. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { mode?: string; momentId?: string };
  const r = startExperiment(b.mode === "live" ? "live" : "replay", String(b.momentId ?? ""));
  if ("error" in r) return NextResponse.json(r, { status: 409 });
  return NextResponse.json(r, { status: 202 });
}

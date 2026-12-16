import { NextResponse } from "next/server";
import { getRuns } from "@/lib/db";
import { startRun } from "@/lib/engine/run";

export async function GET() {
  return NextResponse.json(getRuns());
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { momentId?: string; mode?: string };
  if (!body.momentId) return NextResponse.json({ error: "momentId is required." }, { status: 400 });
  const result = startRun(body.momentId, body.mode === "offline" ? "offline" : "auto");
  if ("error" in result) return NextResponse.json(result, { status: 409 });
  return NextResponse.json(result, { status: 202 });
}

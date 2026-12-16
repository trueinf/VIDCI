import { NextResponse } from "next/server";
import { saveWeights } from "@/lib/db";
import type { Weights } from "@/lib/types";

export async function PUT(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Partial<Weights>;
  const keys: Array<keyof Weights> = ["f", "n", "m", "s", "e"];
  const w = {} as Weights;
  for (const k of keys) {
    const v = Number(body[k]);
    if (!Number.isFinite(v) || v < 0 || v > 50) return NextResponse.json({ error: `Weight ${k} must be between 0 and 50.` }, { status: 400 });
    w[k] = Math.round(v);
  }
  saveWeights(w);
  return NextResponse.json(w);
}

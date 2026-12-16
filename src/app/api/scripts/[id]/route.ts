import { NextResponse } from "next/server";
import { getScript } from "@/lib/db";
import { scriptView, tick } from "@/lib/engine/script";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sc = getScript(Number(id));
  if (!sc) return NextResponse.json({ error: "Script not found." }, { status: 404 });
  const { checks, ready } = scriptView(sc);
  return NextResponse.json({ ...sc, checks, ready });
}

/** A person signs off a human check: { key, value }. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { key?: string; value?: boolean };
  const r = tick(Number(id), String(b.key ?? ""), b.value !== false);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 409 });
  return NextResponse.json(r.value);
}

import { NextResponse } from "next/server";
import { getCreator, saveCreator } from "@/lib/db";

/** Add or clear hard boundaries a creator (or ops) set on top of the fingerprint. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = getCreator(id);
  if (!c) return NextResponse.json({ error: "Creator not found." }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { term?: string };
  const term = String(body.term ?? "").trim().toLowerCase().slice(0, 60);
  if (!term) return NextResponse.json({ error: "Type a topic to add." }, { status: 400 });
  if (!c.extraBoundary.includes(term)) c.extraBoundary.push(term);
  saveCreator(c);
  return NextResponse.json(c.extraBoundary);
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = getCreator(id);
  if (!c) return NextResponse.json({ error: "Creator not found." }, { status: 404 });
  c.extraBoundary = [];
  saveCreator(c);
  return NextResponse.json([]);
}

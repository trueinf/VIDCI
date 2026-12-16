import { NextResponse } from "next/server";
import { getCreator, saveCreator } from "@/lib/db";

/** Add a past post to a creator's fingerprint examples. Angles that copy one are dropped. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = getCreator(id);
  if (!c) return NextResponse.json({ error: "Creator not found." }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { title?: string };
  const title = String(body.title ?? "").trim().slice(0, 140);
  if (title.length < 4) return NextResponse.json({ error: "Type the post's title." }, { status: 400 });
  c.examples = [...(c.examples ?? []).filter((e) => e !== title), title];
  saveCreator(c);
  return NextResponse.json(c.examples);
}

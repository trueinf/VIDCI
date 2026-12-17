import { NextResponse } from "next/server";
import { getNotes } from "@/lib/db";
import { submitNote } from "@/lib/scout";

export async function GET() {
  return NextResponse.json(getNotes());
}

/** A scout sends a field note. It is tagged (by Claude when configured) and lands in the inbox as unconfirmed. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const str = (k: string) => (typeof b[k] === "string" ? (b[k] as string) : "");
  const r = await submitNote({
    scoutId: str("scoutId"), type: str("type"), text: str("text"), claim: str("claim"), place: str("place"),
    voice: str("voice").slice(0, 60), linked: b.linked === true,
  });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json(r.value, { status: 201 });
}

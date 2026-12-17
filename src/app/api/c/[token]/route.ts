import { NextResponse } from "next/server";
import { act, creatorForToken, type CreatorAction } from "@/lib/creator";

const num = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : NaN);

/** Everything a creator does from their private link. Each action checks that the idea, script or cut is theirs. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const creator = creatorForToken(token);
  if (!creator) return NextResponse.json({ error: "This link is not valid. Ask the VidCi team for a new one." }, { status: 404 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  let a: CreatorAction;
  switch (b.action) {
    case "vote":
      if (b.vote !== "yes" && b.vote !== "no" && b.vote !== null) return NextResponse.json({ error: 'vote must be "yes", "no" or null.' }, { status: 400 });
      a = { action: "vote", ideaId: num(b.ideaId), vote: b.vote };
      break;
    case "write": a = { action: "write", ideaId: num(b.ideaId), note: typeof b.note === "string" ? b.note.slice(0, 600) : "" }; break;
    case "signoff": a = { action: "signoff", scriptId: num(b.scriptId), value: b.value === true }; break;
    case "upload": a = { action: "upload", scriptId: num(b.scriptId), shotLog: typeof b.shotLog === "string" ? b.shotLog : "" }; break;
    case "fix": a = { action: "fix", cutId: num(b.cutId), index: num(b.index), value: b.value === true }; break;
    case "post": a = { action: "post", cutId: num(b.cutId) }; break;
    default: return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  }
  const r = await act(creator, a);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 409 });
  return NextResponse.json({ ok: true });
}

import { NextResponse } from "next/server";
import { getCandidates, getFeeds, resetFeeds, saveFeeds } from "@/lib/radar/store";
import { scan } from "@/lib/radar/detect";
import { importFeed } from "@/lib/radar/importers";
import type { FeedKind } from "@/lib/types";

export async function GET() {
  return NextResponse.json({ feeds: getFeeds(), candidates: getCandidates() });
}

/** scan: look for new moments now. import: add a Trends CSV, calendar file or social CSV. reset: back to the sample feeds. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { action?: string; kind?: string; text?: string; fileName?: string };
  switch (b.action) {
    case "scan":
      return NextResponse.json(await scan());
    case "import": {
      if (b.kind !== "search" && b.kind !== "calendar" && b.kind !== "social") return NextResponse.json({ error: "Kind must be search, calendar or social." }, { status: 400 });
      if (typeof b.text !== "string" || !b.text.trim()) return NextResponse.json({ error: "Choose a file to import." }, { status: 400 });
      const r = importFeed(getFeeds(), b.kind as FeedKind, b.text, typeof b.fileName === "string" ? b.fileName.slice(0, 120) : "");
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
      saveFeeds(r.feeds);
      return NextResponse.json({ summary: r.summary });
    }
    case "reset":
      resetFeeds();
      return NextResponse.json({ summary: "Feeds reset to the sample data." });
    default:
      return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  }
}

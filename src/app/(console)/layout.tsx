import { Sidebar } from "@/components/Sidebar";
import { getMoments, getNotes } from "@/lib/db";
import { aiConfigured, modelName } from "@/lib/engine/providers";
import { getCandidates } from "@/lib/radar/store";

export const dynamic = "force-dynamic";

/** The operator console: every page with the sidebar. Creator pages (/c/...) sit outside it. */
export default function ConsoleLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const pending = getMoments().filter((m) => m.status !== "approved").length;
  const inbox = getNotes().filter((n) => n.status === "pending" || n.status === "changes").length;
  const radar = getCandidates().filter((c) => c.status === "new" && !c.matchId).length;
  return (
    <div className="app">
      <Sidebar live={aiConfigured()} model={modelName()} pendingMoments={pending} scoutInbox={inbox} radarInbox={radar} />
      <main className="main">{children}</main>
    </div>
  );
}

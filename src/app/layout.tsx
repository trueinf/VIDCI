import type { Metadata } from "next";
import { Instrument_Serif, Inter } from "next/font/google";
import { Sidebar } from "@/components/Sidebar";
import { aiConfigured, modelName } from "@/lib/engine/providers";
import { getMoments, getNotes } from "@/lib/db";
import { getCandidates } from "@/lib/radar/store";
import "./globals.css";

const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", variable: "--font-serif" });
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "VidCi",
  description: "A creator idea engine that gives every creator ideas nobody else got.",
};

export const dynamic = "force-dynamic";

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const pending = getMoments().filter((m) => m.status !== "approved").length;
  const inbox = getNotes().filter((n) => n.status === "pending" || n.status === "changes").length;
  const radar = getCandidates().filter((c) => c.status === "new" && !c.matchId).length;
  return (
    <html lang="en" className={`${serif.variable} ${inter.variable}`}>
      <body>
        <div className="app">
          <Sidebar live={aiConfigured()} model={modelName()} pendingMoments={pending} scoutInbox={inbox} radarInbox={radar} />
          <main className="main">{children}</main>
        </div>
      </body>
    </html>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./theme";

type Item = { href: string; label: string; badge?: number; soon?: string };

const SECTIONS: Array<[string, Item[]]> = [
  ["Discover", [
    { href: "/today", label: "Today" },
    { href: "/radar", label: "Radar" },
    { href: "/moments", label: "Moments" },
    { href: "/calendar", label: "Calendar" },
    { href: "/scout", label: "Scout" },
    { href: "/signals", label: "Signals" },
  ]],
  ["Make", [
    { href: "/creators", label: "Creators" },
    { href: "/run", label: "Moment run" },
    { href: "/ideas", label: "Ideas" },
    { href: "/scripts", label: "Scripts" },
  ]],
  ["Ship", [
    { href: "/review", label: "Review" },
    { href: "/performance", label: "Performance" },
    { href: "/reputation", label: "Reputation" },
  ]],
  ["Evidence", [{ href: "/runs", label: "Dry runs" }]],
  ["Audience", [{ href: "/watch", label: "Viewer app" }]],
];

export function Sidebar({ live, model, pendingMoments, scoutInbox, radarInbox = 0 }: { live: boolean; model: string; pendingMoments: number; scoutInbox: number; radarInbox?: number }) {
  const path = usePathname();
  const active = (href: string) => path === href || path.startsWith(`${href}/`);
  return (
    <aside className="side">
      <div className="brand">VidCi</div>
      <div className="brand-sub">December Season 2026</div>
      <nav aria-label="VidCi" style={{ display: "contents" }}>
        {SECTIONS.map(([title, items]) => (
          <div key={title} style={{ display: "contents" }}>
            <div className="ns">{title}</div>
            {items.map((it) =>
              it.soon ? (
                <span key={it.href} className="nv off">
                  {it.label} <span className="soon">{it.soon}</span>
                </span>
              ) : (
                <Link key={it.href} href={it.href} className={`nv${active(it.href) ? " on" : ""}`}>
                  {it.label}
                  {it.href === "/moments" && pendingMoments > 0 ? (
                    <span className="pill gold" title="Moments waiting for approval">{pendingMoments}</span>
                  ) : null}
                  {it.href === "/radar" && radarInbox > 0 ? (
                    <span className="pill gold" title="Detected moments waiting for a decision">{radarInbox}</span>
                  ) : null}
                  {it.href === "/scout" && scoutInbox > 0 ? (
                    <span className="pill gold" title="Scout notes waiting for review">{scoutInbox}</span>
                  ) : null}
                </Link>
              ),
            )}
          </div>
        ))}
      </nav>
      <div className="side-foot">
        <ThemeToggle />
        <Link href="/" className="nv">About VidCi</Link>
      </div>
      <div className="mode">
        {live ? (
          <span className="pill ok" style={{ alignSelf: "flex-start" }}>Live · {model}</span>
        ) : (
          <span className="pill gold" style={{ alignSelf: "flex-start" }}>Offline mode</span>
        )}
        <span>{live ? `Live calls go to ${model.startsWith("claude") ? "Claude" : "OpenAI"}.` : "No API key: runs replay the MVP's stored ideas."}</span>
      </div>
    </aside>
  );
}

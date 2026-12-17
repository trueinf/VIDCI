import Link from "next/link";
import { CandidateActions, ImportForm, ReopenButton, ScanButton } from "@/components/radar";
import { getCreators, getMoments } from "@/lib/db";
import { getCandidates, getFeeds } from "@/lib/radar/store";
import { aiConfigured } from "@/lib/engine/providers";
import { asOf, searchSpikes, short, socialSurges, upcomingEvents } from "@/lib/radar/detect";
import type { Candidate, Evidence } from "@/lib/types";

export const dynamic = "force-dynamic";

const SOURCE: Record<Evidence["source"], [string, string]> = {
  search: ["acc", "Search"],
  social: ["gold", "Social"],
  calendar: ["ok", "Calendar"],
  scout: ["warn", "Scout"],
};
const DECIDED: Record<Exclude<Candidate["status"], "new">, [string, string]> = {
  created: ["ok", "Became"],
  merged: ["acc", "Added to"],
  dismissed: ["", "Dismissed"],
};

export default function RadarPage() {
  const today = asOf();
  const feeds = getFeeds();
  const candidates = getCandidates();
  const moments = getMoments();
  const creators = getCreators();
  const open = candidates.filter((c) => c.status === "new").sort((a, b) => Number(!!a.matchId) - Number(!!b.matchId) || b.confidence - a.confidence);
  const decided = candidates.filter((c) => c.status !== "new").sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? ""));
  const moving = {
    search: searchSpikes(feeds.search, today),
    social: socialSurges(feeds.social, today),
    calendar: upcomingEvents(feeds.calendar, today),
  };
  const nameOf = (id: string) => creators.find((c) => c.id === id)?.name ?? "No owner yet";
  const momentName = (id: string | null) => moments.find((m) => m.id === id)?.name ?? "";

  return (
    <>
      <header className="vh">
        <div>
          <div className="eyebrow">Discover</div>
          <h1>Radar</h1>
          <p className="sub">
            Radar reads search trends, event calendars and social posts, and finds moments before they peak. What moves in more than one feed
            counts for more. A person decides every candidate: nothing becomes a moment on its own.
          </p>
        </div>
      </header>

      <section className="stats" aria-label="Feeds">
        <div className="stat"><div className="l">Search queries</div><div className="v">{feeds.search.length}</div><div className="n">{moving.search.length} spiking · {feeds.sources.search}</div></div>
        <div className="stat"><div className="l">Calendar events</div><div className="v">{feeds.calendar.length}</div><div className="n">{moving.calendar.length} in the next 45 days · {feeds.sources.calendar}</div></div>
        <div className="stat"><div className="l">Hashtags</div><div className="v">{feeds.social.length}</div><div className="n">{moving.social.length} surging · {feeds.sources.social}</div></div>
        <div className="stat"><div className="l">Waiting for a decision</div><div className="v">{open.length}</div><div className="n">as of {short(today)} · {decided.length} decided</div></div>
      </section>

      <div className="cols">
        <div className="card" style={{ flex: "2 1 420px" }}>
          <div className="ct">What is moving now</div>
          <table className="t">
            <thead><tr><th scope="col">Feed</th><th scope="col">What</th><th scope="col">Why it counts</th></tr></thead>
            <tbody>
              {[...moving.search, ...moving.social, ...moving.calendar].map((h) => (
                <tr key={`${h.source}-${h.label}`}>
                  <td><span className={`pill ${SOURCE[h.source][0]}`}>{SOURCE[h.source][1]}</span></td>
                  <td>{h.label}</td>
                  <td>{h.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="foot">
            A search query counts when its last two weeks run at least 2× the six weeks before. A hashtag counts at 2× its usual daily posts and
            30 a day. An event counts from 45 days out.
          </p>
          <ScanButton live={aiConfigured()} />
        </div>
        <div className="card" style={{ flex: "1 1 280px" }}>
          <ImportForm />
        </div>
      </div>

      <div className="sec"><h2 className="serif" style={{ margin: 0, fontSize: 26 }}>Candidates</h2></div>
      {open.length === 0 && (
        <div className="card sunk"><p className="sub" style={{ margin: 0 }}>Nothing is waiting. Scan to look for new moments in the feeds.</p></div>
      )}
      {open.map((c) => (
        <article key={c.id} className="card" style={!c.matchId ? { borderColor: "var(--gold)", borderStyle: "dashed" } : undefined}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div className="ct">{c.id} · {c.draft.win} · peak {c.draft.peak} · {c.draft.phase} · saturation {c.draft.sat} · drafted by {c.draftedBy}</div>
              <h3 className="serif" style={{ margin: "2px 0 0", fontSize: 28, lineHeight: 1.1 }}>{c.draft.name}</h3>
              {c.draft.ctx && <p className="sub" style={{ margin: "4px 0 0" }}>{c.draft.ctx}</p>}
            </div>
            <div className="row">
              <span className={`pill ${c.confidence >= 75 ? "ok" : c.confidence >= 55 ? "gold" : ""}`}>Confidence {c.confidence}</span>
              {c.matchId ? <span className="pill acc">Looks like {c.matchId}</span> : <span className="pill gold">New</span>}
            </div>
          </div>
          {c.matchId && <p className="note gold">{c.matchWhy} Adding its evidence to that moment is usually right.</p>}

          <table className="t">
            <thead><tr><th scope="col">Evidence</th><th scope="col">What</th><th scope="col">Detail</th></tr></thead>
            <tbody>
              {c.evidence.map((e) => (
                <tr key={`${e.source}-${e.label}`}>
                  <td><span className={`pill ${SOURCE[e.source][0]}`}>{SOURCE[e.source][1]}</span></td>
                  <td>{e.noteId ? <Link href={`/scout?note=${e.noteId}`}>{e.label}</Link> : e.label}</td>
                  <td>{e.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {!c.matchId && (
            <div className="g3">
              <div>
                <h4 className="ct">Audience needs</h4>
                <ul>{c.draft.needs.map((n) => <li key={n.question}>{n.question} <span className="foot">({n.audience} · {nameOf(n.owner)})</span></li>)}</ul>
              </div>
              <div>
                <h4 className="ct">Be careful</h4>
                <ul>{c.draft.sens.map((s) => <li key={s}>{s}</li>)}</ul>
              </div>
              <div>
                <h4 className="ct">Already overused</h4>
                <ul>{c.draft.over.map((s) => <li key={s}>{s}</li>)}</ul>
              </div>
            </div>
          )}

          <CandidateActions
            id={c.id}
            draft={{ name: c.draft.name, win: c.draft.win, peak: c.draft.peak, aud: c.draft.aud }}
            matchId={c.matchId}
            matchName={momentName(c.matchId)}
            moments={moments.map((m) => ({ id: m.id, name: m.name }))}
          />
        </article>
      ))}

      {decided.length > 0 && (
        <>
          <div className="sec"><h2 className="serif" style={{ margin: 0, fontSize: 26 }}>Decided</h2></div>
          <div className="card">
            <table className="t">
              <thead><tr><th scope="col">Candidate</th><th scope="col">Outcome</th><th scope="col">Evidence</th><th scope="col"><span className="sr-only">Action</span></th></tr></thead>
              <tbody>
                {decided.map((c) => {
                  const [tone, label] = DECIDED[c.status as keyof typeof DECIDED];
                  return (
                    <tr key={c.id}>
                      <td>{c.id} · {c.draft.name}</td>
                      <td>
                        <span className={`pill ${tone}`}>{label}</span>{" "}
                        {c.momentId && <Link href={`/moments#${c.momentId}`}>{c.momentId} {momentName(c.momentId)}</Link>}
                      </td>
                      <td>{[...new Set(c.evidence.map((e) => SOURCE[e.source][1]))].join(", ")}</td>
                      <td>
                        {c.status === "created" && c.momentId && <Link className="vb" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }} href={`/run?moment=${c.momentId}`}>Run</Link>}
                        {c.status === "dismissed" && <ReopenButton id={c.id} />}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

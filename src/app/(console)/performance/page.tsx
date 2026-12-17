import Link from "next/link";
import { ResultForm } from "@/components/ship";
import { getCreators, getLearnings } from "@/lib/db";
import { fmtRatio, fmtViews, LEARN_RATE, performanceStats } from "@/lib/ship/performance";

export default function Performance() {
  const s = performanceStats();
  const creators = getCreators();
  const nameOf = (id: string) => creators.find((c) => c.id === id)?.name ?? id;
  const learnings = getLearnings();
  const vidci = s.posts.filter((p) => p.source === "vidci");
  const history = s.posts.filter((p) => p.source === "history");
  const bandPill = (b: string | null) => (b ? <span className={`pill ${b === "Strong" ? "ok" : b === "Weak" ? "bad" : b === "Fair" ? "warn" : ""}`}>{b}</span> : <span className="foot">waiting</span>);

  return (
    <>
      <header className="vh">
        <div>
          <div className="eyebrow">Ship</div>
          <h1>Performance</h1>
          <p className="sub">Every post compared with the creator&apos;s own usual and with what the review predicted. Results move the signals the post used, so the next briefs change.</p>
        </div>
      </header>

      <section className="stats" aria-label="Results">
        <div className="stat"><div className="l">Views on VidCi posts</div><div className="v">{fmtViews(s.views)}</div><div className="n">{s.avgRatio === null ? "no results yet" : `${fmtRatio(s.avgRatio)} vs usual on average`}</div></div>
        <div className="stat"><div className="l">VidCi posts</div><div className="v">{s.vidciCount}</div><div className="n">{s.waiting} waiting for results</div></div>
        <div className="stat"><div className="l">Prediction hit rate</div><div className="v">{s.scored ? `${s.hits} of ${s.scored}` : "–"}</div><div className="n">{s.allScored} with history: {s.allHits} of {s.allScored}</div></div>
        <div className="stat"><div className="l">Learning rate</div><div className="v">{LEARN_RATE}</div><div className="n">how far one post moves a signal&apos;s lift</div></div>
      </section>

      <section className="card">
        <div className="ct">VidCi posts</div>
        {vidci.length === 0 ? (
          <p style={{ margin: 0 }}>Nothing posted yet. Post a reviewed cut from the <Link href="/review">Review</Link> page.</p>
        ) : (
          <table className="t">
            <thead><tr><th>Post</th><th>Creator</th><th className="num">Views</th><th className="num">Vs usual</th><th>Predicted</th><th>Actual</th></tr></thead>
            <tbody>
              {vidci.map((p) => (
                <tr key={p.id}>
                  <td>
                    <b style={{ fontWeight: 500 }}>{p.title}</b>
                    <div className="foot">{p.momentId} · cites {p.cites.join(", ") || "no signals"}</div>
                    {p.learned.length > 0 && <ul className="foot" style={{ margin: "6px 0 0", paddingLeft: 16 }}>{p.learned.map((l) => <li key={l}>{l}</li>)}</ul>}
                  </td>
                  <td>{nameOf(p.creatorId)}</td>
                  <td className="num">{p.views === null ? <ResultForm postId={p.id} /> : fmtViews(p.views)}</td>
                  <td className="num">{p.ratio === null ? (p.views !== null ? "baseline" : p.usual ? `usual ${fmtViews(p.usual)}` : "no usual yet") : fmtRatio(p.ratio)}</td>
                  <td>{bandPill(p.predicted)}</td>
                  <td>{bandPill(p.actual)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="foot" style={{ marginTop: 8 }}>
          Bands against the creator&apos;s usual: Strong +25% or more, Solid −5% or better, Fair down to −25%, Weak below that. Each result moves the lift of every signal the post cited
          {" "}{LEARN_RATE * 100}% of the way toward what the post did; an active signal that falls below 1.1× turns Fading and leaves the briefs. Scout calls are scored by a person on the Scout page.
        </p>
      </section>

      <div className="cols">
        <section className="card" style={{ flex: "1 1 380px" }}>
          <div className="ct">What VidCi learnt</div>
          <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6 }}>
            {learnings.map((l, i) => <li key={i} style={{ fontSize: 14 }}>{l.text} <span className="foot">{l.at.slice(0, 10)}</span></li>)}
          </ul>
        </section>
        <section className="card" style={{ flex: "1 1 380px" }}>
          <div className="ct">Before VidCi · Vikram&apos;s November posts (sample data from the MVP)</div>
          <table className="t">
            <thead><tr><th>Post</th><th className="num">Views</th><th className="num">Vs usual</th><th>Predicted</th><th>Actual</th></tr></thead>
            <tbody>
              {history.map((p) => (
                <tr key={p.id}><td>{p.title}</td><td className="num">{fmtViews(p.views ?? 0)}</td><td className="num">{p.ratio !== null ? fmtRatio(p.ratio) : ""}</td><td>{bandPill(p.predicted)}</td><td>{bandPill(p.actual)}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}

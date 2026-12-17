import Link from "next/link";
import { ApproveButton } from "@/components/client";
import { getCreators, getMoments, getSignals } from "@/lib/db";
import { geoOf, placeShort } from "@/lib/geo";

export default function Moments() {
  const moments = getMoments();
  const creators = getCreators();
  const signals = getSignals();
  const nameOf = (id: string) => creators.find((c) => c.id === id)?.name ?? id;
  const sig = (id: string) => signals.find((s) => s.id === id);

  return (
    <>
      <header className="vh">
        <div>
          <div className="eyebrow">Discover</div>
          <h1>Moments</h1>
          <p className="sub">What is happening, when, and what to avoid. A moment reaches the engine only after a person approves it. Need gap = asked × (6 − answered well).</p>
        </div>
        <Link className="btn ghost" href="/calendar">Open the calendar</Link>
      </header>
      {moments.map((m) => (
        <article key={m.id} id={m.id} className="card" style={m.status !== "approved" ? { borderColor: "var(--gold)", borderStyle: "dashed" } : undefined}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div className="ct">{m.id} · {placeShort(geoOf(m))} · {m.win} · peak {m.peak} · {m.phase} · saturation {m.sat}</div>
              <h2 className="serif" style={{ margin: "2px 0 0", fontSize: 30, lineHeight: 1.1 }}>{m.name}</h2>
              <p className="sub" style={{ margin: "4px 0 0" }}>{m.aud}</p>
            </div>
            <div className="row">
              <span className={`pill ${m.status === "approved" ? "ok" : "gold"}`}>{m.status === "approved" ? "Approved" : "Pending approval"}</span>
              {m.status === "approved" && <Link className="btn" href={`/run?moment=${m.id}`}>Run</Link>}
              {m.scout ? (
                <Link className={m.status === "approved" ? "vb" : "btn"} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }} href={`/scout?note=${m.scout}`}>
                  {m.status === "approved" ? `Scout note ${m.scout}` : `Review scout note ${m.scout}`}
                </Link>
              ) : (
                <ApproveButton id={m.id} approved={m.status === "approved"} />
              )}
            </div>
          </div>
          {m.ctx && <p className="note gold">{m.scout ? `Scout ${m.scout}: ` : ""}{m.ctx}</p>}
          {m.facts && m.facts.length > 0 && (
            <div className="note ok">
              <b>Ground facts from scouts</b>, added to every brief: {m.facts.join(" ")}
            </div>
          )}
          <div className="g3">
            <div>
              <div className="ct">Sensitivities</div>
              <ul>{m.sens.map((s) => <li key={s}>{s}</li>)}</ul>
            </div>
            <div>
              <div className="ct">Overused angles</div>
              <ul>{m.over.map((s) => <li key={s}>{s}</li>)}</ul>
            </div>
            <div>
              <div className="ct">Linked signals</div>
              <div className="chips" style={{ marginTop: 6 }}>
                {m.linked.map((id) => <span key={id} className="sig" title={sig(id)?.name}>{id}</span>)}
              </div>
              <p className="foot" style={{ marginTop: 6 }}>Routing: {m.route === "owners" ? "need owners only" : "every creator"}</p>
            </div>
          </div>
          {m.needs.length > 0 && (
            <div className="scroll">
              <table className="t">
                <thead><tr><th>Audience</th><th>Question they ask</th><th className="num">Asked</th><th className="num">Answered well</th><th className="num">Gap</th><th>Owner</th></tr></thead>
                <tbody>
                  {[...m.needs].sort((a, b) => b.asked * (6 - b.answered) - a.asked * (6 - a.answered)).map((n) => (
                    <tr key={n.audience + n.question}>
                      <th scope="row">{n.audience}</th>
                      <td>{n.question}</td>
                      <td className="num">{n.asked}</td>
                      <td className="num">{n.answered}</td>
                      <td className="num"><b>{n.asked * (6 - n.answered)}</b></td>
                      <td>{nameOf(n.owner)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>
      ))}
    </>
  );
}

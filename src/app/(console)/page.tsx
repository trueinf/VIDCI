import Link from "next/link";
import { getCreators, getLatestDoneRun, getMoments, getRuns, getSignals } from "@/lib/db";

export default function Today() {
  const moments = getMoments();
  const signals = getSignals();
  const creators = getCreators();
  const runs = getRuns().slice(0, 5);
  const pending = moments.filter((m) => m.status !== "approved");
  const live = signals.filter((s) => s.status === "Active" || s.status === "Emerging");
  const claimed = moments.reduce((n, m) => n + (getLatestDoneRun(m.id)?.metrics?.kept ?? 0), 0);
  const nameOf = (id: string) => moments.find((m) => m.id === id)?.name ?? id;

  return (
    <>
      <header className="vh">
        <div>
          <div className="eyebrow">Today · Chennai December Music Season</div>
          <h1>Every creator gets ideas nobody else got.</h1>
          <p className="sub">The data decides, the AI explains. Run a moment to give each creator their own ideas.</p>
        </div>
        <Link className="btn" href="/run">Start a moment run</Link>
      </header>

      <section className="stats" aria-label="Season at a glance">
        <div className="stat"><div className="l">Moments approved</div><div className="v">{moments.length - pending.length}</div><div className="n">{pending.length} waiting for a person</div></div>
        <div className="stat"><div className="l">Live signals</div><div className="v">{live.length}</div><div className="n">of {signals.length}; fading and weak are never used</div></div>
        <div className="stat"><div className="l">Creators</div><div className="v">{creators.length}</div><div className="n">each with a fingerprint</div></div>
        <div className="stat"><div className="l">Ideas claimed</div><div className="v">{claimed}</div><div className="n">in the ledger across moments</div></div>
      </section>

      {pending.length > 0 && (
        <div className="card" style={{ borderColor: "var(--gold)" }}>
          <div className="ct">Waiting for approval</div>
          {pending.map((m) => (
            <div key={m.id} className="row" style={{ justifyContent: "space-between" }}>
              <div>
                <b>{m.name}</b> <span className="pill gold">Raised by scout {m.scout ?? ""}</span>
                <p className="sub" style={{ margin: 0 }}>{m.ctx}</p>
              </div>
              <Link className="vb" href={m.scout ? `/scout?note=${m.scout}` : `/moments#${m.id}`} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>Review</Link>
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <div className="ct">Moments this season</div>
        <div className="mchips">
          {moments.map((m) => (
            <Link key={m.id} href={m.status === "approved" ? `/run?moment=${m.id}` : m.scout ? `/scout?note=${m.scout}` : `/moments#${m.id}`} className={`mchip${m.status !== "approved" ? " pend" : ""}`}>
              <span>{m.id} · {m.win} · {m.phase}</span>
              <b>{m.name}</b>
              <span>{m.status === "approved" ? `Saturation ${m.sat} · ${m.needs.length} needs` : "Pending approval"}</span>
            </Link>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="ct">Recent runs</div>
        {runs.length === 0 ? (
          <p className="sub" style={{ margin: 0 }}>No runs yet. Try <Link href="/run?moment=MOM-03">Sabha canteen openings</Link>: it works offline too.</p>
        ) : (
          <div className="scroll">
            <table className="t">
              <thead><tr><th>Run</th><th>Moment</th><th>Mode</th><th>Status</th><th className="num">Ideas kept</th><th className="num">Collisions fixed</th></tr></thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id}>
                    <th scope="row"><Link href={r.status === "done" ? `/ideas?run=${r.id}` : `/run?moment=${r.momentId}`}>#{r.id}</Link></th>
                    <td>{nameOf(r.momentId)}</td>
                    <td>{r.mode === "live" ? "Live" : "Offline"}</td>
                    <td><span className={`pill ${r.status === "done" ? "ok" : r.status === "failed" ? "bad" : "acc"}`}>{r.status === "done" ? "Done" : r.status === "failed" ? "Failed" : "Running"}</span></td>
                    <td className="num">{r.metrics?.kept ?? "—"}</td>
                    <td className="num">{r.metrics?.collisionsFound ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

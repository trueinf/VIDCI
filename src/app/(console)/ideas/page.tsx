import Link from "next/link";
import { VoteButtons } from "@/components/client";
import { ScriptButton } from "@/components/scripts";
import { getCreators, getIdeas, getMoment, getRun, getRuns, getScriptVersions, getSignals } from "@/lib/db";

const COMP_LABEL: Record<string, string> = { f: "Fit", n: "Need", m: "Moment", s: "Signal", e: "Feasible", lit: "Literal title", rot: "Facet used twice" };

export default async function Ideas({ searchParams }: { searchParams: Promise<{ run?: string; creator?: string }> }) {
  const sp = await searchParams;
  const run = sp.run ? getRun(Number(sp.run)) : getRuns().find((r) => r.status === "done") ?? null;
  if (!run || run.status !== "done") {
    return (
      <>
        <header className="vh"><div><div className="eyebrow">Make</div><h1>Ideas</h1></div></header>
        <div className="card">
          <p style={{ margin: 0 }}>{run ? "This run has not finished yet." : "No finished runs yet."} <Link href="/run">Start a moment run</Link> to fill the ledger.</p>
        </div>
      </>
    );
  }

  const moment = getMoment(run.momentId)!;
  const signals = getSignals();
  const creators = getCreators().filter((c) => run.summary.some((s) => s.creatorId === c.id));
  const creator = creators.find((c) => c.id === sp.creator) ?? creators[0];
  const summary = run.summary.find((s) => s.creatorId === creator.id)!;
  const ideas = getIdeas(run.id, creator.id);
  const kept = ideas.filter((i) => i.status === "kept").sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
  const dropped = ideas.filter((i) => i.status === "dropped");
  const reserve = ideas.filter((i) => i.status === "reserve");
  const sigName = (id: string) => signals.find((s) => s.id === id);
  const href = (cid: string) => `/ideas?run=${run.id}&creator=${cid}`;

  return (
    <>
      <header className="vh">
        <div>
          <div className="eyebrow">Ideas · run #{run.id} · {moment.name} · {run.mode === "live" ? "live" : "offline replay"}</div>
          <h1>{creator.name}’s ideas</h1>
          <p className="sub">{creator.thesis}</p>
        </div>
        <label className="fld">
          Run
          <span className="row">
            {getRuns().filter((r) => r.status === "done").slice(0, 6).map((r) => (
              <Link key={r.id} className={`vb${r.id === run.id ? " on" : ""}`} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }} href={`/ideas?run=${r.id}&creator=${creator.id}`}>#{r.id} {r.momentId}</Link>
            ))}
          </span>
        </label>
      </header>

      <nav className="row" aria-label="Choose a creator">
        {creators.map((c) => {
          const s = run.summary.find((x) => x.creatorId === c.id)!;
          return (
            <Link key={c.id} href={href(c.id)} className={`vb${c.id === creator.id ? " on" : ""}`} style={{ display: "inline-flex", alignItems: "center", gap: 6, textDecoration: "none" }} aria-current={c.id === creator.id ? "page" : undefined}>
              {c.name} <span style={{ opacity: 0.7, fontWeight: 400 }}>{s.kept}</span>
            </Link>
          );
        })}
      </nav>

      <section className="stats" aria-label="This creator in this run">
        <div className="stat"><div className="l">Angles written</div><div className="v">{summary.written}</div><div className="n">{summary.regenerated ? "includes one regeneration" : "first pass"}</div></div>
        <div className="stat"><div className="l">Dropped by checks</div><div className="v">{summary.dropped}</div><div className="n">rules, boundaries, signals, fit</div></div>
        <div className="stat"><div className="l">Lost to the ledger</div><div className="v">{summary.ledgerDrops}</div><div className="n">another creator claimed it first</div></div>
        <div className="stat"><div className="l">Kept and claimed</div><div className="v">{summary.kept}</div><div className="n">only {creator.name} got these</div></div>
      </section>

      {summary.need && <p className="note gold"><b>Owned need.</b> {summary.need}</p>}

      {kept.map((i) => (
        <article key={i.id} className="idea">
          <div className="ir">
            <div className="rank">{i.rank}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <h3>{i.title}</h3>
              <p>{i.angle}</p>
              {i.hook && <p style={{ fontSize: 14 }}><b>Hook.</b> {i.hook}</p>}
              {i.whyNow && <p style={{ fontSize: 14, color: "var(--mut)" }}><b>Why now.</b> {i.whyNow}</p>}
              <div className="chips">
                <span className={`pill ${i.kind === "stretch" ? "acc" : ""}`}>{i.kind === "stretch" ? "Stretch" : "On brand"}</span>
                {i.format && <span className="pill">{i.format}</span>}
                {i.cites.map((c) => <span key={c} className="sig" title={sigName(c) ? `${sigName(c)!.name} · ${sigName(c)!.lift}× ${sigName(c)!.metric}` : c}>{c}</span>)}
                <span className="chk">✓ Passed all checks</span>
                <span className="foot">Concept: {i.concept}{i.facet ? ` · facet: ${i.facet}` : ""}</span>
              </div>
            </div>
            <div className="isc">
              <b>{i.score}</b>
              <span>score</span>
              {i.comps && (
                <div className="foot" style={{ marginTop: 6, lineHeight: 1.5 }}>
                  {Object.entries(i.comps).filter(([k, v]) => !["lit", "rot"].includes(k) || v).map(([k, v]) => (
                    <div key={k} style={["lit", "rot"].includes(k) ? { color: "var(--warn)" } : undefined}>{COMP_LABEL[k]} {["lit", "rot"].includes(k) ? `−${v}` : v}</div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="row idea-foot" style={{ justifyContent: "space-between" }}>
            <VoteButtons idea={i} />
            {(() => { const v = getScriptVersions(i.id)[0]; return <ScriptButton ideaId={i.id} scriptId={v?.id ?? null} version={v?.version ?? null} />; })()}
          </div>
        </article>
      ))}
      {kept.length === 0 && <div className="card"><p style={{ margin: 0 }}>No ideas survived for {creator.name} in this run.</p></div>}

      <div className="card">
        <div className="ct">Drop log · every dropped angle keeps its reason</div>
        {dropped.length === 0 ? <p className="sub" style={{ margin: 0 }}>Nothing was dropped.</p> : (
          <div className="scroll">
            <table className="t">
              <thead><tr><th>Angle</th><th>Why it was dropped</th></tr></thead>
              <tbody>
                {dropped.map((i) => (
                  <tr key={i.id}>
                    <th scope="row" style={{ fontWeight: 500 }}>{i.title}</th>
                    <td>{i.reasons.map((r) => <div key={r}><span className={`pill ${r.startsWith("Ledger") || r.startsWith("Used-ideas") ? "acc" : "bad"}`}>{r.split(":")[0]}</span> {r.includes(":") ? r.slice(r.indexOf(":") + 1) : ""}</div>)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {reserve.length > 0 && <p className="foot">{reserve.length} more angles passed every check but ranked below the top ideas; they stay in reserve.</p>}
      </div>
    </>
  );
}

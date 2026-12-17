import Link from "next/link";
import { HumanTick, ReviseForm } from "@/components/scripts";
import { getCreators, getLatestScripts, getMoments, getScript, getScriptVersions } from "@/lib/db";
import { aiConfigured } from "@/lib/engine/providers";
import { scriptView } from "@/lib/engine/script";

export default async function Scripts({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams;
  const latest = getLatestScripts();
  const sc = (id ? getScript(Number(id)) : null) ?? latest[0] ?? null;
  const creators = getCreators();
  const moments = getMoments();
  const nameOf = (cid: string) => creators.find((c) => c.id === cid)?.name ?? cid;
  const momentName = (mid: string) => moments.find((m) => m.id === mid)?.name ?? mid;

  const head = (
    <header className="vh">
      <div>
        <div className="eyebrow">Make</div>
        <h1>Scripts</h1>
        <p className="sub">Scripts follow the brief: hook timing, rules and rights, the why-now line. A person signs off what fixed checks cannot.</p>
      </div>
    </header>
  );

  if (!sc) {
    return (
      <>
        {head}
        <div className="card">
          <p style={{ margin: 0 }}>No scripts yet. Open a finished run on the <Link href="/ideas">Ideas</Link> page and choose “Write script” on a kept idea.</p>
        </div>
      </>
    );
  }

  const { checks, ready } = scriptView(sc);
  const versions = getScriptVersions(sc.ideaId);
  const auto = checks.filter((c) => c.kind === "auto");
  const human = checks.filter((c) => c.kind === "human");
  const live = aiConfigured();

  return (
    <>
      {head}
      <div className="cols">
        <nav className="card" style={{ flex: "1 1 240px" }} aria-label="Scripts">
          <div className="ct">All scripts</div>
          <div className="inbox">
            {latest.map((s) => (
              <Link key={s.id} href={`/scripts?id=${s.id}`} className={s.ideaId === sc.ideaId ? "on" : ""} aria-current={s.ideaId === sc.ideaId ? "page" : undefined}>
                <span><b>{s.title}</b><small>{nameOf(s.creatorId)} · {s.momentId} · v{s.version}</small></span>
              </Link>
            ))}
          </div>
        </nav>

        <article className="card" style={{ flex: "2.6 1 560px" }}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div className="ct">{nameOf(sc.creatorId)} · {momentName(sc.momentId)} · {sc.length} · v{sc.version}{sc.mode === "template" ? " · offline template" : ""}</div>
              <h2 className="serif" style={{ margin: "2px 0 0", fontSize: 32, lineHeight: 1.1 }}>{sc.title}</h2>
              {sc.revisionNote && <p className="sub" style={{ margin: "4px 0 0" }}>Asked to change: {sc.revisionNote}</p>}
            </div>
            <div className="isc" title={sc.voiceNote}>
              <b>{sc.voiceMatch}</b>
              <span>voice match</span>
            </div>
          </div>
          <p className="foot" style={{ margin: 0 }}>{sc.voiceNote}</p>

          <div className="scroll">
            <table className="t">
              <thead><tr><th style={{ width: 90 }}>Beat</th><th>What happens</th><th style={{ width: 150 }}>From</th></tr></thead>
              <tbody>
                {sc.beats.map((b, i) => (
                  <tr key={i}>
                    <th scope="row" className="num" style={{ textAlign: "left" }}>{b.time}</th>
                    <td>{b.action}</td>
                    <td><div className="chips">{b.cites.map((c) => /^(SIG|INT)-/.test(c) ? <span key={c} className="sig">{c}</span> : <span key={c} className="pill">{c}</span>)}</div></td>
                  </tr>
                ))}
                <tr>
                  <th scope="row">Caption</th>
                  <td>“{sc.caption}” <span className="foot">{sc.postBy}</span></td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>

          <section className="sec">
            <h3>Before it can be marked ready</h3>
            <ul style={{ margin: 0, paddingLeft: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
              {auto.map((c) => (
                <li key={c.key} className="row" style={{ alignItems: "flex-start" }}>
                  <span className={`pill ${c.ok ? "ok" : "bad"}`}>{c.ok ? "✓ Pass" : "✗ Fix"}</span>
                  <span style={{ flex: 1 }}><b style={{ fontWeight: 500 }}>{c.label}</b><br /><span className="foot">{c.detail}</span></span>
                </li>
              ))}
              {human.map((c) => (
                <li key={c.key} className="row" style={{ alignItems: "flex-start" }}>
                  <span className={`pill ${c.ok ? "ok" : "gold"}`}>{c.ok ? "✓ Signed off" : "Person"}</span>
                  <span style={{ flex: 1 }}><b style={{ fontWeight: 500 }}>{c.label}</b><br /><span className="foot">{c.detail}</span></span>
                  <HumanTick scriptId={sc.id} k={c.key} ok={c.ok} />
                </li>
              ))}
            </ul>
            <p className={`note ${ready ? "ok" : "gold"}`}>
              {ready ? "Ready to shoot." : `Blocked: ${checks.filter((c) => !c.ok).length} of ${checks.length} checks still open.`}
            </p>
            {ready && <p style={{ margin: 0 }}><Link className="btn" href={`/review?script=${sc.id}`}>Upload a cut for review</Link></p>}
          </section>

          <section className="sec">
            <h3>Versions</h3>
            <div className="row">
              {versions.map((v) => (
                <Link key={v.id} href={`/scripts?id=${v.id}`} className={`vb${v.id === sc.id ? " on" : ""}`} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>v{v.version}</Link>
              ))}
            </div>
            <ReviseForm ideaId={sc.ideaId} live={live} />
          </section>
        </article>
      </div>
    </>
  );
}

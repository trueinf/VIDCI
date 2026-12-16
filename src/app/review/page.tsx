import Link from "next/link";
import { FixToggle, PostButton, UploadCut } from "@/components/ship";
import { getCreators, getCut, getCuts, getLatestScripts, getMoments } from "@/lib/db";
import { aiConfigured } from "@/lib/engine/providers";
import { scriptView } from "@/lib/engine/script";
import { applied, ifAll, postBlockers, predictedBand } from "@/lib/ship/review";

export default async function Review({ searchParams }: { searchParams: Promise<{ cut?: string; script?: string }> }) {
  const { cut: cutParam, script: scriptParam } = await searchParams;
  const cuts = getCuts();
  const creators = getCreators();
  const moments = getMoments();
  const nameOf = (id: string) => creators.find((c) => c.id === id)?.name ?? id;
  const live = aiConfigured();

  // Newest cut per script, and ready scripts that have no cut yet.
  const latestCut = new Map<number, (typeof cuts)[number]>();
  for (const c of cuts) if (!latestCut.has(c.scriptId)) latestCut.set(c.scriptId, c);
  const waiting = getLatestScripts().filter((s) => !latestCut.has(s.id) && scriptView(s).ready);
  const notReady = getLatestScripts().filter((s) => !latestCut.has(s.id) && !scriptView(s).ready).length;

  const chosenScript = scriptParam ? waiting.find((s) => s.id === Number(scriptParam)) ?? null : null;
  const cut = chosenScript ? null : (cutParam ? getCut(Number(cutParam)) : null) ?? [...latestCut.values()][0] ?? null;
  const uploadFor = chosenScript ?? (!cut ? waiting[0] ?? null : null);

  const head = (
    <header className="vh">
      <div>
        <div className="eyebrow">Ship</div>
        <h1>Review</h1>
        <p className="sub">Scored cuts with fixes you can act on. The review reads the cut; VidCi checks it against the brief. Rights fixes must be made before posting.</p>
      </div>
    </header>
  );

  return (
    <>
      {head}
      <div className="cols">
        <nav className="card" style={{ flex: "1 1 240px" }} aria-label="Cuts">
          <div className="ct">Cuts</div>
          <div className="inbox">
            {[...latestCut.values()].map((c) => (
              <Link key={c.id} href={`/review?cut=${c.id}`} className={cut?.scriptId === c.scriptId ? "on" : ""}>
                <span><b>{c.title}</b><small>{nameOf(c.creatorId)} · cut v{c.version} · {c.score}</small></span>
                <span className={`pill ${c.status === "posted" ? "ok" : "gold"}`}>{c.status === "posted" ? "Posted" : "In review"}</span>
              </Link>
            ))}
            {waiting.map((s) => (
              <Link key={`s${s.id}`} href={`/review?script=${s.id}`} className={uploadFor?.id === s.id ? "on" : ""}>
                <span><b>{s.title}</b><small>{nameOf(s.creatorId)} · ready to shoot</small></span>
                <span className="pill">No cut yet</span>
              </Link>
            ))}
          </div>
          {!latestCut.size && !waiting.length && (
            <p className="foot" style={{ marginTop: 8 }}>No script is ready to shoot yet. Sign off a script&apos;s checks on the <Link href="/scripts">Scripts</Link> page.</p>
          )}
          {notReady > 0 && <p className="foot" style={{ marginTop: 8 }}>{notReady} more script{notReady === 1 ? "" : "s"} still {notReady === 1 ? "has" : "have"} open checks.</p>}
        </nav>

        {uploadFor && (
          <article className="card" style={{ flex: "2.6 1 560px" }}>
            <div className="eyebrow">{nameOf(uploadFor.creatorId)} · {moments.find((m) => m.id === uploadFor.momentId)?.name} · {uploadFor.length}</div>
            <h2 className="serif" style={{ margin: "2px 0 0", fontSize: 32, lineHeight: 1.1 }}>{uploadFor.title}</h2>
            <p className="sub">The script is ready to shoot. Upload the cut to get it scored before posting.</p>
            {!live && (
              <p className="note gold">
                The prototype has no video engine. Offline, the kriti cut reproduces the MVP&apos;s review; other cuts get a simulated review, labelled as such.
                With an AI key (Claude or OpenAI), a shot log you paste is reviewed against the script and the brief.
              </p>
            )}
            <UploadCut scriptId={uploadFor.id} next={false} live={live} />
          </article>
        )}

        {cut && !uploadFor && (() => {
          const W = 640, H = 140;
          const pts = cut.curve.map((v, i) => `${((i / Math.max(1, cut.curve.length - 1)) * W).toFixed(1)},${(H - ((v - 40) / 60) * H).toFixed(1)}`).join(" ");
          const secs = cut.curve.length - 1;
          const done = applied(cut);
          const blockers = postBlockers(cut);
          const versions = cuts.filter((c) => c.scriptId === cut.scriptId).sort((a, b) => a.version - b.version);
          const newest = versions[versions.length - 1].id === cut.id;
          return (
            <article className="card" style={{ flex: "2.6 1 560px" }}>
              <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                <div>
                  <div className="eyebrow">{cut.engine}</div>
                  <h2 className="serif" style={{ margin: "2px 0 0", fontSize: 32, lineHeight: 1.1 }}>{cut.title}</h2>
                  <p className="sub" style={{ margin: 0 }}>{nameOf(cut.creatorId)} · cut v{cut.version} · {cut.length}</p>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ font: "400 48px/1 var(--font-serif), Georgia, serif", color: "var(--acc)" }}>{cut.score}</div>
                  <div className="foot">{done ? `+${done} once the fixes marked done are in the next cut` : `${ifAll(cut)} if every fix is made`}</div>
                  <div className="foot">Predicts {predictedBand(cut.score)} against {nameOf(cut.creatorId)}&apos;s usual</div>
                </div>
              </div>
              {cut.mode === "simulated" && <p className="note gold">Simulated review: the prototype cannot watch video, so these scores are stand-ins shaped by the script&apos;s checks. Paste a shot log with an AI key set for a real read.</p>}
              {cut.mode === "replay" && <p className="foot">The MVP&apos;s worked review of this cut, reproduced.</p>}

              <figure style={{ margin: 0 }}>
                <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Predicted attention, second by second" style={{ width: "100%", height: 140, background: "var(--sunk)", borderRadius: 10 }}>
                  {cut.band && <rect x={(cut.band.from / secs) * W} width={((cut.band.to - cut.band.from) / secs) * W} y={0} height={H} fill="var(--warns)" />}
                  <polyline points={pts} fill="none" stroke="var(--acc)" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
                </svg>
                <figcaption className="row foot" style={{ justifyContent: "space-between" }}>
                  <span>0s</span><span>Predicted attention{cut.band ? ` · shaded: ${cut.band.label}` : ""}</span><span>{secs}s</span>
                </figcaption>
              </figure>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
                {cut.dims.map((d) => (
                  <div key={d.name}>
                    <div className="row" style={{ justifyContent: "space-between" }}><b style={{ fontSize: 14 }}>{d.name}</b><span className="num">{d.score}</span></div>
                    <span className="bar"><i className={d.score < 65 ? "lo" : ""} style={{ width: `${d.score}%` }} /></span>
                    <p className="foot" style={{ marginTop: 4 }}>{d.note}</p>
                  </div>
                ))}
              </div>

              <div className="cols">
                <section className="sec" style={{ flex: "1 1 300px" }}>
                  <h3>Ranked fixes</h3>
                  {cut.fixes.length === 0 && <p className="foot">No fixes left.</p>}
                  {cut.fixes.map((f, i) => (
                    <div key={i} className="row" style={{ justifyContent: "space-between", alignItems: "flex-start", flexWrap: "nowrap" }}>
                      <span style={{ font: "400 22px/1 var(--font-serif), Georgia, serif", color: "var(--acc)", width: 20 }}>{i + 1}</span>
                      <span style={{ flex: 1 }}><b style={{ fontWeight: 500 }}>{f.text}</b><br /><span className="foot">{f.dim} · +{f.points}</span></span>
                      <FixToggle cutId={cut.id} index={i} applied={f.applied} disabled={cut.status === "posted" || !newest} />
                    </div>
                  ))}
                </section>
                <section className="sec" style={{ flex: "1 1 260px" }}>
                  <h3>Timeline notes</h3>
                  {cut.notes.map((n, i) => (
                    <div key={i} className="row" style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
                      <b className="num" style={{ width: 36 }}>{n.at}</b>
                      <span style={{ flex: 1, fontSize: 14 }}>{n.text}</span>
                      <span className={`pill ${n.tag === "Rights" ? "bad" : ""}`}>{n.tag}</span>
                    </div>
                  ))}
                </section>
              </div>

              <section className="sec">
                <h3>Posting</h3>
                {cut.status === "posted" ? (
                  <p className="note ok">Posted. Record its views on the <Link href="/performance">Performance</Link> page.</p>
                ) : !newest ? (
                  <p className="foot">A newer cut exists: <Link href={`/review?cut=${versions[versions.length - 1].id}`}>open cut v{versions[versions.length - 1].version}</Link>.</p>
                ) : (
                  <>
                    {blockers.length > 0 ? blockers.map((b) => <p key={b} className="note bad">{b}</p>) : <p className="note ok">No rights or safety fix is open. Posting is the creator&apos;s call.</p>}
                    <div className="row"><PostButton cutId={cut.id} blocked={blockers.length > 0} /></div>
                    {done > 0 && <UploadCut scriptId={cut.scriptId} next live={live} />}
                  </>
                )}
                {versions.length > 1 && (
                  <div className="row">
                    {versions.map((v) => (
                      <Link key={v.id} href={`/review?cut=${v.id}`} className={`vb${v.id === cut.id ? " on" : ""}`} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>cut v{v.version} · {v.score}</Link>
                    ))}
                  </div>
                )}
              </section>
            </article>
          );
        })()}
      </div>
    </>
  );
}

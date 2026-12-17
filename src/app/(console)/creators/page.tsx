import Link from "next/link";
import { BoundaryForm, CopyLink, ExampleForm } from "@/components/client";
import { linkFor } from "@/lib/creator";
import { getCreators } from "@/lib/db";

export default function Creators() {
  const creators = getCreators();
  return (
    <>
      <header className="vh">
        <div>
          <div className="eyebrow">Make</div>
          <h1>Creators</h1>
          <p className="sub">The fingerprint does most of the separating work: in Dry Run 1 it cut shared concepts from 88% to 19%. Send each creator their private link to their own view.</p>
        </div>
      </header>
      {creators.map((c) => (
        <article key={c.id} className="card" id={c.id}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div className="ct">{c.id} · {c.handle} · {c.tier} · {c.followers}</div>
              <h2 className="serif" style={{ margin: "2px 0 0", fontSize: 30, lineHeight: 1.1 }}>{c.name}</h2>
              <p style={{ margin: "4px 0 0" }}>{c.thesis}</p>
            </div>
            <div className="chips">
              <span className={`pill ${c.src.startsWith("Observed") ? "ok" : "gold"}`}>{c.src}</span>
              <span className="pill">{c.insider}</span>
              <span className="pill">Goal: {c.goal}</span>
            </div>
          </div>
          <div className="row">
            <Link className="vb" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }} href={linkFor(c.id)} target="_blank">Open creator view</Link>
            <CopyLink path={linkFor(c.id)} />
            <span className="foot">A private link: {c.name.split(" ")[0]} sees their own ideas, scripts, review notes and results, and nothing else.</span>
          </div>
          <div className="g3">
            <div><div className="ct">Core traits</div><ul>{c.core.map((t) => <li key={t}>{t}</li>)}</ul></div>
            <div><div className="ct">Never posts</div><ul>{[...c.never, ...c.off].map((t) => <li key={t}>{t}</li>)}</ul></div>
            <div>
              <div className="ct">Skills and effort</div>
              <p>{c.skills.join(", ")} · max effort {c.effort} of 3</p>
              <div className="ct" style={{ marginTop: 8 }}>Signals in scope</div>
              <div className="chips" style={{ marginTop: 4 }}>{c.sig.map((s) => <span key={s} className="sig">{s}</span>)}</div>
            </div>
          </div>
          <div>
            <div className="ct">Hard boundaries</div>
            <div className="chips" style={{ marginTop: 4 }}>
              {c.boundary.map((b) => <span key={b} className="pill bad">{b}</span>)}
              {c.extraBoundary.map((b) => <span key={b} className="pill gold" title="Added in the prototype">{b}</span>)}
            </div>
          </div>
          {c.rejected.length > 0 && (
            <p className="note warn">Said “Not me” to: {c.rejected.join("; ")}. These concepts are avoided in the next run.</p>
          )}
          <div>
            <div className="ct">Fingerprint examples · past posts an idea must not copy</div>
            {c.examples?.length ? (
              <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>{c.examples.map((e) => <li key={e}>{e}</li>)}</ul>
            ) : <p className="foot" style={{ margin: "4px 0 0" }}>None yet.</p>}
          </div>
          <div className="cols">
            <div style={{ flex: "1 1 280px" }}><BoundaryForm id={c.id} extra={c.extraBoundary} /></div>
            <div style={{ flex: "1 1 280px" }}><ExampleForm id={c.id} /></div>
          </div>
        </article>
      ))}
    </>
  );
}

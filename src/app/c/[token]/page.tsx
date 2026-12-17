import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FixBox, GutCheck, PostButton, ScriptActions, UploadCut } from "@/components/creator";
import { creatorForToken, cutsFor, ideasFor, postsFor, scriptsFor, type MomentIdeas } from "@/lib/creator";
import { aiConfigured } from "@/lib/engine/providers";
import { scriptView } from "@/lib/engine/script";
import { fmtRatio, fmtViews } from "@/lib/ship/performance";
import { postBlockers, predictedBand } from "@/lib/ship/review";
import type { Band, Script } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "VidCi · your ideas", robots: { index: false, follow: false } };

const TABS = [
  ["ideas", "Ideas"],
  ["scripts", "Scripts"],
  ["review", "Review"],
  ["results", "Results"],
] as const;
type Tab = (typeof TABS)[number][0];

const BAND: Record<Band, string> = { Strong: "ok", Solid: "acc", Fair: "gold", Weak: "bad" };
const FORMAT = (f: string) => f.replace(/_/g, " ");

export default async function CreatorPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { token } = await params;
  const { tab: asked } = await searchParams;
  const creator = creatorForToken(token);
  if (!creator) notFound();
  const tab: Tab = TABS.some(([k]) => k === asked) ? (asked as Tab) : "ideas";

  const moments = ideasFor(creator.id);
  const scripts = scriptsFor(creator.id);
  const cuts = cutsFor(creator.id);
  const posts = postsFor(creator.id);
  const scriptOf = new Map(scripts.map((s) => [s.ideaId, s]));
  const cutOf = new Map(cuts.map((c) => [c.scriptId, c]));
  const views = new Map(scripts.map((s) => [s.id, scriptView(s)]));
  const first = creator.name.split(" ")[0];

  const counts: Record<Tab, number> = {
    ideas: moments.filter((m) => !m.past).flatMap((m) => m.ideas).filter((i) => !i.vote).length,
    scripts: scripts.filter((s) => !s.ticks.creator).length,
    review: cuts.filter((c) => c.status === "review").length,
    results: posts.filter((p) => p.source === "vidci" && p.views !== null).length,
  };
  const href = (t: Tab) => `/c/${token}?tab=${t}`;

  return (
    <div className="cv">
      <header className="cv-head">
        <div className="brand">VidCi</div>
        <h1 className="serif">Hi {first}</h1>
        <p className="sub">Ideas made for you. No other creator in the season got these.</p>
      </header>

      <nav className="cv-tabs" aria-label="Your VidCi">
        {TABS.map(([k, label]) => (
          <Link key={k} href={href(k)} className={k === tab ? "on" : ""} aria-current={k === tab ? "page" : undefined}>
            {label}{counts[k] > 0 && <span className="pill gold">{counts[k]}</span>}
          </Link>
        ))}
      </nav>

      {tab === "ideas" && (
        <>
          {moments.length === 0 && <Empty text="No ideas yet. The VidCi team runs each moment; your ideas show up here when it is done." />}
          {moments.filter((m) => !m.past).map((m) => <MomentSection key={m.moment.id} token={token} m={m} scriptOf={scriptOf} scriptsHref={href("scripts")} />)}
          {moments.some((m) => m.past) && (
            <details className="cv-past">
              <summary>Moments that have ended ({moments.filter((m) => m.past).length})</summary>
              {moments.filter((m) => m.past).map((m) => <MomentSection key={m.moment.id} token={token} m={m} scriptOf={scriptOf} scriptsHref={href("scripts")} />)}
            </details>
          )}
        </>
      )}

      {tab === "scripts" && (
        <>
          {scripts.length === 0 && <Empty text="No scripts yet. Say “I would film this” on an idea and ask for its script." />}
          {scripts.map((s) => {
            const v = views.get(s.id)!;
            const auto = v.checks.filter((c) => c.kind === "auto");
            const team = v.checks.filter((c) => c.kind === "human" && c.key !== "creator");
            const cut = cutOf.get(s.id);
            return (
              <article key={s.id} id={`s-${s.id}`} className="idea">
                <div className="ct">{v.moment.name} · version {s.version} · {s.length} · post by {s.postBy}</div>
                <h3 className="serif cv-title">{s.title}</h3>
                {s.revisionNote && <p className="foot">You asked: “{s.revisionNote}”</p>}
                <ol className="cv-beats">
                  {s.beats.map((b, n) => <li key={n}><b>{b.time}</b> {b.action}</li>)}
                </ol>
                <p><b>Caption.</b> {s.caption}</p>
                {s.mode === "live" && <p className="foot">Sounds like you: {s.voiceMatch}/100. {s.voiceNote}</p>}
                <p className="foot">
                  {auto.every((c) => c.ok) ? `All ${auto.length} automatic checks pass.` : `${auto.filter((c) => !c.ok).length} automatic checks need a fix: ${auto.filter((c) => !c.ok).map((c) => c.label.toLowerCase()).join("; ")}.`}
                  {team.length > 0 && ` VidCi team checks: ${team.map((c) => `${c.label} (${c.ok ? "done" : "waiting"})`).join("; ")}.`}
                </p>
                <ScriptActions token={token} scriptId={s.id} ideaId={s.ideaId} signed={!!s.ticks.creator} canRevise={aiConfigured()} />
                {cut ? (
                  <p className="note ok">Your cut is in review. <Link href={`${href("review")}#cut-${cut.id}`}>See the notes</Link></p>
                ) : v.ready ? (
                  <UploadCut token={token} scriptId={s.id} label="Filmed it? Describe your cut" />
                ) : (
                  <p className="foot">Once every check is signed off, you can send your cut for review here.</p>
                )}
              </article>
            );
          })}
        </>
      )}

      {tab === "review" && (
        <>
          {cuts.length === 0 && <Empty text="Nothing in review. Send a cut from a finished script." />}
          {cuts.map((c) => {
            const blockers = postBlockers(c);
            const band = predictedBand(c.score);
            return (
              <article key={c.id} id={`cut-${c.id}`} className="idea">
                <div className="ct">Cut {c.version} · {c.length}</div>
                <h3 className="serif cv-title">{c.title}</h3>
                <div className="row">
                  <span className="cv-score">{c.score}</span>
                  <span className={`pill ${BAND[band]}`}>Predicted {band.toLowerCase()}</span>
                  {c.status === "posted" && <span className="pill ok">Posted</span>}
                </div>
                {c.notes.length > 0 && (
                  <ul className="cv-beats">{c.notes.map((n, k) => <li key={k}><b>{n.at}</b> {n.text}</li>)}</ul>
                )}
                {c.fixes.length > 0 && (
                  <>
                    <h4 className="ct">Fixes{c.status === "review" ? ": tick each one you have made" : ""}</h4>
                    {c.status === "review" ? (
                      <ul className="cv-fixes">{c.fixes.map((f, k) => <FixBox key={k} token={token} cutId={c.id} index={k} text={f.text} points={f.points} applied={f.applied} />)}</ul>
                    ) : (
                      <ul className="cv-fixes">{c.fixes.map((f, k) => <li key={k}>{f.applied ? "✓ " : ""}{f.text}</li>)}</ul>
                    )}
                  </>
                )}
                {c.status === "review" && (
                  <>
                    {blockers.length > 0 && <div className="note warn">Before posting: {blockers.join(" ")}</div>}
                    <PostButton token={token} cutId={c.id} blocked={blockers.length > 0} />
                    <UploadCut token={token} scriptId={c.scriptId} label="Made changes? Describe the next cut" />
                  </>
                )}
              </article>
            );
          })}
        </>
      )}

      {tab === "results" && (
        <>
          {posts.length === 0 && <Empty text="No posts yet." />}
          {posts.map((p) => (
            <article key={p.id} className="idea">
              <div className="ct">{p.source === "history" ? "Before VidCi" : "With VidCi"} · {p.format} · {new Date(p.postedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}</div>
              <h3 className="serif cv-title">{p.title}</h3>
              {p.views !== null && p.ratio !== null ? (
                <div className="row">
                  <span className="cv-score">{fmtViews(p.views)}</span>
                  <span className="foot">views, {fmtRatio(p.ratio)} against your usual{p.usual ? ` (${fmtViews(p.usual)})` : ""}</span>
                  {p.actual && <span className={`pill ${BAND[p.actual]}`}>{p.actual}</span>}
                </div>
              ) : (
                <p className="foot">Predicted {p.predicted.toLowerCase()}. Waiting for the numbers: the VidCi team adds views after a few days.</p>
              )}
              {p.learned.length > 0 && <ul className="cv-fixes">{p.learned.map((l, k) => <li key={k}>{l}</li>)}</ul>}
            </article>
          ))}
        </>
      )}

      <footer className="foot cv-foot">This page is private to you. Don’t share its link.</footer>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="card sunk"><p className="sub" style={{ margin: 0 }}>{text}</p></div>;
}

function MomentSection({ token, m, scriptOf, scriptsHref }: { token: string; m: MomentIdeas; scriptOf: Map<number, Script>; scriptsHref: string }) {
  const { moment, ideas } = m;
  return (
    <section className="cv-sec" aria-labelledby={`m-${moment.id}`}>
      <div>
        <h2 id={`m-${moment.id}`} className="serif">{moment.name}</h2>
        <p className="foot">{moment.win} · peak {moment.peak}{m.past ? " · ended" : ""}</p>
      </div>
      {ideas.map((i) => {
        const sc = scriptOf.get(i.id);
        return (
          <article key={i.id} className="idea">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span className="pill">{FORMAT(i.format)}</span>
              {i.kind === "stretch" && <span className="pill gold">Stretch</span>}
            </div>
            <h3 className="serif cv-title">{i.title}</h3>
            <p>{i.angle}</p>
            {i.hook && <p><b>Hook.</b> {i.hook}</p>}
            {i.whyNow && <p><b>Why now.</b> {i.whyNow}</p>}
            {sc && <p className="note ok">Your script is ready. <Link href={`${scriptsHref}#s-${sc.id}`}>Read it</Link></p>}
            <GutCheck token={token} ideaId={i.id} vote={i.vote} hasScript={!!sc} />
          </article>
        );
      })}
    </section>
  );
}

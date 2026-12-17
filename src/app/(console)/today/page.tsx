import Link from "next/link";
import { cutsFor, ideasFor, postsFor, scriptsFor } from "@/lib/creator";
import { getCreators, getCuts, getLatestDoneRun, getMoments, getNotes, getRuns, getSignals } from "@/lib/db";
import { scriptView } from "@/lib/engine/script";
import { addDays, asOf, daysBetween, short, windowOf } from "@/lib/radar/detect";
import { ifAll } from "@/lib/ship/review";
import { bestDays } from "@/lib/viewer";

const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const longDate = (d: string) => `${WEEKDAY[new Date(`${d}T00:00:00Z`).getUTCDay()]}, ${Number(d.slice(8, 10))} ${MONTH[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;

type Brief = { kind: string; text: React.ReactNode; href: string; action: string };

export default async function Today({ searchParams }: { searchParams: Promise<{ creator?: string }> }) {
  const { creator: wanted } = await searchParams;
  const today = asOf();
  const moments = getMoments();
  const signals = getSignals();
  const creators = getCreators();
  const runs = getRuns().slice(0, 5);
  const pending = moments.filter((m) => m.status !== "approved");
  const live = signals.filter((s) => s.status === "Active" || s.status === "Emerging");
  const claimed = moments.reduce((n, m) => n + (getLatestDoneRun(m.id)?.metrics?.kept ?? 0), 0);
  const nameOf = (id: string) => moments.find((m) => m.id === id)?.name ?? id;

  /* ---------- The daily briefing: one line each for what needs a person today ---------- */
  const briefs: Brief[] = [];
  const inbox = getNotes().filter((n) => n.status === "pending");
  const lead = inbox.find((n) => n.effects.some((e) => e.kind === "createMoment" || e.kind === "approveMoment")) ?? inbox[0];
  if (lead) {
    briefs.push({
      kind: "Scout",
      text: <>{lead.who.split(" · ")[0]}'s {lead.type.toLowerCase()}: {lead.claim || lead.note.slice(0, 140)}. {inbox.length > 1 ? `${inbox.length} notes are waiting. ` : ""}Check it before anything changes.</>,
      href: `/scout?note=${lead.id}`, action: "Open scout inbox",
    });
  }
  const timing = getSignals().find((s) => s.id === "SIG-12");
  const nextUp = moments
    .filter((m) => m.status === "approved")
    .map((m) => ({ m, days: bestDays(m, today), peak: windowOf(m.peak, today)?.[0] ?? "" }))
    .filter((x) => x.peak && x.days[1] >= today)
    .sort((a, b) => a.days[1].localeCompare(b.days[1]))[0];
  if (nextUp) {
    const inDays = daysBetween(today, nextUp.days[1]);
    briefs.push({
      kind: "Timing",
      text: <>{nextUp.m.name} peaks {short(nextUp.peak)}. Post its ideas by {short(nextUp.days[1])}{inDays === 0 ? " (today)" : inDays === 1 ? " (tomorrow)" : `, in ${inDays} days`}: 2–3 days before the peak{timing ? ` (${timing.id}, ${timing.lift.toFixed(2)}x views)` : ""}.</>,
      href: `/calendar?day=${nextUp.days[0] < today ? today : nextUp.days[0]}`, action: "Open calendar",
    });
  }
  const fading = signals.filter((s) => s.status === "Fading" || s.status === "Weak").sort((a, b) => a.lift - b.lift)[0];
  if (fading) {
    briefs.push({
      kind: "Avoid",
      text: <>“{fading.name}” is {fading.status.toLowerCase()}: {fading.lift.toFixed(2)}x against creators' usual ({fading.id}). No brief will ask for one.</>,
      href: "/signals", action: "See signals",
    });
  }
  const inReview = getCuts().filter((c) => c.status === "review");
  const cut = inReview[0];
  if (cut) {
    const open = cut.fixes.filter((f) => !f.applied);
    briefs.push({
      kind: "Review",
      text: <>{creators.find((c) => c.id === cut.creatorId)?.name}'s cut of “{cut.title}” scores {cut.score}. {open.length ? `${open.length} fix${open.length === 1 ? " is" : "es are"} worth about +${ifAll(cut) - cut.score}.` : "Every fix is made."}</>,
      href: "/review", action: "Open review",
    });
  }

  /* ---------- One creator's pipeline ---------- */
  const who = creators.find((c) => c.id === wanted) ?? creators.find((c) => c.id === "CR-09") ?? creators[0];
  const scripts = who ? scriptsFor(who.id) : [];
  const cuts = who ? cutsFor(who.id) : [];
  const posts = who ? postsFor(who.id) : [];
  const reviewing = new Set(cuts.map((c) => c.scriptId));
  const pipeline = who ? [
    ["Ideas", ideasFor(who.id).filter((x) => !x.past).reduce((n, x) => n + x.ideas.length, 0), "kept, for moments still on"],
    ["Scripted", scripts.length, "latest versions"],
    ["In review", cuts.filter((c) => c.status === "review").length, "cuts being scored"],
    ["Ready", scripts.filter((s) => !reviewing.has(s.id) && scriptView(s).ready).length, "every check signed off"],
    ["Published", posts.length, "including before VidCi"],
    ["Measured", posts.filter((p) => p.views !== null).length, "views recorded"],
  ] as const : [];
  const lastRun = getRuns().find((r) => r.status === "done" && r.metrics);
  const soon = moments.filter((m) => {
    const w = windowOf(m.win, today);
    return w && w[1] >= today && w[0] <= addDays(today, 21);
  }).sort((a, b) => (windowOf(a.peak, today)?.[0] ?? "").localeCompare(windowOf(b.peak, today)?.[0] ?? ""));

  return (
    <>
      <header className="vh">
        <div>
          <div className="eyebrow">Today · Chennai December Music Season</div>
          <h1>Today</h1>
          <p className="sub">{longDate(today)} · every creator gets ideas nobody else got. The data decides, the AI explains.</p>
        </div>
        <Link className="btn" href="/ideas">Open ideas</Link>
      </header>

      <section className="card" aria-labelledby="briefing">
        <div id="briefing" className="ct">Your daily briefing</div>
        {briefs.length === 0 ? <p className="sub" style={{ margin: 0 }}>Nothing needs a person today.</p> : (
          <div className="brief">
            {briefs.map((b) => (
              <div key={b.kind} className="brief-row">
                <span className={`brief-k k-${b.kind.toLowerCase()}`}>{b.kind}</span>
                <p>{b.text}</p>
                <Link href={b.href}>{b.action}</Link>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="stats" aria-label="Season at a glance">
        <div className="stat"><div className="l">Moments approved</div><div className="v">{moments.length - pending.length}</div><div className="n">{pending.length} waiting for a person</div></div>
        <div className="stat"><div className="l">Live signals</div><div className="v">{live.length}</div><div className="n">of {signals.length}; fading and weak are never used</div></div>
        <div className="stat"><div className="l">Creators</div><div className="v">{creators.length}</div><div className="n">each with a fingerprint</div></div>
        <div className="stat"><div className="l">Ideas claimed</div><div className="v">{claimed}</div><div className="n">in the ledger across moments</div></div>
        <div className="stat"><div className="l">Scout notes waiting</div><div className="v">{inbox.length}</div><div className="n">need a human decision</div></div>
        <div className="stat"><div className="l">Repeats in last run</div><div className="v">{lastRun?.metrics ? `${lastRun.metrics.sharedAfterLedger}%` : "—"}</div><div className="n">{lastRun ? `run #${lastRun.id}, ${nameOf(lastRun.momentId)}` : "no run yet"}</div></div>
      </section>

      {soon.length > 0 && (
        <div className="card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <div className="ct">Moments in the next three weeks</div>
            <Link href="/calendar" className="foot">Open the calendar</Link>
          </div>
          <div className="mchips">
            {soon.map((m) => (
              <Link key={m.id} href={m.status === "approved" ? `/run?moment=${m.id}` : `/moments#${m.id}`} className={`mchip${m.status !== "approved" ? " pend" : ""}`}>
                <b>{m.name}</b>
                <span>{m.win} · peak {m.peak}{m.scout ? " · Scout" : ""}</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {who && (
        <div className="card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <div className="ct">Pipeline · {who.name}</div>
            <nav className="row" aria-label="Creator" style={{ gap: 4 }}>
              {creators.map((c) => (
                <Link key={c.id} href={`/today?creator=${c.id}`} className={`pill${c.id === who.id ? " acc" : ""}`} style={{ textDecoration: "none" }}>{c.name}</Link>
              ))}
            </nav>
          </div>
          <div className="pipe">
            {pipeline.map(([label, n, note]) => (
              <div key={label}><b>{n}</b><span>{label}</span><span className="foot">{note}</span></div>
            ))}
          </div>
        </div>
      )}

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

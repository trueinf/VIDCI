import Link from "next/link";
import { Ladder, NoteActions, OutcomeButtons, SendNoteForm } from "@/components/scout";
import { getNote, getNotes, getScouts } from "@/lib/db";
import { MIN_LEVEL_TO_APPROVE, TOPICS, previewEffects, weightOf } from "@/lib/scout";
import { LADDER, type NoteStatus } from "@/lib/types";

const STATUS: Record<NoteStatus, [string, string]> = {
  pending: ["gold", "Pending"],
  changes: ["warn", "Changes requested"],
  approved: ["ok", "Approved"],
  rejected: ["bad", "Rejected"],
  merged: ["", "Merged"],
};

export default async function ScoutPage({ searchParams }: { searchParams: Promise<{ note?: string }> }) {
  const { note: requested } = await searchParams;
  const notes = getNotes().sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending"));
  const scouts = getScouts();
  const note = getNote(requested ?? "") ?? notes.find((n) => n.status === "pending") ?? notes[0];
  const scout = scouts.find((s) => s.id === note?.scoutId) ?? null;
  const w = note ? weightOf(note, scout) : null;
  // Merged notes that the note does not already quote among its corroborations.
  const evidence = note ? notes.filter((n) => n.mergedInto === note.id && !note.corrob.some((c) => c.startsWith(n.id))) : [];
  const open = note && (note.status === "pending" || note.status === "changes");

  return (
    <>
      <header className="vh">
        <div>
          <div className="eyebrow">Discover</div>
          <h1>Scout</h1>
          <p className="sub">Search data says what everyone is already asking. A scout says what is about to happen. A person checks every note before anything changes.</p>
        </div>
      </header>

      <div className="cols">
        <div style={{ flex: "1 1 260px", display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="card">
            <div className="ct">Inbox</div>
            <nav className="inbox" aria-label="Scout notes">
              {notes.map((n) => {
                const [tone, label] = STATUS[n.status];
                return (
                  <Link key={n.id} href={`/scout?note=${n.id}`} className={n.id === note?.id ? "on" : ""} aria-current={n.id === note?.id ? "page" : undefined}>
                    <span>
                      <b>{n.id} · {n.type}</b>
                      <small>{scouts.find((s) => s.id === n.scoutId)?.name ?? n.scoutId} · {n.when.split(",")[0]}</small>
                    </span>
                    <span className={`pill ${tone}`}>{label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
          <div className="card">
            <SendNoteForm scouts={scouts.map((s) => ({ id: s.id, name: s.name }))} />
          </div>
        </div>

        {note && w && (
          <article className="card" style={{ flex: "2.4 1 520px" }} aria-label={`Scout note ${note.id}`}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <div className="ct">{note.id} · {note.type}{note.voice ? ` · ${note.voice}` : ""}</div>
                <p className="sub" style={{ margin: 0 }}>{note.who} · {note.when}</p>
              </div>
              <span className={`pill ${STATUS[note.status][0]}`}>{STATUS[note.status][1]}</span>
            </div>
            <p className="quote">“{note.note}”</p>
            {note.reviewerNote && <p className="note warn"><b>Reviewer:</b> {note.reviewerNote}</p>}
            {note.status === "merged" && <p className="note">This note was merged into <Link href={`/scout?note=${note.mergedInto}`}>{note.mergedInto}</Link> as evidence.</p>}

            {note.tags.length > 0 && (
              <section className="sec">
                <h3><span>1</span>Tagged automatically</h3>
                <div className="chips">{note.tags.map((t) => <span key={t} className="pill">{t}</span>)}</div>
                <p className="foot" style={{ margin: 0 }}>Judged on {scout?.name}’s trust for <b>{note.topic.toLowerCase()}</b>.</p>
              </section>
            )}

            {note.status !== "merged" && (
              <section className="sec">
                <h3><span>2</span>Check the claim</h3>
                {note.claim && <p style={{ margin: 0 }}><b>Claim:</b> {note.claim}</p>}
                {(note.corrob.length > 0 || evidence.length > 0) && (
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14 }}>
                    {note.corrob.map((c) => <li key={c}>{c}</li>)}
                    {evidence.map((e) => <li key={e.id}>{e.id}: {e.note}</li>)}
                  </ul>
                )}
                {note.corrob.length === 0 && evidence.length === 0 && <p className="foot" style={{ margin: 0 }}>No corroboration yet. Ask another scout, or look for the source.</p>}
                <Ladder id={note.id} level={note.level} locked={note.status === "rejected" || Boolean(note.outcome)} minLevel={note.status === "approved" ? MIN_LEVEL_TO_APPROVE : 0} />
                <p style={{ margin: 0, fontSize: 14 }}>
                  Signal weight = {scout?.name}’s {note.topic.toLowerCase()} trust <b>{w.trust.toFixed(2)}</b> × {LADDER[note.level].name} <b>{w.factor}</b> = <b>{w.weight.toFixed(2)}</b>
                </p>
              </section>
            )}

            {note.search && note.intuition && (
              <section className="sec">
                <h3><span>3</span>Add it on top of search data</h3>
                <div className="cmp">
                  <div>
                    <b>Search signals only</b>
                    <span>{note.search.terms.slice(0, 3).map((t) => `“${t}”`).join(", ")}</span>
                    <span className="foot">Interest {note.search.interest.toLowerCase()} · videos already out: {note.search.videos.toLowerCase()}</span>
                    <span className="pill bad" style={{ alignSelf: "flex-start" }}>{note.search.verdict}</span>
                  </div>
                  <div className="fresh">
                    <b>Plus this note</b>
                    <span>{note.intuition.angles.map(([q]) => `“${q}”`).join(" · ")}</span>
                    <span className="foot">Interest {note.intuition.interest.toLowerCase()} · videos already out: {note.intuition.videos.toLowerCase()}</span>
                    <span className="pill ok" style={{ alignSelf: "flex-start" }}>{note.intuition.verdict}</span>
                  </div>
                </div>
              </section>
            )}

            {note.facts.length > 0 && (
              <div className="note gold"><b>Checked facts.</b> {note.facts.join(". ")}.</div>
            )}
            {note.safety && <p className="note warn"><b>Safety flag.</b> {note.safety}</p>}

            {note.status !== "merged" && (
              <section className="sec">
                <h3><span>{note.search ? 4 : 3}</span>{note.status === "approved" ? "What approval changed" : "What approving changes"}</h3>
                <p style={{ margin: 0, fontSize: 14, color: "var(--mut)" }}>{note.proposal}</p>
                {note.status === "approved" ? (
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14 }}>{note.applied.map((a, i) => <li key={i}>{a}</li>)}</ul>
                ) : note.effects.length > 0 ? (
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14 }}>{previewEffects(note).map((a) => <li key={a}>{a}</li>)}</ul>
                ) : null}
                {open && (
                  <NoteActions
                    id={note.id}
                    canApprove={note.level >= MIN_LEVEL_TO_APPROVE}
                    hint={note.level < MIN_LEVEL_TO_APPROVE ? "Approval opens once the claim is at least likely." : `${note.corrob.length + evidence.length} pieces of evidence agree.`}
                  />
                )}
                {note.status === "approved" && note.effects.some((e) => e.kind === "approveMoment") && (
                  <p className="note ok">
                    The moment is live. <Link href={`/run?moment=${note.effects.find((e) => e.kind === "approveMoment")!.momentId}`}>Run it</Link> to route ideas to creators.
                  </p>
                )}
                {note.status === "approved" && note.effects.map((e) =>
                  e.kind === "createMoment" && e.createdId ? (
                    <p key={e.createdId} className="note ok">
                      {e.createdId} is live. <Link href={`/run?moment=${e.createdId}`}>Run it</Link> or <Link href={`/moments#${e.createdId}`}>see the moment</Link>.
                    </p>
                  ) : null,
                )}
                {note.status === "approved" && !note.outcome && scout && <OutcomeButtons id={note.id} scoutName={scout.name} topic={note.topic} />}
                {note.outcome && note.trustChange && (
                  <p className={`note ${note.outcome === "confirmed" ? "ok" : "bad"}`}>
                    Scored: the claim {note.outcome === "confirmed" ? "came true" : "did not come true"}. {scout?.name}’s {note.trustChange.topic.toLowerCase()} trust {note.trustChange.before.toFixed(2)} → {note.trustChange.after.toFixed(2)}.
                  </p>
                )}
              </section>
            )}
          </article>
        )}
      </div>

      <div className="card">
        <div className="ct">Scouts and how much VidCi trusts them</div>
        <div className="scroll">
          <table className="t">
            <thead>
              <tr>
                <th>Scout</th><th>Area</th><th>Record</th><th>Declared links</th>
                {TOPICS.map((t) => <th key={t} className="num">{t.replace("Chennai cinema and fan events", "Cinema").replace("Diaspora and travel", "Diaspora")}</th>)}
              </tr>
            </thead>
            <tbody>
              {scouts.map((s) => (
                <tr key={s.id}>
                  <th scope="row">{s.name}</th>
                  <td>{s.area}</td>
                  <td>{s.confirmed} of {s.total} notes confirmed</td>
                  <td>{s.links}</td>
                  {TOPICS.map((t) => (
                    <td key={t} className="num">
                      {s.trust[t] === undefined ? "—" : (
                        <span className={`pill ${s.trust[t] >= 0.6 ? "ok" : s.trust[t] >= 0.45 ? "" : "warn"}`}>{s.trust[t].toFixed(2)}</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="foot">Trust is per topic. A claim that comes true moves it up by 15% of the distance to 1; a wrong claim takes off a quarter. A scout with no record on a topic starts at 0.50.</p>
      </div>
    </>
  );
}

import Link from "next/link";
import { CommentsForm, SendAsk, SendToBrief } from "@/components/ship";
import { getCreators, getMoments, getReputation } from "@/lib/db";
import { aiConfigured } from "@/lib/engine/providers";
import { repIndex } from "@/lib/ship/reputation";
import type { RepItem } from "@/lib/types";

export default async function ReputationPage({ searchParams }: { searchParams: Promise<{ creator?: string }> }) {
  const { creator: cParam } = await searchParams;
  const creators = getCreators();
  const creator = creators.find((c) => c.id === cParam) ?? creators.find((c) => c.id === "CR-09") ?? creators[0];
  const rep = getReputation(creator.id);
  const moments = getMoments().filter((m) => m.status === "approved").map((m) => ({ id: m.id, name: m.name }));
  const live = aiConfigured();
  const index = repIndex(rep);
  const of = (k: RepItem["kind"]) => rep.items.filter((i) => i.kind === k).sort((a, b) => b.count - a.count);
  const risks = of("risk");

  const item = (i: RepItem, action: React.ReactNode) => (
    <div key={i.id} className="row" style={{ justifyContent: "space-between", alignItems: "flex-start", flexWrap: "nowrap", borderTop: "1px solid var(--line)", paddingTop: 10 }}>
      <span className="num" style={{ font: "400 22px/1 var(--font-serif), Georgia, serif", color: "var(--acc)", minWidth: 44 }}>{i.count}</span>
      <span style={{ flex: 1 }}>
        <b style={{ fontWeight: 500 }}>{i.kind === "ask" ? `“${i.text}”` : i.text}</b>
        {i.sentNote && <span className="foot" style={{ display: "block" }}>{i.sentNote}</span>}
      </span>
      {i.sent ? <span className="pill ok">Sent</span> : action}
    </div>
  );

  return (
    <>
      <header className="vh">
        <div>
          <div className="eyebrow">Ship</div>
          <h1>Reputation</h1>
          <p className="sub">Read from classified comments. Viewers&apos; questions go back into a moment&apos;s need library; what they praise or complain about goes into the creator&apos;s brief.</p>
        </div>
      </header>

      <nav className="row" aria-label="Choose a creator">
        {creators.map((c) => (
          <Link key={c.id} href={`/reputation?creator=${c.id}`} className={`vb${c.id === creator.id ? " on" : ""}`} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>{c.name}</Link>
        ))}
      </nav>

      <section className="stats" aria-label={`${creator.name}'s reputation`}>
        <div className="stat"><div className="l">Reputation index</div><div className="v">{index ?? "–"}</div><div className="n">praise and questions as a share of classified comments</div></div>
        <div className="stat"><div className="l">Comments read</div><div className="v">{rep.read.toLocaleString("en-IN")}</div><div className="n">{rep.creatorId === "CR-09" ? "includes the MVP's sample" : "pasted here"}</div></div>
        <div className="stat"><div className="l">Replied</div><div className="v">{rep.read ? `${Math.round((rep.replied / rep.read) * 100)}%` : "–"}</div><div className="n">by the creator</div></div>
        <div className="stat"><div className="l">Risk flags</div><div className="v">{risks.reduce((a, i) => a + i.count, 0)}</div><div className="n">rights, safety, harassment</div></div>
      </section>

      {risks.length > 0 && (
        <section className="card">
          <div className="ct">Risk flags · a person should read these first</div>
          {risks.map((i) => item(i, null))}
        </section>
      )}

      <section className="card">
        <div className="ct">Asks: viewer questions</div>
        {of("ask").length === 0 && <p className="foot">No questions yet.</p>}
        {of("ask").map((i) => item(i, <SendAsk creatorId={creator.id} itemId={i.id} momentId={i.momentId} moments={moments} />))}
        <p className="foot">Sending a question raises the matching need in that moment, or adds a new need {creator.name} owns, so the next run gives {creator.name} that need&apos;s bonus.</p>
      </section>

      <div className="cols">
        <section className="card" style={{ flex: "1 1 320px" }}>
          <div className="ct">Praise</div>
          {of("praise").length === 0 && <p className="foot">None yet.</p>}
          {of("praise").map((i) => item(i, <SendToBrief creatorId={creator.id} itemId={i.id} />))}
        </section>
        <section className="card" style={{ flex: "1 1 320px" }}>
          <div className="ct">Friction</div>
          {of("friction").length === 0 && <p className="foot">None yet.</p>}
          {of("friction").map((i) => item(i, <SendToBrief creatorId={creator.id} itemId={i.id} />))}
        </section>
      </div>

      {(creator.audience?.length ?? 0) > 0 && (
        <section className="card">
          <div className="ct">In {creator.name}&apos;s brief now</div>
          <ul style={{ margin: 0, paddingLeft: 18 }}>{creator.audience!.map((a) => <li key={a}>{a}</li>)}</ul>
        </section>
      )}

      <section className="card">
        <CommentsForm creatorId={creator.id} live={live} />
      </section>
    </>
  );
}

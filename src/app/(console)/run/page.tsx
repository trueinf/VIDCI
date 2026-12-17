import { geoOf, placeShort } from "@/lib/geo";
import Link from "next/link";
import { RunPanel, WeightsForm } from "@/components/client";
import { getActiveRun, getCreators, getLatestDoneRun, getMoment, getMoments, getRuns, getWeights } from "@/lib/db";
import { STEPS } from "@/lib/engine/run";
import { aiConfigured, offlineAvailable, aiName } from "@/lib/engine/providers";

export default async function MomentRun({ searchParams }: { searchParams: Promise<{ moment?: string }> }) {
  const { moment: requested } = await searchParams;
  const moments = getMoments();
  const m = getMoment(requested ?? "") ?? getMoment("MOM-03") ?? moments[0];
  const creators = getCreators();
  const nameOf = (id: string) => creators.find((c) => c.id === id)?.name ?? id;
  const live = aiConfigured();
  const initialRun = getActiveRun(m.id) ?? getRuns(m.id)[0] ?? null;
  const ledger = getLatestDoneRun(m.id);

  let blocked = "";
  if (m.status !== "approved") blocked = m.scout
    ? `This moment comes from scout note ${m.scout}. Check the claim and approve it on the Scout page first.`
    : "This moment is waiting for approval. Approve it on the Moments page first.";
  else if (!live && !offlineAvailable(m.id)) blocked = "Offline mode can replay only Sabha canteen openings (MOM-03) and Jailer 2 fever (MOM-11). Add an ANTHROPIC_API_KEY or OPENAI_API_KEY to run this moment live.";

  const routed = m.route === "owners" ? creators.filter((c) => m.needs.some((n) => n.owner === c.id)) : creators;

  return (
    <>
      <header className="vh">
        <div>
          <div className="eyebrow">Make · Moment run</div>
          <h1>{m.name}</h1>
          <p className="sub">{m.id} · {placeShort(geoOf(m))} · {m.win} · peak {m.peak} · {routed.length} creators routed · {live ? `live with ${aiName()}` : "offline replay of the MVP's stored ideas"}</p>
        </div>
        {ledger && <Link className="btn ghost" href={`/ideas?run=${ledger.id}`}>Latest ideas</Link>}
      </header>

      <nav className="mchips" aria-label="Choose a moment">
        {moments.map((x) => (
          <Link key={x.id} href={`/run?moment=${x.id}`} className={`mchip${x.status !== "approved" ? " pend" : ""}${x.id === m.id ? " on" : ""}`} aria-current={x.id === m.id ? "page" : undefined}>
            <span>{x.id}{x.status !== "approved" ? " · pending" : ""}</span>
            <b>{x.name}</b>
          </Link>
        ))}
      </nav>

      <div className="cols">
        <div style={{ flex: "2 1 520px", display: "flex", flexDirection: "column", gap: 16 }}>
          <RunPanel key={m.id} momentId={m.id} steps={STEPS} initialRun={initialRun} canRun={!blocked} blockedReason={blocked} canReplay={live && offlineAvailable(m.id)} />
          {m.needs.length > 0 && (
            <div className="card">
              <div className="ct">Step 1 · who owns which need</div>
              <div className="scroll">
                <table className="t">
                  <thead><tr><th>Audience</th><th>Question</th><th className="num">Gap</th><th>Owner</th></tr></thead>
                  <tbody>
                    {m.needs.map((n) => (
                      <tr key={n.audience + n.question}>
                        <th scope="row">{n.audience}</th><td>{n.question}</td><td className="num">{n.asked * (6 - n.answered)}</td><td>{nameOf(n.owner)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
        <div style={{ flex: "1 1 280px", display: "flex", flexDirection: "column", gap: 16 }}>
          <WeightsForm initial={getWeights()} />
          <div className="card sunk">
            <div className="ct">Guardrails for this moment</div>
            <p style={{ margin: 0, fontSize: 14 }}><b>Sensitivities.</b> {m.sens.join(" ")}</p>
            <p style={{ margin: 0, fontSize: 14 }}><b>Overused.</b> {m.over.join("; ")}</p>
          </div>
        </div>
      </div>
    </>
  );
}

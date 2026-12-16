import Link from "next/link";
import { ComparePanel } from "@/components/compare";
import { getExperiments, getMoments, getRuns } from "@/lib/db";
import { SETUPS } from "@/lib/engine/compare";
import { aiConfigured } from "@/lib/engine/providers";
import { loadMvpSeed } from "@/lib/seed";

/** Dry Run 1 numbers from the VidCi Idea Funnel report: 10 creators × 5 setups × 10 ideas on MOM-03. */
const DRY_RUN_1 = [
  { k: "A", name: "Plain prompt", shared: 77, distinct: 44 },
  { k: "B", name: "+ Moment", shared: 82, distinct: 35 },
  { k: "C", name: "+ Signals", shared: 88, distinct: 34 },
  { k: "D", name: "+ Fingerprint", shared: 19, distinct: 88 },
  { k: "E", name: "+ Idea ledger (full VidCi)", shared: 3, distinct: 95 },
];

const VERDICT: Record<string, string> = { better: "ok", pass: "ok", worse: "bad" };

/** Where each Round 3 fix stands in this prototype's engine. */
const FIX_STATUS: Array<[string, string, string]> = [
  ["ok", "In the engine", "Creators claim in a seeded random order; a creator who loses ideas regenerates with every claimed concept as the avoid list (live mode)."],
  ["ok", "In the engine", "Each angle names its facet (offline: the moment's setting word it uses). Once two creators hold a facet, later angles on it lose 6 points."],
  ["ok", "In the engine", "One driver signal at most 3 kept ideas per creator and 3 per niche (music and dance, comedy, food, explainers)."],
  ["ok", "In the engine", "Off-brand or weak-fit angles (below 60) are dropped before ranking."],
  ["ok", "In the engine", "The writer is asked for 40% non-literal angles; a title showing the literal setting loses 5 points, and the share is measured."],
  ["warn", "Partly", "An angle whose title copies a fingerprint example is dropped. Only Vikram has examples so far; add more on the Creators page."],
];

export default function DryRuns() {
  const seed = loadMvpSeed();
  const runs = getRuns().filter((r) => r.status === "done" && r.metrics);
  const nameOf = (id: string) => getMoments().find((m) => m.id === id)?.name ?? id;
  const experiments = getExperiments();
  const runningExp = experiments.find((e) => e.status === "running") ?? null;
  const shown = experiments.find((e) => e.status === "done") ?? null;
  const approved = getMoments().filter((m) => m.status === "approved").map((m) => ({ id: m.id, name: m.name }));

  return (
    <>
      <header className="vh">
        <div>
          <div className="eyebrow">Evidence</div>
          <h1>Dry runs</h1>
          <p className="sub">The question every run answers: did any two creators get the same idea?</p>
        </div>
      </header>

      <div className="card">
        <div className="ct">Setup comparisons · does each layer of context make creators&apos; ideas more different?</div>
        <ComparePanel running={runningExp} live={aiConfigured()} moments={approved} />
        {shown && (
          <>
            <p className="sub" style={{ margin: 0 }}>
              Comparison #{shown.id} · {shown.mode === "replay" ? "replay of the report's ideas" : "live, new ideas"} · {nameOf(shown.momentId)} · {new Date(shown.finishedAt ?? shown.startedAt).toLocaleString()}
            </p>
            <div className="scroll">
              <table className="t">
                <thead>
                  <tr>
                    <th style={{ minWidth: 200 }}>Setup</th><th className="num">Ideas</th><th style={{ minWidth: 140 }}>Shared with another creator</th><th className="num">%</th><th className="num">Distinct concepts</th><th className="num">Ledger takes away</th>
                    {shown.mode === "replay" && <><th className="num">By report tags</th><th className="num">Reported</th><th className="num">Matcher agreement</th></>}
                  </tr>
                </thead>
                <tbody>
                  {shown.results.map((r) => (
                    <tr key={r.key}>
                      <th scope="row">{r.key} · {r.name}<div className="foot" style={{ fontWeight: 400 }}>{SETUPS.find((x) => x.key === r.key)?.adds}</div></th>
                      <td className="num">{r.ideas}</td>
                      <td><span className="bar"><i className={r.sharedPct > 50 ? "lo" : ""} style={{ width: `${r.sharedPct}%` }} /></span></td>
                      <td className="num">{r.sharedPct}%</td>
                      <td className="num">{r.distinct}</td>
                      <td className="num">{r.ledgerDrops}</td>
                      {shown.mode === "replay" && (
                        <>
                          <td className="num">{r.tags?.sharedPct}% · {r.tags?.distinct}</td>
                          <td className="num">{r.tags?.reported.shared}% · {r.tags?.reported.distinct}</td>
                          <td className="num" title="Precision: of the pairs the matcher called the same idea, how many the report's tags agree with. Recall: of the pairs the tags call the same, how many the matcher found.">
                            P {r.agreement?.precision.toFixed(2)} · R {r.agreement?.recall.toFixed(2)}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {shown.mode === "replay" && (
              <p className="foot">
                “By report tags” counts the concept tags stored with each idea in the report; “Reported” is what the report&apos;s AI reviewers published. They differ: the reviewers were stricter about what counts as the same idea.
                Matcher agreement compares this prototype&apos;s matcher with the tags over every pair of ideas from different creators: P is how often a match it makes is right, R is how many true matches it finds.
                {!aiConfigured() && " Offline, the matcher is word overlap: it misses many same-concept pairs, and on setup E it over-matches ideas that only share season vocabulary (“first kutcheri”, “canteen table”). Replay with a Claude API key to measure the live ledger’s matcher."}
              </p>
            )}
          </>
        )}
      </div>

      <div className="card">
        <div className="ct">Prototype runs · measured on every finished run</div>
        {runs.length === 0 ? <p className="sub" style={{ margin: 0 }}>No finished runs yet. <Link href="/run">Run a moment</Link> to see its numbers here.</p> : (
          <div className="scroll">
            <table className="t">
              <thead>
                <tr>
                  <th>Run</th><th>Moment</th><th className="num">Kept</th><th className="num">Shared before ledger</th><th className="num">Shared after</th>
                  <th className="num">Off-brand</th><th className="num">Breaches</th><th className="num">Fading cited</th><th className="num">Non-literal</th><th className="num">Signal-driven</th><th className="num">Stretch</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => {
                  const x = r.metrics!;
                  return (
                    <tr key={r.id}>
                      <th scope="row"><Link href={`/ideas?run=${r.id}`}>#{r.id}</Link> <span className="foot">{r.mode}</span></th>
                      <td>{nameOf(r.momentId)}</td>
                      <td className="num">{x.kept}</td>
                      <td className="num">{x.sharedBeforeLedger}%</td>
                      <td className="num"><span className={`pill ${x.sharedAfterLedger === 0 ? "ok" : "bad"}`}>{x.sharedAfterLedger}%</span></td>
                      <td className="num">{x.offBrandKept}</td>
                      <td className="num">{x.breaches}</td>
                      <td className="num">{x.fadingCited}</td>
                      <td className="num"><span className={`pill ${x.nonLiteralPct >= 40 ? "ok" : "warn"}`}>{x.nonLiteralPct}%</span></td>
                      <td className="num">{x.signalDrivenPct}%</td>
                      <td className="num">{x.stretch}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="foot">Targets from Round 2: shared after ledger 0%, off-brand 1 or fewer, breaches 0, fading cited 5% or less, non-literal 40% or more.</p>
      </div>

      <div className="card">
        <div className="ct">{seed.runs.dr1.name} · {seed.runs.dr1.moment} · {seed.runs.dr1.n}</div>
        <div className="scroll">
          <table className="t">
            <thead><tr><th>Setup</th><th>Ideas sharing a concept</th><th className="num">%</th><th className="num">Distinct concepts</th></tr></thead>
            <tbody>
              {DRY_RUN_1.map((r) => (
                <tr key={r.k}>
                  <th scope="row">{r.k} · {r.name}</th>
                  <td style={{ width: "45%" }}><span className="bar"><i className={r.shared > 50 ? "lo" : ""} style={{ width: `${r.shared}%` }} /></span></td>
                  <td className="num">{r.shared}%</td>
                  <td className="num">{r.distinct}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="note ok">{seed.runs.dr1.lesson}</p>
      </div>

      <div className="card">
        <div className="ct">Round 2 tuning · before and after</div>
        <div className="scroll">
          <table className="t">
            <thead><tr><th>Measure</th><th className="num">Before</th><th className="num">After</th><th className="num">Target</th><th>Verdict</th></tr></thead>
            <tbody>
              {seed.runs.r2.map(([measure, before, after, target, verdict]) => (
                <tr key={measure}>
                  <th scope="row">{measure}</th><td className="num">{before}</td><td className="num">{after}</td><td className="num">{target}</td>
                  <td><span className={`pill ${VERDICT[verdict] ?? ""}`}>{verdict}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div className="ct">Round 3 fixes · where each stands in this prototype</div>
        <div className="g3">
          {seed.runs.fixes.map(([title, detail], i) => (
            <div key={title}>
              <b>{i + 1}. {title}</b> <span className={`pill ${FIX_STATUS[i]?.[0] ?? ""}`}>{FIX_STATUS[i]?.[1]}</span>
              <p style={{ fontSize: 14, color: "var(--mut)" }}>{detail}</p>
              <p className="foot">{FIX_STATUS[i]?.[2]}</p>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

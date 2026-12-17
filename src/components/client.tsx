"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Idea, Run, Weights } from "@/lib/types";

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  return data;
}

/* ---------- Moments: the human approval gate ---------- */

export function ApproveButton({ id, approved }: { id: string; approved: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className={approved ? "vb" : "btn"}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await send(`/api/moments/${id}/approve`, "POST", { approved: !approved }).catch(() => null);
        setBusy(false);
        router.refresh();
      }}
    >
      {approved ? "Move back to pending" : "Approve moment"}
    </button>
  );
}

/* ---------- Creators: extra boundaries ---------- */

export function BoundaryForm({ id, extra }: { id: string; extra: string[] }) {
  const router = useRouter();
  const [term, setTerm] = useState("");
  const [error, setError] = useState("");
  return (
    <form
      className="row"
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        try {
          await send(`/api/creators/${id}/boundary`, "POST", { term });
          setTerm("");
          router.refresh();
        } catch (err) {
          setError((err as Error).message);
        }
      }}
    >
      <label className="fld" style={{ flex: "1 1 200px" }}>
        Add a topic this creator will never touch
        <input className="inp" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="for example: politics" />
      </label>
      <button className="vb" type="submit" style={{ alignSelf: "flex-end" }}>Add</button>
      {extra.length > 0 && (
        <button
          className="vb"
          type="button"
          style={{ alignSelf: "flex-end" }}
          onClick={async () => { await send(`/api/creators/${id}/boundary`, "DELETE").catch(() => null); router.refresh(); }}
        >
          Clear added topics
        </button>
      )}
      {error && <p className="note bad" style={{ flexBasis: "100%" }}>{error}</p>}
    </form>
  );
}

/** Add a past post to the creator's fingerprint examples. */
export function ExampleForm({ id }: { id: string }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  return (
    <form
      className="row"
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        try { await send(`/api/creators/${id}/examples`, "POST", { title }); setTitle(""); router.refresh(); }
        catch (err) { setError((err as Error).message); }
      }}
    >
      <label className="fld" style={{ flex: "1 1 200px" }}>
        Add a past post title
        <input className="inp" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="for example: Same Raga, Different World #42" />
      </label>
      <button className="vb" type="submit" style={{ alignSelf: "flex-end" }}>Add</button>
      {error && <p className="note bad" style={{ flexBasis: "100%" }}>{error}</p>}
    </form>
  );
}

/* ---------- Ideas: the creator's gut check ---------- */

export function VoteButtons({ idea }: { idea: Pick<Idea, "id" | "vote"> }) {
  const [vote, setVote] = useState(idea.vote);
  const cast = async (v: "yes" | "no") => {
    const next = vote === v ? null : v;
    setVote(next);
    await send(`/api/ideas/${idea.id}/vote`, "POST", { vote: next }).catch(() => setVote(vote));
  };
  return (
    <div className="vote">
      <span>Creator's gut check:</span>
      <button className={`vb${vote === "yes" ? " on" : ""}`} aria-pressed={vote === "yes"} onClick={() => cast("yes")}>I would film this</button>
      <button className={`vb${vote === "no" ? " on" : ""}`} aria-pressed={vote === "no"} onClick={() => cast("no")}>Not me</button>
      {vote === "no" && <span>Saved. This concept is now on the creator's avoid list for the next run.</span>}
    </div>
  );
}

/* ---------- Moment run: weights ---------- */

const LABELS: Array<[keyof Weights, string, string]> = [
  ["f", "Creator fit", "Thesis, traits, voice"],
  ["n", "Audience need", "Owns an unanswered question"],
  ["m", "Moment link", "Tied to this window"],
  ["s", "Signal lift", "Measured vs their usual"],
  ["e", "Feasibility", "Skills and effort"],
];

export function WeightsForm({ initial }: { initial: Weights }) {
  const [w, setW] = useState(initial);
  const [state, setState] = useState<"" | "saving" | "saved" | string>("");
  const total = w.f + w.n + w.m + w.s + w.e;
  return (
    <div className="card">
      <div className="ct">Score weights, used in the next run</div>
      {LABELS.map(([k, label, hint]) => (
        <label key={k} className="rng">
          {label}
          <input type="range" min={0} max={50} value={w[k]} onChange={(e) => { setW({ ...w, [k]: Number(e.target.value) }); setState(""); }} />
          <b>{w[k]}</b>
          <small>{hint}</small>
        </label>
      ))}
      <div className="row">
        <button
          className="vb"
          disabled={state === "saving"}
          onClick={async () => {
            setState("saving");
            try { await send("/api/settings/weights", "PUT", w); setState("saved"); } catch (e) { setState((e as Error).message); }
          }}
        >
          Save weights
        </button>
        <span className="foot">Total {total}. Scores are normalised, so the total need not be 100.</span>
      </div>
      {state === "saved" && <p className="note ok">Saved. The next run ranks with these weights.</p>}
      {state && state !== "saved" && state !== "saving" && <p className="note bad">{state}</p>}
    </div>
  );
}

/* ---------- Moment run: start and follow a run ---------- */

type Step = { n: number; title: string; detail: string };

export function RunPanel({ momentId, steps, initialRun, canRun, blockedReason, canReplay = false }: {
  momentId: string; steps: Step[]; initialRun: Run | null; canRun: boolean; blockedReason: string; canReplay?: boolean;
}) {
  const router = useRouter();
  const [run, setRun] = useState<Run | null>(initialRun);
  const [error, setError] = useState("");
  const running = run?.status === "running";

  useEffect(() => { setRun(initialRun); setError(""); }, [initialRun?.id, momentId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!run || run.status !== "running") return;
    const t = setInterval(async () => {
      const next = (await fetch(`/api/runs/${run.id}`).then((r) => r.json()).catch(() => null)) as Run | null;
      if (!next) return;
      setRun(next);
      if (next.status !== "running") router.refresh();
    }, 1000);
    return () => clearInterval(t);
  }, [run?.id, run?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async (mode: "auto" | "offline" = "auto") => {
    setError("");
    try {
      const { runId } = (await send("/api/runs", "POST", { momentId, mode })) as { runId: number };
      const first = (await fetch(`/api/runs/${runId}`).then((r) => r.json())) as Run;
      setRun(first);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const stateOf = (n: number) => {
    if (!run) return "";
    if (run.status === "done" || run.step > n) return "done";
    if (run.step === n) return run.status === "failed" ? "failed" : "running";
    return "";
  };

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <div className="ct">How this run works</div>
          {run && (
            <p className="sub" style={{ margin: 0 }}>
              Run #{run.id} · {run.mode === "live" ? "live" : "offline replay"} · {run.status === "running" ? run.stepLabel : run.status === "done" ? "complete" : "failed"}
            </p>
          )}
        </div>
        <span className="row">
          {canReplay && (
            <button className="btn ghost" onClick={() => start("offline")} disabled={!canRun || running} title="Replay the MVP's stored ideas instead of calling the AI">
              Replay offline
            </button>
          )}
          <button className="btn" onClick={() => start()} disabled={!canRun || running}>
            {running ? "Running…" : run ? "Run again" : "Run this moment"}
          </button>
        </span>
      </div>
      {!canRun && <p className="note gold">{blockedReason}</p>}
      {error && <p className="note bad">{error}</p>}
      <div>
        {steps.map((s) => {
          const st = stateOf(s.n);
          return (
            <div key={s.n} className="step">
              <div className="k">{s.n}</div>
              <div>
                <b>{s.title}</b>
                <p>{s.detail}</p>
              </div>
              <span className={`pill ${st === "done" ? "ok" : st === "running" ? "acc" : st === "failed" ? "bad" : ""}`}>
                {st === "done" ? "Done" : st === "running" ? "Working" : st === "failed" ? "Failed" : "Waiting"}
              </span>
            </div>
          );
        })}
      </div>
      {run?.status === "failed" && <p className="note bad">The run stopped: {run.error}</p>}
      {run?.status === "done" && run.metrics && (
        <p className="note ok">
          {run.metrics.kept} ideas claimed for {run.metrics.creators} creators. {run.metrics.collisionsFound} collisions fixed by the ledger.{" "}
          <Link href={`/ideas?run=${run.id}`}>Open the ideas</Link>
        </p>
      )}
      {run && run.log.length > 0 && (
        <details open={running}>
          <summary className="ct" style={{ cursor: "pointer" }}>Run log ({run.log.length})</summary>
          <div className="log">
            {run.log.map((l, i) => (
              <div key={i}>
                {new Date(l.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "Asia/Kolkata" })} · <span>{l.text}</span>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

/** Copies a creator's private link (with this site's address) so the team can send it to them. */
export function CopyLink({ path }: { path: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className="vb" onClick={async () => {
      try { await navigator.clipboard.writeText(`${window.location.origin}${path}`); setDone(true); setTimeout(() => setDone(false), 2000); }
      catch { window.prompt("Copy this link:", `${window.location.origin}${path}`); }
    }}>{done ? "Copied" : "Copy link"}</button>
  );
}

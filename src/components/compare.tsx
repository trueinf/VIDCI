"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Experiment } from "@/lib/types";

/** Start a setup comparison and follow it until it finishes. */
export function ComparePanel({ running, live, moments }: {
  running: Experiment | null; live: boolean; moments: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const [exp, setExp] = useState<Experiment | null>(running);
  const [momentId, setMomentId] = useState(moments[0]?.id ?? "");
  const [confirmLive, setConfirmLive] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!exp || exp.status !== "running") return;
    const t = setInterval(async () => {
      const next = (await fetch(`/api/experiments/${exp.id}`).then((r) => r.json()).catch(() => null)) as Experiment | null;
      if (!next) return;
      setExp(next);
      if (next.status !== "running") router.refresh();
    }, 1000);
    return () => clearInterval(t);
  }, [exp?.id, exp?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async (mode: "replay" | "live") => {
    setError("");
    const res = await fetch("/api/experiments", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode, momentId }) });
    const data = await res.json();
    if (!res.ok) { setError(data.error || "Could not start."); return; }
    setConfirmLive(false);
    setExp((await fetch(`/api/experiments/${data.id}`).then((r) => r.json())) as Experiment);
  };
  const busy = exp?.status === "running";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div className="row">
        <button className="btn" disabled={busy} onClick={() => start("replay")}>Replay Dry Run 1</button>
        <span className="foot">The report’s 500 ideas, measured by this prototype’s ledger{live ? " with the AI as the matcher" : " (offline word matching)"}.</span>
      </div>
      <div className="row">
        <label className="fld">
          Live comparison on
          <select value={momentId} onChange={(e) => { setMomentId(e.target.value); setConfirmLive(false); }} disabled={!live || busy}>
            {moments.map((m) => <option key={m.id} value={m.id}>{m.id} · {m.name}</option>)}
          </select>
        </label>
        {!confirmLive ? (
          <button className="btn ghost" style={{ alignSelf: "flex-end" }} disabled={!live || busy} onClick={() => setConfirmLive(true)}>Run all five setups live</button>
        ) : (
          <span className="row" style={{ alignSelf: "flex-end" }}>
            <span className="note warn">About 55 AI calls, roughly $5 with Claude Opus (OpenAI prices differ). Start?</span>
            <button className="btn" onClick={() => start("live")}>Start</button>
            <button className="vb" onClick={() => setConfirmLive(false)}>Cancel</button>
          </span>
        )}
      </div>
      {!live && <p className="foot" style={{ margin: 0 }}>Live comparisons need an ANTHROPIC_API_KEY or OPENAI_API_KEY in .env.local.</p>}
      {busy && <p className="note gold">Working: {exp!.step} · {exp!.results.length} of 5 setups measured</p>}
      {exp?.status === "failed" && <p className="note bad">The comparison stopped: {exp.error}</p>}
      {error && <p className="note bad">{error}</p>}
    </div>
  );
}

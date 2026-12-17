"use client";

import { useState } from "react";

type Found = { question: string; title: string; creator: string; handle: string; place: string; status: string; moment: string };

/** "Ask anything": shows the videos that already answer a question, or says where it went if none does. */
export function AskBox({ place, placeName }: { place: string; placeName: string }) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ asked: string; found: Found[]; routed: { count: number } | null } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/watch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: q, place }) });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error || "Something went wrong.");
      setResult({ asked: q.trim(), found: b.found, routed: b.routed });
      if (b.routed) setQ("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-ask">
      <form onSubmit={submit} className="w-ask-row" role="search">
        <label htmlFor="ask" className="sr-only">Ask anything about the season</label>
        <input id="ask" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Ask anything about the season in ${placeName}`} maxLength={200} autoComplete="off" />
        <button className="btn" disabled={busy || q.trim().length < 8}>{busy ? "Looking…" : "Ask"}</button>
      </form>
      {error && <p className="note bad" role="alert" style={{ margin: 0 }}>{error}</p>}
      {result && (
        <div className="w-ask-result" aria-live="polite">
          {result.found.length > 0 && (
            <>
              <div className="ct">{result.routed ? "Close, but not quite:" : "Already answered"}</div>
              {result.found.map((f) => (
                <div key={f.title} className="w-hit">
                  <span className="w-q">“{f.question}”</span>
                  <b>{f.title}</b>
                  <span className="foot">{f.creator} {f.handle} · {f.status}</span>
                </div>
              ))}
            </>
          )}
          {result.routed && (
            <p className="note ok" style={{ margin: 0 }}>
              Nobody has answered “{result.asked}” yet, so it went to the creators near you
              {result.routed.count > 1 ? `, along with ${result.routed.count - 1} other ${result.routed.count === 2 ? "person" : "people"} who asked it` : ""}.
              Tomorrow's video starts with today's question.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

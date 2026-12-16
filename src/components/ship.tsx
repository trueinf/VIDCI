"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  return data as Record<string, unknown>;
}

/** Shared by every button here: run, refresh (or go somewhere), show the error inline. */
function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true); setError("");
    try { const to = await fn(); if (to) router.push(to); else router.refresh(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  return { busy, error, run };
}

/** Upload a cut of a ready script. The shot log is optional: with Claude it is what gets reviewed. */
export function UploadCut({ scriptId, next, live }: { scriptId: number; next: boolean; live: boolean }) {
  const { busy, error, run } = useAction();
  const [log, setLog] = useState("");
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); run(async () => { const c = await post("/api/cuts", { scriptId, shotLog: log }); return `/review?cut=${c.id}`; }); }}
      style={{ display: "grid", gap: 8 }}
    >
      <label className="fld">
        Shot log of the cut {live ? "(the AI reviews it against the script and brief)" : "(optional; reviewed by the AI once a key is set)"}
        <textarea className="inp" rows={3} value={log} onChange={(e) => setLog(e.target.value)}
          placeholder={"0:00 text hook on screen, first bow stroke\n0:14 retune pause\n0:21 street noise, an auto plays the film song"} />
      </label>
      <div className="row">
        <button className="btn" type="submit" disabled={busy}>{busy ? "Reviewing…" : next ? "Upload the next cut" : "Upload cut for review"}</button>
        {error && <span className="note bad">{error}</span>}
      </div>
    </form>
  );
}

export function FixToggle({ cutId, index, applied, disabled }: { cutId: number; index: number; applied: boolean; disabled: boolean }) {
  const { busy, error, run } = useAction();
  return (
    <span style={{ display: "grid", justifyItems: "end", gap: 4 }}>
      <button className={`vb${applied ? " on" : ""}`} disabled={busy || disabled} aria-pressed={applied}
        onClick={() => run(async () => { await post(`/api/cuts/${cutId}`, { action: "fix", index, value: !applied }); })}>
        {applied ? "Done" : "Mark done"}
      </button>
      {error && <span className="note bad">{error}</span>}
    </span>
  );
}

export function PostButton({ cutId, blocked }: { cutId: number; blocked: boolean }) {
  const { busy, error, run } = useAction();
  return (
    <span className="row">
      <button className="btn" disabled={busy || blocked}
        onClick={() => run(async () => { await post(`/api/cuts/${cutId}`, { action: "post" }); return "/performance"; })}>
        {busy ? "Posting…" : "Mark as posted"}
      </button>
      {error && <span className="note bad">{error}</span>}
    </span>
  );
}

export function ResultForm({ postId }: { postId: number }) {
  const { busy, error, run } = useAction();
  const [views, setViews] = useState("");
  return (
    <form className="row" onSubmit={(e) => { e.preventDefault(); run(async () => { await post(`/api/posts/${postId}`, { views }); }); }}>
      <input className="inp" inputMode="numeric" aria-label="Views" placeholder="views, e.g. 412000" value={views} onChange={(e) => setViews(e.target.value)} style={{ width: 150 }} />
      <button className="vb" type="submit" disabled={busy || !views.trim()}>Record</button>
      {error && <span className="note bad">{error}</span>}
    </form>
  );
}

export function SendAsk({ creatorId, itemId, momentId, moments }: { creatorId: string; itemId: string; momentId?: string; moments: Array<{ id: string; name: string }> }) {
  const { busy, error, run } = useAction();
  const [m, setM] = useState(momentId ?? "");
  return (
    <span style={{ display: "grid", justifyItems: "end", gap: 4 }}>
      <span className="row">
        <select className="inp" aria-label="Moment" value={m} onChange={(e) => setM(e.target.value)} style={{ maxWidth: 210 }}>
          <option value="">Choose a moment…</option>
          {moments.map((x) => <option key={x.id} value={x.id}>{x.id} · {x.name}</option>)}
        </select>
        <button className="vb" disabled={busy || !m} onClick={() => run(async () => { await post(`/api/reputation/${creatorId}`, { action: "ask", itemId, momentId: m }); })}>
          Send to need library
        </button>
      </span>
      {error && <span className="note bad">{error}</span>}
    </span>
  );
}

export function SendToBrief({ creatorId, itemId }: { creatorId: string; itemId: string }) {
  const { busy, error, run } = useAction();
  return (
    <span style={{ display: "grid", justifyItems: "end", gap: 4 }}>
      <button className="vb" disabled={busy} onClick={() => run(async () => { await post(`/api/reputation/${creatorId}`, { action: "brief", itemId }); })}>Add to brief</button>
      {error && <span className="note bad">{error}</span>}
    </span>
  );
}

export function CommentsForm({ creatorId, live }: { creatorId: string; live: boolean }) {
  const { busy, error, run } = useAction();
  const [text, setText] = useState("");
  const [done, setDone] = useState("");
  return (
    <form style={{ display: "grid", gap: 8 }} onSubmit={(e) => {
      e.preventDefault();
      run(async () => {
        const r = await post(`/api/reputation/${creatorId}`, { action: "comments", text });
        setDone(`Read by ${r.by}: ${r.merged} joined an existing point, ${r.added} started a new one.`); setText("");
      });
    }}>
      <label className="fld">
        Paste comments, one per line {live ? "(classified by the AI)" : "(classified by keyword rules offline)"}
        <textarea className="inp" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder={"What raga is this?\nThe reveal gave me chills\nEnds too fast!"} />
      </label>
      <div className="row">
        <button className="btn" type="submit" disabled={busy || !text.trim()}>{busy ? "Reading…" : "Classify comments"}</button>
        {done && <span className="note ok">{done}</span>}
        {error && <span className="note bad">{error}</span>}
      </div>
    </form>
  );
}

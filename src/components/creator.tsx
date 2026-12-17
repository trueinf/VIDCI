"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** One call to the creator's own API, with a busy flag and an error line. */
function useAct(token: string) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (body: Record<string, unknown>, after?: () => void) => {
    setBusy(true); setError("");
    try {
      const res = await fetch(`/api/c/${token}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Something went wrong. Try again.");
      after?.();
      router.refresh();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return { busy, error, run };
}

export function GutCheck({ token, ideaId, vote, hasScript }: { token: string; ideaId: number; vote: "yes" | "no" | null; hasScript: boolean }) {
  const { busy, error, run } = useAct(token);
  return (
    <div className="vote" style={{ flexDirection: "column", alignItems: "stretch" }}>
      <div className="row">
        <span>Would you film this?</span>
        <button className={`vb${vote === "yes" ? " on" : ""}`} aria-pressed={vote === "yes"} disabled={busy}
          onClick={() => run({ action: "vote", ideaId, vote: vote === "yes" ? null : "yes" })}>I would film this</button>
        <button className={`vb${vote === "no" ? " on" : ""}`} aria-pressed={vote === "no"} disabled={busy}
          onClick={() => run({ action: "vote", ideaId, vote: vote === "no" ? null : "no" })}>Not me</button>
      </div>
      {vote === "no" && <p className="foot">Noted. VidCi won’t suggest this kind of idea to you again.</p>}
      {vote === "yes" && !hasScript && (
        <div className="row">
          <button className="btn" disabled={busy} onClick={() => run({ action: "write", ideaId })}>{busy ? "Writing your script…" : "Write my script"}</button>
          <span className="foot">Takes about half a minute.</span>
        </div>
      )}
      {error && <p className="note bad">{error}</p>}
    </div>
  );
}

export function ScriptActions({ token, scriptId, ideaId, signed, canRevise }: { token: string; scriptId: number; ideaId: number; signed: boolean; canRevise: boolean }) {
  const { busy, error, run } = useAct(token);
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div className="row">
        <button className={signed ? "vb on" : "btn"} aria-pressed={signed} disabled={busy} onClick={() => run({ action: "signoff", scriptId, value: !signed })}>
          {signed ? "✓ I’d film this script" : "I’d film this script"}
        </button>
        {canRevise && <button className="vb" disabled={busy} aria-expanded={open} onClick={() => setOpen(!open)}>Ask for a change</button>}
      </div>
      {open && (
        <form style={{ display: "flex", flexDirection: "column", gap: 8 }} onSubmit={(e) => { e.preventDefault(); run({ action: "write", ideaId, note }, () => { setNote(""); setOpen(false); }); }}>
          <label className="fld">What should change?
            <textarea className="inp" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="for example: open on my hands, not my face; keep it under 20 seconds" />
          </label>
          <button className="btn" type="submit" disabled={busy || !note.trim()}>{busy ? "Rewriting…" : "Send"}</button>
        </form>
      )}
      {error && <p className="note bad">{error}</p>}
    </div>
  );
}

export function UploadCut({ token, scriptId, label }: { token: string; scriptId: number; label: string }) {
  const { busy, error, run } = useAct(token);
  const [log, setLog] = useState("");
  return (
    <form style={{ display: "flex", flexDirection: "column", gap: 8 }} onSubmit={(e) => { e.preventDefault(); run({ action: "upload", scriptId, shotLog: log }, () => setLog("")); }}>
      <label className="fld">{label}
        <textarea className="inp" rows={3} value={log} onChange={(e) => setLog(e.target.value)}
          placeholder="Shot by shot, with times: 0–2s close-up of the bow, text “wait for it”; 2–6s …" />
      </label>
      <div className="row">
        <button className="btn" type="submit" disabled={busy}>{busy ? "Reviewing…" : "Send for review"}</button>
        <span className="foot">The prototype has no video engine: describe the cut and the review reads that.</span>
      </div>
      {error && <p className="note bad">{error}</p>}
    </form>
  );
}

export function FixBox({ token, cutId, index, text, points, applied }: { token: string; cutId: number; index: number; text: string; points: number; applied: boolean }) {
  const { busy, error, run } = useAct(token);
  return (
    <li>
      <label className="row" style={{ alignItems: "flex-start", flexWrap: "nowrap", gap: 10 }}>
        <input type="checkbox" checked={applied} disabled={busy} onChange={(e) => run({ action: "fix", cutId, index, value: e.target.checked })}
          style={{ width: 22, height: 22, marginTop: 2, flex: "0 0 auto" }} />
        <span>{text} <span className="foot">+{points}</span></span>
      </label>
      {error && <p className="note bad">{error}</p>}
    </li>
  );
}

export function PostButton({ token, cutId, blocked }: { token: string; cutId: number; blocked: boolean }) {
  const { busy, error, run } = useAct(token);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <button className="btn" disabled={busy || blocked} onClick={() => run({ action: "post", cutId })}>I’ve posted it</button>
      {error && <p className="note bad">{error}</p>}
    </div>
  );
}

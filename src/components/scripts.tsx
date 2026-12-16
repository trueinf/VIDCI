"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  return data as { id: number };
}

/** On an idea card: write its script, or open the one it has. */
export function ScriptButton({ ideaId, scriptId, version }: { ideaId: number; scriptId: number | null; version: number | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (scriptId) {
    return <Link className="vb" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }} href={`/scripts?id=${scriptId}`}>Open script v{version}</Link>;
  }
  return (
    <>
      <button
        className="vb"
        disabled={busy}
        onClick={async () => {
          setBusy(true); setError("");
          try { const sc = await post("/api/scripts", { ideaId }); router.push(`/scripts?id=${sc.id}`); }
          catch (e) { setError((e as Error).message); setBusy(false); }
        }}
      >
        {busy ? "Writing…" : "Write script"}
      </button>
      {error && <span className="note bad">{error}</span>}
    </>
  );
}

/** A human check a person signs off. */
export function HumanTick({ scriptId, k, ok }: { scriptId: number; k: string; ok: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className={`vb${ok ? " on" : ""}`}
      aria-pressed={ok}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await post(`/api/scripts/${scriptId}`, { key: k, value: !ok }).catch(() => null);
        setBusy(false);
        router.refresh();
      }}
    >
      {ok ? "Signed off" : "Sign off"}
    </button>
  );
}

/** Ask for the next version. Needs an AI key. */
export function ReviseForm({ ideaId, live }: { ideaId: number; live: boolean }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="row"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true); setError("");
        try { const sc = await post("/api/scripts", { ideaId, note }); setNote(""); router.push(`/scripts?id=${sc.id}`); router.refresh(); }
        catch (err) { setError((err as Error).message); }
        setBusy(false);
      }}
    >
      <label className="fld" style={{ flex: "1 1 260px" }}>
        What should the next version change?
        <input className="inp" value={note} onChange={(e) => setNote(e.target.value)} disabled={!live} placeholder={live ? "for example: shorter middle, Tamil-first captions" : "Revising needs an AI key (Claude or OpenAI) in .env.local"} />
      </label>
      <button className="btn ghost" type="submit" disabled={!live || busy} style={{ alignSelf: "flex-end" }}>{busy ? "Writing…" : "Write next version"}</button>
      {error && <p className="note bad" style={{ flexBasis: "100%" }}>{error}</p>}
    </form>
  );
}

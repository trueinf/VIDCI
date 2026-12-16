"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

export function ScanButton({ live }: { live: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: string; text: string } | null>(null);
  return (
    <div className="row">
      <button className="btn" disabled={busy} onClick={async () => {
        setBusy(true); setMsg(null);
        try {
          const r = await post("/api/radar", { action: "scan" });
          const drafted = r.draftedBy.length ? ` Drafted by ${[...new Set(r.draftedBy as string[])].join(" and ")}.` : "";
          setMsg({ tone: "ok", text: `Scanned for ${r.today}: ${r.groups} things moving, ${r.added} new, ${r.updated} updated, ${r.decided} already decided.${drafted}` });
          router.refresh();
        } catch (e) { setMsg({ tone: "bad", text: (e as Error).message }); }
        setBusy(false);
      }}>{busy ? (live ? "Scanning and drafting…" : "Scanning…") : "Scan now"}</button>
      {msg && <p className={`note ${msg.tone}`}>{msg.text}</p>}
    </div>
  );
}

const KINDS = [
  { kind: "search", label: "Search trends", accept: ".csv", hint: "Google Trends → Interest over time → download CSV" },
  { kind: "calendar", label: "Event calendar", accept: ".ics", hint: "Any .ics file: Google Calendar, sabha schedules, holidays" },
  { kind: "social", label: "Social posts", accept: ".csv", hint: "CSV with columns date, hashtag, posts (platform optional)" },
] as const;

export function ImportForm() {
  const router = useRouter();
  const [kind, setKind] = useState<(typeof KINDS)[number]["kind"]>("search");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: string; text: string } | null>(null);
  const k = KINDS.find((x) => x.kind === kind)!;
  return (
    <form style={{ display: "flex", flexDirection: "column", gap: 10 }} onSubmit={async (e) => {
      e.preventDefault();
      if (!file) { setMsg({ tone: "bad", text: "Choose a file to import." }); return; }
      setBusy(true); setMsg(null);
      try {
        const r = await post("/api/radar", { action: "import", kind, text: await file.text(), fileName: file.name });
        setMsg({ tone: "ok", text: `${r.summary} Scan to look for moments in it.` });
        router.refresh();
      } catch (err) { setMsg({ tone: "bad", text: (err as Error).message }); }
      setBusy(false);
    }}>
      <div className="ct">Import your own data</div>
      <div className="row">
        <label className="fld" style={{ flex: "1 1 160px" }}>Feed
          <select value={kind} onChange={(e) => { setKind(e.target.value as typeof kind); setFile(null); }}>
            {KINDS.map((x) => <option key={x.kind} value={x.kind}>{x.label}</option>)}
          </select>
        </label>
        <label className="fld" style={{ flex: "2 1 220px" }}>File
          <input key={kind} className="inp" type="file" accept={k.accept} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
      </div>
      <p className="foot">{k.hint}. Series with the same name replace the old ones.</p>
      <div className="row">
        <button className="btn ghost" type="submit" disabled={busy}>{busy ? "Importing…" : "Import"}</button>
        <button className="vb" type="button" disabled={busy} onClick={async () => {
          setBusy(true); setMsg(null);
          try { const r = await post("/api/radar", { action: "reset" }); setMsg({ tone: "ok", text: r.summary }); router.refresh(); }
          catch (err) { setMsg({ tone: "bad", text: (err as Error).message }); }
          setBusy(false);
        }}>Reset to sample feeds</button>
      </div>
      {msg && <p className={`note ${msg.tone}`}>{msg.text}</p>}
    </form>
  );
}

type Draft = { name: string; win: string; peak: string; aud: string };

export function CandidateActions({ id, draft, matchId, matchName, moments }: {
  id: string; draft: Draft; matchId: string | null; matchName: string; moments: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const [f, setF] = useState(draft);
  const [target, setTarget] = useState(matchId ?? "");
  const [mode, setMode] = useState<"create" | "merge">(matchId ? "merge" : "create");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const act = async (body: Record<string, unknown>, then?: (r: { moment?: { id: string } }) => void) => {
    setBusy(true); setError("");
    try { const r = await post(`/api/radar/${id}`, body); then?.(r); router.refresh(); }
    catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const set = (k: keyof Draft) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div className="row" role="group" aria-label="Decision">
        <button className={`vb${mode === "create" ? " on" : ""}`} aria-pressed={mode === "create"} onClick={() => setMode("create")}>New moment</button>
        <button className={`vb${mode === "merge" ? " on" : ""}`} aria-pressed={mode === "merge"} onClick={() => setMode("merge")}>Add to an existing moment</button>
      </div>
      {mode === "create" ? (
        <>
          <div className="row">
            <label className="fld" style={{ flex: "2 1 240px" }}>Name<input className="inp" value={f.name} onChange={set("name")} /></label>
            <label className="fld" style={{ flex: "1 1 140px" }}>Window<input className="inp" value={f.win} onChange={set("win")} /></label>
            <label className="fld" style={{ flex: "1 1 100px" }}>Peak<input className="inp" value={f.peak} onChange={set("peak")} /></label>
          </div>
          <label className="fld">Audience<input className="inp" value={f.aud} onChange={set("aud")} /></label>
          <div className="row">
            <button className="btn" disabled={busy} onClick={() => act({ action: "create", ...f })}>Create moment</button>
            <button className="vb" disabled={busy} onClick={() => act({ action: "dismiss" })}>Dismiss</button>
            <span className="foot">Creating approves it: it can be run at once.</span>
          </div>
        </>
      ) : (
        <>
          <label className="fld">Moment
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Choose a moment</option>
              {moments.map((m) => <option key={m.id} value={m.id}>{m.id} · {m.name}</option>)}
            </select>
          </label>
          <div className="row">
            <button className="btn" disabled={busy || !target} onClick={() => act({ action: "merge", momentId: target })}>
              Add evidence{target ? ` to ${target}` : ""}
            </button>
            <button className="vb" disabled={busy} onClick={() => act({ action: "dismiss" })}>Dismiss</button>
            <span className="foot">{target && target === matchId ? `Radar thinks this is ${matchName}. ` : ""}The evidence becomes ground facts in its briefs.</span>
          </div>
        </>
      )}
      {error && <p className="note bad">{error}</p>}
    </div>
  );
}

export function ReopenButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button className="vb" disabled={busy} onClick={async () => {
      setBusy(true);
      try { await post(`/api/radar/${id}`, { action: "reopen" }); router.refresh(); } catch { /* the page shows the state either way */ }
      setBusy(false);
    }}>Reopen</button>
  );
}

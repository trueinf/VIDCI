"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

async function act(id: string, body: Record<string, unknown>) {
  const res = await fetch(`/api/notes/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  return data;
}

const LADDER = ["unconfirmed", "likely", "verified"];

/** The verification ladder: the reviewer moves the claim as evidence comes in. */
export function Ladder({ id, level, locked, minLevel }: { id: string; level: number; locked: boolean; minLevel: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div>
      <div className="row" role="group" aria-label="Verification ladder">
        {LADDER.map((name, i) => {
          const on = i === level;
          const tone = on ? (i === 0 ? "gold" : "ok") : "";
          return (
            <button
              key={name}
              className={`ladder ${tone}`}
              aria-pressed={on}
              disabled={busy || locked || i < minLevel}
              onClick={async () => {
                setBusy(true); setError("");
                try { await act(id, { action: "level", level: i }); router.replace(`/scout?note=${id}`); router.refresh(); } catch (e) { setError((e as Error).message); }
                setBusy(false);
              }}
            >
              {on ? "● " : ""}{name}
            </button>
          );
        })}
      </div>
      {error && <p className="note bad" style={{ marginTop: 8 }}>{error}</p>}
    </div>
  );
}

/** Approve, request changes or reject. Approve stays closed until the claim is at least likely. */
export function NoteActions({ id, canApprove, hint }: { id: string; canApprove: boolean; hint: string }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (action: string) => {
    setBusy(true); setError("");
    try { await act(id, { action, text }); setText(""); router.replace(`/scout?note=${id}`); router.refresh(); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <label className="fld">
        Note to the scout (needed to request changes)
        <input className="inp" value={text} onChange={(e) => setText(e.target.value)} placeholder="for example: can you get the troupe leader's number?" />
      </label>
      <div className="row">
        <button className="btn" disabled={!canApprove || busy} onClick={() => run("approve")}>Approve</button>
        <button className="btn ghost" disabled={busy} onClick={() => run("changes")}>Request change</button>
        <button className="vb" disabled={busy} onClick={() => run("reject")}>Reject</button>
        <span className="foot">{hint}</span>
      </div>
      {error && <p className="note bad">{error}</p>}
    </div>
  );
}

/** After the moment: did the claim come true? This is what moves the scout's trust. */
export function OutcomeButtons({ id, scoutName, topic }: { id: string; scoutName: string; topic: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (outcome: string) => {
    setBusy(true); setError("");
    try { await act(id, { action: "outcome", outcome }); router.replace(`/scout?note=${id}`); router.refresh(); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <p className="foot" style={{ margin: 0 }}>After the moment, score the claim. It moves {scoutName}’s trust on {topic.toLowerCase()}.</p>
      <div className="row">
        <button className="vb" disabled={busy} onClick={() => run("confirmed")}>It happened</button>
        <button className="vb" disabled={busy} onClick={() => run("wrong")}>It did not happen</button>
      </div>
      {error && <p className="note bad">{error}</p>}
    </div>
  );
}

const TYPES = ["Field note", "New moment", "Overused angle", "New rule", "Moment change", "Evidence"];

/** Stand-in for the scout's WhatsApp voice note: typed text, tagged on arrival. */
export function SendNoteForm({ scouts }: { scouts: Array<{ id: string; name: string }> }) {
  const router = useRouter();
  const [f, setF] = useState({ scoutId: scouts[0]?.id ?? "", type: "Field note", text: "", claim: "", place: "", voice: "", linked: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <form
      style={{ display: "flex", flexDirection: "column", gap: 10 }}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true); setError("");
        try {
          const res = await fetch("/api/notes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(f) });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Could not send the note.");
          setF({ ...f, text: "", claim: "", place: "", voice: "", linked: false });
          router.push(`/scout?note=${data.id}`);
          router.refresh();
        } catch (err) { setError((err as Error).message); }
        setBusy(false);
      }}
    >
      <div className="ct">Send a field note</div>
      <div className="row">
        <label className="fld" style={{ flex: "1 1 120px" }}>Scout
          <select value={f.scoutId} onChange={set("scoutId")}>{scouts.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        </label>
        <label className="fld" style={{ flex: "1 1 120px" }}>Kind
          <select value={f.type} onChange={set("type")}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
        </label>
      </div>
      <label className="fld">What did you see or hear?
        <textarea className="inp" rows={4} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} placeholder="Speak or type it, in any language. Where, when, who: one or two sentences is enough." />
      </label>
      <VoiceNote onText={(t, lang) => setF((x) => ({ ...x, text: x.text ? `${x.text} ${t}` : t, voice: `Voice note · ${lang} · transcribed` }))} />
      <label className="fld">Where (optional)
        <input className="inp" value={f.place} onChange={set("place")} placeholder="for example: Narada Gana Sabha, Alwarpet" />
      </label>
      <label className="fld">The claim to check (optional)
        <input className="inp" value={f.claim} onChange={set("claim")} placeholder="What will happen, or what is true" />
      </label>
      <label className="row" style={{ gap: 8, fontSize: 14 }}>
        <input type="checkbox" checked={f.linked} onChange={(e) => setF({ ...f, linked: e.target.checked })} /> I am linked to this venue or event
      </label>
      <button className="btn" type="submit" disabled={busy}>{busy ? "Tagging…" : "Send to VidCi"}</button>
      <p className="foot" style={{ margin: 0 }}>WhatsApp is simulated in the prototype; the voice note is transcribed in this browser.</p>
      {error && <p className="note bad">{error}</p>}
    </form>
  );
}

const VOICE_LANGS: Array<[string, string]> = [["ta-IN", "Tamil"], ["en-IN", "English"], ["hi-IN", "Hindi"], ["te-IN", "Telugu"]];
type Recognizer = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };

/** "Record voice note": the browser's own speech recognition writes what the scout says into the note. */
function VoiceNote({ onText }: { onText: (text: string, lang: string) => void }) {
  const [lang, setLang] = useState("ta-IN");
  const [rec, setRec] = useState<Recognizer | null>(null);
  const [msg, setMsg] = useState("");
  const start = () => {
    const w = window as unknown as { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) { setMsg("This browser can't transcribe speech. Type the note, or use Chrome or Edge."); return; }
    const r = new Ctor();
    r.lang = lang; r.interimResults = false; r.continuous = true;
    const name = VOICE_LANGS.find(([k]) => k === lang)?.[1] ?? lang;
    r.onresult = (e) => {
      const last = e.results[e.results.length - 1];
      if (last.isFinal) onText(last[0].transcript.trim(), name);
    };
    r.onerror = (e) => setMsg(e.error === "not-allowed" ? "The microphone is blocked for this site." : `Voice note stopped: ${e.error}.`);
    r.onend = () => setRec(null);
    setMsg("");
    r.start();
    setRec(r);
  };
  return (
    <div className="row" style={{ gap: 8 }}>
      <button type="button" className={`vb${rec ? " on" : ""}`} onClick={() => (rec ? rec.stop() : start())} aria-pressed={!!rec}>
        {rec ? "■ Stop recording" : "● Record voice note"}
      </button>
      <label className="sr-only" htmlFor="voice-lang">Language</label>
      <select id="voice-lang" value={lang} onChange={(e) => setLang(e.target.value)} disabled={!!rec} className="inp" style={{ width: "auto", minHeight: 40 }}>
        {VOICE_LANGS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
      </select>
      {rec && <span className="foot" role="status">Listening… speak, then press stop.</span>}
      {msg && <span className="foot" role="alert">{msg}</span>}
    </div>
  );
}

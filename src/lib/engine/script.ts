import { z } from "zod";
import {
  getCreator, getIdea, getMoment, getRules, getScript, getScriptVersions, getSignals, insertScript, saveScriptTicks,
} from "../db";
import type { Idea, Moment, Script, ScriptCheck, Signal } from "../types";
import { buildBrief, type Brief } from "./brief";
import { ask, aiConfigured, aiName, KEY_HINT } from "./providers";

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const isSignalId = (s: string) => /^(SIG|INT)-/.test(s);

/* ------------------------------------------------------------------ */
/* Checks: fixed logic, re-run every time the script is shown          */
/* ------------------------------------------------------------------ */

/** Sensitivities that need a person to sign off (a musician, organisers' permission...). */
export function humanChecksFor(m: Moment): Array<{ key: string; label: string }> {
  const needPerson = m.sens.filter((s) => /verif|permission|consent|only after|sign[- ]off/i.test(s));
  return [
    ...needPerson.map((label, i) => ({ key: `sens-${i}`, label })),
    { key: "creator", label: "The creator has read the script and would film it" },
  ];
}

export function checkScript(sc: Script, brief: Brief, signals: Signal[]): ScriptCheck[] {
  const text = [...sc.beats.map((b) => b.action), sc.caption].join(" ");
  const lower = text.toLowerCase();
  const checks: ScriptCheck[] = [];

  const first = sc.beats[0];
  const end = first ? Number(/[–-]\s*([\d.]+)\s*s/.exec(first.time)?.[1] ?? NaN) : NaN;
  const hookOk = Boolean(first) && end <= 1.5 && /text|on[- ]screen/i.test(first.action);
  checks.push({
    key: "hook", kind: "auto", ok: hookOk, label: "Hook in the first 1.5 seconds, with on-screen text",
    detail: hookOk ? `First beat ${first.time}.` : first ? `First beat runs ${first.time}${/text|on[- ]screen/i.test(first.action) ? "" : " and has no on-screen text"}.` : "No beats.",
  });

  const hits: string[] = [];
  for (const r of brief.rules) {
    try { if (new RegExp(r.pattern, "i").test(text)) hits.push(r.reason); } catch { /* a bad pattern is skipped, not fatal */ }
  }
  for (const w of brief.boundaries) if (lower.includes(w.toLowerCase())) hits.push(`Boundary: ${w}`);
  checks.push({
    key: "rules", kind: "auto", ok: hits.length === 0, label: "No rule or boundary broken",
    detail: hits.length ? hits.join("; ") : `${brief.rules.length} rules and ${brief.boundaries.length} boundaries checked.`,
  });

  const m = brief.moment;
  const momentWords = m.name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 4);
  const whyNow = /\b\d{1,2} (dec|jan|nov)\w*|this (season|december|week|month|margazhi)|tonight|tomorrow/i.test(text)
    || momentWords.some((w) => lower.includes(w)) || Boolean(sc.postBy);
  checks.push({
    key: "whynow", kind: "auto", ok: whyNow, label: "A why-now line ties it to this moment",
    detail: whyNow ? (sc.postBy || "Mentions the moment.") : "Nothing in the script says why this month and not any week.",
  });

  const cited = [...new Set(sc.beats.flatMap((b) => b.cites).filter(isSignalId))];
  const bad = cited.filter((id) => {
    const s = signals.find((x) => x.id === id);
    return !s || s.status === "Fading" || s.status === "Weak" || !brief.eligible.some((e) => e.id === id);
  });
  checks.push({
    key: "signals", kind: "auto", ok: bad.length === 0, label: "Every cited signal is live and allowed for this creator",
    detail: bad.length ? `Not allowed: ${bad.join(", ")}.` : cited.length ? `${cited.join(", ")}.` : "No signals cited.",
  });

  for (const h of humanChecksFor(m)) {
    checks.push({ key: h.key, kind: "human", ok: Boolean(sc.ticks[h.key]), label: h.label, detail: sc.ticks[h.key] ? "Signed off." : "Waiting for a person." });
  }
  return checks;
}

export function scriptView(sc: Script) {
  const creator = getCreator(sc.creatorId)!;
  const moment = getMoment(sc.momentId)!;
  const signals = getSignals();
  const brief = buildBrief(creator, moment, signals, getRules(), []);
  const checks = checkScript(sc, brief, signals);
  return { checks, ready: checks.every((c) => c.ok), creator, moment, signals };
}

/* ------------------------------------------------------------------ */
/* Writing                                                              */
/* ------------------------------------------------------------------ */

type Draft = Pick<Script, "length" | "beats" | "caption" | "postBy" | "voiceMatch" | "voiceNote" | "mode">;

/** The MVP's worked example, used offline for the same idea. */
const MVP_KRITI: Draft = {
  mode: "template",
  length: "Reel · 38s",
  beats: [
    { time: "0.0–1.5s", action: "Text on screen: “Is the Jailer 2 hook secretly Carnatic?” Violin up, first stroke at 1.1s.", cites: ["SIG-01"] },
    { time: "1.5–9s", action: "His own violin take on the hook, close on the bow hand. No soundtrack anywhere in frame or audio.", cites: ["Rights"] },
    { time: "9–20s", action: "Slows the hook down, bends it into the Carnatic phrase it sits closest to.", cites: ["SIG-10"] },
    { time: "20–30s", action: "The reveal: raga name in white, shown only once verified by the scout's musician.", cites: ["Brief"] },
    { time: "30–38s", action: "Back to the hook at full speed, end on the opening frame so it loops.", cites: ["SIG-02"] },
  ],
  caption: "Which Jailer 2 song should I do next? Comment it.",
  postBy: "Post by 5 Dec, before the 6 Dec procession",
  voiceMatch: 91,
  voiceNote: "The MVP's worked example for this idea.",
};

function templateDraft(idea: Idea, m: Moment): Draft {
  const sentences = idea.angle.split(/(?<=[.!?])\s+/).filter(Boolean);
  const has = (id: string) => idea.cites.includes(id);
  const middle = idea.cites.filter((c) => !["SIG-01", "SIG-02"].includes(c));
  return {
    mode: "template",
    length: idea.format && /\d/.test(idea.format) ? idea.format : "Reel · 30s",
    beats: [
      { time: "0.0–1.5s", action: `Text on screen: “${idea.hook || idea.title}”`, cites: has("SIG-01") ? ["SIG-01"] : [] },
      { time: "1.5–10s", action: sentences[0] ?? idea.angle, cites: [] },
      { time: "10–24s", action: sentences.slice(1).join(" ") || "Build to the payoff in the creator's own voice.", cites: middle },
      {
        time: "24–30s",
        action: has("SIG-02") ? "Pay it off, then end on the opening frame so it loops." : "Pay it off, then end on one question for the comments.",
        cites: has("SIG-02") ? ["SIG-02"] : [],
      },
    ],
    caption: `${idea.whyNow || `${m.name}, ${m.win}.`} Tell me in the comments what I should try next.`,
    postBy: `Post 2 to 3 days before the ${m.peak} peak`,
    voiceMatch: idea.comps?.f ?? 75,
    voiceNote: "Offline template: estimated from the idea's fit score. Add an AI key (Claude or OpenAI) for a written script.",
  };
}

const ScriptSchema = z.object({
  length: z.string(),
  beats: z.array(z.object({ time: z.string(), action: z.string(), cites: z.array(z.string()) })),
  caption: z.string(),
  post_by: z.string(),
});
const VoiceSchema = z.object({ voice_match: z.number().int(), note: z.string() });

async function liveDraft(idea: Idea, b: Brief, previous: Script | null, note: string): Promise<Draft> {
  const ideaText = `IDEA: ${idea.title}\n${idea.angle}\nHook: ${idea.hook}\nFormat: ${idea.format}\nWhy now: ${idea.whyNow}\nCited signals: ${idea.cites.join(", ")}`;
  const prev = previous
    ? `\n\nPREVIOUS VERSION (v${previous.version})\n${previous.beats.map((x) => `${x.time}: ${x.action} [${x.cites.join(", ")}]`).join("\n")}\nCaption: ${previous.caption}\n\nWHAT TO CHANGE: ${note}`
    : "";
  const out = await ask(
    ScriptSchema,
    `You write shot-by-shot scripts for short-form videos inside VidCi. Write in the creator's own voice and skills.
Never break a rule, boundary or sensitivity in the brief. A claim the brief says needs verification is shown only after it is verified: say so in the beat.`,
    `${b.text}\n\n${ideaText}${prev}\n\nWrite the script as beats.
The first beat must run 0.0–1.5s and put the hook on screen as text. Each beat: time range (for example "1.5–9s"), what happens on screen and in audio,
and cites: signal ids from the brief that the beat uses, or "Rights" or "Brief" when the beat exists to meet a rule.
Then a caption, and post_by: when to post relative to the moment's peak, with a date.`,
    "medium",
  );
  const voice = await ask(
    VoiceSchema,
    "You judge whether a script sounds like the creator it was written for. 0-100.",
    `${b.text}\n\nSCRIPT\n${out.beats.map((x) => `${x.time}: ${x.action}`).join("\n")}\nCaption: ${out.caption}\n\nReturn voice_match (0-100) and a one-sentence note.`,
    "low",
  );
  return {
    mode: "live", length: out.length, beats: out.beats, caption: out.caption, postBy: out.post_by,
    voiceMatch: Math.max(0, Math.min(100, voice.voice_match)), voiceNote: voice.note,
  };
}

/** Write the first script for a kept idea, or a new version with the change a person asked for. */
export async function writeScript(ideaId: number, note = ""): Promise<Result<Script>> {
  const idea = getIdea(ideaId);
  if (!idea) return { ok: false, error: "Idea not found." };
  if (idea.status !== "kept") return { ok: false, error: "Only an idea that was kept and claimed can get a script." };
  const creator = getCreator(idea.creatorId);
  const moment = getMoment(idea.momentId);
  if (!creator || !moment) return { ok: false, error: "The idea's creator or moment no longer exists." };
  const versions = getScriptVersions(ideaId);
  const previous = versions[0] ?? null;
  const live = aiConfigured();
  if (previous && !live) return { ok: false, error: `Revising needs an AI key: ${KEY_HINT}. Offline mode writes one template script per idea.` };
  if (previous && !note.trim()) return { ok: false, error: "Say what to change for the next version." };

  let draft: Draft;
  if (live) {
    try {
      draft = await liveDraft(idea, buildBrief(creator, moment, getSignals(), getRules(), []), previous, note.trim());
    } catch (e) {
      return { ok: false, error: `${aiName()} could not write the script: ${(e as Error).message}` };
    }
  } else {
    draft = idea.title === "The Jailer 2 hook, played as a kriti" ? MVP_KRITI : templateDraft(idea, moment);
  }

  const sc: Omit<Script, "id"> = {
    ...draft,
    ideaId, creatorId: idea.creatorId, momentId: idea.momentId, version: (previous?.version ?? 0) + 1, title: idea.title,
    revisionNote: note.trim(), ticks: {}, createdAt: new Date().toISOString(),
  };
  const id = insertScript(sc);
  return { ok: true, value: { ...sc, id } };
}

/** A person signs off (or withdraws) a human check. */
export function tick(scriptId: number, key: string, value: boolean): Result<Script> {
  const sc = getScript(scriptId);
  if (!sc) return { ok: false, error: "Script not found." };
  const m = getMoment(sc.momentId);
  if (!m || !humanChecksFor(m).some((h) => h.key === key)) return { ok: false, error: "Unknown check." };
  const ticks = { ...sc.ticks, [key]: value };
  saveScriptTicks(scriptId, ticks);
  return { ok: true, value: { ...sc, ticks } };
}

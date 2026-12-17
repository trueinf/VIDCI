import { atomically, getMoment, getMoments, getNote, getNotes, saveMoment, saveNote } from "../db";
import { geoOfCandidate } from "../geo";
import { getCandidate, getFeeds, saveCandidate } from "./store";
import type { Candidate, Moment, MomentDraft } from "../types";
import { asOf, windowOf } from "./detect";

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

export function nextMomentId(): string {
  const n = Math.max(0, ...getMoments().map((m) => Number(m.id.replace(/\D/g, "")) || 0)) + 1;
  return `MOM-${String(n).padStart(2, "0")}`;
}

/** A runnable moment from a draft. Approved at once: a person made the call. */
export function momentFromDraft(id: string, d: MomentDraft, extra: Partial<Moment> = {}): Moment {
  return {
    id, name: d.name, win: d.win, peak: d.peak, phase: d.phase, sat: d.sat, status: "approved", aud: d.aud,
    linked: [...d.linked], sens: [...d.sens], over: [...d.over], needs: d.needs.map((n) => ({ ...n })), ctx: d.ctx,
    route: "all", literal: d.literal, overPattern: "", facts: [], ...extra,
  };
}

export type Edits = { name?: string; win?: string; peak?: string; aud?: string };

/** Check a reviewer's edits; dates must read like the other moments ("16 Dec – 13 Jan", "16 Dec"). */
export function applyEdits(d: MomentDraft, e: Edits): Result<MomentDraft> {
  const out = { ...d };
  if (e.name !== undefined) {
    const name = e.name.trim();
    if (name.length < 3 || name.length > 80) return fail("Give the moment a name of 3 to 80 characters.");
    if (getMoments().some((m) => m.name.toLowerCase() === name.toLowerCase())) return fail(`A moment called “${name}” already exists.`);
    out.name = name;
  }
  if (e.aud !== undefined && e.aud.trim()) out.aud = e.aud.trim().slice(0, 160);
  const today = asOf();
  if (e.win !== undefined) {
    if (!windowOf(e.win.trim(), today)) return fail("Write the window like “18 – 24 Dec” or “28 Dec – 4 Jan”.");
    out.win = e.win.trim();
  }
  if (e.peak !== undefined) {
    const p = windowOf(e.peak.trim(), today);
    if (!p || p[0] !== p[1]) return fail("Write the peak as one day, like “30 Dec”.");
    const w = windowOf(out.win, today);
    if (w && (p[0] < w[0] || p[0] > w[1])) return fail("The peak has to fall inside the window.");
    out.peak = e.peak.trim();
  }
  return { ok: true, value: out };
}

/** Turn a candidate into a new moment. Scout notes in its evidence point at the new moment from now on. */
export function createFromCandidate(id: string, edits: Edits = {}): Result<{ candidate: Candidate; moment: Moment }> {
  const c = getCandidate(id);
  if (!c) return fail("Candidate not found.");
  if (c.status !== "new") return fail(`This candidate was already ${c.status}.`);
  const draft = applyEdits(c.draft, edits);
  if (!draft.ok) return draft;
  return atomically(() => {
    const momentId = nextMomentId();
    const notes = c.evidence.filter((e) => e.noteId).map((e) => e.noteId!);
    const facts = c.evidence.filter((e) => e.source === "scout").map((e) => e.detail);
    const moment = momentFromDraft(momentId, draft.value, { facts, geo: geoOfCandidate(c, getFeeds(), getNotes()), ...(notes.length ? { scout: notes[0] } : {}) });
    saveMoment(moment);
    for (const nid of notes) {
      const n = getNote(nid);
      if (!n || n.effects.length) continue;
      n.effects = [{ kind: "addMomentFact", momentId, text: n.claim || n.note.slice(0, 200) }];
      n.proposal = `Radar made ${momentId} (${moment.name}) from this note and live data. Approving adds the claim to its briefs.`;
      n.tags = [...n.tags.filter((t) => !t.startsWith("Moment:")), `Moment: ${moment.name}`];
      saveNote(n);
    }
    const candidate: Candidate = { ...c, draft: draft.value, status: "created", momentId, decidedAt: new Date().toISOString() };
    saveCandidate(candidate);
    return { ok: true as const, value: { candidate, moment } };
  });
}

/** Add a candidate's evidence to a moment that already exists, as ground facts its briefs will carry. */
export function mergeCandidate(id: string, momentId?: string): Result<{ candidate: Candidate; moment: Moment }> {
  const c = getCandidate(id);
  if (!c) return fail("Candidate not found.");
  if (c.status !== "new") return fail(`This candidate was already ${c.status}.`);
  const target = momentId || c.matchId;
  const m = target ? getMoment(target) : null;
  if (!m) return fail("Choose the moment to add this evidence to.");
  return atomically(() => {
    const add = c.evidence.filter((e) => e.source !== "scout").map((e) => `${e.label}: ${e.detail}`);
    m.facts = [...(m.facts ?? []).filter((f) => !add.includes(f)), ...add];
    saveMoment(m);
    const candidate: Candidate = { ...c, status: "merged", momentId: m.id, decidedAt: new Date().toISOString() };
    saveCandidate(candidate);
    return { ok: true as const, value: { candidate, moment: m } };
  });
}

export function dismissCandidate(id: string): Result<Candidate> {
  const c = getCandidate(id);
  if (!c) return fail("Candidate not found.");
  if (c.status !== "new") return fail(`This candidate was already ${c.status}.`);
  const candidate: Candidate = { ...c, status: "dismissed", decidedAt: new Date().toISOString() };
  saveCandidate(candidate);
  return { ok: true, value: candidate };
}

/** Bring a dismissed candidate back for review. Created and merged ones stay decided: their moment exists. */
export function reopenCandidate(id: string): Result<Candidate> {
  const c = getCandidate(id);
  if (!c) return fail("Candidate not found.");
  if (c.status !== "dismissed") return fail("Only a dismissed candidate can be reopened.");
  const candidate: Candidate = { ...c, status: "new", decidedAt: null };
  saveCandidate(candidate);
  return { ok: true, value: candidate };
}

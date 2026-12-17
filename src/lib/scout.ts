import { z } from "zod";
import {
  atomically, getMoment, getMoments, getNote, getNotes, getRule, getScout, getScouts, getSignal, saveMoment, saveNote,
  saveRule, saveScout, saveSignal,
} from "./db";
import { words } from "./engine/checks";
import { ask, aiConfigured, aiName } from "./engine/providers";
import { geoFromPlace, placeOfNote } from "./geo";
import { momentFromDraft, nextMomentId } from "./radar/actions";
import { draftFromNote } from "./radar/detect";
import { LADDER, type NoteEffect, type Scout, type ScoutNote, type Signal } from "./types";

export type Result<T = ScoutNote> = { ok: true; value: T } | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

/** Signal weight = the scout's trust on this note's topic × the ladder factor. */
export function weightOf(note: ScoutNote, scout: Scout | null): { trust: number; factor: number; weight: number } {
  const trust = scout?.trust[note.topic] ?? 0.5;
  const factor = LADDER[note.level]?.factor ?? LADDER[0].factor;
  return { trust, factor, weight: Math.round(trust * factor * 100) / 100 };
}

/** Approval opens once the claim is at least likely. */
export const MIN_LEVEL_TO_APPROVE = 1;

const intuitionId = (noteId: string) => `INT-${noteId.replace(/[^0-9A-Za-z]/g, "")}`;

function describe(effect: NoteEffect, note: ScoutNote, weight: number): string {
  switch (effect.kind) {
    case "approveMoment": return `${effect.momentId} approved: it can now be run.`;
    case "addIntuitionSignal": return `Intuition signal ${intuitionId(note.id)} added to ${effect.momentId} with weight ${weight.toFixed(2)}.`;
    case "activateRule": return `Rule switched on. Every idea in the next run is checked against it.`;
    case "setSignalStatus": return `${effect.signalId} set to ${effect.status.toLowerCase()}.`;
    case "addMomentFact": return `Ground fact added to ${effect.momentId}'s briefs.`;
    case "updateMomentWindow": return `${effect.momentId} window moved to ${effect.win}, peak ${effect.peak}.`;
    case "createMoment": return `New moment ${effect.createdId ?? ""} “${effect.draft.name}” created and approved, with intuition signal ${intuitionId(note.id)} (weight ${weight.toFixed(2)}). It can now be run.`;
  }
}

/** What approving would change, for the reviewer to read before deciding. */
export function previewEffects(note: ScoutNote): string[] {
  const { weight } = weightOf(note, getScout(note.scoutId));
  return note.effects.map((e) => {
    if (e.kind === "setSignalStatus") {
      const sg = getSignal(e.signalId);
      if (sg?.status === e.status) return `${e.signalId} (${sg.name}) is already ${e.status.toLowerCase()}; approving confirms it.`;
      return `${e.signalId}${sg ? ` (${sg.name})` : ""} becomes ${e.status.toLowerCase()}.`;
    }
    if (e.kind === "activateRule") {
      const r = getRule(e.ruleId);
      return `New ${r?.scope === "season" ? "season" : r?.scope ?? ""} rule: ${r?.reason ?? e.ruleId}.`;
    }
    if (e.kind === "updateMomentWindow") {
      const m = getMoment(e.momentId);
      return `${e.momentId} window ${m?.win ?? "?"} → ${e.win}; peak ${m?.peak ?? "?"} → ${e.peak}.`;
    }
    if (e.kind === "addMomentFact") return `${e.momentId} briefs gain a ground fact: “${e.text}”`;
    if (e.kind === "createMoment") {
      const d = e.draft;
      return `A new moment is created and approved: “${d.name}”, ${d.win}, peak ${d.peak}, for ${d.aud.toLowerCase()}. ${d.needs.length} audience needs, drafted by ${e.draftedBy}.`;
    }
    if (e.kind === "approveMoment") return `${e.momentId} (${getMoment(e.momentId)?.name ?? ""}) goes live and can be run.`;
    return describe(e, note, weight);
  });
}

function apply(effect: NoteEffect, note: ScoutNote, weight: number): string {
  switch (effect.kind) {
    case "approveMoment": {
      const m = getMoment(effect.momentId);
      if (!m) throw new Error(`Moment ${effect.momentId} not found.`);
      m.status = "approved";
      saveMoment(m);
      break;
    }
    case "addIntuitionSignal": {
      const sig: Signal = {
        id: intuitionId(note.id), name: effect.name, type: "Intuition", metric: "Scout trust × ladder",
        lift: Math.round((1 + weight) * 100) / 100, status: weight >= 0.5 ? "Active" : "Emerging",
        noteId: note.id, momentId: effect.momentId, weight,
      };
      saveSignal(sig);
      const m = getMoment(effect.momentId);
      if (m && !m.linked.includes(sig.id)) { m.linked.push(sig.id); saveMoment(m); }
      break;
    }
    case "activateRule": {
      const r = getRule(effect.ruleId);
      if (!r) throw new Error(`Rule ${effect.ruleId} not found.`);
      r.active = true;
      saveRule(r);
      break;
    }
    case "setSignalStatus": {
      const sg = getSignal(effect.signalId);
      if (!sg) throw new Error(`Signal ${effect.signalId} not found.`);
      if (sg.status === effect.status) return `${sg.id} was already ${effect.status.toLowerCase()}; the note confirms it.`;
      sg.status = effect.status;
      saveSignal(sg);
      break;
    }
    case "addMomentFact": {
      const m = getMoment(effect.momentId);
      if (!m) throw new Error(`Moment ${effect.momentId} not found.`);
      m.facts = [...(m.facts ?? []).filter((f) => f !== effect.text), effect.text];
      saveMoment(m);
      break;
    }
    case "createMoment": {
      // The scout's note is the evidence: it becomes the moment's first ground fact and an intuition signal on it.
      const id = nextMomentId();
      const sig: Signal = {
        id: intuitionId(note.id), name: `Scout: ${(note.claim || note.note).slice(0, 60)}`, type: "Intuition", metric: "Scout trust × ladder",
        lift: Math.round((1 + weight) * 100) / 100, status: weight >= 0.5 ? "Active" : "Emerging", noteId: note.id, momentId: id, weight,
      };
      saveSignal(sig);
      saveMoment(momentFromDraft(id, effect.draft, { scout: note.id, geo: geoFromPlace(placeOfNote(note)), facts: [note.claim || note.note.slice(0, 200)], linked: [...effect.draft.linked, sig.id] }));
      effect.createdId = id;
      break;
    }
    case "updateMomentWindow": {
      const m = getMoment(effect.momentId);
      if (!m) throw new Error(`Moment ${effect.momentId} not found.`);
      m.win = effect.win;
      m.peak = effect.peak;
      saveMoment(m);
      break;
    }
  }
  return describe(effect, note, weight);
}

function editable(note: ScoutNote | null): Result {
  if (!note) return fail("Note not found.");
  if (note.status === "merged") return fail(`This note was merged into ${note.mergedInto ?? "another note"} as evidence.`);
  if (note.status === "rejected") return fail("This note was rejected.");
  return { ok: true, value: note };
}

/** Move the claim on the verification ladder. On an approved note this re-weights its intuition signal. */
export function setLevel(id: string, level: number): Result {
  const r = editable(getNote(id));
  if (!r.ok) return r;
  const note = r.value;
  if (!Number.isInteger(level) || level < 0 || level >= LADDER.length) return fail("Unknown ladder step.");
  if (note.status === "approved" && level < MIN_LEVEL_TO_APPROVE) return fail("An approved note cannot drop below likely. Record the claim as wrong instead.");
  return atomically(() => {
    note.level = level;
    if (note.status === "approved") {
      const sg = getSignal(intuitionId(note.id));
      if (sg) {
        const { weight } = weightOf(note, getScout(note.scoutId));
        sg.weight = weight;
        sg.lift = Math.round((1 + weight) * 100) / 100;
        if (sg.status !== "Weak") sg.status = weight >= 0.5 ? "Active" : "Emerging";
        saveSignal(sg);
        note.applied = [...note.applied, `Claim moved to ${LADDER[level].name}: ${sg.id} re-weighted to ${weight.toFixed(2)}.`];
      }
    }
    saveNote(note);
    return { ok: true as const, value: note };
  });
}

export function approve(id: string, reviewerNote = ""): Result {
  const r = editable(getNote(id));
  if (!r.ok) return r;
  const note = r.value;
  if (note.status === "approved") return fail("This note is already approved.");
  if (note.level < MIN_LEVEL_TO_APPROVE) return fail("Approval opens once the claim is at least likely. Check the evidence and move it up the ladder first.");
  try {
    return atomically(() => {
      const { weight } = weightOf(note, getScout(note.scoutId));
      note.applied = note.effects.map((e) => apply(e, note, weight));
      if (!note.effects.length) note.applied = ["Recorded as approved. Nothing else changes."];
      note.status = "approved";
      note.reviewerNote = reviewerNote.trim() || undefined;
      saveNote(note);
      return { ok: true as const, value: note };
    });
  } catch (e) {
    return fail(`Nothing was changed: ${(e as Error).message}`);
  }
}

export function requestChanges(id: string, text: string): Result {
  const r = editable(getNote(id));
  if (!r.ok) return r;
  if (r.value.status === "approved") return fail("This note is already approved.");
  if (!text.trim()) return fail("Say what the scout should add or check.");
  r.value.status = "changes";
  r.value.reviewerNote = text.trim().slice(0, 400);
  saveNote(r.value);
  return r;
}

export function reject(id: string, text: string): Result {
  const r = editable(getNote(id));
  if (!r.ok) return r;
  if (r.value.status === "approved") return fail("This note is already approved. Record the claim as wrong instead.");
  r.value.status = "rejected";
  r.value.reviewerNote = text.trim().slice(0, 400) || undefined;
  saveNote(r.value);
  return r;
}

/**
 * After the moment, the claim is scored. Trust on the note's topic moves toward 1 when the claim came true,
 * and drops when it did not; a wrong claim also demotes its intuition signal to weak.
 */
export function recordOutcome(id: string, outcome: "confirmed" | "wrong"): Result {
  const note = getNote(id);
  if (!note) return fail("Note not found.");
  if (note.status !== "approved") return fail("Only an approved note can be scored.");
  if (note.outcome) return fail(`Already scored as ${note.outcome}.`);
  const scout = getScout(note.scoutId);
  if (!scout) return fail("Scout not found.");
  return atomically(() => {
    const before = scout.trust[note.topic] ?? 0.5;
    const after = Math.round((outcome === "confirmed" ? before + (1 - before) * 0.15 : before * 0.75) * 100) / 100;
    scout.trust[note.topic] = after;
    scout.total += 1;
    if (outcome === "confirmed") scout.confirmed += 1;
    saveScout(scout);
    if (outcome === "wrong") {
      const sg = getSignal(intuitionId(note.id));
      if (sg) { sg.status = "Weak"; saveSignal(sg); note.applied = [...note.applied, `${sg.id} demoted to weak: the engine stops using it.`]; }
    }
    note.outcome = outcome;
    note.trustChange = { topic: note.topic, before, after };
    saveNote(note);
    return { ok: true as const, value: note };
  });
}

/* ---------- New field notes ---------- */

export const TOPICS = ["Music season", "Chennai cinema and fan events", "Food", "Diaspora and travel"];

const TOPIC_WORDS: Array<[string, RegExp]> = [
  ["Food", /\b(canteen|tiffin|food|meal|coffee|dosa|vada|kitchen|caterer|queue|eat)\w*/i],
  ["Chennai cinema and fan events", /\b(film|cinema|movie|jailer|rajini|theatre|fdfs|ott|prime|anirudh)\w*/i],
  ["Diaspora and travel", /\b(airport|nri|diaspora|flight|hotel|tourist|visitor|usa|us schools)\w*/i],
];

/** Note kinds that can start a moment of their own when no moment matches. */
const NEW_MOMENT_TYPES = ["New moment", "Field note"];

export type NoteInput = { scoutId: string; type: string; text: string; claim: string; place: string; voice?: string; linked?: boolean };

type Tagging = { topic: string; momentId: string; claim: string; tags: string[]; via: string };

function tagByKeywords(input: NoteInput): Tagging {
  const text = `${input.text} ${input.claim}`;
  const topic = TOPIC_WORDS.find(([, re]) => re.test(text))?.[0] ?? "Music season";
  // Shared words with the moment's name count three times as much as shared words with its audiences and context.
  const noteWords = words(text);
  const shared = (t: string) => [...words(t)].filter((w) => w.length > 3 && (noteWords.has(w) || noteWords.has(w.replace(/s$/, "")))).length;
  const best = getMoments()
    .map((m) => ({ m, name: shared(m.name), score: shared(m.name) * 3 + shared(`${m.aud} ${m.ctx ?? ""} ${m.over.join(" ")}`) }))
    .sort((a, b) => b.score - a.score)[0];
  // One shared name word is enough for an ordinary note. A note the scout calls new needs two before it is filed under an old moment.
  const momentId = best && best.score >= 3 && (input.type !== "New moment" || best.name >= 2) ? best.m.id : "";
  const tags = [
    input.place ? `Place: ${input.place}` : "",
    momentId ? `Moment: ${getMoment(momentId)?.name}` : "Moment: no match yet",
    `Topic: ${topic}`,
  ].filter(Boolean);
  return { topic, momentId, claim: input.claim || input.text.split(/(?<=\.)\s/)[0].slice(0, 160), tags, via: "keywords" };
}

const TagSchema = z.object({
  claim: z.string(),
  topic: z.enum(TOPICS as [string, ...string[]]),
  moment_id: z.string(),
  place: z.string(),
  audience: z.string(),
  language: z.string(),
});

async function tagWithClaude(input: NoteInput): Promise<Tagging> {
  const moments = getMoments().map((m) => `${m.id} ${m.name} (${m.win}): ${m.aud}`).join("\n");
  const out = await ask(
    TagSchema,
    "You tag field notes from local scouts for VidCi. Use only what the note says. Do not add facts.",
    `MOMENTS\n${moments}\n\nNOTE (${input.type})\n${input.text}\n${input.claim ? `Scout's own claim: ${input.claim}\n` : ""}${input.place ? `Place: ${input.place}\n` : ""}
Return: claim (one checkable sentence: what will happen or is true, with date and place if given); topic; moment_id (the best matching moment id, or "" if none fits);
place ("" if unknown); audience (who would care, short); language of the note.`,
    "low",
  );
  const momentId = getMoment(out.moment_id) ? out.moment_id : "";
  const tags = [
    out.place ? `Place: ${out.place}` : "",
    momentId ? `Moment: ${getMoment(momentId)?.name}` : "Moment: no match yet",
    `Topic: ${out.topic}`,
    out.audience ? `Audience: ${out.audience}` : "",
    out.language ? `Language: ${out.language}` : "",
  ].filter(Boolean);
  return { topic: out.topic, momentId, claim: out.claim, tags, via: aiName() };
}

export async function submitNote(input: NoteInput): Promise<Result> {
  const scout = getScout(input.scoutId);
  if (!scout) return fail("Choose a scout.");
  const text = input.text.trim();
  if (text.length < 20) return fail("Write at least a sentence: what you saw or heard, where and when.");
  if (text.length > 2000) return fail("Keep the note under 2,000 characters.");
  const clean = { ...input, text, claim: input.claim.trim().slice(0, 300), place: input.place.trim().slice(0, 120), type: input.type || "Field note" };

  let tagging: Tagging;
  try {
    tagging = aiConfigured() ? await tagWithClaude(clean) : tagByKeywords(clean);
  } catch {
    tagging = tagByKeywords(clean); // a failed AI call must never lose the scout's note
  }

  // A note that matches no moment and reports something new proposes a brand-new moment, drafted from the note.
  let created: Extract<NoteEffect, { kind: "createMoment" }> | null = null;
  if (!tagging.momentId && NEW_MOMENT_TYPES.includes(clean.type)) {
    const next = Math.max(0, ...getNotes().map((n) => Number(n.id.replace(/\D/g, "")) || 0)) + 1;
    const { draft, by } = await draftFromNote({ id: `S-${String(next).padStart(2, "0")}`, note: text, claim: tagging.claim });
    created = { kind: "createMoment", draft, draftedBy: by };
  }

  const next = Math.max(0, ...getNotes().map((n) => Number(n.id.replace(/\D/g, "")) || 0)) + 1;
  const id = `S-${String(next).padStart(2, "0")}`;
  const when = new Date().toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const note: ScoutNote = {
    id, scoutId: scout.id, who: `${scout.name} · ${clean.place || scout.area}`, when, type: clean.type, status: "pending",
    voice: clean.voice || "Typed note", declaredLink: !!clean.linked, note: text, claim: tagging.claim, topic: tagging.topic,
    tags: [...tagging.tags, `Tagged by ${tagging.via}`, ...(clean.linked ? ["Declared link to the venue or event: check it is not promotion"] : [])],
    corrob: [], facts: [], merged: [],
    proposal: tagging.momentId
      ? `Add this claim to ${tagging.momentId}'s briefs as a ground fact once it is at least likely.`
      : created
        ? `No moment matches. Approving creates a new moment, “${created.draft.name}”, from this note. Radar may also find it in live data.`
        : "No moment matches yet. Approving records the note. Radar adds it to a moment if live data shows the same thing.",
    effects: tagging.momentId ? [{ kind: "addMomentFact", momentId: tagging.momentId, text: tagging.claim }] : created ? [created] : [],
    level: 0, applied: [], outcome: null,
  };
  saveNote(note);
  return { ok: true, value: note };
}

export function scoutsById(): Map<string, Scout> {
  return new Map(getScouts().map((s) => [s.id, s]));
}

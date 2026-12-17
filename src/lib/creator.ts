import crypto from "crypto";
import {
  db, getCreator, getCreators, getCut, getCuts, getIdea, getLatestDoneRun, getIdeas, getLatestScripts, getMoments, getPosts,
  getScript, saveCreator, setVote,
} from "./db";
import { tick, writeScript } from "./engine/script";
import { asOf, windowOf } from "./radar/detect";
import { markPosted, toggleFix, uploadCut } from "./ship/review";
import type { Creator, Cut, Idea, Moment, Post, Script } from "./types";

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

/* ------------------------------------------------------------------ */
/* Private links                                                        */
/* ------------------------------------------------------------------ */

/** The secret that signs creator links: VIDCI_LINK_SECRET, or one made on first use and kept in the database. */
function secret(): string {
  if (process.env.VIDCI_LINK_SECRET) return process.env.VIDCI_LINK_SECRET;
  const row = db().prepare("SELECT json FROM settings WHERE key = 'linkSecret'").get() as { json: string } | undefined;
  if (row) return JSON.parse(row.json) as string;
  const made = crypto.randomBytes(32).toString("hex");
  db().prepare("INSERT OR IGNORE INTO settings (key, json) VALUES ('linkSecret', ?)").run(JSON.stringify(made));
  return (JSON.parse((db().prepare("SELECT json FROM settings WHERE key = 'linkSecret'").get() as { json: string }).json) as string);
}

/** A creator's private link token. Changing VIDCI_LINK_SECRET (or the stored secret) retires every link at once. */
export function tokenFor(creatorId: string): string {
  return crypto.createHmac("sha256", secret()).update(`creator:${creatorId}`).digest("base64url").slice(0, 24);
}

export const linkFor = (creatorId: string) => `/c/${tokenFor(creatorId)}`;

export function creatorForToken(token: string): Creator | null {
  if (!/^[A-Za-z0-9_-]{24}$/.test(token)) return null;
  const given = Buffer.from(token);
  for (const c of getCreators()) {
    const want = Buffer.from(tokenFor(c.id));
    if (want.length === given.length && crypto.timingSafeEqual(want, given)) return c;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* What a creator sees                                                  */
/* ------------------------------------------------------------------ */

export type MomentIdeas = { moment: Moment; runId: number; ideas: Idea[]; past: boolean; peak: string };

/** The creator's kept ideas from the latest finished run of every approved moment: moments still ahead first, by peak; ended ones last. */
export function ideasFor(creatorId: string): MomentIdeas[] {
  const today = asOf();
  const out: MomentIdeas[] = [];
  for (const m of getMoments()) {
    if (m.status !== "approved") continue;
    const run = getLatestDoneRun(m.id);
    if (!run) continue;
    const ideas = getIdeas(run.id, creatorId).filter((i) => i.status === "kept").sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
    if (!ideas.length) continue;
    const win = windowOf(m.win, today);
    const peak = windowOf(m.peak, today)?.[0] ?? win?.[0] ?? "9999";
    out.push({ moment: m, runId: run.id, ideas, past: !!win && win[1] < today, peak });
  }
  return out.sort((a, b) => Number(a.past) - Number(b.past) || (a.past ? b.peak.localeCompare(a.peak) : a.peak.localeCompare(b.peak)));
}

export const scriptsFor = (creatorId: string): Script[] => getLatestScripts().filter((s) => s.creatorId === creatorId);

/** The latest cut of each of the creator's scripts. */
export function cutsFor(creatorId: string): Cut[] {
  const seen = new Set<number>();
  return getCuts().filter((c) => c.creatorId === creatorId && !seen.has(c.scriptId) && seen.add(c.scriptId));
}

export const postsFor = (creatorId: string): Post[] => getPosts().filter((p) => p.creatorId === creatorId);

/* ------------------------------------------------------------------ */
/* What a creator can do: each action checks the item is theirs         */
/* ------------------------------------------------------------------ */

/** The gut check. "Not me" also teaches the fingerprint: the concept goes on the creator's rejected list. */
export function castVote(ideaId: number, vote: Idea["vote"]): Result<Idea["vote"]> {
  const idea = getIdea(ideaId);
  if (!idea) return fail("Idea not found.");
  setVote(idea.id, vote);
  const creator = getCreator(idea.creatorId);
  if (creator) {
    const rest = creator.rejected.filter((c) => c !== idea.concept);
    creator.rejected = vote === "no" ? [...rest, idea.concept] : rest;
    saveCreator(creator);
  }
  return { ok: true, value: vote };
}

const mine = <T extends { creatorId: string }>(c: Creator, item: T | null, what: string): Result<T> =>
  !item || item.creatorId !== c.id ? fail(`${what} not found.`) : { ok: true, value: item };

export type CreatorAction =
  | { action: "vote"; ideaId: number; vote: Idea["vote"] }
  | { action: "write"; ideaId: number; note?: string }
  | { action: "signoff"; scriptId: number; value: boolean }
  | { action: "upload"; scriptId: number; shotLog?: string }
  | { action: "fix"; cutId: number; index: number; value: boolean }
  | { action: "post"; cutId: number };

export async function act(c: Creator, a: CreatorAction): Promise<Result<unknown>> {
  switch (a.action) {
    case "vote": {
      const idea = mine(c, getIdea(a.ideaId), "Idea");
      if (!idea.ok) return idea;
      if (idea.value.status !== "kept") return fail("Only your kept ideas take a gut check.");
      return castVote(a.ideaId, a.vote);
    }
    case "write": {
      const idea = mine(c, getIdea(a.ideaId), "Idea");
      if (!idea.ok) return idea;
      if (idea.value.vote !== "yes") return fail("Say “I would film this” first; then VidCi writes the script.");
      return writeScript(a.ideaId, a.note ?? "");
    }
    case "signoff": {
      const sc = mine(c, getScript(a.scriptId), "Script");
      if (!sc.ok) return sc;
      return tick(a.scriptId, "creator", a.value);
    }
    case "upload": {
      const sc = mine(c, getScript(a.scriptId), "Script");
      if (!sc.ok) return sc;
      return uploadCut(a.scriptId, (a.shotLog ?? "").slice(0, 4000));
    }
    case "fix": {
      const cut = mine(c, getCut(a.cutId), "Cut");
      if (!cut.ok) return cut;
      return toggleFix(a.cutId, a.index, a.value);
    }
    case "post": {
      const cut = mine(c, getCut(a.cutId), "Cut");
      if (!cut.ok) return cut;
      return markPosted(a.cutId);
    }
  }
}

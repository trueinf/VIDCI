import { z } from "zod";
import { getCreator, getCut, getCuts, getIdea, getMoment, getRules, getScript, getSignals, insertCut, insertPost, saveCreator, saveCut, addLearning } from "../db";
import { buildBrief } from "../engine/brief";
import { ask, aiConfigured, aiName } from "../engine/providers";
import { scriptView } from "../engine/script";
import { loadMvpSeed } from "../seed";
import type { Band, Cut, ReviewDim, ReviewFix, Script } from "../types";

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export const DIMS = ["Hook", "Brief compliance", "Rights and safety", "Retention shape", "Audio", "Captions", "Loop ending", "Packaging"] as const;
const RIGHTS = "Rights and safety";

/** What the review predicts, as the band a post would land in against the creator's usual. */
export function predictedBand(score: number): Band {
  return score >= 88 ? "Strong" : score >= 78 ? "Solid" : score >= 65 ? "Fair" : "Weak";
}

/** The best the cut could score if every open fix were made. */
export const ifAll = (c: Cut) => Math.min(100, c.score + c.fixes.filter((f) => !f.applied).reduce((a, f) => a + f.points, 0));
export const applied = (c: Cut) => c.fixes.filter((f) => f.applied).reduce((a, f) => a + f.points, 0);

/** A cut can be posted once no rights or safety fix is still open. Everything else is the creator's call. */
export function postBlockers(c: Cut): string[] {
  const open = c.fixes.filter((f) => f.dim === RIGHTS && !f.applied);
  const pending = c.fixes.filter((f) => f.dim === RIGHTS && f.applied);
  return [
    ...open.map((f) => `Rights fix still open: ${f.text}`),
    ...pending.map((f) => `Rights fix marked done but not yet checked: upload the next cut so the review can confirm “${f.text}”.`),
  ];
}

const secondsOf = (length: string) => Number(/(\d+)\s*s/.exec(length)?.[1] ?? 30);
function seeded(n: number) {
  let x = (n * 2654435761) % 4294967296;
  return () => ((x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296);
}

/** Predicted attention per second: a gentle decay, a dip at each retention note, a lift at the payoff. */
function curveFor(secs: number, notes: Cut["notes"], retention: number): number[] {
  const atSec = (at: string) => { const [m, s] = at.split(":").map(Number); return (m || 0) * 60 + (s || 0); };
  const dips = notes.filter((n) => /retention/i.test(n.tag)).map((n) => atSec(n.at));
  const decay = (100 - retention) / 100 * 0.9;
  const out: number[] = [];
  let v = 100;
  for (let t = 0; t <= secs; t++) {
    v -= decay;
    if (dips.includes(t)) v -= 8;
    if (t === Math.round(secs * 0.75)) v += 6;
    out.push(Math.max(40, Math.min(100, Math.round(v))));
  }
  return out;
}

type Review = Pick<Cut, "score" | "dims" | "fixes" | "notes" | "curve" | "band" | "mode" | "engine">;

/** The MVP's worked review of the kriti cut, reproduced exactly. */
function mvpReview(): Review | null {
  const r = (loadMvpSeed() as unknown as { review?: {
    score: number; engine: string; dims: Array<[string, number, string]>; fixes: Array<[string, string, number]>;
    notes: Array<[string, string, string]>; curve: number[];
  } }).review;
  if (!r) return null;
  return {
    score: r.score, mode: "replay", engine: r.engine,
    dims: r.dims.map(([name, score, note]) => ({ name, score, note })),
    fixes: r.fixes.map(([text, dim, points]) => ({ text, dim, points, applied: false })),
    notes: r.notes.map(([at, text, tag]) => ({ at, text, tag })),
    curve: r.curve, band: { from: 21, to: 27, label: "soundtrack audible" },
  };
}

const FIX_FOR: Record<string, [string, number]> = {
  Hook: ["Put the on-screen text up before 1s and start the action on the first frame", 4],
  "Brief compliance": ["Say the why-now line out loud, not only in the caption", 3],
  [RIGHTS]: ["Check every second for background film audio or a recognisable logo, and cut it", 5],
  "Retention shape": ["Trim the slowest beat by half", 3],
  Audio: ["Re-record the voice close to the mic, away from the fan", 2],
  Captions: ["Add Tamil-first on-screen text with English underneath", 2],
  "Loop ending": ["End on the opening frame so the reel loops", 2],
  Packaging: ["Name the payoff on the cover frame", 2],
};

/** Without a video engine, a stand-in review: seeded per script, shaped by the script's own checks. */
function simulatedReview(sc: Script, secs: number): Review {
  const rnd = seeded(sc.id * 7 + sc.version);
  const { checks } = scriptView(sc);
  const pass = (k: string) => checks.find((c) => c.key === k)?.ok ?? true;
  const base: Record<string, number> = {
    Hook: pass("hook") ? 84 : 62, "Brief compliance": pass("whynow") ? 82 : 66, [RIGHTS]: pass("rules") ? 80 : 50,
    "Retention shape": 74, Audio: 82, Captions: 72, "Loop ending": 70, Packaging: 78,
  };
  const dims: ReviewDim[] = DIMS.map((name) => {
    const score = Math.max(40, Math.min(96, Math.round(base[name] + (rnd() - 0.5) * 18)));
    return { name, score, note: score < 70 ? "Below the bar for this format." : "Fine for this format." };
  });
  const fixes: ReviewFix[] = dims.filter((d) => d.score < 72).sort((a, b) => a.score - b.score).slice(0, 4)
    .map((d) => ({ text: FIX_FOR[d.name][0], dim: d.name, points: FIX_FOR[d.name][1], applied: false }));
  const slow = Math.round(secs * (0.3 + rnd() * 0.2));
  const notes = [
    { at: "0:00", text: sc.beats[0]?.action.slice(0, 120) ?? "Opening", tag: "Hook" },
    ...(dims.find((d) => d.name === "Retention shape")!.score < 72 ? [{ at: `0:${String(slow).padStart(2, "0")}`, text: "Attention dips here.", tag: "Retention" }] : []),
  ];
  const score = Math.round(dims.reduce((a, d) => a + d.score, 0) / dims.length) + 4;
  return {
    score, dims, fixes, notes, curve: curveFor(secs, notes, dims[3].score), band: null, mode: "simulated",
    engine: "Simulated review · the prototype has no video engine",
  };
}

const ReviewSchema = z.object({
  dims: z.array(z.object({ name: z.enum(DIMS), score: z.number().int(), note: z.string() })),
  fixes: z.array(z.object({ text: z.string(), dim: z.enum(DIMS), points: z.number().int() })),
  notes: z.array(z.object({ at: z.string().describe("m:ss"), text: z.string(), tag: z.enum(["Hook", "Retention", "Rights", "Brief", "Loop", "Audio"]) })),
  score: z.number().int(),
});

/** With Claude: read the creator's shot log of the cut against the script and the brief. */
async function liveReview(sc: Script, secs: number, shotLog: string): Promise<Review> {
  const creator = getCreator(sc.creatorId)!;
  const brief = buildBrief(creator, getMoment(sc.momentId)!, getSignals(), getRules(), []);
  const out = await ask(ReviewSchema,
    `You review short-video cuts for VidCi before they are posted. You cannot see the video: you read the creator's shot log, ` +
    `a second-by-second description of the cut, and compare it with the approved script and the brief. Score each of these ` +
    `dimensions 0-100: ${DIMS.join(", ")}. Rights and safety must flag any film audio, clip, logo or crowd risk the brief forbids. ` +
    `Give at most 4 ranked fixes, each with how many points it would add to the overall score (1-8), and timeline notes. Be concrete.`,
    `${brief.text}\n\nAPPROVED SCRIPT: ${sc.title} (${sc.length})\n${sc.beats.map((b) => `${b.time}: ${b.action}`).join("\n")}\nCaption: ${sc.caption}\n\nSHOT LOG OF THE CUT (${secs}s):\n${shotLog}`,
    "medium");
  const dims = DIMS.map((name) => out.dims.find((d) => d.name === name) ?? { name, score: 70, note: "Not scored." })
    .map((d) => ({ ...d, score: Math.max(0, Math.min(100, d.score)) }));
  const notes = out.notes.map((n) => ({ ...n }));
  return {
    score: Math.max(0, Math.min(100, out.score)), dims,
    fixes: out.fixes.slice(0, 4).map((f) => ({ ...f, points: Math.max(1, Math.min(8, f.points)), applied: false })),
    notes, curve: curveFor(secs, notes, dims[3].score), band: null, mode: "live", engine: `${aiName()} · read from the shot log, against the brief`,
  };
}

/** Upload a cut of a ready script (the first cut, or the next one after fixes). */
export async function uploadCut(scriptId: number, shotLog = ""): Promise<Result<Cut>> {
  const sc = getScript(scriptId);
  if (!sc) return { ok: false, error: "Script not found." };
  const { ready } = scriptView(sc);
  if (!ready) return { ok: false, error: "This script still has open checks. Sign them off on the Scripts page before uploading a cut." };
  const previous = getCuts().find((c) => c.scriptId === scriptId) ?? null;
  if (previous?.status === "posted") return { ok: false, error: "This script's cut is already posted." };
  const secs = secondsOf(sc.length);
  const log = shotLog.trim();

  let review: Review;
  if (log && aiConfigured()) {
    try { review = await liveReview(sc, secs, log); }
    catch (e) { return { ok: false, error: `${aiName()} could not review the cut: ${(e as Error).message}` }; }
  } else if (previous) {
    // The next cut: the fixes marked done are made. Their points land on the score and on their dimension.
    const done = previous.fixes.filter((f) => f.applied);
    if (!done.length) return { ok: false, error: "Mark at least one fix as done before uploading the next cut." };
    const tagOf: Record<string, string> = { [RIGHTS]: "Rights", "Retention shape": "Retention", "Loop ending": "Loop", Captions: "Captions" };
    const fixedTags = new Set(done.map((f) => tagOf[f.dim]).filter(Boolean));
    const notes = previous.notes.filter((n) => !fixedTags.has(n.tag));
    const dims = previous.dims.map((d) => {
      const gain = done.filter((f) => f.dim === d.name).reduce((a, f) => a + f.points * 3, 0);
      return gain ? { ...d, score: Math.min(100, d.score + gain), note: `Fixed: ${done.filter((f) => f.dim === d.name).map((f) => f.text).join("; ")}` } : d;
    });
    review = {
      score: Math.min(100, previous.score + applied(previous)), dims, notes,
      fixes: previous.fixes.filter((f) => !f.applied),
      curve: curveFor(secs, notes, dims[3].score).map((v, i) => Math.max(v, previous.curve[i] ?? 0)),
      band: done.some((f) => f.dim === RIGHTS) ? null : previous.band,
      mode: previous.mode, engine: previous.engine,
    };
  } else {
    review = (sc.title === "The Jailer 2 hook, played as a kriti" && mvpReview()) || simulatedReview(sc, secs);
  }

  const cut: Omit<Cut, "id"> = {
    ...review, scriptId, ideaId: sc.ideaId, creatorId: sc.creatorId, momentId: sc.momentId, title: sc.title,
    version: (previous?.version ?? 0) + 1, length: sc.length, shotLog: log, status: "review", postId: null, createdAt: new Date().toISOString(),
  };
  return { ok: true, value: { ...cut, id: insertCut(cut) } };
}

/** The creator marks a fix as done (or not) on this cut. */
export function toggleFix(cutId: number, index: number, value: boolean): Result<Cut> {
  const c = getCut(cutId);
  if (!c) return { ok: false, error: "Cut not found." };
  if (c.status === "posted") return { ok: false, error: "This cut is already posted." };
  if (!c.fixes[index]) return { ok: false, error: "Unknown fix." };
  if (getCuts().some((x) => x.scriptId === c.scriptId && x.version > c.version)) return { ok: false, error: "A newer cut exists; mark fixes there." };
  c.fixes[index] = { ...c.fixes[index], applied: value };
  saveCut(c);
  return { ok: true, value: c };
}

/** Post the cut: it becomes a post waiting for results, and its title joins the creator's past posts. */
export function markPosted(cutId: number): Result<{ cut: Cut; postId: number }> {
  const c = getCut(cutId);
  if (!c) return { ok: false, error: "Cut not found." };
  if (c.status === "posted") return { ok: false, error: "Already posted." };
  if (getCuts().some((x) => x.scriptId === c.scriptId && x.version > c.version)) return { ok: false, error: "Post the newest cut, not an older one." };
  const blockers = postBlockers(c);
  if (blockers.length) return { ok: false, error: blockers[0] };
  const sc = getScript(c.scriptId);
  const idea = getIdea(c.ideaId);
  const creator = getCreator(c.creatorId)!;
  const usual = usualViews(creator.perf);
  const postId = insertPost({
    creatorId: c.creatorId, title: c.title, format: c.length.split("·")[0].trim() || "Reel", source: "vidci", cutId: c.id,
    ideaId: c.ideaId, momentId: c.momentId,
    cites: [...new Set([...(idea?.cites ?? []), ...(sc?.beats.flatMap((b) => b.cites) ?? [])].filter((s) => /^(SIG|INT)-/.test(s)))],
    predicted: predictedBand(c.score), views: null, usual, ratio: null, actual: null, postedAt: new Date().toISOString(), learned: [],
  });
  c.status = "posted";
  c.postId = postId;
  saveCut(c);
  if (!(creator.examples ?? []).includes(c.title)) {
    creator.examples = [...(creator.examples ?? []), c.title];
    saveCreator(creator);
    addLearning(`${creator.name} posted “${c.title}”. It joins their past posts, so no later idea can copy it.`);
  }
  return { ok: true, value: { cut: c, postId } };
}

/** "Median 300K views · share-heavy" → 300000. Creators not yet posting have no usual. */
export function usualViews(perf: string): number | null {
  const m = /Median\s+([\d.]+)\s*([KM]?)/i.exec(perf);
  if (!m) return null;
  return Math.round(parseFloat(m[1]) * (m[2].toUpperCase() === "M" ? 1_000_000 : m[2].toUpperCase() === "K" ? 1_000 : 1));
}

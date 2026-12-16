import { addLearning, atomically, getCreator, getNote, getPost, getPosts, getSignal, saveCreator, savePost, saveSignal } from "../db";
import type { Band, Post } from "../types";

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** Against the creator's usual: +25% or more is Strong, within 5% below or better is Solid, down to −25% Fair, else Weak. */
export function bandOf(ratio: number): Band {
  return ratio >= 1.25 ? "Strong" : ratio >= 0.95 ? "Solid" : ratio >= 0.75 ? "Fair" : "Weak";
}

/** How far one post moves a signal's lift toward what the post did. */
export const LEARN_RATE = 0.1;

export const fmtViews = (v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(2).replace(/\.?0+$/, "")}M` : v >= 1000 ? `${Math.round(v / 1000)}K` : String(v));
export const fmtRatio = (r: number) => `${r >= 1 ? "+" : "−"}${Math.round(Math.abs(r - 1) * 100)}%`;

/** Record a post's views. The result updates the signals it used, and the creator's baseline if they had none. */
export function recordResult(postId: number, views: number): Result<Post> {
  const p = getPost(postId);
  if (!p) return { ok: false, error: "Post not found." };
  if (p.source !== "vidci") return { ok: false, error: "History posts are reference only." };
  if (p.views !== null) return { ok: false, error: "Results for this post are already in." };
  if (!Number.isFinite(views) || views < 1 || views > 1e9) return { ok: false, error: "Type the post's views as a number." };
  const creator = getCreator(p.creatorId)!;
  const learned: string[] = [];

  return atomically(() => {
    p.views = Math.round(views);
    if (p.usual === null) {
      // No usual yet: this post sets the creator's baseline; nothing to compare, so no signal learns from it.
      creator.perf = `Median ${fmtViews(p.views)} views · baseline from their first VidCi post`;
      saveCreator(creator);
      learned.push(`First post: sets ${creator.name}'s usual at ${fmtViews(p.views)} views. Later posts are compared with it.`);
    } else {
      p.ratio = Math.round((p.views / p.usual) * 100) / 100;
      p.actual = bandOf(p.ratio);
      learned.push(`${fmtRatio(p.ratio)} vs usual: ${p.actual}. Predicted ${p.predicted}: ${p.actual === p.predicted ? "a hit" : "a miss"}.`);
      for (const id of p.cites) {
        const sg = getSignal(id);
        if (!sg) continue;
        if (sg.type === "Intuition") {
          const note = sg.noteId ? getNote(sg.noteId) : null;
          learned.push(`Used ${id}, the scout's call in ${sg.noteId}. Whether the scout was right is a person's call: score it on the Scout page${note?.outcome ? " (already scored)" : ""}.`);
          continue;
        }
        const before = sg.lift;
        sg.lift = Math.round((before + LEARN_RATE * (p.ratio - before)) * 100) / 100;
        let status = "";
        if (sg.status === "Active" && sg.lift < 1.1) { sg.status = "Fading"; status = " It is now Fading, so the next briefs stop using it."; }
        else if (sg.status === "Emerging" && sg.lift >= 1.3) { sg.status = "Active"; status = " It is now Active."; }
        saveSignal(sg);
        learned.push(`${id} ${sg.name}: lift ${before.toFixed(2)} → ${sg.lift.toFixed(2)}.${status}`);
      }
    }
    p.learned = learned;
    savePost(p);
    addLearning(`${creator.name} · “${p.title}”: ${learned.join(" ")}`);
    return { ok: true as const, value: p };
  });
}

/** Totals for the Performance page: VidCi posts with results only. */
export function performanceStats() {
  const posts = getPosts();
  const vidci = posts.filter((p) => p.source === "vidci");
  const scored = vidci.filter((p) => p.actual);
  const allScored = posts.filter((p) => p.actual);
  const withRatio = vidci.filter((p) => p.ratio !== null);
  return {
    posts, vidciCount: vidci.length, waiting: vidci.filter((p) => p.views === null).length,
    views: vidci.reduce((a, p) => a + (p.views ?? 0), 0),
    avgRatio: withRatio.length ? withRatio.reduce((a, p) => a + p.ratio!, 0) / withRatio.length : null,
    hits: scored.filter((p) => p.actual === p.predicted).length, scored: scored.length,
    allHits: allScored.filter((p) => p.actual === p.predicted).length, allScored: allScored.length,
  };
}

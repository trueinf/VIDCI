import { z } from "zod";
import { addLearning, atomically, getCreator, getMoment, getReputation, saveCreator, saveMoment, saveReputation } from "../db";
import { jaccard, words } from "../engine/checks";
import { ask, aiConfigured, aiName } from "../engine/providers";
import type { RepItem, RepKind, Reputation } from "../types";

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** Praise and questions as a share of classified comments; a risk flag counts three times. */
export function repIndex(r: Reputation): number | null {
  const sum = (k: RepKind) => r.items.filter((i) => i.kind === k).reduce((a, i) => a + i.count, 0);
  const good = sum("praise") + sum("ask");
  const total = good + sum("friction") + 3 * sum("risk");
  return total ? Math.round((good / total) * 100) : null;
}

/** Word overlap with plurals folded ("covers end" = "cover ends"), for merging comments that make the same point. */
const stem = (t: string) => [...words(t)].map((w) => (w.length > 3 ? w.replace(/(es|s)$/, "") : w)).join(" ");
const same = (a: string, b: string) => jaccard(stem(a), stem(b));

const askedFrom = (count: number) => (count >= 200 ? 5 : count >= 50 ? 4 : count >= 10 ? 3 : 2);

/** An ask goes to a moment's need library: it raises a matching need, or adds a need this creator owns. */
export function sendAsk(creatorId: string, itemId: string, momentId?: string): Result<RepItem> {
  const rep = getReputation(creatorId);
  const item = rep.items.find((i) => i.id === itemId);
  if (!item || item.kind !== "ask") return { ok: false, error: "Ask not found." };
  if (item.sent) return { ok: false, error: "Already sent." };
  const m = getMoment(momentId || item.momentId || "");
  if (!m) return { ok: false, error: "Choose the moment this question belongs to." };
  const creator = getCreator(creatorId)!;
  return atomically(() => {
    const match = m.needs.map((n) => ({ n, sim: same(n.question, item.text) })).sort((a, b) => b.sim - a.sim)[0];
    if (match && match.sim >= 0.3) {
      const before = match.n.asked;
      match.n.asked = before < askedFrom(item.count) ? askedFrom(item.count) : Math.min(5, before + 1);
      item.sentNote = before === 5
        ? `Matches ${m.id}'s need “${match.n.question}”, already asked at the top of the scale (5 of 5).`
        : `Matches ${m.id}'s need “${match.n.question}”: asked ${before} → ${match.n.asked} of 5.`;
    } else {
      const ownedBefore = m.needs.filter((n) => n.owner === creatorId).length;
      m.needs.push({ audience: `${creator.name}'s viewers`, question: item.text, asked: askedFrom(item.count), answered: 1, owner: creatorId });
      item.sentNote = ownedBefore
        ? `New need in ${m.id}, owned by ${creator.name}. They own ${ownedBefore + 1} needs there now; all go into their brief.`
        : `New need in ${m.id}, owned by ${creator.name}: the next ${m.id} run gives them the need bonus.`;
    }
    saveMoment(m);
    item.sent = true;
    item.momentId = m.id;
    saveReputation(rep);
    addLearning(`${creator.name}'s viewers asked “${item.text}” (${item.count}×). ${item.sentNote}`);
    return { ok: true as const, value: item };
  });
}

/** Praise and friction go into every brief for this creator, as what their viewers say. */
export function sendToBrief(creatorId: string, itemId: string): Result<RepItem> {
  const rep = getReputation(creatorId);
  const item = rep.items.find((i) => i.id === itemId);
  if (!item || (item.kind !== "praise" && item.kind !== "friction")) return { ok: false, error: "Item not found." };
  if (item.sent) return { ok: false, error: "Already in the brief." };
  const creator = getCreator(creatorId)!;
  const line = item.kind === "praise" ? `Keep doing: ${item.text} (${item.count} comments)` : `Fix: ${item.text} (${item.count} comments)`;
  creator.audience = [...(creator.audience ?? []), line];
  saveCreator(creator);
  item.sent = true;
  item.sentNote = "In every brief for this creator from the next run.";
  saveReputation(rep);
  addLearning(`${creator.name}'s brief now says: ${line}.`);
  return { ok: true, value: item };
}

const KIND_WORDS: Array<[RepKind, RegExp]> = [
  ["risk", /\b(copyright|strike|stolen|steal|scam|fake|report(ed)?|lawsuit|unsafe|stampede)\b/i],
  ["ask", /\?\s*$|^(what|which|where|when|how|why|can|could|will|would|do|does|is|are|pls|please)\b/i],
  ["friction", /\b(too|never|not|don'?t|can'?t|no|bad|boring|annoying|missing|wish|short|long|fast|slow|loud|quiet|hate)\b/i],
];

type Classified = { kind: RepKind; text: string };

function offlineClassify(lines: string[]): Classified[] {
  return lines.map((text) => ({ kind: KIND_WORDS.find(([, re]) => re.test(text))?.[0] ?? "praise", text }));
}

const ClassSchema = z.object({
  comments: z.array(z.object({
    kind: z.enum(["ask", "praise", "friction", "risk"]),
    label: z.string().describe("A short label for the point, reusing an existing label when it is the same point"),
  })),
});

async function claudeClassify(lines: string[], existing: RepItem[]): Promise<Classified[]> {
  const out = await ask(ClassSchema,
    "You classify comments on a creator's short videos. For each comment, in order: kind is ask (a question or request the creator could answer " +
    "in a video), praise, friction (a complaint or a wish) or risk (rights, safety, harassment, misinformation). Give a short label for the point it makes. " +
    "When a comment makes the same point as an existing label, reuse that label exactly.",
    `Existing labels: ${existing.map((i) => `[${i.kind}] ${i.text}`).join("; ") || "none"}\n\nComments:\n${lines.map((l, i) => `${i + 1}. ${l}`).join("\n")}`,
    "low");
  if (out.comments.length !== lines.length) throw new Error("The AI classified a different number of comments than it was given.");
  return out.comments.map((c) => ({ kind: c.kind, text: c.label }));
}

/** Read pasted comments, one per line: classify them and merge each into a matching item, or start a new one. */
export async function addComments(creatorId: string, raw: string): Promise<Result<{ added: number; merged: number; by: string }>> {
  if (!getCreator(creatorId)) return { ok: false, error: "Creator not found." };
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length >= 3).slice(0, 300);
  if (!lines.length) return { ok: false, error: "Paste at least one comment, one per line." };
  const rep = getReputation(creatorId);
  let classified: Classified[];
  let by = "keyword rules";
  if (aiConfigured()) {
    try { classified = await claudeClassify(lines, rep.items); by = aiName(); }
    catch (e) { return { ok: false, error: `${aiName()} could not classify the comments: ${(e as Error).message}` }; }
  } else classified = offlineClassify(lines);

  let added = 0, merged = 0;
  for (const c of classified) {
    const best = rep.items
      .filter((i) => i.kind === c.kind)
      .map((i) => ({ i, sim: i.text.toLowerCase() === c.text.toLowerCase() ? 1 : same(i.text, c.text) }))
      .sort((a, b) => b.sim - a.sim)[0];
    if (best && best.sim >= 0.5) { best.i.count++; merged++; }
    else {
      rep.items.push({ id: `${c.kind[0]}${Date.now().toString(36)}${added}`, kind: c.kind, text: c.text, count: 1, sent: false });
      added++;
    }
  }
  rep.read += lines.length;
  saveReputation(rep);
  return { ok: true, value: { added, merged, by } };
}

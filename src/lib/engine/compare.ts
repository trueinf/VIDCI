import fs from "fs";
import path from "path";
import { z } from "zod";
import {
  createExperiment, getCreators, getExperiments, getMoment, getRules, getSignals, updateExperiment,
} from "../db";
import type { Creator, Experiment, Moment, SetupKey, SetupResult } from "../types";
import { buildBrief } from "./brief";
import { words } from "./checks";
import { ask, aiConfigured, liveProvider, type LedgerItem, aiName, KEY_HINT } from "./providers";

/** The five setups of Dry Run 1: each adds one layer of context to the writer. */
export const SETUPS: Array<{ key: SetupKey; name: string; adds: string }> = [
  { key: "A", name: "Plain prompt", adds: "Only the season and the creator's handle." },
  { key: "B", name: "+ Moment", adds: "The moment: window, audiences, context and needs." },
  { key: "C", name: "+ Signals", adds: "The moment's live signals, the same for everyone." },
  { key: "D", name: "+ Fingerprint", adds: "Each creator's fingerprint, boundaries and own signals." },
  { key: "E", name: "+ Idea ledger (full VidCi)", adds: "Creators write in turn with an avoid list, then the ledger claims." },
];

type FunnelIdea = { c: string; t: string; a: string; k: string };
type Funnel = {
  source: string;
  review: Record<SetupKey, { shared: number; distinct: number }>;
  setups: Record<SetupKey, { concepts: Record<string, string>; ideas: FunnelIdea[] }>;
};

let funnel: Funnel | null = null;
function loadFunnel(): Funnel {
  funnel ??= JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "funnel-seed.json"), "utf8")) as Funnel;
  return funnel;
}

/** The replay uses the report's own 500 ideas, all written for this moment. */
export const REPLAY_MOMENT = "MOM-03";

type Item = { id: string; creatorId: string; title: string; text: string; tag?: string };

/* ---------- measuring ---------- */

/** Offline matcher for the replay: word overlap of title and angle. 0.15 was the best balance against the report's tags. */
const WORD_THRESHOLD = 0.15;
function wordPairs(items: Item[]): string[][] {
  const W = items.map((i) => words(i.text));
  const pairs: string[][] = [];
  for (let x = 0; x < items.length; x++) {
    for (let y = x + 1; y < items.length; y++) {
      if (items[x].creatorId === items[y].creatorId) continue;
      const A = W[x], B = W[y];
      if (!A.size || !B.size) continue;
      let inter = 0;
      A.forEach((w) => { if (B.has(w)) inter++; });
      if (inter / (A.size + B.size - inter) >= WORD_THRESHOLD) pairs.push([items[x].id, items[y].id]);
    }
  }
  return pairs;
}

/** Direct matches only: two ideas count as the same concept when the matcher paired them, never through a chain of matches. */
function neighbours(items: Item[], groups: string[][]): Map<string, Set<string>> {
  const adj = new Map(items.map((i) => [i.id, new Set<string>()]));
  for (const g of groups) for (const a of g) for (const b of g) if (a !== b && adj.has(a) && adj.has(b)) adj.get(a)!.add(b);
  return adj;
}

/** Shared % (ideas whose concept another creator also got), distinct concepts, and what the ledger would take away. */
function measure(items: Item[], groups: string[][], claimOrder: string[]) {
  const adj = neighbours(items, groups);
  const creatorOf = new Map(items.map((i) => [i.id, i.creatorId]));
  const sharedIds = new Set(items.filter((i) => [...adj.get(i.id)!].some((n) => creatorOf.get(n) !== i.creatorId)).map((i) => i.id));
  // The ledger, as the engine runs it: creators claim in order; an idea matching one another creator already kept is taken away.
  const kept = new Set<string>();
  let drops = 0;
  // Distinct concepts: walking the same order, an idea is a new concept if it matches nothing seen before it.
  const seen = new Set<string>();
  let distinct = 0;
  for (const c of claimOrder) {
    for (const i of items.filter((x) => x.creatorId === c)) {
      const n = [...adj.get(i.id)!];
      if (n.some((x) => kept.has(x) && creatorOf.get(x) !== c)) drops++;
      else kept.add(i.id);
      if (!n.some((x) => seen.has(x))) distinct++;
      seen.add(i.id);
    }
  }
  return { sharedPct: items.length ? Math.round((sharedIds.size / items.length) * 100) : 0, distinct, ledgerDrops: drops, sharedIds, adj };
}

function tagMeasure(items: Item[]) {
  const byTag = new Map<string, Set<string>>();
  for (const i of items) if (i.tag && i.tag !== "u") byTag.set(i.tag, (byTag.get(i.tag) ?? new Set()).add(i.creatorId));
  const shared = items.filter((i) => i.tag && i.tag !== "u" && byTag.get(i.tag)!.size > 1).length;
  const unique = items.filter((i) => i.tag === "u").length;
  return { sharedPct: Math.round((shared / items.length) * 100), distinct: unique + byTag.size };
}

/** How far the matcher agrees with the report's tags, over pairs of ideas from different creators. */
function agreement(items: Item[], adj: Map<string, Set<string>>) {
  let tp = 0, fp = 0, fn = 0;
  for (let x = 0; x < items.length; x++) {
    for (let y = x + 1; y < items.length; y++) {
      const a = items[x], b = items[y];
      if (a.creatorId === b.creatorId) continue;
      const truth = Boolean(a.tag && a.tag !== "u" && a.tag === b.tag);
      const pred = adj.get(a.id)!.has(b.id);
      if (truth && pred) tp++; else if (pred) fp++; else if (truth) fn++;
    }
  }
  return { precision: tp + fp ? Math.round((tp / (tp + fp)) * 100) / 100 : 1, recall: tp + fn ? Math.round((tp / (tp + fn)) * 100) / 100 : 1 };
}

function seededOrder(ids: string[], seed: number): string[] {
  let s = (seed * 2654435761) % 4294967296;
  const rand = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  const out = [...ids];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

async function match(items: Item[], useClaude: boolean): Promise<string[][]> {
  if (!useClaude) return wordPairs(items);
  const ledger: LedgerItem[] = items.map((i) => ({ id: i.id, creatorId: i.creatorId, creatorName: i.creatorId, title: i.title, concept: i.text.slice(0, 220) }));
  return liveProvider.dedupe(ledger);
}

function result(key: SetupKey, items: Item[], groups: string[][], order: string[], extra: Partial<SetupResult> = {}): SetupResult {
  const m = measure(items, groups, order);
  const setup = SETUPS.find((s) => s.key === key)!;
  return {
    key, name: setup.name, ideas: items.length, sharedPct: m.sharedPct, distinct: m.distinct, ledgerDrops: m.ledgerDrops,
    sample: items.slice(0, 40).map((i) => ({ creatorId: i.creatorId, title: i.title, concept: i.tag ?? "", shared: m.sharedIds.has(i.id) })),
    ...extra,
  };
}

/* ---------- replay: the report's own ideas ---------- */

async function replay(id: number, useClaude: boolean) {
  const f = loadFunnel();
  const results: SetupResult[] = [];
  for (const s of SETUPS) {
    updateExperiment(id, { step: `Setup ${s.key}: matching ${f.setups[s.key].ideas.length} ideas${useClaude ? ` with ${aiName()}` : ""}` });
    const items: Item[] = f.setups[s.key].ideas.map((i, n) => ({
      id: `${s.key}${n}`, creatorId: i.c, title: i.t, text: `${i.t} ${i.a}`, tag: i.k,
    }));
    const groups = await match(items, useClaude);
    const order = seededOrder([...new Set(items.map((i) => i.creatorId))], id);
    const m = measure(items, groups, order);
    results.push(result(s.key, items, groups, order, {
      tags: { ...tagMeasure(items), reported: { shared: Math.round(f.review[s.key].shared * 100), distinct: f.review[s.key].distinct } },
      agreement: agreement(items, m.adj),
    }));
    updateExperiment(id, { results: [...results] });
  }
}

/* ---------- live: write new ideas under each setup ---------- */

const IdeasSchema = z.object({ ideas: z.array(z.object({ title: z.string(), angle: z.string(), concept: z.string() })) });
const PER_CREATOR = 10;

function setupPrompt(key: SetupKey, c: Creator, m: Moment, avoid: string[]): string {
  const signals = getSignals();
  if (key === "A") return `Creator ${c.handle}. The Chennai December Music Season is on.`;
  const moment = `Creator ${c.handle}.\nMOMENT ${m.name} (${m.win}, peak ${m.peak}). Audiences: ${m.aud}.${m.ctx ? ` ${m.ctx}` : ""}
Audience needs: ${m.needs.map((n) => `${n.audience}: "${n.question}"`).join("; ") || "none listed"}.`;
  if (key === "B") return moment;
  const live = m.linked.map((sid) => signals.find((s) => s.id === sid)).filter((s) => s && s.status !== "Fading" && s.status !== "Weak");
  if (key === "C") return `${moment}\nSignals: ${live.map((s) => `${s!.id} ${s!.name}`).join("; ")}`;
  const brief = buildBrief(c, m, signals, getRules(), key === "E" ? avoid : []);
  return brief.text;
}

async function liveRun(id: number, m: Moment) {
  const creators = getCreators();
  const order = seededOrder(creators.map((c) => c.id), id);
  const results: SetupResult[] = [];
  for (const s of SETUPS) {
    const items: Item[] = [];
    const write = async (c: Creator, avoid: string[]) => {
      const out = await ask(
        IdeasSchema,
        "You write short-form video ideas for creators. Use only what you are given.",
        `${setupPrompt(s.key, c, m, avoid)}\n\nWrite ${PER_CREATOR} distinct video ideas for this creator. For each: title, angle (two sentences), concept (a 3 to 6 word label).`,
        "low",
      );
      out.ideas.slice(0, PER_CREATOR).forEach((i, n) => items.push({ id: `${s.key}-${c.id}-${n}`, creatorId: c.id, title: i.title, text: `${i.title}. ${i.angle} (${i.concept})` }));
    };
    if (s.key === "E") {
      // Creators write one after another; each sees the concepts already given out.
      for (const cid of order) {
        updateExperiment(id, { step: `Setup E: writing for ${creators.find((c) => c.id === cid)!.name} with the avoid list` });
        await write(creators.find((c) => c.id === cid)!, items.map((i) => i.text.match(/\(([^)]*)\)$/)?.[1] ?? i.title));
      }
    } else {
      updateExperiment(id, { step: `Setup ${s.key}: writing ${PER_CREATOR} ideas for each of ${creators.length} creators` });
      let next = 0;
      await Promise.all(Array.from({ length: 4 }, async () => { while (next < creators.length) await write(creators[next++], []); }));
    }
    updateExperiment(id, { step: `Setup ${s.key}: checking which ideas are the same video` });
    const groups = await match(items, true);
    results.push(result(s.key, items, groups, order));
    updateExperiment(id, { results: [...results] });
  }
}

/* ---------- starting ---------- */

export function startExperiment(mode: "live" | "replay", momentId: string): { id: number } | { error: string } {
  if (getExperiments().some((e) => e.status === "running")) return { error: "A comparison is already running. Wait for it to finish." };
  if (mode === "live" && !aiConfigured()) return { error: `A live comparison needs an AI key: ${KEY_HINT}. The replay works offline.` };
  const m = getMoment(mode === "replay" ? REPLAY_MOMENT : momentId);
  if (!m) return { error: "That moment does not exist." };
  if (mode === "live" && m.status !== "approved") return { error: "Approve the moment before comparing setups on it." };
  const exp: Omit<Experiment, "id"> = {
    momentId: m.id, mode, status: "running", step: "Starting", error: null, startedAt: new Date().toISOString(), finishedAt: null, results: [],
  };
  const id = createExperiment(exp);
  const work = mode === "replay" ? replay(id, aiConfigured()) : liveRun(id, m);
  void work
    .then(() => updateExperiment(id, { status: "done", step: "Done", finishedAt: new Date().toISOString() }))
    .catch((e: unknown) => updateExperiment(id, { status: "failed", error: e instanceof Error ? e.message : String(e), finishedAt: new Date().toISOString() }));
  return { id };
}


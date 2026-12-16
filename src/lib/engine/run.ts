import {
  appendLog, createRun, getActiveRun, getCreators, getMoment, getRules, getSignals, getWeights, insertIdeas, updateRun,
} from "../db";
import type { Comps, CreatorSummary, Creator, Idea, Moment, RunMetrics, Signal, Weights } from "../types";
import { buildBrief, nicheOf, type Angle, type Brief } from "./brief";
import { deterministicChecks } from "./checks";
import { aiConfigured, liveProvider, offlineAvailable, offlineProvider, type LedgerItem, type Provider, type Review, aiName, KEY_HINT } from "./providers";

const ANGLES = Number(process.env.VIDCI_ANGLES_PER_CREATOR) || 12;
const KEEP = Number(process.env.VIDCI_KEEP_PER_CREATOR) || 6;
const MIN_FIT = 60;
const DRIVER_CAP = 3; // one driver signal may drive at most 3 kept ideas per creator...
const NICHE_CAP = 3; // ...and at most 3 across all creators in the same niche
const LITERAL_PENALTY = 5; // the title shows the literal setting of the moment
const ROTATE_PENALTY = 6; // two creators have already been given this facet

export const STEPS = [
  { n: 1, title: "Assign needs", detail: "Each audience question goes to the creator who owns it." },
  { n: 2, title: "Write briefs", detail: "Fingerprint, owned need, allowed signals, rules and the avoid list." },
  { n: 3, title: "Generate angles", detail: "Angles for every routed creator, written in parallel." },
  { n: 4, title: "Check every angle", detail: "Rules, boundaries, signal health, fit and policy." },
  { n: 5, title: "Fix collisions", detail: "The ledger finds ideas that would be the same video; later claimants lose them and are backfilled." },
  { n: 6, title: "Score and claim", detail: "Top ideas per creator, ranked by your weights, recorded in the ledger." },
];

type Cand = Angle & {
  key: string;
  creatorId: string;
  reasons: string[];
  review: Review | null;
  comps: Comps | null;
  score: number;
  status: "candidate" | "kept" | "dropped" | "reserve";
  ledgerDrop: boolean;
};

export type StartResult = { runId: number } | { error: string };

/** mode "offline" replays the MVP's stored ideas even when a key is set (MOM-03 and MOM-11 only). */
export function startRun(momentId: string, mode: "auto" | "offline" = "auto"): StartResult {
  const m = getMoment(momentId);
  if (!m) return { error: "That moment does not exist." };
  if (m.status !== "approved") {
    return { error: m.scout ? `This moment comes from scout note ${m.scout}. Approve it on the Scout page first.` : "This moment is waiting for approval. Approve it on the Moments page first." };
  }
  const active = getActiveRun(momentId);
  if (active) return { runId: active.id };
  const live = mode !== "offline" && aiConfigured();
  if (!live && !offlineAvailable(momentId)) {
    return { error: mode === "offline"
      ? "Only Sabha canteen openings (MOM-03) and Jailer 2 fever (MOM-11) have stored ideas to replay offline."
      : `Without an AI key the engine can only replay the MVP's stored runs (MOM-03 and MOM-11). To run this moment live, ${KEY_HINT}.` };
  }
  const provider = live ? liveProvider : offlineProvider;
  const runId = createRun(momentId, provider.mode);
  void executeRun(runId, m, provider).catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    appendLog(runId, 0, `Run failed: ${message}`);
    updateRun(runId, { status: "failed", error: message, finishedAt: new Date().toISOString() });
  });
  return { runId };
}

async function mapLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  const worker = async () => { while (next < items.length) await fn(items[next++]); };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

function seededShuffle<T>(items: T[], seed: number): T[] {
  let s = seed * 2654435761 % 4294967296;
  const rand = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function componentsOf(a: Angle, r: Review, b: Brief, signals: Signal[]): Comps {
  const lifts = a.cites.map((id) => signals.find((s) => s.id === id)?.lift ?? 1);
  const avg = lifts.length ? lifts.reduce((x, y) => x + y, 0) / lifts.length : 1;
  return {
    f: r.fit,
    n: b.need ? 92 : 70,
    m: r.momentLink,
    s: Math.max(0, Math.min(99, Math.round(40 + (avg - 1) * 60))),
    e: r.feasibility,
  };
}

export function scoreOf(c: Comps, w: Weights): number {
  const total = w.f + w.n + w.m + w.s + w.e || 1;
  return Math.round((c.f * w.f + c.n * w.n + c.m * w.m + c.s * w.s + c.e * w.e) / total) - (c.lit ?? 0) - (c.rot ?? 0);
}

function driverOf(a: Angle, signals: Signal[]): string | null {
  for (const id of a.cites) {
    const s = signals.find((x) => x.id === id);
    if (s && (s.type === "Content" || s.type === "Format" || s.type === "Intuition")) return id;
  }
  return null;
}

function literalRegex(m: Moment): RegExp {
  if (m.literal) return new RegExp(m.literal, "i");
  const words = m.name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3);
  return words.length ? new RegExp(words.join("|"), "i") : /$^/;
}

export async function executeRun(runId: number, m: Moment, p: Provider) {
  const step = (n: number, label: string) => { updateRun(runId, { step: n, stepLabel: label }); appendLog(runId, n, label); };
  const log = (n: number, text: string) => appendLog(runId, n, text);
  const creators = getCreators();
  const signals = getSignals();
  const rules = getRules();
  const weights = getWeights();
  const nameOf = (id: string) => creators.find((c) => c.id === id)?.name ?? id;
  const literal = literalRegex(m);

  /* 1. Assign needs and route creators */
  step(1, "Assigning needs");
  const routed: Creator[] = m.route === "owners" ? creators.filter((c) => m.needs.some((n) => n.owner === c.id)) : creators;
  if (!routed.length) throw new Error("No creator is routed to this moment.");
  for (const n of m.needs) log(1, `${n.audience} → ${nameOf(n.owner)}`);
  log(1, `${routed.length} creators routed (${m.route === "owners" ? "need owners only" : "every creator"}).`);

  /* 2. Briefs */
  step(2, "Writing briefs");
  const briefs = new Map<string, Brief>(routed.map((c) => [c.id, buildBrief(c, m, signals, rules, [])]));
  log(2, `${briefs.size} briefs written.`);

  /* 3. Generate */
  step(3, p.mode === "live" ? `Generating ${ANGLES} angles per creator with ${aiName()}` : "Replaying the MVP's stored angles (offline mode)");
  const cands = new Map<string, Cand[]>();
  const toCand = (c: Creator, a: Angle, i: number, tag = ""): Cand => ({
    ...a, key: `${c.id}#${tag}${i}`, creatorId: c.id, reasons: [], review: null, comps: null, score: 0, status: "candidate", ledgerDrop: false,
  });
  await mapLimit(routed, 4, async (c) => {
    const angles = await p.generate(briefs.get(c.id)!, ANGLES);
    cands.set(c.id, angles.map((a, i) => toCand(c, a, i)));
    log(3, `${c.name}: ${angles.length} angles written.`);
  });

  /* 4. Checks: fixed rules first, then the AI review of what is left */
  step(4, "Checking every angle");
  const checkAndScore = async (c: Creator, list: Cand[], b: Brief) => {
    for (const a of list) {
      // Offline replay: an angle the MVP's run dropped keeps the reason that run recorded.
      if (a.recordedIssue) {
        a.reasons = [a.recordedIssue];
        a.ledgerDrop = a.recordedIssue.startsWith("Used-ideas list");
      } else a.reasons = deterministicChecks(a, b, signals);
    }
    const pending = list.filter((a) => !a.reasons.length);
    const reviews = await p.review(b, pending);
    pending.forEach((a, i) => {
      const r = reviews[i];
      a.review = r;
      if (r.issue) a.reasons.push(`Review: ${r.issue}`);
      if (r.offBrand) a.reasons.push("Fit check: off-brand for this creator");
      else if (r.fit < MIN_FIT) a.reasons.push(`Fit check: weak fit (${r.fit})`);
      if (!a.reasons.length) {
        a.comps = componentsOf(a, r, b, signals);
        if (literal.test(a.title)) a.comps.lit = LITERAL_PENALTY;
        a.score = scoreOf(a.comps, weights);
      }
    });
    for (const a of list) if (a.reasons.length) a.status = "dropped";
  };
  await mapLimit(routed, 4, async (c) => {
    const list = cands.get(c.id)!;
    await checkAndScore(c, list, briefs.get(c.id)!);
    const dropped = list.filter((a) => a.status === "dropped").length;
    log(4, `${c.name}: ${list.length - dropped} passed, ${dropped} dropped.`);
  });

  /*
   * Shortlist, creator by creator in this run's random claim order:
   * - facet rotation: once two creators hold a facet, later creators' angles on it lose points;
   * - driver caps: one driver signal at most 3 times per creator and 3 times per niche.
   */
  const order = seededShuffle(routed, runId);
  const keptOf = (cid: string) => cands.get(cid)!.filter((a) => a.status === "kept");
  const facetHolders = new Map<string, Set<string>>();
  const nicheDrivers = new Map<string, number>();
  let rotated = 0;
  for (const c of order) {
    const niche = nicheOf(c);
    const valid = cands.get(c.id)!.filter((a) => a.status === "candidate");
    for (const a of valid) {
      if (!a.comps) continue;
      a.comps.rot = a.facet && (facetHolders.get(a.facet)?.size ?? 0) >= 2 ? ROTATE_PENALTY : 0;
      if (a.comps.rot) rotated++;
      a.score = scoreOf(a.comps, weights);
    }
    valid.sort((x, y) => y.score - x.score);
    const drivers = new Map<string, number>();
    for (const a of valid) {
      const d = driverOf(a, signals);
      const usedHere = d ? drivers.get(d) ?? 0 : 0;
      const usedNiche = d ? nicheDrivers.get(`${niche}|${d}`) ?? 0 : 0;
      if (keptOf(c.id).length < KEEP && usedHere < DRIVER_CAP && usedNiche < NICHE_CAP) {
        a.status = "kept";
        if (d) { drivers.set(d, usedHere + 1); nicheDrivers.set(`${niche}|${d}`, usedNiche + 1); }
      } else a.status = "reserve";
    }
    for (const a of keptOf(c.id)) if (a.facet) facetHolders.set(a.facet, (facetHolders.get(a.facet) ?? new Set()).add(c.id));
  }
  log(4, `Shortlist: ${rotated} angles lost points to facet rotation; driver caps of ${DRIVER_CAP} per creator and ${NICHE_CAP} per niche applied.`);

  /* 5. Ledger: find ideas that would be the same video and let the first claimant keep each */
  step(5, "Checking the ledger for collisions");
  log(5, `Claim order this run: ${order.map((c) => c.name).join(", ")}.`);
  const all = () => routed.flatMap((c) => cands.get(c.id)!);
  const byKey = new Map<string, Cand>();
  const item = (a: Cand): LedgerItem => ({ id: a.key, creatorId: a.creatorId, creatorName: nameOf(a.creatorId), title: a.title, concept: a.concept });

  const shortlist = all().filter((a) => a.status === "kept");
  shortlist.forEach((a) => byKey.set(a.key, a));
  const groups = await p.dedupe(shortlist.map(item));
  const inShared = new Set(groups.flat());
  const sharedBeforeLedger = shortlist.length ? Math.round((shortlist.filter((a) => inShared.has(a.key)).length / shortlist.length) * 100) : 0;

  // An idea may sit in several groups (the offline matcher returns pairs). It loses if any of them is already claimed by another creator.
  const groupsOf = new Map<string, number[]>();
  groups.forEach((g, i) => g.forEach((k) => groupsOf.set(k, [...(groupsOf.get(k) ?? []), i])));
  const claimed = new Map<number, Cand>();
  let collisions = 0;
  const loseToLedger = (a: Cand, owner: Cand) => {
    a.status = "dropped";
    a.ledgerDrop = true;
    a.reasons.push(`Ledger: same video as ${nameOf(owner.creatorId)}'s "${owner.title}"`);
    collisions++;
  };
  for (const c of order) {
    for (const a of keptOf(c.id).sort((x, y) => y.score - x.score)) {
      const gs = groupsOf.get(a.key) ?? [];
      const owner = gs.map((g) => claimed.get(g)).find((o) => o && o.creatorId !== c.id);
      if (owner) loseToLedger(a, owner);
      else gs.forEach((g) => { if (!claimed.has(g)) claimed.set(g, a); });
    }
  }
  log(5, collisions ? `${collisions} collisions found; later claimants lost those ideas.` : "No collisions: every shortlisted idea is a different video.");

  // Backfill creators who lost ideas, checking each replacement against everything already kept.
  const backfill = async (candidates: Cand[]) => {
    if (!candidates.length) return;
    const kept = all().filter((a) => a.status === "kept");
    const g2 = await p.dedupe([...kept, ...candidates].map(item));
    for (const c of order) {
      for (const a of candidates.filter((x) => x.creatorId === c.id)) {
        if (keptOf(c.id).length >= KEEP) break;
        const near = g2.filter((g) => g.includes(a.key)).flat();
        const clash = near.map((k) => byKey.get(k)).find((o) => o && o.creatorId !== c.id && o.status === "kept");
        if (clash) loseToLedger(a, clash);
        else a.status = "kept";
      }
    }
  };
  const short = order.filter((c) => keptOf(c.id).length < KEEP);
  const reserves = short.flatMap((c) =>
    cands.get(c.id)!.filter((a) => a.status === "reserve").sort((x, y) => y.score - x.score).slice(0, KEEP - keptOf(c.id).length + 2),
  );
  reserves.forEach((a) => byKey.set(a.key, a));
  await backfill(reserves);

  // Live mode: a creator still short, after the ledger or the checks took ideas, regenerates once with the full avoid list
  // and the reasons their angles were dropped.
  const regenerated = new Set<string>();
  if (p.mode === "live") {
    for (const c of order) {
      const need = KEEP - keptOf(c.id).length;
      if (need <= 0) continue;
      const avoid = all().filter((a) => a.status === "kept" && a.creatorId !== c.id).map((a) => a.concept);
      const feedback = [...new Set(cands.get(c.id)!.filter((a) => a.status === "dropped" && !a.ledgerDrop).flatMap((a) => a.reasons))].slice(0, 8);
      const b = buildBrief(c, m, signals, rules, avoid, feedback);
      const count = Math.min(ANGLES, need * 2 + 2);
      log(5, `${c.name}: ${need} short; regenerating ${count} angles with ${avoid.length} concepts to avoid${feedback.length ? ` and ${feedback.length} reasons earlier angles were dropped` : ""}.`);
      const fresh = (await p.generate(b, count)).map((a, i) => toCand(c, a, i, "r"));
      await checkAndScore(c, fresh, b);
      cands.get(c.id)!.push(...fresh);
      const ok = fresh.filter((a) => a.status === "candidate").sort((x, y) => y.score - x.score);
      ok.forEach((a) => { a.status = "reserve"; byKey.set(a.key, a); });
      await backfill(ok);
      regenerated.add(c.id);
    }
  }

  /* 6. Score and claim */
  step(6, "Scoring and claiming ideas");
  const ideas: Array<Omit<Idea, "id" | "vote">> = [];
  const summary: CreatorSummary[] = [];
  for (const c of routed) {
    const list = cands.get(c.id)!;
    const kept = list.filter((a) => a.status === "kept").sort((x, y) => y.score - x.score);
    kept.forEach((a, i) => ideas.push(toIdea(a, runId, m.id, i + 1)));
    for (const a of list.filter((x) => x.status !== "kept")) {
      if (a.status === "candidate") a.status = "reserve";
      ideas.push(toIdea(a, runId, m.id, null));
    }
    const need = m.needs.find((n) => n.owner === c.id);
    summary.push({
      creatorId: c.id,
      need: need ? `${need.audience}: “${need.question}”` : "",
      written: list.length,
      dropped: list.filter((a) => a.status === "dropped" && !a.ledgerDrop).length,
      ledgerDrops: list.filter((a) => a.ledgerDrop).length,
      kept: kept.length,
      regenerated: regenerated.has(c.id),
    });
  }
  insertIdeas(ideas);

  const keptAll = all().filter((a) => a.status === "kept");
  const pct = (n: number) => (keptAll.length ? Math.round((n / keptAll.length) * 100) : 0);
  const metrics: RunMetrics = {
    creators: routed.length,
    written: all().length,
    droppedByChecks: all().filter((a) => a.status === "dropped" && !a.ledgerDrop).length,
    collisionsFound: collisions,
    kept: keptAll.length,
    sharedBeforeLedger,
    sharedAfterLedger: 0,
    offBrandKept: keptAll.filter((a) => (a.review?.fit ?? 100) < 65).length,
    breaches: keptAll.filter((a) => deterministicChecks(a, briefs.get(a.creatorId)!, signals).length > 0).length,
    fadingCited: keptAll.filter((a) => a.cites.some((id) => ["Fading", "Weak"].includes(signals.find((s) => s.id === id)?.status ?? ""))).length,
    nonLiteralPct: pct(keptAll.filter((a) => !literal.test(a.title)).length),
    signalDrivenPct: pct(keptAll.filter((a) => driverOf(a, signals)).length),
    stretch: keptAll.filter((a) => a.kind === "stretch").length,
  };
  // After the ledger, a kept idea can only share a group with ideas that were dropped, so this stays 0 unless a bug slips through.
  const keptKeys = new Set(keptAll.map((a) => a.key));
  const stillShared = groups.filter((g) => new Set(g.filter((k) => keptKeys.has(k)).map((k) => byKey.get(k)?.creatorId)).size > 1).length;
  metrics.sharedAfterLedger = pct(stillShared);

  log(6, `${keptAll.length} ideas claimed in the ledger.`);
  updateRun(runId, { status: "done", step: 7, stepLabel: "Run complete", finishedAt: new Date().toISOString(), metrics, summary });
}

function toIdea(a: Cand, runId: number, momentId: string, rank: number | null): Omit<Idea, "id" | "vote"> {
  return {
    runId, momentId, creatorId: a.creatorId, title: a.title, angle: a.angle, hook: a.hook, format: a.format, cites: a.cites,
    kind: a.kind, concept: a.concept, facet: a.facet, whyNow: a.whyNow, score: a.score, comps: a.comps,
    status: a.status === "kept" ? "kept" : a.status === "dropped" ? "dropped" : "reserve",
    reasons: a.reasons, rank,
  };
}

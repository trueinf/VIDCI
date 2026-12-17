import fs from "fs";
import { geoOf } from "./geo";
import path from "path";
import type { Band, Creator, Moment, NoteEffect, Post, Reputation, Rule, Scout, ScoutNote, Signal } from "./types";

/** Raw shape of data/mvp-seed.json, the data extracted from the VidCi MVP demo. */
export type MvpSeed = {
  creators: Array<Omit<Creator, "extraBoundary" | "rejected">>;
  signals: Array<[string, string, string, string, number, string]>;
  moments: Array<Omit<Moment, "needs" | "route" | "literal" | "overPattern"> & { needs?: Array<[string, string, number, number, string]> }>;
  rules: Array<{ id: string; p: string; r: string; scope: string }>;
  pendingRule: { id: string; p: string; r: string; scope: string };
  scout: Array<Omit<ScoutNote, "topic" | "effects" | "level" | "applied" | "outcome" | "facts" | "corrob" | "tags" | "merged"> & {
    tags?: string[]; corrob?: string[]; facts?: string[]; merged?: string[];
  }>;
  scouts: Array<{ id: string; name: string; area: string; since: string; record: string; links: string; reward: string; trust: Array<[string, number]> }>;
  /** Stored ideas per moment and creator: [title, angle, cites, kind, concept]. */
  ideas: Record<string, Record<string, Array<[string, string, string[], string, string]>>>;
  /** Angles the MVP's checks dropped: [creatorId, angle, reason]. */
  drops: Record<string, Array<[string, string, string]>>;
  runs: {
    dr1: { name: string; moment: string; n: string; rows: Array<[string, string, string]>; lesson: string };
    r2: Array<[string, string, string, string, string]>;
    fixes: Array<[string, string]>;
  };
};

let cached: MvpSeed | null = null;

export function loadMvpSeed(): MvpSeed {
  if (!cached) {
    const file = path.join(process.cwd(), "data", "mvp-seed.json");
    cached = JSON.parse(fs.readFileSync(file, "utf8")) as MvpSeed;
  }
  return cached;
}

/** Words that show a moment's literal setting, used for the "not literally about the moment" measure. */
const LITERAL: Record<string, string> = {
  "MOM-03": "canteen|tiffin|leaf|queue|token|meal|kitchen|cook|plate",
  "MOM-11": "jailer|film|hook|rajini|tiger|mass|prime|soundtrack",
};

/** Overused angles that can be caught by pattern before any AI review. */
const OVERUSED: Record<string, string> = {
  "MOM-03": "out of 10|/10|\\brating\\b|\\brated\\b",
};

export function seedSignals(seed: MvpSeed): Signal[] {
  return seed.signals.map(([id, name, type, metric, lift, status]) => ({
    id, name, type, metric, lift, status: status as Signal["status"],
  }));
}

export function seedCreators(seed: MvpSeed): Creator[] {
  // The MVP lists Vikram's recent posts; they become his fingerprint examples. Other creators start with none.
  const examples: Record<string, string[]> = {
    "CR-09": ((seed as unknown as { perf?: Array<[string]> }).perf ?? []).map((p) => p[0]),
  };
  return seed.creators.map((c) => ({ ...c, extraBoundary: [], rejected: [], examples: examples[c.id] ?? [] }));
}

export function seedMoments(seed: MvpSeed): Moment[] {
  return seed.moments.map((m) => ({
    ...m,
    needs: (m.needs ?? []).map(([audience, question, asked, answered, owner]) => ({ audience, question, asked, answered, owner })),
    // A moment raised by a scout goes only to the creators who own one of its needs.
    route: m.scout ? "owners" : "all",
    literal: LITERAL[m.id] ?? "",
    overPattern: OVERUSED[m.id] ?? "",
    geo: geoOf({ id: m.id }),
  }));
}

export function seedRules(seed: MvpSeed): Rule[] {
  const active = seed.rules.map((r) => ({ id: r.id, pattern: r.p, reason: r.r, scope: r.scope, active: true }));
  const p = seed.pendingRule;
  // The scout-proposed rule ships switched off until a person approves it (milestone 3).
  return [...active, { id: p.id, pattern: p.p, reason: p.r, scope: p.scope, active: false }];
}

/** Which trust topic each MVP note is judged on, and what approving it changes. */
const NOTE_PLAN: Record<string, { topic: string; effects: NoteEffect[]; safety?: string }> = {
  "S-01": {
    topic: "Music season",
    effects: [
      { kind: "approveMoment", momentId: "MOM-11" },
      { kind: "addIntuitionSignal", momentId: "MOM-11", name: "Nadaswaram troupe plays the Jailer 2 theme in a raga, 6 Dec" },
    ],
    safety: "Street crowds and a procession. Ideas must follow police and temple guidance, film only with permission, and never block the street.",
  },
  "S-02": {
    topic: "Food",
    effects: [
      { kind: "setSignalStatus", signalId: "SIG-05", status: "Fading", momentId: "MOM-03" },
      { kind: "addMomentFact", momentId: "MOM-03", text: "Canteen queues are longest from 12:15 to 1:00; by 11 am several food accounts are already filming the same tasting." },
    ],
  },
  "S-03": { topic: "Music season", effects: [{ kind: "activateRule", ruleId: "no_hall_filming" }] },
  "S-04": { topic: "Diaspora and travel", effects: [{ kind: "updateMomentWindow", momentId: "MOM-06", win: "18 Dec – 5 Jan", peak: "26 Dec" }] },
  "S-05": { topic: "Chennai cinema and fan events", effects: [] },
};

export function seedScouts(seed: MvpSeed): Scout[] {
  return seed.scouts.map((sc) => {
    const m = /(\d+) of (\d+)/.exec(sc.record);
    return {
      id: sc.id, name: sc.name, area: sc.area, since: sc.since, links: sc.links, reward: sc.reward,
      confirmed: m ? Number(m[1]) : 0, total: m ? Number(m[2]) : 0,
      trust: Object.fromEntries(sc.trust),
    };
  });
}

export function seedNotes(seed: MvpSeed): ScoutNote[] {
  return seed.scout.map((n) => {
    const plan = NOTE_PLAN[n.id] ?? { topic: "Music season", effects: [] };
    const status = n.status === "merged" ? "merged" : "pending";
    return {
      ...n,
      status,
      tags: n.tags ?? [],
      corrob: n.corrob ?? [],
      facts: n.facts ?? [],
      merged: n.merged ?? [],
      mergedInto: status === "merged" ? seed.scout.find((x) => x.merged?.includes(n.id))?.id : undefined,
      topic: plan.topic,
      effects: plan.effects,
      safety: plan.safety,
      level: 0,
      applied: [],
      outcome: null,
    } as ScoutNote;
  });
}

/** Vikram's November posts from the MVP: history from before VidCi, shown for reference. */
export function seedHistory(seed: MvpSeed): Array<Omit<Post, "id">> {
  const perf = (seed as unknown as { perf?: Array<[string, string, string, string, string, string]> }).perf ?? [];
  const usual = 300_000;
  return perf.map(([title, format, views, , predicted, actual]) => {
    const v = Math.round(parseFloat(views) * (views.endsWith("M") ? 1_000_000 : 1_000));
    return {
      creatorId: "CR-09", title, format, source: "history", cutId: null, ideaId: null, momentId: null, cites: [],
      predicted: predicted as Band, views: v, usual, ratio: Math.round((v / usual) * 100) / 100, actual: actual as Band,
      postedAt: "2026-11-15T12:00:00.000Z", learned: [],
    };
  });
}

/** Vikram's classified comments from the MVP. Each ask says what it would feed once sent. */
export function seedReputation(seed: MvpSeed): Reputation {
  const rep = (seed as unknown as { rep?: { asks: Array<[string, number, string]>; praise: Array<[string, number]>; friction: Array<[string, number]> } }).rep;
  const items = [
    ...(rep?.asks ?? []).map(([text, count, target], i) => ({ id: `a${i}`, kind: "ask" as const, text, count, momentId: /MOM-\d+/.exec(target)?.[0] ?? "MOM-11", sent: false })),
    ...(rep?.praise ?? []).map(([text, count], i) => ({ id: `p${i}`, kind: "praise" as const, text, count, sent: false })),
    ...(rep?.friction ?? []).map(([text, count], i) => ({ id: `f${i}`, kind: "friction" as const, text, count, sent: false })),
  ];
  return { creatorId: "CR-09", read: 6210, replied: 1801, items };
}

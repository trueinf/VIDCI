import type { Creator, Moment, Need, Rule, Signal } from "../types";

/** One video angle as written by the generator (or replayed from the MVP). */
export type Angle = {
  title: string;
  angle: string;
  hook: string;
  format: string;
  cites: string[];
  kind: "on_brand" | "stretch";
  concept: string;
  /** The element of the moment the angle uses (the queue, the kitchen...). Used to rotate facets. */
  facet: string;
  whyNow: string;
  /** Offline mode only: the reason the MVP's own run recorded for dropping this angle. */
  recordedIssue?: string;
};

export type Brief = {
  creator: Creator;
  moment: Moment;
  need: Need | null;
  eligible: Signal[];
  rules: Rule[];
  boundaries: string[];
  avoid: string[];
  text: string;
};

/**
 * Fading and weak signals never reach a brief. Craft and timing signals apply to everyone.
 * An intuition signal from an approved scout note applies to everyone routed to its moment.
 */
export function eligibleSignals(c: Creator, signals: Signal[], momentId: string): Signal[] {
  return signals.filter((s) => {
    if (s.status === "Fading" || s.status === "Weak") return false;
    if (s.type === "Intuition") return s.momentId === momentId;
    return c.sig.includes(s.id) || s.type === "Craft" || s.type === "Timing";
  });
}

/** A creator's niche, from their skills. Driver caps apply per niche as well as per creator. */
export function nicheOf(c: Creator): string {
  if (c.skills.includes("cooking")) return "Food";
  if (c.skills.some((s) => ["singing", "instrument", "dance"].includes(s))) return "Music and dance";
  if (c.skills.includes("acting")) return "Comedy and sketches";
  return "Explainers and guides";
}

export function activeRules(rules: Rule[], momentId: string): Rule[] {
  return rules.filter((r) => r.active && (r.scope === "season" || r.scope === momentId));
}

export function boundariesOf(c: Creator): string[] {
  return [...c.boundary, ...c.extraBoundary].filter(Boolean);
}

/** The brief is built by fixed logic, not by AI: it is everything the writer is allowed to use. */
/** feedback: why this creator's earlier angles in the same run were dropped, so a top-up batch can fix it. */
export function buildBrief(c: Creator, m: Moment, signals: Signal[], rules: Rule[], avoid: string[], feedback: string[] = []): Brief {
  const eligible = eligibleSignals(c, signals, m.id);
  const rs = activeRules(rules, m.id);
  const owned = m.needs.filter((n) => n.owner === c.id).sort((a, b) => b.asked - a.asked);
  const need = owned[0] ?? null;
  const bounds = boundariesOf(c);
  const text = [
    `CREATOR ${c.id} ${c.name} ${c.handle} | ${c.tier} | goal: ${c.goal} | language: ${c.lang}`,
    `Thesis: ${c.thesis}`,
    `Core traits to protect: ${c.core.join("; ")}`,
    c.examples?.length ? `Past posts (build on the style, never repeat them): ${c.examples.join("; ")}` : "",
    c.audience?.length ? `What this creator's viewers say (from classified comments): ${c.audience.join("; ")}` : "",
    `Skills: ${c.skills.join(", ")} | maximum effort ${c.effort} of 3`,
    `Never posts: ${[...c.never, ...c.off].join("; ")}`,
    `Hard boundaries (an idea must not contain or imply these): ${bounds.join("; ") || "none"}`,
    c.rejected.length ? `Ideas this creator rejected before, do not repeat their concepts: ${c.rejected.join("; ")}` : "",
    "",
    `MOMENT ${m.id} ${m.name} | window ${m.win} | peak ${m.peak} | phase ${m.phase}`,
    m.ctx ? `Context: ${m.ctx}` : "",
    `Audiences: ${m.aud}`,
    m.facts?.length ? `Ground facts (from scouts and live search, calendar and social data): ${m.facts.join(" ")}` : "",
    owned.length > 1
      ? `THE NEEDS THIS CREATOR OWNS in this moment: ${owned.map((n) => `${n.audience} asking "${n.question}"`).join("; ")}. Answer them in at least half the angles.`
      : need
      ? `THE NEED THIS CREATOR OWNS in this moment: ${need.audience} asking "${need.question}". Answer it in at least half the angles.`
      : "No need is assigned to this creator; find angles that fit their lane.",
    `Sensitivities (hard rules): ${m.sens.join("; ")}`,
    `Season and moment rules (hard): ${rs.map((r) => r.reason).join("; ")}`,
    `Overused angles to avoid: ${m.over.join("; ")}`,
    "",
    `Signals you may cite (only these ids): ${eligible
      .map((s) => (s.type === "Intuition" ? `${s.id} ${s.name} (scout intuition, weight ${s.weight})` : `${s.id} ${s.name} (${s.type}, ${s.lift}x ${s.metric})`))
      .join("; ")}`,
    `Concepts already given to other creators in this moment, do not repeat: ${avoid.join("; ") || "none yet"}`,
    feedback.length ? `\nThis creator's earlier angles for this moment were dropped for these reasons. Every new angle must avoid them: ${feedback.join("; ")}` : "",
  ]
    .filter((line) => line !== "")
    .join("\n");
  return { creator: c, moment: m, need, eligible, rules: rs, boundaries: bounds, avoid, text };
}

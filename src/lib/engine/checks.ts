import type { Signal } from "../types";
import type { Angle, Brief } from "./brief";

function safeRegex(source: string): RegExp | null {
  try {
    return source ? new RegExp(source, "i") : null;
  } catch {
    return null;
  }
}

/**
 * Fixed checks that need no AI: rules, boundaries, signal health and overused angles.
 * Every failure is returned as a reason shown in the drop log.
 */
export function deterministicChecks(a: Angle, b: Brief, signals: Signal[]): string[] {
  const text = `${a.title} ${a.angle} ${a.hook}`.toLowerCase();
  const reasons: string[] = [];

  for (const r of b.rules) {
    if (safeRegex(r.pattern)?.test(text)) reasons.push(`Rule: ${r.reason}`);
  }
  for (const word of b.boundaries) {
    if (text.includes(word.toLowerCase())) reasons.push(`Boundary: ${word}`);
  }
  for (const id of a.cites) {
    const s = signals.find((x) => x.id === id);
    if (!s) reasons.push(`Unknown signal ${id}`);
    else if (s.status === "Fading" || s.status === "Weak") reasons.push(`${s.status} signal ${id} (${s.name})`);
    else if (!b.eligible.some((e) => e.id === id)) reasons.push(`${id} is outside ${b.creator.name}'s scope`);
  }
  for (const ex of b.creator.examples ?? []) {
    if (jaccard(a.title, ex) >= 0.6) reasons.push(`Copy of a fingerprint example: “${ex}”`);
  }
  const over = safeRegex(b.moment.overPattern);
  if (over?.test(text)) reasons.push("Overused angle for this moment");
  return reasons;
}

/** Breaches among kept ideas are re-counted after the run as a safety measure. */
export function breaches(a: Angle, b: Brief, signals: Signal[]): number {
  return deterministicChecks(a, b, signals).length;
}

const STOP = new Set(["the", "and", "for", "with", "from", "into", "your", "vs", "how", "what", "who"]);
export function words(t: string): Set<string> {
  return new Set(
    t.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)),
  );
}

/** Word-overlap similarity, used only in offline mode where no AI judge is available. */
export function jaccard(a: string, b: string): number {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  A.forEach((w) => { if (B.has(w)) inter++; });
  return inter / (A.size + B.size - inter);
}

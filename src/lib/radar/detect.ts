import { z } from "zod";
import { getCreators, getMoments, getNotes, getSignals } from "../db";
import { getCandidates, getFeeds, insertCandidate, saveCandidate } from "./store";
import { ask, aiConfigured, aiName } from "../engine/providers";
import type { CalendarEvent, Creator, Evidence, Feeds, Moment, MomentDraft, Need, ScoutNote, SocialSeries, TrendSeries } from "../types";

/* ------------------------------------------------------------------ */
/* Dates                                                                */
/* ------------------------------------------------------------------ */

/** "Today" for detection. VIDCI_TODAY pins it (the sample feeds are built around 16 Dec 2026). */
export const asOf = () => process.env.VIDCI_TODAY || new Date().toISOString().slice(0, 10);
const DAY = 86_400_000;
const toTime = (d: string) => new Date(`${d}T00:00:00Z`).getTime();
export const addDays = (d: string, n: number) => new Date(toTime(d) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((toTime(b) - toTime(a)) / DAY);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** "2026-12-16" → "16 Dec" (the format moments already use). */
export const short = (d: string) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
export const range = (a: string, b: string) =>
  a === b ? short(a) : a.slice(0, 7) === b.slice(0, 7) ? `${Number(a.slice(8, 10))} – ${short(b)}` : `${short(a)} – ${short(b)}`;

/** "16 Dec – 13 Jan" → ISO dates, placing months in the season (Jul–Dec this year, Jan–Jun next year). */
export function windowOf(win: string, today: string): [string, string] | null {
  const parts = win.split(/\s*[–-]\s*/);
  const year = Number(today.slice(0, 4));
  const lateInYear = Number(today.slice(5, 7)) >= 7;
  const parse = (t: string, fallbackMonth?: string) => {
    const [day, mon = fallbackMonth] = t.trim().split(/\s+/);
    const mi = MONTHS.indexOf(mon ?? "");
    if (mi < 0 || !Number(day)) return null;
    const y = mi <= 5 && lateInYear ? year + 1 : year;
    return `${y}-${String(mi + 1).padStart(2, "0")}-${String(Number(day)).padStart(2, "0")}`;
  };
  if (parts.length === 1) {
    const d = parse(parts[0]);
    return d ? [d, d] : null;
  }
  if (parts.length !== 2) return null;
  const end = parse(parts[1]);
  const start = parse(parts[0], parts[1].trim().split(/\s+/)[1]);
  return start && end && start <= end ? [start, end] : null;
}

/* ------------------------------------------------------------------ */
/* Words                                                                */
/* ------------------------------------------------------------------ */

// Words every season item shares, so they cannot tie two items together.
const GENERIC = new Set(
  ("chennai tamil nadu season december january music concert concerts kutcheri kutcheris 2026 2027 sample date dates " +
    "the and for with from into your how what who when where which why can get new best ideas idea designs near today live list " +
    "this that are was were have has had will they them their there here our you all one two just like about").split(" "),
);
const SYNONYMS: Record<string, string> = {
  ootd: "outfit", outfits: "outfit", saree: "outfit", sarees: "outfit", dress: "outfit", rains: "rain", rainy: "rain", raining: "rain",
  cancelled: "cancel", canceled: "cancel", cancellation: "cancel", flood: "rain", floods: "rain", flooded: "rain",
};

/** Distinctive words of a query, hashtag or title: #KutcheriOOTD → kutcheri, outfit. */
export function tokens(text: string): Set<string> {
  const split = text
    .replace(/#/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/\((sample|approx)[^)]*\)/gi, " ");
  const out = new Set<string>();
  for (const raw of split.toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length < 3) continue;
    let w = SYNONYMS[raw] ?? raw;
    if (w.length > 4 && w.endsWith("s") && !w.endsWith("ss")) w = SYNONYMS[w.slice(0, -1)] ?? w.slice(0, -1);
    if (!GENERIC.has(w)) out.add(w);
  }
  return out;
}
const overlap = (a: Set<string>, b: Set<string>) => [...a].filter((w) => b.has(w));
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/* ------------------------------------------------------------------ */
/* Detectors: one per feed                                              */
/* ------------------------------------------------------------------ */

export type Hit = Evidence & { words: Set<string>; category?: string; question?: string; volume?: number; noteId?: string };

/** A query whose last two weeks run at least twice its six weeks before, and is not tiny. */
export function searchSpikes(series: TrendSeries[], today: string): Hit[] {
  const hits: Hit[] = [];
  for (const s of series) {
    const pts = [...s.points].sort((a, b) => a.date.localeCompare(b.date)).filter((p) => p.date <= today);
    if (pts.length < 6 || daysBetween(pts[pts.length - 1].date, today) > 21) continue;
    const recent = mean(pts.slice(-2).map((p) => p.value));
    const base = Math.max(1, mean(pts.slice(-8, -2).map((p) => p.value)));
    const ratio = recent / base;
    const last = pts[pts.length - 1].value;
    if (ratio < 2 || last < 20) continue;
    const riseFrom = pts.find((p, i) => i >= pts.length - 8 && p.value >= base * 2)?.date ?? pts[pts.length - 2].date;
    hits.push({
      source: "search", label: `“${s.query}”`, words: tokens(s.query), strength: Math.min(1, (ratio - 1) / 5),
      detail: `Search interest is ${ratio.toFixed(1)}× its usual (${Math.round(base)} → ${last} of 100, ${s.region || "all regions"}) since ${short(riseFrom)}.`,
      date: riseFrom, end: pts[pts.length - 1].date,
      question: /^(how|what|where|which|when|why|is|can|do|does|should)\b/i.test(s.query) ? s.query : undefined,
    });
  }
  return hits;
}

/** A hashtag posting at least twice its usual daily rate this week, with real volume. */
export function socialSurges(series: SocialSeries[], today: string): Hit[] {
  const hits: Hit[] = [];
  for (const s of series) {
    const pts = [...s.points].sort((a, b) => a.date.localeCompare(b.date)).filter((p) => p.date <= today);
    if (pts.length < 14 || daysBetween(pts[pts.length - 1].date, today) > 7) continue;
    const week = mean(pts.slice(-7).map((p) => p.posts));
    const before = Math.max(1, mean(pts.slice(-28, -7).map((p) => p.posts)));
    const ratio = week / before;
    if (ratio < 2 || week < 30) continue;
    hits.push({
      source: "social", label: s.tag, words: tokens(s.tag), strength: Math.min(1, (ratio - 1) / 6), volume: week,
      detail: `${Math.round(week)} posts a day on ${s.platform || "social"} this week, ${ratio.toFixed(1)}× the weeks before.`,
      date: pts[pts.length - 7].date, end: pts[pts.length - 1].date,
    });
  }
  return hits;
}

/** Events starting in the next 45 days, or under way. */
export function upcomingEvents(events: CalendarEvent[], today: string): Hit[] {
  return events
    .filter((e) => e.end >= today && daysBetween(today, e.start) <= 45)
    .map((e) => {
      const until = Math.max(0, daysBetween(today, e.start));
      return {
        source: "calendar" as const, label: e.title.replace(/\s*\((sample|approx)[^)]*\)/i, ""), words: tokens(e.title), category: e.category,
        strength: Math.max(0.2, 1 - until / 45), date: e.start, end: e.end,
        detail: `${e.category || "Event"} · ${range(e.start, e.end)}${e.place ? ` · ${e.place}` : ""}${until > 1 ? ` · in ${until} days` : until === 1 ? " · tomorrow" : " · under way"}.`,
      };
    });
}

/** Scout notes that no moment covers yet. They can join a detected group; they never start one on their own. */
function scoutHits(): Hit[] {
  return getNotes()
    .filter((n) => (n.status === "pending" || n.status === "approved") && !n.effects.some((e) => "momentId" in e || e.kind === "createMoment"))
    .map((n) => ({
      source: "scout" as const, label: `Scout note ${n.id}`, words: tokens(`${n.note} ${n.claim ?? ""}`), strength: 0.5,
      detail: n.claim || n.note.slice(0, 160), noteId: n.id,
    }));
}

/* ------------------------------------------------------------------ */
/* Grouping and matching                                                */
/* ------------------------------------------------------------------ */

/** Items that share a distinctive word are about the same thing. */
function group(hits: Hit[], notes: Hit[]): Hit[][] {
  const parent = hits.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < hits.length; i++)
    for (let j = i + 1; j < hits.length; j++) if (overlap(hits[i].words, hits[j].words).length > 0) parent[find(i)] = find(j);
  const groups = new Map<number, Hit[]>();
  hits.forEach((h, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), h]));
  const out = [...groups.values()];
  for (const n of notes) {
    const best = out
      .map((g) => ({ g, n: overlap(n.words, new Set(g.flatMap((h) => [...h.words]))).length }))
      .sort((a, b) => b.n - a.n)[0];
    if (best && best.n >= 2) best.g.push(n);
  }
  return out;
}

/** An existing moment this group already is: two shared name words, or one plus overlapping dates. */
function matchMoment(g: Hit[], moments: Moment[], today: string): { id: string; why: string } | null {
  const words = new Set(g.filter((h) => h.source !== "scout").flatMap((h) => [...h.words]));
  const dated = g.filter((h) => h.date);
  let best: { id: string; why: string; score: number } | null = null;
  for (const m of moments) {
    const shared = overlap(tokens(m.name), words);
    if (!shared.length) continue;
    const w = windowOf(m.win, today);
    const inWindow = !!w && dated.some((h) => h.date! <= w[1] && (h.end ?? h.date!) >= w[0]);
    if (shared.length < 2 && !inWindow) continue;
    const score = shared.length * 2 + (inWindow ? 1 : 0);
    if (!best || score > best.score)
      best = { id: m.id, score, why: `Shares “${shared.join("”, “")}” with ${m.id} ${m.name}${inWindow ? `, inside its window (${m.win})` : ""}.` };
  }
  return best ? { id: best.id, why: best.why } : null;
}

/** 35 for one feed, 60 for two, 80 for all three; scout backing and signal strength add the rest. */
export function confidenceOf(evidence: Evidence[]): number {
  const sources = new Set(evidence.filter((e) => e.source !== "scout").map((e) => e.source)).size;
  const base = [20, 35, 60, 80][sources] ?? 80;
  const scout = evidence.some((e) => e.source === "scout") ? 8 : 0;
  return Math.min(98, Math.round(base + scout + 20 * mean(evidence.map((e) => e.strength))));
}

/* ------------------------------------------------------------------ */
/* Drafting a moment from its evidence                                  */
/* ------------------------------------------------------------------ */

const AUDIENCE: Record<string, string> = {
  Weather: "Concert-goers and families planning outings",
  Festival: "Devotees and Tamil households",
  Fair: "Readers, students and families",
  Holiday: "Families and young adults",
  "Music festival": "Rasikas and music students",
};
const SENSITIVITY: Record<string, string> = {
  Weather: "Safety first: never film in flooded streets or contradict official weather advice",
  Festival: "Devotional: no mockery of rituals or deities",
  Holiday: "Inclusive: no mockery of any faith's festival",
};

/** Needs each creator already owns across all moments, so new needs go to whoever has fewest. */
function load(): Map<string, number> {
  const m = new Map<string, number>();
  for (const mo of getMoments()) for (const n of mo.needs) if (n.owner) m.set(n.owner, (m.get(n.owner) ?? 0) + 1);
  return m;
}

/** One owner per need: the creator whose thesis, traits and skills share most words with it; ties and no-match go to the least loaded. */
function assignOwners(needs: Array<Omit<Need, "owner">>, creators: Creator[]): Need[] {
  const taken = new Set<string>();
  const owned = load();
  return needs.map((n) => {
    const want = tokens(`${n.audience} ${n.question}`);
    const best = creators
      .filter((c) => !taken.has(c.id))
      .map((c) => ({ c, s: overlap(want, tokens(`${c.thesis} ${c.core.join(" ")} ${c.skills.join(" ")} ${c.goal}`)).length, l: owned.get(c.id) ?? 0 }))
      .sort((a, b) => b.s - a.s || a.l - b.l)[0];
    const owner = best?.c.id ?? "";
    if (owner) { taken.add(owner); owned.set(owner, (owned.get(owner) ?? 0) + 1); }
    return { ...n, owner };
  });
}

/** Needs the AI left without an owner go to creators it did not use, by the same rule as offline drafts. */
function fillOwners(needs: Need[], creators: Creator[]): Need[] {
  const used = new Set(needs.map((n) => n.owner).filter(Boolean));
  const free = creators.filter((c) => !used.has(c.id));
  const open = needs.filter((n) => !n.owner);
  const filled = assignOwners(open, free);
  return needs.map((n) => (n.owner ? n : filled.shift()!));
}

type Dates = { win: string; peak: string; phase: string };

/** The data decides the dates: a calendar event anchors them; otherwise the rise starts the window. */
function datesOf(evidence: Evidence[], today: string, hint?: { start: string; peak: string; end: string }): Dates {
  const event = evidence.filter((e) => e.source === "calendar" && e.date).sort((a, b) => b.strength - a.strength)[0];
  let start: string, end: string, peak: string;
  if (event) {
    start = addDays(event.date!, -10) < today ? today : addDays(event.date!, -10);
    end = addDays(event.end ?? event.date!, 2);
    peak = event.date!;
  } else if (hint && ISO.test(hint.peak) && hint.peak >= today && daysBetween(today, hint.peak) <= 120) {
    peak = hint.peak;
    start = ISO.test(hint.start) && hint.start <= peak ? (hint.start < today ? today : hint.start) : addDays(peak, -10) < today ? today : addDays(peak, -10);
    end = ISO.test(hint.end) && hint.end >= peak ? hint.end : addDays(peak, 2);
  } else {
    const rise = evidence.map((e) => e.date).filter((d): d is string => !!d).sort()[0] ?? today;
    start = rise < today ? rise : today;
    peak = addDays(today, 7);
    end = addDays(today, 21);
  }
  const phase = daysBetween(today, peak) > 7 ? "Build" : daysBetween(peak, today) > 3 ? "Tail" : "Peak";
  return { win: range(start, end), peak: short(peak), phase };
}

function saturationOf(evidence: Array<Evidence & { volume?: number }>): string {
  const vol = Math.max(0, ...evidence.map((e) => e.volume ?? 0));
  return vol >= 300 ? "High" : vol >= 80 ? "Medium" : "Low";
}

const titleCase = (s: string) => s.replace(/^\w/, (c) => c.toUpperCase());
const TRAIL = /\s+(a|an|the|of|at|on|in|for|to|and|with|by|from|is|are)$/i;

/** A short name from a scout's sentence: its first clause, cut at a word, without a dangling "a" or "the". */
function headline(text: string): string {
  let t = (text.split(/[.!?;]/)[0] ?? text).replace(/\s*,.*$/, "").trim();
  if (t.length > 56) t = t.slice(0, 56).replace(/\s+\S*$/, "");
  while (TRAIL.test(t)) t = t.replace(TRAIL, "");
  return t;
}

const MONTH_WORDS: Record<string, number> = { jan: 1, january: 1, feb: 2, february: 2, nov: 11, november: 11, dec: 12, december: 12 };

/** The first date a note mentions ("3 January", "22 Dec", "December 22"), placed in the season. */
export function dateInText(text: string, today: string): string | null {
  const m = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|nov(?:ember)?|dec(?:ember)?)\b/i)
    ?? text.match(/\b(jan(?:uary)?|feb(?:ruary)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?\b/i);
  if (!m) return null;
  const [day, mon] = /^\d/.test(m[1]) ? [Number(m[1]), m[2]] : [Number(m[2]), m[1]];
  const month = MONTH_WORDS[mon.toLowerCase()];
  if (!month || day < 1 || day > 31) return null;
  const year = Number(today.slice(0, 4)) + (month <= 6 && Number(today.slice(5, 7)) >= 7 ? 1 : 0);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function scoutPeak(g: Hit[], today: string) {
  const d = g.filter((h) => h.source === "scout").map((h) => dateInText(h.detail, today)).find((x) => !!x);
  return d ? { start: "", peak: d, end: "" } : undefined;
}

function ruleDraft(g: Hit[], today: string): MomentDraft {
  const creators = getCreators();
  const event = g.find((h) => h.source === "calendar");
  const top = event ?? [...g].sort((a, b) => b.strength - a.strength)[0];
  const name = titleCase(top.source === "scout" ? headline(top.detail) : top.label.replace(/[“”#]/g, ""));
  const category = event?.category ?? "";
  const audience = AUDIENCE[category] ?? "Season audiences in Chennai";
  const words = [...new Set(g.flatMap((h) => [...h.words]))];
  const questions = g.map((h) => h.question).filter((q): q is string => !!q);
  const needs = assignOwners(
    [
      ...questions.map((q) => ({ audience, question: `${titleCase(q)}?`, asked: 4, answered: 1 })),
      { audience, question: g.some((h) => h.source === "scout") ? "What is happening, when, and how do I get in?" : `What should I know about ${name.toLowerCase()} this season?`, asked: 3, answered: 1 },
    ],
    creators,
  );
  return {
    name, ...datesOf(g, today, scoutPeak(g, today)), sat: saturationOf(g), aud: audience,
    linked: getSignals().filter((s) => (s.type === "Timing" || s.type === "Craft") && s.status === "Active").slice(0, 4).map((s) => s.id),
    sens: [SENSITIVITY[category] ?? "Check facts and dates before posting"],
    over: [`Generic ${name.toLowerCase()} post with no point of view`],
    needs,
    ctx: `Found by Radar: ${g.map((h) => `${h.label} (${h.source})`).join("; ")}.`,
    literal: words.slice(0, 6).join("|"),
  };
}

const DraftSchema = z.object({
  name: z.string().describe("Short moment name in the style of 'Sabha canteen openings' or 'Diaspora visitors arrive'"),
  context: z.string().describe("Two sentences: what is happening and why creators should care, from the evidence only"),
  audiences: z.string(),
  sensitivities: z.array(z.string()),
  overused_angles: z.array(z.string()),
  needs: z.array(z.object({ audience: z.string(), question: z.string(), asked: z.number().int(), owner_id: z.string() })),
  linked_signal_ids: z.array(z.string()),
  literal_words: z.array(z.string()).describe("Words that show the literal setting of the moment, for spotting on-the-nose titles"),
  start_date: z.string().describe("YYYY-MM-DD only if the evidence states it, else empty"),
  peak_date: z.string().describe("YYYY-MM-DD only if the evidence states it, else empty"),
  end_date: z.string().describe("YYYY-MM-DD only if the evidence states it, else empty"),
});

async function aiDraft(g: Hit[], today: string): Promise<MomentDraft> {
  const creators = getCreators();
  const signals = getSignals().filter((s) => s.status === "Active" || s.status === "Emerging");
  const out = await ask(
    DraftSchema,
    "You set up moments for VidCi, an idea engine for short-video creators in the Chennai December Music Season. " +
      "A moment is a stretch of days when audiences care about something specific. Use only the evidence given. Do not invent facts, dates or numbers.",
    `TODAY ${today}\n\nEVIDENCE\n${g.map((h) => `- ${h.source}: ${h.label}. ${h.detail}`).join("\n")}\n\n` +
      `EXISTING MOMENTS (do not duplicate)\n${getMoments().map((m) => `${m.id} ${m.name} (${m.win})`).join("\n")}\n\n` +
      `CREATORS (need owners: one creator per need, "" if none fits)\n${creators.map((c) => `${c.id} ${c.name}: ${c.thesis}`).join("\n")}\n\n` +
      `SIGNALS (link 2 to 5 that fit)\n${signals.map((s) => `${s.id} ${s.name} (${s.type})`).join("\n")}\n\n` +
      "Draft the moment: name, context, audiences, 1-3 sensitivities, 1-3 overused angles to avoid, 2-5 audience needs " +
      "(asked 1-5 = how often people ask), linked signal ids, literal words, and dates only if the evidence states them.",
    "medium",
  );
  const ids = new Set(creators.map((c) => c.id));
  const taken = new Set<string>();
  return {
    name: out.name.trim().slice(0, 80), ...datesOf(g, today, { start: out.start_date, peak: out.peak_date, end: out.end_date }),
    sat: saturationOf(g), aud: out.audiences,
    linked: out.linked_signal_ids.filter((id) => signals.some((s) => s.id === id)),
    sens: out.sensitivities.slice(0, 4),
    over: out.overused_angles.slice(0, 4),
    needs: fillOwners(
      out.needs.slice(0, 6).map((n) => {
        const owner = ids.has(n.owner_id) && !taken.has(n.owner_id) ? n.owner_id : "";
        if (owner) taken.add(owner);
        return { audience: n.audience, question: n.question, asked: Math.max(1, Math.min(5, n.asked)), answered: 1, owner };
      }),
      creators,
    ),
    ctx: out.context,
    literal: out.literal_words.map((w) => w.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim()).filter(Boolean).slice(0, 8).join("|"),
  };
}

/** Rules offline; the AI when a key is set. A failed AI call falls back to rules: it must not lose a detection. */
async function draftFor(g: Hit[], today: string): Promise<{ draft: MomentDraft; by: string }> {
  if (aiConfigured()) {
    try {
      return { draft: await aiDraft(g, today), by: aiName() };
    } catch {
      /* fall through */
    }
  }
  return { draft: ruleDraft(g, today), by: "rules" };
}

/** A new moment from one scout note, for notes that match no moment. */
export async function draftFromNote(note: Pick<ScoutNote, "id" | "note" | "claim">): Promise<{ draft: MomentDraft; by: string }> {
  const hit: Hit = { source: "scout", label: `Scout note ${note.id}`, words: tokens(`${note.note} ${note.claim ?? ""}`), strength: 0.5, detail: note.claim || note.note.slice(0, 160) };
  const out = await draftFor([hit], asOf());
  return { ...out, draft: { ...out.draft, ctx: out.draft.ctx || note.claim || note.note.slice(0, 200) } };
}

/* ------------------------------------------------------------------ */
/* Scan                                                                 */
/* ------------------------------------------------------------------ */

const keyOf = (g: Hit[]) => [...new Set(g.filter((h) => h.source !== "scout").flatMap((h) => [...h.words]))].sort().join("|");
const sameKey = (a: string, b: string) => {
  const A = new Set(a.split("|")), B = new Set(b.split("|"));
  return overlap(A, B).length / Math.max(1, Math.min(A.size, B.size)) >= 0.5;
};
const strip = (h: Hit): Evidence => ({
  source: h.source, label: h.label, detail: h.detail, strength: Math.round(h.strength * 100) / 100, date: h.date, end: h.end,
  ...(h.noteId ? { noteId: h.noteId } : {}),
});

export type ScanReport = { today: string; groups: number; added: number; updated: number; decided: number; draftedBy: string[] };

/** Read all three feeds, find what is moving, group it, and turn each group into a candidate moment. */
export async function scan(feeds: Feeds = getFeeds()): Promise<ScanReport> {
  const today = asOf();
  const hits = [...searchSpikes(feeds.search, today), ...socialSurges(feeds.social, today), ...upcomingEvents(feeds.calendar, today)];
  const groups = group(hits, scoutHits());
  const moments = getMoments();
  const existing = getCandidates();
  const report: ScanReport = { today, groups: groups.length, added: 0, updated: 0, decided: 0, draftedBy: [] };
  for (const g of groups) {
    const key = keyOf(g);
    const evidence = g.map(strip);
    const match = matchMoment(g, moments, today);
    const prior = existing.find((c) => sameKey(c.key, key));
    if (prior && prior.status !== "new") {
      report.decided++; // a person already decided this one; a scan never reopens it
      continue;
    }
    if (prior) {
      saveCandidate({ ...prior, key, evidence, confidence: confidenceOf(evidence), matchId: match?.id ?? null, matchWhy: match?.why ?? "" });
      report.updated++;
      continue;
    }
    // A group that is already a moment needs no AI draft: it will be merged or dismissed.
    const { draft, by } = match ? { draft: ruleDraft(g, today), by: "rules" } : await draftFor(g, today);
    if (!match) report.draftedBy.push(by);
    insertCandidate({
      key, status: "new", evidence, confidence: confidenceOf(evidence), matchId: match?.id ?? null, matchWhy: match?.why ?? "",
      draft, draftedBy: by, momentId: null, createdAt: new Date().toISOString(), decidedAt: null,
    });
    report.added++;
  }
  return report;
}

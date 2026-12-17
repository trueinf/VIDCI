import {
  addLearning, atomically, db, getCreators, getIdeas, getLatestDoneRun, getLatestScripts, getMoment, getMoments, getPosts, saveMoment,
} from "./db";
import { z } from "zod";
import { jaccard, words } from "./engine/checks";
import { aiConfigured, ask } from "./engine/providers";
import { geoFromPlace, geoOf, placeKey, placeName } from "./geo";
import { addDays, asOf, daysBetween, short, windowOf } from "./radar/detect";
import { getFeeds } from "./radar/store";
import type { Creator, Geo, Idea, Moment, Need, Post, Script } from "./types";

/*
 * What a viewer sees. Viewers don't browse trends: they ask what they want to know and find the local creator who
 * answered it. Every answer here is a need from a moment's need library, answered by the creator who owns it.
 * A question nobody has answered yet goes back into a moment's need library, so tomorrow's video starts with it.
 */

export type Stage = "posted" | "scripted" | "planned" | "idea";
export type Answer = {
  question: string;
  audience: string;
  gap: number;
  moment: Moment;
  geo: Geo;
  creator: Creator;
  idea: Idea;
  stage: Stage;
  date: string; // posted, or when it is planned to go out
  post: Post | null;
  viewerAsked: boolean;
  soon: boolean; // its best day to post has passed but the moment is still on
};
export type ViewerQuestion = {
  id: number;
  text: string;
  place: string; // place key
  at: string;
  count: number;
  momentId: string;
  creatorId: string;
  note: string;
};
type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const peakOf = (m: Moment, today: string) => windowOf(m.peak, today)?.[0] ?? windowOf(m.win, today)?.[0] ?? today;

/**
 * When a scripted or planned video should go out: the date the script names ("Post by 5 Dec"), else two days before the
 * moment's peak, the timing signal SIG-12 measures as the best.
 */
export function plannedDate(m: Moment, script?: Pick<Script, "postBy"> | null, today = asOf()): string {
  const named = script?.postBy.match(/\bby (\d{1,2}) ([A-Z][a-z]{2})\b/);
  if (named && MONTHS.includes(named[2])) {
    const d = windowOf(`${named[1]} ${named[2]}`, today)?.[0];
    if (d) return d;
  }
  return addDays(peakOf(m, today), -2);
}

/** The best days to post for a moment: two to three days before its peak (SIG-12). */
export const bestDays = (m: Moment, today = asOf()): [string, string] => {
  const p = peakOf(m, today);
  return [addDays(p, -3), addDays(p, -2)];
};

/** Every need in every approved moment that its owner has a kept idea for, with how far that idea has got. */
export function answers(place?: string): Answer[] {
  const today = asOf();
  const creators = getCreators();
  const scripts = getLatestScripts();
  const posts = getPosts().filter((p) => p.source === "vidci");
  const asked = new Set(viewerQuestions().map((q) => q.text.toLowerCase()));
  const out: Answer[] = [];
  for (const m of getMoments()) {
    if (m.status !== "approved") continue;
    const geo = geoOf(m);
    if (place && placeKey(geo) !== place) continue;
    const run = getLatestDoneRun(m.id);
    if (!run) continue;
    const end = windowOf(m.win, today)?.[1] ?? today;
    const ideas = getIdeas(run.id).filter((i) => i.status === "kept");
    for (const n of m.needs) {
      // A need a viewer added after this run has no idea written for it yet: the next run answers it.
      if (n.addedAt && n.addedAt > run.startedAt) continue;
      const creator = creators.find((c) => c.id === n.owner);
      const own = ideas.filter((i) => i.creatorId === n.owner);
      if (!creator || !own.length) continue;
      // The idea that answers this need best: closest in words, then the creator's own ranking.
      const idea = own
        .map((i) => ({ i, sim: jaccard(`${i.title} ${i.angle}`, n.question) }))
        .sort((a, b) => b.sim - a.sim || (a.i.rank ?? 99) - (b.i.rank ?? 99))[0].i;
      const post = posts.find((p) => p.ideaId === idea.id) ?? null;
      const script = scripts.find((s) => s.ideaId === idea.id) ?? null;
      const stage: Stage = post ? "posted" : script ? "scripted" : idea.vote === "yes" ? "planned" : "idea";
      // A video that was never made for a moment that is over answers nobody: leave it out.
      if (!post && end < today) continue;
      const due = post ? post.postedAt.slice(0, 10) : plannedDate(m, script, today);
      const soon = !post && due < today;
      out.push({
        question: n.question, audience: n.audience, gap: n.asked * (6 - n.answered), moment: m, geo, creator, idea, stage,
        date: soon ? today : due, post, viewerAsked: asked.has(n.question.toLowerCase()), soon,
      });
    }
  }
  const order: Record<Stage, number> = { posted: 0, scripted: 1, planned: 2, idea: 3 };
  // Posted first, then by date (late ones last); within a day, the biggest gaps.
  return out.sort((a, b) => order[a.stage] - order[b.stage] || Number(a.soon) - Number(b.soon) || a.date.localeCompare(b.date) || b.gap - a.gap);
}

/** What a viewer reads: "Posted 12 Dec", "Coming 18 Dec", "Planned for 18 Dec", "Coming soon". */
export function stageLabel(a: Pick<Answer, "stage" | "date" | "soon">, today = asOf()): string {
  if (a.stage === "posted") return `Posted ${short(a.date)}`;
  const when = a.soon ? "soon" : daysBetween(today, a.date) === 0 ? "today" : daysBetween(today, a.date) === 1 ? "tomorrow" : short(a.date);
  if (a.stage === "scripted") return `Coming ${when}`;
  return a.soon ? "Planned, coming soon" : `Planned for ${when}`;
}

export type Upcoming = { moment: Moment; geo: Geo; creator: Creator; idea: Idea; date: string; soon: boolean };
/** Each creator's top idea for every moment still to come in a place, soonest first: the "shorts" of the season. */
export function upcomingIdeas(place: string, limit = 8, skip: Set<number> = new Set()): Upcoming[] {
  const today = asOf();
  const creators = getCreators();
  const out: Upcoming[] = [];
  for (const m of getMoments()) {
    const geo = geoOf(m);
    const win = windowOf(m.win, today);
    if (m.status !== "approved" || placeKey(geo) !== place || !win || win[1] < today) continue;
    const run = getLatestDoneRun(m.id);
    if (!run) continue;
    const best = new Map<string, Idea>();
    for (const i of getIdeas(run.id)) if (i.status === "kept" && !skip.has(i.id) && !best.has(i.creatorId)) best.set(i.creatorId, i);
    const due = plannedDate(m, null, today);
    for (const [cid, idea] of best) {
      const creator = creators.find((c) => c.id === cid);
      if (creator) out.push({ moment: m, geo, creator, idea, date: due < today ? today : due, soon: due < today });
    }
  }
  // Dated ones soonest first, then the late ones; spread across creators so one person doesn't fill the row.
  out.sort((a, b) => Number(a.soon) - Number(b.soon) || a.date.localeCompare(b.date) || b.idea.score - a.idea.score);
  const picked: Upcoming[] = [];
  const per = new Map<string, number>();
  for (const u of out) {
    if ((per.get(u.creator.id) ?? 0) >= 2) continue;
    per.set(u.creator.id, (per.get(u.creator.id) ?? 0) + 1);
    picked.push(u);
    if (picked.length >= limit) break;
  }
  return picked;
}

/** Places with at least one approved moment, busiest first. */
export function viewerPlaces(): Array<{ key: string; name: string; geo: Geo; count: number }> {
  const by = new Map<string, { key: string; name: string; geo: Geo; count: number }>();
  for (const m of getMoments()) {
    if (m.status !== "approved") continue;
    const g = geoOf(m), k = placeKey(g);
    const p = by.get(k) ?? { key: k, name: placeName(g), geo: { ...g, area: undefined }, count: 0 };
    p.count++;
    by.set(k, p);
  }
  return [...by.values()].sort((a, b) => b.count - a.count);
}

/** What's on in a place: moment peaks and calendar-feed events, from today on. */
export function whatsOn(place: string, days = 45) {
  const today = asOf(), until = addDays(today, days);
  const items: Array<{ date: string; title: string; detail: string; kind: "moment" | "event" }> = [];
  for (const m of getMoments()) {
    if (m.status !== "approved" || placeKey(geoOf(m)) !== place) continue;
    const win = windowOf(m.win, today);
    if (!win || win[1] < today) continue;
    const p = peakOf(m, today);
    const date = p >= today ? p : today;
    if (date > until) continue;
    items.push({ date, title: m.name, detail: p >= today ? `Peaks ${short(p)} · on until ${short(win[1])}` : `On now, until ${short(win[1])}`, kind: "moment" });
  }
  const here = getMoments().find((m) => placeKey(geoOf(m)) === place);
  const region = here ? geoOf(here).region : "";
  for (const e of getFeeds().calendar) {
    const g = geoFromPlace(e.place);
    const k = placeKey(g);
    if (k !== place && !(g.city === undefined && g.region === region)) continue;
    if (e.end < today || e.start > until) continue;
    const title = e.title.replace(/\s*\((sample|approx)[^)]*\)/i, "");
    items.push({ date: e.start < today ? today : e.start, title, detail: `${e.category || "Event"}${e.place ? ` · ${e.place}` : ""}`, kind: "event" });
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
}

/* ------------------------------------------------------------------ */
/* Asking                                                               */
/* ------------------------------------------------------------------ */

const conn = () => db();
export function viewerQuestions(): ViewerQuestion[] {
  const row = conn().prepare("SELECT json FROM settings WHERE key = 'viewerQuestions'").get() as { json: string } | undefined;
  return row ? (JSON.parse(row.json) as ViewerQuestion[]) : [];
}
function saveViewerQuestions(qs: ViewerQuestion[]) {
  conn().prepare("INSERT INTO settings (key, json) VALUES ('viewerQuestions', ?) ON CONFLICT(key) DO UPDATE SET json = excluded.json").run(JSON.stringify(qs));
}

/** Answers that already exist for a question, best first. */
export function search(q: string, place?: string, limit = 3): Answer[] {
  return answers(place)
    .map((a) => ({ a, sim: Math.max(jaccard(q, a.question), jaccard(q, `${a.idea.title} ${a.idea.angle}`) * 0.9) }))
    .filter((x) => x.sim >= 0.18)
    .sort((x, y) => y.sim - x.sim)
    .slice(0, limit)
    .map((x) => x.a);
}

/** The creator best placed to answer: the most shared words with their lane, then whoever owns the fewest needs here. */
function ownerFor(q: string, m: Moment, creators: Creator[]): Creator {
  const qw = words(q);
  const load = (c: Creator) => m.needs.filter((n) => n.owner === c.id).length;
  return creators
    .map((c) => {
      const lane = words(`${c.thesis} ${c.core.join(" ")} ${c.skills.join(" ")} ${c.insider}`);
      let hit = 0;
      qw.forEach((w) => { if (lane.has(w)) hit++; });
      return { c, hit };
    })
    .sort((a, b) => b.hit - a.hit || load(a.c) - load(b.c))[0].c;
}

const RouteSchema = z.object({ moment_id: z.string(), owner_id: z.string(), audience: z.string() });

/** Where a new question belongs: the AI reads the moments and creators; without a key, shared words decide. */
async function route(text: string, moments: Moment[], creators: Creator[], today: string): Promise<{ moment: Moment; owner: Creator | null; audience: string; via: string }> {
  if (aiConfigured()) {
    try {
      const out = await ask(
        RouteSchema,
        "You route a viewer's question to the season moment it belongs to and the one local creator best placed to answer it in their own style. Use only the lists given.",
        `QUESTION\n${text}\n\nMOMENTS (still on)\n${moments.map((m) => `${m.id} ${m.name} (${m.win}): ${m.aud}`).join("\n")}\n\nCREATORS\n${creators.map((c) => `${c.id} ${c.name}: ${c.thesis} Never: ${c.never.join(", ")}`).join("\n")}\n\nReturn moment_id, owner_id, and audience (who is asking, two to four words).`,
        "low",
      );
      const moment = moments.find((m) => m.id === out.moment_id);
      const owner = creators.find((c) => c.id === out.owner_id) ?? null;
      if (moment) return { moment, owner, audience: out.audience.slice(0, 60), via: "AI" };
    } catch {
      /* fall back to the rules: a failed AI call must never lose the viewer's question */
    }
  }
  const fit = (m: Moment) => jaccard(text, `${m.name} ${m.aud} ${m.ctx ?? ""} ${m.needs.map((n) => n.question).join(" ")}`);
  // With no shared words, the moment whose peak is next is the likeliest home.
  const next = (m: Moment) => { const p = peakOf(m, today); return p >= today ? p : `~${p}`; };
  const moment = [...moments].sort((a, b) => fit(b) - fit(a) || next(a).localeCompare(next(b)))[0];
  return { moment, owner: null, audience: "", via: "rules" };
}

/**
 * A viewer's question. If a video already answers it, the viewer gets that. If not, it goes into the need library of
 * the moment it fits best in that place: it raises a matching need, or becomes a new need for the creator best placed
 * to answer it. The next run of that moment puts it in their brief.
 */
export async function askQuestion(raw: string, place: string): Promise<Result<{ found: Answer[]; routed: ViewerQuestion | null }>> {
  const text = raw.replace(/\s+/g, " ").trim();
  if (text.length < 8) return { ok: false, error: "Ask a whole question, so creators know what to answer." };
  if (text.length > 200) return { ok: false, error: "Keep the question under 200 characters." };
  const found = search(text, place);
  const best = found[0];
  if (best && Math.max(jaccard(text, best.question), jaccard(text, best.idea.title)) >= 0.3) return { ok: true, value: { found, routed: null } };

  const today = asOf();
  const moments = getMoments().filter((m) => {
    const win = windowOf(m.win, today);
    return m.status === "approved" && placeKey(geoOf(m)) === place && !!win && win[1] >= today;
  });
  if (!moments.length) return { ok: false, error: "Nothing is on in this place right now, so there is no creator to send the question to yet." };
  const creators = getCreators();
  // A question asked before goes where it went last time.
  const before = viewerQuestions().find((x) => x.text.toLowerCase() === text.toLowerCase() && x.place === place);
  const picked = before ? { moment: getMoment(before.momentId) ?? moments[0], owner: null, audience: "", via: "earlier" } : await route(text, moments, creators, today);
  const target = picked.moment;

  return atomically(() => {
    const m = getMoment(target.id)!;
    const qs = viewerQuestions();
    const again = qs.find((x) => x.text.toLowerCase() === text.toLowerCase() && x.place === place);
    if (again) {
      again.count++;
      const need = m.needs.find((n) => n.question.toLowerCase() === text.toLowerCase());
      if (need) need.asked = Math.min(5, need.asked + 1);
      saveMoment(m);
      saveViewerQuestions(qs);
      return { ok: true as const, value: { found, routed: again } };
    }
    const match = m.needs.map((n) => ({ n, sim: jaccard(n.question, text) })).sort((a, b) => b.sim - a.sim)[0];
    let need: Need;
    let note: string;
    if (match && match.sim >= 0.3) {
      need = match.n;
      const before = need.asked;
      need.asked = Math.min(5, before + 1);
      note = `Matches the need “${need.question}” in ${m.name}: asked ${before} → ${need.asked} of 5.`;
    } else {
      const owner = picked.owner ?? ownerFor(text, m, creators);
      need = {
        audience: picked.audience || `Viewers in ${placeName(geoOf(m))}`, question: text, asked: 2, answered: 1, owner: owner.id,
        addedAt: new Date().toISOString(),
      };
      m.needs.push(need);
      note = `New need in ${m.name}, owned by ${owner.name}. Their next brief for it starts with this question.`;
    }
    saveMoment(m);
    const q: ViewerQuestion = {
      id: Math.max(0, ...qs.map((x) => x.id)) + 1, text, place, at: new Date().toISOString(), count: 1,
      momentId: m.id, creatorId: need.owner, note,
    };
    saveViewerQuestions([q, ...qs].slice(0, 500));
    addLearning(`A viewer asked “${text}”. ${note}`);
    return { ok: true as const, value: { found, routed: q } };
  });
}

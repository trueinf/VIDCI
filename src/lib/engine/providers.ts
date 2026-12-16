import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";
import { loadMvpSeed } from "../seed";
import type { Angle, Brief } from "./brief";
import { jaccard } from "./checks";

export type Review = {
  fit: number; // 0-100: fits the creator's thesis, traits, voice and skills
  momentLink: number; // 0-100: tied to this moment, not any week
  feasibility: number; // 0-100: makeable with their skills and effort
  offBrand: boolean;
  issue: string; // "" when none; otherwise a sensitivity, rights, safety or overused-angle problem
};

export type LedgerItem = { id: string; creatorId: string; creatorName: string; title: string; concept: string };

export interface Provider {
  mode: "live" | "offline";
  /** Write up to n angles for one creator. */
  generate(b: Brief, n: number): Promise<Angle[]>;
  /** Judge angles against the brief, one review per angle in the same order. */
  review(b: Brief, angles: Angle[]): Promise<Review[]>;
  /** Group ideas from different creators that would be the same video. Returns groups of item ids. */
  dedupe(items: LedgerItem[]): Promise<string[][]>;
}

/* ------------------------------------------------------------------ */
/* Live: Claude or OpenAI                                              */
/* ------------------------------------------------------------------ */

const hasClaude = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
const hasOpenAI = () => Boolean(process.env.OPENAI_API_KEY);

/** Which AI answers live calls. VIDCI_PROVIDER=claude|openai picks one when both keys are set; otherwise Claude first. */
export function aiProvider(): "claude" | "openai" | null {
  const pick = (process.env.VIDCI_PROVIDER || "").toLowerCase();
  if (pick === "openai" && hasOpenAI()) return "openai";
  if (pick === "claude" && hasClaude()) return "claude";
  return hasClaude() ? "claude" : hasOpenAI() ? "openai" : null;
}
export const aiConfigured = () => aiProvider() !== null;
/** For messages: "Claude", "OpenAI", or "AI" when neither is set. */
export const aiName = () => ({ claude: "Claude", openai: "OpenAI" } as const)[aiProvider() ?? "claude"] ?? "AI";
export const KEY_HINT = "add ANTHROPIC_API_KEY or OPENAI_API_KEY to .env.local and restart the app";

export const CLAUDE_MODEL = process.env.VIDCI_MODEL || "claude-opus-5-5";
export const OPENAI_MODEL = process.env.VIDCI_OPENAI_MODEL || "gpt-6.2-sol";
export const modelName = () => (aiProvider() === "openai" ? OPENAI_MODEL : CLAUDE_MODEL);

// Clients are rebuilt when the key changes, so a key updated in .env.local is picked up without a restart.
let claude: { key: string; client: Anthropic } | null = null;
let openai: { key: string; client: OpenAI } | null = null;
function claudeClient(): Anthropic {
  const key = process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || "";
  if (claude?.key !== key) claude = { key, client: new Anthropic() };
  return claude.client;
}
function openaiClient(): OpenAI {
  const key = process.env.OPENAI_API_KEY || "";
  if (openai?.key !== key) openai = { key, client: new OpenAI({ apiKey: key }) };
  return openai.client;
}

/** Turn API failures into something a person can act on. */
function explain(e: unknown, who: "Claude" | "OpenAI"): Error {
  const err = e as { status?: number; code?: string; error?: { code?: string; type?: string }; message?: string };
  const code = err.code ?? err.error?.code ?? err.error?.type ?? "";
  const keyVar = who === "OpenAI" ? "OPENAI_API_KEY" : "ANTHROPIC_API_KEY";
  if (err.status === 401) return new Error(`${who} rejected the API key (401). Put a valid ${keyVar} in .env.local; a revoked or mistyped key gives this error.`);
  if (err.status === 403) return new Error(`${who} refused access (403): the key's project cannot use this model. Check the model or the key's permissions.`);
  if (err.status === 404) return new Error(`${who} does not know the model "${who === "OpenAI" ? OPENAI_MODEL : CLAUDE_MODEL}" for this key (404). Set ${who === "OpenAI" ? "VIDCI_OPENAI_MODEL" : "VIDCI_MODEL"} in .env.local.`);
  if (err.status === 429 && /quota|billing|credit/i.test(`${code} ${err.message}`)) return new Error(`${who} says the account has no credit left (429 ${code || "quota"}). Add billing or credit to the account.`);
  if (err.status === 429) return new Error(`${who} rate limit reached (429). Wait a minute and run again.`);
  if (err.status && err.status >= 500) return new Error(`${who} had a server error (${err.status}). Try again shortly.`);
  if (err.status === 400) return new Error(`${who} rejected the request (400): ${err.message ?? "bad request"}`);
  return e instanceof Error ? e : new Error(String(e));
}

async function askClaude<T>(schema: z.ZodType<T>, system: string, user: string, effort: Effort): Promise<T> {
  const res = await claudeClient().beta.messages.parse({
    model: CLAUDE_MODEL,
    max_tokens: 16000,
    // If a safety classifier declines, the API retries on a fallback model inside the same call.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system,
    messages: [{ role: "user", content: user }],
    output_config: { effort, format: betaZodOutputFormat(schema) },
  });
  if (res.stop_reason === "refusal") throw new Error("Claude declined this request.");
  if (res.stop_reason === "max_tokens") throw new Error("Claude's answer was cut off before it finished.");
  if (!res.parsed_output) throw new Error("Claude's answer did not match the expected format.");
  return res.parsed_output as T;
}

/** Reasoning effort is sent only to reasoning models; VIDCI_OPENAI_EFFORT=off turns it off for any model. */
const openaiReasons = () => process.env.VIDCI_OPENAI_EFFORT !== "off" && /^(gpt-5|gpt-6|o\d)/.test(OPENAI_MODEL) && !/chat-latest/.test(OPENAI_MODEL);

// Set when the model turns out not to take reasoning_effort, so later calls stop sending it.
let effortRejected = false;

async function askOpenAI<T>(schema: z.ZodType<T>, system: string, user: string, effort: Effort): Promise<T> {
  const call = (withEffort: boolean) => openaiClient().chat.completions.parse({
    model: OPENAI_MODEL,
    max_completion_tokens: 16000,
    ...(withEffort ? { reasoning_effort: effort } : {}),
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    response_format: zodResponseFormat(schema, "answer"),
  });
  const useEffort = openaiReasons() && !effortRejected;
  let res;
  try {
    res = await call(useEffort);
  } catch (e) {
    const err = e as { status?: number; message?: string; param?: string };
    if (!useEffort || err.status !== 400 || !/reasoning/i.test(`${err.param ?? ""} ${err.message ?? ""}`)) throw e;
    effortRejected = true; // this model does not take reasoning effort: retry once without it
    res = await call(false);
  }
  const choice = res.choices[0];
  if (!choice) throw new Error("OpenAI returned no answer.");
  if (choice.message.refusal) throw new Error(`OpenAI declined this request: ${choice.message.refusal}`);
  if (choice.finish_reason === "length") throw new Error("OpenAI's answer was cut off before it finished.");
  if (choice.finish_reason === "content_filter") throw new Error("OpenAI's content filter stopped the answer.");
  if (!choice.message.parsed) throw new Error("OpenAI's answer did not match the expected format.");
  return choice.message.parsed as T;
}

type Effort = "low" | "medium" | "high";

/** Every live call in VidCi goes through here: a system prompt, a user message, and a schema the answer must match. */
export async function ask<T>(schema: z.ZodType<T>, system: string, user: string, effort: Effort): Promise<T> {
  const p = aiProvider();
  try {
    if (p === "openai") return await askOpenAI(schema, system, user, effort);
    if (p === "claude") return await askClaude(schema, system, user, effort);
  } catch (e) {
    throw explain(e, p === "openai" ? "OpenAI" : "Claude");
  }
  throw new Error(`No AI key is set: ${KEY_HINT}.`);
}

const AnglesSchema = z.object({
  angles: z.array(
    z.object({
      title: z.string(),
      angle: z.string(),
      hook: z.string(),
      format: z.string(),
      cited_signals: z.array(z.string()),
      kind: z.enum(["on_brand", "stretch"]),
      concept: z.string(),
      facet: z.string(),
      why_now: z.string(),
    }),
  ),
});

const ReviewSchema = z.object({
  reviews: z.array(
    z.object({
      index: z.number().int(),
      fit: z.number().int(),
      moment_link: z.number().int(),
      feasibility: z.number().int(),
      off_brand: z.boolean(),
      issue: z.string(),
    }),
  ),
});

const DedupeSchema = z.object({
  groups: z.array(z.object({ ids: z.array(z.string()), why: z.string() })),
});

const WRITER = `You are the writer inside VidCi, an idea engine for short-form video creators.
The data decides and you explain: use only what the brief gives you.
Every angle must be a video only this creator could make, in their voice, for this moment.
Never break a boundary, sensitivity or rule in the brief, and cite only the signal ids the brief lists.`;

const REVIEWER = `You are VidCi's reviewer. Judge each angle strictly against the creator brief.
Scores are 0-100. fit: matches the creator's thesis, core traits, voice and skills.
moment_link: tied to this moment's window and audiences rather than any week of the year.
feasibility: the creator can make it with their skills within their maximum effort.
off_brand: true if the creator's audience would find it out of character.
issue: empty string, or one short sentence naming a broken sensitivity, rule, rights or safety problem, or an overused angle from the brief.`;

const LEDGER = `You keep VidCi's idea ledger. Two ideas are the same when they would ask two creators to make the same video,
even if the titles are worded differently. Creators may share a topic when the videos themselves differ in format, angle or payoff.
Return only groups of two or more ids from different creators. Return an empty list when nothing collides.`;

export const liveProvider: Provider = {
  mode: "live",
  async generate(b, n) {
    const out = await ask(
      AnglesSchema,
      WRITER,
      `${b.text}\n\nWrite ${n} distinct video angles for this creator for this moment.
At least 3 must be stretch: new for them but still in their voice.
At least 40% must not show the literal setting of the moment.
For each angle give: title; angle (two sentences); hook (on-screen text or action in the first 1.5 seconds);
format (for example "Reel · 30s"); cited_signals (ids from the brief only); kind; concept (a 3 to 6 word label of the video idea);
facet (1 to 3 words: the element of the moment the angle uses, for example "the queue", "the kitchen", "the interval");
why_now (one sentence on why this moment, not any week).`,
      "medium",
    );
    return out.angles.slice(0, n).map((a) => ({
      title: a.title, angle: a.angle, hook: a.hook, format: a.format, cites: a.cited_signals,
      kind: a.kind, concept: a.concept, facet: a.facet.trim().toLowerCase(), whyNow: a.why_now,
    }));
  },
  async review(b, angles) {
    if (!angles.length) return [];
    const list = angles
      .map((a, i) => `[${i}] ${a.title}\n${a.angle}\nHook: ${a.hook} | Format: ${a.format} | Cites: ${a.cites.join(", ")} | Kind: ${a.kind}`)
      .join("\n\n");
    const out = await ask(ReviewSchema, REVIEWER, `${b.text}\n\nANGLES TO REVIEW\n\n${list}\n\nReturn one review per angle, with its index.`, "low");
    return angles.map((_, i) => {
      const r = out.reviews.find((x) => x.index === i);
      if (!r) return { fit: 0, momentLink: 0, feasibility: 0, offBrand: true, issue: "The reviewer returned no verdict for this angle." };
      const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
      return { fit: clamp(r.fit), momentLink: clamp(r.moment_link), feasibility: clamp(r.feasibility), offBrand: r.off_brand, issue: r.issue.trim() };
    });
  },
  async dedupe(items) {
    if (items.length < 2) return [];
    const list = items.map((i) => `${i.id} | ${i.creatorName} | ${i.title} | concept: ${i.concept}`).join("\n");
    const out = await ask(DedupeSchema, LEDGER, `IDEAS (id | creator | title | concept)\n${list}`, "low");
    const known = new Set(items.map((i) => i.id));
    return out.groups.map((g) => g.ids.filter((id) => known.has(id))).filter((g) => g.length > 1);
  },
};

/* ------------------------------------------------------------------ */
/* Offline: replays the MVP's stored run through the same pipeline      */
/* ------------------------------------------------------------------ */

const hash = (t: string) => { let h = 7; for (const ch of t) h = (h * 31 + ch.charCodeAt(0)) % 997; return h; };

export function offlineAvailable(momentId: string): boolean {
  return Boolean(loadMvpSeed().ideas[momentId]);
}

export const offlineProvider: Provider = {
  mode: "offline",
  async generate(b) {
    const seed = loadMvpSeed();
    // Offline facet: the first setting word the angle uses, skipping words in the moment's own name (those are the moment, not a facet of it).
    const nameWords = new Set(b.moment.name.toLowerCase().split(/[^a-z]+/));
    const facetOf = (t: string) => {
      if (!b.moment.literal) return "";
      const re = new RegExp(b.moment.literal, "gi");
      for (const hit of t.matchAll(re)) if (!nameWords.has(hit[0].toLowerCase())) return hit[0].toLowerCase();
      return "";
    };
    const stored = (seed.ideas[b.moment.id]?.[b.creator.id] ?? []).map<Angle>(([title, angle, cites, kind, concept]) => ({
      title, angle, hook: "", format: "Reel", cites, kind: kind === "stretch" ? "stretch" : "on_brand", concept,
      facet: facetOf(`${title} ${angle}`), whyNow: "",
    }));
    // Angles the MVP's own checks dropped are replayed too, with the reason it recorded.
    const dropped = (seed.drops[b.moment.id] ?? [])
      .filter(([cid]) => cid === b.creator.id)
      .map<Angle>(([, title, reason]) => ({
        title, angle: title, hook: "", format: "Reel", cites: [], kind: "on_brand", concept: title, facet: "", whyNow: "", recordedIssue: reason,
      }));
    return [...stored, ...dropped];
  },
  async review(b, angles) {
    const literal = b.moment.literal ? new RegExp(b.moment.literal, "i") : null;
    return angles.map((a) => ({
      fit: a.kind === "stretch" ? 72 + (hash(a.title) % 9) : 86 + (hash(a.title) % 9),
      momentLink: literal?.test(`${a.title} ${a.angle}`) ? 88 : 68,
      feasibility: 90,
      offBrand: false,
      issue: a.recordedIssue ? `Recorded in the MVP run: ${a.recordedIssue}` : "",
    }));
  },
  async dedupe(items) {
    // Pairs of ideas from different creators whose concept labels overlap by half or more.
    // Pairs, not merged clusters: A~B and B~C must not make A and C the same video.
    const pairs: string[][] = [];
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j];
        if (a.creatorId !== b.creatorId && jaccard(a.concept, b.concept) >= 0.5) pairs.push([a.id, b.id]);
      }
    }
    return pairs;
  },
};

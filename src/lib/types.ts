export type SignalStatus = "Active" | "Emerging" | "Fading" | "Weak";

export type Signal = {
  id: string;
  name: string;
  type: string; // Craft | Content | Format | Timing | Audio | Intuition
  metric: string;
  lift: number; // vs the creator's usual; for an intuition signal, 1 + its weight
  status: SignalStatus;
  /** Intuition signals only: the scout note it came from, the moment it applies to, and trust × ladder weight. */
  noteId?: string;
  momentId?: string;
  weight?: number;
};

export type Creator = {
  id: string;
  name: string;
  handle: string;
  tier: string;
  followers: string;
  goal: string;
  lang: string;
  src: string; // fingerprint source and confidence
  thesis: string;
  core: string[];
  never: string[];
  off: string[];
  skills: string[];
  effort: number; // max effort 1-3
  boundary: string[]; // substrings an idea must never contain
  sig: string[]; // content/format signals in scope
  perf: string;
  insider: string;
  extraBoundary: string[]; // added by the creator or ops
  rejected: string[]; // concepts the creator said "Not me" to
  examples?: string[]; // titles of the creator's past posts; an angle that copies one is dropped
  audience?: string[]; // what the creator's viewers say, sent from Reputation into every brief
};

export type Need = {
  audience: string;
  question: string;
  asked: number; // 1-5
  answered: number; // 1-5, how well it is answered today
  owner: string; // creator id
  addedAt?: string; // when a viewer's question added it; ideas written before then don't answer it
};

/** Where a moment happens: a city or town (or a whole state), its state and country, and optionally a neighbourhood. */
export type Geo = { city?: string; region: string; country: string; area?: string };

export type Moment = {
  id: string;
  name: string;
  win: string;
  peak: string;
  phase: string;
  sat: string;
  status: "approved" | "pending";
  aud: string;
  linked: string[];
  sens: string[];
  over: string[];
  needs: Need[];
  ctx?: string;
  scout?: string;
  route: "all" | "owners"; // who gets ideas in a run
  literal: string; // regex source for words that show the literal setting
  overPattern: string; // regex source for overused angles, "" for none
  facts?: string[]; // ground facts confirmed through approved scout notes
  geo?: Geo; // where it happens; read it with geoOf(), which fills in moments made before places existed
};

/* ---------- Scout layer ---------- */

export type Scout = {
  id: string;
  name: string;
  area: string;
  since: string;
  links: string; // declared conflicts of interest
  reward: string;
  confirmed: number;
  total: number;
  trust: Record<string, number>; // per topic, 0-1
};

/** Verification ladder: what a reviewer has established about a note's claim. */
export const LADDER = [
  { name: "unconfirmed", factor: 0.3 },
  { name: "likely", factor: 0.7 },
  { name: "verified", factor: 1 },
] as const;

export type NoteEffect =
  | { kind: "approveMoment"; momentId: string }
  | { kind: "addIntuitionSignal"; momentId: string; name: string }
  | { kind: "activateRule"; ruleId: string }
  | { kind: "setSignalStatus"; signalId: string; status: SignalStatus; momentId?: string }
  | { kind: "addMomentFact"; momentId: string; text: string }
  | { kind: "updateMomentWindow"; momentId: string; win: string; peak: string }
  | { kind: "createMoment"; draft: MomentDraft; draftedBy: string; createdId?: string };

export type NoteStatus = "pending" | "approved" | "changes" | "rejected" | "merged";

export type ScoutNote = {
  id: string;
  scoutId: string;
  who: string;
  when: string;
  type: string; // New moment | Overused angle | New rule | Moment change | Evidence | Field note
  status: NoteStatus;
  voice?: string;
  declaredLink?: boolean; // the scout said they are linked to the venue or event
  note: string;
  claim?: string;
  topic: string; // the trust topic this note is judged on
  tags: string[];
  corrob: string[];
  search?: { terms: string[]; interest: string; videos: string; verdict: string };
  intuition?: { angles: Array<[string, string]>; interest: string; videos: string; verdict: string };
  facts: string[];
  proposal: string;
  effects: NoteEffect[];
  level: number; // index into LADDER
  mergedInto?: string;
  merged: string[];
  reviewerNote?: string;
  applied: string[]; // what approval actually changed, in plain words
  outcome: "confirmed" | "wrong" | null;
  trustChange?: { topic: string; before: number; after: number };
  safety?: string;
};

export type Rule = {
  id: string;
  pattern: string;
  reason: string;
  scope: string; // "season" or a moment id
  active: boolean;
};

export type Weights = { f: number; n: number; m: number; s: number; e: number };

export const DEFAULT_WEIGHTS: Weights = { f: 35, n: 20, m: 20, s: 15, e: 10 };

export type RunStatus = "running" | "done" | "failed";
export type RunMode = "live" | "offline";

export type LogEntry = { at: string; step: number; text: string };

export type CreatorSummary = {
  creatorId: string;
  need: string;
  written: number;
  dropped: number;
  ledgerDrops: number;
  kept: number;
  regenerated: boolean;
};

export type RunMetrics = {
  creators: number;
  written: number;
  droppedByChecks: number;
  collisionsFound: number;
  kept: number;
  sharedBeforeLedger: number; // % of shortlisted ideas that shared a concept with another creator
  sharedAfterLedger: number; // % of kept ideas that still share one
  offBrandKept: number;
  breaches: number;
  fadingCited: number;
  nonLiteralPct: number;
  signalDrivenPct: number;
  stretch: number;
};

export type Run = {
  id: number;
  momentId: string;
  mode: RunMode;
  status: RunStatus;
  step: number; // 0 = not started, 1-6 = current step, 7 = finished
  stepLabel: string;
  startedAt: string;
  finishedAt: string | null;
  error: string | null;
  log: LogEntry[];
  metrics: RunMetrics | null;
  summary: CreatorSummary[];
};

export type IdeaStatus = "kept" | "dropped" | "reserve";

export type Comps = {
  f: number; n: number; m: number; s: number; e: number;
  lit?: number; // penalty: the title shows the literal setting of the moment
  rot?: number; // penalty: two creators already used this facet
};

export type Idea = {
  id: number;
  runId: number;
  momentId: string;
  creatorId: string;
  title: string;
  angle: string;
  hook: string;
  format: string;
  cites: string[];
  kind: "on_brand" | "stretch";
  concept: string;
  facet: string;
  whyNow: string;
  score: number;
  comps: Comps | null;
  status: IdeaStatus;
  reasons: string[];
  vote: "yes" | "no" | null;
  rank: number | null;
};

/* ---------- Scripts ---------- */

export type Beat = { time: string; action: string; cites: string[] };

export type ScriptCheck = {
  key: string;
  label: string;
  kind: "auto" | "human";
  ok: boolean;
  detail: string;
};

export type Script = {
  id: number;
  ideaId: number;
  creatorId: string;
  momentId: string;
  version: number;
  mode: "live" | "template";
  title: string;
  length: string;
  beats: Beat[];
  caption: string;
  postBy: string;
  voiceMatch: number; // 0-100
  voiceNote: string;
  revisionNote: string; // what the person asked to change for this version
  ticks: Record<string, boolean>; // human checks a person has signed off
  createdAt: string;
};

/* ---------- Setup comparisons (Dry runs) ---------- */

export type SetupKey = "A" | "B" | "C" | "D" | "E";

export type SetupResult = {
  key: SetupKey;
  name: string;
  ideas: number;
  sharedPct: number; // ideas whose concept another creator also got
  distinct: number; // distinct concepts
  ledgerDrops: number; // ideas the ledger would take away (E applies it)
  sample: Array<{ creatorId: string; title: string; concept: string; shared: boolean }>;
  /** Offline replay only: the report's own concept tags, and how well the matcher agrees with them. */
  tags?: { sharedPct: number; distinct: number; reported: { shared: number; distinct: number } };
  agreement?: { precision: number; recall: number };
};

export type Experiment = {
  id: number;
  momentId: string;
  mode: "live" | "replay";
  status: "running" | "done" | "failed";
  step: string;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
  results: SetupResult[];
};

/* ---------- Review, Performance, Reputation ---------- */

export type ReviewDim = { name: string; score: number; note: string };
export type ReviewFix = { text: string; dim: string; points: number; applied: boolean };

/** One uploaded cut of a script, scored by the (simulated) video review engine. */
export type Cut = {
  id: number;
  scriptId: number;
  ideaId: number;
  creatorId: string;
  momentId: string;
  title: string;
  version: number;
  length: string;
  score: number;
  dims: ReviewDim[];
  fixes: ReviewFix[];
  notes: Array<{ at: string; text: string; tag: string }>;
  curve: number[]; // predicted attention per second, 0-100
  band: { from: number; to: number; label: string } | null; // a highlighted risk on the curve
  mode: "replay" | "simulated" | "live"; // replay: the MVP's review; simulated: no video engine; live: Claude read the shot log
  engine: string;
  shotLog: string;
  status: "review" | "posted";
  postId: number | null;
  createdAt: string;
};

export type Band = "Strong" | "Solid" | "Fair" | "Weak";

export type Post = {
  id: number;
  creatorId: string;
  title: string;
  format: string;
  source: "vidci" | "history"; // history: posts from before VidCi, for reference
  cutId: number | null;
  ideaId: number | null;
  momentId: string | null;
  cites: string[];
  predicted: Band;
  views: number | null;
  usual: number | null; // the creator's median views when it was posted
  ratio: number | null; // views / usual
  actual: Band | null;
  postedAt: string;
  learned: string[];
};

export type RepKind = "ask" | "praise" | "friction" | "risk";
export type RepItem = {
  id: string;
  kind: RepKind;
  text: string;
  count: number;
  momentId?: string; // asks: the moment whose need library it feeds
  sent: boolean;
  sentNote?: string; // what sending it changed
};
export type Reputation = { creatorId: string; read: number; replied: number; items: RepItem[] };

/* ---------- Moment detection (Radar) ---------- */

export type FeedKind = "search" | "calendar" | "social";
/** Search interest for one query, 0-100 per week (Google Trends' scale). */
export type TrendSeries = { query: string; region: string; points: Array<{ date: string; value: number }> };
export type CalendarEvent = { id: string; title: string; start: string; end: string; place: string; category: string };
/** Posts per day using one hashtag. */
export type SocialSeries = { tag: string; platform: string; points: Array<{ date: string; posts: number }> };
export type Feeds = {
  search: TrendSeries[];
  calendar: CalendarEvent[];
  social: SocialSeries[];
  sources: Record<FeedKind, string>; // where each feed's data came from, in plain words
};

export type Evidence = { source: FeedKind | "scout"; label: string; detail: string; strength: number; date?: string; end?: string; noteId?: string };

/** What a new moment would look like, drafted from its evidence. */
export type MomentDraft = Pick<Moment, "name" | "win" | "peak" | "phase" | "sat" | "aud" | "linked" | "sens" | "over" | "needs" | "ctx" | "literal">;

export type CandidateStatus = "new" | "created" | "merged" | "dismissed";
export type Candidate = {
  id: string; // DET-01
  key: string; // stable across scans, from the evidence's words
  status: CandidateStatus;
  evidence: Evidence[];
  confidence: number; // 0-100
  matchId: string | null; // an existing moment this already looks like
  matchWhy: string;
  draft: MomentDraft;
  draftedBy: string; // "rules" or the AI's name
  momentId: string | null; // the moment it became or was merged into
  createdAt: string;
  decidedAt: string | null;
};

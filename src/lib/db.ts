import Database from "better-sqlite3";
import fs from "fs";
import path from "path";
import { loadMvpSeed, seedCreators, seedHistory, seedMoments, seedNotes, seedReputation, seedRules, seedScouts, seedSignals } from "./seed";
import {
  DEFAULT_WEIGHTS, type Creator, type Idea, type LogEntry, type Moment, type Rule, type Run,
  type RunMetrics, type CreatorSummary, type Cut, type Experiment, type Post, type Reputation, type Scout, type ScoutNote, type Script, type Signal, type Weights,
} from "./types";

// VIDCI_DB points the app at another database file (used by tests so they never touch the real one).
const DB_FILE = process.env.VIDCI_DB || path.join(process.cwd(), "data", "vidci.db");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS creators (id TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS signals  (id TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS moments  (id TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rules    (id TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS scouts   (id TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS notes    (id TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  moment_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  status TEXT NOT NULL,
  step INTEGER NOT NULL DEFAULT 0,
  step_label TEXT NOT NULL DEFAULT '',
  started_at TEXT NOT NULL,
  finished_at TEXT,
  error TEXT,
  log TEXT NOT NULL DEFAULT '[]',
  metrics TEXT,
  summary TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS ideas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  moment_id TEXT NOT NULL,
  creator_id TEXT NOT NULL,
  title TEXT NOT NULL,
  angle TEXT NOT NULL,
  hook TEXT NOT NULL DEFAULT '',
  format TEXT NOT NULL DEFAULT '',
  cites TEXT NOT NULL DEFAULT '[]',
  kind TEXT NOT NULL,
  concept TEXT NOT NULL,
  facet TEXT NOT NULL DEFAULT '',
  why_now TEXT NOT NULL DEFAULT '',
  score REAL NOT NULL DEFAULT 0,
  comps TEXT,
  status TEXT NOT NULL,
  reasons TEXT NOT NULL DEFAULT '[]',
  vote TEXT,
  rank INTEGER
);
CREATE INDEX IF NOT EXISTS ideas_by_run ON ideas(run_id, creator_id);
CREATE TABLE IF NOT EXISTS scripts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  idea_id INTEGER NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS scripts_by_idea ON scripts(idea_id, version);
CREATE TABLE IF NOT EXISTS cuts  (id INTEGER PRIMARY KEY AUTOINCREMENT, script_id INTEGER NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS posts  (id INTEGER PRIMARY KEY AUTOINCREMENT, creator_id TEXT NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reputation (creator_id TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS learnings (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, text TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS experiments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  moment_id TEXT NOT NULL,
  json TEXT NOT NULL
);
`;

type Table = "creators" | "signals" | "moments" | "rules" | "scouts" | "notes";

const g = globalThis as unknown as { __vidciDb?: Database.Database };

export function db(): Database.Database {
  if (!g.__vidciDb) {
    fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
    const conn = new Database(DB_FILE);
    conn.pragma("journal_mode = WAL");
    conn.pragma("foreign_keys = ON");
    conn.exec(SCHEMA);
    const cols = (conn.prepare("PRAGMA table_info(ideas)").all() as Array<{ name: string }>).map((c) => c.name);
    if (!cols.includes("facet")) conn.exec("ALTER TABLE ideas ADD COLUMN facet TEXT NOT NULL DEFAULT ''");
    seedIfEmpty(conn);
    // A run cannot survive a server restart: mark any left running as failed.
    conn.prepare("UPDATE runs SET status='failed', error='The server restarted during this run.' WHERE status='running'").run();
    for (const r of conn.prepare("SELECT id, json FROM experiments").all() as Array<{ id: number; json: string }>) {
      const e = JSON.parse(r.json) as Experiment;
      if (e.status === "running") {
        conn.prepare("UPDATE experiments SET json = ? WHERE id = ?").run(JSON.stringify({ ...e, status: "failed", error: "The server restarted during this comparison." }), r.id);
      }
    }
    g.__vidciDb = conn;
  }
  return g.__vidciDb;
}

function seedIfEmpty(conn: Database.Database) {
  const empty = (table: Table) => (conn.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n === 0;
  const seed = loadMvpSeed();
  const put = (table: Table, rows: Array<{ id: string }>) => {
    const stmt = conn.prepare(`INSERT INTO ${table} (id, json) VALUES (?, ?)`);
    for (const r of rows) stmt.run(r.id, JSON.stringify(r));
  };
  // Milestone 3 tables are seeded on their own, so a database from milestone 2 picks them up too.
  if ((conn.prepare("SELECT COUNT(*) AS n FROM posts").get() as { n: number }).n === 0) {
    conn.transaction(() => {
      const posts = conn.prepare("INSERT INTO posts (creator_id, json) VALUES (?, ?)");
      for (const p of seedHistory(seed)) posts.run(p.creatorId, JSON.stringify(p));
      const rep = seedReputation(seed);
      conn.prepare("INSERT OR IGNORE INTO reputation (creator_id, json) VALUES (?, ?)").run(rep.creatorId, JSON.stringify(rep));
      conn.prepare("INSERT INTO learnings (at, text) VALUES (?, ?)").run("2026-11-30T12:00:00.000Z",
        "Before VidCi (sample data from the MVP): duets beat solo covers for Vikram, +73% against his usual vs −11%. Briefs lean on SIG-16 and keep two stretch slots.");
    })();
  }
  if (empty("scouts")) {
    conn.transaction(() => {
      put("scouts", seedScouts(seed));
      put("notes", seedNotes(seed));
    })();
  }
  if (!empty("creators")) return;
  conn.transaction(() => {
    put("creators", seedCreators(seed));
    put("signals", seedSignals(seed));
    put("moments", seedMoments(seed));
    put("rules", seedRules(seed));
    conn.prepare("INSERT INTO settings (key, json) VALUES ('weights', ?)").run(JSON.stringify(DEFAULT_WEIGHTS));
  })();
}

/* ---------- reference data ---------- */

function all<T>(table: Table): T[] {
  return (db().prepare(`SELECT json FROM ${table} ORDER BY id`).all() as { json: string }[]).map((r) => JSON.parse(r.json) as T);
}
function one<T>(table: Table, id: string): T | null {
  const row = db().prepare(`SELECT json FROM ${table} WHERE id = ?`).get(id) as { json: string } | undefined;
  return row ? (JSON.parse(row.json) as T) : null;
}
function save(table: Table, obj: { id: string }) {
  db().prepare(`INSERT INTO ${table} (id, json) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json`).run(obj.id, JSON.stringify(obj));
}

export const getCreators = () => all<Creator>("creators");
export const getCreator = (id: string) => one<Creator>("creators", id);
export const saveCreator = (c: Creator) => save("creators", c);
export const getSignals = () => all<Signal>("signals");
export const getMoments = () => all<Moment>("moments");
export const getMoment = (id: string) => one<Moment>("moments", id);
export const saveMoment = (m: Moment) => save("moments", m);
export const getRules = () => all<Rule>("rules");
export const getRule = (id: string) => one<Rule>("rules", id);
export const saveRule = (r: Rule) => save("rules", r);
export const getSignal = (id: string) => one<Signal>("signals", id);
export const saveSignal = (sg: Signal) => save("signals", sg);
export const getScouts = () => all<Scout>("scouts");
export const getScout = (id: string) => one<Scout>("scouts", id);
export const saveScout = (sc: Scout) => save("scouts", sc);
export const getNotes = () => all<ScoutNote>("notes");
export const getNote = (id: string) => one<ScoutNote>("notes", id);
export const saveNote = (n: ScoutNote) => save("notes", n);

/** Run several writes as one transaction. */
export function atomically<T>(fn: () => T): T {
  return db().transaction(fn)();
}

export function getWeights(): Weights {
  const row = db().prepare("SELECT json FROM settings WHERE key = 'weights'").get() as { json: string } | undefined;
  return row ? (JSON.parse(row.json) as Weights) : DEFAULT_WEIGHTS;
}
export function saveWeights(w: Weights) {
  db().prepare("INSERT INTO settings (key, json) VALUES ('weights', ?) ON CONFLICT(key) DO UPDATE SET json = excluded.json").run(JSON.stringify(w));
}

/* ---------- runs ---------- */

type RunRow = {
  id: number; moment_id: string; mode: string; status: string; step: number; step_label: string;
  started_at: string; finished_at: string | null; error: string | null; log: string; metrics: string | null; summary: string;
};

function toRun(r: RunRow): Run {
  return {
    id: r.id, momentId: r.moment_id, mode: r.mode as Run["mode"], status: r.status as Run["status"],
    step: r.step, stepLabel: r.step_label, startedAt: r.started_at, finishedAt: r.finished_at, error: r.error,
    log: JSON.parse(r.log) as LogEntry[], metrics: r.metrics ? (JSON.parse(r.metrics) as RunMetrics) : null,
    summary: JSON.parse(r.summary) as CreatorSummary[],
  };
}

export function createRun(momentId: string, mode: Run["mode"]): number {
  const info = db()
    .prepare("INSERT INTO runs (moment_id, mode, status, step, step_label, started_at) VALUES (?, ?, 'running', 0, 'Starting', ?)")
    .run(momentId, mode, new Date().toISOString());
  return Number(info.lastInsertRowid);
}

export function getRun(id: number): Run | null {
  const row = db().prepare("SELECT * FROM runs WHERE id = ?").get(id) as RunRow | undefined;
  return row ? toRun(row) : null;
}

export function getRuns(momentId?: string): Run[] {
  const rows = momentId
    ? (db().prepare("SELECT * FROM runs WHERE moment_id = ? ORDER BY id DESC").all(momentId) as RunRow[])
    : (db().prepare("SELECT * FROM runs ORDER BY id DESC").all() as RunRow[]);
  return rows.map(toRun);
}

/** The ledger for a moment is the latest finished run's kept ideas. */
export function getLatestDoneRun(momentId: string): Run | null {
  const row = db().prepare("SELECT * FROM runs WHERE moment_id = ? AND status = 'done' ORDER BY id DESC LIMIT 1").get(momentId) as RunRow | undefined;
  return row ? toRun(row) : null;
}

export function getActiveRun(momentId: string): Run | null {
  const row = db().prepare("SELECT * FROM runs WHERE moment_id = ? AND status = 'running' ORDER BY id DESC LIMIT 1").get(momentId) as RunRow | undefined;
  return row ? toRun(row) : null;
}

export function updateRun(id: number, patch: Partial<Pick<Run, "status" | "step" | "stepLabel" | "finishedAt" | "error" | "metrics" | "summary">>) {
  const cols: string[] = [];
  const vals: unknown[] = [];
  const map: Record<string, [string, (v: unknown) => unknown]> = {
    status: ["status", (v) => v], step: ["step", (v) => v], stepLabel: ["step_label", (v) => v],
    finishedAt: ["finished_at", (v) => v], error: ["error", (v) => v],
    metrics: ["metrics", (v) => JSON.stringify(v)], summary: ["summary", (v) => JSON.stringify(v)],
  };
  for (const [k, v] of Object.entries(patch)) {
    const m = map[k];
    if (!m) continue;
    cols.push(`${m[0]} = ?`);
    vals.push(m[1](v));
  }
  if (cols.length) db().prepare(`UPDATE runs SET ${cols.join(", ")} WHERE id = ?`).run(...vals, id);
}

export function appendLog(id: number, step: number, text: string) {
  const run = getRun(id);
  if (!run) return;
  run.log.push({ at: new Date().toISOString(), step, text });
  db().prepare("UPDATE runs SET log = ? WHERE id = ?").run(JSON.stringify(run.log), id);
}

/* ---------- ideas ---------- */

type IdeaRow = {
  id: number; run_id: number; moment_id: string; creator_id: string; title: string; angle: string; hook: string;
  format: string; cites: string; kind: string; concept: string; facet: string; why_now: string; score: number; comps: string | null;
  status: string; reasons: string; vote: string | null; rank: number | null;
};

function toIdea(r: IdeaRow): Idea {
  return {
    id: r.id, runId: r.run_id, momentId: r.moment_id, creatorId: r.creator_id, title: r.title, angle: r.angle,
    hook: r.hook, format: r.format, cites: JSON.parse(r.cites), kind: r.kind as Idea["kind"], concept: r.concept, facet: r.facet,
    whyNow: r.why_now, score: r.score, comps: r.comps ? JSON.parse(r.comps) : null, status: r.status as Idea["status"],
    reasons: JSON.parse(r.reasons), vote: (r.vote as Idea["vote"]) ?? null, rank: r.rank,
  };
}

export function insertIdeas(ideas: Array<Omit<Idea, "id" | "vote">>) {
  const stmt = db().prepare(`INSERT INTO ideas
    (run_id, moment_id, creator_id, title, angle, hook, format, cites, kind, concept, facet, why_now, score, comps, status, reasons, rank)
    VALUES (@runId, @momentId, @creatorId, @title, @angle, @hook, @format, @cites, @kind, @concept, @facet, @whyNow, @score, @comps, @status, @reasons, @rank)`);
  db().transaction(() => {
    for (const i of ideas) {
      stmt.run({ ...i, cites: JSON.stringify(i.cites), comps: i.comps ? JSON.stringify(i.comps) : null, reasons: JSON.stringify(i.reasons) });
    }
  })();
}

export function getIdeas(runId: number, creatorId?: string): Idea[] {
  const rows = creatorId
    ? (db().prepare("SELECT * FROM ideas WHERE run_id = ? AND creator_id = ? ORDER BY status, rank, score DESC").all(runId, creatorId) as IdeaRow[])
    : (db().prepare("SELECT * FROM ideas WHERE run_id = ? ORDER BY creator_id, status, rank, score DESC").all(runId) as IdeaRow[]);
  return rows.map(toIdea);
}

export function getIdea(id: number): Idea | null {
  const row = db().prepare("SELECT * FROM ideas WHERE id = ?").get(id) as IdeaRow | undefined;
  return row ? toIdea(row) : null;
}

export function setVote(id: number, vote: Idea["vote"]) {
  db().prepare("UPDATE ideas SET vote = ? WHERE id = ?").run(vote, id);
}

/* ---------- scripts ---------- */

export function insertScript(sc: Omit<Script, "id">): number {
  const info = db().prepare("INSERT INTO scripts (idea_id, version, json) VALUES (?, ?, ?)").run(sc.ideaId, sc.version, JSON.stringify(sc));
  return Number(info.lastInsertRowid);
}
function toScript(r: { id: number; json: string }): Script {
  return { ...(JSON.parse(r.json) as Omit<Script, "id">), id: r.id };
}
export function getScript(id: number): Script | null {
  const r = db().prepare("SELECT id, json FROM scripts WHERE id = ?").get(id) as { id: number; json: string } | undefined;
  return r ? toScript(r) : null;
}
export function getScriptVersions(ideaId: number): Script[] {
  return (db().prepare("SELECT id, json FROM scripts WHERE idea_id = ? ORDER BY version DESC").all(ideaId) as Array<{ id: number; json: string }>).map(toScript);
}
/** The latest version of every script, newest first. */
export function getLatestScripts(): Script[] {
  return (db().prepare(
    "SELECT s.id, s.json FROM scripts s JOIN (SELECT idea_id, MAX(version) v FROM scripts GROUP BY idea_id) m ON m.idea_id = s.idea_id AND m.v = s.version ORDER BY s.id DESC",
  ).all() as Array<{ id: number; json: string }>).map(toScript);
}
export function saveScriptTicks(id: number, ticks: Record<string, boolean>) {
  const sc = getScript(id);
  if (!sc) return;
  const { id: _omit, ...rest } = { ...sc, ticks };
  void _omit;
  db().prepare("UPDATE scripts SET json = ? WHERE id = ?").run(JSON.stringify(rest), id);
}

/* ---------- setup comparisons ---------- */

export function createExperiment(e: Omit<Experiment, "id">): number {
  return Number(db().prepare("INSERT INTO experiments (moment_id, json) VALUES (?, ?)").run(e.momentId, JSON.stringify(e)).lastInsertRowid);
}
export function getExperiment(id: number): Experiment | null {
  const r = db().prepare("SELECT id, json FROM experiments WHERE id = ?").get(id) as { id: number; json: string } | undefined;
  return r ? { ...(JSON.parse(r.json) as Omit<Experiment, "id">), id: r.id } : null;
}
export function getExperiments(): Experiment[] {
  return (db().prepare("SELECT id, json FROM experiments ORDER BY id DESC").all() as Array<{ id: number; json: string }>)
    .map((r) => ({ ...(JSON.parse(r.json) as Omit<Experiment, "id">), id: r.id }));
}
export function updateExperiment(id: number, patch: Partial<Omit<Experiment, "id">>) {
  const e = getExperiment(id);
  if (!e) return;
  const { id: _omit, ...rest } = { ...e, ...patch };
  void _omit;
  db().prepare("UPDATE experiments SET json = ? WHERE id = ?").run(JSON.stringify(rest), id);
}

/* ---------- review, performance, reputation ---------- */

type Row = { id: number; json: string };
const parseRow = <T,>(r: Row): T => ({ ...(JSON.parse(r.json) as object), id: r.id }) as T;
function strip<T extends { id: number }>(o: T): Omit<T, "id"> {
  const { id: _omit, ...rest } = o;
  void _omit;
  return rest;
}

export function insertCut(c: Omit<Cut, "id">): number {
  return Number(db().prepare("INSERT INTO cuts (script_id, json) VALUES (?, ?)").run(c.scriptId, JSON.stringify(c)).lastInsertRowid);
}
export const getCut = (id: number) => { const r = db().prepare("SELECT id, json FROM cuts WHERE id = ?").get(id) as Row | undefined; return r ? parseRow<Cut>(r) : null; };
export const getCuts = () => (db().prepare("SELECT id, json FROM cuts ORDER BY id DESC").all() as Row[]).map((r) => parseRow<Cut>(r));
export const saveCut = (c: Cut) => db().prepare("UPDATE cuts SET json = ? WHERE id = ?").run(JSON.stringify(strip(c)), c.id);

export function insertPost(p: Omit<Post, "id">): number {
  return Number(db().prepare("INSERT INTO posts (creator_id, json) VALUES (?, ?)").run(p.creatorId, JSON.stringify(p)).lastInsertRowid);
}
export const getPost = (id: number) => { const r = db().prepare("SELECT id, json FROM posts WHERE id = ?").get(id) as Row | undefined; return r ? parseRow<Post>(r) : null; };
export const getPosts = () => (db().prepare("SELECT id, json FROM posts ORDER BY id DESC").all() as Row[]).map((r) => parseRow<Post>(r));
export const savePost = (p: Post) => db().prepare("UPDATE posts SET json = ? WHERE id = ?").run(JSON.stringify(strip(p)), p.id);

export function getReputation(creatorId: string): Reputation {
  const r = db().prepare("SELECT json FROM reputation WHERE creator_id = ?").get(creatorId) as { json: string } | undefined;
  return r ? (JSON.parse(r.json) as Reputation) : { creatorId, read: 0, replied: 0, items: [] };
}
export function saveReputation(rep: Reputation) {
  db().prepare("INSERT INTO reputation (creator_id, json) VALUES (?, ?) ON CONFLICT(creator_id) DO UPDATE SET json = excluded.json").run(rep.creatorId, JSON.stringify(rep));
}

/** What the system learnt from results and audiences, newest first. */
export function addLearning(text: string) {
  db().prepare("INSERT INTO learnings (at, text) VALUES (?, ?)").run(new Date().toISOString(), text);
}
export const getLearnings = (limit = 30) => db().prepare("SELECT at, text FROM learnings ORDER BY id DESC LIMIT ?").all(limit) as Array<{ at: string; text: string }>;

import fs from "fs";
import path from "path";
import { db } from "../db";
import type { Candidate, Feeds } from "../types";

/* Radar keeps its own tables, created on first use, so an existing database picks them up without a reset. */

const g = globalThis as unknown as { __vidciRadarReady?: Database };
type Database = ReturnType<typeof db>;

function conn(): Database {
  const c = db();
  if (g.__vidciRadarReady !== c) {
    c.exec("CREATE TABLE IF NOT EXISTS candidates (id TEXT PRIMARY KEY, json TEXT NOT NULL)");
    g.__vidciRadarReady = c;
  }
  return c;
}

function sampleFeeds(): Feeds {
  const raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "feeds-seed.json"), "utf8")) as Feeds;
  return { search: raw.search, calendar: raw.calendar, social: raw.social, sources: raw.sources };
}

export function getFeeds(): Feeds {
  const row = conn().prepare("SELECT json FROM settings WHERE key = 'feeds'").get() as { json: string } | undefined;
  if (row) return JSON.parse(row.json) as Feeds;
  const feeds = sampleFeeds();
  saveFeeds(feeds);
  return feeds;
}

export function saveFeeds(f: Feeds) {
  conn().prepare("INSERT INTO settings (key, json) VALUES ('feeds', ?) ON CONFLICT(key) DO UPDATE SET json = excluded.json").run(JSON.stringify(f));
}

export const resetFeeds = () => saveFeeds(sampleFeeds());

export function getCandidates(): Candidate[] {
  return (conn().prepare("SELECT json FROM candidates ORDER BY id").all() as { json: string }[]).map((r) => JSON.parse(r.json) as Candidate);
}

export function getCandidate(id: string): Candidate | null {
  const row = conn().prepare("SELECT json FROM candidates WHERE id = ?").get(id) as { json: string } | undefined;
  return row ? (JSON.parse(row.json) as Candidate) : null;
}

export function saveCandidate(c: Candidate) {
  conn().prepare("INSERT INTO candidates (id, json) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json").run(c.id, JSON.stringify(c));
}

export function insertCandidate(c: Omit<Candidate, "id">): Candidate {
  const n = Math.max(0, ...getCandidates().map((x) => Number(x.id.replace(/\D/g, "")) || 0)) + 1;
  const full = { ...c, id: `DET-${String(n).padStart(2, "0")}` } as Candidate;
  saveCandidate(full);
  return full;
}

import type { CalendarEvent, FeedKind, Feeds, SocialSeries, TrendSeries } from "../types";

/* Importers for the formats people can actually export today:
   search   → Google Trends "Interest over time" CSV (trends.google.com → ⤓ on the chart)
   calendar → any .ics file (Google Calendar, Outlook, sabha schedules, public-holiday feeds)
   social   → a CSV of date, hashtag, posts (from Meta Business Suite, a listening tool, or counted by hand) */

export type ImportResult = { ok: true; feeds: Feeds; summary: string } | { ok: false; error: string };

function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell.trim()); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell.trim()); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows.filter((r) => r.some((c) => c !== ""));
}

/** "2026-12-13", "13/12/2026", "Dec 13, 2026" or "2026-12-13 - 2026-12-19" (Trends week ranges) → ISO date. */
function isoDate(s: string): string | null {
  const t = s.trim().split(/\s+[-–]\s+/)[0];
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  m = t.match(/^(\d{4})-(\d{1,2})$/); // monthly Trends data
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-01`;
  const d = new Date(t);
  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

export function parseTrendsCsv(text: string): TrendSeries[] | string {
  const rows = csvRows(text);
  const h = rows.findIndex((r) => /^(week|day|month|time|date)$/i.test(r[0]) && r.length >= 2);
  if (h < 0) return "This doesn't look like a Google Trends export: no Week, Day, Month or Time column was found.";
  const header = rows[h];
  const series: TrendSeries[] = header.slice(1).map((col) => {
    const m = col.match(/^(.*?):\s*\((.*)\)\s*$/);
    return { query: (m ? m[1] : col).trim(), region: m ? m[2].trim() : "", points: [] };
  });
  for (const r of rows.slice(h + 1)) {
    const date = isoDate(r[0]);
    if (!date) continue;
    series.forEach((s, i) => {
      const raw = (r[i + 1] ?? "").replace("<1", "0");
      const v = Number(raw);
      if (raw !== "" && Number.isFinite(v)) s.points.push({ date, value: Math.max(0, Math.min(100, v)) });
    });
  }
  const good = series.filter((s) => s.query && s.points.length >= 3);
  return good.length ? good : "The file has a header but fewer than three dated rows of numbers.";
}

function icsDate(v: string): string | null {
  const m = v.match(/(\d{4})(\d{2})(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}
const unescapeIcs = (s: string) => s.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim();

export function parseIcs(text: string): CalendarEvent[] | string {
  if (!/BEGIN:VCALENDAR/i.test(text)) return "This doesn't look like a calendar file: it has no BEGIN:VCALENDAR line.";
  const lines = text.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "").split(/\r?\n/); // unfold continuation lines
  const events: CalendarEvent[] = [];
  let cur: Record<string, string> | null = null;
  for (const line of lines) {
    if (/^BEGIN:VEVENT/i.test(line)) cur = {};
    else if (/^END:VEVENT/i.test(line) && cur) {
      const start = icsDate(cur.DTSTART ?? "");
      if (start && cur.SUMMARY) {
        let end = icsDate(cur.DTEND ?? "") ?? start;
        // All-day events end the day after (DTEND is exclusive).
        if (cur.DTEND_ALLDAY && end > start) end = new Date(new Date(`${end}T00:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);
        events.push({
          id: (cur.UID || `${cur.SUMMARY}-${start}`).slice(0, 120), title: unescapeIcs(cur.SUMMARY), start, end: end < start ? start : end,
          place: unescapeIcs(cur.LOCATION ?? ""), category: unescapeIcs((cur.CATEGORIES ?? "").split(",")[0] ?? ""),
        });
      }
      cur = null;
    } else if (cur) {
      const i = line.indexOf(":");
      if (i < 0) continue;
      const [name, ...params] = line.slice(0, i).split(";");
      const key = name.toUpperCase();
      cur[key] = line.slice(i + 1);
      if (key === "DTEND" && (params.some((p) => /VALUE=DATE$/i.test(p)) || /^\d{8}$/.test(line.slice(i + 1)))) cur.DTEND_ALLDAY = "1";
    }
  }
  return events.length ? events : "The calendar file has no events with a title and a start date.";
}

export function parseSocialCsv(text: string): SocialSeries[] | string {
  const rows = csvRows(text);
  if (!rows.length) return "The file is empty.";
  const head = rows[0].map((c) => c.toLowerCase());
  const col = (...names: string[]) => head.findIndex((c) => names.includes(c));
  const d = col("date", "day"), t = col("hashtag", "tag", "keyword"), n = col("posts", "count", "mentions", "volume"), p = col("platform", "network");
  if (d < 0 || t < 0 || n < 0) return "The social CSV needs columns named date, hashtag and posts (platform is optional).";
  const by = new Map<string, SocialSeries>();
  for (const r of rows.slice(1)) {
    const date = isoDate(r[d] ?? "");
    const tag = (r[t] ?? "").trim();
    const posts = Number((r[n] ?? "").replace(/,/g, ""));
    if (!date || !tag || !Number.isFinite(posts)) continue;
    const name = tag.startsWith("#") ? tag : `#${tag}`;
    const platform = p >= 0 ? (r[p] ?? "").trim() : "";
    const s = by.get(name.toLowerCase()) ?? { tag: name, platform, points: [] };
    const same = s.points.find((x) => x.date === date);
    if (same) same.posts += posts; else s.points.push({ date, posts });
    by.set(name.toLowerCase(), s);
  }
  const out = [...by.values()].filter((s) => s.points.length >= 7);
  return out.length ? out : "No hashtag has at least 7 days of counts, which detection needs to tell a surge from normal.";
}

/** Add an import to the feeds: series with the same name are replaced, others are kept. */
export function importFeed(feeds: Feeds, kind: FeedKind, text: string, fileName: string): ImportResult {
  if (text.length > 5_000_000) return { ok: false, error: "The file is over 5 MB." };
  const when = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  const source = `${fileName || "pasted data"}, imported ${when}`;
  const next: Feeds = { ...feeds, sources: { ...feeds.sources } };
  if (kind === "search") {
    const r = parseTrendsCsv(text);
    if (typeof r === "string") return { ok: false, error: r };
    const names = new Set(r.map((s) => s.query.toLowerCase()));
    next.search = [...feeds.search.filter((s) => !names.has(s.query.toLowerCase())), ...r];
    next.sources.search = mergeSource(feeds.sources.search, source);
    return { ok: true, feeds: next, summary: `${r.length} search ${r.length === 1 ? "query" : "queries"} imported: ${r.map((s) => s.query).join(", ")}.` };
  }
  if (kind === "calendar") {
    const r = parseIcs(text);
    if (typeof r === "string") return { ok: false, error: r };
    const ids = new Set(r.map((e) => e.id));
    next.calendar = [...feeds.calendar.filter((e) => !ids.has(e.id)), ...r];
    next.sources.calendar = mergeSource(feeds.sources.calendar, source);
    return { ok: true, feeds: next, summary: `${r.length} calendar ${r.length === 1 ? "event" : "events"} imported.` };
  }
  const r = parseSocialCsv(text);
  if (typeof r === "string") return { ok: false, error: r };
  const tags = new Set(r.map((s) => s.tag.toLowerCase()));
  next.social = [...feeds.social.filter((s) => !tags.has(s.tag.toLowerCase())), ...r];
  next.sources.social = mergeSource(feeds.sources.social, source);
  return { ok: true, feeds: next, summary: `${r.length} ${r.length === 1 ? "hashtag" : "hashtags"} imported: ${r.map((s) => s.tag).join(", ")}.` };
}

const mergeSource = (old: string, add: string) => (old && !old.startsWith("Sample") ? `${old}; ${add}` : old ? `${old} + ${add}` : add);

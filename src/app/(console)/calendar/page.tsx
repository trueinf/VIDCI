import Link from "next/link";
import { ideasFor } from "@/lib/creator";
import { getCreators, getLatestScripts, getMoments, getPosts } from "@/lib/db";
import { geoFromPlace, geoOf, placeKey, placeLine, placeName, placeShort } from "@/lib/geo";
import { addDays, asOf, daysBetween, short, windowOf } from "@/lib/radar/detect";
import { getFeeds } from "@/lib/radar/store";
import type { Geo, Moment } from "@/lib/types";
import { bestDays, plannedDate } from "@/lib/viewer";

/** One colour per place, in order of how many moments it has. */
const PALETTE = ["var(--acc)", "var(--gold)", "var(--ok)", "#3D5A80", "var(--warn)", "#6B4E8A"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

type Item = { m: Moment; start: string; end: string; peak: string; geo: Geo; key: string };
type Place = { key: string; geo: Geo; count: number; color: string };
/** A post on the calendar: posted, scripted (with its post-by date) or an idea the creator said yes to. */
type Plan = { date: string; title: string; creatorId: string; creator: string; stage: "Posted" | "Scripted" | "Said yes"; momentId: string };

const monthStart = (d: string) => `${d.slice(0, 7)}-01`;
const nextMonth = (d: string) => addDays(`${d.slice(0, 7)}-28`, 4).slice(0, 7) + "-01";
const weekday = (d: string) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
const hrefOf = (m: Moment) => (m.status === "approved" ? `/run?moment=${m.id}` : `/moments#${m.id}`);

export default async function Calendar({ searchParams }: { searchParams: Promise<{ place?: string; creator?: string; day?: string }> }) {
  const { place: wanted, creator: wantedCreator, day: wantedDay } = await searchParams;
  const today = asOf();
  const creators = getCreators();
  const who = creators.find((c) => c.id === wantedCreator);

  // Every moment with readable dates, on real calendar days.
  const all: Item[] = getMoments().flatMap((m) => {
    const win = windowOf(m.win, today);
    const peak = windowOf(m.peak, today)?.[0];
    if (!win) return [];
    const geo = geoOf(m);
    return [{ m, start: win[0], end: win[1], peak: peak && peak >= win[0] && peak <= win[1] ? peak : win[0], geo, key: placeKey(geo) }];
  });

  // The places, busiest first, each with its own colour.
  const byKey = new Map<string, Place>();
  for (const it of all) {
    const p = byKey.get(it.key);
    if (p) p.count++;
    else byKey.set(it.key, { key: it.key, geo: { ...it.geo, area: undefined }, count: 1, color: "" });
  }
  const places = [...byKey.values()].sort((a, b) => b.count - a.count || placeName(a.geo).localeCompare(placeName(b.geo)));
  places.forEach((p, i) => (p.color = PALETTE[i % PALETTE.length]));
  const colorOf = (key: string) => byKey.get(key)?.color ?? "var(--mut)";

  const current = places.find((p) => p.key === wanted);
  const items = (current ? all.filter((it) => it.key === current.key) : all).sort((a, b) => a.start.localeCompare(b.start) || a.peak.localeCompare(b.peak));
  const inView = new Set(items.map((it) => it.m.id));
  /** Links keep the other filters: place, creator and the open day. */
  const qs = (over: { place?: string | null; creator?: string | null; day?: string | null }) => {
    const v = { place: current?.key ?? null, creator: who?.id ?? null, day: wantedDay ?? null, ...over };
    const q = Object.entries(v).filter(([, x]) => x).map(([k, x]) => `${k}=${encodeURIComponent(x as string)}`).join("&");
    return `/calendar${q ? `?${q}` : ""}`;
  };

  // What each creator has planned: posts, scripts with their post-by day, and ideas they said yes to.
  const plans: Plan[] = [];
  const momentOf = new Map(all.map((it) => [it.m.id, it.m]));
  const nameOf = (id: string) => creators.find((c) => c.id === id)?.name ?? id;
  const posted = new Set<number>();
  for (const p of getPosts()) {
    if (p.source !== "vidci" || !p.momentId) continue;
    if (p.ideaId) posted.add(p.ideaId);
    plans.push({ date: p.postedAt.slice(0, 10), title: p.title, creatorId: p.creatorId, creator: nameOf(p.creatorId), stage: "Posted", momentId: p.momentId });
  }
  const scripted = new Set<number>();
  for (const sc of getLatestScripts()) {
    scripted.add(sc.ideaId);
    const m = momentOf.get(sc.momentId);
    if (!m || posted.has(sc.ideaId)) continue;
    plans.push({ date: plannedDate(m, sc, today), title: sc.title, creatorId: sc.creatorId, creator: nameOf(sc.creatorId), stage: "Scripted", momentId: sc.momentId });
  }
  for (const c of creators) {
    for (const mi of ideasFor(c.id)) {
      for (const i of mi.ideas) {
        if (i.vote !== "yes" || scripted.has(i.id) || posted.has(i.id)) continue;
        plans.push({ date: plannedDate(mi.moment, null, today), title: i.title, creatorId: c.id, creator: c.name, stage: "Said yes", momentId: mi.moment.id });
      }
    }
  }
  const shownPlans = plans.filter((p) => inView.has(p.momentId) && (!who || p.creatorId === who.id));

  // Events from the calendar feed (the Radar's input), in the same places.
  const events = getFeeds().calendar
    .map((e) => ({ ...e, key: placeKey(geoFromPlace(e.place)), title: e.title.replace(/\s*\((sample|approx)[^)]*\)/i, "") }))
    // A city also shows the events that cover its whole state (Pongal across Tamil Nadu).
    .filter((e) => !current || e.key === current.key || (!!current.geo.city && e.key === placeKey({ region: current.geo.region, country: current.geo.country })));

  if (all.length === 0) {
    return (
      <>
        <Head />
        <div className="card"><p style={{ margin: 0 }}>No moments have readable dates yet.</p></div>
      </>
    );
  }

  // The span shown: whole months from the first window to the last.
  const first = monthStart(all.reduce((a, it) => (it.start < a ? it.start : a), all[0].start));
  const lastEnd = all.reduce((a, it) => (it.end > a ? it.end : a), all[0].end);
  const after = nextMonth(lastEnd);
  const span = daysBetween(first, after);
  const at = (d: string) => `${(Math.min(Math.max(daysBetween(first, d), 0), span) / span) * 100}%`;
  const months: string[] = [];
  for (let d = first; d < after; d = nextMonth(d)) months.push(d);

  const live = items.filter((it) => it.start <= today && today <= it.end);
  const day = wantedDay && /^\d{4}-\d{2}-\d{2}$/.test(wantedDay) ? wantedDay : today;
  const dayRunning = items.filter((it) => it.start <= day && day <= it.end);
  const dayPlans = shownPlans.filter((p) => p.date === day);
  const dayEvents = events.filter((e) => e.start <= day && day <= e.end);
  /** What a running moment means for posting on a given day. */
  const dayNote = (it: Item) => {
    const [b1, b2] = bestDays(it.m, today);
    if (it.peak === day) return "Peak today";
    if (day >= b1 && day <= b2) return "Best day to post";
    const n = daysBetween(day, it.peak);
    return n > 0 ? `Peak in ${n} day${n === 1 ? "" : "s"}` : `Peaked ${-n} day${n === -1 ? "" : "s"} ago`;
  };
  const soon = items.filter((it) => it.peak >= today && daysBetween(today, it.peak) <= 30);
  const showToday = today >= first && today < after;

  return (
    <>
      <Head />

      <nav className="cal-places" aria-label="Places">
        <Link href={qs({ place: null })} className={`vb${current ? "" : " on"}`}>All places · {all.length}</Link>
        {places.map((p) => (
          <Link key={p.key} href={qs({ place: p.key })} className={`vb${current?.key === p.key ? " on" : ""}`}>
            <span className="cal-dot" style={{ background: p.color }} aria-hidden />
            {placeName(p.geo)} · {p.count}
          </Link>
        ))}
      </nav>
      <nav className="cal-places" aria-label="Creators">
        <Link href={qs({ creator: null })} className={`pill${who ? "" : " acc"}`} style={{ textDecoration: "none" }}>All creators</Link>
        {creators.map((c) => (
          <Link key={c.id} href={qs({ creator: c.id })} className={`pill${who?.id === c.id ? " acc" : ""}`} style={{ textDecoration: "none" }}>{c.name} only</Link>
        ))}
      </nav>

      <section className="stats">
        <div className="stat"><div className="l">Places followed</div><div className="v">{current ? 1 : places.length}</div><div className="n">{current ? placeLine(current.geo) : places.map((p) => placeName(p.geo)).join(", ")}</div></div>
        <div className="stat"><div className="l">Moments</div><div className="v">{items.length}</div><div className="n">{items.filter((it) => it.m.status !== "approved").length} waiting for approval</div></div>
        <div className="stat"><div className="l">Running today</div><div className="v">{live.length}</div><div className="n">{short(today)}</div></div>
        <div className="stat"><div className="l">Peaks in the next 30 days</div><div className="v">{soon.length}</div><div className="n">{soon.slice(0, 3).map((it) => short(it.peak)).join(", ") || "None"}</div></div>
        <div className="stat"><div className="l">Posts planned</div><div className="v">{shownPlans.filter((p) => p.stage !== "Posted" && p.date >= today).length}</div><div className="n">{who ? who.name : "all creators"}, from today on</div></div>
      </section>

      {/* Season at a glance: each moment's window as a bar, its peak as a dot, grouped by place. */}
      <section className="card" aria-labelledby="glance">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 id="glance" className="serif" style={{ margin: 0, fontSize: 28 }}>Season at a glance</h2>
          <span className="foot">Bar: when the moment runs. Dot: its peak.{showToday ? " Line: today." : ""}</span>
        </div>
        <div className="cal-tl">
          <div className="cal-tl-row cal-tl-axis" aria-hidden>
            <div />
            <div className="cal-track">
              {months.map((d) => (
                <span key={d} className="cal-tick" style={{ left: at(d) }}>{MONTHS[Number(d.slice(5, 7)) - 1].slice(0, 3)}{d.slice(5, 7) === "01" ? ` ${d.slice(0, 4)}` : ""}</span>
              ))}
            </div>
          </div>
          {(current ? [current] : places).map((p) => {
            const rows = items.filter((it) => it.key === p.key);
            return (
              <div key={p.key} className="cal-tl-group">
                <div className="cal-tl-place"><span className="cal-dot" style={{ background: p.color }} aria-hidden /> {placeLine(p.geo)} <span className="foot">· {rows.length} moment{rows.length === 1 ? "" : "s"}</span></div>
                {rows.map((it) => (
                  <div key={it.m.id} className="cal-tl-row">
                    <Link href={hrefOf(it.m)} className="cal-tl-name">
                      <span className="foot">{it.m.id}{it.geo.area ? ` · ${it.geo.area}` : ""}</span>
                      <span>{it.m.name}</span>
                    </Link>
                    <div className="cal-track">
                      {months.map((d) => <span key={d} className="cal-grid-line" style={{ left: at(d) }} aria-hidden />)}
                      <span
                        className={`cal-bar${it.m.status === "approved" ? "" : " pending"}`}
                        style={{ left: at(it.start), width: `calc(${at(addDays(it.end, 1))} - ${at(it.start)})`, color: p.color }}
                        title={`${it.m.name}: ${it.m.win}, peak ${it.m.peak}${it.m.status === "approved" ? "" : " (waiting for approval)"}`}
                      />
                      <span className="cal-peak" style={{ left: `calc(${at(it.peak)} + ${(100 / span) / 2}%)`, background: p.color }} title={`Peak ${it.m.peak}`} />
                      {showToday && <span className="cal-today" style={{ left: at(today) }} aria-hidden />}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </section>

      {/* Month by month beside the open day: peaks, planned posts and the calendar feed's events. */}
      <div className="cal-split">
      <div className="cal-months">
      {months.map((m0) => {
        const days: Array<string | null> = Array(weekday(m0)).fill(null);
        for (let d = m0; d < nextMonth(m0); d = addDays(d, 1)) days.push(d);
        return (
          <section key={m0} className="card" aria-label={`${MONTHS[Number(m0.slice(5, 7)) - 1]} ${m0.slice(0, 4)}`}>
            <h2 className="serif" style={{ margin: 0, fontSize: 28 }}>{MONTHS[Number(m0.slice(5, 7)) - 1]} {m0.slice(0, 4)}</h2>
            <div className="cal-month">
              {WEEKDAYS.map((w) => <div key={w} className="cal-wd" aria-hidden>{w}</div>)}
              {days.map((d, i) => {
                if (!d) return <div key={`pad-${i}`} className="cal-day pad" aria-hidden />;
                const peaks = items.filter((it) => it.peak === d);
                const running = items.filter((it) => it.start <= d && d <= it.end);
                const evs = events.filter((e) => e.start === d || (e.start < d && d <= e.end && d === m0));
                const ps = shownPlans.filter((p) => p.date === d);
                const quiet = peaks.length === 0 && evs.length === 0 && ps.length === 0;
                return (
                  <div key={d} className={`cal-day${d === today ? " today" : ""}${d === day ? " open" : ""}${quiet ? " quiet" : ""}`}>
                    <div className="cal-num">
                      <Link href={`${qs({ day: d })}#day`} className="cal-dlink" aria-label={`Open ${short(d)}`}><span className="cal-wdn">{WEEKDAYS[weekday(d)]} </span>{Number(d.slice(8, 10))}</Link>
                      {running.length > 0 && (
                        <span className="cal-run" title={running.map((it) => it.m.name).join("\n")}>{running.length} running</span>
                      )}
                    </div>
                    {peaks.map((it) => (
                      <Link key={it.m.id} href={hrefOf(it.m)} className={`cal-pk${it.m.status === "approved" ? "" : " pending"}`} style={{ borderColor: colorOf(it.key) }} title={`${it.m.name} · ${placeShort(it.geo)} · ${it.m.win}`}>
                        <span className="cal-dot" style={{ background: colorOf(it.key) }} aria-hidden />
                        {it.m.name}
                      </Link>
                    ))}
                    {ps.slice(0, 3).map((p) => (
                      <div key={`${p.creatorId}-${p.title}`} className={`cal-plan s-${p.stage === "Posted" ? "posted" : p.stage === "Scripted" ? "scripted" : "yes"}`} title={`${p.creator} · ${p.stage}`}>
                        <span className="cal-av" aria-hidden>{p.creator[0]}</span>{p.title}
                      </div>
                    ))}
                    {ps.length > 3 && <Link href={`${qs({ day: d })}#day`} className="cal-ev">+{ps.length - 3} more</Link>}
                    {evs.map((e) => (
                      <div key={e.id} className="cal-ev" title={`${e.category || "Event"} · ${e.place || ""}`}>◇ {e.title}</div>
                    ))}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
      </div>

      <aside id="day" className="card cal-dayp" aria-label={`The day: ${short(day)}`}>
        <div>
          <div className="ct">{WEEKDAYS[weekday(day)]}{day === today ? " · today" : ""}</div>
          <h2 className="serif" style={{ margin: 0, fontSize: 30 }}>{short(day)}</h2>
        </div>
        <div className="ct">Moments running · {dayRunning.length}</div>
        {dayRunning.length === 0 ? <p className="sub" style={{ margin: 0 }}>None.</p> : dayRunning.map((it) => (
          <Link key={it.m.id} href={hrefOf(it.m)} className="cal-dp-row">
            <span><b>{it.m.name}</b><span className="foot">{it.m.win}{it.m.status !== "approved" ? " · waiting for approval" : ""}</span></span>
            <span className={`pill ${dayNote(it) === "Best day to post" ? "ok" : dayNote(it) === "Peak today" ? "acc" : ""}`}>{dayNote(it)}</span>
          </Link>
        ))}
        <div className="ct">Posts planned · {dayPlans.length}</div>
        {dayPlans.length === 0 ? <p className="sub" style={{ margin: 0 }}>{who ? `Nothing from ${who.name} on this day.` : "Nothing on this day."}</p> : dayPlans.map((p) => (
          <div key={`${p.creatorId}-${p.title}`} className="cal-dp-row">
            <span><b>{p.title}</b><span className="foot">{p.creator}</span></span>
            <span className={`pill ${p.stage === "Posted" ? "ok" : p.stage === "Scripted" ? "acc" : "gold"}`}>{p.stage}</span>
          </div>
        ))}
        {dayEvents.length > 0 && (
          <>
            <div className="ct">In the calendar feed</div>
            {dayEvents.map((e) => <div key={e.id} className="cal-ev">◇ {e.title}{e.place ? ` · ${e.place}` : ""}</div>)}
          </>
        )}
      </aside>
      </div>

      <p className="foot">
        ● The peak of a moment, coloured by place. A letter is a creator's post: posted, scripted (on its post-by day) or
        an idea they said yes to (two days before the peak, the best time to post). ◇ An event from the calendar feed the Radar reads (sample data).
        “Running” counts the moments whose window covers that day. Places come from each moment: the seed, the scout who
        raised it, or the calendar event the Radar found it in.
      </p>
    </>
  );
}

function Head() {
  return (
    <header className="vh">
      <div>
        <div className="eyebrow">Discover</div>
        <h1>Calendar</h1>
        <p className="sub">Every moment of the season on one calendar, with the best days to post and what each creator has planned. Pick a place or a creator to narrow it; pick a day to see what it holds.</p>
      </div>
    </header>
  );
}

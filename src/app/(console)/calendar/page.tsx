import Link from "next/link";
import { getMoments } from "@/lib/db";
import { geoFromPlace, geoOf, placeKey, placeLine, placeName, placeShort } from "@/lib/geo";
import { addDays, asOf, daysBetween, short, windowOf } from "@/lib/radar/detect";
import { getFeeds } from "@/lib/radar/store";
import type { Geo, Moment } from "@/lib/types";

/** One colour per place, in order of how many moments it has. */
const PALETTE = ["var(--acc)", "var(--gold)", "var(--ok)", "#3D5A80", "var(--warn)", "#6B4E8A"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

type Item = { m: Moment; start: string; end: string; peak: string; geo: Geo; key: string };
type Place = { key: string; geo: Geo; count: number; color: string };

const monthStart = (d: string) => `${d.slice(0, 7)}-01`;
const nextMonth = (d: string) => addDays(`${d.slice(0, 7)}-28`, 4).slice(0, 7) + "-01";
const weekday = (d: string) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
const hrefOf = (m: Moment) => (m.status === "approved" ? `/run?moment=${m.id}` : `/moments#${m.id}`);

export default async function Calendar({ searchParams }: { searchParams: Promise<{ place?: string }> }) {
  const { place: wanted } = await searchParams;
  const today = asOf();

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
  const soon = items.filter((it) => it.peak >= today && daysBetween(today, it.peak) <= 30);
  const showToday = today >= first && today < after;

  return (
    <>
      <Head />

      <nav className="cal-places" aria-label="Places">
        <Link href="/calendar" className={`vb${current ? "" : " on"}`}>All places · {all.length}</Link>
        {places.map((p) => (
          <Link key={p.key} href={`/calendar?place=${p.key}`} className={`vb${current?.key === p.key ? " on" : ""}`}>
            <span className="cal-dot" style={{ background: p.color }} aria-hidden />
            {placeName(p.geo)} · {p.count}
          </Link>
        ))}
      </nav>

      <section className="stats">
        <div className="stat"><div className="l">Places followed</div><div className="v">{current ? 1 : places.length}</div><div className="n">{current ? placeLine(current.geo) : places.map((p) => placeName(p.geo)).join(", ")}</div></div>
        <div className="stat"><div className="l">Moments</div><div className="v">{items.length}</div><div className="n">{items.filter((it) => it.m.status !== "approved").length} waiting for approval</div></div>
        <div className="stat"><div className="l">Running today</div><div className="v">{live.length}</div><div className="n">{short(today)}</div></div>
        <div className="stat"><div className="l">Peaks in the next 30 days</div><div className="v">{soon.length}</div><div className="n">{soon.slice(0, 3).map((it) => short(it.peak)).join(", ") || "None"}</div></div>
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

      {/* Month by month: peaks on their day, with the calendar feed's events and how many moments are running. */}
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
                const quiet = peaks.length === 0 && evs.length === 0;
                return (
                  <div key={d} className={`cal-day${d === today ? " today" : ""}${quiet ? " quiet" : ""}`}>
                    <div className="cal-num">
                      <span><span className="cal-wdn">{WEEKDAYS[weekday(d)]} </span>{Number(d.slice(8, 10))}</span>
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

      <p className="foot">
        ● The peak of a moment, coloured by place. ◇ An event from the calendar feed the Radar reads (sample data).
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
        <p className="sub">Every moment VidCi follows, on the days it runs and in the place it happens. Pick a place to see only its moments.</p>
      </div>
    </header>
  );
}

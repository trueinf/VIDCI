import type { Metadata } from "next";
import Link from "next/link";
import { ThemeToggle } from "@/components/theme";
import { AskBox } from "@/components/viewer";
import { getCreators } from "@/lib/db";
import { placeLine } from "@/lib/geo";
import { asOf, short } from "@/lib/radar/detect";
import { answers, stageLabel, upcomingIdeas, viewerPlaces, viewerQuestions, whatsOn, type Answer } from "@/lib/viewer";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "VidCi · answers from local creators" };

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dayName = (d: string) => `${WEEKDAY[new Date(`${d}T00:00:00Z`).getUTCDay()]} ${short(d)}`;
const STAGE_PILL: Record<Answer["stage"], string> = { posted: "ok", scripted: "acc", planned: "gold", idea: "" };

export default async function Watch({ searchParams }: { searchParams: Promise<{ place?: string }> }) {
  const { place: wanted } = await searchParams;
  const places = viewerPlaces();
  const place = places.find((p) => p.key === wanted) ?? places[0];
  const today = asOf();

  if (!place) {
    return (
      <main className="w">
        <Top places={[]} current="" />
        <p className="card">Nothing is on yet. Moments appear here once the VidCi team approves them.</p>
      </main>
    );
  }

  const all = answers(place.key);
  // One answer per question, and the featured one is what has gone furthest.
  const seen = new Set<string>();
  const list = all.filter((a) => !seen.has(a.question) && seen.add(a.question));
  const coming = upcomingIdeas(place.key, 8, new Set(list.map((a) => a.idea.id)));
  const featured = list.find((a) => a.stage === "posted") ?? list.find((a) => a.stage !== "idea" && !a.soon) ?? list.find((a) => !a.soon) ?? list[0];
  const rest = list.filter((a) => a !== featured);
  const waiting = viewerQuestions().filter((q) => q.place === place.key).slice(0, 6);
  const on = whatsOn(place.key);
  const creatorIds = [...new Set([...list, ...coming].map((a) => a.creator.id))];
  const creators = getCreators().filter((c) => creatorIds.includes(c.id));

  return (
    <main className="w">
      <Top places={places} current={place.key} />
      <p className="foot">What a viewer in {placeLine(place.geo)} sees on {dayName(today)}. A prototype: each answer is a planned or posted video; no video plays here.</p>

      <AskBox place={place.key} placeName={place.name} />

      {featured && (
        <section className="w-feature" aria-label="Featured">
          <div className="row" style={{ gap: 8 }}>
            <span className={`pill ${STAGE_PILL[featured.stage]}`}>{stageLabel(featured, today)}</span>
            <span className="foot">{featured.moment.name}</span>
          </div>
          <h1 className="serif">{featured.idea.title}</h1>
          <p>{featured.idea.angle}</p>
          <div className="w-by">
            <span className="w-av" aria-hidden>{featured.creator.name[0]}</span>
            <span><b>{featured.creator.name}</b> {featured.creator.handle}</span>
          </div>
          <p className="foot">Answers: “{featured.question}”</p>
        </section>
      )}

      <section className="w-sec" aria-labelledby="asking">
        <h2 id="asking" className="serif">Answers to what {place.name} is asking</h2>
        <p className="sub" style={{ margin: 0 }}>Each video answers one real question, from the local creator best placed to answer it.</p>
        {rest.length === 0 ? (
          <p className="card" style={{ margin: 0 }}>No answers yet: the creators here haven't had their ideas for this season. Ask a question and it goes straight to them.</p>
        ) : (
          <div className="w-grid">
            {rest.slice(0, 12).map((a) => (
              <article key={`${a.moment.id}-${a.question}`} className="w-card">
                <span className="w-q">“{a.question}”</span>
                <b className="serif">{a.idea.title}</b>
                <span className="foot">{a.creator.name} · {a.geo.area ?? a.audience}</span>
                <span className={`pill ${STAGE_PILL[a.stage]}`} style={{ alignSelf: "flex-start" }}>{stageLabel(a, today)}</span>
              </article>
            ))}
          </div>
        )}
      </section>

      {coming.length > 0 && (
        <section className="w-sec" aria-labelledby="coming">
          <h2 id="coming" className="serif">Coming up from creators near you</h2>
          <div className="w-grid">
            {coming.map((u) => (
              <article key={`${u.moment.id}-${u.creator.id}`} className="w-card">
                <span className="foot">{u.moment.name}</span>
                <b className="serif">{u.idea.title}</b>
                <span className="foot">{u.creator.name} · {u.soon ? "coming soon" : `planned for ${short(u.date)}`}</span>
              </article>
            ))}
          </div>
        </section>
      )}

      {waiting.length > 0 && (
        <section className="w-sec" aria-labelledby="waiting">
          <h2 id="waiting" className="serif">Asked here, coming next</h2>
          <p className="sub" style={{ margin: 0 }}>Questions viewers asked that no video answers yet. Each one went to the creator best placed to answer it.</p>
          <ul className="w-list">
            {waiting.map((q) => {
              const who = getCreators().find((c) => c.id === q.creatorId);
              return (
                <li key={q.id}>
                  <span>“{q.text}”</span>
                  <span className="foot">{q.count > 1 ? `${q.count} people asked · ` : ""}{who ? `with ${who.name}` : "with a creator nearby"}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="w-two">
        <section className="w-sec" aria-labelledby="on">
          <h2 id="on" className="serif">What's on</h2>
          {on.length === 0 ? <p className="sub">Nothing in the next few weeks.</p> : (
            <ul className="w-on">
              {on.slice(0, 10).map((e) => (
                <li key={`${e.date}-${e.title}`}>
                  <span className="w-day">{dayName(e.date)}</span>
                  <span><b>{e.title}</b><span className="foot">{e.detail}</span></span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="w-sec" aria-labelledby="near">
          <h2 id="near" className="serif">Creators near you</h2>
          <ul className="w-on">
            {creators.map((c) => (
              <li key={c.id}>
                <span className="w-av" aria-hidden>{c.name[0]}</span>
                <span><b>{c.name}</b><span className="foot">{c.thesis}</span></span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <p className="foot" style={{ textAlign: "center" }}>Made by local creators. Filmed with permission. Every claim is checked before it is shown.</p>
    </main>
  );
}

function Top({ places, current }: { places: Array<{ key: string; name: string; count: number }>; current: string }) {
  return (
    <header className="w-top">
      <Link href="/" className="brand" style={{ textDecoration: "none", color: "var(--ink)" }}>VidCi</Link>
      <nav className="row" aria-label="Places" style={{ gap: 6 }}>
        {places.map((p) => (
          <Link key={p.key} href={`/watch?place=${p.key}`} className={`vb${p.key === current ? " on" : ""}`} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
            {p.name}
          </Link>
        ))}
      </nav>
      <div className="row" style={{ gap: 6, marginLeft: "auto" }}>
        <ThemeToggle className="vb" />
        <Link href="/today" className="vb" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>Back to studio</Link>
      </div>
    </header>
  );
}

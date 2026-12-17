import Link from "next/link";
import { ThemeToggle } from "@/components/theme";
import { getMoments, getNotes, getRuns, getScouts, getSignals } from "@/lib/db";
import { geoOf, placeName } from "@/lib/geo";
import { answers, stageLabel, viewerPlaces } from "@/lib/viewer";

export const dynamic = "force-dynamic";

/** Crowded ideas everyone makes from search data alone, next to what VidCi gave one creator (the MVP's example). */
const DATA_ALONE = [
  ["Jailer 2 BGM on violin", "Hundreds of covers already out, more every hour."],
  ["Every Jailer 2 song on violin in 60 seconds", "Same search terms every channel is chasing."],
  ["Jailer 2 on Prime: is it worth a rewatch?", "Review topic, nothing only Vikram can film."],
];
const WITH_VIDCI = [
  ["The Jailer 2 hook, played as a kriti", "Vikram plays his own violin version of the film's main hook, then slides into the Carnatic phrase it sits closest to."],
  ["Comment the Jailer 2 song, I'll find its raga", "Viewers name a song from the soundtrack; Vikram answers each with a short violin reply and the verified raga."],
  ["The Jailer 2 theme goes Carnatic: 6 days with a nadaswaram troupe", "A short daily series from the troupe's first rehearsal by the temple tank to the 6 Dec procession, with Vikram learning their arrangement."],
];
const STEPS = [
  ["Know what's coming", "A calendar of the moments that matter in the creator's world: festival days, openings, releases, rushes. Each one says what to avoid."],
  ["Find the real questions", "For every moment we list what people are actually asking, and how well it is already answered. The gaps are where the views are."],
  ["Match the right creator", "Each question goes to the one creator who can answer it best, in their own style. Two creators never get the same video."],
  ["Check every idea", "Ideas that break a creator's limits, a safety rule or someone's rights are dropped, and the reason is written down."],
  ["Learn from what happens", "Each post is compared with the creator's own usual, not anyone else's. What worked shapes the next round."],
];
const GENRES = ["Carnatic music season", "Travel", "Consumer tech", "Education", "Real estate", "Consumer and shopping"];

export default function Landing() {
  const moments = getMoments();
  const runs = getRuns().filter((r) => r.status === "done" && r.metrics);
  const written = runs.reduce((n, r) => n + (r.metrics?.written ?? 0), 0);
  const kept = runs.reduce((n, r) => n + (r.metrics?.kept ?? 0), 0);
  const shared = kept ? Math.round(runs.reduce((n, r) => n + ((r.metrics?.sharedAfterLedger ?? 0) * (r.metrics?.kept ?? 0)) / 100, 0) / kept * 100) : null;
  const breaches = runs.reduce((n, r) => n + (r.metrics?.breaches ?? 0), 0);
  const city = viewerPlaces()[0]?.name ?? "Chennai";
  const list = answers();
  const hero = list.find((a) => a.creator.id === "CR-09" && a.moment.id === "MOM-11") ?? list[0];
  const scoutNote = getNotes().find((n) => n.id === "S-01") ?? getNotes()[0];
  const shown = new Set<string>();
  const viewerCards = list.filter((a) => !shown.has(a.question) && shown.add(a.question)).slice(0, 4);
  const places = [...new Set(moments.map((m) => placeName(geoOf(m))))];

  return (
    <div className="l">
      <header className="l-top">
        <Link href="/" className="brand" style={{ textDecoration: "none", color: "var(--ink)" }}>VidCi</Link>
        <nav aria-label="Sections">
          <a href="#how">How it works</a>
          <a href="#scout">The Scout</a>
          <a href="#viewers">For viewers</a>
          <a href="#pilot">Pilot</a>
        </nav>
        <div className="row" style={{ marginLeft: "auto", gap: 8 }}>
          <ThemeToggle className="vb" />
          <Link href="/today" className="btn">Open the studio</Link>
        </div>
      </header>

      <main>
        <section className="l-hero">
          <div>
            <h1>Ideas only <i>you</i> can film.</h1>
            <p className="l-lede">VidCi gives every creator ten video ideas that fit them and nobody else, timed to what is about to happen in their city.</p>
            <div className="row">
              <Link href="/today" className="btn">Open the studio</Link>
              <Link href="/watch" className="btn ghost">See what viewers see</Link>
            </div>
            <p className="foot" style={{ marginTop: 18 }}>Piloting now with the Chennai December Music Season{places.length > 1 ? `, in ${places.join(" and ")}` : ""}.</p>
          </div>
          <div aria-label="An example">
            {scoutNote && (
              <div className="l-voice">
                <q>{scoutNote.note.length > 150 ? `${scoutNote.note.slice(0, 150).replace(/\s\S*$/, "")}…` : scoutNote.note}</q>
                <p className="foot" style={{ marginTop: 8 }}>{scoutNote.who.split(" · ")[0]}, a local scout · {scoutNote.type.toLowerCase()}</p>
              </div>
            )}
            {hero ? (
              <article className="l-idea">
                <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div className="w-by">
                    <span className="w-av" aria-hidden>{hero.creator.name[0]}</span>
                    <span><b>For {hero.creator.name}</b><span className="foot" style={{ display: "block" }}>{hero.creator.tier} · {hero.creator.followers} followers</span></span>
                  </div>
                  <span className="l-score">{hero.idea.score}</span>
                </div>
                <b className="serif" style={{ fontSize: 24, lineHeight: 1.15, fontWeight: 400 }}>{hero.idea.title}</b>
                <dl>
                  <dt>Answers</dt><dd>“{hero.question}”</dd>
                  <dt>Why now</dt><dd>{hero.idea.whyNow}</dd>
                  <dt>Status</dt><dd>{stageLabel(hero)}</dd>
                </dl>
                <p className="foot" style={{ color: "var(--ok)" }}>✓ Safety rules ✓ Their limits ✓ Rights ✓ Nobody else has it</p>
              </article>
            ) : (
              <article className="l-idea">
                <b className="serif" style={{ fontSize: 24, fontWeight: 400 }}>The Jailer 2 theme goes Carnatic: 6 days with a nadaswaram troupe</b>
                <dl><dt>Answers</dt><dd>“Which raga is the theme in?”</dd><dt>Why now</dt><dd>The procession is on 6 Dec</dd></dl>
              </article>
            )}
          </div>
        </section>

        <section className="l-sec">
          <h2>Everyone reads the same search data, so everyone makes the same video.</h2>
          <div className="l-vs">
            <div className="l-col dull">
              <h3>Data alone</h3>
              {DATA_ALONE.map(([t, w]) => <div key={t}><b>{t}</b><span className="foot">{w}</span></div>)}
              <span className="pill bad" style={{ alignSelf: "flex-start" }}>Lost in the crowd</span>
            </div>
            <div className="l-col vid">
              <h3>With VidCi</h3>
              {WITH_VIDCI.map(([t, w]) => <div key={t}><b>{t}</b><span className="foot">{w}</span></div>)}
              <span className="pill ok" style={{ alignSelf: "flex-start" }}>First to the story</span>
            </div>
          </div>
        </section>

        <section id="how" className="l-sec">
          <h2>How it works</h2>
          <ol className="l-steps" style={{ padding: 0, margin: 0 }}>
            {STEPS.map(([t, p], i) => (
              <li key={t}><span className="n">{i + 1}</span><h3>{t}</h3><p>{p}</p></li>
            ))}
          </ol>
          <p className="l-p">The numbers decide which idea goes to whom. The writing model only explains the idea in the creator's voice.</p>
        </section>

        <section id="scout" className="l-sec">
          <h2>Search data shows what people already ask. A Scout tells us what is about to happen.</h2>
          <p className="l-p">Scouts are local people who send in what they see and hear on the street, often by a quick voice note in their own language. A person on our team checks each note before anyone acts on it. Then it goes to the one creator best placed to film it, days before anyone else has the story.</p>
          <p className="l-p">After the event we see whether the Scout was right. Scouts who are right more often are trusted more and asked first next time. One wrong tip is not held against them.</p>
          <div className="l-ladder" aria-label="How a note becomes a fact">
            <div><b>Unconfirmed</b><span className="foot">One scout's note. Interesting, not yet relied on.</span></div>
            <div><b>Likely</b><span className="foot">Another scout heard the same, or there is a photo or post.</span></div>
            <div><b>Confirmed</b><span className="foot">The creator saw it with their own eyes. Now the story runs.</span></div>
          </div>
          <p className="l-p"><b>Ground rules.</b> Scouts declare any link to a venue or event. Crowd safety, rights and respect for artists and fans come first.</p>
          <Link href="/scout" className="btn ghost" style={{ alignSelf: "flex-start" }}>See the Scout at work</Link>
        </section>

        <section id="viewers" className="l-sec">
          <h2>For viewers, every video answers a real question.</h2>
          <p className="l-p">People don't browse a feed of trends. They ask what they want to know, and find the local creator who answered it. If nobody has answered it yet, the question goes back to creators nearby. Tomorrow's video starts with today's question.</p>
          {viewerCards.length > 0 && (
            <div className="w-grid">
              {viewerCards.map((a) => (
                <div key={a.question} className="w-card">
                  <span className="w-q">“{a.question}”</span>
                  <b className="serif">{a.idea.title}</b>
                  <span className="foot">{a.creator.name} · {placeName(a.geo)}</span>
                </div>
              ))}
            </div>
          )}
          <Link href="/watch" className="btn" style={{ alignSelf: "flex-start" }}>Open the viewer app</Link>
        </section>

        <section id="pilot" className="l-sec">
          <h2>What the pilot runs show</h2>
          <div className="l-nums">
            <div><b>{written || "—"}</b><span className="foot">ideas written for this season's creators, {kept} kept</span></div>
            <div><b>19% → 3%</b><span className="foot">ideas shared between creators in Dry Run 1, once the used-ideas list was on{shared !== null ? `; ${shared}% across this season's runs` : ""}</span></div>
            <div><b>{breaches}</b><span className="foot">safety-rule breaches in kept ideas{runs.length ? `, across ${runs.length} runs` : ""}</span></div>
            <div><b>{moments.length}</b><span className="foot">season moments, {getSignals().length} signals and {getScouts().length} scouts in the pilot set-up</span></div>
          </div>
          <p className="foot">Pilot data is synthetic and reviewed by AI. Human judges decide the real pilot.</p>
        </section>

        <section className="l-sec">
          <h2>Starting with the December Season. Built for every genre.</h2>
          <div className="l-genres">{GENRES.map((g, i) => <span key={g} className={`pill${i === 0 ? " acc" : ""}`} style={{ fontSize: 14, padding: "6px 14px" }}>{g}</span>)}</div>
          <div className="row">
            <Link href="/today" className="btn">Open the studio</Link>
            <Link href="/scout" className="btn ghost">See the Scout at work</Link>
          </div>
        </section>
      </main>

      <footer className="l-foot">
        <span className="brand" style={{ fontSize: 28 }}>VidCi</span>
        <span className="foot">By TrueInfo Labs · Demo with sample data · {city}</span>
      </footer>
    </div>
  );
}

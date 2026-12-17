# VidCi prototype

An idea engine for short-form video creators that gives every creator ideas nobody else got.
Pilot: the Chennai December Music Season, 10 creators, 11 moments, 20 signals (seeded from the VidCi MVP).

This is milestones 1 to 5 (the foundation, the engine, the scout loop, scripts with setup comparisons, and the ship loop: review, performance, reputation), plus Radar, which detects new moments.

## Run it

```powershell
npm install
npm run dev
```

Open http://localhost:3000. It has three parts:

- **`/`**: the landing page. What VidCi is, how it works, the Scout, the viewer side and the pilot's own numbers.
- **`/today`** and the rest of the sidebar: the studio, where an operator runs the season.
- **`/watch`**: the viewer app, what a person in a place sees and asks (see below).

The sidebar's foot has a **Night theme** switch; the choice is kept in the browser.

## Today (the daily briefing)

**Today** opens with one line for each thing that needs a person: the newest scout note to check, which moment to post
for next (two or three days before its peak, from SIG-12), the angle to avoid because its signal is fading, and the cut
with fixes still open. Below it: the season's numbers, the moments in the next three weeks, and one creator's pipeline
(ideas, scripted, in review, ready, published, measured). Pick a creator to see theirs.

### Live runs with Claude or OpenAI (optional)

Without credentials the app runs in **offline mode**: a moment run replays the MVP's stored ideas for
MOM-03 (Sabha canteen openings) and MOM-11 (Jailer 2 fever) through the same checks, scoring and ledger.

To have an AI write and review new angles for any moment, copy `.env.example` to `.env.local` and set
`ANTHROPIC_API_KEY` (Claude) or `OPENAI_API_KEY` (OpenAI), then restart `npm run dev`. The sidebar shows "Live" and
which AI it calls. With both keys set, Claude is used unless `VIDCI_PROVIDER=openai`. OpenAI calls use
`gpt-6.2-sol` with strict structured outputs (change it with `VIDCI_OPENAI_MODEL`). The prompts were written and
tuned for Claude; everywhere below that says "Claude", OpenAI does the same job when it is the active provider.
With a key set, MOM-03 and MOM-11 still offer **Replay offline** on the Moment run page. If the AI rejects a key, has
no credit, or does not know the model, the run stops with a sentence saying which of these it is. A key changed in
`.env.local` is picked up on the next call. `VIDCI_DB` points the app at another database file, for tests.
A 10-creator run makes about 21 calls to `claude-opus-5-5` (one writer and one reviewer call per creator,
plus ledger checks). Live runs ask for server-side fallbacks, so if a safety check declines a request
it is retried on a fallback model.

## How a moment run works

1. **Assign needs.** Each audience question in the moment goes to the creator who owns it. A moment raised
   by a scout goes only to its need owners; others go to every creator.
2. **Write briefs.** Fixed code builds each brief from the fingerprint, the owned need, eligible signals
   (fading and weak are excluded), rules, sensitivities, overused angles and the avoid list.
3. **Generate angles.** About 12 per creator, in parallel, as structured JSON.
4. **Check every angle.** Rule patterns, boundaries, signal health and scope, overused angles; then a Claude
   review scores fit, moment link and feasibility and flags off-brand or policy problems. Every drop keeps its reason.
5. **Fix collisions.** The top ideas per creator go to the ledger, which finds ideas that would be the same video.
   Creators claim in a random order; later claimants lose the idea and are backfilled from reserves
   (live mode also regenerates once for any creator still short, with the full avoid list and the reasons
   their earlier angles were dropped).
6. **Score and claim.** Score = weighted fit, need, moment, signal lift and feasibility (weights on the Moment run page).

The Round 3 fixes are in the shortlist: creators are shortlisted in the run's random order; once two creators hold
a facet (the part of the moment an angle uses), later angles on it lose 6 points; one driver signal can drive at most
3 kept ideas per creator and 3 per niche; a title showing the literal setting loses 5 points; and an angle that copies
one of the creator's past posts (fingerprint examples, on the Creators page) is dropped.

## Scripts (Scripts page)

"Write script" on a kept idea writes a shot-by-shot script: beats with times and the signals each uses, a caption and
when to post. Live, Claude writes it in the creator's voice and rates the voice match; offline it is a template built
from the idea (the MVP's kriti example is reproduced for that idea). Fixed checks run every time the script is shown:
hook in 1.5 s with on-screen text, no rule or boundary broken, a why-now line, every cited signal live and allowed.
Sensitivities that need a person (a musician verifying a raga, organisers' permission) and the creator's read-through
are signed off by hand. The script is "ready to shoot" only when every check passes. New versions need Claude.

## Setup comparisons (Dry runs page)

- **Replay Dry Run 1** (works offline): the report's 500 ideas for MOM-03 under setups A–E, measured with this
  prototype's ledger. It shows shared %, distinct concepts and what the ledger would take away, next to the report's own
  concept tags and its published numbers, and how far the matcher agrees with those tags. With a key, Claude is the matcher.
- **Run all five setups live** (needs Claude, about 55 calls, roughly $5): writes 10 ideas per creator for any approved
  moment under each setup, then measures them the same way.

## The ship loop (Review, Performance, Reputation)

- **Review.** Once every check on a script is signed off, upload a cut. The prototype cannot watch video: the kriti cut
  reproduces the MVP's review; other cuts get a simulated review, labelled as such. With a Claude key, a shot log you
  paste (what happens at each second) is reviewed against the script and the brief. Fixes are ranked with the points
  each adds; mark them done and upload the next cut. A cut cannot be posted while a rights or safety fix is open or
  not yet confirmed by a new cut. Posting adds the title to the creator's past posts, so no later idea can copy it.
- **Performance.** Record a post's views. Against the creator's usual it lands Strong (+25%), Solid (−5% or better),
  Fair (to −25%) or Weak, next to what the review predicted. Each result moves the lift of every signal the post cited
  10% of the way toward what the post did; an active signal below 1.1× turns Fading and leaves the briefs. A creator's
  first post sets their usual. Whether a scout's call was right stays a person's decision on the Scout page.
- **Reputation.** Paste comments, one per line; they are classified as asks, praise, friction or risk (Claude, or
  keyword rules offline) and merged into matching points. An ask sent to a moment raises the matching need there or
  adds a need the creator owns, so the next run gives them the need bonus. Praise and friction can be added to the
  creator's brief. Vikram's comments and November posts are seeded from the MVP as sample data.

## Calendar (moments by date and place)

The **Calendar** page lays every moment on the days it runs and in the place it happens. "Season at a glance" draws
each window as a bar and its peak as a dot, grouped by place; below it, each month shows the peaks on their day, the
calendar feed's events beside them, and how many moments are running. Pick a place to see only its moments.

The calendar also shows each creator's planned posts: a post on the day it went out, a script on its post-by day, and
an idea the creator said yes to two days before its moment's peak. Pick a creator to see only theirs. Pick a day to see,
beside the months, every moment running that day (peak today, best day to post, or peak in N days) and the posts planned.

Every moment has a place (`geo`: city or town, state, country, and optionally a neighbourhood). The seed's moments are
in Chennai, except the Thyagaraja Aradhana at Thiruvaiyaru. A moment the Radar finds takes the place of the scout note or
calendar event behind it; a moment a scout raises takes the scout's place. `src/lib/geo.ts` lists the towns it knows by
name; add one there to follow a new place.

## Creator view (private links)

Each creator gets a phone-friendly page of their own at `/c/<token>`, without the console. Copy their link from the
Creators page (**Copy link**) and send it to them. It has four tabs:

- **Ideas:** their kept ideas from the latest run of every approved moment, moments still ahead first. The gut check
  ("I would film this" / "Not me") is the same one the console shows; "Not me" teaches their fingerprint. After a yes
  they can ask VidCi to write the script.
- **Scripts:** the latest version of each script. They sign off ("I'd film this script") or ask for a change (needs an
  AI key). Checks only the team can sign show as waiting. Once every check is done they describe their cut for review.
- **Review:** the review of each cut. They tick the fixes they made, send the next cut, and mark it posted (blocked
  while a rights fix is open).
- **Results:** their posts and how each did against their usual. The team still records the views.

Links are signed with `VIDCI_LINK_SECRET`, or with a secret made on first start and kept in the database. Changing it
retires every link. Each action checks that the idea, script or cut belongs to the link's creator. A link is the only
protection, as with the console, which still has no login.

## Radar: detecting new moments (Radar page)

Radar reads three feeds and proposes moments before they peak. A person decides every candidate.

1. **Feeds.** Search trends (Google Trends "Interest over time" CSV), event calendars (any `.ics` file) and social
   posts (a CSV of date, hashtag, posts). The app starts with sample feeds for the season in `data/feeds-seed.json`;
   they are **not real data**. Import your own on the Radar page; a series with the same name replaces the old one.
2. **What counts as moving.** A search query whose last two weeks run at least 2× the six weeks before (and reach 20
   of 100). A hashtag posting at least 2× its usual daily rate this week, with 30 posts a day or more. An event in the
   next 45 days.
3. **Grouping.** Items that share a distinctive word are about the same thing (`#KutcheriOOTD` and "kutcheri saree
   outfit ideas" both mean outfits). Scout notes that no moment covers join a group that shares two words with them.
   Confidence is 35 for one feed, 60 for two and 80 for three, plus up to 20 for signal strength and 8 for scout backing.
4. **Already a moment?** A group sharing two words with an existing moment's name, or one word and overlapping dates,
   is offered as evidence for that moment instead of a new one.
5. **Drafting.** The data sets the dates (an event anchors the window; otherwise the rise does). The AI drafts the name,
   context, audience needs with owners, sensitivities and overused angles when a key is set; offline, rules do.
6. **Deciding.** Create the moment (you can edit its name, window, peak and audience first; it is approved and can be
   run at once), add the evidence to an existing moment as ground facts in its briefs, or dismiss it. Scans never
   reopen a decided candidate; a dismissed one can be reopened by hand.

Detection uses today's date; `VIDCI_TODAY=2026-12-16` pins it to the date the sample feeds are built around.

## Viewer app (`/watch`)

What a viewer in one place sees: answers to what people there are asking, each one a planned or posted video from the
local creator best placed to make it, then what is coming up from creators nearby, what is on, and who the creators are.
No video plays in the prototype.

A viewer can ask a question. If a video already answers it, they get that video. If not, the question goes to the
creators: it raises a matching need in a current moment, or adds a new need to the moment it fits best, owned by the
creator whose lane fits it (the AI decides with a key; shared words decide offline). That creator's next run for the
moment answers it. The questions waiting are listed under "Asked here, coming next".

## The scout loop (Scout page)

Search data says what everyone is already asking; a scout says what is about to happen.

1. **A note arrives.** Scouts send field notes: typed, or spoken with **Record voice note**, which the browser
   transcribes (Tamil, English, Hindi or Telugu; Chrome and Edge). WhatsApp is simulated. A scout who is linked to the
   venue or event ticks a box; the note is tagged so the reviewer checks it is not promotion.
   Each note is tagged with a place, a moment and a trust topic: by Claude when a key is set, by keywords otherwise.
2. **Check the claim.** A reviewer moves it up the verification ladder as evidence comes in:
   unconfirmed (0.3) → likely (0.7) → verified (1.0). Signal weight = the scout's trust on that topic × the ladder factor.
3. **Approve.** Approval opens once the claim is at least likely, and shows exactly what will change first.
   Depending on the note it approves a moment, adds an intuition signal the engine can cite, switches on a rule,
   changes a signal's status, moves a moment's window, or adds a ground fact to that moment's briefs.
   A moment raised by a scout can only be approved through its note. A "New moment" or "Field note" that matches no
   moment proposes a brand-new one, drafted from the note (by the AI with a key, by rules offline); approving creates it,
   with the note as its first ground fact and an intuition signal from the scout's trust.
4. **Score the outcome.** After the moment, record whether the claim came true. Trust on that topic moves up by 15%
   of the distance to 1, or drops by a quarter; a wrong claim also demotes its intuition signal to weak.

## Project layout

- `data/mvp-seed.json`: creators, signals, moments, rules, scouts and stored ideas extracted from the MVP.
- `data/vidci.db`: the local SQLite database, created and seeded on first start. `npm run reset-db` deletes it.
- `src/lib/db.ts`: schema, seeding and data access (better-sqlite3).
- `src/lib/engine/`: `brief.ts`, `checks.ts`, `providers.ts` (Claude, OpenAI and offline), `run.ts` (the six steps and metrics).
- `data/feeds-seed.json`: sample search, calendar and social feeds for Radar (not real data).
- `src/lib/radar/`: `detect.ts` (spikes, surges, events, grouping, matching, drafting), `importers.ts` (Trends CSV,
  `.ics`, social CSV), `actions.ts` (create, merge, dismiss), `store.ts` (feeds and candidates).
- `src/lib/creator.ts`: creator links and what a creator can see and do; the pages are `src/app/c/[token]/` and `src/components/creator.tsx`.
- `src/lib/scout.ts`: the ladder, approval, note effects, outcomes and trust, and tagging of new notes.
- `src/lib/engine/script.ts` and `compare.ts`: script writing and checks; setup comparisons.
- `src/lib/ship/`: `review.ts` (cuts, fixes, posting), `performance.ts` (results and what they teach), `reputation.ts` (comments, asks, brief notes).
- `data/funnel-seed.json`: the funnel report's 500 Dry Run 1 ideas with their concept tags.
- `src/app/(console)/`: the operator console's pages (Today, Radar, Moments, Calendar, Scout, Signals, Creators, Moment run, Ideas, Scripts, Review, Performance, Reputation, Dry runs) and API routes.
- `src/app/page.tsx`: the landing page. `src/app/watch/`, `src/lib/viewer.ts` and `src/components/viewer.tsx`: the viewer app and its questions.
- `src/lib/geo.ts`: places, and the place of every moment.

## Not built yet

Real video review (a video engine), and fetching views and comments from the platforms instead of typing or pasting them.
Radar does not fetch feeds by itself yet: Google Trends has no official API, and social platforms need business
accounts, so data comes in as files. Scouts' rewards and re-tagging a note by hand are also not built.

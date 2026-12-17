import type { Candidate, Feeds, Geo, Moment, ScoutNote } from "./types";

/**
 * Where moments happen. Every moment belongs to one place: a city or town (or a whole state, for something like
 * Pongal), inside a state and a country, optionally narrowed to a neighbourhood. The calendar groups and filters by it,
 * so the same engine can follow several places at once.
 */

/** The pilot's home. A moment with no place of its own happens here. */
export const PILOT_GEO: Geo = { city: "Chennai", region: "Tamil Nadu", country: "India" };

/** Towns the pilot knows by name, so a place written in a feed or a scout note lands in the right one. */
const KNOWN_CITIES: Geo[] = [
  PILOT_GEO,
  { city: "Thiruvaiyaru", region: "Tamil Nadu", country: "India", area: "Thanjavur district" },
];
const KNOWN_REGIONS: Geo[] = [{ region: "Tamil Nadu", country: "India" }];

/** The places of the moments that came with the MVP seed. Only MOM-10 happens outside Chennai. */
const SEED_GEO: Record<string, Geo> = { "MOM-10": KNOWN_CITIES[1] };

/** Turn free text ("YMCA grounds, Nandanam", "Thiruvaiyaru", "Tamil Nadu") into a place. */
export function geoFromPlace(place: string | undefined | null): Geo {
  const text = (place ?? "").trim();
  if (!text) return { ...PILOT_GEO };
  const low = text.toLowerCase();
  const city = KNOWN_CITIES.find((g) => g.city && low.includes(g.city.toLowerCase()));
  if (city) {
    const rest = text.replace(new RegExp(`,?\\s*${city.city}\\b,?`, "i"), "").trim();
    return { ...city, ...(rest ? { area: rest } : {}) };
  }
  const region = KNOWN_REGIONS.find((g) => low === g.region.toLowerCase());
  if (region) return { ...region };
  // Anything else is a neighbourhood or venue in the pilot city.
  return { ...PILOT_GEO, area: text };
}

/** A moment's place: its own, else the seed's, else the pilot city. Works on databases made before places existed. */
export const geoOf = (m: Pick<Moment, "id" | "geo">): Geo => m.geo ?? SEED_GEO[m.id] ?? PILOT_GEO;

/** The key the calendar groups by: the city, or the state for a statewide moment. */
export const placeKey = (g: Geo) => (g.city ?? `all-${g.region}`).toLowerCase().replace(/[^a-z0-9]+/g, "-");
/** "Chennai" or "All of Tamil Nadu". */
export const placeName = (g: Geo) => g.city ?? `All of ${g.region}`;
/** "Chennai · Tamil Nadu · India". */
export const placeLine = (g: Geo) => [g.city, g.region, g.country].filter(Boolean).join(" · ");
/** "Chennai (Mylapore)": the city with its neighbourhood, for one moment. */
export const placeShort = (g: Geo) => (g.area ? `${placeName(g)} (${g.area})` : placeName(g));

/** The place written on a scout note ("Priya · Mylapore" → "Mylapore"). */
export const placeOfNote = (n: Pick<ScoutNote, "who">) => n.who.split(" · ").slice(1).join(" · ");

/**
 * Where a detected moment happens, from its evidence: a scout's place first (they were there), then the place of a
 * calendar event, else the pilot city. Search and social data only name a state, so they don't narrow it.
 */
export function geoOfCandidate(c: Pick<Candidate, "evidence">, feeds: Feeds, notes: ScoutNote[]): Geo {
  for (const e of c.evidence) {
    if (e.source !== "scout" || !e.noteId) continue;
    const n = notes.find((x) => x.id === e.noteId);
    if (n && placeOfNote(n)) return geoFromPlace(placeOfNote(n));
  }
  for (const e of c.evidence) {
    if (e.source !== "calendar") continue;
    const ev = feeds.calendar.find((x) => x.title.replace(/\s*\((sample|approx)[^)]*\)/i, "") === e.label);
    if (ev?.place) return geoFromPlace(ev.place);
  }
  return { ...PILOT_GEO };
}

// Links between the map's places and its routes, and the shared route filter.
// Pure functions: no DOM, no Cesium, so the panel, the popups and the tests use the same rules.

const EARTH_RADIUS_M = 6371008.8;
const RAD = Math.PI / 180;

/** Metres from a [lon, lat] point to a polyline of [lon, lat, ...] vertices (local equirectangular). */
export function distanceToLineM(point, line) {
  if (!Array.isArray(line) || !line.length) return Infinity;
  const cos = Math.cos(point[1] * RAD);
  const project = ([lon, lat]) => [(lon - point[0]) * RAD * cos * EARTH_RADIUS_M, (lat - point[1]) * RAD * EARTH_RADIUS_M];
  let best = Infinity, previous = project(line[0]);
  if (line.length === 1) return Math.hypot(...previous);
  for (let index = 1; index < line.length; index += 1) {
    const current = project(line[index]);
    const dx = current[0] - previous[0], dy = current[1] - previous[1], span = dx * dx + dy * dy;
    const along = span ? Math.max(0, Math.min(1, -(previous[0] * dx + previous[1] * dy) / span)) : 0;
    best = Math.min(best, Math.hypot(previous[0] + along * dx, previous[1] + along * dy));
    previous = current;
  }
  return best;
}

// A place counts as "on" a route within these distances. Passport tracks are recorded GPS lines;
// approaches are modelled lines, so a hut beside the path is still on it.
export const ALONG_ROUTE_M = 150;
export const NEAR_PASSPORT_M = 250;

/**
 * Places within `maxM` of a line, ordered by distance. `places` are { kind, id, coordinates, feature };
 * `exclude` holds ids of the route's own endpoints.
 */
export function placesAlong(line, places, { maxM = ALONG_ROUTE_M, exclude = [] } = {}) {
  const skip = new Set(exclude);
  return places
    .filter(place => !skip.has(place.id) && Array.isArray(place.coordinates))
    .map(place => ({ ...place, distanceM: distanceToLineM(place.coordinates, line) }))
    .filter(place => place.distanceM <= maxM)
    .sort((left, right) => left.distanceM - right.distanceM || left.id.localeCompare(right.id, "en"));
}

/** Passports whose recorded track passes within `maxM` of a point. */
export function passportsNear(coordinates, trails, maxM = NEAR_PASSPORT_M) {
  return (trails ?? [])
    .map(trail => ({ trail, distanceM: distanceToLineM(coordinates, trail.track.coordinates) }))
    .filter(entry => entry.distanceM <= maxM)
    .sort((left, right) => left.distanceM - right.distanceM);
}

/** Summits, huts, shelters and fountains as one list of map places. */
export function mapPlaces({ peaks = [], huts = [], fountains = [] }) {
  return [
    ...peaks.map(feature => ({ kind: "peak", id: feature.properties.id, coordinates: feature.geometry.coordinates, feature })),
    ...huts.map(feature => ({ kind: feature.properties.kind === "shelter" ? "shelter" : "hut", id: feature.properties.id, coordinates: feature.geometry.coordinates, feature })),
    ...fountains.map(fountain => ({ kind: "fountain", id: fountain.id, coordinates: fountain.coordinates, feature: fountain })),
  ];
}

/**
 * The fountains the passports record as points on a route (not the ones listed as problems).
 * Entries at the same coordinate are one fountain; a point without a usable coordinate is left out.
 */
export function passportFountains(trails) {
  const fountains = new Map();
  for (const trail of trails ?? []) {
    for (const poi of trail.pois) {
      if (poi.group !== "point" || poi.kind !== "fountain" || !Array.isArray(poi.coordinates)) continue;
      const key = poi.coordinates.slice(0, 2).map(value => value.toFixed(5)).join(",");
      const current = fountains.get(key);
      if (current) { if (!current.trailIds.includes(trail.id)) current.trailIds.push(trail.id); continue; }
      fountains.set(key, {
        id: `fountain:${key}`, coordinates: poi.coordinates.slice(0, 2), elevation_m: poi.elevation_m ?? null,
        title_bg: poi.title_bg, description_bg: poi.description_bg ?? "", trailIds: [trail.id], poiId: poi.id,
      });
    }
  }
  return [...fountains.values()];
}

// ---------------------------------------------------------------- route filter

export const SEASONS = ["winter", "spring", "summer", "autumn"];
const SEASON_WORDS = { winter: "winter", spring: "spring", summer: "summer", autumn: "autumn", fall: "autumn" };

/** The passport's season line ("All year", "Spring, summer, autumn") as season keys; null when unreadable. */
export function passportSeasons(facts) {
  const text = String(facts?.season_en ?? "").trim().toLowerCase();
  if (!text) return null;
  if (/^(all year|year-round|year round)$/.test(text)) return [...SEASONS];
  const words = text.split(/\s*(?:,|\band\b|&)\s*/).filter(Boolean);
  const seasons = words.map(word => SEASON_WORDS[word]);
  return seasons.length && seasons.every(Boolean) ? SEASONS.filter(season => seasons.includes(season)) : null;
}

// Each source has its own difficulty scale: passports use the T-scale (T1–T6), the modelled
// approaches a 1–5 effort level. The filter groups both into three plain bands.
export function passportBand(difficulty) {
  const level = Number(String(difficulty ?? "").replace(/^T/i, ""));
  if (!Number.isInteger(level) || level < 1 || level > 6) return null;
  return level <= 2 ? "easy" : level <= 4 ? "medium" : "hard";
}
export function approachBand(level) {
  if (!Number.isInteger(level) || level < 1 || level > 5) return null;
  return level <= 2 ? "easy" : level === 3 ? "medium" : "hard";
}

export const FILTER_BUCKETS = {
  length: [["short", 0, 5], ["medium", 5, 10], ["long", 10, Infinity]],
  ascent: [["low", 0, 500], ["mid", 500, 1000], ["high", 1000, Infinity]],
  duration: [["short", 0, 120], ["mid", 120, 240], ["long", 240, Infinity]],
};
export const EMPTY_ROUTE_FILTER = Object.freeze({ season: "any", length: "any", ascent: "any", duration: "any", band: "any" });

export function activeFilterCount(filter) {
  return Object.keys(EMPTY_ROUTE_FILTER).filter(key => filter[key] !== "any").length;
}

function inBucket(value, buckets, key) {
  if (key === "any") return true;
  if (!Number.isFinite(value)) return false;
  const bucket = buckets.find(([name]) => name === key);
  return Boolean(bucket) && value >= bucket[1] && value < bucket[2];
}

/**
 * Whether a route's facts { lengthKm, ascentM, durationMin, band, seasons } pass the filter.
 * A fact the route does not have never passes a filter set on it: nothing is guessed.
 */
export function matchesRouteFilter(facts, filter) {
  if (filter.season !== "any" && !(facts.seasons ?? []).includes(filter.season)) return false;
  if (filter.band !== "any" && facts.band !== filter.band) return false;
  return inBucket(facts.lengthKm, FILTER_BUCKETS.length, filter.length)
    && inBucket(facts.ascentM, FILTER_BUCKETS.ascent, filter.ascent)
    && inBucket(facts.durationMin, FILTER_BUCKETS.duration, filter.duration);
}

export function passportFilterFacts(trail) {
  const facts = trail.facts ?? {};
  return {
    lengthKm: facts.length_km, ascentM: facts.ascent_m,
    durationMin: Number.isFinite(facts.duration_h) ? facts.duration_h * 60 : null,
    band: passportBand(facts.difficulty), seasons: passportSeasons(facts),
  };
}

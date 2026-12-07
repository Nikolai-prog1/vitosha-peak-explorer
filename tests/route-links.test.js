import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  approachBand, distanceToLineM, EMPTY_ROUTE_FILTER, matchesRouteFilter, passportBand, passportFilterFacts,
  passportFountains, passportSeasons, passportsNear, placesAlong,
} from "../src/route-links.js";
import { inkOn, passportColor, NEUTRAL_ROUTE_COLOR } from "../src/route-colors.js";

const passports = JSON.parse(await readFile(new URL("../public/data/trail-passports.json", import.meta.url), "utf8"));
const peaks = JSON.parse(await readFile(new URL("../public/data/peaks.geojson", import.meta.url), "utf8")).features;
const huts = JSON.parse(await readFile(new URL("../public/data/huts.geojson", import.meta.url), "utf8")).features;

test("distance to a line is measured in metres, to the nearest segment", () => {
  const line = [[23.3, 42.6], [23.31, 42.6]];
  assert.ok(Math.abs(distanceToLineM([23.305, 42.6], line)) < 0.5);
  const north = distanceToLineM([23.305, 42.601], line); // 0.001° of latitude ≈ 111 m
  assert.ok(north > 109 && north < 113, String(north));
  assert.ok(distanceToLineM([23.32, 42.6], line) > 800); // past the end, to the end point
});

test("the passport seasons are read, never guessed", () => {
  assert.deepEqual(passportSeasons({ season_en: "All year" }), ["winter", "spring", "summer", "autumn"]);
  assert.deepEqual(passportSeasons({ season_en: "Spring, summer, autumn" }), ["spring", "summer", "autumn"]);
  assert.equal(passportSeasons({ season_en: "When it is dry" }), null);
  assert.equal(passportSeasons({}), null);
});

test("difficulty bands group the T-scale and the 1–5 approach levels", () => {
  assert.deepEqual(["T1", "T2", "T3", "T4", "T5", "T6", "T7", "x"].map(passportBand), ["easy", "easy", "medium", "medium", "hard", "hard", null, null]);
  assert.deepEqual([1, 2, 3, 4, 5, 0, undefined].map(approachBand), ["easy", "easy", "medium", "hard", "hard", null, null]);
});

test("the route filter passes a missing fact only when that filter is off", () => {
  const facts = { lengthKm: 7, ascentM: 668, durationMin: 180, band: "hard", seasons: null };
  assert.ok(matchesRouteFilter(facts, EMPTY_ROUTE_FILTER));
  assert.ok(matchesRouteFilter(facts, { ...EMPTY_ROUTE_FILTER, length: "medium", ascent: "mid", duration: "mid", band: "hard" }));
  assert.ok(!matchesRouteFilter(facts, { ...EMPTY_ROUTE_FILTER, season: "summer" }));
  assert.ok(!matchesRouteFilter({ ...facts, ascentM: null }, { ...EMPTY_ROUTE_FILTER, ascent: "low" }));
  assert.ok(!matchesRouteFilter(facts, { ...EMPTY_ROUTE_FILTER, length: "long" }));
});

test("the two passports filter by their own facts", () => {
  const byId = Object.fromEntries(passports.trails.map(trail => [trail.id, passportFilterFacts(trail)]));
  assert.deepEqual(byId["bistritsa-aleko"].seasons, ["winter", "spring", "summer", "autumn"]);
  assert.equal(byId["boyan-petrov-kopitoto"].band, "hard");
  assert.ok(matchesRouteFilter(byId["bistritsa-aleko"], { ...EMPTY_ROUTE_FILTER, season: "winter" }));
  assert.ok(!matchesRouteFilter(byId["boyan-petrov-kopitoto"], { ...EMPTY_ROUTE_FILTER, season: "winter" }));
});

test("passport fountains are the located route points, one per place", () => {
  const fountains = passportFountains(passports.trails);
  assert.equal(fountains.length, 3);
  for (const fountain of fountains) assert.ok(fountain.coordinates.every(Number.isFinite));
  assert.ok(fountains.every(fountain => fountain.trailIds.length === 1));
});

test("Aleko hut lies on the Bistritsa passport; Cherni vrah does not", () => {
  const bistritsa = passports.trails.find(trail => trail.id === "bistritsa-aleko");
  const aleko = huts.find(hut => /Алеко/.test(hut.properties.name_bg));
  assert.ok(aleko, "Aleko hut in the data");
  assert.ok(passportsNear(aleko.geometry.coordinates, passports.trails).some(entry => entry.trail.id === "bistritsa-aleko"));
  const places = huts.map(feature => ({ kind: "hut", id: feature.properties.id, coordinates: feature.geometry.coordinates, feature }));
  assert.ok(placesAlong(bistritsa.track.coordinates, places, { maxM: 250 }).some(place => place.id === aleko.properties.id));
  const cherni = peaks.find(peak => /Черни/.test(peak.properties.name_bg));
  assert.equal(passportsNear(cherni.geometry.coordinates, passports.trails).length, 0);
});

test("passport lines take the marking colour; glyph ink keeps contrast", () => {
  assert.equal(passportColor({ marking_swatch: "#00b050" }), "#00b050");
  assert.equal(passportColor({ marking_swatch: null }), NEUTRAL_ROUTE_COLOR);
  assert.equal(inkOn("#ffd400"), "#1b1b1b");
  assert.equal(inkOn("#10427a"), "#ffffff");
});

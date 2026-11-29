import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const document = JSON.parse(await readFile(new URL("../public/data/trail-passports.json", import.meta.url), "utf8"));

test("trail passports keep WGS84 lon/lat tracks and on-route points", () => {
  assert.equal(document.crs, "EPSG:4326");
  assert.deepEqual(document.trails.map(trail => trail.id), ["bistritsa-aleko", "boyan-petrov-kopitoto"]);
  for (const trail of document.trails) {
    const coordinates = trail.track.coordinates;
    assert.ok(coordinates.length > 100 && coordinates.length < 1000);
    for (const [lon, lat] of coordinates) assert.ok(lon > 23.1 && lon < 23.5 && lat > 42.5 && lat < 42.7);
    // The GPX line agrees with the passport's own length and coordinates.
    assert.ok(Math.abs(trail.track.measured_length_km - trail.facts.length_km) < 0.2);
    assert.ok(trail.track.passport_points_median_offset_m <= 10);
    assert.equal(new Set(trail.pois.map(poi => poi.id)).size, trail.pois.length);
    for (const poi of trail.pois) {
      if (poi.coordinate_issue === "repeated_placeholder") assert.equal(poi.coordinates, null);
      else assert.ok(poi.distance_from_track_m <= 300, poi.title_bg);
    }
  }
  assert.ok(document.trails.reduce((sum, trail) => sum + trail.pois.length, 0) >= 100);
});

test("published tracks carry no recording timestamps", async () => {
  const text = await readFile(new URL("../public/data/trail-passports.json", import.meta.url), "utf8");
  assert.doesNotMatch(text, /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { liftLayerKey, liftMidpoint, sortLifts, validateLifts } from "../src/lifts.js";
import { LIFT_COLORS, liftBadgeSvg, liftGlyph } from "../src/map-markers.js";

const lifts = JSON.parse(await readFile(new URL("../public/data/lifts.geojson", import.meta.url), "utf8"));

test("the generated lifts pass the browser check, and every status names a listed source", () => {
  assert.equal(validateLifts(lifts), lifts);
  assert.ok(lifts.features.some(lift => lift.properties.status === "open"));
  for (const lift of lifts.features) assert.ok(lifts.sources[lift.properties.status_ref], lift.properties.id);
});

test("a lift with an unknown status, swapped coordinates or an unlisted source is refused", () => {
  const broken = structuredClone(lifts); broken.features[0].properties.status = "maybe";
  assert.throws(() => validateLifts(broken));
  const swapped = structuredClone(lifts); swapped.features[0].geometry.coordinates = swapped.features[0].geometry.coordinates.map(([lon, lat]) => [lat, lon]);
  assert.throws(() => validateLifts(swapped));
  const unsourced = structuredClone(lifts); unsourced.features[0].properties.status_ref = "nobody";
  assert.throws(() => validateLifts(unsourced));
});

test("cable lifts and tows are separate layers, and running lifts list first", () => {
  const keys = new Set(lifts.features.map(lift => `${lift.properties.class}:${liftLayerKey(lift)}`));
  assert.deepEqual([...keys].sort(), ["lift:liftsAerial", "tow:liftsTows"]);
  const sorted = sortLifts(lifts.features, "bg"), firstStopped = sorted.findIndex(lift => lift.properties.status !== "open");
  assert.ok(firstStopped > 0);
  assert.ok(sorted.slice(firstStopped).every(lift => lift.properties.status === "closed"));
});

test("a lift's badge sits halfway along its line", () => {
  assert.deepEqual(liftMidpoint([[23.2, 42.5], [23.3, 42.5]]).map(value => Number(value.toFixed(6))), [23.25, 42.5]);
  // One long leg and one short one: the middle lies on the long leg.
  const [lon, lat] = liftMidpoint([[23.2, 42.5], [23.2, 42.6], [23.21, 42.6]]);
  assert.equal(lon, 23.2);
  assert.ok(lat > 42.5 && lat < 42.6);
});

test("a stopped lift's badge is dashed; a chair and a cabin have their own glyph", () => {
  assert.match(liftBadgeSvg("chair_lift", "closed"), /stroke-dasharray/);
  assert.doesNotMatch(liftBadgeSvg("chair_lift", "open"), /stroke-dasharray/);
  assert.match(liftBadgeSvg("gondola", "open"), new RegExp(LIFT_COLORS.open));
  assert.notEqual(liftGlyph("chair_lift"), liftGlyph("gondola"));
  assert.match(liftGlyph("gondola"), /<rect/);
});

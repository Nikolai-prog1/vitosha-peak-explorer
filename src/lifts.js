// Lifts and tows on Vitosha: OSM lines with an operating status that names its source.
// The file is optional: the explorer works without it.
import { requestJson } from "./requests.js?v=vitosha-planning-20261005";

const AERIAL = new Set(["chair_lift", "gondola", "cable_car", "mixed_lift"]);
const TOWS = new Set(["drag_lift", "t-bar", "j-bar", "platter", "rope_tow"]);
const STATUSES = new Set(["open", "closed"]);

function isLonLat(value) {
  return Array.isArray(value) && value.length >= 2 && value.slice(0, 2).every(Number.isFinite)
    && value[0] > 22.9 && value[0] < 23.6 && value[1] > 42.4 && value[1] < 42.8;
}

export function validateLifts(document) {
  if (document?.type !== "FeatureCollection" || !Array.isArray(document.features) || !document.sources || typeof document.sources !== "object") throw new Error("Invalid lifts");
  for (const feature of document.features) {
    const props = feature?.properties, line = feature?.geometry?.coordinates;
    if (!props || typeof props.id !== "string" || typeof props.name_bg !== "string" || typeof props.name_en !== "string") throw new Error("Invalid lift");
    const aerial = AERIAL.has(props.kind) && props.class === "lift", tow = TOWS.has(props.kind) && props.class === "tow";
    if ((!aerial && !tow) || !STATUSES.has(props.status) || !document.sources[props.status_ref]) throw new Error("Invalid lift status");
    if (feature.geometry.type !== "LineString" || !Array.isArray(line) || line.length < 2 || !line.every(isLonLat)) throw new Error("Invalid lift line");
  }
  return document;
}

export async function loadLifts({ base, signal }) {
  return validateLifts(await requestJson(`${base}/lifts.geojson`, { signal, maxBytes: 512 * 1024 }));
}

/** The layer a lift belongs to: cable lifts (chairs and cabins) or surface tows. */
export function liftLayerKey(lift) { return lift.properties.class === "tow" ? "liftsTows" : "liftsAerial"; }

/** Running lifts first, then by name. */
export function sortLifts(lifts, language) {
  const name = lift => lift.properties[language === "en" ? "name_en" : "name_bg"];
  return [...lifts].sort((left, right) => (left.properties.status === "open" ? 0 : 1) - (right.properties.status === "open" ? 0 : 1)
    || name(left).localeCompare(name(right), language));
}

/** The point halfway along a line, by distance: where the lift's badge sits. */
export function liftMidpoint(coordinates) {
  const scale = Math.cos((coordinates[0][1] * Math.PI) / 180);
  const lengths = coordinates.slice(1).map((point, index) => Math.hypot((point[0] - coordinates[index][0]) * scale, point[1] - coordinates[index][1]));
  let remaining = lengths.reduce((sum, value) => sum + value, 0) / 2;
  for (let index = 0; index < lengths.length; index += 1) {
    if (remaining <= lengths[index] && lengths[index] > 0) {
      const share = remaining / lengths[index], from = coordinates[index], to = coordinates[index + 1];
      return [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share];
    }
    remaining -= lengths[index];
  }
  return coordinates[coordinates.length - 1].slice(0, 2);
}

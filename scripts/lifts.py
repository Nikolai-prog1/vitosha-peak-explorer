"""Lifts and tows on Vitosha: OSM aerialway geometry plus a sourced operating status.

OSM says where a lift runs and what kind it is; whether it runs this season is not an OSM
fact, so every lift needs a record in work/lift-status.curated.json that names its source.
A lift in the capture without a record, or a record without a lift, fails the build.
"""

from trail_geometry import haversine_km

# OSM aerialway values that carry people. Lifts carry them above the ground; tows pull skiers along it.
LIFT_CLASSES = {
    "chair_lift": "lift", "gondola": "lift", "cable_car": "lift", "mixed_lift": "lift",
    "drag_lift": "tow", "t-bar": "tow", "j-bar": "tow", "platter": "tow", "rope_tow": "tow",
}
LIFT_STATUSES = {"open", "closed"}


def positive_int(value):
    try:
        number = int(str(value).strip())
    except (TypeError, ValueError):
        return None
    return number if number > 0 else None


def build_lifts(capture, curated, bounds):
    """Features for every lift or tow whose line touches `bounds` (west, south, east, north)."""
    west, south, east, north = bounds
    sources, records = curated["sources"], curated["lifts"]
    lifts, used = [], set()
    for element in sorted(capture["elements"], key=lambda item: item["id"]):
        tags = element.get("tags", {})
        kind = tags.get("aerialway")
        if element.get("type") != "way" or kind not in LIFT_CLASSES:
            continue
        line = [[round(point["lon"], 7), round(point["lat"], 7)] for point in element.get("geometry") or [] if point]
        if len(line) < 2 or not any(west <= lon <= east and south <= lat <= north for lon, lat in line):
            continue
        key = str(element["id"])
        record = records.get(key)
        if record is None:
            raise ValueError(f"OSM way {key} ({tags.get('name', 'unnamed')}, {kind}) needs a sourced status in lift-status.curated.json")
        if record.get("status") not in LIFT_STATUSES or record.get("ref") not in sources:
            raise ValueError(f"OSM way {key}: the status record needs status open/closed and a ref listed under sources")
        used.add(key)
        lifts.append({
            "type": "Feature",
            "properties": {
                "id": f"lift-{element['id']}",
                "osm_id": element["id"],
                "osm_url": f"https://www.openstreetmap.org/way/{element['id']}",
                "name_bg": record["name_bg"],
                "name_en": record["name_en"],
                "kind": kind,
                "class": LIFT_CLASSES[kind],
                "status": record["status"],
                "status_ref": record["ref"],
                "length_m": round(sum(haversine_km(left, right) for left, right in zip(line, line[1:])) * 1000),
                # Persons per chair or cabin, and persons per hour, as OSM records them.
                "occupancy": positive_int(tags.get("aerialway:occupancy")),
                "capacity_per_hour": positive_int(tags.get("aerialway:capacity") or tags.get("capacity")),
            },
            "geometry": {"type": "LineString", "coordinates": line},
        })
    stale = sorted(set(records) - used)
    if stale:
        raise ValueError(f"Lift status records without a lift in the capture: {stale}")
    return lifts

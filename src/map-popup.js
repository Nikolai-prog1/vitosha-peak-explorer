import React from "react";
import htm from "htm";
import { Droplets, Footprints, House, Mountain, Tent, TriangleAlert, X } from "@vitosha/icons";
import { formatNumber, placeName, translate } from "./i18n.js?v=vitosha-lifts-20261207";
import { hutKindKey } from "./huts.js?v=vitosha-additional-peaks-20261210";
import { formatCheckedDate, formatEmailHref, formatPhoneHref, formatWebsiteHref, latestCheckedDate, visibleDetailRows } from "./hut-details.js?v=vitosha-huts-20261120-2";
import { trailColor, visibleMarkings } from "./trail-display.js?v=vitosha-polish-20261120";
import { passportColor } from "./route-colors.js?v=vitosha-layers-20261207";
import { HazardFacts } from "./hazard-ui.js?v=vitosha-layers-20261207";
import { HAZARD_LEVEL_COLORS } from "./hazard-signals.js?v=vitosha-layers-20261207";
import { LIFT_COLORS, liftGlyph } from "./map-markers.js?v=vitosha-lifts-20261207";

const html = htm.bind(React.createElement);
export const OSM_COPYRIGHT = "https://www.openstreetmap.org/copyright";
const networks = { lwn: "trailNetworkLwn", rwn: "trailNetworkRwn", nwn: "trailNetworkNwn", iwn: "trailNetworkIwn" };

// A manual fact names where it was checked; OSM facts carry the OSM tag.
const MANUAL_SOURCES = { park: ["hutSourcePark", "hutSourceParkFull"], bts: ["hutSourceBts", "hutSourceBtsFull"] };
function Source({ record, language, t }) {
  const [short, full] = record.source === "manual" ? MANUAL_SOURCES[record.ref].map(key => t(key)) : [t("hutSourceOsm"), "OpenStreetMap"];
  return html`<small className="map-popup-source" title=${record.checked ? `${full} · ${formatCheckedDate(record.checked, language)}` : full}>${short}</small>`;
}

const PLACE_ICONS = { peak: Mountain, hut: House, shelter: Tent, fountain: Droplets };

/** Routes with a passport that pass this place: a button opens the passport. */
function PassportLinks({ t, language, links, onPassport }) {
  if (!links?.length) return null;
  return html`<section className="map-popup-approaches" aria-labelledby="popup-passports-title">
    <h3 id="popup-passports-title">${t("passportsHere")}</h3>
    <ul>${links.map(({ trail, distanceM }) => html`<li key=${trail.id}><button type="button" onClick=${() => onPassport(trail.id)}>
      <strong><i className="map-popup-swatch" aria-hidden="true" style=${{ background: passportColor(trail) }}></i>${language === "en" ? trail.short_en : trail.short_bg}</strong>
      <span>${formatNumber(trail.facts.length_km, language)} ${t("kilometreUnit")} · ${trail.facts.difficulty} · ${t("passportFromPlace", { m: Math.round(distanceM) })}</span>
    </button></li>`)}</ul>
  </section>`;
}

/** Places a route passes: summits, huts, shelters and fountains. */
export function AlongList({ t, places, onPlace }) {
  if (!places?.length) return null;
  return html`<section className="map-popup-along" aria-labelledby="popup-along-title">
    <h3 id="popup-along-title">${t("alongThisRoute")}</h3>
    <ul>${places.map(place => {
      const PlaceIcon = PLACE_ICONS[place.kind];
      return html`<li key=${place.id}><button type="button" onClick=${() => onPlace?.(place)}>${PlaceIcon ? html`<${PlaceIcon} size=${14} aria-hidden="true"/>` : null}<span>${place.label}</span><small>${t(place.kindLabel)}</small></button></li>`;
    })}</ul>
  </section>`;
}

function HutFacts({ hut, language, t, approaches, peaks, routes, onApproach, passportLinks, onPassport }) {
  const { details, osm_url: osm } = hut.properties;
  const rows = visibleDetailRows(details, language);
  const actions = [
    ["website", formatWebsiteHref, "hutActionWebsite"],
    ["phone", formatPhoneHref, "hutActionPhone"],
    ["email", formatEmailHref, "hutActionEmail"],
  ];
  const note = details[language === "bg" ? "notes_bg" : "notes_en"] || details.description;
  return html`<div className="map-popup-body">
    ${details.status ? html`<p className="map-popup-status"><strong>${t("hutClosed")}</strong> <${Source} record=${details.status} language=${language} t=${t}/></p>` : null}
    ${rows.length ? html`<dl className="map-popup-facts">${rows.map(row => html`
      <div key=${row.field}><dt>${row.label}</dt><dd>${row.display} <${Source} record=${row} language=${language} t=${t}/></dd></div>`)}</dl>` : null}
    <div className="map-popup-actions">${actions.map(([field, safeHref, label]) => {
      const record = details[field], href = safeHref(record?.value);
      if (!href) return null;
      return html`<a key=${field} href=${href} target=${field === "website" ? "_blank" : undefined} rel=${field === "website" ? "noopener noreferrer" : undefined} title=${record.value}>
        <span>${t(label)}</span><${Source} record=${record} language=${language} t=${t}/></a>`;
    })}<a href=${osm} target="_blank" rel="noopener noreferrer">${t("showInOsm")}</a></div>
    ${approaches.length ? html`<section className="map-popup-approaches" aria-labelledby="popup-approaches-title">
      <h3 id="popup-approaches-title">${t("summitsFromHere")}</h3>
      <ul>${approaches.map(approach => {
        const peak = peaks.get(approach.peakId), route = routes.get(approach.routeId);
        if (!peak || !route) return null;
        const markings = visibleMarkings(route);
        return html`<li key=${approach.routeId}><button type="button" onClick=${() => onApproach(approach, hut)}>
          <strong>${placeName(peak, language)}</strong>
          <span>${formatNumber(approach.distanceKm, language)} ${t("kilometreUnit")} · ${t(approach.approximate ? "approximate" : "modelledApproach")}</span>
          ${markings.length ? html`<span className="map-popup-marks" role="img" aria-label=${`${t("markedTrailLayer")}: ${markings.map(item => item.ref || t("markedTrail")).join(", ")}`}>${markings.map(item => html`<i key=${item.trail_id} aria-hidden="true" title=${item.ref || undefined} style=${{ "--trail-color": trailColor(item.colour) }}></i>`)}</span>` : null}
        </button></li>`;
      })}</ul>
    </section>` : null}
    <${PassportLinks} t=${t} language=${language} links=${passportLinks} onPassport=${onPassport}/>
    ${note ? html`<p className="map-popup-blurb">${note.value} <${Source} record=${note} language=${language} t=${t}/></p>` : null}
  </div>`;
}

function PassportFacts({ trail, language, t, along, onPlace, onOpenPassport }) {
  const facts = trail.facts, issues = trail.pois.filter(poi => poi.group === "issue").length;
  return html`<div className="map-popup-body">
    <dl className="map-popup-facts">
      <div><dt>${t("passportLength")}</dt><dd>${formatNumber(facts.length_km, language)} ${t("kilometreUnit")}</dd></div>
      <div><dt>${t("passportAscent")}</dt><dd>↑ ${facts.ascent_m} ${t("metreUnit")}</dd></div>
      <div><dt>${t("passportTime")}</dt><dd>${facts.duration_h} ${t("passportHours")}</dd></div>
      <div><dt>${t("passportLevel")}</dt><dd>${facts.difficulty} · ${language === "en" ? facts.difficulty_en : facts.difficulty_bg}</dd></div>
      <div><dt>${t("passportSeason")}</dt><dd>${language === "en" ? facts.season_en : facts.season_bg}</dd></div>
      <div><dt>${t("passportMarking")}</dt><dd><i className="map-popup-swatch" aria-hidden="true" style=${{ background: passportColor(trail) }}></i>${(language === "en" ? trail.marking_en : trail.marking_bg)?.join(", ")}</dd></div>
    </dl>
    <p className="map-popup-blurb">${language === "en" ? trail.description_en : trail.description_bg}</p>
    <${AlongList} t=${t} places=${along} onPlace=${onPlace}/>
    <div className="map-popup-actions">
      <button type="button" className="map-popup-primary" onClick=${() => onOpenPassport(trail.id)}><${Footprints} size=${15} aria-hidden="true"/>${t("openPassport")}</button>
      ${issues ? html`<span className="map-popup-issues">${t("passportIssues", { count: issues })}</span>` : null}
    </div>
  </div>`;
}

function ApproachFacts({ route, language, t, peak, hut, along, onPlace, onChoose }) {
  const props = route.properties;
  return html`<div className="map-popup-body">
    <dl className="map-popup-facts">
      <div><dt>${t("approachFrom")}</dt><dd>${hut ? placeName(hut, language) : "—"}</dd></div>
      <div><dt>${t("approachTo")}</dt><dd>${peak ? placeName(peak, language) : "—"}</dd></div>
      <div><dt>${t("markedTrailDistance")}</dt><dd>${formatNumber(props.distance_km, language)} ${t("kilometreUnit")}</dd></div>
      <div><dt>${t("byMarking")}</dt><dd>${t("markedPercent", { value: formatNumber(props.marked_share * 100, language, 0) })}</dd></div>
    </dl>
    <${AlongList} t=${t} places=${along} onPlace=${onPlace}/>
    <div className="map-popup-actions"><button type="button" className="map-popup-primary" onClick=${onChoose}>${t("chooseThisApproach")}</button></div>
  </div>`;
}

function FountainFacts({ fountain, language, t, passports, onOpenPassport }) {
  return html`<div className="map-popup-body">
    ${fountain.description_bg ? html`<p className="map-popup-blurb">${fountain.description_bg}</p>` : null}
    <dl className="map-popup-facts">
      <div><dt>${t("coordinates")}</dt><dd>${fountain.coordinates[1].toFixed(5)}, ${fountain.coordinates[0].toFixed(5)}</dd></div>
      <div><dt>${t("source")}</dt><dd>${t("fountainSource")}</dd></div>
    </dl>
    <div className="map-popup-actions">${fountain.trailIds.map(id => {
      const trail = passports.find(item => item.id === id);
      return trail ? html`<button key=${id} type="button" onClick=${() => onOpenPassport(id, fountain.poiId)}><i className="map-popup-swatch" aria-hidden="true" style=${{ background: passportColor(trail) }}></i>${language === "en" ? trail.short_en : trail.short_bg}</button>` : null;
    })}</div>
  </div>`;
}

function TrailFacts({ feature, language, t }) {
  const props = feature.properties;
  const rows = [
    ["trailFrom", props.from], ["trailTo", props.to],
    ["markedTrailDistance", `${formatNumber(props.length_km, language, 2)} ${t("kilometreUnit")}`],
    ["markedTrailNetwork", props.network ? t(networks[props.network]) : null],
    ["hutOperator", props.operator],
  ];
  // Explain loose line ends: a cut at the park buffer or a gap in the OSM relation.
  const notes = [
    props.clipped ? t("trailClippedNote") : null,
    props.piece_count > 1 ? t("trailPiecesNote", { count: props.piece_count }) : null,
  ].filter(Boolean);
  return html`<div className="map-popup-body">
    <dl className="map-popup-facts">${rows.filter(([, value]) => value).map(([label, value]) => html`<div key=${label}><dt>${t(label)}</dt><dd>${value}</dd></div>`)}</dl>
    ${notes.length ? html`<ul className="map-popup-notes">${notes.map(note => html`<li key=${note}>${note}</li>`)}</ul>` : null}
    <div className="map-popup-actions">
      <a href=${props.wmt_url} target="_blank" rel="noopener noreferrer">${t("showInWaymarked")}</a>
      <a href=${props.osm_url} target="_blank" rel="noopener noreferrer">${t("showInOsm")}</a>
    </div>
  </div>`;
}

// Seats per chair or cabin, as OSM records them for the lift's kind.
const SEAT_LABELS = { chair_lift: "liftSeatsChair", gondola: "liftSeatsCabin", cable_car: "liftSeatsCabin", mixed_lift: "liftSeatsCabin" };

function LiftFacts({ lift, source, language, t }) {
  const props = lift.properties;
  const length = props.length_m >= 1000 ? `${formatNumber(props.length_m / 1000, language, 2)} ${t("kilometreUnit")}` : `${formatNumber(props.length_m, language, 0)} ${t("metreUnit")}`;
  const rows = [
    ["liftLength", length],
    props.occupancy ? [SEAT_LABELS[props.kind] ?? "liftSeats", formatNumber(props.occupancy, language, 0)] : null,
    props.capacity_per_hour ? ["liftCapacity", t("liftCapacityValue", { count: formatNumber(props.capacity_per_hour, language, 0) })] : null,
  ].filter(Boolean);
  return html`<div className="map-popup-body">
    <p className=${`map-popup-lift-status ${props.status}`}><i aria-hidden="true"></i><strong>${t(props.status === "open" ? "liftOpen" : "liftClosed")}</strong>
      ${source ? html`<small className="map-popup-source">${language === "en" ? source.label_en : source.label_bg}</small>` : null}</p>
    <dl className="map-popup-facts">${rows.map(([label, value]) => html`<div key=${label}><dt>${t(label)}</dt><dd>${value}</dd></div>`)}</dl>
    <div className="map-popup-actions"><a href=${props.osm_url} target="_blank" rel="noopener noreferrer">${t("showInOsm")}</a></div>
  </div>`;
}

/** The lift's chair, cabin or tow glyph, drawn like the icons of the other cards. */
function LiftIcon({ kind, size }) {
  return html`<svg viewBox="0 0 24 24" width=${size} height=${size} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"
    aria-hidden="true" dangerouslySetInnerHTML=${{ __html: liftGlyph(kind) }}></svg>`;
}

function popupTitle(popup, language, t) {
  const { feature, kind } = popup;
  if (kind === "passport") return language === "en" ? feature.name_en : feature.name_bg;
  if (kind === "fountain") return feature.title_bg.split(",")[0];
  if (kind === "hazard") return t(`hazardType_${feature.type}`);
  if (kind === "approach") return t("approachTitle", { hut: popup.hut ? placeName(popup.hut, language) : "—", peak: popup.peak ? placeName(popup.peak, language) : "—" });
  return placeName(feature, language) || feature.properties.ref || t("markedTrail");
}

export function MapPopup({ popup, embedded, popupRef, onClose, onApproach, language, hutIndex, peaks, routes,
  passports = [], passportLinks, along, onPlace, onOpenPassport, onChooseApproach, onResolveHazard }) {
  const t = (key, values) => translate(language, key, values);
  const { feature, kind } = popup, isHut = kind === "hut", isTrail = kind === "trail", isLift = kind === "lift";
  const props = feature.properties ?? {};
  const title = popupTitle(popup, language, t);
  const otherLanguage = language === "bg" ? "en" : "bg";
  const alternateName = isHut || isTrail || isLift ? props[`name_${otherLanguage}`] : null;
  const date = isHut ? latestCheckedDate(props.details) : null;
  const Icon = { hut: props.kind === "shelter" ? Tent : House, fountain: Droplets, hazard: TriangleAlert, passport: Footprints }[kind];
  const kindSource = isHut ? props.details.kind : null;
  const kindLabel = { hut: isHut ? hutKindKey(feature) : null, trail: "markedTrail", passport: "passportLayerOne", approach: "modelledApproach", fountain: "passportKind_fountain", hazard: "hazardTitle", lift: isLift ? `liftKind_${props.kind}` : null }[kind];
  const accent = kind === "trail" ? trailColor(props.colour) : kind === "passport" ? passportColor(feature) : kind === "hazard" ? HAZARD_LEVEL_COLORS[feature.level] : kind === "approach" ? "#f3efe4" : isLift ? LIFT_COLORS[props.status] : undefined;
  const body = {
    hut: () => html`<${HutFacts} hut=${feature} language=${language} t=${t} approaches=${hutIndex.get(props.id)?.approaches || []}
        peaks=${peaks} routes=${routes} onApproach=${onApproach} passportLinks=${passportLinks} onPassport=${onOpenPassport}/>`,
    trail: () => html`<${TrailFacts} feature=${feature} language=${language} t=${t}/>`,
    passport: () => html`<${PassportFacts} trail=${feature} language=${language} t=${t} along=${along} onPlace=${onPlace} onOpenPassport=${onOpenPassport}/>`,
    approach: () => html`<${ApproachFacts} route=${feature} language=${language} t=${t} peak=${popup.peak} hut=${popup.hut} along=${along} onPlace=${onPlace} onChoose=${onChooseApproach}/>`,
    fountain: () => html`<${FountainFacts} fountain=${feature} language=${language} t=${t} passports=${passports} onOpenPassport=${onOpenPassport}/>`,
    hazard: () => html`<${HazardFacts} t=${t} language=${language} signal=${feature} onResolve=${onResolveHazard}/>`,
    lift: () => html`<${LiftFacts} lift=${feature} source=${popup.source} language=${language} t=${t}/>`,
  }[kind];
  const footnote = { hut: "hutConditions", trail: "markedTrailNote", passport: "passportPopupNote", approach: "approachPopupNote", fountain: "fountainNote", hazard: "hazardLocalOnly", lift: "liftPopupNote" }[kind];
  return html`<section ref=${popupRef}
    className=${`map-popup ${embedded ? "map-popup--embedded" : "map-popup--anchored"}`}
    data-kind=${kind}
    role="dialog" aria-modal="false" aria-labelledby="map-popup-title"
    style=${accent ? { "--trail-color": accent } : undefined}>
    <div className="map-popup-card">
      <header className="map-popup-header">
        ${isLift ? html`<span className="map-popup-kind-icon"><${LiftIcon} kind=${props.kind} size=${22}/></span>` : Icon ? html`<span className="map-popup-kind-icon"><${Icon} size=${22} aria-hidden="true"/></span>` : null}
        <div className="map-popup-titles">
          <span className="map-popup-kind">${t(kindLabel)}${isTrail && props.ref && props.ref !== title ? ` · ${props.ref}` : ""}${kindSource ? html` <${Source} record=${kindSource} language=${language} t=${t}/>` : null}</span>
          <h2 id="map-popup-title" tabIndex="-1">${title}</h2>
          ${alternateName && alternateName !== title ? html`<p lang=${otherLanguage}>${alternateName}</p>` : null}
        </div>
        ${isHut && Number.isFinite(props.elevation_m) ? html`<span className="map-popup-elevation">${formatNumber(props.elevation_m, language, 0)} ${t("metreUnit")}</span>` : null}
        <button className="map-popup-close" type="button" onClick=${onClose} aria-label=${t("close")}><${X} size=${19} aria-hidden="true"/></button>
      </header>
      ${body()}
      <footer className="map-popup-footer">
        ${isHut || isTrail || isLift || kind === "approach" ? html`<a href=${OSM_COPYRIGHT} target="_blank" rel="noopener noreferrer">${t("dataOsmCredit")}</a>` : null}
        ${date ? html`<span>${t("hutManualDate", { date: formatCheckedDate(date, language) })}</span>` : null}
        <span>${t(footnote)}</span>
      </footer>
    </div>
  </section>`;
}

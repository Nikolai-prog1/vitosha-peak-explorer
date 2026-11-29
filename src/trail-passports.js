// Trail passports: the field surveys of Vitosha trails (Bulgarian Avalanche
// Association) with their recorded GPX line, points on the route and reported
// problems. The file is optional: the explorer works without it.
import React, { useEffect, useRef, useState } from "react";
import htm from "htm";
import { ChevronRight, ExternalLink, Footprints, TriangleAlert, X } from "@vitosha/icons";
import { requestJson } from "./requests.js?v=vitosha-planning-20261005";

const html = htm.bind(React.createElement);
function Icon({ component: Component, size = 16 }) { return html`<${Component} size=${size} strokeWidth=${1.9} aria-hidden="true" />`; }

const SEVERITY_COLORS = { low: "#e9c03a", "low-medium": "#f08c2e", medium: "#e2582b", "medium-high": "#c62828", high: "#b71c1c" };
// Small white glyphs (24-unit paths) drawn inside the coloured point marker.
const FLAG = "M6 21V4m0 0h11l-2.5 4L17 12H6";
const KIND_GLYPHS = {
  start: FLAG, finish: FLAG, restaurant: "M7 3v8m-2.5-8v5a2.5 2.5 0 0 0 5 0V3M7 11v10M17 3c-2 1-3 4-3 7h3v11",
  fountain: "M12 3c3 4.5 5.5 7.3 5.5 10.5a5.5 5.5 0 0 1-11 0C6.5 10.3 9 7.5 12 3Z",
  rest_area: "M4 10h16M6 10v9m12-9v9M4 15h16", sport_area: "M4 10h16M6 10v9m12-9v9M4 15h16",
  junction: "M12 21V3m0 4h6l2 2-2 2h-6m0 2H6l-2 2 2 2h6",
  bridge: "M3 17h18M5 17v-3a7 7 0 0 1 14 0v3", viewpoint: "M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  landmark: "m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z",
};

function isLonLat(value) {
  return Array.isArray(value) && value.length >= 2 && value.slice(0, 2).every(Number.isFinite)
    && value[0] > 22.9 && value[0] < 23.6 && value[1] > 42.4 && value[1] < 42.8;
}

export function validateTrailPassports(document) {
  if (!document || document.schema_version !== 1 || document.crs !== "EPSG:4326" || !Array.isArray(document.trails)) throw new Error("Invalid trail passports");
  for (const trail of document.trails) {
    if (typeof trail.id !== "string" || typeof trail.name_bg !== "string" || !/^#[0-9a-f]{6}$/i.test(trail.color)) throw new Error("Invalid trail passport");
    if (!Array.isArray(trail.track?.coordinates) || trail.track.coordinates.length < 2 || !trail.track.coordinates.every(isLonLat)) throw new Error("Invalid passport track");
    if (!Array.isArray(trail.pois) || trail.pois.some(poi => typeof poi.id !== "string" || (poi.coordinates !== null && !isLonLat(poi.coordinates)))) throw new Error("Invalid passport points");
  }
  return document;
}

export async function loadTrailPassports({ base, signal }) {
  return validateTrailPassports(await requestJson(`${base}/trail-passports.json`, { signal, maxBytes: 1024 * 1024 }));
}

export function passportName(trail, language, short = false) {
  return language === "en" ? trail[short ? "short_en" : "name_en"] : trail[short ? "short_bg" : "name_bg"];
}

/** One map marker element for a passport point (amenity) or a reported problem. */
export function makePassportMarkerElement(poi, trail, selected) {
  const element = document.createElement("button");
  element.type = "button";
  element.tabIndex = -1; // The passport menu lists every point with a keyboard equivalent.
  const issue = poi.group === "issue";
  element.className = `map-passport-marker ${issue ? "issue" : "point"} kind-${poi.kind}${selected ? " selected" : ""}`;
  element.style.setProperty("--passport-color", issue ? SEVERITY_COLORS[poi.severity] ?? "#e9c03a" : trail.color);
  element.innerHTML = issue
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 22 20H2Z" fill="var(--passport-color)" stroke="#1b1b1b" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 9v5M12 16.6v.4" stroke="#1b1b1b" stroke-width="2.2" stroke-linecap="round"/></svg>'
    : `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="var(--passport-color)" stroke="#fff" stroke-width="2"/><g transform="translate(5.4 5.4) scale(.55)"><path d="${KIND_GLYPHS[poi.kind] ?? "M12 12h.01"}" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></g></svg>`;
  return element;
}

function metres(value, t) { return Number.isFinite(value) ? `${value.toLocaleString("bg-BG")} ${t("metreUnit")}` : "—"; }

function PoiCard({ t, language, poi, onClose }) {
  const issue = poi.group === "issue", ref = useRef(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [poi.id]);
  return html`<section ref=${ref} className="passport-poi" aria-live="polite">
    <header>
      <span className=${`passport-poi-kind ${issue ? "issue" : ""}`}>${issue ? html`<${Icon} component=${TriangleAlert} size=${13}/>` : null}${t(`passportKind_${poi.kind}`)}</span>
      <button type="button" className="passport-close" aria-label=${t("passportClosePoint")} title=${t("passportClosePoint")} onClick=${onClose}><${Icon} component=${X} size=${14}/></button>
    </header>
    <h4>${poi.title_bg}${poi.part ? html` <small>(${poi.part})</small>` : null}</h4>
    ${poi.description_bg ? html`<p>${poi.description_bg}</p>` : null}
    <dl>
      ${poi.elevation_m ? html`<div><dt>${t("altitude")}</dt><dd>${metres(poi.elevation_m, t)}</dd></div>` : null}
      ${poi.along_track_km !== null && poi.along_track_km !== undefined ? html`<div><dt>${t("passportAlong")}</dt><dd>${poi.along_track_km.toLocaleString(language === "en" ? "en-GB" : "bg-BG")} ${t("kilometreUnit")}</dd></div>` : null}
      ${issue ? html`<div><dt>${t("passportSeverity")}</dt><dd>${poi.severity_bg ?? "—"}</dd></div><div><dt>${t("passportResolved")}</dt><dd>${t(poi.resolved ? "passportYes" : "passportNo")}</dd></div>` : null}
      <div><dt>${t("passportGps")}</dt><dd>${poi.source_coordinates}</dd></div>
    </dl>
    ${poi.coordinate_issue === "repeated_placeholder" ? html`<p className="passport-warning">${t("passportPlaceholder")}</p>` : null}
    ${poi.coordinate_issue === "off_track" ? html`<p className="passport-note">${t("passportOffTrack", { m: poi.distance_from_track_m })}</p>` : null}
    ${language === "en" ? html`<p className="passport-note">${t("passportBulgarianOnly")}</p>` : null}
  </section>`;
}

function TrailDetails({ t, language, trail, showIssues, onShowIssues, onPoi, selectedPoi, onClosePoi, onFocus }) {
  const facts = trail.facts, numberLocale = language === "en" ? "en-GB" : "bg-BG";
  const points = trail.pois.filter(poi => poi.group === "point"), issues = trail.pois.filter(poi => poi.group === "issue");
  const placeholders = trail.pois.filter(poi => poi.coordinate_issue === "repeated_placeholder").length;
  const [list, setList] = useState(null);
  useEffect(() => setList(null), [trail.id]);
  const listed = list === "issues" ? issues : list === "points" ? points : [];
  return html`<div className="passport-details">
    <dl className="passport-facts">
      <div><dt>${t("passportLength")}</dt><dd>${facts.length_km.toLocaleString(numberLocale)} ${t("kilometreUnit")}</dd></div>
      <div><dt>${t("passportAscent")}</dt><dd>${facts.ascent_m} ${t("metreUnit")}</dd></div>
      <div><dt>${t("passportTime")}</dt><dd>${facts.duration_h} ${t("passportHours")}</dd></div>
      <div><dt>${t("passportLevel")}</dt><dd>${facts.difficulty} · ${language === "en" ? facts.difficulty_en : facts.difficulty_bg}</dd></div>
      <div><dt>${t("passportElevation")}</dt><dd>${facts.elevation_min_m}–${facts.elevation_max_m} ${t("metreUnit")}</dd></div>
      <div><dt>${t("passportSeason")}</dt><dd>${language === "en" ? facts.season_en : facts.season_bg}</dd></div>
    </dl>
    <p className="passport-description">${language === "en" ? trail.description_en : trail.description_bg}</p>
    ${trail.notice_bg ? html`<details className="passport-more"><summary>${t("passportMore")}</summary>
      <p>${language === "en" ? trail.notice_en : trail.notice_bg}</p>
      ${trail.history_bg ? html`<p>${trail.history_bg}</p>` : null}
      <p><strong>${t("passportMarking")}:</strong> ${(language === "en" ? trail.marking_en : trail.marking_bg).join("; ")}</p>
      <p><strong>${t("passportTrailheads")}:</strong></p>
      <ul>${trail.trailheads.map(head => html`<li key=${head.maps_url}>${language === "en" ? head.name_en : head.name_bg} <a href=${head.maps_url} target="_blank" rel="noopener noreferrer" aria-label=${t("passportOpenMaps")}><${Icon} component=${ExternalLink} size=${12}/></a></li>`)}</ul>
      <p className="passport-note">${t("passportUpdated", { date: trail.status_updated.split("-").reverse().join(".") })} · ${t("passportGpxNote", { points: trail.track.recorded_points.toLocaleString(numberLocale), km: trail.track.measured_length_km.toLocaleString(numberLocale), offset: trail.track.passport_points_median_offset_m })}</p>
    </details>` : null}
    <div className="passport-actions">
      <button type="button" className=${list === "points" ? "active" : ""} aria-pressed=${list === "points"} onClick=${() => setList(list === "points" ? null : "points")}>${t("passportPoints", { count: points.length })}</button>
      <button type="button" className=${list === "issues" ? "active" : ""} aria-pressed=${list === "issues"} onClick=${() => setList(list === "issues" ? null : "issues")}><${Icon} component=${TriangleAlert} size=${13}/>${t("passportIssues", { count: issues.filter(poi => !poi.part || poi.part.startsWith("1/")).length })}</button>
      <button type="button" onClick=${onFocus}>${t("passportFocus")}</button>
    </div>
    <label className="passport-toggle"><input type="checkbox" checked=${showIssues} onChange=${event => onShowIssues(event.target.checked)}/>${t("passportShowIssues")}</label>
    ${listed.length ? html`<ol className="passport-list">${listed.map(poi => html`<li key=${poi.id}>
      <button type="button" className=${poi.id === selectedPoi?.id ? "selected" : ""} onClick=${() => onPoi(poi)}>
        <span className=${`passport-dot ${poi.group}`} style=${{ "--passport-color": poi.group === "issue" ? SEVERITY_COLORS[poi.severity] ?? "#e9c03a" : trail.color }}></span>
        <span>${poi.title_bg}${poi.part ? ` (${poi.part})` : ""}</span>
        <small>${poi.coordinates ? (poi.along_track_km !== null ? `${poi.along_track_km.toLocaleString(numberLocale)} ${t("kilometreUnit")}` : "") : t("passportNoLocation")}</small>
      </button></li>`)}</ol>` : null}
    ${list === "issues" && placeholders ? html`<p className="passport-warning">${t("passportPlaceholderCount", { count: placeholders })}</p>` : null}
    ${selectedPoi ? html`<${PoiCard} t=${t} language=${language} poi=${selectedPoi} onClose=${onClosePoi}/>` : null}
    <p className="passport-source">${t("passportSource", { author: "Верадина Начева" })}</p>
  </div>`;
}

/** The left-panel entry: as wide as the summits/huts switch above it; opens the right panel. */
export function TrailPassportButton({ t, open, onToggle }) {
  return html`<button type="button" className=${`v2-passport-button${open ? " open" : ""}`} aria-expanded=${open} aria-controls="passport-panel" onClick=${() => onToggle(!open)}>
    <${Icon} component=${Footprints} size=${17}/><span>${t("passportButton")}</span><${Icon} component=${ChevronRight} size=${16}/>
  </button>`;
}

/** The right-hand panel with the trail list and the chosen trail's details. */
export function TrailPassportPanel({ t, language, passports, open, onClose, activeTrailId, onSelectTrail, showIssues, onShowIssues, selectedPoi, onPoi, onClosePoi, onFocus, mapReady, inert }) {
  const trails = passports?.trails ?? [];
  const active = trails.find(trail => trail.id === activeTrailId) ?? null;
  // Always mounted (hidden when closed) so the map's camera framing knows to keep the route clear of it.
  return html`<aside id="passport-panel" className="passport-panel" data-map-occluder hidden=${!open} inert=${inert} aria-labelledby="passport-panel-title">
    <header className="passport-panel-head">
      <${Icon} component=${Footprints} size=${18}/>
      <h2 id="passport-panel-title">${t("passportButton")}</h2>
      <button type="button" className="passport-close" aria-label=${t("passportClosePanel")} title=${t("passportClosePanel")} onClick=${onClose}><${Icon} component=${X} size=${16}/></button>
    </header>
    <div className="passport-body">
      ${passports === null ? html`<p className="passport-note">${t("passportLoading")}</p>` : passports === false ? html`<p className="passport-warning">${t("passportUnavailable")}</p>` : html`<ul className="passport-trails">${trails.map(trail => html`<li key=${trail.id}>
        <button type="button" className=${trail.id === activeTrailId ? "active" : ""} aria-pressed=${trail.id === activeTrailId} disabled=${!mapReady}
          onClick=${() => onSelectTrail(trail.id === activeTrailId ? null : trail.id)}>
          <i className="passport-swatch" style=${{ background: trail.color }}></i>
          <span><strong>${passportName(trail, language, true)}</strong><small>${trail.facts.length_km.toLocaleString(language === "en" ? "en-GB" : "bg-BG")} ${t("kilometreUnit")} · ↑${trail.facts.ascent_m} ${t("metreUnit")} · ${trail.facts.difficulty}${trail.route_type === "loop" ? ` · ${t("passportLoop")}` : ""}</small></span>
        </button></li>`)}</ul>`}
      ${active ? html`<h3 className="passport-title">${passportName(active, language)}</h3><${TrailDetails} t=${t} language=${language} trail=${active} showIssues=${showIssues} onShowIssues=${onShowIssues}
        onPoi=${onPoi} selectedPoi=${selectedPoi} onClosePoi=${onClosePoi} onFocus=${onFocus}/>` : null}
    </div>
  </aside>`;
}

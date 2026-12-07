// Trail passports: the field surveys of Vitosha trails (Bulgarian Avalanche
// Association) with their recorded GPX line, points on the route and reported
// problems. The file is optional: the explorer works without it.
import React, { useEffect, useRef } from "react";
import htm from "htm";
import { ChevronRight, Footprints, X } from "@vitosha/icons";
import { requestJson } from "./requests.js?v=vitosha-planning-20261005";
import { inkOn, passportColor } from "./route-colors.js?v=vitosha-layers-20261207";
import { House, Mountain, Tent } from "@vitosha/icons";

const html = htm.bind(React.createElement);
function Icon({ component: Component, size = 16 }) { return html`<${Component} size=${size} strokeWidth=${1.9} aria-hidden="true" />`; }

const SEVERITY_COLORS = { low: "#e9c03a", "low-medium": "#f08c2e", medium: "#e2582b", "medium-high": "#c62828", high: "#b71c1c" };
// Small glyphs (24-unit paths) for the point markers and the passport table.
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

function glyphPath(kind) { return KIND_GLYPHS[kind] ?? "M12 12h.01"; }

/** One map marker element for a passport point (amenity) or a reported problem. */
export function makePassportMarkerElement(poi, trail, selected) {
  const element = document.createElement("button");
  element.type = "button";
  element.tabIndex = -1; // The passport panel lists every point with a keyboard equivalent.
  const issue = poi.group === "issue";
  element.className = `map-passport-marker ${issue ? "issue" : "point"} kind-${poi.kind}${selected ? " selected" : ""}`;
  const color = issue ? SEVERITY_COLORS[poi.severity] ?? "#e9c03a" : passportColor(trail), ink = inkOn(color);
  element.style.setProperty("--passport-color", color);
  element.innerHTML = issue
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 22 20H2Z" fill="var(--passport-color)" stroke="#1b1b1b" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 9v5M12 16.6v.4" stroke="#1b1b1b" stroke-width="2.2" stroke-linecap="round"/></svg>'
    : `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="var(--passport-color)" stroke="${ink === "#ffffff" ? "#fff" : "#1b1b1b"}" stroke-width="2"/><g transform="translate(5.4 5.4) scale(.55)"><path d="${glyphPath(poi.kind)}" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></g></svg>`;
  return element;
}

const numberLocale = language => language === "en" ? "en-GB" : "bg-BG";
const formatKm = (value, language) => value.toLocaleString(numberLocale(language), { maximumFractionDigits: 2 });
const dottedDate = iso => iso.split("-").reverse().join(".");
// "42°35.1480'N, 23°21.5670'E" -> latitude and longitude on two short lines.
const gpsLines = text => text.split(/,\s*/);

/** Elevation profile of the recorded track, in the place of the passport's "Профил на трасето". */
function ElevationProfile({ t, language, trail }) {
  const coordinates = trail.track.coordinates.filter(point => Number.isFinite(point[2]));
  if (coordinates.length < 2) return null;
  const toRad = Math.PI / 180, distances = [0];
  for (let i = 1; i < coordinates.length; i += 1) {
    const [lon1, lat1] = coordinates[i - 1], [lon2, lat2] = coordinates[i];
    const dx = (lon2 - lon1) * toRad * Math.cos((lat1 + lat2) / 2 * toRad), dy = (lat2 - lat1) * toRad;
    distances.push(distances[i - 1] + Math.hypot(dx, dy) * 6371.0088);
  }
  const total = distances.at(-1), heights = coordinates.map(point => point[2]);
  const minimum = Math.min(...heights), maximum = Math.max(...heights);
  const low = Math.floor(minimum / 100) * 100, high = Math.ceil(maximum / 100) * 100;
  const width = 340, height = 112, left = 32, right = 6, bottom = 16, top = 16;
  const x = km => left + km / total * (width - left - right);
  const y = metres => top + (high - metres) / (high - low) * (height - top - bottom);
  const line = coordinates.map((point, index) => `${index ? "L" : "M"}${x(distances[index]).toFixed(1)},${y(point[2]).toFixed(1)}`).join("");
  const summit = heights.indexOf(maximum), ticks = [low, Math.round((low + high) / 200) * 100, high];
  const kmStep = total > 8 ? 2 : 1;
  const kmTicks = Array.from({ length: Math.floor(total / kmStep) + 1 }, (_, index) => index * kmStep);
  const start = trail.pois.find(poi => poi.kind === "start"), finish = trail.pois.find(poi => poi.kind === "finish");
  const label = poi => poi ? poi.title_bg.replace(/\s*\((начало|финал|старт\/ финал|старт\/финал)\)/, "") : "";
  return html`<figure className="pp-profile">
    <svg viewBox=${`0 0 ${width} ${height}`} role="img" aria-label=${t("ppProfileLabel", { km: formatKm(trail.track.measured_length_km, language), low: Math.round(minimum), high: Math.round(maximum) })}>
      ${ticks.map(tick => html`<g key=${tick}><line x1=${left} x2=${width - right} y1=${y(tick)} y2=${y(tick)} className="pp-grid"/><text x=${left - 4} y=${y(tick) + 3} textAnchor="end">${tick}</text></g>`)}
      ${kmTicks.map(km => html`<text key=${km} x=${x(km)} y=${height - 3} textAnchor="middle">${km} km</text>`)}
      <path d=${`${line}L${x(total)},${height - bottom}L${x(0)},${height - bottom}Z`} className="pp-area" style=${{ fill: passportColor(trail) }}/>
      <path d=${line} className="pp-line" style=${{ stroke: passportColor(trail) }}/>
      <circle cx=${x(distances[summit])} cy=${y(maximum)} r="3" className="pp-summit"/>
      <text x=${Math.min(x(distances[summit]), width - 70)} y=${y(maximum) - 5} className="pp-peak-label" textAnchor="middle">${Math.round(maximum)} m</text>
      ${start ? html`<text x=${left + 4} y=${y(heights[0]) - 5} className="pp-end-label">${label(start)}</text>` : null}
      ${finish && trail.route_type !== "loop" ? html`<text x=${width - right - 2} y=${y(heights.at(-1)) + 14} className="pp-end-label" textAnchor="end">${label(finish)}</text>` : null}
    </svg>
    <figcaption>${formatKm(trail.track.measured_length_km, language)} ${t("kilometreUnit")} · ${t("ppProfileCaption")}</figcaption>
  </figure>`;
}

// A chosen point or problem flashes twice in the passport so the eye finds it after a map click.
function useFlash(ref, selected, flash) {
  useEffect(() => {
    if (!selected || !ref.current) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    ref.current.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
    if (reduced || typeof ref.current.animate !== "function") return;
    const animation = ref.current.animate([{ backgroundColor: "rgba(255, 196, 0, 0.55)" }, { backgroundColor: "rgba(255, 196, 0, 0)" }], { duration: 650, iterations: 2, easing: "ease-out" });
    return () => animation.cancel();
  }, [selected, flash]);
}

function PointRow({ t, trail, poi, selected, flash, onPoi }) {
  const ref = useRef(null);
  useFlash(ref, selected, flash);
  return html`<tr ref=${ref} className=${selected ? "selected" : ""} onClick=${() => onPoi(poi)}>
    <td><svg className="pp-kind" viewBox="0 0 24 24" aria-hidden="true"><path d=${glyphPath(poi.kind)} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg></td>
    <td><button type="button" onClick=${event => { event.stopPropagation(); onPoi(poi); }}>${poi.title_bg}</button><small>${poi.description_bg}</small>
      ${poi.coordinate_issue === "repeated_placeholder" ? html`<small className="pp-flag">${t("ppPlaceholderShort")}</small>` : null}</td>
    <td>${poi.elevation_m?.toLocaleString("bg-BG") ?? "—"}</td>
    <td>${gpsLines(poi.source_coordinates).map(line => html`<span key=${line}>${line}</span>`)}</td>
  </tr>`;
}

/** A problem with several coordinates is one passport card; each coordinate is its own map point. */
function issueCards(issues) {
  const cards = new Map();
  for (const poi of issues) {
    const key = `${poi.title_bg}|${poi.pdf_page}|${poi.description_bg}`;
    if (!cards.has(key)) cards.set(key, { key, first: poi, parts: [] });
    cards.get(key).parts.push(poi);
  }
  return [...cards.values()];
}

function IssueCard({ t, card, selectedPoi, flash, onPoi }) {
  const { first, parts } = card, ref = useRef(null);
  const selected = parts.some(poi => poi.id === selectedPoi?.id);
  useFlash(ref, selected, flash);
  const located = parts.find(poi => poi.coordinates);
  return html`<article ref=${ref} className=${`pp-issue${selected ? " selected" : ""}`} style=${{ "--severity": SEVERITY_COLORS[first.severity] ?? "#c9cfc9" }}>
    <header><h4><button type="button" disabled=${!located} onClick=${() => onPoi(located)}>${first.title_bg}</button></h4><span className="pp-badge">${t("ppResolved")}: ${t(first.resolved ? "passportYes" : "passportNo")}</span></header>
    <dl>
      <dt>${t("ppCoordinates")}</dt>
      <dd>${parts.map(poi => poi.coordinates
        ? html`<button key=${poi.id} type="button" className=${`pp-coord${poi.id === selectedPoi?.id ? " active" : ""}`} onClick=${() => onPoi(poi)}>${poi.source_coordinates}</button>`
        : html`<span key=${poi.id} className="pp-coord missing" title=${t("passportPlaceholder")}>${poi.source_coordinates} · ${t("ppPlaceholderShort")}</span>`)}</dd>
      ${first.severity_bg ? html`<dt>${t("ppSeverity")}</dt><dd>${first.severity_bg}</dd>` : null}
      <dt>${t("ppDescription")}</dt><dd>${first.description_bg}</dd>
    </dl>
  </article>`;
}

const PLACE_ICONS = { peak: Mountain, hut: House, shelter: Tent };

/** One drop-down for the problems: the chosen one opens as a card below it. */
function IssuePicker({ t, cards, selectedPoi, flash, onPoi }) {
  const selected = cards.find(card => card.parts.some(poi => poi.id === selectedPoi?.id)) ?? null;
  const groups = new Map();
  for (const card of cards) {
    const kind = card.first.kind;
    if (!groups.has(kind)) groups.set(kind, []);
    groups.get(kind).push(card);
  }
  const choose = key => {
    const card = cards.find(item => item.key === key);
    if (card) onPoi(card.parts.find(poi => poi.coordinates) ?? card.first);
  };
  return html`<div className="pp-issue-picker">
    <label><span>${t("ppIssuePick", { count: cards.length })}</span>
      <select value=${selected?.key ?? ""} onChange=${event => choose(event.target.value)}>
        <option value="" disabled>${t("ppIssueChoose")}</option>
        ${[...groups].map(([kind, list]) => html`<optgroup key=${kind} label=${`${t(`passportKind_${kind}`)} (${list.length})`}>
          ${list.map(card => html`<option key=${card.key} value=${card.key}>${card.first.title_bg}${card.first.severity_bg ? ` · ${card.first.severity_bg}` : ""}</option>`)}
        </optgroup>`)}
      </select></label>
    ${selected ? html`<${IssueCard} t=${t} card=${selected} selectedPoi=${selectedPoi} flash=${flash} onPoi=${onPoi}/>` : null}
  </div>`;
}

function PassportSheet({ t, language, trail, showIssues, onShowIssues, onPoi, selectedPoi, flash, onFocus, along = [], onPlace }) {
  const facts = trail.facts;
  const points = trail.pois.filter(poi => poi.group === "point");
  const cards = issueCards(trail.pois.filter(poi => poi.group === "issue"));
  const placeholders = trail.pois.filter(poi => poi.coordinate_issue === "repeated_placeholder").length;
  const level = Number(facts.difficulty.slice(1));
  const starts = trail.trailheads.filter(head => head.role === "start"), finishes = trail.trailheads.filter(head => head.role === "finish");
  const amenity = (key, label) => html`<li className=${trail.amenities[key] ? "yes" : "no"}>${t(label)} ${trail.amenities[key] ? "✓" : "✕"}</li>`;
  const heads = (list, single, plural) => list.length ? html`<${React.Fragment}><h5>${t(list.length > 1 ? plural : single)}:</h5><ul className="pp-links">${list.map(item => html`<li key=${item.maps_url}>${language === "en" ? item.name_en : item.name_bg}: <a href=${item.maps_url} target="_blank" rel="noopener noreferrer">${item.maps_url.replace("https://", "")}</a></li>`)}</ul></${React.Fragment}>` : null;
  return html`<div className="pp-sheet">
    <dl className="pp-stats">
      <div><dt>↔ ${t("passportLength")}</dt><dd>${facts.length_km.toLocaleString("bg-BG")} ${t("kilometreUnit")}</dd></div>
      <div><dt>↑ ${t("passportAscent")}</dt><dd>${facts.ascent_m} ${t("metreUnit")}</dd></div>
      <div><dt>↓ ${t("ppDescent")}</dt><dd>${facts.descent_m} ${t("metreUnit")}</dd></div>
      <div><dt>◷ ${t("passportTime")}</dt><dd>${facts.duration_h} ${t("passportHours")}</dd></div>
      <div><dt>⛰ ${t("ppAltitude")}</dt><dd>${facts.elevation_min_m} m → ${facts.elevation_max_m} m</dd></div>
      <div><dt>☆ ${t("passportLevel")}</dt><dd>${facts.difficulty} <small>${language === "en" ? facts.difficulty_en : facts.difficulty_bg}</small><span className="pp-dots" role="img" aria-label=${`${level} / 6`}>${[1, 2, 3, 4, 5, 6].map(dot => html`<i key=${dot} className=${dot <= level ? "on" : ""}></i>`)}</span></dd></div>
      <div><dt>☼ ${t("passportSeason")}</dt><dd>${language === "en" ? facts.season_en : facts.season_bg}</dd></div>
    </dl>
    <div className="pp-body">
      <h3>${t("ppDescriptionTitle")}</h3>
      <p className="pp-text">${trail.description_bg}</p>
      <p><strong>${t("ppDifficulty")}:</strong> ${facts.difficulty} (${language === "en" ? facts.difficulty_en : facts.difficulty_bg})</p>
      <h5>${t("ppMarking")}:</h5>
      <div className="pp-marking"><ul>${trail.marking_bg.map(item => html`<li key=${item}>${item}</li>`)}</ul><i style=${{ "--marking": trail.marking_swatch ?? "#ffffff" }}></i></div>
      ${heads(starts, "ppStart", "ppStarts")}
      ${heads(finishes, "ppFinish", "ppFinish")}
      <ul className="pp-amenities">${amenity("fountain", "passportKind_fountain")}${amenity("rest_area", "passportKind_rest_area")}${amenity("hut", "passportKind_hut")}${amenity("shelter", "ppShelter")}</ul>
      ${along.length ? html`<${React.Fragment}><h5>${t("ppAlongRoute")}:</h5><ul className="pp-along">${along.map(place => html`<li key=${place.id}>
        <button type="button" onClick=${() => onPlace(place)}>${PLACE_ICONS[place.kind] ? html`<${Icon} component=${PLACE_ICONS[place.kind]} size=${14}/>` : null}<span>${place.label}</span><small>${t(place.kindLabel)}</small></button></li>`)}</ul></${React.Fragment}>` : null}
      <div className="pp-buttons">
        <a className="pp-gpx" href=${trail.gpx_link} target="_blank" rel="noopener noreferrer">${t("ppDownloadGpx")}</a>
        <button type="button" className="pp-show" onClick=${onFocus}>${t("passportFocus")}</button>
      </div>

      <h3>${t("ppPointsTitle")}</h3>
      <table className="pp-table">
        <thead><tr><th></th><th>${t("ppObject")}</th><th>${t("ppElevationShort")}</th><th>${t("ppGps")}</th></tr></thead>
        <tbody>${points.map(poi => html`<${PointRow} key=${poi.id} t=${t} trail=${trail} poi=${poi} selected=${poi.id === selectedPoi?.id} flash=${flash} onPoi=${onPoi}/>`)}</tbody>
      </table>

      <h3>${t("ppProfileTitle")}</h3>
      <${ElevationProfile} t=${t} language=${language} trail=${trail}/>

      <h3>${t("ppMoreTitle")}</h3>
      <div className="pp-box"><p>${trail.notice_bg}</p>${trail.history_bg ? html`<p>${trail.history_bg}</p>` : null}</div>

      <div className="pp-status-head"><h3>${t("ppStatusTitle")}</h3><small>${t("ppUpdated", { date: dottedDate(trail.status_updated) })}</small></div>
      <label className="passport-toggle"><input type="checkbox" checked=${showIssues} onChange=${event => onShowIssues(event.target.checked)}/>${t("passportShowIssues")} (${cards.length})</label>
      ${placeholders ? html`<p className="passport-warning">${t("passportPlaceholderCount", { count: placeholders })}</p>` : null}
      ${cards.length ? html`<${IssuePicker} t=${t} cards=${cards} selectedPoi=${selectedPoi} flash=${flash} onPoi=${onPoi}/>` : null}
      ${language === "en" ? html`<p className="passport-note">${t("passportBulgarianOnly")}</p>` : null}
      <p className="pp-footer">${t("ppAuthor")}: Верадина Начева · ${t("ppProvider")}<br/>${t("passportGpxNote", { points: trail.track.recorded_points.toLocaleString(numberLocale(language)), km: formatKm(trail.track.measured_length_km, language), offset: trail.track.passport_points_median_offset_m })}</p>
    </div>
  </div>`;
}

/** The left-panel entry: as wide as the summits/huts switch above it; opens the right panel. */
export function TrailPassportButton({ t, open, onToggle }) {
  return html`<button type="button" className=${`v2-passport-button${open ? " open" : ""}`} aria-expanded=${open} aria-controls="passport-panel" onClick=${() => onToggle(!open)}>
    <${Icon} component=${Footprints} size=${17}/><span>${t("passportButton")}</span><${Icon} component=${ChevronRight} size=${16}/>
  </button>`;
}

/** The right-hand panel: the chosen route's passport, laid out like page 1 of the PDF. */
export function TrailPassportPanel({ t, language, passports, open, onClose, activeTrailId, onSelectTrail, showIssues, onShowIssues, selectedPoi, flash, onPoi, onFocus, along, onPlace, matches, mapReady, inert }) {
  const trails = passports?.trails ?? [];
  const active = trails.find(trail => trail.id === activeTrailId) ?? null;
  // Always mounted (hidden when closed) so the map's camera framing keeps the route clear of it.
  return html`<aside id="passport-panel" className="passport-panel" data-map-occluder hidden=${!open} inert=${inert} aria-labelledby="passport-panel-title">
    <header className="pp-head">
      <div className="pp-head-row">
        <p className="pp-eyebrow" id="passport-panel-title">${t(active ? "ppEyebrow" : "passportButton")}</p>
        <button type="button" className="pp-close" aria-label=${t("passportClosePanel")} title=${t("passportClosePanel")} onClick=${onClose}><${Icon} component=${X} size=${16}/></button>
      </div>
      ${passports === null ? html`<p className="pp-sub">${t("passportLoading")}</p>` : passports === false ? html`<p className="pp-sub">${t("passportUnavailable")}</p>` : html`<div className="pp-tabs" role="group" aria-label=${t("passportButton")}>${trails.map(trail => html`
        <button key=${trail.id} type="button" aria-pressed=${trail.id === activeTrailId} disabled=${!mapReady} className=${matches && !matches.has(trail.id) ? "filtered-out" : ""}
          title=${matches && !matches.has(trail.id) ? t("filterNoMatch") : undefined} onClick=${() => onSelectTrail(trail.id === activeTrailId ? null : trail.id)}>
          <i className="passport-swatch" style=${{ background: passportColor(trail) }}></i><span>${passportName(trail, language, true)}</span></button>`)}</div>`}
      ${active ? html`<${React.Fragment}><h2>${active.name_bg}</h2><p className="pp-sub">${language === "en" ? "Vitosha Nature Park" : "Природен парк „Витоша“"}</p></${React.Fragment}>`
        : passports ? html`<p className="pp-sub">${t("ppChoose")}</p>` : null}
    </header>
    ${active ? html`<${PassportSheet} key=${active.id} t=${t} language=${language} trail=${active} showIssues=${showIssues} onShowIssues=${onShowIssues} onPoi=${onPoi} selectedPoi=${selectedPoi} flash=${flash} onFocus=${onFocus} along=${along} onPlace=${onPlace}/>` : null}
  </aside>`;
}

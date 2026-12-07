import React, { useState } from "react";
import htm from "htm";
import { CableCar, ChevronDown, CircleHelp, Route } from "@vitosha/icons";
import { FOUNTAIN_MARKER_SVG, hazardMarkerSvg, hutMarkerSvg, liftBadgeSvg, peakMarkerSvg, REPORT_MARKER_SVG } from "./map-markers.js?v=vitosha-lifts-20261207";

const html = htm.bind(React.createElement);
function Icon({ component: Component, size }) { return html`<${Component} size=${size} strokeWidth=${1.9} aria-hidden="true" />`; }

// The map's layers. Places are visible from the start. Routes and lifts are groups: their
// layers stay out of the panel and off the map until the group itself is turned on, and
// then each keeps its own switch. All marked trails stay an explicit, session-only choice.
export const DEFAULT_LAYERS = Object.freeze({
  peaks: true, huts: true, hutsOpen: true, hutsClosed: true, shelters: true, fountains: true, hazards: true,
  routes: false, passports: true, approaches: true, markedTrails: false,
  lifts: false, liftsAerial: true, liftsTows: true,
});

// A layer row is [layer key, label key, symbol, explanation key]; a group carries its own rows.
export const LAYER_TREE = [
  ["peaks", "summitLayer", { svg: peakMarkerSvg(false) }, null],
  ["huts", "legendHutOrLodge", { svg: hutMarkerSvg("hut"), style: "hut-open" }, "legendInfoHutOrLodge"],
  ["shelters", "shelterLayer", { svg: hutMarkerSvg("shelter") }, "legendInfoShelter"],
  ["fountains", "fountainLayer", { svg: FOUNTAIN_MARKER_SVG }, "legendInfoFountains"],
  ["hazards", "hazardLayer", { svg: hazardMarkerSvg("#f08c2e") }, "legendInfoHazards"],
  { group: "routes", label: "routesGroup", icon: Route, hint: "routesGroupHint", rows: [
    ["passports", "passportLayer", { style: "passport" }, "legendInfoPassports"],
    ["approaches", "approachLayer", { style: "approach" }, "legendInfoApproaches"],
    ["markedTrails", "allMarkedTrailsLayer", { style: "marked" }, "legendInfoAllTrails"],
  ] },
  { group: "lifts", label: "liftsGroup", icon: CableCar, hint: "liftsGroupHint", rows: [
    ["liftsAerial", "liftsAerialLayer", { svg: liftBadgeSvg("chair_lift", "neutral"), style: "lift" }, "legendInfoLiftsAerial"],
    ["liftsTows", "liftsTowLayer", { svg: liftBadgeSvg("t-bar", "neutral"), style: "lift" }, "legendInfoLiftsTows"],
  ] },
];

/** The group each grouped layer belongs to. */
export const LAYER_PARENT = Object.freeze(Object.fromEntries(LAYER_TREE.filter(item => !Array.isArray(item))
  .flatMap(({ group, rows }) => rows.map(([key]) => [key, group]))));

/** Whether a layer shows on the map: its own switch, and its group's switch when it has one. */
export function layerOn(layers, key) {
  const parent = LAYER_PARENT[key];
  return Boolean(layers[key]) && (!parent || Boolean(layers[parent]));
}

// Symbols that are not a layer of their own: how a selected summit and a chosen route look.
const LEGEND_SYMBOLS = [
  ["selectedSummit", { svg: peakMarkerSvg(true, "legend-active-peak") }, "legendInfoSelectedSummit"],
  ["modelledApproach", { style: "routed" }, "legendInfoRouted"],
  ["approximate", { style: "sketch" }, "legendInfoSketch"],
  ["markedTrail", { style: "marked" }, "legendInfoMarked"],
  ["personalNote", { svg: REPORT_MARKER_SVG, style: "note" }, "legendInfoNote"],
];

export function Symbol({ svg, style }) {
  return html`<span className=${`legend-symbol ${style || ""}`} aria-hidden="true" dangerouslySetInnerHTML=${svg ? { __html: svg } : undefined}></span>`;
}

function LegendInfo({ t, item, info, openInfo, onInfo }) {
  const expanded = openInfo === item, id = `legend-info-${item}`;
  return html`<${React.Fragment}><button type="button" className="legend-info-button" aria-expanded=${expanded} aria-controls=${id}
      aria-label=${t("legendInfoAbout", { item: t(item) })} title=${t("legendInfoAbout", { item: t(item) })}
      onClick=${() => onInfo(expanded ? null : item)}><${Icon} component=${CircleHelp} size=${15}/></button>
    <p id=${id} className="legend-info" hidden=${!expanded}>${t(info)}</p></${React.Fragment}>`;
}

/**
 * The layer panel: a visibility checkbox and a name that opens the layer's own list
 * (`bodies[key]`) for every layer; a group's checkbox also reveals its layers, and while it
 * is off one line (`hints[group]` or its hint key) says what the group holds. Then the legend
 * of the remaining map symbols.
 */
export function LayerPanel({ t, layers, onLayer, counts = {}, mapReady, expanded, onExpand, bodies = {}, hints = {}, idPrefix = "lp" }) {
  const [openInfo, setOpenInfo] = useState(null);
  const row = ([key, label, symbol, info]) => {
    const open = expanded.has(key), bodyId = `${idPrefix}-body-${key}`;
    return html`<li key=${key} className=${`lp-layer${open ? " open" : ""}${layers[key] ? "" : " off"}`}>
      <div className="lp-row">
        <input type="checkbox" className="lp-check" checked=${layers[key]} disabled=${!mapReady} aria-label=${t("layerVisible", { layer: t(label) })}
          onChange=${event => onLayer(key, event.target.checked)}/>
        <button type="button" className="lp-name" aria-expanded=${open} aria-controls=${bodyId} onClick=${() => onExpand(key, !open)}>
          <${Symbol} ...${symbol}/><span>${t(label)}</span>
          ${Number.isFinite(counts[key]) ? html`<b className="lp-count">${counts[key]}</b>` : null}
          <${Icon} component=${ChevronDown} size=${16}/>
        </button>
      </div>
      <div id=${bodyId} className="lp-body" hidden=${!open}>
        ${info ? html`<p className="lp-note">${t(info)}</p>` : null}
        ${bodies[key] ?? null}
      </div>
    </li>`;
  };
  const group = ({ group: key, label, icon, hint, rows }) => {
    const on = Boolean(layers[key]), checkId = `${idPrefix}-check-${key}`, listId = `${idPrefix}-group-${key}`, hintId = `${idPrefix}-hint-${key}`;
    return html`<li key=${key} className=${`lp-layer lp-group-layer${on ? " on" : " off"}`}>
      <div className="lp-row">
        <input type="checkbox" id=${checkId} className="lp-check" checked=${on} disabled=${!mapReady} aria-label=${t("layerVisible", { layer: t(label) })}
          aria-controls=${listId} aria-describedby=${on ? undefined : hintId} onChange=${event => onLayer(key, event.target.checked)}/>
        <label htmlFor=${checkId} className="lp-name lp-group-name"><span className="lp-group-icon" aria-hidden="true"><${Icon} component=${icon} size=${16}/></span><span>${t(label)}</span></label>
      </div>
      ${on ? null : html`<p id=${hintId} className="lp-group-hint">${hints[key] ?? t(hint)}</p>`}
      <div id=${listId} className="lp-group-body" hidden=${!on}>
        ${bodies[key] ?? null}
        <ul className="lp-layers lp-sublayers">${rows.map(row)}</ul>
      </div>
    </li>`;
  };
  return html`<div className="lp">
    <section className="lp-group" aria-labelledby=${`${idPrefix}-layers`}>
      <h2 id=${`${idPrefix}-layers`} className="lp-group-title">${t("layerGroupLayers")}</h2>
      <ul className="lp-layers">${LAYER_TREE.map(item => Array.isArray(item) ? row(item) : group(item))}</ul>
    </section>
    <details className="lp-legend">
      <summary><span>${t("mapLegend")}</span><${Icon} component=${ChevronDown} size=${16}/></summary>
      <ul className="v2-legend-symbols">${LEGEND_SYMBOLS.map(([key, symbol, info]) => html`<li key=${key}><${Symbol} ...${symbol}/><span className="legend-label">${t(key)}</span><${LegendInfo} t=${t} item=${key} info=${info} openInfo=${openInfo} onInfo=${setOpenInfo}/></li>`)}</ul>
    </details>
  </div>`;
}

// Route filters beside the search: season, length, ascent, difficulty and walking time.
// They act on the route layers (passports and approaches) and mark routes in the panels.
import React, { useEffect, useRef } from "react";
import htm from "htm";
import { ChevronDown, SlidersHorizontal, X } from "@vitosha/icons";
import { activeFilterCount, EMPTY_ROUTE_FILTER } from "./route-links.js?v=vitosha-layers-20261207";

const html = htm.bind(React.createElement);
function Icon({ component: Component, size = 17 }) { return html`<${Component} size=${size} strokeWidth=${1.9} aria-hidden="true" />`; }

const GROUPS = [
  ["season", ["any", "summer", "winter"], "filterSeason", "filterSeason_"],
  ["length", ["any", "short", "medium", "long"], "filterLength", "filterLength_"],
  ["ascent", ["any", "low", "mid", "high"], "filterAscent", "filterAscent_"],
  ["duration", ["any", "short", "mid", "long"], "filterDuration", "filterDuration_"],
  ["band", ["any", "easy", "medium", "hard"], "filterBand", "filterBand_"],
];

export function RouteFilterButton({ t, open, onOpen, filter, onFilter, result, inert }) {
  const rootRef = useRef(null), count = activeFilterCount(filter);
  useEffect(() => {
    if (!open) return undefined;
    const outside = event => { if (!rootRef.current?.contains(event.target)) onOpen(false); };
    const escape = event => { if (event.key === "Escape" && !event.defaultPrevented) { event.preventDefault(); onOpen(false); rootRef.current?.querySelector("button")?.focus(); } };
    document.addEventListener("pointerdown", outside); window.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); window.removeEventListener("keydown", escape); };
  }, [open, onOpen]);
  return html`<div ref=${rootRef} className=${`v2-filter${open ? " open" : ""}`} inert=${inert}>
    <button type="button" className="v2-filter-button" aria-expanded=${open} aria-controls="route-filter-panel" onClick=${() => onOpen(!open)}>
      <${Icon} component=${SlidersHorizontal} size=${17}/><span>${t("filterButton")}</span>${count ? html`<b className="v2-count">${count}</b>` : null}<${Icon} component=${ChevronDown} size=${15}/>
    </button>
    ${open ? html`<div id="route-filter-panel" className="v2-filter-panel" role="group" aria-label=${t("filterTitle")}>
      <p className="v2-filter-lead">${t("filterLead")}</p>
      ${GROUPS.map(([key, options, label, prefix]) => html`<fieldset key=${key} className="v2-filter-group">
        <legend>${t(label)}</legend>
        <div className="v2-filter-options">${options.map(option => html`<label key=${option}>
          <input type="radio" name=${`filter-${key}`} value=${option} checked=${filter[key] === option} onChange=${() => onFilter({ ...filter, [key]: option })}/>
          <span>${t(option === "any" ? "filterAny" : `${prefix}${option}`)}</span>
        </label>`)}</div>
      </fieldset>`)}
      <p className="v2-filter-note">${t("filterScaleNote")}${filter.season !== "any" ? ` ${t("filterSeasonNote")}` : ""}</p>
      <div className="v2-filter-foot">
        <p role="status">${t("filterResult", { passports: result.passports, approaches: result.approaches })}</p>
        <button type="button" className="v2-link" disabled=${!count} onClick=${() => onFilter(EMPTY_ROUTE_FILTER)}>${t("filterReset")}</button>
      </div>
    </div>` : null}
  </div>`;
}

/**
 * The same filters laid out in the header on wide screens: one pill per group, each with its
 * own short list. A chosen value replaces the group's name on the pill.
 */
const PILL_NAMES = { filterAscent: "filterPillAscent", filterDuration: "filterPillDuration" };

export function RouteFilterBar({ t, open, onOpen, filter, onFilter, result, inert }) {
  const rootRef = useRef(null), count = activeFilterCount(filter);
  useEffect(() => {
    if (!open) return undefined;
    const outside = event => { if (!rootRef.current?.contains(event.target)) onOpen(null); };
    const escape = event => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault(); onOpen(null);
      rootRef.current?.querySelector(`[aria-controls="route-filter-${open}"]`)?.focus();
    };
    document.addEventListener("pointerdown", outside); window.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); window.removeEventListener("keydown", escape); };
  }, [open, onOpen]);
  const optionLabel = (prefix, option) => t(option === "any" ? "filterAny" : `${prefix}${option}`);
  // Pills carry a short name; the open list and the accessible name keep the full one.
  const pillName = label => t(PILL_NAMES[label] || label);
  return html`<div ref=${rootRef} className="rf-bar" role="group" aria-label=${t("filterTitle")} inert=${inert}>
    ${GROUPS.map(([key, options, label, prefix]) => {
      const active = filter[key] !== "any", expanded = open === key, panelId = `route-filter-${key}`;
      return html`<div key=${key} className=${`rf-pill${active ? " active" : ""}${expanded ? " open" : ""}`}>
        <button type="button" aria-expanded=${expanded} aria-controls=${panelId} onClick=${() => onOpen(expanded ? null : key)}
          aria-label=${active ? `${t(label)}: ${optionLabel(prefix, filter[key])}` : t(label)}>
          <span>${active ? optionLabel(prefix, filter[key]) : pillName(label)}</span><${Icon} component=${ChevronDown} size=${14}/>
        </button>
        ${expanded ? html`<div id=${panelId} className="rf-menu">
          <fieldset className="v2-filter-group"><legend>${t(label)}</legend>
            <div className="rf-options">${options.map(option => html`<label key=${option}>
              <input type="radio" name=${`rf-${key}`} value=${option} checked=${filter[key] === option} onChange=${() => onFilter({ ...filter, [key]: option })}/>
              <span>${optionLabel(prefix, option)}</span>
            </label>`)}</div>
          </fieldset>
          ${key === "season" || key === "band" ? html`<p className="v2-filter-note">${key === "season" ? t("filterSeasonNote") : t("filterScaleNote")}</p>` : null}
          <p className="rf-result" role="status">${t("filterResult", { passports: result.passports, approaches: result.approaches })}</p>
        </div>` : null}
      </div>`;
    })}
    ${count ? html`<button type="button" className="rf-clear" title=${t("filterReset")} aria-label=${t("filterReset")} onClick=${() => { onFilter(EMPTY_ROUTE_FILTER); onOpen(null); }}><${Icon} component=${X} size=${16}/></button>` : null}
  </div>`;
}
